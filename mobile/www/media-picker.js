// SPDX-License-Identifier: AGPL-3.0-or-later
import {pictureSource} from './loading.js'
import {$,el,btn,icon} from './controls.js'
import {clock} from './timeline.js'

// A selection belongs to one dialog. Files with matching names can be
// different takes. Only an explicit repeat shares a file between slots.
const limit=32, poolLimit=64
function selection(template){
  const fixed=!!template
  const shots=template?.art||[]
  const groups=fixed&&!template.grid&&!template.key
    ?shots.map((id,i)=>shots.indexOf(id)!==shots.lastIndexOf(id)?shots.indexOf(id):null)
    :[]
  const past=[]
  let order=Array(shots.length).fill(null),active=0
  function save(){
    past.push({order:order.slice(),active})
    if(past.length>40)past.shift()
  }
  function advance(){
    const index=order.indexOf(null)
    if(index>=0)active=index
  }
  function fillGroup(i){
    if(groups[i]==null)return
    order.forEach((f,j)=>{if(!f&&groups[i]===groups[j])order[j]=order[i]})
  }
  return {
    groups,
    get order(){return order},
    get active(){return active},
    get canUndo(){return !!past.length},
    focus(i){active=i},
    undo(){if(past.length)({order,active}=past.pop())},
    append(files,initial=false){
      if(!files.length)return
      if(!initial)save()
      if(!fixed){
        order.push(...files.slice(0,limit-order.length))
        if(initial)active=0
        else active=Math.max(0,order.indexOf(files[0]))
        return
      }
      const empty=order.flatMap((item,i)=>item?[]:[i])
      // Preserve an explicitly supplied full sequence, even for matching
      // shots. With fewer files, complete repeats as one undoable action.
      const matched=initial&&files.length<empty.length&&groups.length>0
      let n=0
      for(const i of empty){
        if(n===files.length)break
        if(matched&&groups[i]!=null&&groups[i]!==i)continue
        order[i]=files[n++]
      }
      for(const i of empty)if(n<files.length&&!order[i])order[i]=files[n++]
      advance()
      if(matched&&order.some((f,i)=>!f&&groups[i]!=null&&order[groups[i]])){
        save()
        order.forEach((f,i)=>{if(f)fillGroup(i)})
        advance()
        return true
      }
    },
    pick(item){
      if(!fixed){
        const i=order.indexOf(item)
        if(i>=0)this.remove(i)
        else if(order.length<limit){save();active=order.push(item)-1}
        return
      }
      save()
      order[active]=item
      const before=order.filter(Boolean).length
      fillGroup(active)
      advance()
      return order.filter(Boolean).length>before
    },
    suggest(pool){
      if(fixed||!pool.length)return
      save()
      // A 16-second maximum montage spanning the full selection.
      const n=Math.min(pool.length,8)
      order=Array.from({length:n},(_,i)=>pool[Math.round(i*(pool.length-1)/Math.max(1,n-1))])
      active=0
    },
    remove(i){
      save()
      if(fixed){order[i]=null;active=i}
      else{order.splice(i,1);active=Math.max(0,Math.min(i,order.length-1))}
    },
    move(delta){
      const dest=active+delta
      if(dest<0||dest>=order.length)return
      save()
      ;[order[dest],order[active]]=[order[active],order[dest]]
      active=dest
    },
    repeat(){
      const used=order.filter(Boolean)
      if(!used.length)return
      save()
      let n=0
      order=order.map(item=>item||used[n++%used.length])
      active=0
    }
  }
}

// Decode just one source at a time. Keep only small JPEGs in the tray,
// release every decoder and URL, and abandon queued jobs on dismissal.
function thumbnail(item,signal){
  return new Promise(resolve=>{
    const media=el(item.video?'video':'img')
    const url=URL.createObjectURL(item.file)
    function finish(){
      clearTimeout(timer)
      signal.removeEventListener('abort',finish)
      media.onerror=media.onload=media.onloadeddata=null
      media.removeAttribute('src')
      if(item.video)media.load()
      URL.revokeObjectURL(url)
      resolve()
    }
    function draw(){
      try{
        const size=256,c=el('canvas')
        const w=media.videoWidth||media.naturalWidth,h=media.videoHeight||media.naturalHeight
        c.width=c.height=size
        const scale=size/Math.min(w,h)
        c.getContext('2d').drawImage(media,(size-w*scale)/2,(size-h*scale)/2,w*scale,h*scale)
        item.src=c.toDataURL('image/jpeg',.84)
        if(item.video&&Number.isFinite(media.duration))item.duration=media.duration
      }catch{/* A missing thumbnail doesn't rule out a playable original. */}
      finish()
    }
    const timer=setTimeout(finish,6000)
    signal.addEventListener('abort',finish,{once:true})
    media.onerror=finish
    if(item.video){
      media.muted=true;media.playsInline=true;media.preload='auto'
      media.onloadeddata=draw
    }else media.onload=draw
    media.src=url
  })
}
function picture(item){
  if(!item.settled){
    const fill=el('span',null,'sk-block sk-thumbnail')
    fill.setAttribute('aria-hidden','true')
    return fill
  }
  if(!item.src)return icon(item.video?'movie':'photo')
  const img=el('img')
  img.alt='';img.draggable=false;pictureSource(img,item.src)
  return img
}
function action(label,draw,fn,cls){
  const b=btn('',fn,draw,cls)
  b.setAttribute('aria-label',label)
  b.title=label
  return b
}

export function reviewMedia({files,template,autoCut,run,apply}){
  const state=selection(template),items=[],controller=new AbortController()
  const dialog=el('dialog',null,'media-picker')
  dialog.id='mediaPicker'
  dialog.setAttribute('aria-labelledby','pickerTitle')
  const header=el('header')
  const title=el('h1',template?.name||(autoCut?'AutoCut':'Selected media'))
  title.id='pickerTitle'
  const input=el('input')
  input.type='file';input.accept='video/*,image/*';input.multiple=true;input.hidden=true
  const add=action('Add media','plus',()=>input.click())
  header.append(action('Close media picker','close',()=>dialog.close()),title,add,input)
  const filters=el('div',null,'pick-filters'),grid=el('div',null,'pick-grid')
  const empty=el('p',null,'pick-empty')
  const tray=el('div',null,'pick-tray'),footer=el('footer'),bar=el('div',null,'pick-actions')
  const notice=el('div',null,'pick-note'),message=el('span'),count=el('span',null,'pick-count')
  message.setAttribute('role','status')
  const undo=btn('Undo',()=>{state.undo();refresh('Undid the last change.')},'undo')
  const repeat=btn('Repeat',()=>{state.repeat();refresh('Filled empty slots in order.')},'copy')
  repeat.setAttribute('aria-label','Repeat to fill empty slots')
  notice.append(message,repeat,undo)
  if(autoCut){
    const suggest=btn('Pick for me',()=>{
      const shown=items.filter(item=>!item.cell.hidden)
      if(!shown.length)return refresh('No matching files. Choose All or add media.')
      state.suggest(shown)
      refresh('Picked '+state.order.length+' shots across this selection.')
    },'wand')
    notice.insertBefore(suggest,undo)
  }
  const earlier=action('Move earlier','left',()=>{state.move(-1);refresh()})
  const later=action('Move later','right',()=>{state.move(1);refresh()})
  const next=btn(autoCut?'AutoCut':'Next',()=>{
    if(!dialog.open||next.disabled)return
    const chosen=state.order.map(item=>item.file)
    next.disabled=true
    dialog.close()
    run(()=>apply(chosen),'IMPORT')
  },null,'primary')
  bar.append(count,earlier,later,next)
  footer.append(notice,tray,bar)
  dialog.append(header,filters,grid,footer)
  let filter='All',jobs=Promise.resolve()
  function show(name){
    filter=name
    for(const b of filters.children)b.setAttribute('aria-pressed',b.textContent===filter)
    for(const item of items)item.cell.hidden=filter!=='All'&&(filter==='Videos')!==item.video
    empty.hidden=items.some(item=>!item.cell.hidden)
    empty.textContent=filter==='All'?'Add photos or videos from your device.':'No '+filter.toLowerCase()+' selected. Use + to add more.'
    grid.scrollTop=0
  }
  for(const name of ['All','Videos','Photos'])filters.append(btn(name,()=>show(name)))
  filters.firstChild.autofocus=true
  function append(batch,initial=false){
    const added=[]
    for(const file of batch){
      if(items.length===poolLimit)break
      if(!file.size||!(/^(image|video)\//i.test(file.type))||/^image\/svg/i.test(file.type))continue
      const item={file,video:file.type.startsWith('video/')}
      const cell=btn('',()=>{
        if(!template&&state.order.length>=limit&&!state.order.includes(item)){
          message.textContent='Remove a clip to stay within 32.';return
        }
        refresh(state.pick(item)?'Filled matching slots.':'')
      },null,'pick-cell')
      item.cell=cell
      item.badge=el('span',null,'pick-badge')
      const art=el('span',null,'pick-art'),label=el('span',file.name,'pick-file')
      art.append(picture(item))
      cell.append(art,item.badge,label)
      items.push(item);added.push(item);grid.append(cell)
      jobs=jobs.then(async()=>{
        if(controller.signal.aborted)return
        try{await thumbnail(item,controller.signal)}catch{/* Keep the file icon and name. */}
        if(controller.signal.aborted)return
        item.settled=true
        art.replaceChildren(picture(item))
        if(item.duration)label.textContent=clock(item.duration)
        else if(item.src)label.hidden=true
        state.order.forEach((entry,i)=>{
          if(entry===item)tray.children[i].querySelector('.pick-art').replaceChildren(picture(item))
        })
      })
    }
    grid.append(empty)
    const matched=state.append(added,initial)
    add.disabled=items.length===poolLimit
    show('All')
    refresh(added.length!==batch.length?'Choose up to 64 photos or videos. Unsupported items skipped.':
      matched?'Filled matching slots.':!template&&added.some(item=>!state.order.includes(item))?'32 clips per project. Remove one to swap.':'')
  }
  function refresh(note=''){
    const {active,order}=state,filled=order.filter(Boolean).length
    for(const item of items){
      const n=order.filter(x=>x===item).length
      item.badge.textContent=n?(template?'×'+n:String(order.indexOf(item)+1)):''
      item.cell.setAttribute('aria-pressed',!!n)
      item.cell.setAttribute('aria-label',item.file.name+(n?(template?', used '+n+' times':', clip '+(order.indexOf(item)+1)):''))
    }
    const restore=tray.contains(document.activeElement)
    tray.replaceChildren()
    order.forEach((item,i)=>{
      const slot=el('div',null,'pick-slot')
      const target=btn('',()=>{state.focus(i);refresh()})
      const duration=template?Number((template.durations?.[i]??template.seconds).toFixed(2))+'s':''
      target.setAttribute('aria-label','Slot '+(i+1)+', '+(item?.file.name||'empty')+' '+duration)
      target.setAttribute('aria-pressed',active===i)
      const art=el('span',null,'pick-art')
      if(item)art.append(picture(item))
      target.append(art,el('span',String(i+1),'pick-index'),el('span',duration,'pick-duration'))
      slot.append(target)
      const group=state.groups[i]
      if(group!=null)slot.dataset.group=group%6
      if(item)slot.append(action('Remove slot '+(i+1),'minus',()=>{state.remove(i);refresh()},'pick-remove'))
      tray.append(slot)
    })
    const focus=tray.children[active]?.firstChild
    if(restore)(focus||filters.firstChild).focus({preventScroll:true})
    focus?.scrollIntoView({inline:'nearest',block:'nearest'})
    earlier.disabled=active===0;later.disabled=active>=order.length-1
    undo.disabled=!state.canUndo
    repeat.hidden=!template||!filled||filled===order.length
    next.disabled=!filled||filled!==order.length
    message.textContent=note||(template?(next.disabled?'Fill the empty slots.':'Tap a slot to replace it.'):(autoCut?'Up to 2 seconds per shot.':'Select a clip to move it.'))
    count.textContent=template?filled+' / '+order.length+' slots':filled+(filled===1?' clip':' clips')
  }
  input.onchange=()=>{append(Array.from(input.files));input.value=''}
  const theme=document.querySelector('meta[name="theme-color"]'),previous=theme.content
  dialog.addEventListener('close',()=>{
    controller.abort()
    dialog.remove()
    if(theme.content==='#0e1014')theme.content=previous
  },{once:true})
  $('files').value=''
  document.body.append(dialog)
  append(files,true)
  dialog.showModal()
  tray.children[state.active]?.scrollIntoView({inline:'nearest',block:'nearest'})
  theme.content='#0e1014'
}
