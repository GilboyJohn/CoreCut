// SPDX-License-Identifier: AGPL-3.0-or-later
// A non-fragmented MP4. The movie clock is divisible by every UI frame rate
// and the audio sample rate. Durations never come from wall time or rAF.
export const scale=48000
export const frameRates=Object.freeze([24,25,30,50,60])
const limit=192*1024*1024
const bytes=(...values)=>Uint8Array.from(values)
const zeros=n=>new Uint8Array(n)
const text=s=>new TextEncoder().encode(s)
const short=n=>bytes(n>>>8,n)
const word=n=>bytes(n>>>24,n>>>16,n>>>8,n)
function words(numbers){
  const data=new DataView(new ArrayBuffer(numbers.length*4))
  numbers.forEach((n,i)=>data.setUint32(i*4,n))
  return data.buffer
}
function box(name,...data){
  const payload=new Blob([text(name),...data])
  return new Blob([word(payload.size+4),payload])
}
const full=(name,flags,...data)=>box(name,word(flags),...data)
const matrix=words([65536,0,0,0,65536,0,0,0,0x40000000])
const unit=word(65536)
const volume=short(256)
const dataRef=new Blob([zeros(6),short(1)])
const dataInfo=box('dinf',full('dref',0,word(1),full('url ',1)))
const fileType=box('ftyp',text('isom'),word(512),text('isomiso2mp41'))
const tooLarge=()=>new DOMException('The video exceeds 192 MB. Choose a smaller size or a shorter edit.','QuotaExceededError')

export function frameCount(seconds,fps){
  const count=Math.ceil(seconds*fps-1e-7)
  if(!frameRates.includes(fps)||!Number.isSafeInteger(count)||count<1||count>216000)
    throw Error('Choose 24, 25, 30, 50 or 60 fps for an edit of up to 216,000 frames.')
  return count
}
export const stamp=(i,fps)=>Math.round(i*1000000/fps)

function videoEntry(width,height,description){
  const name=text('CoreCut')
  return box(description?'avc1':'jpeg',dataRef,zeros(16),short(width),short(height),
    word(0x00480000),word(0x00480000),word(0),short(1),bytes(name.length),name,
    zeros(31-name.length),short(24),short(65535),...(description?[box('avcC',description)]:[]))
}
function descriptor(tag,...data){
  const body=new Blob(data)
  if(body.size>=128)throw Error('Unsupported audio configuration.')
  return new Blob([bytes(tag,body.size),body])
}
function audioEntry(audio){
  const fields=[dataRef,zeros(8),short(2),short(16),word(0),word(scale*65536)]
  if(!audio.config)return box('sowt',...fields)
  const decoder=descriptor(4,bytes(0x40,0x15,0,0,0),word(192000),word(160000),descriptor(5,audio.config))
  return box('mp4a',...fields,full('esds',0,descriptor(3,short(2),bytes(0),decoder,descriptor(6,bytes(2)))))
}
function track({id,entry,width=0,height=0,offset,duration,sizes,count,step,keys,skip=0}){
  const video=id===1
  const header=full('tkhd',7,words([0,0,id,0,duration]),zeros(12),video?short(0):volume,
    short(0),matrix,word(width*65536),word(height*65536))
  const mediaHeader=full('mdhd',0,words([0,0,scale,count*step]),short(0x55c4),short(0))
  const handler=full('hdlr',0,word(0),text(video?'vide':'soun'),zeros(12),text(video?'Video':'Audio'),bytes(0))
  const tables=box('stbl',full('stsd',0,word(1),entry),full('stts',0,words([1,count,step])),
    full('stsc',0,words([1,1,count,1])),full('stsz',0,words([sizes?0:4,count]),sizes?words(sizes):zeros(0)),
    full('stco',0,words([1,offset])),...(keys&&keys.length<count?[full('stss',0,word(keys.length),words(keys))]:[]))
  const info=box('minf',video?full('vmhd',1,zeros(8)):full('smhd',0,zeros(4)),dataInfo,tables)
  const edits=count*step===duration&&!skip?[]:[box('edts',full('elst',0,words([1,duration,skip,65536])))]
  return box('trak',header,...edits,box('mdia',mediaHeader,handler,info))
}

// Only accept one ordered, non-reordering video sample for each requested
// instant. Do not hide a skipped frame by stretching a neighbouring sample.
export function mp4Track(width,height,seconds,fps){
  const count=frameCount(seconds,fps),step=scale/fps,duration=count*step
  if(![width,height].every(n=>Number.isInteger(n)&&n>=2&&n<=4096&&n%2===0))
    throw Error('Unsupported output size.')
  let description=null,total=0
  const sizes=[],keys=[],parts=[]
  function add(blob,key,timestamp){
    const i=parts.length
    if(!blob.size||i>=count||Math.abs(timestamp-stamp(i,fps))>1||!Number.isFinite(timestamp)||(!i&&!key))
      throw Error('The encoder skipped or reordered a frame. Please retry at a smaller resolution.')
    if((total+=blob.size)>limit)throw tooLarge()
    if(key)keys.push(i+1)
    sizes.push(blob.size)
    parts.push(blob)
  }
  return {
    count,duration,
    avc(chunk,meta){
      const config=meta?.decoderConfig?.description
      if(config){
        const next=ArrayBuffer.isView(config)?new Uint8Array(config.buffer,config.byteOffset,config.byteLength):new Uint8Array(config)
        if(next.length<7||next[0]!==1||description&&(next.length!==description.length||next.some((b,i)=>b!==description[i])))
          throw Error('The H.264 configuration changed during export.')
        description=next.slice()
      }
      if(!description)throw Error('The encoder returned no H.264 configuration.')
      const data=new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      add(new Blob([data]),chunk.type==='key',chunk.timestamp)
    },
    jpeg(blob,timestamp){
      if(description||blob?.type!=='image/jpeg')throw Error('This device cannot export JPEG frames.')
      add(blob,true,timestamp)
    },
    finish(audio){
      if(sizes.length!==count)throw new DOMException('Incomplete video. No file was saved.','EncoderError')
      if(audio){
        if(!audio.blob.size||audio.count*audio.step-(audio.skip||0)<duration||
           (audio.sizes?audio.sizes.reduce((a,b)=>a+b,0):audio.count*4)!==audio.blob.size)
          throw Error('Incomplete audio. No file was saved.')
        if(total+audio.blob.size>limit)throw tooLarge()
      }
      const header=full('mvhd',0,words([0,0,scale,duration]),unit,volume,zeros(10),matrix,zeros(24),word(audio?3:2))
      const movie=offset=>box('moov',header,
        track({id:1,entry:videoEntry(width,height,description),width,height,offset,duration,sizes,count,step,keys}),
        ...(audio?[track({...audio,id:2,entry:audioEntry(audio),offset:offset+total,duration})]:[]))
      const offset=fileType.size+movie(0).size+8
      const body=new Blob(audio?[...parts,audio.blob]:parts)
      return new Blob([fileType,movie(offset),box('mdat',body)],{type:'video/mp4'})
    }
  }
}
