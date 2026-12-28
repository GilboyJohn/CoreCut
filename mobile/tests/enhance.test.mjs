// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze} from '../www/enhance.js'
const grays=vs=>vs.flatMap(v=>[v,v,v,255])
test('adapts exposure and contrast to a frame without adding color to monochrome',()=>{
  assert.ok(analyze(grays([5,20,40])).light>100)
  assert.ok(analyze(grays([180,205,240])).light<100)
  const flat=analyze(grays([100,128,145]))
  assert.ok(flat.contrast>100)
  assert.equal(flat.sat,100)
  assert.deepEqual(flat,analyze([...grays([100,128,145]),255,0,0,0]))
})
test('honors existing slider bounds, handles uniform shadows, and rejects empty frames',()=>{
  assert.throws(()=>analyze([0,0,0,0]),/visible/)
  for(const color of [grays([0]),grays([255]),[255,0,0,255],grays([0,5,254,255])]){
    const {light,contrast,sat}=analyze(color)
    assert.ok(light>=80&&light<=140&&contrast>=94&&contrast<=123&&sat>=90&&sat<=119)
  }
})
