// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {mix} from '../www/encode.js'
import {photoTrack} from '../www/webm.js'

function fixture(){
  const track=photoTrack(320,180,1/24,24)
  track.add({type:'key',timestamp:0,byteLength:3,copyTo(target){target.set([0,1,2])}})
  return track.finish()
}
// Chromium's MediaRecorder can leave both Segment and Cluster sizes open.
function recording(types,openTracks=false){
  const element=(id,...data)=>[...id,128+data.length,...data]
  const open=[1,255,255,255,255,255,255,255]
  const header=element([26,69,223,163],...element([66,130],119,101,98,109))
  const entries=types.flatMap(n=>element([174],...element([131],n)))
  const tracks=[22,84,174,107,...(openTracks?open:[128+entries.length]),...entries]
  const cluster=[31,67,182,117,...open,1]
  return new Blob([new Uint8Array([...header,24,83,128,103,...open,...tracks,...cluster])])
}
function render(file,el={}){
  const clip={key:'clip',start:0,end:1/24,volume:100,rate:1}
  const assets=new Map([['clip',{kind:'video',el,length:clip.end,file}]])
  return mix({clips:[clip]},assets,2000,new AbortController().signal)
}
test('unmuted video-only WebM skips audio decoding only with complete track metadata',async()=>{
  let calls=0
  globalThis.OfflineAudioContext=class{
    decodeAudioData(){calls++;return Promise.reject(Error('unsupported'))}
  }
  try{
    const file=fixture()
    assert.equal(await render(file),undefined)
    const live=recording([1])
    assert.equal(await render(live),undefined)
    assert.equal(calls,0)
    const broken=new Uint8Array(await file.arrayBuffer())
    broken[4]=0
    const uncertain=[file.slice(0,64),new Blob([broken]),new Blob([file,file]),
      recording([1],true),live.slice(0,-2),recording([])]
    for(const clip of uncertain){
      await assert.rejects(render(clip),/Audio could not be decoded/)
    }
    await assert.rejects(render(file,{audioTracks:{length:1}}),/Audio could not be decoded/)
    assert.equal(calls,uncertain.length+1)
  }finally{delete globalThis.OfflineAudioContext}
})
test('a WebM track after video reaches the decoder and participates in the mix',async()=>{
  const file=recording([1,2])
  const audio={length:2000,numberOfChannels:2}
  let played=false
  globalThis.OfflineAudioContext=class{
    async decodeAudioData(){return audio}
    createBufferSource(){return {playbackRate:{},connect(){},start(){played=this.buffer===audio},stop(){}}}
    createGain(){return {gain:{},connect(){}}}
    async startRendering(){return audio}
  }
  try{
    assert.equal(await render(file),audio)
    assert.ok(played)
    globalThis.OfflineAudioContext.prototype.decodeAudioData=async()=>{throw Error('unsupported codec')}
    await assert.rejects(render(file),/Audio could not be decoded/)
  }finally{delete globalThis.OfflineAudioContext}
})
