// SPDX-License-Identifier: AGPL-3.0-or-later
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rate,localSound,checkLength,stereoWav} from '../www/soundtrack-pcm.js'

test('only a bounded local media file of the requested kind can be added',()=>{
  const file=(name,type)=>new File(['test'],name,{type})
  const original=file('voice.ogg','audio/ogg')
  assert.equal(localSound(original,'audio'),original)
  assert.equal(localSound(file('VIDEO.MP4',''),'video').type,'video/mp4')
  assert.equal(localSound(file('test.wav','application/octet-stream'),'audio').type,'audio/wav')
  assert.throws(()=>localSound(original,'video'))
  assert.throws(()=>localSound(file('remote.m3u8','audio/mpeg'),'audio'))
  assert.throws(()=>localSound(file('bad.mp4','text/html'),'video'))
  assert.throws(()=>localSound(file('voice.mp3','audio/mpegurl'),'audio'))
  assert.throws(()=>localSound(new File([],'empty.wav',{type:'audio/wav'}),'audio'))
  const big=file('big.ogg','audio/ogg')
  Object.defineProperty(big,'size',{value:32*1024**2+1})
  assert.throws(()=>localSound(big,'audio'),/32 MiB/)
  assert.throws(()=>localSound({name:'file',size:1},'audio'))
})

test('duration and channel bounds apply before packing decoded audio',()=>{
  checkLength(60)
  checkLength(.1)
  for(const n of [0,.01,60.001,Infinity,NaN])assert.throws(()=>checkLength(n))
  const audio={sampleRate:rate,length:rate,numberOfChannels:2}
  for(const extra of [{sampleRate:22050},{numberOfChannels:6},{length:0},{length:rate*60+1}]){
    assert.throws(()=>stereoWav({...audio,...extra}),/mono or stereo|60 seconds/)
  }
  assert.throws(()=>stereoWav({...audio,getChannelData:()=>new Float32Array()}),/Incomplete/)
})

test('WAV contains 48 kHz 16-bit little-endian interleaved stereo frames',async()=>{
  const left=new Float32Array(4800),right=new Float32Array(4800)
  left.set([1,-.5,-2,NaN])
  right.set([-.25,2,0,.5])
  const file=stereoWav({sampleRate:rate,length:left.length,numberOfChannels:2,getChannelData:c=>c?right:left})
  assert.equal(file.type,'audio/wav')
  assert.equal(file.size,44+4800*4)
  const bytes=Buffer.from(await file.arrayBuffer())
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.readUInt32LE(4),bytes.length-8)
  assert.equal(bytes.toString('ascii',8,16),'WAVEfmt ')
  assert.equal(bytes.readUInt16LE(20),1)
  assert.equal(bytes.readUInt16LE(22),2)
  assert.equal(bytes.readUInt32LE(24),48000)
  assert.equal(bytes.readUInt32LE(28),192000)
  assert.equal(bytes.readUInt16LE(32),4)
  assert.equal(bytes.readUInt16LE(34),16)
  assert.equal(bytes.toString('ascii',36,40),'data')
  assert.equal(bytes.readUInt32LE(40),4800*4)
  assert.deepEqual(Array.from({length:8},(_,i)=>bytes.readInt16LE(44+i*2)),[32767,-8192,-16384,32767,-32768,0,0,16384])
  assert.equal(left[2],-2)
})

test('mono sound reaches both sides, including the final sample',async()=>{
  const mono=new Float32Array(4800)
  mono[4799]=-.125
  const file=stereoWav({sampleRate:rate,length:mono.length,numberOfChannels:1,getChannelData:i=>{assert.equal(i,0);return mono}})
  const bytes=Buffer.from(await file.arrayBuffer())
  assert.equal(bytes.readInt16LE(bytes.length-4),-4096)
  assert.equal(bytes.readInt16LE(bytes.length-2),-4096)
})
