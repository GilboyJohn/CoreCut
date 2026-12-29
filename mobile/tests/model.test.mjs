// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {at,total,split,timedTitles,preview,previewSide,playbackClock,size,holdUntil} from '../www/timeline.js'
import {seekPreview} from '../www/layouts.js'
test('preview holds end at cuts, movement, overlays, captions and both fade edges',()=>{
  const c={start:1,end:21,rate:2,x:0,toX:0,y:0,toY:0,zoom:100,toZoom:100,transition:'Cut'}
  const m={clips:[c,{...c}],titles:[]}
  const next=t=>holdUntil(m,at(m.clips,t),t)
  assert.equal(next(0),10)
  assert.equal(next(10),20)
  c.toZoom=105;assert.equal(next(3),3)
  c.toZoom=100;c.transition='Wipe';c.entrance=.5
  assert.equal(next(.25),.25);assert.equal(next(.5),10)
  m.overlay={start:7,end:8}
  m.titles=[{start:4,end:6,fade:.25},{start:1,end:3,motion:'Pop'}]
  assert.deepEqual([.5,1,1.3,1.6,3,4,4.2,4.3,5.8,6,7,8].map(next),
    [1,1,1.3,3,4,4,4.2,5.75,5.8,7,8,10])
})
test('a burst of scrubs decodes only the first and last targets and draws one complete grid',()=>{
  function video(length){
    let t=0
    const el={seeking:false,requests:[],get currentTime(){return t},
      set currentTime(value){t=value;this.requests.push(t);this.seeking=true},
      complete(){this.seeking=false;this.onseeked?.()}}
    return {el,length}
  }
  const a=video(20),b=video(5),draws=[]
  let revision=0
  const request=t=>{
    const id=++revision
    seekPreview([a,b],t,()=>revision===id,()=>draws.push(t))
  }
  request(0)
  for(let i=1;i<=100;i++)request(i/10)
  assert.deepEqual(draws,[0])
  a.el.complete();b.el.complete()
  assert.deepEqual(a.el.requests,[.1,10])
  assert.deepEqual(b.el.requests,[.1,4.999])
  b.el.complete();assert.deepEqual(draws,[0])
  a.el.complete();assert.deepEqual(draws,[0,10])
  request(3);request(4);revision++
  a.el.complete();b.el.complete()
  assert.deepEqual(draws,[0,10])
  assert.equal(a.el.onseeked,null)
  assert.deepEqual(a.el.requests,[.1,10,3])
})
test('split a trimmed, double-speed clip without changing duration',()=>{
  const items=[{start:2,end:8,rate:2,transition:'Slide'}]
  assert.equal(split(items,1),1)
  assert.equal(items[0].end,4)
  assert.equal(items[1].start,4)
  assert.equal(items[1].transition,'Cut')
  assert.equal(at(items,1).i,1)
  assert.equal(at(items,1.5).time,5)
  assert.equal(total(items),3)
  assert.throws(()=>split(items,0))
  assert.throws(()=>split(items,3))
})
test('SRT captions are bounded, plain text and clipped to the edit',()=>{
  const cues=timedTitles('1\r\n00:00:00,500 --> 00:00:03,000\r\n<b>🌊</b>\r\n\r\n2\r\n00:00:05,000 --> 00:00:06,000\r\nout',2)
  assert.equal(cues.length,1)
  assert.equal(cues[0].start,.5)
  assert.equal(cues[0].end,2)
  assert.equal(cues[0].value,'🌊')
  assert.deepEqual(timedTitles('invalid',4),[])
})
test('preview budgets and export resolution are independent',()=>{
  assert.deepEqual(preview('Auto',16,16,true),[360,15])
  assert.deepEqual(preview('Auto',2,8,false),[360,15])
  assert.deepEqual(preview('Auto',12,2,false),[360,15])
  assert.deepEqual(preview('Auto',6,6,false),[720,24])
  assert.deepEqual(preview('Auto',8,8,false),[1080,30])
  assert.deepEqual(preview('Economy',16,16,false),[360,15])
  assert.deepEqual(size('9:16',1080),[1080,1920])
  assert.deepEqual(size('16:9',480),[854,480])
})
test('Auto uses the displayed picture area, follows rotation and respects the device budget',()=>{
  assert.equal(previewSide(1920,1080,1080,390*3,419*3),720)
  assert.equal(previewSide(1080,1920,1080,419*3,390*3),720)
  assert.equal(previewSide(1920,1080,1080,2400,1200),1080)
  assert.equal(previewSide(1280,720,720,2400,1200),720)
  assert.equal(previewSide(640,360,360,800,800),360)
  assert.equal(previewSide(1920,1080,1080,0,0),1080)
})
test('a rounded frame deadline is consumed only once, including at 120 Hz',()=>{
  for(const fps of [15,24,30,60]){
    const next=playbackClock(fps)
    const paints=Array.from({length:120},(_,i)=>next(i*1000/120-.1,1080))
    assert.equal(paints.filter(Boolean).length,fps)
  }
  const next=playbackClock(30)
  assert.deepEqual([0,33.2,41,50,66.6,450,451].map(ms=>next(ms,720)),[720,720,null,null,720,720,null])
})
test('Auto steps down for sustained missed frames only, never on manual tiers or the next play',()=>{
  const auto=playbackClock(30,true),fixed=playbackClock(30)
  const times=[0,100,133,167,267,367,467,567,667,767,867,967,1067]
  assert.deepEqual(times.map(t=>auto(t,1080)),[1080,1080,1080,1080,1080,1080,720,720,720,480,480,480,360])
  assert.ok(times.every(t=>fixed(t,1080)===1080))
  assert.equal(playbackClock(30,true)(0,1080),1080)
})
