// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {boundaries,command,trimTo,nearestCut,insertStill} from '../www/timeline-commands.js'
import {pcm,recognize} from '../www/local-speech.js'

const sample={start:2,end:10,rate:2,x:0,toX:80,transition:'Fade'}
test('accelerators work with Windows and Mac keys without hijacking modified keys',()=>{
  for(const key of ['ctrlKey','metaKey']){
    assert.equal(command({key:'b',[key]:true}),'split')
    assert.equal(command({key:'z',[key]:true,shiftKey:true}),'redo')
    assert.equal(command({key:'d',[key]:true}),'duplicate')
    assert.equal(command({key:'-',[key]:true}),undefined)
  }
  assert.equal(command({key:'ArrowLeft',shiftKey:true}),'prevSecond')
  assert.equal(command({key:'?',shiftKey:true}),'help')
  for(const prop of ['defaultPrevented','isComposing','repeat','altKey'])
    assert.equal(command({key:'q',[prop]:true}),undefined)
})
test('magnetic scrubbing measures pixels against the current zoom and cue times',()=>{
  const model={clips:[sample,sample],titles:[{start:1,end:2}]}
  assert.deepEqual(boundaries(model.clips),[0,4,8])
  assert.equal(nearestCut(model,4.02,800),4)
  assert.equal(nearestCut(model,1.01,800),1)
  assert.equal(nearestCut(model,4.02,8000),4.02)
})
test('trim and inserted still preserve timing, motion and immutable history',()=>{
  const a=trimTo(sample,1,'left'),b=trimTo(sample,1,'right')
  assert.equal(a.start,4);assert.equal(b.end,4);assert.equal(a.x,20)
  const still={start:0,end:2,rate:1}
  const {clips,index}=insertStill([sample,sample],1,1,still)
  assert.equal(index,2)
  assert.deepEqual(boundaries(clips),[0,4,5,7,10])
  assert.equal(clips[1].toX,clips[3].x)
  assert.throws(()=>insertStill(Array(31).fill(sample),1,1,still))
  assert.throws(()=>trimTo(sample,0,'left'))
  assert.equal(sample.start,2)
})
test('the offline speech input is 16 kHz mono with clipped peaks and cancellation releases the worker',async()=>{
  const buffer=new Float32Array(48000).fill(1)
  const audio={sampleRate:48000,length:48000,numberOfChannels:2,getChannelData:()=>buffer}
  const samples=pcm(audio,{start:.25,end:.75})
  assert.equal(samples.length,8000)
  assert.ok(samples.every(x=>x===32767))
  let released=false
  const old=global.Worker
  try{
    global.Worker=class{terminate(){released=true}}
    await assert.rejects(recognize(audio,[{}],AbortSignal.abort(),()=>{}),{name:'AbortError'})
    assert.equal(released,true)
  }finally{global.Worker=old}
})
test('worker pins the exact model and engine and does not compile JS strings',()=>{
  const load=file=>readFileSync(new URL('../www/'+file,import.meta.url))
  const glue=load('speech-runtime.js').toString()
  for(const name of ['speech.wasm','speech-en.bin']){
    assert.ok(glue.includes(createHash('sha256').update(load(name)).digest('hex')))
  }
  assert.doesNotMatch(glue,/new Function\(|\beval\(/)
  assert.ok(WebAssembly.validate(load('speech.wasm')))
})
test('each guide includes a static cover and a real looping GIF',()=>{
  for(const name of ['trim','split','captions','zoom']){
    const load=ext=>readFileSync(new URL('../www/help-'+name+'.'+ext,import.meta.url))
    const gif=load('gif')
    assert.equal(gif.subarray(0,6).toString(),'GIF89a')
    assert.ok(gif.includes('NETSCAPE2.0'))
    assert.ok(gif.indexOf(Buffer.from([33,249,4]))<gif.lastIndexOf(Buffer.from([33,249,4])))
    assert.equal(load('png').subarray(1,4).toString(),'PNG')
  }
})
