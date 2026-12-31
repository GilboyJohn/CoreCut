// SPDX-License-Identifier: AGPL-3.0-or-later
import {recordFailure} from './diagnostics.js'
import {$,toast} from './controls.js'

export function watchUpdates({canReload,beforeReload,syncing}){
  const service=navigator.serviceWorker,dialog=$('update'),now=$('updateNow'),later=$('later')
  const message=$('updateMessage')
  let reg,offered,dismissed,applying,retry,timeout,channel

  function ready(worker){
    // WebKit can expose the first worker as both waiting and controlling
    // during activation. It isn't a new release and cannot accept an update.
    return worker&&worker.state==='installed'&&reg.active&&service.controller&&
      worker!==service.controller&&reg.active!==worker&&reg.waiting===worker
  }
  async function offer(){
    clearTimeout(retry)
    const worker=reg?.waiting
    if(!ready(worker)||worker===dismissed||dialog.open||document.hidden)return
    if(!await canReload()){
      // Revisit only while a release is waiting and the editor is occupied.
      retry=setTimeout(offer,1000)
      return
    }
    if(!ready(worker)||worker===dismissed||dialog.open||document.hidden)return
    if(offered!==worker)worker.addEventListener('statechange',()=>{
      if(offered===worker&&!applying&&!ready(worker)&&dialog.open)dialog.close()
    },{once:true})
    offered=worker
    message.textContent='CoreCut will reload. Your saved projects stay on this device.'
    dialog.showModal()
  }
  function observe(){
    const worker=reg.installing
    if(worker)worker.addEventListener('statechange',()=>{
      if(worker.state==='installed')offer()
      if(worker.state==='redundant'&&offered===worker&&!applying)dialog.close()
    })
    offer()
  }
  const registration=service.register('./sw.js',{updateViaCache:'none'}).then(value=>{
    reg=value
    reg.addEventListener('updatefound',observe)
    observe() // A download may already be waiting when the editor opens.
    return reg
  }).catch(()=>toast('Offline mode is unavailable in this browser.'))
  async function check(manual=false){
    await registration
    if(manual)dismissed=null
    if(ready(reg?.waiting)){
      if(manual)return 'ready'
      offer()
    }
    if(!navigator.onLine)return 'You’re offline. Reconnect and check again.'
    if(!reg)return 'Browser updates are unavailable. Reopen the editor online or check the web ZIP.'
    try{
      await reg.update()
      if(manual&&ready(reg.waiting))return 'ready'
      offer()
      if(reg.installing||reg.waiting||!service.controller){
        return service.controller?'Downloading update…':'Preparing offline access. Check again shortly.'
      }
      return 'This editor is up to date on this site.'
    }catch{
      if(manual)recordFailure('UPDATE')
      return 'Update check failed. Try again later.'
    }
  }
  window.addEventListener('focus',()=>check())
  window.addEventListener('online',()=>check())
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})
  // Closing restores focus before the queued close event. Suppress this
  // worker synchronously so an immediate focus check cannot reopen it.
  later.onclick=()=>{
    dismissed=offered
    dialog.close()
  }
  dialog.addEventListener('cancel',event=>{
    if(applying)event.preventDefault()
    else dismissed=offered
  })
  dialog.addEventListener('close',offer)

  function failed(text){
    clearTimeout(timeout)
    channel?.port1.close()
    applying=null
    now.disabled=later.disabled=false
    message.textContent=text
    later.focus()
  }
  now.onclick=async()=>{
    if(applying)return
    if(!offered||offered!==reg.waiting||!await canReload()){
      dialog.close()
      toast('Check for updates again when your work is saved.')
      return
    }
    applying=offered
    now.disabled=later.disabled=true
    message.textContent='Updating CoreCut…'
    channel=new MessageChannel()
    channel.port1.onmessage=event=>{
      if(event.data==='other-tabs')failed('Close other CoreCut tabs and windows, then choose Update now again.')
    }
    const unavailable=()=>{
      recordFailure('UPDATE')
      failed('Update unavailable. Try again or close all CoreCut windows to finish updating.')
    }
    timeout=setTimeout(unavailable,15000)
    try{applying.postMessage({type:'update-now'},[channel.port2])}catch{unavailable()}
  }
  service.addEventListener('controllerchange',async()=>{
    // Never restart on first installation or a change requested in another tab.
    if(!applying||service.controller!==applying||!dialog.open||!await canReload())return
    clearTimeout(timeout)
    channel.port1.close()
    try{beforeReload()}catch{} // Session storage can be unavailable. Drafts are already committed.
    location.reload()
  })
  // Never apply an update on a manual check. An installed worker still has
  // to pass the same saved-project and other-window checks as an auto check.
  return async (showResult)=>{
    let timer
    try{
      const result=await Promise.race([check(true),new Promise(resolve=>{
        timer=setTimeout(()=>resolve('The check timed out. Check your connection and try again.'),15000)
      })])
      if(result==='ready'){
        if(syncing()){
          showResult('Update ready. Finish device sync, save incoming files and disconnect before updating.',false)
        }else showResult('An update is ready.',true)
        await offer()
      }else showResult(result,false)
    }finally{clearTimeout(timer)}
  }
}
