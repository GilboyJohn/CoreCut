// SPDX-License-Identifier: AGPL-3.0-or-later
import {$,btn,note} from './controls.js'
import {onAppUpdate,sendUpdate} from './save.js'

// Browser preferences are local to the install path. Android keeps its own
// decisions in native storage, including whether it may contact GitHub.
const prefix='corecut-updates:'+new URL('./',location.href).pathname+':'
export function webPreference(key){
  let value
  try{value=localStorage.getItem(prefix+key)}catch{}
  return key==='notify'?value!=='off':value==='on'
}
const mb=n=>(n/1000000).toFixed(1)+' MB'
export function initUpdates({android,version,updates,idle,history}){
  const dialog=$('appUpdates'),settings=$('profileSettings'),back=$('updatesBack')
  const status=$('updateStatus'),detail=$('updateDetail'),meter=$('appDownload')
  const notes=$('updateNotes'),action=$('updateAction'),later=$('updateLater'),check=$('updateCheck')
  const preferences=$('updatePreferences'),auto=$('appAutoCheck'),network=$('appNetwork')
  const install=$('appAutoInstall'),notify=$('appNotify'),beta=$('appBeta')
  const offer=$('updateOffer')
  let state,locked=false,timer,requested,waiting,timeout
  $('installedBuild').textContent='Installed version '+version
  $('updateHistory').append(history('Release history on GitHub'))
  function show(){
    clearTimeout(timer)
    if(!dialog.open){dialog.showModal();dialog.scrollTop=0}
    if(!android){
      const enabled=!!updates()
      install.checked=webPreference('reload')
      notify.checked=webPreference('notify')
      preferences.hidden=!enabled
      check.disabled=!enabled
      status.textContent=enabled?'Your browser downloads updates in the background.':'Reopen CoreCut online in a supported browser to check for updates.'
    }
  }
  $('myUpdates').onclick=show
  back.onclick=()=>dialog.close()
  const showWebCheck=()=>{
    dialog.close()
    settings.close()
    updates()?.()
  }
  if(!android){
    $('installLabel').textContent='Reload automatically'
    $('appInstallInfo').textContent='Apply updates on Home with no open project or other CoreCut tabs.'
    $('appNotifyInfo').textContent='Show a prompt when an update is ready and automatic reload is off.'
    $('updateHistory').append(btn('Done',()=>dialog.close()))
    for(const [field,key] of [[install,'reload'],[notify,'notify']]){
      field.onchange=()=>{
        try{localStorage.setItem(prefix+key,field.checked?'on':'off')}catch{
          field.checked=webPreference(key)
          status.textContent='Could not save this preference. Check browser storage and try again.'
        }
      }
    }
    check.onclick=showWebCheck
  }else{
    $('autoChecks').hidden=$('betaChoice').hidden=false
    status.textContent='Android update service unavailable. Reopen CoreCut to try again.'
    check.disabled=true
    check.onclick=()=>send('check')
    $('allowUpdates').onclick=()=>save({consent:true,autoCheck:true,network:'wifi',autoInstall:false})
    $('skipUpdates').onclick=()=>save({consent:false,autoCheck:false,network:'off',autoInstall:false})
    auto.onchange=()=>save({consent:auto.checked,autoCheck:auto.checked,network:auto.checked?'wifi':'off',autoInstall:false})
    network.onchange=()=>save({network:network.value,autoInstall:network.value!=='off'&&install.checked})
    install.onchange=()=>save({autoInstall:install.checked})
    notify.onchange=()=>save({notify:notify.checked})
    beta.onchange=()=>save({beta:beta.checked})
    later.onclick=()=>dialog.close()
    dialog.addEventListener('cancel',event=>{if(locked)event.preventDefault()})
    dialog.addEventListener('close',()=>{
      if(dialog.open)return
      if(locked){dialog.showModal();return}
      requested=null
      if(state?.state==='ready'||state?.state==='available')send('later')
    })
    onAppUpdate(packet=>{
      if(packet.token)return authorize(packet)
      if(typeof packet.state!=='string')return
      state=packet
      if(waiting&&Object.keys(waiting).every(key=>packet[key]===waiting[key])){
        clearTimeout(timeout)
        waiting=null
        preferences.removeAttribute('aria-busy')
      }
      if(state.state==='installing'&&!locked){
        // A system installer session can outlive the WebView that began it.
        lock(true)
        show()
      }
      if(locked&&state.state!=='installing')lock(false)
      if(state.state!=='ready')requested=null
      if(!['available','ready'].includes(state.state)||!state.notify)clearTimeout(timer)
      render()
      if(state.prompt&&state.notify)prompt()
    })
  }
  return ()=>{
    const entry=btn('Updates',show)
    if(android)return state?[entry]:[entry,history('View CoreCut Mobile releases on GitHub')]
    return [entry,updates()?btn('Check for updates',showWebCheck):note('Reopen the app online to check for updates.')]
  }

  function send(type,fields={}){
    if(sendUpdate({action:type,...fields}))return true
    status.textContent='Android update service disconnected. Reopen CoreCut to try again.'
    return false
  }
  function save(changes){
    if(!state)return
    const {consent,autoCheck,network,autoInstall,notify,beta}=waiting||state
    const next={consent,autoCheck,network,autoInstall,notify,beta,...changes}
    if(!send('preferences',next)){
      reflect()
      return
    }
    // Download progress can arrive before an acknowledgement. Keep rapid
    // taps and keyboard focus intact until native confirms the latest choice.
    waiting=next
    reflect()
    preferences.setAttribute('aria-busy','true')
    clearTimeout(timeout)
    timeout=setTimeout(()=>{
      waiting=null
      preferences.removeAttribute('aria-busy')
      reflect()
      status.textContent='Could not confirm your changes. Reopen Updates to check your settings.'
      send('state')
    },5000)
  }
  function reflect(){
    const prefs=waiting||state
    offer.hidden=state.decided!==false
    auto.checked=!!(prefs.consent&&prefs.autoCheck)
    network.disabled=!auto.checked
    network.value=auto.checked?prefs.network:'off'
    install.disabled=!auto.checked||network.value==='off'
    install.checked=!install.disabled&&!!prefs.autoInstall
    notify.checked=!!prefs.notify
    beta.checked=!!prefs.beta
  }
  function prompt(){
    clearTimeout(timer)
    if(dialog.open||!['available','ready'].includes(state.state))return
    if(idle()&&!document.querySelector('dialog[open]'))show()
    else timer=setTimeout(prompt,2000)
  }
  function lock(value){
    locked=value
    back.disabled=value
    dialog.toggleAttribute('data-locked',value)
    if(value)dialog.setAttribute('closedby','none')
    else dialog.removeAttribute('closedby')
  }
  function authorize({token,automatic}){
    // No await between the last safety check and blocking background input.
    // A delayed request for a dismissed or replaced release must fail closed.
    const eligible=automatic===true
      ?state?.consent&&state.autoCheck&&state.autoInstall&&state.network!=='off'&&!document.querySelector('dialog[open]')
      :automatic===false&&dialog.open&&requested&&requested===state?.latest
    const ready=!!(eligible&&!locked&&!waiting&&state?.state==='ready'&&idle())
    requested=null
    if(ready){
      lock(true)
      show()
      render()
    }
    if(!send('safe',{token,ready})&&ready){lock(false);render()}
  }
  function render(){
    reflect()
    if(state.version)$('installedBuild').textContent='Installed version '+state.version
    const {latest,size,received,notes:body,message}=state
    const mode=locked?'installing':state.state
    const available=mode==='available',ready=mode==='ready',loading=mode==='downloading'
    const installing=mode==='installing'
    const title={
      idle:'Check GitHub for a new version.',checking:'Checking for updates…',
      available:'Version '+latest+' is available',downloading:'Downloading '+latest,
      ready:'Version '+latest+' is ready to install',installing:'Waiting for Android…',
      current:'CoreCut Mobile is up to date.',error:'Could not update CoreCut Mobile.'
    }[mode]
    if(status.textContent!==title)status.textContent=title||'Check for updates again.'
    detail.textContent=message||(installing?'Follow the Android prompts to finish.':
      ready?'If Android asks, allow installs from CoreCut Mobile, then return and tap Install now.':
      available?'Download now using your current connection. You’ll confirm installation next.':'')
    if((available||loading||ready)&&size>0){
      detail.textContent=[loading?mb(received||0)+' of '+mb(size):mb(size),detail.textContent].filter(Boolean).join(' · ')
    }
    meter.hidden=!loading
    if(loading&&size>0){meter.max=size;meter.value=received||0}
    else meter.removeAttribute('value')
    notes.hidden=!(body&&(available||ready||loading))
    if(notes.querySelector('p').textContent!==body){
      notes.querySelector('p').textContent=body||''
      notes.open=!!body&&body.length<240
    }
    action.hidden=!(available||ready||loading||installing)
    action.textContent=available?'Update now':ready?'Install now':loading?'Cancel download':'Cancel'
    action.onclick=()=>{
      if(ready)requested=latest
      send(available?'download':ready?'install':'cancel')
    }
    later.hidden=!(available||ready)
    check.hidden=loading||installing
    check.disabled=mode==='checking'
    check.textContent=mode==='checking'?'Checking…':'Check for updates'
    preferences.hidden=$('updateHistory').hidden=installing
  }
}
