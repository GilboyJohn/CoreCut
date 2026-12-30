// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {designs,letterStyles,lettering,effects,makeTitles} from '../www/words-layouts.js'
import {writeLines,updateLines,withoutFillers,replaceWords,divideCaption,joinCaptions,subtitleText} from '../www/words-cues.js'
import {readCues} from '../www/web-cues.js'
import {pack,unpack} from '../www/backup.js'
import {frame} from '../www/timeline.js'

const clip={key:'photo',start:0,end:3,rate:1,volume:100,angle:0,flip:false,fit:'Fill',
  x:0,y:0,zoom:100,toX:0,toY:0,toZoom:100,light:100,contrast:100,sat:100,gray:0,sepia:0,blur:0,transition:'Cut'}

test('each title design produces independently editable layers that render and round-trip in a backup',async()=>{
  const all=[...designs,...letterStyles]
  assert.equal(new Set(all.map(d=>d.category+'/'+d.name)).size,all.length)
  assert.ok(designs.filter(d=>d.lines.length>1).length>=36)
  const titles=all.flatMap(d=>makeTitles(d,d.lines.map(t=>t.value),.25,2.75))
  const model={name:'Harbor',ratio:'16:9',clips:[clip],titles,sound:null,overlay:null}
  const secret=crypto.randomUUID()
  const assets=new Map([['photo',{file:new File(['scene'],'image.png',{type:'image/png'})}]])
  const restored=await unpack(await pack(model,assets,secret),secret)
  assert.deepEqual(restored.project,model)
  for(const sec of [.2,1,2.75]){
    const text=[]
    const ctx=new Proxy({canvas:{width:640,height:360},filter:'none',fillText:t=>text.push(t)},
      {get:(o,k)=>k in o?o[k]:()=>{}})
    frame(ctx,{width:0,height:0},null,model,sec,true)
    assert.deepEqual(text,sec===1?titles.map(t=>t.value):[])
  }
  const item=designs.find(d=>d.lines.length>1)
  assert.throws(()=>makeTitles(item,[''],0,2),/240/)
  assert.throws(()=>makeTitles(item,['Too\nmany\nlines\nfor\none\ntext\nlayer'],0,2),/six lines/)
  assert.throws(()=>makeTitles(item,[],1,1),/end after/)
})

test('local text effects stay within the portable title coordinates at both size limits',()=>{
  for(const name of effects)for(const size of [3,26]){
    const layers=lettering(name,'🌿 Cove','#ffff00','#ff00ff','serif','Lift',size).lines
    assert.ok(layers.length>=2)
    assert.equal(layers.at(-1).color,'#ffff00')
    assert.equal(layers[0].color,'#ff00ff')
    for(const t of layers){
      assert.equal(t.value,'🌿 Cove')
      assert.ok((t.x??50)>=0&&(t.x??50)<=100&&t.y>=0&&t.y<=100)
    }
  }
})

test('pasted lines keep their chosen boundaries, language and caption style without exceeding the text budget',()=>{
  const lines=writeLines(' Arrival \r\n  \n続き\n🌿',.1,2.79,'Lemon',3)
  assert.deepEqual(lines.map(t=>t.value),['Arrival','続き','🌿'])
  assert.equal(lines[0].start,.1)
  assert.equal(lines.at(-1).end,2.79)
  assert.equal(lines[0].end,lines[1].start)
  assert.equal(lines[1].end,lines[2].start)
  assert.ok(lines.every(t=>t.caption==='Lemon'))
  for(const [text,end,limit] of [['',2,1],['one\ntwo',2,1],['one\ntwo',.01,2],['x'.repeat(241),1,1],['x\n'.repeat(1001),99,4000]])
    assert.throws(()=>writeLines(text,0,end,'Classic',limit))
})

test('reviewing corrections leaves all originals intact and treats both sides of a replacement literally',()=>{
  const rows=['Um, hello.\nUh, again.','Summer  holidays','Uh','🌊\n\nPier 1','[A.*$] [a.*$]'].map(value=>({cue:{value}}))
  const originals=structuredClone(rows)
  assert.deepEqual([...updateLines(rows,withoutFillers).values()],['hello.\nagain.'])
  assert.deepEqual([...replaceWords(rows,'[a.*$]','$&').values()],['$& $&'])
  assert.throws(()=>replaceWords(rows,'Uh',''),/needs text/)
  assert.throws(()=>replaceWords(rows,' ','replace'),/text to find/)
  assert.throws(()=>replaceWords(rows,'hello','a'.repeat(240)),/240/)
  assert.deepEqual(rows,originals)
})

test('splitting uses the shortened timeline and preserves an editable tail. Merge rejects overlaps and long gaps',()=>{
  const cue={start:0,end:8,value:'One snow day',caption:'Lemon'}
  const [a,b]=divideCaption(cue,1,3)
  assert.equal(a.value,'One')
  assert.equal(b.value,'snow day')
  assert.equal(b.end,8)
  assert.equal(a.end,b.start)
  assert.deepEqual(joinCaptions(a,b),{...cue,value:'One\nsnow day'})
  assert.throws(()=>divideCaption(cue,3.5,3),/playhead/)
  assert.throws(()=>joinCaptions(a,{...b,start:.5}),/overlap/)
  assert.throws(()=>joinCaptions(a,{...b,start:3.1}),/two seconds/)
  assert.equal(cue.value,'One snow day')
})

test('SRT, VTT and plain text exports keep cue boundaries and literal markup separate from the file format',()=>{
  const stamp=ms=>new Date(ms).toISOString().slice(11,23).replace('.',',')
  const cue={value:'A & B\n\n<track> &lt; text'},lines=[{cue,start:175,stop:2100}]
  const vtt=subtitleText(lines,'vtt',stamp)
  assert.match(vtt,/WEBVTT\n\n00:00:00.175 --> 00:00:02.100\nA &amp; B\n&lt;track&gt; &amp;lt; text/)
  assert.deepEqual(readCues('captions.vtt',vtt,4),[{value:'A & B\n<track> &lt; text',start:.175,end:2.1,y:83}])
  assert.equal(subtitleText(lines,'txt',stamp),cue.value+'\n')
  assert.match(subtitleText(lines,'srt',stamp),/^1\n00:00:00,175 --> 00:00:02,100\nA & B\n<track>/)
})
