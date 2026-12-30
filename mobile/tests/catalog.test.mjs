// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {editions} from '../www/editions.js'
import {storyboards} from '../www/storyboards.js'
import {editorEffects as effects,editorTransitions as transitions} from '../www/motion-palette.js'
import {templates,looks} from '../www/catalog.js'
import {rows,mediaKeys,mosaic} from '../www/layouts.js'
import {readLayout,applyTemplate,lengthOf} from '../www/presets.js'
import {pack,unpack} from '../www/backup.js'
import {total,split} from '../www/timeline.js'
import {readFileSync} from 'node:fs'

function apply(t){
  const files=t.art.map((_,i)=>new File([String(i)],i+'.jpg',{type:'image/jpeg'}))
  const clips=files.map((_,i)=>({key:'k'+i,start:0,end:3,rate:1,volume:100,angle:0,fit:'Fill',flip:false,x:0,y:0,toX:0,toY:0,zoom:100,blur:0,transition:'Cut'}))
  const model={ratio:t.ratio,titles:[],clips,sound:null,overlay:null}
  applyTemplate(t,model,files)
  return {model,assets:new Map(files.map((file,i)=>['k'+i,{file}]))}
}
test('all mobile and desktop starter names and recipes agree',()=>{
  const catalog=JSON.parse(readFileSync(new URL('../../src/crates/corecut-host/src/templates/catalog.json',import.meta.url)))
  assert.deepEqual({templates,looks},catalog)
  assert.equal(new Set(templates.map(t=>t.name)).size,600)
  assert.equal(Object.keys(looks).length,40)
  assert.equal(new Set(Object.values(looks).map(grade=>grade.join(','))).size,40)
  assert.deepEqual(new Set(templates.map(t=>t.look)),new Set(Object.keys(looks)))
  assert.deepEqual(templates.slice(0,6).map(t=>apply(t).model.clips[0].sat),[115,118,92,115,105,90])
  for(const t of templates){
    assert.ok(Object.hasOwn(looks,t.look))
    assert.ok(t.art.every(i=>Number.isInteger(i)&&i>=0&&i<6))
    const {model}=apply(t)
    assert.ok(Math.abs(total(model.clips)-lengthOf(t))<1e-6)
    assert.equal(mediaKeys(model).length,t.art.length)
    assert.equal(model.titles.length,(t.title?1:0)+(t.cuts?.filter(c=>c.text).length??0))
    assert.ok(model.clips.every(c=>c.toZoom>=100&&c.sat>=0))
  }
})
test('64 stories use distinct shot rhythms, transitions, framing and timed titles',()=>{
  // Ignore names, sample images, grades and even global speed changes.
  const timing=t=>(t.durations??t.art.map(()=>t.seconds)).map(n=>Math.round(n/t.seconds*1000)).join(',')
  const prior=new Set([...templates.filter(t=>!t.cuts),...editions].map(timing))
  const stories=templates.filter(t=>t.cuts)
  assert.equal(stories.length,64)
  for(const t of stories){
    assert.ok(!prior.has(timing(t)),t.name)
    prior.add(timing(t))
    assert.equal(t.cuts.length,t.art.length-1)
    assert.equal(t.durations.length,t.art.length)
    assert.equal(t.seconds,t.durations[0])
    const {model}=apply(t)
    let at=0,labels=0
    for(const [i,c] of model.clips.entries()){
      const cut=t.cuts[i-1]
      assert.equal(c.end,t.durations[i])
      assert.ok(c.end>=.4&&c.end<=60&&Math.abs(Math.round(c.end*30)-c.end*30)<1e-8,t.name)
      assert.equal(c.transition,cut?.transition??'Cut')
      assert.equal(c.toZoom,cut?.zoom??t.zoom)
      const text=i?cut.text:t.title
      if(text){
        const title=model.titles[labels++]
        assert.equal(title.start,at)
        assert.equal(title.end,at+c.end)
        assert.equal(title.value,text)
        assert.ok(c.end>=1)
      }
      at+=c.end
    }
    assert.ok(labels>=2)
    assert.equal(model.titles.length,labels)
  }
})
test('replacement footage retimes shot titles and survives a backup',async()=>{
  const t=templates.find(t=>t.name==='Creator week in review')
  const {model,assets}=apply(t)
  model.titles=[]
  model.clips[0].end=.3
  model.clips[3].end=.2
  model.clips[6].end=.9
  applyTemplate(t,model,t.art.map(()=>({type:'video/mp4'})))
  assert.deepEqual(model.titles.map(t=>[t.value,Math.round(t.start*30),Math.round(t.end*30)]),
    [['My week',0,9],['Midweek',54,93],['The weekend',144,171]])
  const pass=crypto.randomUUID()
  assert.deepEqual((await unpack(await pack(model,assets,pass),pass)).project,model)
})
test('2 to 9 panes get non-overlapping crop windows without skipped sources',()=>{
  for(let n=2;n<=9;n++){
    assert.equal(rows(n).reduce((a,b)=>a+b),n)
    const drawn=[],photos=Array.from({length:n},(_,i)=>({id:i,naturalWidth:i%2?240:1500,naturalHeight:900}))
    const ctx={canvas:{width:721,height:1281},fillRect(){},drawImage(img,sx,sy,sw,sh,x,y,w,h){
      assert.ok(sx>=-1e-6&&sy>=-1e-6&&sw<=img.naturalWidth+.001&&sh<=901)
      assert.ok(x>=0&&y>=0&&x+w<=721&&y+h<=1281)
      assert.ok(drawn.every(p=>x>=p.x+p.w||y>=p.y+p.h||x+w<=p.x||y+h<=p.y))
      drawn.push({id:img.id,x,y,w,h})
    }}
    mosaic(ctx,photos)
    assert.deepEqual(drawn.map(p=>p.id),photos.map(p=>p.id))
  }
})
test('a split grid and its backup retain nine originals without duplicates',async()=>{
  const {model,assets}=apply(templates.at(-1))
  split(model.clips,2)
  const pass=crypto.randomUUID()
  const {project,media,keys}=await unpack(await pack(model,assets,pass),pass)
  assert.deepEqual(project,model)
  assert.equal(media.length,9)
  assert.deepEqual(keys,[...assets.keys()])
  model.clips[0].tiles.push('extra')
  await assert.rejects(pack(model,assets,pass),/intact/)
})
test('nested saved layouts preserve timing and position without copying private strings',()=>{
  const child={canvas_config:{width:1080,height:1920},materials:{texts:[{id:'t',content:'PRIVATE',text_size:42}]},
    tracks:[{type:'text',segments:[{material_id:'t',target_timerange:{start:500000,duration:2500000},clip:{transform:{y:-.2,x:.2}}}]}]}
  const parent={materials:{drafts:[{id:'d',draft:child}],videos:[{path:'/PRIVATE'}]},tracks:[{type:'video',segments:[
    {extra_material_refs:['d'],target_timerange:{start:0,duration:2000000},clip:{transform:{x:.1,y:.1}}}]}]}
  const result=readLayout(JSON.stringify(parent))
  assert.equal(result.ratio,'9:16')
  assert.deepEqual(result.labels,[{value:'Your text',x:65,y:55,size:7,start:.5,end:2,color:'#ffffff',font:'sans-serif'}])
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/)
  assert.equal(apply(result).model.titles[0].end,2)
})
test('reject unreadable or unsupported presets instead of creating an empty layout',()=>{
  assert.throws(()=>readLayout('encrypted'),/unencrypted/)
  assert.throws(()=>readLayout('{"materials":{},"tracks":[]}'),/No supported/)
  const track=n=>({type:'video',segments:[{target_timerange:{duration:n*1e6,start:0}}]})
  assert.throws(()=>readLayout(JSON.stringify({materials:{},tracks:[track(1),track(2)]})),/equal/)
  const grid=readLayout(JSON.stringify({materials:{},tracks:[track(3),track(3),track(3)]}))
  assert.equal(grid.grid,true)
  assert.equal(lengthOf(grid),3)
})

test('500 mobile cuts differ in their actual edits, even without title, name and artwork',()=>{
  assert.equal(editions.length,500)
  const names=new Set(),cuts=new Set()
  for(const t of [...templates,...editions]){
    assert.ok(!names.has(t.name),t.name)
    names.add(t.name)
    const {model}=apply(t)
    const recipe=JSON.stringify([model.ratio,model.clips])
    if(editions.includes(t)){
      assert.ok(!cuts.has(recipe),t.name)
      assert.equal(t.durations.length,t.art.length)
      assert.ok(t.art.every(i=>Number.isInteger(i)&&i>=0&&i<18))
      assert.ok(model.clips.every(c=>c.end>0&&c.end<=60&&c.end>(c.entrance??0)))
      assert.ok(Math.abs(total(model.clips)-lengthOf(t))<1e-6)
      assert.equal(model.titles.length,1)
      assert.equal(model.titles[0].motion,t.entrance)
      assert.equal(model.titles[0].end,model.clips[0].end)
    }
    cuts.add(recipe)
  }
  assert.equal(names.size,1100)
})

test('24 original storyboards use real treatments, timed closing titles and different edits',()=>{
  const all=[...templates,...editions,...storyboards]
  assert.equal(new Set(all.map(t=>t.name)).size,1124)
  assert.equal(new Set(storyboards.map(t=>t.transition)).size,24)
  const edits=new Set()
  assert.equal(storyboards.length,24)
  for(const item of storyboards){
    const {model}=apply(item)
    assert.equal(model.titles.length,2)
    assert.equal(item.art.length,item.durations.length)
    assert.equal(model.clips.length,item.art.length)
    assert.ok(item.art.every(i=>Number.isInteger(i)&&i>=0&&i<18))
    assert.equal(model.clips[0].effect,item.effect)
    assert.equal(model.clips.at(-1).effect,item.effect)
    assert.equal(model.titles[0].value,item.title)
    assert.equal(model.titles.at(-1).value,item.closing)
    assert.equal(model.titles[0].end,item.durations[0])
    assert.equal(model.clips.at(-1).end,item.durations.at(-1))
    assert.ok(Math.abs(model.titles.at(-1).start-total(model.clips.slice(0,-1)))<1e-6)
    assert.ok(effects.includes(item.effect))
    assert.ok(transitions.includes(item.transition))
    assert.equal(model.clips[1].transition,item.transition)
    assert.equal(model.titles.at(-1).end,total(model.clips))
    assert.ok(model.titles.at(-1).start>=model.titles[0].end-1e-8)
    edits.add(JSON.stringify(model.clips))
  }
  assert.equal(edits.size,24)
})
test('imported text stays with its shot when earlier media is short',()=>{
  const range=(start,duration)=>({target_timerange:{start:start*1e6,duration:duration*1e6}})
  const layout=readLayout(JSON.stringify({
    materials:{texts:[{id:'t',content:'Private words'}]},
    tracks:[
      {type:'video',segments:[range(0,3),range(3,3)]},
      {type:'text',segments:[range(1.5,1),range(.5,3),range(3.25,1)].map(r=>({...r,material_id:'t'}))}
    ]
  }))
  const files=[{type:'video/mp4'},{type:'image/png'}]
  const project={titles:[],clips:[{end:1},{end:3}]}
  applyTemplate(layout,project,files)
  assert.deepEqual(project.titles.map(({start,end,value})=>[start,end,value]),[
    [.5,1.5,'Your text'],[1.25,2.25,'Your text']
  ])
})
test('storyboard titles follow shortened footage and survive a backup',async()=>{
  const t=storyboards[0]
  const {model,assets}=apply(t)
  model.titles=[]
  model.clips[0].end=.6
  model.clips.at(-1).end=.4
  applyTemplate(t,model,t.art.map(()=>({type:'video/mp4'})))
  assert.equal(model.titles[0].end,.6)
  assert.ok(Math.abs(model.titles[1].start-2.9)<1e-6)
  assert.ok(Math.abs(model.titles[1].end-3.3)<1e-6)
  const key=crypto.randomUUID()
  assert.deepEqual((await unpack(await pack(model,assets,key),key)).project,model)
})

test('a quick cut respects shorter original footage and survives backup',async()=>{
  const t=editions.find(t=>t.name==='Two step · Fast forward')
  const {model,assets}=apply(t)
  const key=crypto.randomUUID()
  assert.deepEqual((await unpack(await pack(model,assets,key),key)).project,model)
  model.titles=[]
  model.clips[0].end=.4
  applyTemplate(t,model,t.art.map(()=>({type:'video/mp4'})))
  assert.equal(model.clips[0].end,.4)
  assert.equal(model.titles[0].end,.4)
})
