// SPDX-License-Identifier: AGPL-3.0-or-later
// GIF89a with a fixed 3-3-2 palette. Encode one frame at a time so a
// ten-second loop never keeps its uncompressed RGBA frames in memory.
const ascii=s=>new TextEncoder().encode(s)
const bytes=(...n)=>Uint8Array.from(n)
const word=n=>bytes(n,n>>8)
const palette=Uint8Array.from({length:768},(_,n)=>{
  const p=Math.floor(n/3)
  return Math.round(255*(n%3===0?(p>>5)/7:n%3===1?(p>>2&7)/7:(p&3)/3))
})
function compress(data){
  // Emit the clear and end codes in little-endian bit order. The decoder's
  // dictionary lags the encoder by one entry when code width increases.
  const packed=new Uint8Array(data.length/2+32)
  let used=0,word=0,bits=0,width=9,next=258
  function send(code){
    word|=code<<bits;bits+=width
    while(bits>=8){packed[used++]=word&255;word>>>=8;bits-=8}
  }
  const dict=new Map()
  const color=i=>(data[i]&224)|(data[i+1]>>3&28)|(data[i+2]>>6)
  send(256)
  let prefix=color(0)
  for(let i=4;i<data.length;i+=4){
    const p=color(i),pair=(prefix<<8)|p
    const hit=dict.get(pair)
    if(hit!==undefined){prefix=hit;continue}
    send(prefix)
    if(next===1<<width&&width<12)width++
    if(next<4096)dict.set(pair,next++)
    else{send(256);dict.clear();width=9;next=258}
    prefix=p
  }
  send(prefix)
  if(next===1<<width&&width<12)width++
  send(257)
  if(bits)packed[used++]=word&255
  const blocks=new Uint8Array(used+Math.ceil(used/255)+1)
  let at=0
  for(let i=0;i<used;i+=255){
    const n=Math.min(used-i,255)
    blocks[at++]=n;blocks.set(packed.subarray(i,i+n),at);at+=n
  }
  return blocks
}
export function gifTrack(w,h,seconds,fps){
  if(![w,h].every(n=>Number.isInteger(n)&&n>0&&n<=960)||![6,10,12,15].includes(fps)||
     !Number.isFinite(seconds)||seconds<=0||seconds>10)throw Error('Choose up to 10 seconds for a GIF.')
  const count=Math.ceil(seconds*fps-1e-7),dims=[word(w),word(h)]
  const parts=[ascii('GIF89a'),...dims,bytes(247,0,0),palette,
    bytes(33,255,11),ascii('NETSCAPE2.0'),bytes(3,1,0,0,0)]
  let i=0,total=0,previous
  const stamp=n=>Math.round(100*Math.min(n/fps,seconds))
  // Reuse only the immutable image data. At e.g. 12 fps consecutive GIF
  // frames may have different centisecond delays even when pixels match.
  function append(data){
    if(!data||i>=count)throw Error('Incorrect GIF frame size or count.')
    if(total+data.size>48*1024*1024)throw Error('GIF exceeds 48 MiB. Choose a shorter loop or fewer frames.')
    total+=data.size
    const delay=Math.max(2,stamp(i+1)-stamp(i))
    parts.push(bytes(33,249,4,4),word(delay),bytes(0,0,44,0,0,0,0),...dims,bytes(0,8),data)
    previous=data
    i++
  }
  return {
    count,
    add(pixels){
      if(i>=count||pixels.length!==4*w*h)throw Error('Incorrect GIF frame size or count.')
      append(new Blob([compress(pixels)]))
    },
    repeat(){append(previous)},
    finish(){
      if(i!==count)throw Error('The GIF is incomplete. Try again.')
      return new Blob([...parts,bytes(59)],{type:'image/gif'})
    }
  }
}
