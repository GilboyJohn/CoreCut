// SPDX-License-Identifier: AGPL-3.0-or-later
// The narrow dialog and wide shelf render the same original CC0 scores.
// Keep the expensive synthesizer off the cold editor startup path.
import {sheetCover,scaffold} from './loading.js'
import {btn,el,icon,note,open,close,primary,toast} from './controls.js'
import {deliver} from './save.js'
import {atlas} from './material-bank.js'

const categoryArt=[26,2,18,17,22,29,13,7,24,20,6,25,1,12,21,23,3,11,4,9,0,16,10,28,19,5,8,14]
function artwork(i){
  const {file,col,row,cols,rows}=atlas(categoryArt[i%categoryArt.length])
  const cover=el('span',null,'audio-cover')
  sheetCover(cover,file)
  cover.style.backgroundImage='url('+file+')'
  cover.style.backgroundSize=cols*100+'% '+rows*100+'%'
  cover.style.backgroundPosition=col*100/(cols-1)+'% '+row*100/(rows-1)+'%'
  return cover
}
function tokens(item){
  return [item.name,item.category,...item.tags].join(' ').toLowerCase()
}
function detail(item){
  const bpm=item.tags.indexOf('bpm')
  return [item.duration.toFixed(2).replace(/\.?0+$/,'')+' s',item.category,
    bpm>0?item.tags[bpm-1]+' BPM':'CC0'].join(' · ')
}
export function audioShelf(content,api,{action,box,search,wrap,read,remember,state}){
  const {model,tools,halt}=api,m=model()
  const tabs=box('wb-pair'),main=box('audio-body')
  const status=note('Loading sounds…')
  status.setAttribute('role','status')
  const canListen=typeof AudioContext==='function'
  const choices={music:'Music',sfx:'Sound effects'}
  const buttons=[]
  const local=box('audio-local')
  local.append(btn('Browse sounds',wrap(tools.sounds),'audio','wb-command'),
    btn('Volume & soundtrack',wrap(tools.audio),'volume','wb-command'))
  if(m){
    const mute=btn('',wrap(()=>document.getElementById('mute').click()),'volume','wb-command')
    mute.append(el('span',api.clip().volume?'Mute clip':'Unmute clip'))
    local.append(mute)
    if(m.sound)local.append(note(api.media.assets.get(m.sound.key).file.name))
  }
  const localToggle=el('details',null,'audio-options')
  localToggle.append(el('summary','Add or extract local audio'),local)
  let audio,playing,bank,disposed=false,ready=false,only
  const favorites=new Set()
  const rows=box('audio-results')
  const query=search('music',value=>{state.q=value;state.category='';state.limit=12;render()})
  const field=query.querySelector('input')
  const filter=action('Show favorite sounds','heart',()=>{state.saved=!state.saved;state.limit=12;render()})
  query.append(filter)
  const chips=box('material-tags'),categories=box('audio-categories')
  const all=btn('View all',()=>{state.expanded=!state.expanded;render()},null,'wb-see')
  const head=box('wb-section',el('h3','Categories'),all)
  const paging=btn('Show more sounds',()=>{state.limit+=12;render();rows.children[state.limit-12]?.querySelector('button')?.focus()},null,'wb-more')
  const resultsTitle=el('h3')
  const group=el('select',null,'audio-order')
  group.setAttribute('aria-label','Sort sounds')
  for(const label of ['Recommended','Shortest','Longest','Name'])group.add(new Option(label,label))
  group.value=state.order
  group.onchange=()=>{state.order=group.value;state.limit=12;render()}
  const rowHead=box('wb-section',resultsTitle,group)
  for(const [kind,name] of Object.entries(choices)){
    const b=btn(name,()=>{
      if(!ready||state.kind===kind)return
      Object.assign(state,{kind,q:'',limit:12,category:'',expanded:false,saved:false})
      render()
    })
    b.dataset.kind=kind
    tabs.append(b);buttons.push(b)
  }
  main.append(query,chips)
  if(!canListen)main.append(note('This browser lacks Web Audio. Choose a sound to save its WAV file.'))
  main.append(head,categories,rowHead,rows,paging)
  main.hidden=true
  const queue=box('sk-audio')
  const finish=scaffold(queue,'row',4)
  content.append(tabs,status,queue,main,localToggle,note('Built-in tracks are CC0. Add one soundtrack at a time.'))
  import('./sound-bank.js').then(module=>{
    if(disposed)return
    bank=module
    const ids=new Set(bank.soundBank.map(i=>i.id))
    try{
      const saved=JSON.parse(read('favorites.audio','[]'))
      if(Array.isArray(saved))for(const id of saved)if(ids.has(id))favorites.add(id)
    }catch{}
    main.hidden=false
    ready=true;render()
    content.scrollTop=state.scroll||0
  }).catch(()=>{if(!disposed)status.textContent='Sounds unavailable. Use a local file or reopen the editor.'}).finally(()=>{finish();queue.remove()})

  function stop(){
    if(!playing)return
    const {source,play,item}=playing
    playing=null
    if(source){
      source.onended=null
      source.stop();source.disconnect()
    }
    play.querySelector('svg').replaceWith(icon('play'))
    play.setAttribute('aria-label','Preview '+item.name)
    play.querySelector('small').textContent=detail(item)
    play.classList.remove('playing')
  }
  function file(item){
    if(only?.id===item.id)return only.promise
    const next={id:item.id}
    const start=()=>only===next?bank.renderSound(item.id):null
    next.promise=(only?.promise??Promise.resolve()).then(start,start)
    only=next
    next.promise.catch(()=>{if(only===next)only=null})
    return next.promise
  }
  async function listen(item,play){
    const same=playing?.play===play
    stop()
    if(same||disposed||api.busy())return
    halt()
    if(disposed)return
    const request=playing={play,item}
    play.classList.add('playing')
    play.querySelector('svg').replaceWith(icon('pause'))
    play.setAttribute('aria-label','Stop preview '+item.name)
    const info=play.querySelector('small')
    info.textContent='Preparing…'
    try{
      audio??=new AudioContext()
      const [,wav]=await Promise.all([audio.resume(),file(item)])
      if(playing!==request||!wav)return
      const buffer=await audio.decodeAudioData(await wav.arrayBuffer())
      if(playing!==request||!play.isConnected||document.hidden)return stopIfCurrent(request)
      const src=audio.createBufferSource(),gain=audio.createGain()
      gain.gain.value=.7
      src.buffer=buffer;src.connect(gain).connect(audio.destination)
      src.onended=()=>stopIfCurrent(request)
      request.source=src
      info.textContent=detail(item)
      src.start()
    }catch{
      if(playing!==request)return
      stop();status.textContent='Preview unavailable. Try a different sound.'
    }
  }
  function stopIfCurrent(request){if(playing===request)stop()}
  function saveWav(item){
    if(disposed||api.busy())return
    api.run(async()=>{
      status.textContent='Preparing WAV…'
      try{
        const wav=await file(item)
        if(!disposed&&wav)deliver(wav,wav.name)
      }finally{status.textContent=''}
    },'SAVE')
  }
  function use(item){
    if(api.busy())return
    stop();halt()
    const apply=async()=>{
      const target=model()
      status.textContent='Adding '+item.name+'…'
      try{
        // Creating a new project remounts the shelf, so its own render must
        // not depend on the old preview cache surviving.
        const wav=await (m?file(item):bank.renderSound(item.id))
        if(!target||target!==model()||!wav)return
        await api.attachSound(wav,70,()=>target===model())
      }finally{status.textContent=''}
    }
    if(!m)return wrap(apply)()
    const add=()=>api.run(apply,'IMPORT')
    if(!m.sound)return add()
    open('Replace soundtrack?',note('Use '+item.name+' instead of the current soundtrack? You can undo this change.'),
      btn('Cancel',close),primary('Replace soundtrack',()=>{close();add()}))
  }
  function render(){
    if(!ready)return
    stop()
    status.textContent=''
    const kind=state.kind,tracks=bank.soundBank.filter(x=>x.kind===kind)
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.kind===kind))
    field.placeholder='Search '+choices[kind].toLowerCase()
    field.setAttribute('aria-label',field.placeholder)
    if(field.value.toLowerCase().trim()!==state.q)field.value=state.q
    filter.setAttribute('aria-pressed',String(state.saved))
    const topics=kind==='music'?['Warm','Dance','Chill','Piano','Acoustic','Beat']:['Boom','Crowd','Whoosh','Nature','Water','Buttons']
    chips.replaceChildren()
    for(const title of topics.filter(q=>tracks.some(i=>tokens(i).includes(q.toLowerCase())))){
      const b=btn(title,()=>{
        state.q=state.q===title.toLowerCase()?'':title.toLowerCase()
        state.category='';state.limit=12;render();field.focus()
      })
      b.setAttribute('aria-pressed',String(state.q===title.toLowerCase()))
      chips.append(b)
    }
    categories.replaceChildren()
    const names=[...new Set(tracks.map(x=>x.category))]
    all.textContent=state.expanded?'Show less':'View all'
    all.setAttribute('aria-expanded',String(!!state.expanded))
    categories.classList.toggle('all',!!state.expanded)
    for(const [i,name] of names.entries()){
      const chosen=state.category===name
      const b=btn('',()=>{
        state.category=chosen?'':name;state.q='';state.limit=12;render()
        categories.children[i].focus()
      })
      b.append(artwork(i+(kind==='music'?0:8)),el('span',name))
      b.setAttribute('aria-pressed',String(chosen))
      categories.append(b)
    }
    const words=state.q.split(/\s+/)
    const items=tracks.filter(i=>(!state.category||state.category===i.category)&&(!state.saved||favorites.has(i.id))&&words.every(x=>tokens(i).includes(x)))
    if(state.order==='Name')items.sort((a,b)=>a.name.localeCompare(b.name))
    else if(state.order!=='Recommended')items.sort((a,b)=>(a.duration-b.duration)*(state.order==='Shortest'?1:-1))
    resultsTitle.textContent=(state.saved?'Favorites':state.category||'Sounds')+' ('+items.length+')'
    rows.replaceChildren()
    paging.hidden=items.length<=state.limit
    if(!items.length)rows.append(note(state.saved?'No saved sounds match. Use the heart on a sound to keep it here.':'No sounds match. Try another name or category.'),
      btn('Clear filters',()=>{Object.assign(state,{category:'',q:'',saved:false,limit:12});render();field.focus()}))
    for(const [i,item] of items.slice(0,state.limit).entries()){
      const play=btn('',()=>canListen?listen(item,play):saveWav(item),null,'audio-listen')
      play.setAttribute('aria-label',(canListen?'Preview ':'Save WAV ')+item.name)
      const cover=artwork(tracks.indexOf(item)*5+(kind==='music'?0:8))
      cover.append(icon(canListen?'play':'up'))
      play.append(cover,box('audio-name',el('bdi',item.name),el('small',detail(item))))
      const fav=action('Favorite '+item.name,'heart',()=>{
        if(favorites.has(item.id))favorites.delete(item.id)
        else favorites.add(item.id)
        remember('favorites.audio',JSON.stringify([...favorites]))
        fav.setAttribute('aria-pressed',String(favorites.has(item.id)))
        if(state.saved){render();(rows.children[i]?.querySelector('button')||filter).focus()}
      })
      fav.setAttribute('aria-pressed',String(favorites.has(item.id)))
      const add=canListen?action((model()?.sound?'Replace soundtrack with ':'Add ')+item.name,'plus',()=>use(item)):btn('WAV',()=>saveWav(item))
      rows.append(box('audio-item',play,fav,add))
    }
  }
  const hide=()=>{if(document.hidden)stop()}
  document.addEventListener('visibilitychange',hide)
  return {stop,dispose(){
    if(ready)state.scroll=content.scrollTop
    disposed=true;stop();only=null
    document.removeEventListener('visibilitychange',hide)
    audio?.close().catch(()=>{})
  }}
}
