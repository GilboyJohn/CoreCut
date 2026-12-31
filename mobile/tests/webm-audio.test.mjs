// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {mix} from '../www/encode.js'
import {captionAudio,phrases} from '../www/auto-captions.js'
import {pcm} from '../www/local-speech.js'
import {photoTrack} from '../www/webm.js'
import {mp4Track,scale} from '../www/movie.js'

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
test('a complete silent MP4 track table survives hundreds of following fragments',async t=>{
  globalThis.OfflineAudioContext=class{decodeAudioData(){throw Error('unsupported')}}
  t.after(()=>{delete globalThis.OfflineAudioContext})
  const movie=()=>{
    const track=mp4Track(320,180,1/24,24)
    track.jpeg(new Blob(['photo'],{type:'image/jpeg'}),0)
    return track
  }
  const padding=Array(260).fill(Uint8Array.of(0,0,0,8,102,114,101,101))
  const silent=movie().finish()
  assert.equal(await render(new Blob([silent,...padding])),undefined)
  const withSound=movie().finish({blob:new Blob([new Uint8Array(8000)]),step:1,count:2000})
  for(const file of [new Blob([withSound,...padding]),silent.slice(0,80),new Blob([...padding,silent])])
    await assert.rejects(render(file),/Audio could not be decoded/)
})

test('a long unchanged soundtrack uses one decoded buffer and keeps channel order and limits',async t=>{
  const duration=445*scale,channels=[Float32Array.of(.25,.5),Float32Array.of(-.25,-.5)]
  const clip={key:'a',start:0,end:445,rate:1,volume:100}
  const file=new Blob(['audio'])
  const asset={el:{audioTracks:{length:1}},length:445,kind:'video',file}
  const assets=new Map([['a',asset]])
  let count=1
  globalThis.OfflineAudioContext=class{
    constructor(_,len){assert.equal(len,1)}
    async decodeAudioData(){return {length:duration,numberOfChannels:count,getChannelData:i=>channels[i]}}
  }
  t.after(()=>{delete globalThis.OfflineAudioContext})
  const run=(changes={},direct=true)=>mix({clips:[{...clip,...changes}]},assets,duration,new AbortController().signal,direct)
  for(count of [1,2]){
    const result=await run()
    assert.equal(result.length,duration)
    assert.equal(result.getChannelData(0).buffer,channels[0].buffer)
    assert.equal(result.getChannelData(1).buffer,channels[count-1].buffer)
  }
  for(const changes of [{rate:2},{start:3},{volume:70}])await assert.rejects(run(changes),/too large/)
  await assert.rejects(run({},false),/too large/)
  asset.file={size:257*1024*1024}
  await assert.rejects(run(),/too large/)
})
test('local captions reuse mono and stereo samples while honoring padding and edited audio',async t=>{
  const clip={key:'a',start:0,end:1,rate:1,volume:100}
  const asset={el:{audioTracks:{length:1}},length:1,kind:'video',file:new Blob(['sound'])}
  const assets=new Map([['a',asset]]),signal=new AbortController().signal
  let channels,rendered=0
  const mixed={sampleRate:scale,numberOfChannels:2,length:scale}
  globalThis.OfflineAudioContext=class{
    constructor(_,frames){this.frames=frames}
    async decodeAudioData(){
      return {length:channels[0].length,numberOfChannels:channels.length,getChannelData:i=>channels[i]}
    }
    createBufferSource(){return {connect(){},start(){},stop(){},playbackRate:{}}}
    createGain(){return {connect(){},gain:{}}}
    async startRendering(){assert.equal(this.frames,scale);rendered++;return mixed}
  }
  t.after(()=>{delete globalThis.OfflineAudioContext})
  const run=(changes={},builtin=true)=>captionAudio({clips:[{...clip,...changes}]},assets,1,signal,builtin)
  for(const count of [1,2]){
    for(const frames of [scale-128,scale,scale+128]){
      channels=Array.from({length:count},()=>new Float32Array(frames).fill(.25))
      const audio=await run()
      assert.equal(audio.length,Math.min(frames,scale))
      assert.equal(audio.duration,audio.length/scale)
      assert.equal(audio.getChannelData(1).buffer,channels[count-1].buffer)
      const spans=phrases(audio)
      assert.deepEqual(spans,[{start:0,end:audio.duration}])
      assert.ok(pcm(audio,spans[0]).every(s=>s===8192))
    }
  }
  assert.equal(rendered,0)
  assert.equal(await run({volume:0}),undefined)
  assert.equal(await run({volume:55}),mixed)
  assert.equal(await run({start:.1}),mixed)
  assert.equal(await run({},false),mixed)
  channels.push(channels[0])
  assert.equal(await run(),mixed)
  assert.equal(rendered,4)
})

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
