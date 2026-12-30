// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {pack,unpack} from '../www/backup.js'
import {split,timedTitles} from '../www/timeline.js'

const password=crypto.randomUUID()
const mib=1024*1024
const invalid=/intact \.cctouch/
const file=(type,bytes)=>({file:new File([bytes],'original',{type})})
function fixture(){
  const clip={key:'movie',start:1,end:7,rate:1.5,volume:75,angle:90,flip:true,fit:'Fit',
    x:-10,y:12,zoom:105,toX:11,toY:-5,toZoom:120,curve:'Smooth',
    light:91,contrast:105,sat:85,gray:10,sepia:2,blur:.5,
    transition:'Wipe',entrance:.4,effect:'Vignette',strength:60}
  const clips=[clip,{...clip,key:'photo',start:0,end:3,rate:1,transition:'Fade'}]
  split(clips,2)
  const model={name:'Harbor ðŸŒŠ',ratio:'9:16',clips,
    titles:[{value:'Harbor',start:0,end:1,x:20,y:40,size:8,font:'serif',color:'#DadA00',fade:.2},
      ...timedTitles('1\n00:00:01,000 --> 00:00:02,000\nSailing',7)],
    sound:{key:'voice',volume:65,loop:true},
    overlay:{key:'logo',x:50,y:60,width:32,opacity:85,start:1,end:4}}
  // Inventory order differs from the timeline. The unused asset must be omitted.
  const assets=new Map([['unused',file('text/plain','notes')],['logo',file('image/png','logo')],
    ['voice',file('audio/wav','voice')],['photo',file('image/jpeg','photo')],
    ['movie',file('video/mp4',Uint8Array.of(0,1,255,2))]])
  return {model,assets}
}

test('multi-block backup preserves the full edit and each referenced file in first-use order',async()=>{
  const {model,assets}=fixture()
  const before=structuredClone(model)
  assets.set('movie',file('video/mp4',new Blob([new Uint8Array(mib),'tail'])))
  const written=[],read=[]
  const backup=await pack({...model,id:'local-id',position:2},assets,password,p=>written.push(p))
  assert.equal(backup.type,'application/octet-stream')
  const {project,keys,media}=await unpack(backup,password,p=>read.push(p))
  assert.deepEqual(project,before)
  assert.deepEqual(model,before)
  assert.deepEqual(keys,['movie','photo','voice','logo'])
  assert.equal(media.length,keys.length)
  for(const [i,key] of keys.entries()){
    const original=assets.get(key).file
    assert.ok(media[i] instanceof File)
    assert.notEqual(media[i].name,original.name)
    assert.equal(media[i].type,original.type)
    assert.deepEqual(await media[i].arrayBuffer(),await original.arrayBuffer())
  }
  for(const steps of [written,read]){
    assert.equal(steps[0],0)
    assert.ok(steps.some(p=>p>0&&p<1))
    assert.equal(steps.at(-1),1)
  }
})

test('a photo used again as the overlay shares one file, even without audio',async()=>{
  const {model,assets}=fixture()
  model.overlay.key='photo'
  model.sound=null
  const result=await unpack(await pack(model,assets,password),password)
  assert.deepEqual(result.project,model)
  assert.deepEqual(result.keys,['movie','photo'])
  assert.equal(result.media.length,2)
})

test('invalid passphrases, wrong passphrase and damaged files cannot restore a project',async()=>{
  const {model,assets}=fixture()
  const backup=await pack(model,assets,password)
  for(const value of ['a'.repeat(11),' '.repeat(12),'b'.repeat(161)]){
    await assert.rejects(pack(model,assets,value),/12 to 160/)
    await assert.rejects(unpack(backup,value),/12 to 160/)
  }
  await assert.rejects(unpack(backup,crypto.randomUUID()),/Wrong passphrase or damaged backup/)
  const changed=new Uint8Array(await backup.arrayBuffer())
  changed[changed.length-1]^=1
  await assert.rejects(unpack(new Blob([changed]),password),/Wrong passphrase or damaged backup/)
  for(const broken of [backup.slice(0,5),backup.slice(0,-1),new Blob([backup,'extra'])]){
    await assert.rejects(unpack(broken,password),invalid)
  }
})

test('size limit includes project metadata without allocating 128 MiB of test bytes',async()=>{
  const {model,assets}=fixture()
  // Repeated Blob parts share one backing store in Node.
  const part=new Blob([new Uint8Array(mib)])
  assets.set('movie',file('video/mp4',new Blob(Array(128).fill(part))))
  await assert.rejects(pack(model,assets,password),/128 MB/)
})

test('missing, empty or unsupported referenced media prevent incomplete backups',async()=>{
  const {model,assets}=fixture()
  for(const asset of [undefined,file('audio/wav',''),file('text/html','text')]){
    assets.set('voice',asset)
    await assert.rejects(pack(model,assets,password),/media type/)
  }
})

test('an oversized caption collection gives an actionable backup error without truncation',async()=>{
  const {model,assets}=fixture()
  model.titles=Array(4001).fill(model.titles[0])
  await assert.rejects(pack(model,assets,password),/4,000 text or caption/)
  assert.equal(model.titles.length,4001)
})

test('invalid timeline fields are rejected before packing',async()=>{
  for(const mutate of [
    m=>m.ratio='auto',m=>m.name='',m=>m.clips=[],m=>m.clips=Array(33).fill(m.clips[0]),
    m=>m.clips[0].rate=NaN,m=>m.clips[0].end=m.clips[0].start,m=>m.clips[0].url='external',
    m=>m.clips[0].curveStart=.9,m=>m.titles[0].color='red',m=>m.titles[0].value='x'.repeat(1025),
    m=>m.overlay.opacity=101,m=>m.sound.loop=1,m=>m.sound.volume=-1
  ]){
    const {model,assets}=fixture()
    mutate(model)
    await assert.rejects(pack(model,assets,password),invalid,String(mutate))
  }
})

test('a photo reopens in the still editor and a movie cannot masquerade as one',async()=>{
  const {model,assets}=fixture()
  model.photoEdit=true
  await assert.rejects(pack(model,assets,password),invalid)
  model.sound=null
  model.clips=[model.clips[0]]
  await assert.rejects(pack(model,assets,password),invalid)
  model.clips[0].key='photo'
  const restored=await unpack(await pack(model,assets,password),password)
  assert.equal(restored.project.photoEdit,true)
  assert.equal(restored.media[0].type,'image/jpeg')
  assert.equal(restored.project.overlay.key,'logo')
})

import {editorEffects,editorTransitions,extraEffects,movingEffects} from '../www/motion-palette.js'
import {at,holdUntil} from '../www/timeline.js'
test('every additional effect and entrance round trips and unknown names are rejected',async()=>{
  assert.equal(new Set(editorEffects).size,99)
  assert.equal(new Set(editorTransitions).size,88)
  const {model,assets}=fixture()
  const original=model.clips[0]
  for(let start=0;start<editorEffects.length;start+=32){
    model.clips=editorEffects.slice(start,start+32).map((effect,i)=>({...original,effect,transition:editorTransitions[(start+i)%editorTransitions.length]}))
    const restored=await unpack(await pack(model,assets,password),password)
    assert.deepEqual(restored.project.clips,model.clips)
  }
  for(const key of ['transition','effect']){
    const altered=structuredClone(model)
    altered.clips[0][key]='unknown preset'
    await assert.rejects(pack(altered,assets,password),invalid)
  }
})
test('animated stills redraw on the media clock, static effects can rest',()=>{
  const {model}=fixture()
  model.titles=[];model.overlay=null
  const c=model.clips[0]
  Object.assign(c,{transition:'Cut',x:0,y:0,toX:0,toY:0,zoom:100,toZoom:100})
  for(const name of extraEffects){
    c.effect=name;c.strength=70
    assert.equal(holdUntil(model,at(model.clips,.2),.2)===.2,movingEffects.includes(name))
    c.strength=0
    assert.ok(holdUntil(model,at(model.clips,.2),.2)>.2)
  }
})
