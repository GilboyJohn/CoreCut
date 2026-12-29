// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {profile,dimensions,estimate,exportSize,timeLeft,gifSizes,loopEstimate} from '../www/export-options.js'
import {frameCount,scale,mp4Track} from '../www/movie.js'
import {gifTrack} from '../www/gif.js'
import {midpoints} from '../www/flow.js'
import {videoConfig} from '../www/encode.js'
import {correct} from '../www/retouch.js'

test('all five MP4 rates keep the same clock and frame ceiling',()=>{
  for(const fps of [24,25,30,50,60]){
    const track=mp4Track(640,480,2,fps)
    assert.equal(scale%fps,0)
    assert.equal(track.count,2*fps)
    assert.equal(track.duration,2*scale)
    assert.equal(frameCount(216000/fps,fps),216000)
    assert.throws(()=>frameCount(216001/fps,fps),/216,000/)
    assert.equal(profile(3840,2160,fps,0).bitrate,Math.min(60000000,Math.round(3840*2160*fps*.17)))
  }
  for(const fps of [0,20,23.976,29.97,48,120])assert.throws(()=>frameCount(2,fps))
})

test('GIF quality choices respect the encoder edge limit and the size estimate uses real sample bytes',()=>{
  for(const ratio of ['1:1','16:9','9:16','2:1']){
    for(const height of gifSizes(ratio)){
      const [w,h]=dimensions(ratio,height)
      assert.ok(Math.max(w,h)<=960)
      assert.equal(gifTrack(w,h,10,15).count,150)
    }
  }
  assert.ok(gifSizes('1:1').includes(640))
  assert.ok(!gifSizes('9:16').includes(640))
  assert.equal(loopEstimate(0,5),'48 MiB limit')
  assert.equal(loopEstimate(262144,8),'≈ 2.0 MiB')
  assert.match(loopEstimate(512000,150),/48 MiB/)
})

test('UHD keeps aspect, chooses a suitable encoder level and honours user bitrate',()=>{
  assert.deepEqual(dimensions('9:16',2160),[2160,3840])
  assert.deepEqual(dimensions('16:9',2160),[3840,2160])
  assert.deepEqual(dimensions('2:1',2160),[3840,1920])
  assert.deepEqual(dimensions('1:1',1440),[1440,1440])
  assert.deepEqual(profile(3840,2160,30,32),{level:'33',bitrate:32000000})
  assert.deepEqual(profile(3840,2160,60,0),{level:'34',bitrate:60000000})
  assert.throws(()=>profile(7680,4320,60,0))
  assert.equal(estimate(30,8000000,true),'29.2 MiB')
  assert.equal(timeLeft(65.5),'1m 6s')
})
test('Motion JPEG only shows a bitrate estimate for an available WebM alternative',()=>{
  const clip={seconds:4,bitrate:1700000,audio:false}
  const jpeg=exportSize(clip)
  assert.equal(jpeg.summary,'Motion JPEG')
  assert.equal(jpeg.advice,'No size estimate for Motion JPEG. MP4 limit 192 MiB.')
  const option=exportSize({...clip,webm:true})
  assert.equal(option.summary,'Motion JPEG')
  assert.match(option.advice,/only to WebM .about 0.8 MiB/)
  assert.equal(exportSize({...clip,avc:true}).summary,'H.264 ≈ 0.8 MiB')
  assert.equal(exportSize({...clip,high:true}).summary,'Unavailable')
})
test('a missing or incompatible encoder never promises UHD',async()=>{
  const signal=new AbortController().signal
  assert.equal(await videoConfig(3840,2160,60,signal),null)
  globalThis.VideoFrame=class {}
  globalThis.VideoEncoder={isConfigSupported:async c=>({supported:c.framerate<60})}
  try{
    assert.equal(await videoConfig(3840,2160,60,signal),null)
    const config=await videoConfig(3840,2160,30,signal,24)
    assert.equal(config.bitrate,24000000)
    assert.equal(config.codec,'avc1.42E033')
  }finally{delete globalThis.VideoEncoder;delete globalThis.VideoFrame}
})
test('GIF is bounded and requires every frame',async()=>{
  assert.throws(()=>gifTrack(1080,1920,1,10))
  assert.throws(()=>gifTrack(240,240,11,10))
  const job=gifTrack(12,8,.2,10)
  assert.equal(job.count,2)
  assert.throws(()=>job.add(new Uint8Array(7)))
  job.add(new Uint8Array(384))
  assert.throws(()=>job.finish())
  job.add(new Uint8Array(384).fill(255))
  const file=job.finish()
  assert.equal(file.type,'image/gif')
  assert.equal(await file.slice(0,6).text(),'GIF89a')
  assert.equal(await file.slice(-1).text(),';')
})
test('flow follows moving texture but excludes hard scene changes',()=>{
  const a=Uint8Array.from({length:4096},(_,n)=>((n*1237+11)%929)%256)
  const b=a.map((_,i)=>a[Math.max(0,i-4)])
  const result=midpoints(a,b,64,64)
  assert.ok(result)
  assert.equal(result.vectors[2*(4*8+3)],2)
  assert.equal(midpoints(new Uint8Array(1024),new Uint8Array(1024).fill(255),32,32),null)
})
test('retouch preserves unkeyed pixels and a transparent cutout removes only the keyed color',()=>{
  const pixels=new Uint8ClampedArray([0,255,0,255, 255,0,0,255])
  const c={keyColor:'#00ff00',background:'#123456'}
  correct(pixels,2,c,true)
  assert.deepEqual([...pixels],[0,255,0,0,255,0,0,255])
  const fill=new Uint8ClampedArray([0,255,0,255])
  correct(fill,1,c)
  assert.deepEqual([...fill],[18,52,86,255])
  correct(fill,1,{exposure:1})
  assert.deepEqual([...fill],[36,104,172,255])
})

import {projectFiles} from '../www/project-files.js'
test('one project selection excludes neighboring files and rejects ambiguous folders',()=>{
  const draft={name:'draft_content.json',webkitRelativePath:'one/draft_content.json'}
  const pic={name:'sample.jpg',webkitRelativePath:'one/media/sample.jpg',type:'image/jpeg'}
  const nested={...draft,webkitRelativePath:'one/nested/draft_content.json'}
  const other={...draft,webkitRelativePath:'two/draft_content.json'}
  const side={...pic,webkitRelativePath:'two/media/sample.jpg'}
  assert.deepEqual(projectFiles([nested,draft,pic,side]),{drafts:[draft],files:[pic]})
  assert.throws(()=>projectFiles([draft,other]),/Several projects/)
  assert.throws(()=>projectFiles([draft,draft]),/Several projects/)
  assert.throws(()=>projectFiles([pic]),/Choose a local project/)
  assert.throws(()=>projectFiles(Array(8193).fill(pic)),/8,192/)
})

import {localEngine,phrases} from '../www/auto-captions.js'
test('auto captions require an available local language and separate pauses',async()=>{
  class OnDevice{
    get processLocally(){return true}
    static available({langs,processLocally}){
      assert.equal(processLocally,true)
      return langs[0]==='en-US'?'available':'downloadable'
    }
  }
  assert.equal(await localEngine('en-US',OnDevice),OnDevice)
  assert.equal(await localEngine('es-ES',OnDevice),undefined)
  assert.equal(await localEngine('en-US',class Remote{}),undefined)
  const samples=new Float32Array(10000)
  const buffer={duration:10,length:10000,numberOfChannels:1,sampleRate:1000,getChannelData:()=>samples}
  assert.deepEqual(phrases(buffer),[])
  samples.fill(.1,500,1000)
  samples.fill(.6,2500)
  const result=phrases(buffer)
  assert.equal(result.length,3)
  assert.ok(result[0].start<.5&&result[0].end>=1)
  assert.ok(result[1].start<2.5&&result[2].end===10)
})
test('sharpening reads original neighbours and leaves borders and alpha intact',()=>{
  const pixels=Uint8ClampedArray.from({length:7*6*4},(_,i)=>(i*73+13)%251)
  const source=pixels.slice()
  correct(pixels,7,{sharpness:57})
  for(let y=0;y<6;y++)for(let x=0;x<7;x++)for(let ch=0;ch<4;ch++){
    const i=(7*y+x)*4+ch
    const edge=x&&y&&x<6&&y<5&&ch<3?
      (source[i]*4-source[i-4]-source[i+4]-source[i-28]-source[i+28])*.57*.42:0
    assert.equal(pixels[i],new Uint8ClampedArray([source[i]+edge])[0])
  }
})
test('ordinary colour adjustments keep fractional rounding and do not alter alpha',()=>{
  for(const c of [{temperature:-37,tint:33,exposure:.75},{temperature:44,tint:-11,exposure:-.3,shadows:5,highlights:-35}]){
    const source=new Uint8ClampedArray([94,37,182,127,221,107,4,0])
    const actual=source.slice()
    correct(actual,2,c,true)
    for(let i=0;i<8;i+=4){
      const l=(source[i]*54+source[i+1]*183+source[i+2]*19)/65280
      const shift=(c.shadows||0)*(1-l)**2+(c.highlights||0)*l**2
      const shifts=[c.tint*.15+c.temperature*.45,-c.tint*.42,c.tint*.15-c.temperature*.45]
      for(let j=0;j<3;j++)source[i+j]=source[i+j]*2**c.exposure+shift+shifts[j]
    }
    assert.deepEqual(actual,source)
  }
})
