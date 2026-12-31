// SPDX-License-Identifier: AGPL-3.0-or-later
import {authorize,identityProvider,issuerFor} from './device-auth.js'
import {pair} from './device-link.js'
import {fileItem,transfers} from './device-transfer.js'
import {projectItem,acceptProject} from './device-project.js'
import {read,version,DraftConflict} from './media.js'
import {deliver} from './save.js'
import {toast} from './controls.js'

export function initDevices({android,isOpen,refresh}){
  const dialog=document.getElementById('deviceSync')
  const el=key=>document.getElementById('ds'+key)
  const show=(key,yes)=>{el(key).hidden=!yes}
  const text=(key,value)=>{el(key).textContent=value}
  const status=value=>text('Status',value)
  const draft=el('Draft'),auto=el('Auto')
  const ready=globalThis.isSecureContext&&!!globalThis.RTCPeerConnection&&!!globalThis.crypto?.randomUUID
  const provider=issuerFor(identityProvider)
  let login,account,expiry,peer,wire,picking,preparing,decision,inbox,queued,delay,listToken=0
  let answering=false,autoId=''
  const approved=new Set()
  let links=new Map(),versions=new Map(),listing=false

  function controls(){
    const working=!!preparing||wire?.busy()
    draft.disabled=!!working||listing||!versions.size
    el('Now').disabled=draft.disabled||!draft.value
    auto.disabled=listing||!draft.value
    el('Choose').disabled=!!working
    show('Initial',ready&&!login&&!peer)
    show('Connected',!!wire)
    show('End',!!peer)
    show('Login',provider&&(!peer||account))
    text('Login',account?'Sign out and disconnect':login?'Cancel sign-in':'Sign in with email or Google')
    text('Account',account?'Verified for this session · '+account.email:
      provider?'Optional. Sign in to the same account on both devices before pairing.':
      'Pair without an account. Email and Google sign-in are not configured in this build.')
    if(!ready)status('Direct pairing is unavailable here. Open a supported browser over HTTPS or use a backup.')
  }
  function signOut(){
    clearTimeout(expiry)
    account=null
    login?.abort()
    login=null
    peer?.end()
    show('Verify',false)
    text('UserCode','')
    controls()
  }
  el('Login').onclick=async()=>{
    if(login||account){
      signOut()
      return status('Signed out on this device. Saved drafts stay here.')
    }
    if(!provider||peer)return
    const operation=login=new AbortController()
    controls()
    status('Requesting a sign-in code…')
    try{
      const result=await authorize({signal:operation.signal,prompt:(url,code)=>{
        show('Verify',true)
        text('UserCode',code)
        el('Activate').href=url
        if(android)el('Activate').target='_self'
        status('Finish signing in with the provider, then return here.')
      }})
      if(operation!==login)return
      account=result
      expiry=setTimeout(()=>{signOut();status('Sign-in expired. Pair again.')},Math.max(0,account.until-Date.now()))
      status('Email verified. Pair with the other signed-in device.')
    }catch(error){
      if(operation===login)status(error.message?.startsWith('Verify your email')?error.message:
        'Could not verify sign-in. Check the provider and connection, then retry.')
    }finally{
      if(operation===login){login=null;show('Verify',false);text('UserCode','');controls()}
    }
  }
  function clearAuto(){
    clearTimeout(delay)
    queued=null;autoId=''
    auto.checked=false
  }
  async function projects(){
    const token=++listToken
    listing=true
    controls()
    try{
      const cards=await read('cards')
      if(token!==listToken||!wire)return
      const selected=draft.value
      const items=cards.filter(c=>!c.trashed).sort((a,b)=>b.time-a.time)
      versions=new Map(items.map(c=>[c.id,version(c)]))
      draft.replaceChildren(...items.map(c=>new Option(c.name,c.id)))
      if(versions.has(selected))draft.value=selected
      else if(!items.length)draft.add(new Option('No saved projects',''))
      else if(selected){
        draft.prepend(new Option('Choose a saved project',''))
        draft.value=''
      }
      if(autoId&&autoId!==draft.value)clearAuto()
    }catch{
      if(token!==listToken)return
      clearAuto()
      versions.clear()
      draft.replaceChildren(new Option('Library unavailable',''))
    }
    listing=false
    controls()
  }
  function open(){
    if(!dialog.open)dialog.showModal()
    if(wire)projects()
    controls()
  }
  for(const id of ['syncHome','syncSettings'])document.getElementById(id).onclick=open
  function end(reason){
    wire?.close()
    peer=wire=picking=decision=preparing=null
    for(const key of ['Exchange','Compare','Offer','Progress'])show(key,false)
    el('Paste').value=el('Code').value=''
    el('Address').value=''
    el('Network').open=false
    text('Key','')
    text('Incoming','')
    draft.replaceChildren()
    clearAuto()
    // A late IndexedDB completion from the previous peer cannot establish a link here.
    links=new Map()
    versions.clear()
    listing=false
    approved.clear()
    ++listToken
    controls()
    status(reason)
  }
  el('End').onclick=()=>peer?.end()
  window.addEventListener('pagehide',()=>{signOut();discard()})
  const checkExpiry=()=>{
    if(account&&account.until<=Date.now()){signOut();status('Sign-in expired. Pair again.');return false}
    return true
  }
  document.addEventListener('visibilitychange',checkExpiry)
  function start(join){
    if(login||peer||!ready||!checkExpiry())return
    answering=join
    try{
      peer=pair({account,onEnd:end,onCheck:key=>{
        show('Exchange',false)
        el('Paste').value=el('Code').value=''
        el('Address').value=''
        el('Network').open=false
        show('Compare',true)
        text('Key',key)
        el('Match').disabled=false
        status('Waiting for both devices to confirm.')
        if(dialog.open)el('Match').focus()
      },onReady:channel=>{
        if(!checkExpiry())return
        show('Compare',false)
        text('Key','')
        wire=transfers(channel,{offer,receive,idle,progress,stop:reason=>peer?.end(reason)})
        controls()
        projects()
        status('Connected directly. Close this panel to keep editing. Disconnect to stop sync.')
      }})
    }catch{return end('Unable to start pairing. Check local network access.')}
    controls()
    show('Exchange',true)
    show('Input',join)
    show('Outgoing',false)
    text('Step',join?'Enter the first code':'Preparing a code…')
    text('Submit',join?'Create reply':'Connect')
    el('Submit').disabled=false
    if(join){
      status('Paste the other device’s code to create your reply.')
      el('Paste').focus()
    }else exchange(peer.offer())
  }
  async function exchange(action){
    const current=peer
    el('Submit').disabled=true
    try{
      const code=await action
      if(current!==peer||!el('Compare').hidden||wire)return
      el('Paste').value=''
      if(!code){
        show('Exchange',false)
        return status('Connecting on the local network…')
      }
      el('Code').value=code
      show('Outgoing',true)
      show('Input',!answering)
      text('Step',answering?'Return this reply':'Send this code first')
      status(answering?'Enter this reply on the first device.':'Enter this code on the second device. Paste its reply below.')
      el('Submit').disabled=false
    }catch(e){
      if(current===peer)peer.end(e.message?.startsWith('No local')?e.message:'Pairing failed. Check the code and Wi-Fi, then create a new code.')
    }
  }
  el('Create').onclick=()=>start(false)
  el('Join').onclick=()=>start(true)
  el('Submit').onclick=()=>{
    const address=el('Network').open?el('Address').value:''
    const code=el('Paste').value
    exchange(answering?peer.answer(code,address):peer.connect(code,address))
  }
  el('Copy').onclick=async()=>{
    const field=el('Code')
    try{await navigator.clipboard.writeText(field.value);status('Copied. Keep the code private.')}
    catch{field.focus();field.select();status('Copy the selected code and transfer it locally.')}
  }
  el('Match').onclick=()=>{
    el('Match').disabled=true
    try{peer.confirm()}catch{peer.end('Pairing failed. Try again.')}
  }
  function offer(info,respond){
    if(!checkExpiry())return
    if(info.type!=='draft'&&inbox){
      respond(false)
      status('Discard the previous file here after saving it, then ask the sender to retry.')
      return
    }
    if(info.type==='draft'&&approved.has(info.source))return respond(true)
    decision={info,respond}
    el('AcceptNext').checked=false
    el('AcceptNext').parentElement.hidden=info.type!=='draft'
    const verb=info.type!=='draft'?'Receive file':links.has(info.source)?'Update synced copy':'Save as new project'
    text('Incoming',verb+' · '+info.name+' ('+(info.size/1048576).toFixed(2)+' MiB)')
    show('Offer',true)
    controls()
    status('Choose whether to receive this transfer.')
    if(!dialog.open)toast('Incoming transfer. Open Devices & sync to review.')
    else el('Decline').focus()
  }
  function answer(yes){
    if(!decision)return
    const {info,respond}=decision
    decision=null
    show('Offer',false)
    if(yes&&info.type==='draft'&&el('AcceptNext').checked)approved.add(info.source)
    respond(yes)
  }
  el('Decline').onclick=()=>answer(false)
  el('Accept').onclick=()=>answer(true)
  async function receive(info,blob,live){
    if(!checkExpiry())throw Error('Expired session.')
    if(info.type==='draft'){
      const result=await acceptProject(info,blob,live,links,isOpen)
      if(live()){projects();refresh().catch(()=>{})}
      return result
    }
    inbox={name:info.name,blob}
    show('File',true)
    text('Filename',info.name)
    return 'File received. Save it before leaving the app.'
  }
  function discard(){inbox=null;show('File',false);text('Filename','')}
  el('Drop').onclick=()=>{discard();status('Received file discarded.')}
  el('Save').onclick=()=>{
    dialog.close()
    deliver(inbox.blob,inbox.name,undefined,true)
    status('If the file saved, discard this temporary copy to receive another file.')
    // Keep it available for a second attempt if the OS save dialog is cancelled.
  }
  function progress(out,percent){
    if(!checkExpiry())return
    show('Progress',true)
    el('Progress').value=percent
    status(percent===100?'Checking the transfer…':out?'Sending directly…':'Receiving directly…')
    controls()
  }
  function idle({sent,ok,info,detail}){
    show('Progress',false)
    if(!ok&&info.type==='draft'){
      if(sent&&autoId===info.source)clearAuto()
      if(!sent)approved.delete(info.source)
    }
    status(detail)
    controls()
    if(!dialog.open)toast(detail)
    if(queued)schedule(queued)
  }
  async function sendProject(save,automatic=false){
    const {id,revision}=save
    if(!wire||!id||!revision||!checkExpiry())return
    if(wire.busy()||preparing){if(automatic&&!queued)queued=save;return}
    const op=preparing={}
    const live=()=>op===preparing&&(!automatic||autoId===id)
    controls()
    status('Preparing the project and its original files…')
    try{
      const item=await projectItem(id,revision,live)
      if(!live()||!checkExpiry()||(automatic&&queued))return
      if(wire.busy()){if(automatic&&!queued)queued=save;return}
      if(wire.send(item))status('Waiting for the other device to receive the project.')
    }catch(e){
      if(!live())return
      if(automatic&&queued?.id===id)return
      clearAuto()
      if(e instanceof DraftConflict){
        const message='This project changed. Review the refreshed list before sending again.'
        status(message)
        if(!dialog.open)toast(message)
        await projects()
      }else status('Could not send. Check saved media and the 128 MiB limit, then retry.')
    }finally{
      if(op===preparing){preparing=null;controls();if(queued)schedule(queued)}
    }
  }
  function schedule(save){
    if(!wire||!save.id||save.id!==autoId)return
    clearTimeout(delay)
    queued=save
    delay=setTimeout(()=>{
      if(queued!==save||save.id!==autoId)return
      queued=null
      sendProject(save,true)
    },1600)
  }
  function saved(id,revision){
    if(wire&&id===autoId)schedule({id,revision})
  }
  auto.onchange=()=>{
    if(auto.checked){autoId=draft.value;status('Auto-sync is on until you disconnect. Choose Sync now to send this version.')}
    else{clearAuto();status(wire?.busy()?'Future saves are off. Disconnect to stop the current transfer.':'Auto-sync is off.')}
  }
  draft.onchange=()=>{clearAuto();controls();status('Ready for manual sync.')}
  el('Now').onclick=()=>{
    clearTimeout(delay);queued=null
    sendProject({id:draft.value,revision:versions.get(draft.value)})
  }
  el('Choose').onclick=()=>{
    if(!wire||!checkExpiry())return
    picking=wire
    el('Picker').click()
  }
  el('Picker').oncancel=()=>{picking=null}
  el('Picker').onchange=()=>{
    // An OS picker can outlive the paired session. Never redirect a selection.
    const recipient=picking
    picking=null
    const file=el('Picker').files[0]
    el('Picker').value=''
    if(!file||!wire||recipient!==wire||!checkExpiry())return
    try{
      if(wire.send(fileItem(file)))status('Waiting for the other device to receive the file.')
      controls()
    }catch(e){status(e.message)}
  }
  controls()
  return {open,saved,active:()=>!!(login||peer||inbox||dialog.open)}
}
