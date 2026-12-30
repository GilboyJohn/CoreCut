// SPDX-License-Identifier: AGPL-3.0-or-later
// Every placeholder belongs to one read. A stale callback must not clear a
// newer request on the same surface, or remove a control that replaced it.
const reads=new WeakMap()
export function waiting(node){
  const finish=()=>{
    if(reads.get(node)!==finish)return
    reads.delete(node)
    node.removeAttribute('data-wait')
    node.removeAttribute('aria-busy')
  }
  reads.set(node,finish)
  node.setAttribute('aria-busy','true')
  node.setAttribute('data-wait','')
  return finish
}

// Only place scaffolding in an empty list. A refresh keeps its last good data.
export function scaffold(region,format,count){
  if(!region||region.childElementCount)return ()=>{}
  const busy=waiting(region)
  const items=[]
  const tag=region.localName==='ul'?'li':'div'
  for(let i=0;i<count;i++){
    const item=document.createElement(tag)
    item.className='sk-item sk-'+format
    item.setAttribute('aria-hidden','true')
    if(format!=='block'&&format!=='line'){
      item.append(document.createElement('i'),document.createElement('i'),document.createElement('i'))
    }
    items.push(item)
    region.append(item)
  }
  return ()=>{busy();for(const item of items)item.remove()}
}

// Keep the status node mounted across reads. Avoid announcing fast cached
// results or every individual thumbnail in a row.
let lastMessage='',currentNotice
export function announce(message){
  const status=document.getElementById('loadingStatus')
  if(!status)return ()=>{}
  currentNotice?.()
  const id=setTimeout(()=>{
    lastMessage=lastMessage===message?message+'\u00a0':message
    status.textContent=lastMessage
  },160)
  const clear=()=>{
    if(currentNotice!==clear)return
    clearTimeout(id)
    status.textContent=''
    currentNotice=null
  }
  currentNotice=clear
  return clear
}

// A project may take several seconds to restore. Reserve room for the picture
// and tracks only during a real foreground load. Never delay opening a project.
export function opening(message){
  const panel=document.createElement('div')
  panel.className='sk-opening'
  panel.setAttribute('aria-hidden','true')
  const preview=document.createElement('div')
  preview.setAttribute('aria-hidden','true')
  scaffold(preview,'block',4)
  panel.append(preview,message)
  const silence=announce(message)
  let home
  const id=setTimeout(()=>{
    const modal=document.querySelector('dialog[open]')
    if(!modal){
      home=document.querySelector('#home:not([hidden]):not([inert])')
      if(home)home.inert=true
      document.body.append(panel)
    }else if(!modal.querySelector('progress')){
      panel.removeAttribute('aria-hidden')
      panel.setAttribute('role','status')
      modal.append(panel)
    }
  },160)
  return ()=>{
    clearTimeout(id);silence();panel.remove()
    if(home)home.inert=false
  }
}

// Don't call decode() here. Lazy covers should stay lazy, and replacing an
// image shouldn't delay its first paint or block a failed thumbnail's label.
const pictures=new WeakMap()
export function pictureSource(image,file,frame=image){
  pictures.get(image)?.()
  image.src=file
  if(image.complete)return
  const ready=waiting(frame)
  function settle(){
    if(!image.complete)return
    clear()
  }
  function clear(){
    image.removeEventListener('load',settle)
    image.removeEventListener('error',settle)
    pictures.delete(image)
    ready()
  }
  pictures.set(image,clear)
  image.addEventListener('load',settle)
  image.addEventListener('error',settle)
}

// Only used for the few bundled sprite sheets. Keep one readiness signal
// per sheet, never a reference to the user's local image or video files.
const sheets=new Map()
export function sheetCover(tile,file){
  let ready=sheets.get(file)
  if(!ready){
    const probe=new Image()
    ready=new Promise(resolve=>{
      probe.onload=probe.onerror=()=>resolve()
      probe.src=file
    })
    sheets.set(file,ready)
  }
  ready.then(waiting(tile))
}
