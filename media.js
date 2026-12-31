// SPDX-License-Identifier: AGPL-3.0-or-later
import {dimensions} from './export-options.js'
import {renderGIF,renderMP4,nativeVideo,photoHold} from './encode.js'
export {nativeVideo}
import {mosaic,mediaKeys,paneKeys,paneVideos,seekPreview} from './layouts.js'
import {fitPhotoClock,renderPhotos} from './webm.js'
import {frame,at,total,preview,previewSide,playbackClock,holdUntil,size,clamp,previewTitles} from './timeline.js'

export const uid=()=>crypto.randomUUID()
export const assets=new Map()
const canvas=document.querySelector('#screen')
export const ctx=canvas.getContext('2d',{alpha:false})
let stage,restorePreview
// Follow rotation and full-screen changes without forcing layout on each tick.
new ResizeObserver(([entry])=>{
  const {width,height}=entry.contentRect
  stage={width:width*devicePixelRatio,height:height*devicePixelRatio}
}).observe(canvas)
let audio,output,monitor,render,analyser,wave
export function peak(){
  if(!analyser||!playing)return 0
  analyser.getFloatTimeDomainData(wave)
  let value=0
  for(const sample of wave)value=Math.max(value,Math.abs(sample))
  return Math.min(1,value)
}
let generation=0
let playing=false,active=[],handle=0,recording=null,cancelled=false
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
  a.el.onseeked=null
  a.el.pause?.();a.node?.disconnect();a.gain?.disconnect()
  a.el.removeAttribute('src');a.el.load?.()
  URL.revokeObjectURL(a.url)
  assets.delete(key)
}
export function clear(){
  restorePreview=null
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
  const ids=paneKeys(c)
  const same=grid?.canvas.width===w&&grid.canvas.height===h&&grid.ids.length===ids.length&&ids.every((k,i)=>grid.ids[i]===k)
  if(same&&!grid.moving)return grid.canvas
  const surface=grid?.canvas??document.createElement('canvas')
  if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h}
  const panes=ids.map(k=>assets.get(k))
  mosaic(surface.getContext('2d'),panes.map(a=>a.el))
  grid={canvas:surface,ids,moving:panes.some(a=>a.kind==='video')}
  return surface
}
let paintId=0
const videoTime=(a,time)=>Math.min(a.length-.001,time)
export function paint(model,time,seek=false,titles=null){
  const pos=at(model.clips,time),id=++paintId
  const draw=()=>frame(ctx,picture(pos.c),assets.get(model.overlay?.key)?.el,model,time,false,titles)
  if(!seek){draw();return}
  const videos=paneVideos(pos.c,assets)
  const current=()=>!playing&&paintId===id&&assets.has(pos.c.key)
  seekPreview(videos,pos.time,current,()=>{
    if(!current())return
    draw()
    // On hardware decoders seeked can fire one compositor frame before
    // drawImage sees the new picture. Only refresh a settled, paused seek.
    if(videos.length)requestAnimationFrame(()=>{
      if(current())requestAnimationFrame(()=>{
        if(current()&&videos.every(v=>!v.el.seeking&&v.el.readyState>=2))draw()
      })
    })
  })
}
function initSound(){
  if(!audio){
    audio=new AudioContext()
    output=audio.createMediaStreamDestination()
    monitor=audio.createGain();monitor.connect(audio.destination)
    analyser=audio.createAnalyser()
    analyser.fftSize=1024
    wave=new Float32Array(analyser.fftSize)
    monitor.connect(analyser)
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
  if(!playing&&!recording)return
  generation++
  playing=false
  render?.abort();render=null
  cancelAnimationFrame(handle)
  active=[]
  paintId++
  for(const {el} of assets.values()){el.pause?.();el.onseeked=null}
  if(recording){
    cancelled=abort
    if(recording.state!=='inactive')recording.stop()
  }
  const restore=restorePreview
  restorePreview=null
  restore?.()
}
const stills=model=>!model.sound&&model.clips.every(c=>!paneVideos(c,assets).length)
export function photoExport(model,mime){
  return mime?.startsWith('video/webm')&&stills(model)&&typeof globalThis.VideoEncoder?.isConfigSupported==='function'&&
    typeof VideoFrame==='function'&&typeof AbortSignal.prototype.throwIfAborted==='function'
}
export function webmFormat(model){
  if(location.hostname==='appassets.androidplatform.net'&&photoExport(model,'video/webm'))return 'video/webm'
  if(!globalThis.MediaRecorder?.isTypeSupported||!canvas.captureStream)return null
  return ['video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))
}
export async function play(model,from,events,config){
  if(playing)return
  const session=++generation
  playing=true
  const deliver=(blob,info)=>{
    try{events.file(blob,info)}catch(e){events.error(e)}
  }
  const duration=total(model.clips),[full,rate]=tier(),fps=config?.fps||rate
  const hasSound=!!model.sound||model.clips.some(c=>c.volume&&paneVideos(c,assets).length)
  let startAt=from>=duration?0:from,begin,lastClip=-1
  try{
    if(config?.mime==='video/mp4'||config?.mime==='image/gif'){
      const job=render=new AbortController()
      // The preview can remain at the user's selected tier. Give the encoder
      // its own surface so resizing the window cannot change the movie.
      const target=document.createElement('canvas')
      ;[target.width,target.height]=dimensions(model.ratio,config.height)
      try{
        const renderFile=config.mime==='image/gif'?renderGIF:renderMP4
        const {blob,info}=await renderFile(target,model,assets,fps,events,job.signal,picture,config)
        if(job.signal.aborted||session!==generation)return
        render=null;stop();events.end();deliver(blob,info)
      }finally{
        target.width=target.height=1
        if(render===job)render=null
      }
      return
    }
    if(hasSound)await initSound()
    if(!playing||generation!==session)return
    if(config){
      resize(model.ratio,config.height)
      if(photoExport(model,config.mime)){
        const job=render=new AbortController()
        try{
          // Only the frame-clock encoder can reuse an unchanged surface.
          // Real-time capture below still needs a paint for every frame.
          let hold=-Infinity,painted=-1
          const draw=time=>{
            if(time<hold&&painted===paintId)return
            paint(model,time)
            painted=paintId
            hold=photoHold(model,at(model.clips,time),time)
          }
          const blob=await renderPhotos(canvas,duration,fps,draw,events.tick,job.signal,config.bitrate)
          if(job.signal.aborted)return
          if(blob){
            render=null;stop();events.end();deliver(blob)
            return
          }
        }catch(e){
          if(job.signal.aborted)return
          throw e
        }finally{if(render===job)render=null}
      }
      if(!playing||generation!==session)return
      if(!canvas.captureStream||!globalThis.MediaRecorder?.isTypeSupported?.(config.mime))
        throw Error('WebM recording is unavailable on this device. Choose MP4 to export this project.')
      const first=at(model.clips,0)
      await Promise.all(paneVideos(first.c,assets).map(a=>{
        a.el.onseeked=null
        if(a.el.seeking||Math.abs(a.el.currentTime-first.time)>.005){
          return wait(a.el,'seeked',()=>{a.el.currentTime=first.time})
        }
      }))
      if(!playing||generation!==session)return
      paint(model,0)
      const stream=canvas.captureStream(fps)
      if(hasSound)stream.addTrack(output.stream.getAudioTracks()[0].clone())
      const chunks=[]
      let rec
      try{rec=new MediaRecorder(stream,{mimeType:config.mime,videoBitsPerSecond:config.bitrate??config.height*config.height*fps*.33})}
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
        if(!cancelled&&blob.size)deliver(blob)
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
    let corrected=0
    async function activate(pos){
      const videos=paneVideos(pos.c,assets)
      for(const a of active)if(!videos.includes(a))a.el.pause()
      active=videos;lastClip=pos.i;corrected=0
      if(!videos.length)return
      let timer
      try{
        const started=videos.map((a,i)=>{
          const gain=i===0?pos.c.volume:0
          a.el.onseeked=null
          a.el.muted=!gain
          if(gain||a.node)wire(a,gain)
          a.el.playbackRate=pos.c.rate
          if(Math.abs(a.el.currentTime-pos.time)>.02)a.el.currentTime=videoTime(a,pos.time)
          return a.el.play()
        })
        await Promise.race([Promise.all(started),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('Playback timed out. Try a smaller video.')),10000)
        })])
      }catch(e){
        if(active!==videos||session!==generation)return
        if(pos.c.tiles)throw Error('Could not play all panes. Try lower-resolution videos or replace a pane with a photo.')
        throw e
      }finally{clearTimeout(timer)}
    }
    await activate(at(model.clips,startAt))
    if(!playing||generation!==session)return
    const titles=config?null:previewTitles(model.titles)
    const auto=!config&&quality()==='Auto'
    const [w,h]=size(model.ratio,full),next=playbackClock(fps,auto)
    let position=startAt,hold=startAt,painted=-1
    const currentSide=()=>Math.min(canvas.width,canvas.height)
    if(auto)restorePreview=()=>{
      if(currentSide()===full)return
      resize(model.ratio,full)
      paint(model,position,true)
    }
    // A lone video already has a clock synchronized to its sound. Account
    // for decoder startup latency but never hang on a stalled media clock.
    const source=!config&&!model.sound&&model.clips.length===1&&active.length===1?active[0].el:null
    begin=performance.now()
    const tick=now=>{
      if(!playing||generation!==session)return
      try{
        const elapsed=startAt+(now-begin)/1000
        let time=clamp(elapsed,position,duration)
        if(source&&!source.seeking&&!source.ended){
          const c=model.clips[0],mediaTime=(source.currentTime-c.start)/c.rate
          if(Math.abs(mediaTime-elapsed)<.35)time=clamp(mediaTime,position,duration)
        }
        const budget=auto&&stage?previewSide(w,h,full,stage.width,stage.height):full
        // Audio clocks update in uneven chunks. Pace draws from rAF while
        // using media time for the playhead, captions and motion.
        const target=next(now-begin,budget)
        if((target!==null&&(time>position||now===begin))||time===duration){
          const pos=at(model.clips,time)
          if(pos.i!==lastClip)activate(pos)?.catch(e=>{if(playing&&generation===session){stop(true);events.error(e)}})
          else if(pos.c.tiles&&now>=corrected){
            // Keep each decoder on the shared clock without issuing a
            // stream of overlapping seeks on slower devices.
            for(const a of active){
              if(a.el.error)throw Error('A video stopped decoding. Try fewer moving panes.')
              if(!a.el.seeking&&Math.abs(a.el.currentTime-pos.time)>.095*pos.c.rate){
                a.el.currentTime=videoTime(a,pos.time)
              }
            }
            corrected=now+180
          }
          if(auto&&target!==null&&currentSide()!==target){
            resize(model.ratio,target)
            hold=time
          }
          position=time
          if(config||active.length||painted!==paintId||time>=hold){
            paint(model,time,false,titles)
            painted=paintId
            hold=config||active.length?time:holdUntil(model,pos,time)
          }
          events.tick(time)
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
export async function persist(m,expected=null,cover){
  if(!bytesOnly){
    try{return await writeDraft(m,expected,null,cover)}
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
  const revision=await writeDraft(m,expected,bytes,cover)
  bytesOnly=true
  return revision
}
async function writeDraft(m,expected,bytes,cover){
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
          kind:m.clips.some(c=>paneVideos(c,assets).length)?'video':'photo',
          count:m.clips.length,ratio:m.ratio,favorite:!!row?.favorite,trashed:false}
        // A chosen poster belongs to this device's library, never to the
        // movie, a media source, or a portable project backup.
        if(cover===undefined&&row?.customCover)cover=row.cover
        if(cover){card.cover=cover;card.customCover=true}
        cards.put(card,m.id)
        edits.put(m,m.id)
      }catch(e){tx.abort();reject(e)}
    }
  })
}
