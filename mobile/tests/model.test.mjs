// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {at,total,split,timedTitles,preview,size} from '../www/timeline.js'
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
