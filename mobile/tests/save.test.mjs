// SPDX-License-Identifier: AGPL-3.0-or-later
import {test,beforeEach} from 'node:test'
import assert from 'node:assert/strict'

// Exercise the shipped controls and save protocol without writing device files.
class Element extends EventTarget{
  children=[]
  setAttribute(name,value){this[name]=value}
  append(...nodes){this.children.push(...nodes)}
  contains(node){return this.children.includes(node)}
  replaceChildren(...nodes){this.children=nodes}
  showModal(){this.open=true}
  close(){this.open=false;this.dispatchEvent(new Event('close'))}
}
const ui=Object.fromEntries(['heading','fields','dismiss','sheet','notice'].map(id=>[id,new Element()]))
globalThis.document={body:new Element(),querySelectorAll:()=>[],createElement:()=>new Element(),getElementById:id=>ui[id]}
const theme={content:'#ffffff'},insets=[]
globalThis.devicePixelRatio=2.5
globalThis.innerHeight=800
globalThis.document.querySelector=()=>theme
globalThis.document.documentElement={style:{setProperty:(name,value)=>insets.push([name,value])}}
let changeTheme
globalThis.MutationObserver=class{constructor(fn){changeTheme=fn}observe(){}}
globalThis.location=new URL('https://appassets.androidplatform.net/index.html')
let connect
globalThis.window={addEventListener:(type,fn)=>{if(type==='message')connect=fn}}
const {deliver,onAppUpdate,sendUpdate,savingFile}=await import('../www/save.js')
const messages=[],port={postMessage:message=>messages.push(message)}
const bridge={origin:'',source:null,data:'corecut-save',ports:[port]}
connect({...bridge,origin:'https://example.com'})
connect({...bridge,source:window})
assert.equal(port.onmessage,undefined)
connect(bridge)
assert.deepEqual(messages,['bars:light'])
const replacement={}
connect({...bridge,ports:[replacement]})
assert.equal(replacement.onmessage,undefined)
const reply=data=>port.onmessage({data})
const button=name=>ui.fields.children.find(b=>b.textContent===name)
const start=(blob,name='movie.mp4')=>{
  deliver(blob,name)
  button('Save to device').onclick()
  return messages.at(-1).split(':')[1]
}
const movie=()=>new Blob(['test'],{type:'video/mp4'})
beforeEach(t=>{
  messages.length=0
  t.mock.timers.enable({apis:['setTimeout']})
})

test('status bar messages cannot complete a file save or inject CSS',async()=>{
  theme.content='#141414'
  changeTheme()
  assert.deepEqual(messages,['bars:dark'])
  const id=start(movie)
  for(const invalid of ['inset:9999','inset:-2','inset:2;color:red','inset:1.5',null])await reply(invalid)
  assert.deepEqual(insets,[])
  await reply('inset:121')
  assert.deepEqual(insets,[['--android-top','48.4px']])
  assert.equal(messages.length,2)
  await reply('done:'+id+':Save cancelled.')
})

test('Android save waits for each matching receipt and preserves every binary byte',async()=>{
  const source=Uint8Array.from({length:49157},(_,i)=>i%256)
  const id=start(new Blob([source],{type:'application/octet-stream'}),'travel.cctouch')
  assert.deepEqual(messages,['save:'+id+':application/octet-stream:49157'])
  await reply('ready:'+id+':49157')
  await reply('ready:'+id+':49157')
  assert.equal(messages.length,2)
  await reply('ready:'+id+':5')
  await reply('ready:'+id+':0')
  await reply('ready:'+id+':0')
  assert.equal(messages.length,4)
  const data=messages.slice(1,3).map(m=>{
    const [type,ref,payload]=m.split(':')
    assert.equal(type,'chunk')
    assert.equal(ref,id)
    return Buffer.from(payload,'base64')
  })
  assert.deepEqual(Buffer.concat(data),Buffer.from(source))
  assert.equal(messages.at(-1),'finish:'+id)
  assert.ok(button('Cancel save').disabled)
  reply('done:'+id+':Saved to Downloads / CoreCut')
  assert.equal(ui.notice.textContent,'Saved to Downloads / CoreCut')
  assert.ok(button('Done'))
})

test('Android accepts a 130 MiB project without reading it all at once',()=>{
  const part=new Blob([new Uint8Array(1048576)])
  const blob=new Blob(Array(130).fill(part),{type:'application/octet-stream'})
  const id=start(blob,'trip.cctouch')
  assert.equal(messages[0],'save:'+id+':application/octet-stream:136314880')
  button('Cancel save').onclick()
  assert.equal(messages[1],'cancel:'+id)
  assert.equal(button('Save to device').disabled,false)
})

test('late file read and terminal reply cannot corrupt a retry',async()=>{
  const blob=movie(),block=Promise.withResolvers()
  blob.slice=()=>({arrayBuffer:()=>block.promise})
  const first=start(blob)
  const reading=reply('ready:'+first+':4')
  button('Cancel save').onclick()
  const second=start(movie())
  assert.notEqual(first,second)
  reply('done:'+first+':Save cancelled.')
  block.resolve(new Uint8Array([1,2,3,4]).buffer)
  await reading
  assert.equal(messages.length,3)
  await reply('ready:'+second+':4')
  assert.equal(messages.at(-1),'chunk:'+second+':dGVzdA==')
  ui.dismiss.onclick()
  assert.equal(messages.at(-1),'cancel:'+second)
})

test('timeout resets after a chunk and releases the save button for retry',async t=>{
  const id=start(movie())
  t.mock.timers.tick(50000)
  await reply('ready:'+id+':4')
  t.mock.timers.tick(15000)
  assert.equal(messages.length,2)
  t.mock.timers.tick(45000)
  assert.equal(messages.at(-1),'cancel:'+id)
  assert.match(ui.notice.textContent,/timed out/)
  assert.equal(button('Save to device').disabled,false)
  button('Save to device').onclick()
  const retry=messages.at(-1).split(':')[1]
  reply('done:'+retry+':Cannot write to Downloads.')
  t.mock.timers.tick(61000)
  assert.equal(messages.length,4)
  assert.equal(ui.notice.textContent,'Cannot write to Downloads.')
})

test('a failed read or closed port releases the save and reports failure',async t=>{
  const blob=movie()
  blob.slice=()=>({arrayBuffer:async()=>{throw new Error('unavailable')}})
  const id=start(blob)
  await reply('ready:'+id+':4')
  assert.equal(messages.at(-1),'cancel:'+id)
  assert.match(ui.notice.textContent,/Could not read/)
  t.mock.method(port,'postMessage',()=>{throw new Error('closed')})
  button('Save to device').onclick()
  assert.match(ui.notice.textContent,/interrupted/)
  assert.equal(button('Save to device').disabled,false)
})

test('update packets remain separate from in-flight file transfers',async()=>{
  const updates=[]
  onAppUpdate(value=>updates.push(value))
  assert.deepEqual(messages,['update:{"action":"state"}'])
  const id=start(movie())
  assert.equal(savingFile(),true)
  for(const value of ['update:','update:broken','update:null','update:42','update:"done:'+id+':ok"'])reply(value)
  assert.deepEqual(updates,[])
  assert.ok(sendUpdate({action:'check'}))
  assert.equal(messages.at(-1),'update:{"action":"check"}')
  reply('update:{"state":"ready","notes":"done:'+id+':ok"}')
  assert.equal(updates.length,1)
  assert.equal(savingFile(),true)
  assert.ok(button('Cancel save'))
  await reply('done:'+id+':Save cancelled.')
  assert.equal(savingFile(),false)
  assert.equal(updates.length,1)
})
