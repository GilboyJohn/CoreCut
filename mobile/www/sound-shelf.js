// SPDX-License-Identifier: AGPL-3.0-or-later
import {scaffold} from './loading.js'
import {btn,el,icon,primary} from './controls.js'

const pageSize=16
const types={sfx:'Sound effects',music:'Music'}

// The catalog and its renderer are only needed inside Browse sounds.
// Keep at most one generated WAV for a subsequent preview or Add.
export function soundShelf({search,replace,commit,context,visible,review}){
  const root=el('div',null,'sound-shelf')
  const filters=el('div',null,'sound-filters'),kinds=el('div'),category=el('select')
  kinds.setAttribute('role','group')
  kinds.setAttribute('aria-label','Sound type')
  category.setAttribute('aria-label','Sound category')
  for(const [key,label] of [['','All'],['music','Music'],['sfx','SFX']]){
    const button=btn(label,()=>select(key))
    button.dataset.kind=key
    if(key==='sfx')button.setAttribute('aria-label','SFX · Sound effects')
    kinds.append(button)
  }
  filters.append(kinds,category)
  const pager=el('div',null,'sound-pages'),total=el('small')
  const previous=btn('',()=>page(-1),'back'),next=btn('',()=>page(1),'arrow')
  previous.setAttribute('aria-label','Previous sounds')
  next.setAttribute('aria-label','Next sounds')
  total.setAttribute('role','status')
  pager.append(total,previous,next)
  const list=el('ul',null,'sound-results'),message=el('p',null,'sub')
  list.setAttribute('aria-label','Built-in sounds')
  message.setAttribute('role','status')
  const confirm=el('div',null,'sound-confirm')
  confirm.hidden=filters.hidden=pager.hidden=true
  root.append(filters,pager,message,list,confirm)
  let bank,index,loading,results=[],start=0,playing,cached,kind=''

  function select(key){
    kind=key
    for(const b of kinds.children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind))
    const names=new Set()
    for(const {item} of index)if(!kind||item.kind===kind)names.add(item.category)
    category.replaceChildren(new Option('All categories',''))
    for(const name of [...names].sort())category.add(new Option(name,name))
    filter()
  }
  function filter(){
    const words=search.value.trim().toLowerCase().split(/\s+/)
    results=index.filter(({item,text})=>(!kind||item.kind===kind)&&
      (!category.value||item.category===category.value)&&words.every(word=>text.includes(word)))
    start=0
    page(0)
  }
  category.onchange=filter
  function page(step){
    stop()
    start+=step*pageSize
    const end=Math.min(start+pageSize,results.length)
    filters.hidden=pager.hidden=false
    confirm.hidden=true
    review(false)
    list.hidden=false
    total.textContent=end?'CC0 · '+(start+1)+'–'+end+' of '+results.length.toLocaleString():'No matches'
    previous.disabled=!start
    next.disabled=end===results.length
    list.replaceChildren()
    list.scrollTop=0
    if(!end){
      message.textContent='Try a different name or category.'
      const row=el('li')
      row.append(btn('Clear filters',()=>{search.value='';select('');search.focus()}))
      list.append(row)
    }
    for(const {item} of results.slice(start,end)){
      const row=el('li'),info=el('span')
      const beat=item.tags.indexOf('bpm')
      const tempo=beat>0?item.tags[beat-1]+' BPM · ':''
      const detail=item.category+' · '+tempo+Number(item.duration.toFixed(2))+' s'
      info.append(el('bdi',item.name),el('small',detail))
      const preview=btn('',()=>play(item,preview),'play','sound-play')
      preview.append(info)
      preview.setAttribute('aria-label','Preview '+item.name+', '+detail)
      const add=btn(replace?'Replace':'Add',()=>choose(item,add),null,'sound-add')
      add.setAttribute('aria-label',(replace?'Replace soundtrack with ':'Add ')+item.name)
      row.append(preview,add)
      list.append(row)
    }
    if(step>0&&next.disabled)previous.focus({preventScroll:true})
    if(step<0&&previous.disabled)next.focus({preventScroll:true})
  }
  async function show(){
    if(index)return filter()
    if(loading)return
    loading=true
    message.textContent='Loading sounds…'
    const finish=scaffold(list,'row',4)
    try{
      bank=await import('./sound-bank.js')
      if(!visible())return
      index=bank.soundBank.map(item=>({item,text:[item.name,item.category,types[item.kind],item.kind,item.license,...item.tags].join(' ').toLowerCase()}))
      select('')
    }catch{
      message.textContent='Built-in sounds are unavailable. Try Originals to use a local file.'
    }finally{finish();loading=false}
  }
  function file(item){
    if(cached?.item!==item){
      // Rapidly changing the selection must not run parallel synthesizers.
      // Skip superseded requests still waiting for the previous render.
      const request={item}
      const generate=()=>cached===request?bank.renderSound(item.id):null
      request.pending=(cached?.pending??Promise.resolve()).then(generate,generate)
      cached=request
      request.pending.catch(()=>{if(cached===request)cached=null})
    }
    return cached.pending
  }
  function stop(){
    message.textContent=''
    if(!playing)return
    const {button,label,details,source,gain}=playing
    playing=null
    if(source){
      source.onended=null
      source.stop()
      source.disconnect()
      gain.disconnect()
    }
    button.firstChild.replaceWith(icon('play'))
    button.querySelector('small').textContent=details
    button.setAttribute('aria-label',label)
    button.classList.remove('playing')
  }
  async function play(item,button){
    const same=playing?.button===button
    stop()
    if(same||!visible())return
    const subtitle=button.querySelector('small')
    const request=playing={button,label:button.getAttribute('aria-label'),details:subtitle.textContent}
    button.firstChild.replaceWith(icon('pause'))
    subtitle.textContent='Preparing…'
    button.classList.add('playing')
    button.setAttribute('aria-label','Stop preview '+item.name)
    try{
      // Resume during the user gesture. A late render must never start after
      // a different choice, tab switch, dismissal or trip to the background.
      const audio=context()
      const [,wav]=await Promise.all([audio.resume(),file(item)])
      if(playing!==request)return
      const buffer=await audio.decodeAudioData(await wav.arrayBuffer())
      if(playing!==request||!visible())return
      const source=audio.createBufferSource(),gain=audio.createGain()
      source.buffer=buffer
      gain.gain.value=.7
      source.connect(gain).connect(audio.destination)
      source.onended=()=>{if(playing===request)stop()}
      source.start()
      Object.assign(request,{source,gain})
      subtitle.textContent=request.details
    }catch{
      if(playing!==request)return
      stop()
      message.textContent='Preview unavailable. Try a different sound or browser.'
    }
  }
  function choose(item,button){
    stop()
    const add=()=>commit(()=>file(item))
    if(!replace)return add()
    const description=el('p','“'+item.name+'” will replace the current soundtrack and play once from the start.')
    description.id='sound-replacement'
    const cancel=btn('Cancel',()=>{
      review(false)
      confirm.hidden=true
      filters.hidden=pager.hidden=list.hidden=false
      button.focus()
    })
    cancel.setAttribute('aria-describedby',description.id)
    review(true)
    filters.hidden=pager.hidden=list.hidden=true
    confirm.replaceChildren(description,cancel,primary('Replace soundtrack',add))
    confirm.hidden=false
    cancel.focus()
  }
  return {root,show,stop,dispose(){stop();cached=null}}
}
