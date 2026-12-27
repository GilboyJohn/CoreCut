// SPDX-License-Identifier: AGPL-3.0-or-later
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
