// SPDX-License-Identifier: AGPL-3.0-or-later
import {frameCount} from './movie.js'
import {bounded} from './encode.js'

// A silent VP8 track can be rendered on the project clock. Pack small clusters
// as Blobs so JS never needs an array containing the entire movie.
const text=new TextEncoder()
function uint(value){
  const bytes=[value&255]
  while(value>=256){value=Math.floor(value/256);bytes.unshift(value&255)}
  return Uint8Array.from(bytes)
}
function element(id,...payload){
  const body=new Blob(payload.map(v=>typeof v==='number'?uint(v):typeof v==='string'?text.encode(v):v))
  if(body.size>=0x0fffffff)throw Error('Choose a shorter project or a lower resolution.')
  const size=new DataView(new ArrayBuffer(4))
  size.setUint32(0,0x10000000+body.size)
  return new Blob([uint(id),size,body])
}
export function photoTrack(width,height,seconds,fps){
  const count=frameCount(seconds,fps)
  const duration=new DataView(new ArrayBuffer(8))
  duration.setFloat64(0,seconds*1000)
  const ebml=element(0x1a45dfa3,element(0x4282,'webm'),element(0x4287,2),element(0x4285,2))
  const info=element(0x1549a966,element(0x2ad7b1,1000000),element(0x4489,duration),
    element(0x4d80,'CoreCut Mobile'),element(0x5741,'CoreCut Mobile'))
  const tracks=element(0x1654ae6b,element(0xae,element(0xd7,1),element(0x73c5,1),element(0x83,1),
    element(0x86,'V_VP8'),element(0x23e383,Math.round(1e9/fps)),
    element(0xe0,element(0xb0,width),element(0xba,height))))
  const clusters=[]
  let index=0,start=0,blocks=[],bytes=0
  function flush(){
    if(blocks.length)clusters.push(element(0x1f43b675,element(0xe7,start),...blocks))
    blocks=[]
  }
  return {
    count,
    add(chunk){
      const key=chunk.type==='key'
      if(index>=count||(!index&&!key)||chunk.timestamp!==Math.round(index*1e6/fps))
        throw Error('The encoder skipped a frame. Try a lower resolution.')
      bytes+=chunk.byteLength
      if(bytes>96*1024*1024)throw Error('Choose a shorter project or a lower resolution.')
      const time=Math.round(index*1000/fps)
      if(time-start>=2000){flush();start=time}
      const data=new Uint8Array(4+chunk.byteLength)
      data.set([0x81,(time-start)>>8,time-start,key?0x80:0])
      chunk.copyTo(data.subarray(4))
      blocks.push(element(0xa3,data))
      index++
    },
    finish(){
      if(index!==count)throw Error('The encoder returned an incomplete video. Try a lower resolution.')
      flush()
      return new Blob([ebml,element(0x18538067,info,tracks,...clusters)],{type:'video/webm'})
    }
  }
}

// Prefer offline encoding to wall-clock capture. Keep only a few uncompressed
// frames in flight, even if the device encodes much slower than playback.
export async function renderPhotos(canvas,seconds,fps,draw,progress,signal,rate){
  const {width,height}=canvas
  const config={codec:'vp8',width,height,framerate:fps,bitrate:rate??Math.round(width*height*fps*.18)}
  // Return null for codec failures only. The caller can try live recording
  // on devices with MediaRecorder. Never retry cancelled or oversized jobs.
  try{
    const probe=await bounded(VideoEncoder.isConfigSupported(config),signal,'VP8 probe timed out.',5000)
    if(!probe.supported)return null
  }catch{signal.throwIfAborted();return null}
  signal.throwIfAborted()
  const track=photoTrack(width,height,seconds,fps)
  let encoder,failure,rejected=false
  const close=()=>{if(encoder&&encoder.state!=='closed')encoder.close()}
  signal.addEventListener('abort',close,{once:true})
  try{
    try{
      encoder=new VideoEncoder({
        output(chunk){
          if(!failure)try{track.add(chunk)}catch(e){failure=e}
        },
        error(){rejected=true}
      })
      encoder.configure(config)
    }catch{signal.throwIfAborted();return null}
    for(let i=0;i<track.count;i++){
      signal.throwIfAborted()
      if(failure)throw failure
      if(rejected)return null
      draw(i/fps)
      let frame
      const drain=(i+1)%4===0||i+1===track.count
      try{
        frame=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps)})
        try{encoder.encode(frame,{keyFrame:i%(2*fps)===0})}finally{frame.close()}
        if(drain)await bounded(encoder.flush(),signal,'VP8 encoder stalled.',10000)
      }catch{
        signal.throwIfAborted()
        if(failure)throw failure
        return null
      }
      if(drain){
        signal.throwIfAborted()
        if(failure)throw failure
        if(rejected)return null
        progress(Math.min(seconds,(i+1)/fps))
        if(globalThis.scheduler?.yield)await scheduler.yield()
        else await new Promise(resolve=>setTimeout(resolve,0))
      }
    }
    signal.throwIfAborted()
    return track.finish()
  }finally{
    signal.removeEventListener('abort',close)
    close()
  }
}

// Some WebViews drop the first and last canvas frames under load. Match the
// clock of a silent photo sequence to its timeline without re-encoding it.
// Only accept the live, single-track WebM layout emitted by Chromium. Preserve
// unfamiliar layouts, recordings with audio, and the encoded frames verbatim.
// https://www.matroska.org/technical/elements.html (TimestampScale, Duration)
const info=[0x15,0x49,0xa9,0x66,0x99,0x2a,0xd7,0xb1,0x83,0x0f,0x42,0x40,
  0x4d,0x80,0x86,67,104,114,111,109,101,0x57,0x41,0x86,67,104,114,111,109,101]
const unbounded=[1,255,255,255,255,255,255,255]
const match=(data,pos,bytes)=>bytes.every((b,i)=>data[pos+i]===b)
function length(data,pos){
  const width=Math.clz32(data[pos])-23
  if(width<1||width>4||pos+width>data.length)return null
  let n=data[pos]&((1<<(8-width))-1)
  for(let i=1;i<width;i++)n=n*256+data[pos+i]
  return {n,width}
}
export async function fitPhotoClock(blob,seconds,fps){
  if(blob.type!=='video/webm'||!Number.isFinite(seconds)||seconds<=0||!(fps>0))return blob
  // Read only small windows of metadata. Never copy the full movie into RAM.
  let page=new Uint8Array(await blob.slice(0,65536).arrayBuffer()),base=0
  const start=48
  if(!match(page,0,[0x1a,0x45,0xdf,0xa3,0x9f])||
     !match(page,36,[0x18,0x53,0x80,0x67,...unbounded,...info]))return blob
  const header=page.slice(start,start+info.length)
  let pos=start+info.length
  if(!match(page,pos,[0x16,0x54,0xae,0x6b]))return blob
  const tracks=length(page,pos+4)
  if(!tracks)return blob
  pos+=4+tracks.width
  const entry=length(page,pos+1)
  if(page[pos]!==0xae||!entry||1+entry.width+entry.n!==tracks.n)return blob
  pos+=tracks.n
  let clock=-1,last=-1,count=0,cluster=false
  while(pos<blob.size){
    if(pos+24>base+page.length){
      base=pos
      page=new Uint8Array(await blob.slice(pos,pos+65536).arrayBuffer())
    }
    const i=pos-base
    if(match(page,i,[0x1f,0x43,0xb6,0x75,...unbounded])){
      cluster=true;pos+=12;continue
    }
    const size=length(page,i+1)
    if(!size||!size.n||pos+1+size.width+size.n>blob.size)return blob
    const p=i+1+size.width
    if(page[i]===0xe7&&cluster&&size.n<=6){
      clock=0
      for(let j=0;j<size.n;j++)clock=clock*256+page[p+j]
      cluster=false
    }else if(page[i]===0xa3&&!cluster&&clock>=0&&size.n>=5&&page[p]===0x81){
      const time=clock+new DataView(page.buffer).getInt16(p+1)
      if(!Number.isSafeInteger(time)||time<last||(!count&&time!==0))return blob
      last=time;count++
    }else return blob
    pos+=1+size.width+size.n
  }
  if(pos!==blob.size||count<2||last<=0)return blob
  const end=seconds*1000-1000/fps
  const scale=Math.round(1000000*end/last)
  if(scale<=1020000||scale>0xffffff)return blob
  // Both segment and clusters have unknown sizes, with no offsets or cues to
  // relocate. Timecodes remain in ticks. Duration is a big-endian float64.
  const dur=new Uint8Array([0x44,0x89,0x88,0,0,0,0,0,0,0,0])
  new DataView(dur.buffer).setFloat64(3,seconds*1e9/scale)
  header[4]+=dur.length
  header.set([scale>>>16,scale>>>8,scale],9)
  return new Blob([blob.slice(0,start),header,dur,blob.slice(start+info.length)],{type:blob.type})
}
