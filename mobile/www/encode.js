// SPDX-License-Identifier: AGPL-3.0-or-later
// Render MP4 on the timeline, independently of screen refresh and the
// preview resolution. The online editor and installed PWA run this locally.
import {paneVideos} from './layouts.js'
import {at,frame,holdUntil,length,total} from './timeline.js'
import {mp4Track,scale,stamp} from './movie.js'

import {profile} from './export-options.js'
import {gifTrack} from './gif.js'
import {interpolate} from './flow.js'

const pause=()=>globalThis.scheduler?.yield?scheduler.yield():new Promise(r=>setTimeout(r,0))
const cancelled=()=>new DOMException('Export cancelled','AbortError')
function check(signal){if(signal.aborted)throw cancelled()}
// A hidden tab may suspend video seeking and canvas encoding. Stop submitting
// frames until the page is visible again, without losing the timeline clock.
function resume(signal){
  return new Promise((resolve,reject)=>{
    const abort=()=>finish(cancelled())
    const visible=()=>{if(!document.hidden)finish()}
    function finish(error){
      document.removeEventListener('visibilitychange',visible)
      signal.removeEventListener('abort',abort)
      if(error)reject(error)
      else resolve()
    }
    signal.addEventListener('abort',abort,{once:true})
    document.addEventListener('visibilitychange',visible)
    if(signal.aborted)abort()
    else visible()
  })
}
// If a pending operation reaches its deadline in the background, allow it
// one fresh timeout on return. Abort and real errors still settle immediately.
function deadline(fail,ms){
  let timer
  function start(){
    if(globalThis.document?.hidden)document.addEventListener('visibilitychange',start,{once:true})
    else timer=setTimeout(()=>globalThis.document?.hidden?start():fail(),ms)
  }
  start()
  return ()=>{
    clearTimeout(timer)
    globalThis.document?.removeEventListener?.('visibilitychange',start)
  }
}
export function bounded(task,signal,message,ms=30000){
  return new Promise((resolve,reject)=>{
    const abort=()=>done(reject,cancelled())
    const clear=deadline(()=>done(reject,Error(message)),ms)
    function done(cb,value){
      clear()
      signal.removeEventListener('abort',abort)
      cb(value)
    }
    signal.addEventListener('abort',abort,{once:true})
    Promise.resolve(task).then(value=>done(resolve,value),error=>done(reject,error))
    if(signal.aborted)abort()
  })
}
function seek(el,time,signal){
  const target=Math.max(0,Math.min(el.duration-.001,time))
  if(!el.seeking&&el.readyState>=2&&Math.abs(el.currentTime-target)<1e-6)return
  return new Promise((resolve,reject)=>{
    const ready=()=>{if(!el.seeking&&el.readyState>=2)finish()}
    const abort=()=>finish(cancelled())
    const fail=()=>finish(Error('A source video could not seek to the requested frame. Check that it plays, then retry.'))
    const clear=deadline(fail,20000)
    function finish(err){
      clear()
      signal.removeEventListener('abort',abort)
      el.removeEventListener('seeked',ready)
      el.removeEventListener('loadeddata',ready)
      el.removeEventListener('error',fail)
      if(err)reject(err)
      else resolve()
    }
    el.addEventListener('error',fail)
    el.addEventListener('seeked',ready)
    el.addEventListener('loadeddata',ready)
    signal.addEventListener('abort',abort,{once:true})
    if(signal.aborted)return abort()
    try{el.currentTime=target}catch{fail()}
  })
}

// A video-only WebM (including our own photoTrack output) has no audio
// to decode. Accept only a complete Tracks table before the first Cluster.
// Unknown metadata, mixed tracks or a truncated table must still reach the
// decoder. Never infer silence from a failed decode.
async function webmAudio(file){
  const bytes=new Uint8Array(await file.slice(0,65536).arrayBuffer())
  let remaining=256
  // MediaRecorder can leave Segment and Cluster lengths open. Only allow
  // that at the expected level, never inside or in place of a track table.
  function read(pos,end,openId){
    if(--remaining<0||pos>=bytes.length)return
    const idSize=Math.clz32(bytes[pos])-23
    if(idSize>4||pos+idSize>=bytes.length)return
    let id=0
    for(let i=0;i<idSize;i++)id=id*256+bytes[pos++]
    const width=Math.clz32(bytes[pos])-23
    if(width>8||pos+width>bytes.length||pos+width>end)return
    const mask=255>>width
    let size=bytes[pos++]&mask,unknown=size===mask
    for(let i=1;i<width;i++){
      if(bytes[pos]!==255)unknown=false
      size=size*256+bytes[pos++]
    }
    if(unknown){
      if(id!==openId)return
      size=end-pos
    }
    if(!Number.isSafeInteger(pos+size)||pos+size>end)return
    return {id,start:pos,end:pos+size}
  }
  const header=read(0,file.size)
  if(header?.id!==0x1a45dfa3)return
  const segment=read(header.end,file.size,0x18538067)
  if(segment?.id!==0x18538067||segment.end!==file.size)return
  let video=false
  for(let off=segment.start;off<segment.end;){
    const item=read(off,segment.end,0x1f43b675)
    if(!item)return
    if(item.id===0x1f43b675)return video?false:undefined
    off=item.end
    if(item.id!==0x1654ae6b)continue
    if(video||off>bytes.length)return
    for(let p=item.start;p<off;){
      const entry=read(p,off)
      if(entry?.id!==0xae)return
      let type
      for(let q=entry.start;q<entry.end;){
        const field=read(q,entry.end)
        if(!field)return
        if(field.id===0x83){
          if(type!==undefined||field.end!==field.start+1)return
          type=bytes[field.start]
        }
        q=field.end
      }
      if(type===2)return true
      if(type!==1)return
      video=true
      p=entry.end
    }
  }
}

// A silent MP4 must not be mistaken for an audio decode failure. Look only
// at bounded container headers, never scan or materialize the video payload.
async function hasAudioTrack(file){
  let remaining=256
  async function inspect(start,end,depth){
    const kind=['moov','trak','mdia','hdlr'][depth]
    let result
    let off=start
    while(off+8<=end){
      if(--remaining<0)return
      const head=new DataView(await file.slice(off,Math.min(end,off+32)).arrayBuffer())
      if(!off&&head.getUint32(0)===0x1a45dfa3)return webmAudio(file)
      let size=head.getUint32(0)||end-off,prefix=8
      if(size===1){
        if(head.byteLength<16)return
        size=head.getUint32(8)*4294967296+head.getUint32(12)
        prefix=16
      }
      if(!Number.isSafeInteger(size)||size<prefix||off+size>end)return
      if(String.fromCharCode(...new Uint8Array(head.buffer,4,4))===kind){
        if(depth===3&&size>=prefix+12){
          const handler=head.getUint32(prefix+8)
          if(handler===0x736f756e)return true
          if(handler===0x76696465)return false
        }
        if(depth===3)return
        const track=await inspect(off+prefix,off+size,depth+1)
        // A complete moov describes all tracks, including for fragmented
        // video. Later moof/mdat pairs must not exhaust the metadata budget.
        if(depth===0||track===true||track===undefined)return track
        result=false
      }
      off+=size
    }
    if(off===end)return result
  }
  return inspect(0,file.size,0)
}

// Time-scale changed-speed clips before mixing. AudioBufferSourceNode's
// playbackRate also shifts pitch, unlike the editor's media element. Align
// overlapping 20 ms windows by waveform similarity, retaining stereo phase.
// Anchor each search to absolute source time to keep the edit in sync.
export async function stretch(ctx,source,clip,signal){
  check(signal)
  const start=Math.ceil(clip.start*scale),end=Math.min(source.length,Math.floor(clip.end*scale))
  const length=Math.max(0,Math.round((end-start)/clip.rate))
  if(!length)return
  const channels=source.numberOfChannels,hop=scale/100
  const buffer=ctx.createBuffer(channels,length,scale)
  const inputs=Array.from({length:channels},(_,i)=>source.getChannelData(i))
  const outputs=inputs.map((_,i)=>buffer.getChannelData(i))
  let deadline=performance.now()+20
  for(let p=0;p<length;p+=hop){
    if(performance.now()>=deadline){
      await pause()
      check(signal)
      deadline=performance.now()+20
    }
    const size=Math.min(2*hop,length-p,end-start),overlap=Math.min(hop,size)
    const target=Math.min(end-size,start+Math.round(p*clip.rate))
    let best=target,score=-Infinity
    if(p){
      // Coarse search then refine to a single sample. Prefer the nominal
      // offset for silence and equally good matches of periodic material.
      const lo=Math.max(start,target-hop),hi=Math.min(end-size,target+hop)
      const match=offset=>{
        let product=0,energy=1e-10
        for(let c=0;c<channels;c++){
          const a=inputs[c],b=outputs[c]
          for(let j=0;j<overlap;j+=4){
            const x=a[offset+j],y=b[p+j]
            product+=x*y
            energy+=x*x+y*y
          }
        }
        const quality=2*product/energy-.02*Math.abs(offset-target)/hop
        if(quality>score){score=quality;best=offset}
      }
      match(target)
      for(let k=lo;k<=hi;k+=4)match(k)
      const mid=best
      for(let k=Math.max(lo,mid-3);k<=Math.min(hi,mid+3);k++)match(k)
    }
    for(let c=0;c<channels;c++){
      const input=inputs[c],out=outputs[c]
      for(let j=0;j<size;j++){
        const w=p&&j<overlap?j/overlap:1
        out[p+j]+=w*(input[best+j]-out[p+j])
      }
    }
  }
  return buffer
}

export async function mix(model,assets,duration,signal,direct=false){
  const sources=[]
  let start=0
  const tracks=new Map()
  for(const clip of model.clips){
    const [a]=paneVideos(clip,assets)
    if(clip.volume&&a){
      if(!tracks.has(a)){
        const found=a.el.audioTracks?.length
        tracks.set(a,found>0||await hasAudioTrack(a.file)!==false)
      }
      if(tracks.get(a))sources.push({a,clip,start})
    }
    start+=length(clip)
    check(signal)
  }
  if(model.sound?.volume)sources.push({a:assets.get(model.sound.key),clip:model.sound,start:0})
  if(!sources.length)return
  const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext
  if(!Offline)throw Error('This browser cannot mix audio. Open CoreCut Mobile in a current browser or mute the audio tracks to export without sound.')
  const unique=new Set(sources.map(s=>s.a))
  const decodedBytes=[...unique].reduce((n,a)=>n+Math.ceil(a.length*scale)*8,0)
  // An unchanged single soundtrack can go straight to the audio encoder.
  // A full-length stereo render target would double peak memory for long clips.
  const first=sources[0]
  const passthrough=direct&&sources.length===1&&model.clips.length===1&&first.a.kind==='video'&&
    first.clip.start===0&&first.clip.rate===1&&first.clip.volume===100&&!first.clip.loop
  const targetBytes=passthrough?8:duration*8
  if(targetBytes+decodedBytes>320*1024*1024||duration*8>320*1024*1024||[...unique].some(a=>a.file.size>256*1024*1024))
    throw Error('This soundtrack is too large to mix on this device. Shorten the source files or mute their audio and retry.')
  let ctx=new Offline(2,passthrough?1:duration,scale)
  const cache=new Map()
  let allocated=targetBytes+decodedBytes
  for(const {a,clip,start} of sources){
    if(!cache.has(a)){
      try{
        const data=await bounded(a.file.arrayBuffer(),signal,'Audio read timed out.')
        cache.set(a,await bounded(ctx.decodeAudioData(data),signal,'Audio decode timed out.',60000))
      }catch{
        check(signal)
        throw Error('Audio could not be decoded. Try a supported audio file, or mute the affected clip before exporting.')
      }
      // Replace the estimate with the decoded channel and sample counts.
      const decoded=cache.get(a)
      allocated+=decoded.length*decoded.numberOfChannels*4-Math.ceil(a.length*scale)*8
      if(allocated>320*1024*1024)throw Error('Too much decoded audio. Shorten the edit or mute the affected clips.')
      if(passthrough&&decoded.numberOfChannels<=2){
        // Trim any decoder padding. The packet writers pad the final partial
        // frame with silence when the movie clock extends past the source.
        const channels=[0,1].map(i=>decoded.getChannelData(Math.min(i,decoded.numberOfChannels-1)).subarray(0,duration))
        return {length:duration,getChannelData:side=>channels[side]}
      }
      if(passthrough){
        // Retain standard Web Audio downmixing for surround sound.
        if(allocated+duration*8>320*1024*1024)throw Error('Too much decoded audio. Shorten the edit or mute the affected clips.')
        ctx=new Offline(2,duration,scale)
      }
    }
    const input=ctx.createBufferSource(),volume=ctx.createGain()
    const source=cache.get(a),changed=a.kind==='video'&&(clip.rate??1)!==1
    if(changed){
      allocated+=Math.ceil(length(clip)*scale)*source.numberOfChannels*4
      if(allocated>320*1024*1024)throw Error('Too much audio to change speed. Shorten the edit or mute the affected clips.')
    }
    const content=changed?await stretch(ctx,source,clip,signal):source
    if(!content)continue
    input.buffer=content
    input.loop=!!clip.loop
    if(!changed)input.playbackRate.value=clip.rate??1
    volume.gain.value=clip.volume/100
    input.connect(volume);volume.connect(ctx.destination)
    input.start(start,changed?0:clip.start??0)
    if(a.kind==='video')input.stop(start+length(clip))
  }
  return bounded(ctx.startRendering(),signal,'Audio mixing timed out. Try a shorter edit.',90000)
}

async function pcm(audio,signal){
  const blocks=[],left=audio.getChannelData(0),right=audio.getChannelData(1)
  const sample=x=>Math.max(-32768,Math.min(32767,Math.round(x*32768)))
  for(let start=0;start<audio.length;start+=scale){
    check(signal)
    const n=Math.min(scale,audio.length-start),data=new DataView(new ArrayBuffer(n*4))
    for(let i=0;i<n;i++){
      data.setInt16(i*4,sample(left[start+i]??0),true)
      data.setInt16(i*4+2,sample(right[start+i]??0),true)
    }
    blocks.push(new Blob([data]))
    if(blocks.length%8===0)await pause()
  }
  return {blob:new Blob(blocks),step:1,count:audio.length}
}
async function encodeAudio(audio,signal){
  const config={codec:'mp4a.40.2',numberOfChannels:2,sampleRate:scale,bitrate:160000}
  if(!globalThis.AudioEncoder?.isConfigSupported||!globalThis.AudioData)return pcm(audio,signal)
  let encoder
  try{
    if(!(await bounded(AudioEncoder.isConfigSupported(config),signal,'Audio encoder unavailable.')).supported)
      return pcm(audio,signal)
    const parts=[],sizes=[],step=1024
    let failure,description,first
    encoder=new AudioEncoder({
      output(chunk,meta){
        try{
          first??=chunk.timestamp
          const d=meta?.decoderConfig?.description
          if(d)description=new Uint8Array(d).slice()
          const data=new Uint8Array(chunk.byteLength)
          chunk.copyTo(data)
          if(!data.length||Math.abs(chunk.timestamp-first-stamp(parts.length*step,scale))>50)
            throw Error('Unexpected audio packet timing.')
          parts.push(data);sizes.push(data.length)
        }catch(e){failure=e}
      },
      error(e){failure=e}
    })
    encoder.configure(config)
    for(let i=0;i<audio.length;i+=step){
      check(signal)
      const n=Math.min(step,audio.length-i),data=new Float32Array(n*2)
      for(let c=0;c<2;c++)data.set(audio.getChannelData(c).subarray(i,i+n),c*n)
      const packet=new AudioData({format:'f32-planar',sampleRate:scale,numberOfFrames:n,
        numberOfChannels:2,timestamp:stamp(i,scale),data})
      try{encoder.encode(packet)}finally{packet.close()}
      if(encoder.encodeQueueSize>24){
        while(encoder.encodeQueueSize>12){
          await bounded(new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true})),signal,'Audio encoder stalled.',5000)
          if(failure)throw failure
        }
      }
      if(failure)throw failure
    }
    await bounded(encoder.flush(),signal,'Audio encoding timed out.')
    const skip=Math.max(0,Math.round(-first*scale/1e6))
    if(failure||!description?.length||parts.length*step-skip<audio.length)throw Error('Incomplete audio.')
    return {blob:new Blob(parts),config:description,count:sizes.length,sizes,step,skip}
  }catch{
    check(signal)
    // Keep the soundtrack even where AAC encoding is unavailable.
    return pcm(audio,signal)
  }finally{if(encoder&&encoder.state!=='closed')encoder.close()}
}

export const nativeVideo=()=>typeof globalThis.VideoEncoder?.isConfigSupported==='function'&&typeof globalThis.VideoFrame==='function'
export async function videoConfig(width,height,fps,signal,rate){
  if(!nativeVideo())return null
  const {level,bitrate}=profile(width,height,fps,rate)
  for(const prefix of ['42E0','4200']){
    const settings={codec:'avc1.'+prefix+level,width,height,framerate:fps,latencyMode:'quality',
      bitrate,avc:{format:'avc'}}
    try{
      if((await bounded(VideoEncoder.isConfigSupported(settings),signal,'Video encoder unavailable.',5000)).supported)return settings
    }catch{check(signal)}
  }
  return null
}
// Some Android codecs report support but fail to encode even one keyframe.
// Test a blank frame locally using the same dimensions and MP4 checks as export.
export async function canEncodeAVC(config,signal){
  if(!config)return false
  check(signal)
  const {width,height,framerate:fps}=config
  const canvas=document.createElement('canvas')
  let encoder,failed=false
  try{
    canvas.width=width;canvas.height=height
    if(!canvas.getContext('2d',{alpha:false}))return false
    const track=mp4Track(width,height,1/fps,fps)
    encoder=new VideoEncoder({
      output(chunk,meta){try{track.avc(chunk,meta)}catch{failed=true}},
      error(){failed=true}
    })
    encoder.configure(config)
    const frame=new VideoFrame(canvas,{timestamp:0,duration:stamp(1,fps)})
    try{encoder.encode(frame,{keyFrame:true})}finally{frame.close()}
    await bounded(encoder.flush(),signal,'Encoder check timed out.',4000)
    return !failed&&track.finish().size>0
  }catch{check(signal);return false}
  finally{
    if(encoder&&encoder.state!=='closed')encoder.close()
    canvas.width=canvas.height=1
  }
}
// A photo may stay on the export canvas until the next visible change.
// Recheck within 1 ms of a boundary because wordAt rounds near a word
// change and the frame clock can land just below its fractional timestamp.
export function photoHold(model,pos,time){
  return holdUntil(model,pos,time)-.001
}
async function compose(ctx,model,assets,time,signal,picture,canHold=true){
  const pos=at(model.clips,time)
  const videos=paneVideos(pos.c,assets)
  if(videos.length)await Promise.all(videos.map(a=>seek(a.el,pos.time,signal)))
  check(signal)
  const source=pos.c.tiles?picture(pos.c,ctx.canvas.width,ctx.canvas.height):assets.get(pos.c.key).el
  frame(ctx,source,assets.get(model.overlay?.key)?.el,model,time)
  return canHold&&!videos.length?photoHold(model,pos,time):-Infinity
}

export async function renderGIF(canvas,model,assets,fps,events,signal,picture,options){
  const {width,height}=canvas,{start,seconds}=options
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  const track=gifTrack(width,height,seconds,fps)
  let hold=-Infinity,yieldAt=0
  for(let i=0;i<track.count;i++){
    check(signal)
    if(globalThis.document?.hidden)await resume(signal)
    const time=start+i/fps
    const reuse=time<hold
    if(reuse)track.repeat()
    else{
      hold=await compose(ctx,model,assets,time,signal,picture)
      track.add(ctx.getImageData(0,0,width,height).data)
    }
    events.tick(Math.min(seconds,(i+1)/fps),i+1,track.count)
    // On a hold, avoid scheduling a separate timer per tiny metadata write.
    if(!reuse||i+1===track.count||performance.now()>=yieldAt){
      await pause()
      yieldAt=performance.now()+40
    }
  }
  check(signal)
  return {blob:track.finish(),info:{frames:track.count,fps,video:'GIF',audio:'Silent'}}
}

// Generate intermediate frames only within one clip. Never interpolate
// across the appearance or disappearance of a caption, overlay or sticker.
function sameShot(model,time,step){
  const before=time-step,after=time+step
  if(at(model.clips,before).i!==at(model.clips,after).i)return false
  const stable=layer=>!(layer.start>before&&layer.start<=after||layer.end>before&&layer.end<=after)
  return model.titles.every(stable)&&(!model.overlay||stable(model.overlay))
}

export async function renderMP4(canvas,model,assets,fps,events,signal,picture,options={}){
  const {width,height}=canvas,seconds=total(model.clips)
  const ctx=canvas.getContext('2d',{alpha:false}),track=mp4Track(width,height,seconds,fps)
  if(!ctx)throw Error('The export canvas is unavailable. Close other editors or choose a lower resolution.')
  const high=options.height>1080,flow=options.flow
  if(options.flow&&(fps!==60||width*height>1080*2160))throw Error('Use 60 fps and up to 1080p for optical flow.')
  const config=options.motionJPEG?null:await videoConfig(width,height,fps,signal,options.rate)
  if(high&&!config)throw Error('This device cannot encode this resolution. Choose 1080p or lower.')
  check(signal)
  if(!config&&!options.motionJPEG)events.fallback?.()
  const mixed=await mix(model,assets,track.duration,signal,!options.reverse)
  if(options.reverse&&mixed){
    for(let side=0;side<mixed.numberOfChannels;side++)mixed.getChannelData(side).reverse()
  }
  const audio=mixed&&await encodeAudio(mixed,signal)
  check(signal)
  // A device can accept the codec probe but reject a real hardware session.
  // Restart from frame zero in that case. Never retry a source or size error.
  try{
    return await renderTrack(canvas,ctx,model,assets,fps,events,signal,picture,track,audio,config,seconds,flow,options.reverse)
  }catch(e){
    check(signal)
    if(!config||e?.name!=='EncoderError')throw e
    if(high)throw Error('The UHD encoder could not start. Choose 1080p or lower.')
    events.fallback?.()
    return renderTrack(canvas,ctx,model,assets,fps,events,signal,picture,mp4Track(width,height,seconds,fps),audio,null,seconds,flow,options.reverse)
  }
}

async function renderTrack(canvas,ctx,model,assets,fps,events,signal,picture,track,audio,config,seconds,flow,reverse){
  let encoder,failure,outputLimit
  function unavailable(){
    check(signal)
    // A codec may also raise QuotaExceededError for resource pressure.
    // Only the muxer's byte ceiling rules out a fresh encode.
    if(outputLimit)throw outputLimit
    throw new DOMException('H.264 encoder unavailable.','EncoderError')
  }
  const close=()=>{if(encoder&&encoder.state!=='closed')encoder.close()}
  signal.addEventListener('abort',close,{once:true})
  try{
    if(config){
      try{
        encoder=new VideoEncoder({
          output(chunk,meta){
            if(!failure)try{track.avc(chunk,meta)}catch(error){
              if(error.name==='QuotaExceededError')outputLimit=error
              failure=error
            }
          },
          error(error){failure??=error}
        })
        encoder.configure(config)
      }catch{unavailable()}
    }
    function buffer(){
      const tmp=document.createElement('canvas')
      tmp.width=canvas.width;tmp.height=canvas.height
      return tmp.getContext('2d',{alpha:false,willReadFrequently:true})
    }
    // Bound queued frames instead of flushing every six frames. Repeated
    // flushes force sync frames and stall hardware encoders between batches.
    const depth=canvas.width*canvas.height>2500000?2:5
    // Optical flow writes intermediate canvases, and a forward hold says
    // nothing about the preceding frames of a reversed clip.
    const canHold=!flow&&!reverse
    let hold=-Infinity,jpeg
    let previous,next,ahead=-1,yieldAt=performance.now()+40
    for(let i=0;i<track.count;i++){
      check(signal)
      if(globalThis.document?.hidden)await resume(signal)
      const time=(reverse?track.count-1-i:i)/fps
      const redraw=time>=hold
      if(i===ahead)ctx.drawImage(next.canvas,0,0)
      else if(flow&&i%2&&i+1<track.count&&sameShot(model,time,1/fps)){
        previous??=buffer();next??=buffer()
        previous.drawImage(canvas,0,0)
        await compose(next,model,assets,(i+1)/fps,signal,picture,false)
        ahead=i+1
        interpolate(ctx,previous.canvas,next.canvas)
      }else if(redraw)hold=await compose(ctx,model,assets,time,signal,picture,canHold)
      const timestamp=stamp(i,fps)
      if(encoder){
        let vf
        try{
          vf=new VideoFrame(canvas,{timestamp,duration:stamp(i+1,fps)-timestamp})
          encoder.encode(vf,{keyFrame:i%(fps*2)===0})
        }catch{unavailable()}finally{vf?.close()}
      }else{
        // Every sample keeps its own timestamp. Only independent JPEGs can
        // reuse the compressed payload. H.264 still receives every frame.
        if(redraw)jpeg=await bounded(new Promise(r=>canvas.toBlob(r,'image/jpeg',.9)),signal,'Frame encoding timed out.')
        track.jpeg(jpeg,timestamp)
      }
      if(failure)unavailable()
      if(encoder){
        try{
          if(i+1===track.count)await bounded(encoder.flush(),signal,'The video encoder stopped responding.')
          while(encoder.encodeQueueSize>depth){
            await bounded(new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true})),signal,'The video encoder stalled.',5000)
            if(failure)throw failure
          }
        }catch{unavailable()}
      }
      if(failure)unavailable()
      if(performance.now()>=yieldAt||i===0||i+1===track.count){
        events.tick(Math.min(seconds,(i+1)/fps),i+1,track.count)
        await pause()
        yieldAt=performance.now()+40
      }
    }
    check(signal)
    return {blob:track.finish(audio),info:{frames:track.count,fps,video:encoder?'H.264':'Motion JPEG',audio:audio?.config?'AAC':audio?'PCM':null}}
  }finally{
    signal.removeEventListener('abort',close)
    close()
  }
}
