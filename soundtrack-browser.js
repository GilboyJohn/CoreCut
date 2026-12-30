// SPDX-License-Identifier: AGPL-3.0-or-later
import {scaffold} from './loading.js'
import {$,btn,close,el,icon,open,primary,range,sheet} from './controls.js'
import {mediaKeys} from './layouts.js'
import {clock} from './timeline.js'
import {checkLength,localSound,rate,stereoWav} from './soundtrack-pcm.js'
import {soundShelf} from './sound-shelf.js'

function release(node,url){
  node.onloadedmetadata=node.onerror=node.onended=null
  node.pause()
  node.removeAttribute('src')
  node.load()
  URL.revokeObjectURL(url)
}

function metadata(file,kind,signal){
  return new Promise((resolve,reject)=>{
    const node=el(kind),url=URL.createObjectURL(file)
    function finish(){
      const duration=node.duration
      signal.removeEventListener('abort',finish)
      clearTimeout(timer)
      release(node,url)
      if(signal.aborted||!Number.isFinite(duration))reject(Error('Cannot read this file on this device.'))
      else resolve(duration)
    }
    const timer=setTimeout(finish,12000)
    signal.addEventListener('abort',finish,{once:true})
    node.preload='metadata'
    node.playsInline=true
    node.onloadedmetadata=node.onerror=finish
    node.src=url
  })
}

// Decode only the selected video. File duration has already been checked.
// A missing audio stream or unsupported local codec leaves the project intact.
async function extract(file,signal){
  if(!globalThis.OfflineAudioContext)throw Error('This device cannot extract audio. Choose an audio file instead.')
  let decoded
  try{
    const data=await file.arrayBuffer()
    if(signal.aborted)return
    const decoder=new OfflineAudioContext(2,1,rate)
    decoded=await decoder.decodeAudioData(data)
  }catch{
    throw Error('No readable soundtrack. Try a different video or choose an audio file.')
  }
  if(!signal.aborted)return stereoWav(decoded)
}

// Only offer media referenced by this edit. The asset cache may also contain
// files from previous edits retained for undo. No folder or microphone access.
export function soundtrackBrowser({model,assets,choose,apply}){
  const root=el('section',null,'sound-browser')
  const folders={audio:[],video:[]}
  for(const key of mediaKeys(model)){
    const a=assets.get(key)
    if(a?.file&&(a.kind==='audio'||a.kind==='video'))folders[a.kind].push(a.file)
  }
  const picked={},mix={volume:model.sound?.volume??70}
  const active=new AbortController()
  let source='library',selected=null,waiting=false,committing=false,player=null,context
  const visible=()=>sheet.open&&root.isConnected&&!active.signal.aborted
  const search=el('input'),label=el('label')
  search.type='search'
  search.autocomplete='off'
  search.setAttribute('autocorrect','off')
  search.autocapitalize='none'
  search.spellcheck=false
  search.maxLength=128
  label.append(icon('find'),search)
  const tabs=el('div',null,'sound-tabs')
  tabs.setAttribute('role','group')
  tabs.setAttribute('aria-label','Audio source')
  for(const [kind,title] of [['library','Library'],['audio','Originals'],['video','Extract audio']]){
    const tab=btn(title,()=>{
      if(source===kind)return
      clear()
      source=kind
      search.value=''
      render()
    })
    tab.dataset.kind=kind
    tabs.append(tab)
  }
  const help=el('p',null,'sub')
  const browse=btn('',()=>{
    stop()
    const current=source,kind=source==='library'?'audio':source
    choose(kind+'/*',false,async([file])=>{
      if(!visible()||waiting||!file||current!==source)return
      source=kind
      picked[kind]=file
      search.value=''
      await prepare(file)
    })
  })
  const status=el('p')
  status.setAttribute('role','status')
  const list=el('ul'),panel=el('div',null,'sound-mix')
  const preview=btn('',play),use=primary(model.sound?'Replace soundtrack':'Use sound',()=>commit(()=>selected.file))
  panel.append(preview,range('Sound volume',mix,'volume',0,150,1,'%',()=>{
    if(player)player.gain.gain.value=mix.volume/100
  }),use)
  panel.hidden=true
  const library=soundShelf({search,replace:!!model.sound,commit,
    review:active=>{tabs.hidden=label.hidden=browse.hidden=active;status.textContent=''},
    visible:()=>visible()&&source==='library',context:()=>context??=new AudioContext()})
  root.append(tabs,label,library.root,help,browse,list,status,panel)

  function render(){
    for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.kind===source))
    const video=source==='video',builtIn=source==='library'
    search.placeholder=builtIn?'Search sounds and music':'Search local files'
    search.setAttribute('aria-label',search.placeholder)
    browse.replaceChildren(icon(video?'movie':'audio'),video?'Choose video':'Choose audio file')
    help.hidden=list.hidden=builtIn
    library.root.hidden=!builtIn
    if(builtIn)return library.show()
    help.textContent=(video?'Extracts the entire original soundtrack, including trimmed parts. ':'Choose audio you can use. ')+'Up to 60 seconds and 32 MiB.'
    const q=search.value.trim().toLocaleLowerCase()
    const files=[...new Set([picked[source],...folders[source]].filter(Boolean))]
    list.replaceChildren()
    for(const file of files){
      const name=file.name.split(/[\\/]/).pop()||'Local file'
      if(!name.toLocaleLowerCase().includes(q))continue
      const row=el('li'),title=el('bdi',name),button=btn('',()=>prepare(file),video?'movie':'audio')
      const info=el('span')
      info.append(title,el('small',file===picked[source]?'From this device':'In this project'))
      button.append(info,icon('arrow'))
      button.setAttribute('aria-pressed',String(file===selected?.input))
      row.append(button)
      list.append(row)
    }
    if(!list.childElementCount&&q)list.append(el('li','No matching files.','sub'))
    for(const btn of root.querySelectorAll('button,input'))if(!library.root.contains(btn))btn.disabled=waiting
  }
  function stop(){
    library.stop()
    if(player){
      player.node.disconnect()
      player.gain.disconnect()
      release(player.audio,player.url)
      player=null
    }
    preview.replaceChildren(icon('play'),'Preview')
  }
  function clear(){
    stop()
    selected=null
    panel.hidden=true
    status.textContent=''
  }
  async function prepare(input){
    if(waiting||!visible())return
    clear()
    waiting=true
    render()
    const row=el('div')
    status.after(row)
    const finish=scaffold(row,'row',1)
    status.textContent=source==='video'?'Extracting audio…':'Checking audio…'
    try{
      const file=localSound(input,source)
      const duration=await metadata(file,source,active.signal)
      checkLength(duration)
      if(!visible())return
      const audio=source==='audio'?file:await extract(file,active.signal)
      if(!visible())return
      selected={input,file:audio}
      status.textContent=(source==='video'?'Extracted audio':'Audio ready')+' · '+clock(duration)
      panel.hidden=false
    }catch(error){
      status.textContent=error.message
    }finally{
      finish();row.remove()
      waiting=false
      if(visible()){
        render()
        if(selected)preview.focus()
      }
    }
  }
  async function play(){
    if(player){stop();return}
    if(!selected)return
    let current
    const fail=()=>{
      if(player!==current&&current)return
      stop()
      status.textContent='Preview unavailable. Try another file.'
    }
    try{
      context??=new AudioContext()
      const audio=el('audio'),node=context.createMediaElementSource(audio),gain=context.createGain()
      const url=URL.createObjectURL(selected.file)
      player=current={node,gain,audio,url}
      node.connect(gain).connect(context.destination)
      gain.gain.value=mix.volume/100
      audio.onended=stop
      audio.onerror=fail
      audio.src=url
      preview.replaceChildren(icon('pause'),'Stop preview')
      await Promise.all([context.resume(),audio.play()])
    }catch{fail()}
  }
  async function commit(getFile){
    if(waiting||!visible())return
    stop()
    committing=waiting=true
    const dismiss=$('dismiss')
    const controls=root.querySelectorAll('button:enabled,input:enabled,select:enabled')
    dismiss.disabled=true
    for(const control of controls)control.disabled=true
    status.textContent='Adding soundtrack…'
    try{
      const file=localSound(await getFile(),'audio')
      if(!visible())return
      const volume=source==='library'?(model.sound?.volume??70):mix.volume
      await apply(file,volume,visible)
      if(visible())close()
    }catch{
      status.textContent='Could not add that sound. Try a different sound or local file.'
      if(visible())status.scrollIntoView({block:'nearest'})
    }finally{
      committing=waiting=false
      dismiss.disabled=false
      for(const control of controls)control.disabled=false
    }
  }
  search.oninput=()=>{clear();render()}
  sheet.addEventListener('cancel',event=>{if(committing)event.preventDefault()},{signal:active.signal})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()},{signal:active.signal})
  window.addEventListener('pagehide',stop,{signal:active.signal})
  // Close events are queued. A previous sheet may finish closing after this
  // picker has opened. Only tear down listeners for the dismissed instance.
  function dismiss(){
    if(active.signal.aborted||visible())return
    observer.disconnect()
    active.abort()
    clear()
    library.dispose()
    context?.close().catch(()=>{})
  }
  const observer=new MutationObserver(dismiss)
  observer.observe($('fields'),{childList:true})
  sheet.addEventListener('close',dismiss,{signal:active.signal})
  open('Browse sounds',root)
  render()
  tabs.firstElementChild.focus({preventScroll:true})
}
