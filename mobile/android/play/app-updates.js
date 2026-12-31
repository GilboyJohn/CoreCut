// SPDX-License-Identifier: AGPL-3.0-or-later
import {$,btn} from './controls.js'
import {onAppUpdate,sendUpdate} from './save.js'

export function initUpdates({version,idle,history}){
  const dialog=$('appUpdates'),back=$('updatesBack'),status=$('updateStatus'),detail=$('updateDetail')
  const action=$('updateAction'),later=$('updateLater'),check=$('updateCheck'),meter=$('appDownload')
  const titles={
    idle:'Check for an update in Google Play.',checking:'Checking Google Play…',
    available:'An update is available.',consent:'Confirm the download in Google Play.',
    downloading:'Google Play is downloading the update.',ready:'Ready to restart CoreCut.',
    installing:'Google Play is restarting CoreCut…',current:'CoreCut Mobile is up to date.',
    cancelled:'Update cancelled.',store:'Open Google Play to update CoreCut.',
    error:'Could not check or update CoreCut. Check your connection and try again.'
  }
  let state={state:'idle'},requested=null,locked=false,pending
  $('installedBuild').textContent='Installed version '+version
  const link=history('Open Google Play')
  $('updateHistory').append(link)
  function send(action,fields={}){
    if(sendUpdate({action,...fields}))return true
    status.textContent='Reopen CoreCut and check Google Play again.'
    return false
  }
  function show(){
    clearTimeout(pending)
    if(!dialog.open){dialog.showModal();dialog.scrollTop=0}
  }
  function prompt(){
    if(state.state!=='ready'||dialog.open)return
    if(idle()&&!document.querySelector('dialog[open]'))show()
    else pending=setTimeout(prompt,2000)
  }
  function render(){
    const mode=locked?'installing':state.state
    const downloading=mode==='downloading',ready=mode==='ready',available=mode==='available'
    if(status.textContent!==titles[mode])status.textContent=titles[mode]
    detail.textContent=ready?'Restart when you have finished editing. Your saved projects will stay on this device.':
      downloading?'You can continue editing during the download.':
      available?'You can keep editing while Google Play downloads the update.':
      mode==='error'?'Use the Google account that installed CoreCut.':''
    meter.hidden=!downloading
    if(downloading&&state.size>0){
      meter.max=state.size
      meter.value=state.received||0
    }else meter.removeAttribute('value')
    action.hidden=later.hidden=!(ready||available)
    action.textContent=ready?'Restart now':'Update with Google Play'
    check.hidden=ready||available||downloading||mode==='installing'||mode==='consent'
    check.disabled=mode==='checking'
    back.disabled=locked
    link.hidden=locked
    dialog.toggleAttribute('data-locked',locked)
  }
  $('myUpdates').onclick=show
  back.onclick=later.onclick=()=>dialog.close()
  check.onclick=()=>send('check')
  dialog.addEventListener('cancel',event=>{if(locked)event.preventDefault()})
  dialog.addEventListener('close',()=>{
    clearTimeout(pending)
    requested=null
    if(locked)show()
    else if(state.state==='ready')send('later')
  })
  action.onclick=()=>{
    if(state.state==='available')send('download')
    if(state.state!=='ready'||locked)return
    if(!idle()){detail.textContent='Finish editing and return to Home to restart.';return}
    requested=state.code
    if(!send('install'))requested=null
  }
  onAppUpdate(packet=>{
    if(packet.token){
      const ready=!!(dialog.open&&!locked&&requested!=null&&requested===packet.code&&
        requested===state.code&&state.state==='ready'&&idle())
      requested=null
      locked=ready
      render()
      if(!send('safe',{token:packet.token,ready})){locked=false;render()}
      return
    }
    if(!Object.prototype.hasOwnProperty.call(titles,packet.state))return
    clearTimeout(pending)
    state=packet
    requested=null
    locked=state.state==='installing'
    render()
    if(state.prompt)prompt()
  })
  render()
  return ()=>[btn('Updates',show)]
}
