// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {readCues,cutCue} from '../www/web-cues.js'
import {total} from '../www/timeline.js'
const take=(name,body)=>readCues(name,body,4).map(({start,end,value})=>[start,end,value])
test('LRC applies offsets, handles repeated time tags and stops at the last empty line',()=>{
  assert.deepEqual(take('song.lrc','[offset:-50]\r\n[00:01.05][00:03.05]Echo\n[00:02.05]Next\n[00:03.55]'),
    [[1,2,'Echo'],[2,3,'Next'],[3,3.5,'Echo']])
})
test('Long timestamp sequences and malformed lines stay within the per-cue text budget',()=>{
  assert.deepEqual(take('large.lrc','[00:01.00]'.repeat(100)+'x'.repeat(6000)),[[1,4,'x'.repeat(240)]])
  assert.deepEqual(take('long.srt','9'.repeat(24000)+'\n\n00:00:01,000 --> 00:00:02,000\n'+'<'.repeat(24000)),[[1,2,'<'.repeat(240)]])
})
test('ASS keeps commas and line breaks without drawing, scripts or style data',()=>{
  const lines=['[Events]','Format: Layer, Start, End, Style, Text',
    'Dialogue: 0,0:00:01.22,0:00:07.00,Demo,{\\b1}Hello, world\\NYes',
    'Dialogue: 0,0:00:01.50,0:00:02.00,Demo,{\\p1}m 0 1 l 2 3',
    '[Fonts]','Dialogue: 0,0:00:00.11,0:00:03.11,Demo,Ignore']
  assert.deepEqual(take('example.ASS',lines.join('\n')),[[1.22,4,'Hello, world\nYes']])
})
test('VTT settings, NOTE blocks, tags, SRT and invalid cues',()=>{
  assert.deepEqual(take('a.vtt','WEBVTT\n\nNOTE\n00:00.000 --> 00:02.000\nSkip\n\n1\n00:00.500 --> 00:02.000 align:left\n<i>First</i>'),[[.5,2,'First']])
  assert.deepEqual(take('sample.srt','1\n00:00:00,000 --> 00:00:02,500\nExample'),[[0,2.5,'Example']])
  assert.deepEqual(take('bad.lrc','[01:99.00]No'),[])
  assert.throws(()=>take('long.lrc','X'.repeat(1048577)),/under 1 MB/)
})
const clip={key:'one',start:1,end:9,rate:2,x:0,toX:80,transition:'Fade'}
const project={clips:[clip],titles:[{start:1,end:2,caption:'Classic'},{start:.1,end:2.5},{start:2.5,end:3.5}],overlay:{start:2,end:3}}
test('Transcript cuts preserve source timing, speed, keyframe curve and the original project',()=>{
  const ref=structuredClone(project)
  const edited=cutCue(project,0)
  assert.deepEqual(edited.clips.map(c=>[c.start,c.end,c.x,c.toX,c.transition]),[[1,3,0,20,'Fade'],[5,9,40,80,'Cut']])
  assert.deepEqual(edited.titles,[{start:.1,end:1.5},{start:1.5,end:2.5}])
  assert.deepEqual(edited.overlay,{start:1,end:2})
  assert.deepEqual(project,ref)
})
test('Cuts across clips handle visible boundaries and overlays contained within the cut',()=>{
  const draft={...project,clips:[clip,clip,clip],titles:[{start:2,end:9,caption:'Lemon'}]}
  const result=cutCue(draft,0)
  assert.equal(total(result.clips),5)
  assert.equal(result.overlay,null)
  assert.equal(cutCue({...draft,titles:[{start:4,end:8,caption:'Classic'}]},0).clips.length,2)
})
test('Refuse invalid, over-limit, full timeline and unsynchronised music edits',()=>{
  assert.throws(()=>cutCue({...project,sound:{key:'music'}},0),/soundtrack/)
  assert.throws(()=>cutCue({...project,clips:Array(32).fill(clip)},0),/32-clip/)
  assert.throws(()=>cutCue({...project,titles:[{start:0,end:4,caption:'Classic'}]},0),/at least one/)
  assert.throws(()=>cutCue(project,2),/caption/)
})
