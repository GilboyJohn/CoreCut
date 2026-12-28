// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {readDraft,matchFiles,assemble} from '../www/migration.js'
import {total,split,ease} from '../www/timeline.js'

const cut=(start,duration=2)=>({material_id:'v',target_timerange:{start:start*1e6,duration:duration*1e6},
  source_timerange:{start:1000000,duration:duration*2e6},clip:{transform:{x:.2,y:.5}}})
function sample(){
  return {canvas_config:{width:1080,height:1920},name:'Harbor',materials:{videos:[{id:'v',path:'C:\\private\\Sea.MP4'}],
    texts:[{id:'t',content:'{"text":"Morning"}'}]},tracks:[{type:'video',segments:[cut(2),cut(0)]},
    {type:'text',segments:[{...cut(1),material_id:'t'}]},{type:'audio',segments:[{}]}]}
}
const plan=m=>readDraft(JSON.stringify(m))
test('keeps timing, repeated references, volume, transform and editable titles, discards paths',()=>{
  const m=sample()
  m.tracks[0].segments[1].has_audio=false
  const p=plan(m)
  assert.deepEqual(p.files,['sea.mp4'])
  assert.equal(JSON.stringify(p).includes('private'),false)
  assert.deepEqual(p.titles.map(t=>[t.value,t.start,t.end]),[['Morning',1,3]])
  assert.equal(p.ratio,'9:16')
  assert.ok(p.notes.some(n=>n.includes('omitted')))
  const clips=assemble(p,new Map([['sea.mp4',{key:'K',kind:'video',length:6}]]),a=>({key:a.key}))
  assert.equal(total(clips),4)
  assert.deepEqual(clips.map(c=>[c.start,c.end,c.rate,c.volume,c.x,c.y]),[[1,5,2,0,10,-25],[1,5,2,100,10,-25]])
})
test('refuses encrypted, broken and ambiguous draft data',()=>{
  assert.throws(()=>readDraft('cipher text'),/unreadable/)
  assert.throws(()=>readDraft('{}'),/local tracks/)
  const m=sample()
  m.materials.videos.push({...m.materials.videos[0]})
  assert.throws(()=>plan(m),/Duplicate/)
  m.materials.videos.pop()
  m.tracks[0].segments[0].target_timerange.start=3000000
  assert.throws(()=>plan(m),/Gaps/)
  m.tracks[0].segments[0].target_timerange.start=1000000
  assert.throws(()=>plan(m),/overlapping/)
  m.tracks[0].segments=Array.from({length:33},(_,i)=>cut(i*2))
  assert.throws(()=>plan(m),/32/)
})
test('rejects negative source duration instead of treating it as an untrimmed clip',()=>{
  const m=sample()
  m.tracks[0].segments[0].source_timerange.duration=-1
  assert.throws(()=>plan(m),/clip timing/)
})
test('requires explicit matches and rejects missing, short or duplicate media',()=>{
  const p=plan(sample()),file={name:'Sea.MP4'}
  assert.throws(()=>matchFiles(p,[]),/Missing/)
  assert.throws(()=>matchFiles(p,[file,file]),/Two/)
  assert.equal(matchFiles(p,[{name:'extra.mp4'},file]).size,1)
  assert.throws(()=>assemble(p,new Map([['sea.mp4',{kind:'video',length:3}]]),()=>({})),/shorter/)
})
test('refuses filename collisions without exposing private draft locations',()=>{
  for(const source of [{path:'other/sea.mp4'},{path:'C:/private/SEA.MP4'},{material_name:'Sea.MP4'}]){
    const m=sample()
    m.materials.videos.push({id:'w',...source})
    m.tracks[0].segments[0].material_id='w'
    assert.throws(()=>plan(m),e=>/Different sources/.test(e.message)&&!/private|other|sea\.mp4/i.test(e.message))
  }
  const m=sample()
  m.materials.videos=[{id:'v',path:'one/é.mp4'},{id:'w',path:'two/e\u0301.mp4'}]
  m.tracks[0].segments[0].material_id='w'
  assert.throws(()=>plan(m),/Different sources/)
})
test('allows repeated references to one file and ignores unused materials',()=>{
  const m=sample()
  m.materials.videos.push({id:'w',path:'C:/private/Sea.MP4'},{id:'unused',path:'other/Sea.MP4'})
  m.tracks[0].segments[0].material_id='w'
  const p=plan(m)
  assert.deepEqual(p.files,['sea.mp4'])
  assert.equal(p.cuts.length,2)
  assert.equal(JSON.stringify(p).includes('private'),false)
  m.materials.videos=[{id:'v',material_name:'Café.mp4'},{id:'w',material_name:'Cafe\u0301.mp4'}]
  assert.throws(()=>plan(m),/Different sources/)
  m.tracks[0].segments[0].material_id='v'
  assert.deepEqual(plan(m).files,['café.mp4'])
})
test('flattened fallback is explicit for unsupported compound or hidden picture',()=>{
  for(const item of [{type:'compound'},{type:'draft'},{path:''}]){
    const m=sample()
    Object.assign(m.materials.videos[0],item)
    assert.throws(()=>plan(m),/nested/)
  }
})
test('splits preserve animated coordinates through repeated cuts on every curve',()=>{
  for(const curve of ['Linear','Ease in','Smooth','Ease out']){
    const original={curve,x:-30,toX:70,zoom:200,toZoom:100,start:0,end:6,rate:1}
    const clips=[original]
    split(clips,2);split(clips,4)
    for(const [i,c] of clips.entries())for(const k of [0,.4,.8,1]){
      const expected=-30+100*ease(original,(i+k)/3)
      assert.ok(Math.abs(c.x+(c.toX-c.x)*ease(c,k)-expected)<1e-8)
    }
    assert.throws(()=>split(Array(32).fill(original),1),/32/)
  }
})
