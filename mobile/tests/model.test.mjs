// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {at,total,split,timedTitles,preview,previewSide,playbackClock,size} from '../www/timeline.js'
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
