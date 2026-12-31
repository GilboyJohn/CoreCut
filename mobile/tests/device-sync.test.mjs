// SPDX-License-Identifier: AGPL-3.0-or-later
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {authorize,identityProvider,issuerFor} from '../www/device-auth.js'
import {normalize,parseCode,pair} from '../www/device-link.js'
import {checkFormat,describe,fileItem,transfers,maxBytes} from '../www/device-transfer.js'

const provider={domain:'example-test.us.auth0.com',clientId:'PublicDeviceClient001'}
const issuer='https://'+provider.domain
const code={verification_uri:issuer+'/activate',user_code:'ABCD-EFGH',device_code:'sample',expires_in:600}
const grant={access_token:'sample-access',token_type:'Bearer',expires_in:3600}
const person={email_verified:true,sub:'synthetic',email:'user@example.invalid'}
function flow(entries,extra={}){
  const calls=[],waits=[],shown=[]
  let tick=0
  const controller=new AbortController()
  const work=authorize({signal:controller.signal,provider,now:()=>tick,
    request:async(url,options)=>{
      assert.ok(url.startsWith(issuer+'/'))
      assert.equal(options.credentials,'omit')
      assert.equal(options.redirect,'error')
      assert.equal(options.referrerPolicy,'no-referrer')
      assert.equal(options.cache,'no-store')
      calls.push([url,new URLSearchParams(options.body),options.headers])
      const entry=entries.shift()
      return Response.json(entry,{status:entry.status??(entry.error?400:200)})
    },
    sleep:async ms=>{waits.push(ms);tick+=ms},
    prompt:(...args)=>shown.push(args),...extra})
  return {work,calls,waits,shown,controller}
}
test('the provider requires a public tenant hostname and client ID, with no proxy or secret',async()=>{
  assert.equal(issuerFor(provider),issuer)
  for(const domain of ['example.com','localhost','tenant.auth0.com/activate','name@tenant.auth0.com','tenant.auth0.com.invalid']){
    assert.equal(issuerFor({...provider,domain}),null)
  }
  if(!identityProvider.domain)assert.equal(issuerFor(identityProvider),null)
  const unconfigured=flow([],{provider:{domain:'',clientId:''}})
  await assert.rejects(unconfigured.work,/not configured/)
  assert.equal(unconfigured.calls.length,0)
})
for(const sub of ['auth0|sample','google-oauth2|sample']){
  test(sub.split('|')[0]+' sign-in shows only the user code, obeys backoff and keeps tokens out of the account',async()=>{
    const {work,calls,waits,shown}=flow([code,{error:'authorization_pending'},{error:'slow_down'},grant,{...person,sub}])
    const account=await work
    assert.deepEqual(account,{subject:issuer+'/'+sub,email:person.email,until:3620000})
    assert.deepEqual(waits,[5000,5000,10000])
    assert.deepEqual(shown,[[issuer+'/activate',code.user_code]])
    assert.deepEqual(calls.map(c=>c[0].slice(issuer.length)),['/oauth/device/code','/oauth/token','/oauth/token','/oauth/token','/userinfo'])
    assert.deepEqual([...calls[0][1].keys()],['client_id','scope'])
    assert.equal(calls[0][1].get('scope'),'openid email')
    assert.deepEqual([...calls[1][1].keys()],['client_id','device_code','grant_type'])
    assert.equal(calls[4][2].Authorization,'Bearer '+grant.access_token)
  })
}
test('Auth0 waits on 403 pending and backs off after 429 slow_down, including later polls',async()=>{
  const {work,waits}=flow([code,{status:403,error:'authorization_pending'},
    {status:429,error:'slow_down'},{status:403,error:'authorization_pending'},grant,person])
  assert.equal((await work).email,person.email)
  assert.deepEqual(waits,[5000,5000,10000,10000])
})
test('denied, expired, unrelated and mismatched errors stop the device flow',async()=>{
  for(const [status,error] of [[403,'access_denied'],[403,'expired_token'],[429,'too_many_requests'],
    [429,'authorization_pending'],[403,'slow_down'],[500,'authorization_pending']]){
    const {work,calls}=flow([code,{status,error},grant,person])
    await assert.rejects(work,/declined/)
    assert.equal(calls.length,2)
  }
})
test('unverified email, changed provider URL, cancellation, denial and expiry fail closed',async()=>{
  await assert.rejects(flow([code,grant,{...person,email_verified:false}]).work,/Verify your email/)
  await assert.rejects(flow([{...code,verification_uri:'https://example.org/activate'}]).work,/Unexpected/)
  await assert.rejects(flow([code,{error:'access_denied'}]).work,/declined/)
  await assert.rejects(flow([{...code,expires_in:1}]).work,/expired/)
  const login=flow([code])
  login.controller.abort()
  await assert.rejects(login.work,{name:'AbortError'})
  assert.equal(login.calls.length,1)
})
const fingerprint='a=fingerprint:sha-256 '+Array(32).fill('12').join(':')
const candidate='a=candidate:1 1 UDP 2113937151 192.168.1.2 53000 typ host'
const offer=['v=0','m=application 9 UDP/DTLS/SCTP webrtc-datachannel',fingerprint,candidate].join('\r\n')+'\r\n'
const invitation='CC1.'+btoa(JSON.stringify({type:'offer',sdp:offer,until:1000}))
test('only unexpired data-only invitations with direct LAN candidates are accepted',()=>{
  assert.equal(parseCode(invitation,'offer',10).sdp,offer)
  assert.throws(()=>parseCode(invitation,'answer',10))
  assert.throws(()=>parseCode(invitation,'offer',1000))
  const masked='CC1.'+btoa(JSON.stringify({type:'offer',sdp:offer.replace('192.168.1.2','test-host.local'),until:1000}))
  assert.equal(parseCode(masked,'offer',10,'192.168.1.2').sdp,offer)
  for(const host of ['203.0.113.2','localhost','10.0.1.400','10.0.1.1\ns=foo','127.0.0.1']){
    assert.throws(()=>parseCode(masked,'offer',10,host))
  }
  for(const alt of ['203.0.113.1','example.invalid','127.0.0.1','198.51.100.1','0.0.0.0']){
    assert.throws(()=>normalize(offer.replace('192.168.1.2',alt)))
  }
  for(const line of ['m=audio 9 UDP/TLS/RTP/SAVPF 0',candidate.replace('typ host','typ relay'),
    candidate.replace('typ host','typ srflx'),candidate.replace(' UDP ',' TCP '),fingerprint,'a=remote-candidates:1 bad']){
    assert.throws(()=>normalize(offer+line+'\r\n'))
  }
  assert.equal(normalize(offer+candidate.replace('192.168.1.2','203.0.113.1')+'\r\n',true),offer)
})
test('account mismatch or signed-in/guest mismatch never enables transfers',async t=>{
  let message
  const channel={readyState:'open',close(){},send(value){message=value}}
  const saved=globalThis.RTCPeerConnection
  t.after(()=>{if(saved)globalThis.RTCPeerConnection=saved;else delete globalThis.RTCPeerConnection})
  globalThis.RTCPeerConnection=class {
    constructor(options){
      assert.deepEqual(options.iceServers,[])
      this.localDescription={sdp:offer}
      this.remoteDescription={sdp:offer.replace('12:','34:')}
    }
    createDataChannel(){return channel}
    close(){}
  }
  let ended='',opened=false
  const session=pair({account:{subject:'sample'},onCheck(){},onReady(){opened=true},onEnd:r=>{ended=r}})
  try{
    await channel.onopen()
    channel.onmessage({data:'ok:guest'})
    session.confirm()
    assert.match(ended,/same account/)
    assert.equal(opened,false)
  }finally{session.end()}
  ended=''
  const reflected=pair({account:{subject:'sample'},onCheck(){},onReady(){opened=true},onEnd:r=>{ended=r}})
  try{
    await channel.onopen()
    reflected.confirm()
    channel.onmessage({data:message})
    assert.match(ended,/same account/)
    assert.equal(opened,false)
  }finally{reflected.end()}
})
const png=new File([Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])],'../asset.exe',{type:'image/png'})
const metadata=()=>({...fileItem(png).info,id:crypto.randomUUID(),size:png.size})
test('file offers bound memory, restrict types and assign the extension locally',async()=>{
  assert.equal(describe(metadata()).name,'CoreCut---asset.png')
  const fileLimit=128*1024*1024
  assert.equal(describe({...metadata(),size:fileLimit}).size,fileLimit)
  for(const size of [0,-1,1.5,fileLimit+1,maxBytes,maxBytes+1])assert.throws(()=>describe({...metadata(),size}))
  const project={...metadata(),type:'draft',source:crypto.randomUUID(),revision:crypto.randomUUID(),secret:crypto.randomUUID()}
  assert.equal(describe({...project,size:maxBytes}).size,maxBytes)
  assert.throws(()=>describe({...project,size:maxBytes+1}))
  for(const type of ['text/html','application/exe','image/svg+xml','__proto__','draft'])assert.throws(()=>describe({...metadata(),type}))
  await checkFormat(png,'image/png')
  await assert.rejects(checkFormat(png,'video/mp4'))
})
test('unsolicited and truncated bytes disconnect without committing a file',()=>{
  for(const mode of ['unsolicited','truncated','premature']){
    let stopped=false,received=false
    const channel={send(){}}
    const item=metadata()
    const session=transfers(channel,{offer:(_,reply)=>{if(mode!=='premature')reply(true)},receive:()=>{received=true},
      progress(){},idle(){},stop:()=>{stopped=true}})
    if(mode!=='unsolicited')channel.onmessage({data:JSON.stringify({op:'offer',...item})})
    channel.onmessage({data:new ArrayBuffer(3)})
    assert.ok(stopped)
    assert.ok(!received)
    session.close()
  }
})

test('Android WAV and M4A file providers map to supported playback types',()=>{
  for(const [type,expected] of [['audio/x-wav','audio/wav'],['audio/wave','audio/wav'],['audio/x-m4a','audio/mp4']]){
    const {info}=fileItem(new File(['sample'],'audio',{type}))
    assert.equal(info.type,expected)
  }
})
test('an interrupted offer closes the connection without reporting a waiting transfer',()=>{
  let stops=0
  const channel={readyState:'open',send(){throw Error('Connection closed')}}
  const wire=transfers(channel,{stop(){stops++}})
  assert.equal(wire.send(fileItem(new File(['sample'],'sample.png',{type:'image/png'}))),false)
  assert.equal(wire.busy(),false)
  assert.equal(stops,1)
})
