// SPDX-License-Identifier: AGPL-3.0-or-later
import {el,open,close,btn,primary,note,toast,fields,sheet,error} from './controls.js'
import {recordFailure} from './diagnostics.js'

const origin='https://appassets.androidplatform.net'
const android=location.origin===origin
let port,pending,receiveUpdate,serial=0
// Share only the existing, origin-checked Android channel. Update packets
// cannot serve as receipts for an export and carry no URLs or file bytes.
export function onAppUpdate(listener){
  receiveUpdate=listener
  if(port)sendUpdate({action:'state'})
}
export function sendUpdate(request){
  if(!port)return false
  try{port.postMessage('update:'+JSON.stringify(request));return true}catch{return false}
}
export const savingFile=()=>!!pending
window.addEventListener('message',event=>{
  // Android posts directly to the offline document, with no source window.
  if(!android||port||event.source!=null||!['','null',origin].includes(event.origin)
      ||event.data!=='corecut-save'||event.ports.length!==1)return
  port=event.ports[0]
  const theme=document.querySelector('meta[name="theme-color"]')
  const splash=document.getElementById('splash')
  const contrast=()=>{
    const light=!splash?.isConnected&&theme.content==='#ffffff'
    try{port.postMessage(light?'bars:light':'bars:dark')}catch{}
  }
  new MutationObserver(contrast).observe(theme,{attributes:true,attributeFilter:['content']})
  if(splash){
    const launch=new MutationObserver(()=>{
      if(!splash.isConnected){launch.disconnect();contrast()}
    })
    launch.observe(splash.parentNode,{childList:true})
  }
  contrast()
  port.onmessage=({data})=>{
    if(typeof data==='string'&&data.startsWith('update:')){
      let value
      try{value=JSON.parse(data.slice(7))}catch{return}
      if(value&&typeof value==='object')receiveUpdate?.(value)
      return
    }
    // Only the native port can set the inset. Never add it to the CSS env()
    // value, since newer versions of WebView can report the same pixels.
    if(typeof data==='string'&&/^inset:[0-9]{1,4}$/.test(data)){
      const top=Number(data.slice(6))/devicePixelRatio
      if(top<=innerHeight/2)document.documentElement.style.setProperty('--android-top',top+'px')
      return
    }
    const job=pending
    if(!job||typeof data!=='string')return
    const [kind,id,value]=data.split(':',3)
    if(id!==job.id)return
    if(kind==='done')settle(job,value||'Save failed.')
    else if(kind==='ready'&&!job.reading&&!job.finishing&&value===String(job.blob.size-job.offset))return sendNext(job)
  }
  if(receiveUpdate)sendUpdate({action:'state'})
})
function settle(job,message){
  if(job!==pending)return
  if(message!=='Saved to Downloads / CoreCut'&&message!=='Save cancelled.')recordFailure('SAVE')
  clearTimeout(job.timer)
  pending=null
  job.reset()
  toast(message)
}
function abort(job,message='Save cancelled.'){
  if(job!==pending)return
  try{port.postMessage('cancel:'+job.id)}catch{} // Native idle timeout also discards partial files.
  settle(job,message)
}
sheet.addEventListener('close',()=>{
  if(!sheet.open&&pending&&!pending.finishing)abort(pending)
})
function post(job,message){
  clearTimeout(job.timer)
  job.timer=setTimeout(()=>abort(job,'Save timed out. Check Downloads before retrying.'),60000)
  try{port.postMessage(message)}catch{abort(job,'Android save service interrupted. Try again.')}
}
async function sendNext(job){
  const {blob,offset,id}=job
  if(offset===blob.size){
    job.finishing=true
    job.progress('Finishing…')
    post(job,'finish:'+id)
    return
  }
  job.reading=true
  job.progress('Saving… '+Math.floor(100*offset/blob.size)+'%')
  try{
    const bytes=new Uint8Array(await blob.slice(offset,offset+49152).arrayBuffer())
    if(job!==pending)return
    if(!bytes.length)throw new Error()
    let data=''
    if(bytes.toBase64)data=bytes.toBase64()
    else{
      // Bound the argument count on older WebViews.
      for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192))
      data=btoa(data)
    }
    job.offset+=bytes.length
    job.reading=false
    post(job,'chunk:'+id+':'+data)
  }catch{abort(job,'Could not read this file. Try again.')}
}
export function deliver(blob,name,info){
  const file=new File([blob],name,{type:blob.type})
  const back=file.type==='application/octet-stream'?'Done':'Back to editor'
  const leave=btn(back,close)
  const share=btn('Share…',async()=>{
    try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError'){recordFailure('SAVE',e);error(e)}}
  })
  const save=primary('Save to device',()=>{
    if(!android){
      const a=document.createElement('a')
      a.href=URL.createObjectURL(file);a.download=name
      document.body.append(a);a.click();a.remove()
      setTimeout(()=>URL.revokeObjectURL(a.href),60000)
      return
    }
    if(!port){recordFailure('SAVE');return toast('Android save service unavailable. Reopen the editor.')}
    if(pending)return toast('A file is already being saved.')
    if(!file.size||file.size>2147483647)return toast('Invalid file size.')
    const job={id:String(++serial),blob,offset:0,
      progress(label){
        if(save.textContent!==label)save.textContent=label
        leave.disabled=!!job.finishing
      },
      reset(){
        save.textContent='Save to device'
        save.disabled=share.disabled=leave.disabled=false
        leave.textContent=back;leave.onclick=close
      }}
    pending=job
    save.disabled=share.disabled=true
    leave.textContent='Cancel save';leave.onclick=()=>abort(job)
    job.progress('Saving…')
    post(job,'save:'+job.id+':'+blob.type+':'+file.size)
  })
  const summary=info?[el('strong',[info.video,info.audio,info.fps+' fps',info.frames.toLocaleString()+' frames'].filter(Boolean).join(' · '))]:[]
  const status=note('')
  status.setAttribute('role','status')
  open('Ready to save',status,...summary,note(name+' • '+(file.size/1048576).toFixed(2)+' MB'),save)
  status.textContent=file.type==='application/octet-stream'?'Encrypted backup ready. Save a copy to keep it.':'Export complete. Save a copy to keep it.'
  try{if(navigator.share&&navigator.canShare?.({files:[file]}))fields.append(share)}catch{}
  fields.append(leave)
}
