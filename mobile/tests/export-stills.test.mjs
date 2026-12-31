// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {renderGIF,renderMP4} from '../www/encode.js'
import {frame,total} from '../www/timeline.js'
import {mp4Track,stamp} from '../www/movie.js'
import {gifTrack} from '../www/gif.js'
import {renderPhotos} from '../www/webm.js'

const clip={key:'a',start:0,end:1,rate:1,volume:0,zoom:100,toZoom:100,x:0,y:0,toX:0,toY:0,
  angle:0,transition:'Cut',light:100,contrast:100,sat:100,gray:0,sepia:0}
const cue={value:'Bay walk today',caption:'Spotlight',color:'#ffffff',font:'sans-serif',size:6,y:80}
const image=key=>({kind:'img',el:{key,naturalWidth:16,naturalHeight:8}})
const photos=new Map(['a','b','badge'].map(key=>[key,image(key)]))
const signal=()=>new AbortController().signal
const bytes=async blob=>new Uint8Array(await blob.arrayBuffer())

// Record drawing commands as the sample payload. Compare the muxed result
// with drawing every frame, independently of any browser codec or GPU.
function surface(){
  const canvas={width:16,height:8,draws:0,reads:0,encodes:0}
  let trace=''
  const ctx=new Proxy({canvas,filter:'none',fillRect(){canvas.draws++;trace=''},
    drawImage(el,...args){trace+=el.key+args.join(',')},
    getImageData(){
      canvas.reads++
      const data=new Uint8ClampedArray(16*8*4)
      data.set(new TextEncoder().encode(trace).subarray(0,data.length))
      return {data}
    }},{
    set(o,key,value){trace+=key+'='+value;return Reflect.set(o,key,value)},
    get(o,key){return o[key]??((...args)=>{trace+=key+'('+args.join(',')+')'})}
  })
  canvas.getContext=()=>ctx
  canvas.toBlob=(cb,type)=>{canvas.encodes++;cb(new Blob([trace],{type}))}
  return canvas
}

test('JPEG holds end at cuts, overlays, fractional word changes, fades and camera moves',async()=>{
  const model={clips:[clip,{...clip,key:'b',transition:'Fade',entrance:.2},{...clip,toZoom:120}],
    titles:[{...cue,start:.1,end:.7000000000000001},{...cue,start:1.3,end:1.7,fade:.1,motion:'Lift'}],
    overlay:{key:'badge',start:.6,end:.8,x:30,y:35,width:5,opacity:80}}
  const expected=mp4Track(16,8,total(model.clips),30),reference=surface()
  for(let i=0;i<expected.count;i++){
    frame(reference.getContext(),photos.get(i>=30&&i<60?'b':'a').el,photos.get('badge').el,model,i/30)
    reference.toBlob(blob=>expected.jpeg(blob,stamp(i,30)),'image/jpeg')
  }
  const canvas=surface(),ticks=[]
  const result=await renderMP4(canvas,model,photos,30,{tick:(...args)=>ticks.push(args)},signal(),null,{motionJPEG:true})
  assert.deepEqual(await bytes(result.blob),await bytes(expected.finish()))
  assert.equal(result.info.frames,90)
  assert.deepEqual(ticks.at(-1),[3,90,90])
  assert.equal(canvas.encodes,canvas.draws)
  assert.ok(canvas.draws<60&&canvas.draws>=30)
})

test('active video panes, animated effects and reverse export never reuse a JPEG',async()=>{
  const assets=new Map(photos),el=new EventTarget()
  Object.assign(el,{duration:2,readyState:2})
  const seeks=[]
  Object.defineProperty(el,'currentTime',{get:()=>seeks.at(-1)??0,set:t=>{seeks.push(t);el.dispatchEvent(new Event('seeked'))}})
  assets.set('movie',{el,kind:'video'})
  for(const [c,reverse] of [[{tiles:['movie','movie']},false],[{effect:'Sway',strength:50},false],[{},true]]){
    const canvas=surface(),model={clips:[{...clip,...c}],titles:[]}
    await renderMP4(canvas,model,assets,24,{tick(){}},signal(),()=>assets.get('a').el,{motionJPEG:true,reverse})
    assert.equal(canvas.encodes,24)
  }
  assert.deepEqual(seeks,Array.from({length:23},(_,i)=>(i+1)/24))
})

test('GIF reuses compressed images but preserves all frame delays, partial tail and caption edges',async()=>{
  const model={clips:[clip],titles:[{...cue,start:.25,end:.75}]}
  const options={start:.125,seconds:.846},fps=12
  const expected=gifTrack(16,8,options.seconds,fps),ctx=surface().getContext()
  for(let i=0;i<expected.count;i++){
    frame(ctx,photos.get('a').el,null,model,options.start+i/fps)
    expected.add(ctx.getImageData().data)
  }
  const canvas=surface(),ticks=[]
  const result=await renderGIF(canvas,model,photos,fps,{tick:t=>ticks.push(t)},signal(),null,options)
  assert.deepEqual(await bytes(result.blob),await bytes(expected.finish()))
  assert.equal(canvas.reads,5)
  assert.equal(canvas.draws,5)
  assert.equal(ticks.length,expected.count)
  assert.equal(ticks.at(-1),options.seconds)
})

test('GIF repeats protect frame count, immutable data and the full output size limit',async()=>{
  const repeated=gifTrack(2,2,.2,10),reference=gifTrack(2,2,.2,10),data=new Uint8Array(16)
  assert.throws(()=>repeated.repeat(),/frame/)
  repeated.add(data);reference.add(data);reference.add(data)
  data.fill(255)
  repeated.repeat()
  assert.throws(()=>repeated.repeat(),/frame/)
  assert.deepEqual(await bytes(repeated.finish()),await bytes(reference.finish()))
  const large=gifTrack(600,600,10,15)
  let value=23
  large.add(Uint8Array.from({length:600*600*4},()=>{value=(value*16807)%2147483647;return value&255}))
  assert.throws(()=>{for(let i=1;i<large.count;i++)large.repeat()},/48 MiB/)
})

test('a cached still cannot bypass cancellation or deliver a partial file',async()=>{
  for(const render of [renderGIF,renderMP4]){
    const job=new AbortController(),canvas=surface(),model={clips:[clip],titles:[]}
    const events={tick(){job.abort()}}
    await assert.rejects(render(canvas,model,photos,render===renderGIF?10:30,events,job.signal,null,
      {start:0,seconds:1,motionJPEG:true}),{name:'AbortError'})
    assert.equal(canvas.draws,1)
  }
})

test('H.264 and offline WebM submit every frame, and a failed encoder restarts at zero',async t=>{
  const canvas=surface(),model={clips:[clip],ratio:'2:1',titles:[]},frames=[]
  let fail=false
  class VideoFrame{
    constructor(source,options){this.timestamp=options.timestamp;this.draws=source.draws}
    close(){}
  }
  class VideoEncoder{
    static async isConfigSupported(){return {supported:true}}
    constructor(callbacks){this.output=callbacks.output}
    configure(){if(fail==='configure')throw new Error('Codec unavailable')}
    encode(f,{keyFrame}){
      frames.push([f.timestamp,f.draws])
      if(fail==='input'&&frames.length===3)throw Error('Encoder rejected input')
      if(fail==='resource')throw new DOMException('Codec busy','QuotaExceededError')
      if(fail==='tail'&&frames.length===30)return
      const packet={type:keyFrame?'key':'delta',timestamp:f.timestamp,byteLength:1,copyTo:b=>{b[0]=f.draws}}
      this.output(packet,{decoderConfig:{description:Uint8Array.of(1,66,0,30,255,225,0)}})
    }
    async flush(){}
    close(){}
  }
  const mocks={VideoFrame,VideoEncoder,document:{querySelector:()=>canvas},ResizeObserver:class{observe(){}},
    cancelAnimationFrame(){}}
  for(const [name,value] of Object.entries(mocks)){
    const original=Object.getOwnPropertyDescriptor(globalThis,name)
    t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else delete globalThis[name]})
    Object.defineProperty(globalThis,name,{value,configurable:true})
  }
  const expected=draw=>Array.from({length:30},(_,i)=>[stamp(i,30),draw])
  const result=await renderMP4(canvas,model,photos,30,{tick(){}},signal())
  assert.equal(result.info.video,'H.264')
  assert.deepEqual(frames,expected(1))
  const media=await import('../www/media.js')
  media.assets.set('a',photos.get('a'))
  frames.length=0
  let file,error
  await media.play(model,0,{tick(){},end(){},file:b=>{file=b},error:e=>{error=e}},
    {mime:'video/webm',height:8,fps:30})
  assert.ifError(error)
  assert.equal(file.type,'video/webm')
  assert.deepEqual(frames,expected(2))
  frames.length=0
  fail='input'
  const fallback=await renderMP4(canvas,model,photos,30,{tick(){}},signal())
  assert.equal(fallback.info.video,'Motion JPEG')
  assert.equal(fallback.info.frames,30)
  assert.equal(canvas.draws,4)
  assert.equal(canvas.encodes,1)
  for(fail of ['resource','tail']){
    frames.length=0
    let retries=0
    const events={tick(){},fallback(){retries++}}
    const result=await renderMP4(canvas,model,photos,30,events,signal())
    assert.equal(retries,1)
    assert.equal(result.info.video,'Motion JPEG')
    assert.equal(result.info.frames,30)
    assert.ok(result.blob.size>0)
  }
  fail='resource'
  await assert.rejects(renderMP4(canvas,model,photos,30,{tick(){}},signal(),null,{height:2160}),/UHD/)
  fail='configure'
  assert.equal(await renderPhotos(canvas,1,30,()=>{},()=>{},signal()),null)
  const job=new AbortController()
  job.abort()
  await assert.rejects(renderPhotos(canvas,1,30,()=>{},()=>{},job.signal),{name:'AbortError'})
  fail=false
  // Simulate a large muxed packet without allocating 193 MiB.
  const RealBlob=Blob
  globalThis.Blob=class extends RealBlob{get size(){return 193*1024*1024}}
  try{
    let retries=0
    await assert.rejects(renderMP4(canvas,model,photos,30,{tick(){},fallback(){retries++}},signal()),
      {name:'QuotaExceededError',message:/192 MB/})
    assert.equal(retries,0)
  }finally{globalThis.Blob=RealBlob}
})

test('hidden MP4 and GIF jobs resume exactly or abort without delivering a partial file',async t=>{
  globalThis.document=new EventTarget()
  t.after(()=>{delete globalThis.document})
  for(const [render,fps] of [[renderMP4,30],[renderGIF,10]]){
    for(const cancel of [false,true]){
      const job=new AbortController(),ticks=[]
      let started
      const first=new Promise(resolve=>{started=resolve})
      const events={tick(time){
        ticks.push(time)
        if(ticks.length===1){document.hidden=true;started()}
      }}
      const pending=render(surface(),{clips:[clip],titles:[]},photos,fps,events,job.signal,null,
        {start:0,seconds:1,motionJPEG:true})
      await first
      await new Promise(resolve=>setTimeout(resolve,15))
      assert.equal(ticks.length,1)
      if(cancel)job.abort()
      document.hidden=false
      document.dispatchEvent(new Event('visibilitychange'))
      if(cancel)await assert.rejects(pending,{name:'AbortError'})
      else assert.equal((await pending).info.frames,fps)
    }
  }
})
