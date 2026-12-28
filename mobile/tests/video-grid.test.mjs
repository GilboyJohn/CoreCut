// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {templates} from '../www/catalog.js'
import {applyTemplate} from '../www/presets.js'
import {at,split,total} from '../www/timeline.js'
import {paneVideos,sourceLimit,mediaKeys,mosaic} from '../www/layouts.js'
import {pack,unpack} from '../www/backup.js'

function grid(kinds){
  const files=kinds.map(([kind],i)=>new File([String(i)],'test-'+i,{type:kind==='img'?'image/jpeg':'video/mp4'}))
  const clips=kinds.map(([,end],i)=>({key:'k'+i,start:0,end,rate:1,angle:0,volume:100,fit:'Fill',flip:false,
    x:0,y:0,zoom:100,toX:0,toY:0,blur:0,transition:'Cut'}))
  const model={clips,titles:[],sound:null,overlay:null,ratio:'1:1'}
  const assets=new Map(kinds.map(([kind,length],i)=>[clips[i].key,{kind,length,file:files[i]}]))
  applyTemplate(templates.find(t=>t.grid&&t.art.length===files.length),model,files)
  return {model,assets,c:clips[0]}
}

test('first photo, first video, or last video each honor the shortest video and shared trim',()=>{
  for(const kinds of [
    [['img',3],['video',4],['video',1.5]],
    [['video',2],['video',1.5],['img',3]],
    [['video',1.5],['img',3],['video',7]]
  ]){
    const {model,assets,c}=grid(kinds)
    assert.equal(total(model.clips),1.5)
    assert.equal(sourceLimit(c,assets),1.5)
    assert.deepEqual(paneVideos(c,assets),[...assets.values()].filter(a=>a.kind==='video'))
    c.start=.25;c.rate=1.25
    split(model.clips,.4)
    assert.equal(total(model.clips),1)
    assert.equal(at(model.clips,.6).time,1)
    assert.equal(model.clips[1].start,.75)
    assert.deepEqual(mediaKeys(model),['k0','k1','k2'])
  }
})

test('short photos never truncate a grid and repeated video keys use one decoder',()=>{
  const {c,assets}=grid([['img',3],['video',8],['img',3]])
  assert.equal(c.end,4)
  assert.equal(sourceLimit(c,assets),8)
  c.tiles.push('k1')
  assert.equal(paneVideos(c,assets).length,1)
  c.tiles.push('missing')
  assert.throws(()=>sourceLimit(c,assets),/every pane/)
  assets.set('missing',{kind:'audio'})
  assert.throws(()=>sourceLimit(c,assets),/every pane/)
})

test('video source dimensions win over CSS sizes and missing dimensions fail clearly',()=>{
  const rects=[]
  const ctx={canvas:{width:640,height:360},fillRect(){},drawImage(_,...rect){rects.push(rect)}}
  mosaic(ctx,[{naturalWidth:240,naturalHeight:640},{videoWidth:1280,videoHeight:720,width:320,height:180}])
  assert.equal(rects.length,2)
  assert.ok(rects[1][2]>1200)
  assert.ok(rects.every(rect=>rect.every(Number.isFinite)))
  assert.throws(()=>mosaic(ctx,[{videoWidth:0,videoHeight:0},{}]),/pane/)
})

test('mixed split-screen backups keep all sources, muted state and last audible level',async()=>{
  const {model,assets,c}=grid([['img',3],['video',2],['video',6]])
  c.volume=0;c.savedVolume=42
  const pass=crypto.randomUUID()
  const {project,media}=await unpack(await pack(model,assets,pass),pass)
  assert.deepEqual(project,model)
  assert.deepEqual(media.map(f=>f.type),['image/jpeg','video/mp4','video/mp4'])
  for(const value of [-1,151,'100',null,NaN]){
    c.savedVolume=value
    await assert.rejects(pack(model,assets,pass),/intact/)
  }
})
