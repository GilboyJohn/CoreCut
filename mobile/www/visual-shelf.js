// SPDX-License-Identifier: AGPL-3.0-or-later
import {playTake} from './footage.js'
import {waiting} from './loading.js'
import {el,btn,icon,note} from './controls.js'
import {frame,length} from './timeline.js'
import {visualFilters,visualGrade,currentGrade,sections,matches} from './visual-recipes.js'
import {animated,subjectStyles} from './visual-motion.js'
export {visualFilters,visualGrade}

const box=(name,...children)=>{
  const node=el('div',null,name)
  node.append(...children)
  return node
}

// Crop real footage posters once. The same renderer draws thumbnails,
// paused project previews, frame captures and video exports.
let pictures
const shots=new Map()
function source(index){
  if(!shots.has(index)){
    const shot=el('canvas')
    shot.width=shot.height=144
    const w=pictures.naturalWidth/8,h=pictures.naturalHeight/6
    const x=index%8*w+(w-h)/2,y=Math.floor(index/8)*h
    shot.getContext('2d').drawImage(pictures,x+2,y+2,h-4,h-4,0,0,144,144)
    shots.set(index,shot)
  }
  return shots.get(index)
}

function sample(panel,name,scene,observer){
  const canvas=el('canvas',null,'wb-art')
  canvas.setAttribute('aria-hidden','true')
  canvas.width=canvas.height=144
  const effect=panel==='Effects'?name:'None',transition=panel==='Transitions'?name:'Cut'
  const animate=transition!=='Cut'||animated.includes(effect)||effect==='Orbit'
  const c={start:0,end:4,rate:1,angle:0,x:0,y:0,zoom:100,toX:0,toY:0,toZoom:100,fit:'Fill',
    ...visualGrade(panel==='Filters'?name:'Original'),effect,strength:94,transition,entrance:1}
  const model={clips:[c],titles:[]}
  const still=transition==='Cut'?.74:.57
  let movie,release
  function draw(time=still){
    if(!pictures.naturalWidth)return
    frame(canvas.getContext('2d'),movie?.readyState>=2?movie:source(scene),null,model,time)
    canvas.dataset.ready='true'
  }
  if(!pictures){
    pictures=new Image()
    pictures.src='scenes.webp'
  }
  function show(){
    if(pictures.complete)return draw()
    const ready=waiting(canvas)
    function finish(){
      pictures.removeEventListener('load',finish)
      pictures.removeEventListener('error',finish)
      ready()
      if(canvas.isConnected)draw()
    }
    pictures.addEventListener('load',finish)
    pictures.addEventListener('error',finish)
  }
  if(observer){
    observer.work.set(canvas,show)
    observer.watch.observe(canvas)
  }else show()
  if(animate||panel==='Filters'||panel==='Effects'){
    let request=0
    const stop=()=>{
      release?.();movie=null
      if(request){cancelAnimationFrame(request);request=0;draw()}
    }
    const start=()=>{
      if(request||matchMedia('(prefers-reduced-motion: reduce)').matches)return
      release=playTake(canvas,scene,{decoded:video=>{movie=video}})
      const startTime=performance.now()
      let last=-1
      function update(now){
        const t=(now-startTime)/1000
        if(!canvas.isConnected){stop();return}
        if(t>2.4||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches||!canvas.getClientRects().length){stop();return}
        if(t-last>1/20){
          draw(transition==='Cut'?t:Math.min(1,t%1.2))
          last=t
        }
        request=requestAnimationFrame(update)
      }
      request=requestAnimationFrame(update)
    }
    canvas.listen=b=>{
      for(const event of ['focus','mouseenter'])b.addEventListener(event,start)
      for(const event of ['blur','mouseleave','dragstart'])b.addEventListener(event,stop)
    }
  }
  return canvas
}

// Avoid rasterizing the unopened end of every carousel. One observer per
// visible shelf, disconnected when that shelf is replaced by any other tool.
function lazySamples(content,view){
  if(typeof IntersectionObserver==='undefined')return null
  const work=new WeakMap()
  const watch=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue
      watch.unobserve(entry.target)
      if(entry.target.isConnected)work.get(entry.target)?.()
      work.delete(entry.target)
    }
  },{root:content,rootMargin:'160px'})
  const close=new MutationObserver(()=>{
    if(!content.contains(view)){watch.disconnect();close.disconnect()}
  })
  close.observe(content,{childList:true})
  return {work,watch}
}

// Keep a user's current shelf in place during redraw, including undo/redo.
// Only catalogue names marked as favorites persist beyond this page.
const shelves=new WeakMap()
function stateFor(content,panel){
  if(!shelves.has(content))shelves.set(content,new Map())
  const tabs=shelves.get(content)
  if(!tabs.has(panel))tabs.set(panel,{body:false,query:'',group:'',saved:false,scroll:new Map()})
  return tabs.get(panel)
}

const suggested={
  Effects:['Blur','Countdown','Lens zoom','Noise','Glitch','Snow'],
  Body:['Outline','Glow','Subject'],
  Transitions:['Wipe','Zoom','Light','Spin','Shape'],
  Filters:['Cinema','Warm','Retro','Cool','Monochrome']
}
const resetFor={Effects:'None',Transitions:'Cut',Filters:'Original'}

export function visualShelf(content,panel,api,{ready,card,action,read,remember,previewLook,restoreLook,set}){
  const {model,clip,tools}=api
  const fx=panel==='Effects',filter=panel==='Filters',entrance=panel==='Transitions'
  const state=stateFor(content,panel)
  const storage='favorites.'+panel.toLowerCase()
  const favorites=new Set()
  const c=model()?clip():null,grade=filter?currentGrade(c):null
  const selected=c?(filter?grade?.name:fx?c.effect??'None':c.transition):null
  const items=sections[panel].concat(fx?sections.Body:[])
  const scenes=new Map()
  for(const [,,names] of items)for(const name of names){
    if(!scenes.has(name))scenes.set(name,scenes.size%48)
  }
  try{
    const list=JSON.parse(read(storage,'[]'))
    if(Array.isArray(list))for(const name of list)if(scenes.has(name))favorites.add(name)
  }catch{}
  const view=box('wb-visual')
  const observer=lazySamples(content,view)
  const rows=box('wb-categories')
  const controls=box('vs-controls')
  const topics=box('vs-topics')
  const search=el('input')
  search.type='search';search.maxLength=100
  search.placeholder='Search '+panel.toLowerCase()
  search.setAttribute('aria-label',search.placeholder)
  search.value=state.query
  const favorite=action('Show favorite '+panel.toLowerCase(),'heart',()=>{
    state.saved=!state.saved
    state.group=''
    state.query=search.value=''
    render()
  })
  const find=box('wb-search',icon('find'),search,favorite)
  const message=el('span','','vs-result')
  message.setAttribute('role','status')
  search.oninput=()=>{state.query=search.value;state.group='';render()}
  const style=()=>state.body?'Body':panel

  function switchTo(body){
    state.body=body
    state.query=search.value=state.group=''
    state.saved=false
    render()
    content.scrollTop=0
  }
  const video=btn('Video effects',()=>switchTo(false)),body=btn('Body effects',()=>switchTo(true))
  if(fx)view.append(box('wb-pair',video,body))
  if(entrance){
    const diagram=box('vs-cut',el('span'),icon('transition'),el('span'))
    diagram.setAttribute('aria-hidden','true')
    view.append(box('vs-hint',diagram,el('p','Drag between clips or select a clip to add an entrance.')))
  }
  view.append(find,topics,controls,message,rows)
  content.replaceChildren(view)

  function values(name){
    if(filter)return visualGrade(name)
    if(fx)return {effect:name,strength:clip()?.strength||65}
    return {transition:name,entrance:clip()?.entrance??.48}
  }
  function apply(name){
    restoreLook()
    set(values(name))
  }
  function controlRow(){
    controls.replaceChildren()
    const add=(label,id,fn)=>btn(label,ready(fn),id)
    if(fx&&state.body){
      controls.append(box('vs-buttons',add('Retouch','person',tools.retouch),add('Remove background','frame',tools.cutout),
        add('Auto enhance','wand',tools.enhance)))
      controls.append(note('Outlines use the local subject mask. A plain background works best.'))
    }
    if(!c){
      controls.append(note('Choose a style, then select your footage.'))
      return
    }
    if(filter)controls.append(box('vs-buttons',add('Adjust','adjust',tools.adjust),
      add('Auto enhance','wand',tools.enhance),add('Retouch','person',tools.retouch)))
    if(!selected||selected===resetFor[panel])return
    const label=fx?'Effect intensity':filter?'Filter intensity':'Entrance duration'
    const range=el('input'),amount=el('span')
    range.type='range';range.min=entrance?.1:filter?1:0;range.max=entrance?2:100
    range.step=entrance?.01:1
    range.value=entrance?c.entrance??.48:fx?c.strength??50:grade.amount
    range.setAttribute('aria-label',label)
    function patch(){
      const value=Number(range.value)
      return entrance?{entrance:value}:fx?{strength:value}:visualGrade(selected,value)
    }
    function update(){
      const seconds=Math.min(Number(range.value),length(c)/2)
      amount.textContent=entrance?seconds.toFixed(2)+' s':range.value+'%'
      range.setAttribute('aria-valuetext',amount.textContent)
    }
    range.oninput=()=>{
      update()
      if(entrance)return
      previewLook(range,patch())
      range.onfocus()
    }
    range.onchange=()=>{
      restoreLook()
      set(patch())
      content.querySelector('.vs-amount input')?.focus({preventScroll:true})
    }
    const reset=action('Clear '+panel.toLowerCase(),'close',()=>apply(resetFor[panel]))
    update()
    controls.append(box('vs-amount',el('span',selected),range,amount,reset))
    if(entrance)range.title='Limited to half the clip length.'
    if(model().clips.length>1){
      const all=btn('Apply to all clips',()=>{
        restoreLook()
        const change={...values(selected),...patch()}
        api.change(()=>{for(const item of model().clips)Object.assign(item,change)})
      },'copy','vs-all')
      controls.append(all)
    }
  }

  function entry(name,savedRow){
    const image=sample(panel,name,scenes.get(name),state.group?null:observer)
    const choose=ready(()=>apply(name))
    const tile=card(name,image,event=>{
      choose()
      if(!event.detail&&c){
        const replacement=Array.from(content.querySelectorAll('.wb-card')).find(node=>node.title===name)
        replacement?.focus({preventScroll:true})
      }
    })
    image.listen?.(tile)
    if(c){
      tile.setAttribute('aria-pressed',String(selected===name))
      tile.draggable=true
      tile.addEventListener('dragstart',event=>{
        restoreLook()
        event.dataTransfer.setData('application/x-corecut-style',JSON.stringify([panel,name]))
      })
      if(!entrance)previewLook(tile,values(name))
    }
    const heart=action('Favorite '+name,'heart',()=>{
      if(favorites.has(name))favorites.delete(name)
      else favorites.add(name)
      remember(storage,JSON.stringify([...favorites]))
      render()
      const replacement=Array.from(rows.querySelectorAll('[data-save]')).find(b=>b.dataset.save===name)
      ;(replacement||favorite).focus({preventScroll:true})
    })
    heart.dataset.save=name
    heart.setAttribute('aria-pressed',String(favorites.has(name)))
    if(savedRow&&!state.saved&&!state.group){
      tile.setAttribute('aria-label','Saved '+name)
      heart.setAttribute('aria-label','Remove saved '+name)
    }
    return box('wb-choice',tile,heart)
  }

  function category(name,names){
    const all=!!state.group,heading=el('h3',name)
    const more=btn(all?'All categories':'View all',()=>{
      state.group=all?'':name
      render()
      content.scrollTop=0
      rows.querySelector('.wb-see')?.focus({preventScroll:true})
    },null,'wb-see')
    more.setAttribute('aria-label',(all?'Return to all categories from ':'View all ')+name)
    const track=el('ul',null,all?'wb-grid wb-catalog':'wb-row')
    track.setAttribute('role','list')
    const saved=name==='Favorites'
    for(const choice of names){
      const item=el('li')
      item.append(entry(choice,saved))
      track.append(item)
    }
    const lane=box('wb-lane',track)
    rows.append(box('wb-section',heading,more),lane)
    if(all)return
    const page=direction=>track.scrollBy({left:direction*track.clientWidth*.78,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    const prev=action('Previous '+name,'back',()=>page(-1))
    const next=action('Next '+name,'arrow',()=>page(1))
    function sync(){
      prev.disabled=track.scrollLeft<1
      next.disabled=track.scrollLeft+track.clientWidth>=track.scrollWidth-1
    }
    lane.append(prev,next)
    track.onscroll=()=>{state.scroll.set(name,track.scrollLeft);sync()}
    requestAnimationFrame(()=>{
      if(!track.isConnected)return
      if(!state.query)track.scrollLeft=state.scroll.get(name)||0
      sync()
    })
  }

  // Mirror the visual rows with arrow navigation without moving the
  // playhead. Native Tab and activation continue to work on every button.
  rows.addEventListener('keydown',event=>{
    if(event.altKey||event.metaKey||event.ctrlKey)return
    const option=event.target.closest('.wb-choice')
    if(!option)return
    const group=option.closest('ul'),lanes=Array.from(rows.querySelectorAll('ul'))
    const items=Array.from(group.children),index=items.indexOf(option.parentElement)
    const {key}=event
    let next
    if(key==='Home')next=items[0]
    else if(key==='End')next=items.at(-1)
    else if(key==='ArrowLeft'||key==='ArrowRight')next=items[index+(key==='ArrowLeft'?-1:1)]
    else if(key==='ArrowUp'||key==='ArrowDown'){
      const delta=key==='ArrowUp'?-1:1
      if(state.group){
        const columns=getComputedStyle(group).gridTemplateColumns.split(' ').length
        next=items[index+delta*columns]
      }else{
        const target=lanes[lanes.indexOf(group)+delta]
        if(target)next=target.children[Math.min(index,target.children.length-1)]
      }
    }else return
    event.preventDefault()
    next?.querySelector(event.target.matches('.wb-card')?'.wb-card':'[data-save]')?.focus()
  })
  view.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!(state.group||state.query||state.saved))return
    event.preventDefault()
    event.stopPropagation()
    switchTo(state.body)
    search.focus()
  })

  function render(){
    restoreLook()
    observer?.watch.disconnect()
    rows.replaceChildren()
    video.setAttribute('aria-pressed',String(!state.body))
    body.setAttribute('aria-pressed',String(state.body))
    favorite.setAttribute('aria-pressed',String(state.saved))
    topics.replaceChildren()
    for(const topic of suggested[style()]){
      const active=state.query===topic
      const button=btn(topic,()=>{
        state.group=''
        state.query=search.value=active?'':topic
        render()
        Array.from(topics.children).find(n=>n.textContent===topic)?.focus({preventScroll:true})
      })
      button.setAttribute('aria-label','Search for '+topic)
      button.setAttribute('aria-pressed',String(active))
      topics.append(button)
    }
    controlRow()
    const groups=sections[style()]
    const saved=[...favorites].filter(name=>subjectStyles.includes(name)===state.body)
    let count=0
    if(!state.query&&(saved.length||state.saved||state.group==='Favorites'))categoryIfAny('Favorites',saved)
    if(!state.saved)for(const [name,,choices] of groups)categoryIfAny(name,choices)
    else if(state.query)categoryIfAny('Favorites',saved)
    function categoryIfAny(name,choices){
      if(state.group&&state.group!==name)return
      const result=choices.filter(choice=>matches(choice,name,state.query))
      if(!result.length)return
      category(name,result)
      if(name!=='Favorites'||state.saved)count+=result.length
    }
    if(!rows.childElementCount){
      const none=state.saved&&!saved.length
      rows.append(note(none?'Choose the heart on a preview to keep it here.':'No matching styles. Try another search.'),
        btn('Show all '+panel.toLowerCase(),()=>{switchTo(state.body);search.focus()},null,'wb-command'))
    }
    message.textContent=state.query?count+' results':''
  }
  render()
}
