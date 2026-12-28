// SPDX-License-Identifier: AGPL-3.0-or-later
import {fitPhotoClock,renderPhotos} from './webm.js'
import {frame,at,total,preview,size,clamp} from './timeline.js'
import {mosaic,mediaKeys} from './layouts.js'

export const uid=()=>crypto.randomUUID()
export const assets=new Map()
const canvas=document.querySelector('#screen')
export const ctx=canvas.getContext('2d',{alpha:false})
let audio,output,monitor,render
let generation=0
let playing=false,active=null,handle=0,recording=null,cancelled=false
export const running=()=>playing
export function quality(){
  try{return localStorage.getItem('corecut-quality')||'Auto'}catch{return 'Auto'}
}
export const tier=()=>preview(quality(),
  navigator.hardwareConcurrency||6,navigator.deviceMemory||6,navigator.connection?.saveData)
export function resize(ratio,side=tier()[0]){
  const [w,h]=size(ratio,side)
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
}
function wait(el,event,start){
  return new Promise((resolve,reject)=>{
    const finish=err=>{
      clearTimeout(timer)
      el.removeEventListener(event,done);el.removeEventListener('error',fail)
      if(err)reject(Error('Media unavailable. Try a shorter MP4, JPEG, PNG or audio file.'))
      else resolve()
    }
    const done=()=>finish(false),fail=()=>finish(true)
    const timer=setTimeout(fail,16000)
    el.addEventListener(event,done);el.addEventListener('error',fail)
    try{start()}catch{fail()}
  })
}
export function dispose(key){
  if(grid?.ids.includes(key))grid=null
  const a=assets.get(key)
  if(!a)return
  a.el.pause?.();a.node?.disconnect();a.gain?.disconnect()
  a.el.removeAttribute('src');a.el.load?.()
  URL.revokeObjectURL(a.url)
  assets.delete(key)
}
export function clear(){
  stop()
  for(const key of assets.keys())dispose(key)
}
export async function load(file,key=uid()){
  const kind=file.type.startsWith('image/')?'img':file.type.startsWith('audio/')?'audio':'video'
  if(file.type==='image/svg+xml'||!file.size)throw Error('Choose a photo, audio file or video.')
  const el=document.createElement(kind),url=URL.createObjectURL(file)
  const a={key,file,url,kind,el}
  assets.set(key,a)
  try{
    el.playsInline=true
    el.preload='auto'
    await wait(el,kind==='img'?'load':'loadeddata',()=>{el.src=url})
    a.length=kind==='img'?3:el.duration
    if(!Number.isFinite(a.length)||a.length<.1)throw Error('This clip has no usable duration.')
    if(kind!=='audio'){
      const w=el.videoWidth||el.naturalWidth,h=el.videoHeight||el.naturalHeight
      if(!w||!h)throw Error('No picture could be read.')
      const thumb=document.createElement('canvas')
      thumb.width=132;thumb.height=90
      const k=Math.max(132/w,90/h)
      thumb.getContext('2d').drawImage(el,(132-w*k)/2,(90-h*k)/2,w*k,h*k)
      a.thumb=thumb.toDataURL('image/jpeg',.72)
    }
    return a
  }catch(e){dispose(key);throw e}
}
// Cache a single composition, invalidating when a pane, aspect or output
// resolution changes. Paint and export both render from the original files.
let grid=null
export function picture(c,w=canvas.width,h=canvas.height){
  if(!c.tiles)return assets.get(c.key).el
  const ids=[c.key,...c.tiles]
  if(grid?.canvas.width===w&&grid.canvas.height===h&&grid.ids.length===ids.length&&ids.every((k,i)=>grid.ids[i]===k))return grid.canvas
  const surface=document.createElement('canvas')
  surface.width=w;surface.height=h
  mosaic(surface.getContext('2d'),ids.map(k=>assets.get(k).el))
  grid={canvas:surface,ids}
  return surface
}
export function paint(model,time,seek=false){
  const pos=at(model.clips,time),a=assets.get(pos.c.key)
  if(seek&&a.kind==='video'){
    a.el.onseeked=()=>{if(!playing)frame(ctx,a.el,assets.get(model.overlay?.key)?.el,model,time)}
    a.el.currentTime=Math.min(a.el.duration-.001,pos.time)
  }
  frame(ctx,picture(pos.c),assets.get(model.overlay?.key)?.el,model,time)
}
function initSound(){
  if(!audio){
    audio=new AudioContext()
    output=audio.createMediaStreamDestination()
    monitor=audio.createGain();monitor.connect(audio.destination)
  }
  return audio.resume()
}
function wire(a,gain){
  if(!a.node){
    a.node=audio.createMediaElementSource(a.el)
    a.gain=audio.createGain()
    a.node.connect(a.gain);a.gain.connect(output);a.gain.connect(monitor)
  }
  a.gain.gain.value=gain/100
}
export function stop(abort=false){
  generation++
  playing=false
  render?.abort();render=null
  cancelAnimationFrame(handle)
  active=null
  for(const {el} of assets.values()){el.pause?.();el.onseeked=null}
  if(recording){
    cancelled=abort
    if(recording.state!=='inactive')recording.stop()
  }
}
const stills=model=>!model.sound&&model.clips.every(c=>assets.get(c.key).kind==='img')
export function photoExport(model,mime){
  return mime?.startsWith('video/webm')&&stills(model)&&typeof globalThis.VideoEncoder?.isConfigSupported==='function'&&
    typeof VideoFrame==='function'&&typeof AbortSignal.prototype.throwIfAborted==='function'
}
export function format(model){
  if(location.hostname==='appassets.androidplatform.net'&&photoExport(model,'video/webm'))return 'video/webm'
  if(!window.MediaRecorder||!canvas.captureStream)return null
  return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))
}
export async function play(model,from,events,config){
  if(playing)return
  const session=++generation
  playing=true
  const duration=total(model.clips),fps=config?.fps||tier()[1]
  const hasSound=!!model.sound||model.clips.some(c=>assets.get(c.key).kind==='video'&&c.volume)
  let startAt=from>=duration?0:from,begin,last=-Infinity,lastClip=-1
  try{
    if(hasSound)await initSound()
    if(!playing||generation!==session)return
    if(config){
      resize(model.ratio,config.height)
      if(photoExport(model,config.mime)){
        const job=render=new AbortController()
        try{
          const blob=await renderPhotos(canvas,duration,fps,t=>paint(model,t),events.tick,job.signal)
          if(job.signal.aborted)return
          if(blob){
            render=null;stop();events.end();events.file(blob)
            return
          }
        }catch(e){
          if(job.signal.aborted)return
          throw e
        }finally{if(render===job)render=null}
      }
      const first=at(model.clips,0),a=assets.get(first.c.key)
      if(a.kind==='video'&&(a.el.seeking||Math.abs(a.el.currentTime-first.time)>.005)){
        await wait(a.el,'seeked',()=>{a.el.currentTime=first.time})
      }
      if(!playing||generation!==session)return
      paint(model,0)
      const stream=canvas.captureStream(fps)
      if(hasSound)stream.addTrack(output.stream.getAudioTracks()[0].clone())
      const chunks=[]
      let rec
      try{rec=new MediaRecorder(stream,{mimeType:config.mime,videoBitsPerSecond:config.height*config.height*fps*.33})}
      catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
      cancelled=false
      // Never deliver a partial video if the webview runs out of export space.
      const budget=location.hostname==='appassets.androidplatform.net'||navigator.deviceMemory<=4?128:512
      let recorded=0
      rec.ondataavailable=e=>{
        if(!e.data.size||recording!==rec||cancelled)return
        recorded+=e.data.size
        if(recorded>budget*1024*1024){
          chunks.length=0
          stop(true)
          events.error(Error('This recording reached the '+budget+' MB limit. Shorten the edit or choose a lower resolution.'))
          return
        }
        chunks.push(e.data)
      }
      rec.onerror=()=>{if(recording===rec){stop(true);events.error(Error('Recording failed. Reduce the output resolution.'))}}
      const photosOnly=stills(model)
      rec.onstop=async()=>{
        stream.getTracks().forEach(t=>t.stop())
        if(recording!==rec)return
        if(cancelled){recording=null;return}
        let blob=new Blob(chunks,{type:config.mime.split(';')[0]})
        chunks.length=0
        if(!cancelled&&photosOnly&&blob.size){
          // Keep the original recording if the device cannot read it back.
          try{blob=await fitPhotoClock(blob,duration,fps)}catch{}
        }
        if(recording!==rec)return
        recording=null
        if(!cancelled&&blob.size)events.file(blob)
        else if(!cancelled)events.error(Error('The recorder returned no data.'))
      }
      try{rec.start(500);recording=rec}
      catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
    }
    if(model.sound){
      const s=assets.get(model.sound.key)
      wire(s,model.sound.volume);s.el.loop=model.sound.loop;s.el.currentTime=startAt%s.length
      if(model.sound.loop||startAt<s.length)await s.el.play()
    }
    if(!playing||generation!==session)return
    function activate(pos){
      const a=assets.get(pos.c.key)
      if(active&&active!==a)active.el.pause?.()
      active=a;lastClip=pos.i
      if(a.kind!=='video')return
      a.el.onseeked=null
      a.el.muted=!pos.c.volume
      if(hasSound)wire(a,pos.c.volume)
      a.el.playbackRate=pos.c.rate
      if(Math.abs(a.el.currentTime-pos.time)>.02)a.el.currentTime=pos.time
      return a.el.play()
    }
    await activate(at(model.clips,startAt))
    if(!playing||generation!==session)return
    begin=performance.now()
    const tick=now=>{
      if(!playing)return
      try{
        const time=clamp(startAt+(now-begin)/1000,0,duration)
        if(now-last>=1000/fps-.6||time===duration){
          const pos=at(model.clips,time)
          if(pos.i!==lastClip)activate(pos)?.catch(e=>{if(playing&&generation===session){stop(true);events.error(e)}})
          paint(model,time)
          events.tick(time)
          last=now-((now-last<200)?(now-last)%(1000/fps):0)
        }
        if(time>=duration){stop();events.end();return}
        handle=requestAnimationFrame(tick)
      }catch(e){stop(true);events.error(e)}
    }
    tick(begin)
  }catch(e){if(session===generation){stop(true);events.error(e)}}
}

let database
function db(){
  return database??=new Promise((resolve,reject)=>{
    const r=indexedDB.open('corecut-touch-1',1)
    r.onupgradeneeded=()=>{for(const k of ['cards','edits','media'])r.result.createObjectStore(k)}
    r.onsuccess=()=>resolve(r.result)
    r.onerror=()=>reject(r.error)
  })
}
export const keys=mediaKeys
export async function read(store,key){
  const d=await db()
  return new Promise((resolve,reject)=>{
    const s=d.transaction(store).objectStore(store),req=key?s.get(key):s.getAll()
    req.onsuccess=()=>{
      const v=req.result
      resolve(store==='media'&&v?.bytes instanceof ArrayBuffer?new File([v.bytes],v.name,{type:v.type}):v)
    }
    req.onerror=()=>reject(req.error)
  })
}
export class DraftConflict extends Error{
  constructor(){super('Another window changed, moved or deleted this project.')}
}
// Pre-revision cards remain readable. Assign their first token on write,
// without upgrading the database or changing a project's editing history.
const version=card=>card.revision??JSON.stringify([card.time,card.name,!!card.favorite,!!card.trashed])
export async function loadDraft(id){
  const d=await db()
  return new Promise((resolve,reject)=>{
    const tx=d.transaction(['cards','edits'])
    const card=tx.objectStore('cards').get(id),edit=tx.objectStore('edits').get(id)
    tx.oncomplete=()=>{
      if(!card.result||card.result.trashed||edit.result?.id!==id)return reject(new DraftConflict())
      resolve({draft:edit.result,revision:version(card.result)})
    }
    tx.onabort=()=>reject(tx.error)
  })
}
// Compare the cards the user saw with the stored versions inside the
// write transaction. Even a single stale selection cancels the whole batch.
export async function manage(selection,patch){
  const d=await db()
  const name=patch?.name?.trim().slice(0,60)
  if(patch?.name!==undefined&&!name)throw Error('Enter a project name.')
  return new Promise((resolve,reject)=>{
    const tx=d.transaction(['cards','edits','media'],'readwrite')
    const cards=tx.objectStore('cards'),edits=tx.objectStore('edits')
    tx.oncomplete=resolve
    tx.onabort=()=>reject(tx.error||new DraftConflict())
    for(const seen of selection){
      const id=seen.id
      const card=cards.get(id),edit=edits.get(id)
      edit.onsuccess=()=>{
        const row=card.result,draft=edit.result
        if(!row||!draft||version(row)!==version(seen)||(!patch&&!row.trashed)){tx.abort();return}
        if(!patch){
          for(const key of keys(draft))tx.objectStore('media').delete(id+'/'+key)
          cards.delete(id);edits.delete(id);return
        }
        if(name){row.name=draft.name=name;edits.put(draft,id)}
        for(const key of ['trashed','favorite'])if(typeof patch[key]==='boolean')row[key]=patch[key]
        row.revision=uid()
        cards.put(row,id)
      }
    }
  })
}
// Some private WebKit stores accept structured data but refuse Blob objects.
// Only materialize small, newly imported files on that fallback path.
let bytesOnly=false
export async function persist(m,expected=null){
  if(!bytesOnly){
    try{return await writeDraft(m,expected,null)}
    catch(e){if(e instanceof DraftConflict||e?.name==='QuotaExceededError')throw e}
  }
  const old=expected===null?null:await loadDraft(m.id)
  if(old&&old.revision!==expected)throw new DraftConflict()
  const previous=old?keys(old.draft):[]
  const extra=keys(m).filter(id=>!previous.includes(id))
  if(extra.reduce((size,id)=>size+assets.get(id).file.size,0)>96*1024*1024)
    throw Error('This browser cannot store large media. Export before closing.')
  const bytes=new Map()
  for(const id of extra){
    const file=assets.get(id).file
    bytes.set(id,{name:file.name,type:file.type,bytes:await file.arrayBuffer()})
  }
  const revision=await writeDraft(m,expected,bytes)
  bytesOnly=true
  return revision
}
async function writeDraft(m,expected,bytes){
  const d=await db(),ids=keys(m),revision=uid()
  return new Promise((resolve,reject)=>{
    const tx=d.transaction(['cards','edits','media'],'readwrite')
    tx.oncomplete=()=>resolve(revision)
    tx.onabort=()=>reject(tx.error||new DraftConflict())
    const cards=tx.objectStore('cards'),edits=tx.objectStore('edits'),media=tx.objectStore('media')
    const current=cards.get(m.id),old=edits.get(m.id)
    old.onsuccess=()=>{
      const row=current.result
      // Null means create only. An editor with a loaded revision may
      // neither overwrite a newer record nor recreate a deleted one.
      if(expected===null ? row||old.result : !row||!old.result||row.trashed||version(row)!==expected){
        tx.abort();return
      }
      try{
        const previous=old.result?keys(old.result):[]
        for(const id of previous)if(!ids.includes(id))media.delete(m.id+'/'+id)
        for(const id of ids)if(!previous.includes(id))media.put(bytes?.get(id)??assets.get(id).file,m.id+'/'+id)
        const refs=ids.map(id=>assets.get(id))
        const card={id:m.id,name:m.name,time:Date.now(),cover:assets.get(m.clips[0].key).thumb,revision,
          duration:total(m.clips),bytes:refs.reduce((sum,a)=>sum+a.file.size,0),
          kind:m.clips.some(c=>assets.get(c.key).kind==='video')?'video':'photo',
          count:m.clips.length,ratio:m.ratio,favorite:!!row?.favorite,trashed:false}
        cards.put(card,m.id)
        edits.put(m,m.id)
      }catch(e){tx.abort();reject(e)}
    }
  })
}
