// SPDX-License-Identifier: AGPL-3.0-or-later
// Explicit pairing, no discovery service, STUN server, TURN or HTTP relay.
const label='corecut-device-1',lifetime=10*60*1000
const invalid=()=>Error('Use the complete, unexpired pairing code from the other device.')
const check=ok=>{if(!ok)throw invalid()}
const fingerprint=/^a=fingerprint:sha-256 ((?:[a-f0-9]{2}:){31}[a-f0-9]{2})$/gim
const hex=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(value))),v=>v.toString(16).padStart(2,'0')).join('')

function localAddress(host){
  if(/^[a-z0-9-]{1,63}\.local$/i.test(host))return true
  if(/^(?:fc|fd|fe[89ab])[a-f0-9:]+$/i.test(host)&&host.includes(':'))return true
  const octets=host.split('.')
  if(octets.length!==4||octets.some(v=>!/^(?:0|[1-9]\d{0,2})$/.test(v)||Number(v)>255))return false
  const [a,b]=octets.map(Number)
  return a===10||(a===192&&b===168)||(a===172&&b>=16&&b<=31)||(a===169&&b===254)
}
function localCandidate(line){
  const parsed=/^a=candidate:[\w+\/.-]+ 1 udp \d+ ([^ ]+) (\d+) typ host(?: (?:generation|network-id|network-cost|ufrag) [\w+\/-]+)*$/i.exec(line)
  return parsed&&localAddress(parsed[1])&&+parsed[2]>=1024&&+parsed[2]<=65535
}
// Discard non-LAN candidates before producing an invitation. Never parse
// received URLs, permit a media track or let a peer supply a relay address.
export function normalize(sdp,local){
  check(typeof sdp==='string'&&sdp.length<24000&&/^[\r\n\x20-\x7e]+$/.test(sdp))
  let tracks=0,hosts=0
  const lines=[]
  for(let line of sdp.split(/\r?\n/)){
    if(!line)continue
    if(/^m=/i.test(line)){
      check(/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/i.test(line))
      line='m=application 9 UDP/DTLS/SCTP webrtc-datachannel'
      tracks++
    }else if(/^c=/i.test(line)){
      line='c=IN IP4 0.0.0.0'
    }else if(/^a=candidate:/i.test(line)){
      if(!localCandidate(line)){if(local)continue;throw invalid()}
      hosts++
    }else{
      check(/^(?:v=0|o=- \d+ \d+ IN IP[46] [\d.:a-f]+|s=-|t=0 0|a=(?:group:BUNDLE |extmap-allow-mixed$|msid-semantic:|ice-ufrag:|ice-pwd:|ice-options:|fingerprint:sha-256 |setup:|mid:|sctp-port:|max-message-size:|end-of-candidates$|sendrecv$|tls-id:|ice-lite$))/.test(line))
    }
    check(!line.includes('\r')&&line.length<750)
    lines.push(line)
  }
  if(local&&!hosts)throw Error('No local network address. Join Wi-Fi, allow local network access and try again.')
  const clean=lines.join('\r\n')+'\r\n'
  check(tracks===1&&hosts>0&&hosts<=48&&[...clean.matchAll(fingerprint)].length===1)
  return clean
}

export function parseCode(value,type,now=Date.now(),address=''){
  let info
  try{
    check(typeof value==='string'&&value.length<=36000)
    const code=value.trim().replace(/\s/g,'')
    check(code.startsWith('CC1.'))
    info=JSON.parse(atob(code.slice(4)))
  }catch{throw invalid()}
  check(info?.type===type&&Number.isSafeInteger(info.until)&&info.until>now&&info.until<=now+lifetime+60000)
  let sdp=normalize(info.sdp,false)
  // Some LANs block the browser's multicast .local lookup. An owner can
  // supply the private Wi-Fi IP seen on the other device. Keep the ports,
  // DTLS identity and ICE credentials from the received code unchanged.
  const ip=address.trim()
  if(ip){
    check(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)&&localAddress(ip))
    sdp=sdp.replace(/^(a=candidate:[^ ]+ 1 udp \d+ )[a-z0-9-]+\.local /gim,(_,head)=>head+ip+' ')
  }
  return {type,sdp}
}

async function gather(pc,type){
  const done=new Promise(resolve=>{
    const end=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',update);resolve()}
    const update=()=>{if(pc.iceGatheringState==='complete')end()}
    const timer=setTimeout(end,4500)
    pc.addEventListener('icegatheringstatechange',update)
  })
  await pc.setLocalDescription(type==='offer'?await pc.createOffer():await pc.createAnswer())
  if(pc.iceGatheringState!=='complete')await done
  return 'CC1.'+btoa(JSON.stringify({type,until:Date.now()+lifetime,sdp:normalize(pc.localDescription.sdp,true)}))
}

export function pair({account,onCheck,onReady,onEnd}){
  const pc=new RTCPeerConnection({iceServers:[],iceCandidatePoolSize:0})
  // Exactly one reliable, ordered, data-only channel.
  const dc=pc.createDataChannel(label,{negotiated:true,id:0,ordered:true})
  dc.binaryType='arraybuffer'
  let mine=false,theirs=false,proof,expected,closed=false,confirmed=false,session=''
  const timer=setTimeout(()=>end('Pairing expired. Create a new code.'),lifetime)
  function end(reason='Disconnected.'){
    if(closed)return
    closed=true
    clearTimeout(timer)
    dc.onmessage=dc.onopen=dc.onclose=dc.onerror=null
    pc.onconnectionstatechange=null
    dc.close();pc.close()
    onEnd(reason)
  }
  const bad=()=>end('The connection closed. Pair again on the same private network.')
  pc.onconnectionstatechange=()=>{if(['failed','closed'].includes(pc.connectionState))end('Cannot reach this device. Check Wi-Fi and the optional address, then pair again.')}
  dc.onclose=bad
  dc.onerror=()=>end('The private channel failed. Create a fresh code on the same Wi-Fi network.')
  pc.ondatachannel=()=>end('Unexpected channel. Pair again.')
  dc.onopen=async()=>{
    try{
      const parts=[pc.localDescription,pc.remoteDescription].map(description=>
        [...description.sdp.matchAll(fingerprint)][0][1].toUpperCase())
      check(parts[0]!==parts[1])
      session=await hex(label+'/'+[...parts].sort().join('/'))
      // Pairing codes, not this hint, authorize the channel. Different
      // verified accounts (or guest vs signed in) cannot pair by mistake.
      // Bind each hint to its sender so a reflected confirmation is invalid.
      const hint=part=>account?hex(session+'/'+part+'/'+account.subject):'guest'
      expected=await hint(parts[1])
      proof=await hint(parts[0])
      if(!closed)onCheck(session.slice(0,12).match(/.{4}/g).join(' ').toUpperCase())
    }catch{end('Could not verify both screens. Create a new pairing code.')}
  }
  function ready(){
    if(confirmed||closed||!mine||!theirs||!proof)return
    if(theirs!==expected)return end('Use the same account on both devices, or pair both without signing in.')
    clearTimeout(timer)
    confirmed=true
    onReady(dc)
  }
  dc.onmessage=({data})=>{
    if(theirs||typeof data!=='string'||!/^ok:(?:guest|[0-9a-f]{64})$/.test(data))return bad()
    theirs=data.slice(3)
    ready()
  }
  return {
    offer:()=>gather(pc,'offer'),
    async answer(code,address){
      await pc.setRemoteDescription(parseCode(code,'offer',Date.now(),address))
      return gather(pc,'answer')
    },
    connect:async(code,address)=>pc.setRemoteDescription(parseCode(code,'answer',Date.now(),address)),
    confirm(){
      if(mine||closed||!proof||dc.readyState!=='open')return
      mine=true
      dc.send('ok:'+proof)
      ready()
    },
    end,
  }
}
