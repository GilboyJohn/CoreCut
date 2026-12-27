// SPDX-License-Identifier: AGPL-3.0-or-later
import {open,close,btn,primary,note,toast,fields,sheet,error} from './controls.js'

let port
window.addEventListener('message',event=>{
  if(location.hostname==='appassets.androidplatform.net'&&event.data==='corecut-save'&&event.ports.length===1){
    port=event.ports[0]
    port.onmessage=e=>{
      if(e.data==='ready')sendNext()
      else{pending=null;toast(e.data)}
    }
  }
})
let pending
async function sendNext(){
  if(!pending)return
  const {blob,offset}=pending
  if(offset===blob.size){port.postMessage('finish');return}
  const bytes=new Uint8Array(await blob.slice(offset,offset+49152).arrayBuffer())
  if(!pending)return
  pending.offset+=bytes.length
  port.postMessage('chunk:'+btoa(String.fromCharCode(...bytes)))
}
export function deliver(blob,name){
  const file=new File([blob],name,{type:blob.type})
  open('Ready to save',note(name+' • '+(file.size/1048576).toFixed(2)+' MB'),
    primary('Save to device',()=>{
      if(location.hostname==='appassets.androidplatform.net'){
        if(!port)return toast('Android save service unavailable. Reopen the editor.')
        if(pending)return toast('A file is already being saved.')
        pending={blob,offset:0}
        port.postMessage('save:'+blob.type+':'+file.size)
      }else{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(file);a.download=name
        document.body.append(a);a.click();a.remove()
        setTimeout(()=>URL.revokeObjectURL(a.href),60000)
      }
    }))
  if(navigator.canShare?.({files:[file]}))fields.append(btn('Share…',async()=>{
    try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')error(e)}
  }))
  fields.append(btn('Back to editor',close))
}
