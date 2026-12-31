// SPDX-License-Identifier: AGPL-3.0-or-later
import {recordFailure} from './diagnostics.js'
import {$,toast} from './controls.js'
import {webPreference} from './app-updates.js'

export function watchUpdates({canReload,beforeReload,idle}){
  const service=navigator.serviceWorker,dialog=$('update'),now=$('updateNow'),later=$('later')
  const message=$('updateMessage')
  let reg,offered,dismissed,applying,retry,timeout,channel,manualCheck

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
    const automatic=!manualCheck&&webPreference('reload')
    if(!manualCheck&&!automatic&&!webPreference('notify'))return
    if((automatic&&!idle())||!await canReload()){
      // Revisit only while a release is waiting and the editor is occupied.
      retry=setTimeout(offer,1000)
      return
    }
    if(!ready(worker)||worker===dismissed||dialog.open||document.hidden)return
    if(automatic&&!idle()){retry=setTimeout(offer,1000);return}
    if(offered!==worker)worker.addEventListener('statechange',()=>{
      if(offered===worker&&!applying&&!ready(worker)&&dialog.open)dialog.close()
    },{once:true})
    offered=worker
    manualCheck=false
    message.textContent='CoreCut will reload. Your saved projects stay on this device.'
    dialog.showModal()
    if(automatic&&idle()&&webPreference('reload'))now.click()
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
    if(manual){dismissed=null;manualCheck=true}
    if(reg?.waiting){
      offer()
      if(manual)return
    }
    if(!reg||!navigator.onLine){
      if(manual){manualCheck=false;toast('Cannot check for updates. Try again online.')}
      return
    }
    try{
      await reg.update()
      if(manual&&!reg.installing&&!reg.waiting)manualCheck=false
      if(manual&&!reg.waiting)toast(reg.installing?'Downloading update…':'CoreCut is up to date.')
      offer()
    }catch{
      if(manual){manualCheck=false;recordFailure('UPDATE');toast('Update check failed. Try again later.')}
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
  return ()=>check(true)
}
