// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {styled,wordAt,splitCue,captionMix,cleanHesitations} from '../www/caption-timing.js'
import {pack,unpack} from '../www/backup.js'
import {at,holdUntil,frame} from '../www/timeline.js'

const cue=styled({start:.4,end:2.2,value:'Bay walk today',y:80},'Spotlight')
const clip={key:'photo',start:0,end:3,rate:1,volume:100,angle:0,flip:false,fit:'Fill',
  x:0,y:0,zoom:100,toX:0,toY:0,toZoom:100,light:100,contrast:100,sat:100,gray:0,sepia:0,blur:0,transition:'Cut'}
const model={name:'Harbor',ratio:'9:16',clips:[clip],titles:[cue],overlay:null,sound:null}

test('preview invalidates at each evenly-spaced word boundary including fractional timestamps',()=>{
  for(const [time,value,next] of [[.4,'BAY',1],[.999,'BAY',1],[1,'WALK',1.6],[1.6,'TODAY',2.2]]){
    assert.equal(wordAt(cue,time).value,value)
    assert.equal(holdUntil(model,at(model.clips,time),time),next)
  }
  assert.equal(holdUntil(model,at(model.clips,0),0),.4)
  assert.equal(holdUntil(model,at(model.clips,2.2),2.2),3)
  assert.equal(wordAt(styled(cue,'Classic'),1).value,cue.value)
  assert.equal(wordAt({...cue,value:'🎥   déjà\nvu!'},1).value,'DÉJÀ')
})

test('output uses the same caption timing and does not render outside the cue',()=>{
  for(const [time,expected] of [[0,[]],[1,['WALK']],[1.61,['TODAY']],[2.2,[]]]){
    const text=[]
    const ctx=new Proxy({canvas:{width:360,height:640},filter:'none',fillText:v=>text.push(v)},
      {get:(o,k)=>k in o?o[k]:()=>{}})
    frame(ctx,{naturalWidth:360,naturalHeight:640},null,model,time)
    assert.deepEqual(text,expected)
  }
})

test('split retains Unicode, punctuation and timing without cutting a word',()=>{
  const original={...cue,value:'Olá 👋🏽  東京!'}
  const [a,b]=splitCue(original,1.6)
  assert.equal(a.end,b.start)
  assert.equal(a.value,'Olá 👋🏽')
  assert.equal(b.value,'東京!')
  assert.equal(b.caption,'Spotlight')
  assert.equal(splitCue(cue,2.19),undefined)
  assert.equal(splitCue({...cue,value:'Hello'},1),undefined)
  assert.equal(cleanHesitations('Um, summer uh um, humming!'),'summer humming!')
})

test('caption sources operate on the copy only and preserve mute states',()=>{
  const m={...model,sound:{key:'voice',volume:55,loop:true}}
  assert.equal(captionMix(structuredClone(m),'Audio').clips[0].volume,0)
  assert.equal(captionMix(structuredClone(m),'Video').sound,null)
  assert.deepEqual(captionMix(structuredClone(m),'Mix'),m)
  assert.equal(m.clips[0].volume,100)
  assert.equal(m.sound.volume,55)
})

test('caption style and orbit survive a protected backup and unrecognized styles fail closed',async()=>{
  const m=structuredClone(model),secret=crypto.randomUUID()
  Object.assign(m.clips[0],{effect:'Orbit',strength:100})
  assert.equal(holdUntil(m,at(m.clips,.1),.1),.1)
  const assets=new Map([['photo',{file:new File(['sample'],'scene.png',{type:'image/png'})}]])
  const {project}=await unpack(await pack(m,assets,secret),secret)
  assert.deepEqual(project,m)
  for(const invalid of ['Unknown','constructor',null,[]]){
    m.titles[0].caption=invalid
    await assert.rejects(pack(m,assets,secret))
  }
})

test('manual retouch regions round-trip and reject invalid geometry or extra fields',async()=>{
  const m=structuredClone(model),secret=crypto.randomUUID()
  const p={x:50,y:50,width:40,height:50,amount:40}
  const assets=new Map([['photo',{file:new File(['sample'],'scene.png',{type:'image/png'})}]])
  m.clips[0].portrait={Face:p,Hair:{...p,y:20},Body:{...p,width:70}}
  const {project}=await unpack(await pack(m,assets,secret),secret)
  assert.deepEqual(project,m)
  for(const invalid of [{width:0},{amount:101},{x:-1},{height:101},{y:'12'},{extra:true}]){
    m.clips[0].portrait.Face={...p,...invalid}
    await assert.rejects(pack(m,assets,secret))
  }
})
