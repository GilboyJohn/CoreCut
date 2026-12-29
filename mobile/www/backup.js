// SPDX-License-Identifier: AGPL-3.0-or-later
// User-selected backups. No network, persistent password or remote file references.
import {corrections} from './retouch.js'
import {mediaKeys} from './layouts.js'
const magic=new TextEncoder().encode('CCTOUCH1')
const block=1024*1024,max=128*block,headerSize=36
const invalid=()=>{throw Error('Choose an intact .cctouch file from CoreCut Mobile.')}
const secured=()=>{if(!globalThis.crypto?.subtle)throw Error('Open CoreCut Mobile over HTTPS or in the Android app to use backups.')}
const uint=n=>{const a=new Uint8Array(4);new DataView(a.buffer).setUint32(0,n);return a}
const read=a=>new DataView(a.buffer,a.byteOffset,4).getUint32(0)
const bytes=async(blob,start,end)=>new Uint8Array(await blob.slice(start,end).arrayBuffer())

async function derive(password,header){
  secured()
  if(typeof password!=='string'||password.length<12||password.length>160||!password.trim())throw Error('Use a passphrase of 12 to 160 characters.')
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:header.slice(8,24),iterations:600000},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}

// A fresh salt and nonce prefix per file, plus a distinct counter per block.
// The authenticated header binds the exact file length and format to every block.
function params(header,i){
  const iv=new Uint8Array(12)
  iv.set(header.subarray(24,32));iv.set(uint(i),8)
  return {name:'AES-GCM',iv,additionalData:header,tagLength:128}
}
function check(ok){if(!ok)invalid()}
const inRange=(x,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi
const text=(s,limit)=>typeof s==='string'&&s.length>0&&s.length<=limit
function fields(value,names){
  check(value&&typeof value==='object'&&!Array.isArray(value))
  const allowed=names.split(' ')
  check(Object.keys(value).every(k=>allowed.includes(k)))
}
function span(c){
  check(inRange(c.start,0,345600)&&inRange(c.end,0,345600)&&c.start<c.end)
}
function numbers(c,limits){
  for(const [name,[lo,hi]] of Object.entries(limits))check(inRange(c[name],lo,hi))
}
const clipLimits={rate:[.25,4],volume:[0,150],x:[-81,81],y:[-81,81],toX:[-81,81],toY:[-81,81],
  zoom:[24,321],toZoom:[24,321],light:[10,200],contrast:[10,200],sat:[0,240],gray:[0,100],sepia:[0,100],blur:[0,15]}
import {captionStyles} from './caption-timing.js'
function validate(m){
  fields(m,'name ratio clips titles overlay sound photoEdit')
  check(text(m.name,120)&&['9:16','16:9','1:1','4:5','4:3','3:4','2:1'].includes(m.ratio))
  check(Array.isArray(m.clips)&&m.clips.length>0&&m.clips.length<=32)
  if(m.photoEdit!==undefined)check(m.photoEdit===true&&m.clips.length===1&&!m.clips[0]?.tiles&&!m.sound)
  check(Array.isArray(m.titles)&&m.titles.length<=4000)
  for(const c of m.clips){
    fields(c,'key tiles portrait start end savedVolume angle fit flip curve curveStart curveEnd effect strength transition entrance keyColor background '+
      [...Object.keys(clipLimits),...Object.keys(corrections)].join(' '))
    for(const [key,limits] of Object.entries(corrections))if(c[key]!==undefined)check(inRange(c[key],...limits))
    if(c.subjectX!==undefined||c.subjectY!==undefined)check(c.subjectX!==undefined&&c.subjectY!==undefined&&c.keyColor===undefined)
    for(const key of ['keyColor','background'])if(c[key]!==undefined)check(typeof c[key]==='string'&&/^#[a-f0-9]{6}$/i.test(c[key]))
    if(c.tiles!==undefined)check(Array.isArray(c.tiles)&&c.tiles.length>=1&&c.tiles.length<=8&&c.tiles.every(k=>text(k,80)))
    if(c.portrait!==undefined){
      fields(c.portrait,'Face Body Hair')
      for(const p of Object.values(c.portrait)){
        fields(p,'x y width height amount')
        numbers(p,{x:[0,100],y:[0,100],width:[5,100],height:[5,100],amount:[0,100]})
      }
    }
    span(c);numbers(c,clipLimits)
    if(c.savedVolume!==undefined)check(inRange(c.savedVolume,0,150))
    check(text(c.key,80)&&[0,90,180,270].includes(c.angle)&&typeof c.flip==='boolean'&&['Fit','Fill'].includes(c.fit))
    check(['Cut','Fade','Flash','Slide','Wipe','Iris','Rise','Push in','Blinds','Diagonal','Doors','Wheel'].includes(c.transition))
    check([undefined,'None','Vignette','Warm wash','Cool wash','Letterbox','Soft matte','Light leak','Twilight','Scanlines','Orbit'].includes(c.effect))
    check([undefined,'Linear','Smooth','Ease in','Ease out'].includes(c.curve))
    check(inRange(c.curveStart??0,0,1)&&inRange(c.curveEnd??1,0,1)&&(c.curveStart??0)<=(c.curveEnd??1))
    check(inRange(c.entrance??.48,.1,2)&&inRange(c.strength??50,0,100))
  }
  for(const t of m.titles){
    fields(t,'value x y start end color font size fade motion caption')
    if(t.caption!==undefined)check(typeof t.caption==='string'&&Object.hasOwn(captionStyles,t.caption))
    check([undefined,'Still','Lift','Reveal','Pop'].includes(t.motion))
    span(t);numbers(t,{y:[0,100],size:[1,32]})
    check(inRange(t.x??50,0,100)&&inRange(t.fade??0,0,2)&&text(t.value,1024))
    check(['sans-serif','serif','monospace'].includes(t.font)&&text(t.color,7)&&/^#[a-f\d]{6}$/i.test(t.color))
  }
  if(m.overlay!==null){
    fields(m.overlay,'key x y width opacity start end')
    check(text(m.overlay.key,80));span(m.overlay)
    numbers(m.overlay,{x:[0,100],y:[0,100],width:[5,140],opacity:[0,100]})
  }
  if(m.sound!==null){
    fields(m.sound,'key loop volume')
    check(text(m.sound.key,80)&&typeof m.sound.loop==='boolean'&&inRange(m.sound.volume,0,150))
  }
  return mediaKeys(m)
}

const allowedType=t=>typeof t==='string'&&/^(?:image\/(?:jpeg|png|avif|gif|webp|heic|heif|bmp)|(?:audio|video)\/[a-z\d.+-]{1,48})$/i.test(t)
export async function pack(model,assets,password,progress=()=>{}){
  secured()
  const {name,ratio,clips,titles,overlay,sound}=model
  if(titles?.length>4000)throw Error('A backup can contain up to 4,000 text or caption items. No edits were removed.')
  const project={name,ratio,clips,titles,overlay,sound}
  if(model.photoEdit===true)project.photoEdit=true
  const media=validate(project).map(key=>assets.get(key)?.file)
  // Older look links can explicitly store Still. It means no entrance.
  // Keep those titles portable without modifying the original draft.
  project.titles=titles.map(t=>{
    if(t.motion!=='Still')return t
    const {motion,...still}=t
    return still
  })
  if(project.photoEdit)check(media[0]?.type?.startsWith('image/'))
  if(!media.every(f=>f?.size&&allowedType(f.type)))throw Error('A media type in this edit cannot be backed up.')
  const info=new TextEncoder().encode(JSON.stringify({project,files:media.map(f=>({size:f.size,type:f.type}))}))
  const data=new Blob([uint(info.length),info,...media])
  if(info.length>4*block||data.size>max)throw Error('Backups support up to 128 MB including all original media. Keep the originals for larger edits.')
  const header=new Uint8Array(headerSize)
  header.set(magic);header.set(crypto.getRandomValues(new Uint8Array(24)),8);header.set(uint(data.size),32)
  const key=await derive(password,header)
  const result=[header]
  for(let i=0;i*block<data.size;i++){
    progress(i*block/data.size)
    const part=await bytes(data,i*block,(i+1)*block)
    result.push(await crypto.subtle.encrypt(params(header,i),key,part))
  }
  progress(1)
  return new Blob(result,{type:'application/octet-stream'})
}

export async function unpack(file,password,progress=()=>{}){
  secured()
  const header=await bytes(file,0,headerSize)
  check(header.length===headerSize&&magic.every((v,i)=>header[i]===v))
  const length=read(header.subarray(32))
  check(length>4&&length<=max&&file.size===headerSize+length+16*Math.ceil(length/block))
  const key=await derive(password,header),chunks=[]
  for(let i=0;i*block<length;i++){
    progress(i*block/length)
    const offset=headerSize+i*(block+16)
    const part=await bytes(file,offset,offset+block+16)
    try{chunks.push(await crypto.subtle.decrypt(params(header,i),key,part))}
    catch{throw Error('Wrong passphrase or damaged backup. Check the file and try again.')}
  }
  const raw=new Blob(chunks)
  chunks.length=0
  const n=read(await bytes(raw,0,4))
  check(n>0&&n<=4*block&&n+4<raw.size)
  let manifest
  try{manifest=JSON.parse(await raw.slice(4,4+n).text())}catch{invalid()}
  fields(manifest,'files project')
  const {files,project}=manifest,keys=validate(project)
  check(Array.isArray(files)&&files.length===keys.length)
  let pos=n+4
  const media=files.map((entry,i)=>{
    fields(entry,'size type')
    const {size,type}=entry
    check(Number.isSafeInteger(size)&&size>0&&pos+size<=length&&allowedType(type))
    const slice=raw.slice(pos,pos+size,type)
    pos+=size
    return new File([slice],'Media '+(i+1),{type})
  })
  if(project.photoEdit)check(media[0].type.startsWith('image/'))
  check(pos===length)
  progress(1)
  return {project,keys,media}
}
