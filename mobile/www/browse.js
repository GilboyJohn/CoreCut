// SPDX-License-Identifier: AGPL-3.0-or-later
import {pictureSource} from './loading.js'
import {$,toast,icon,el,btn,open,close,note,primary,input,error} from './controls.js'
import {templates,looks} from './catalog.js'
import {storyboards} from './storyboards.js'
import {editions} from './editions.js'
import {applyTemplate,lengthOf,readLayout} from './presets.js'
import {saveLayout,savedLayouts,forgetLayout} from './saved-layouts.js'
import {initHero} from './hero.js'
import {mosaic,rows} from './layouts.js'
import {orbit} from './orbit.js'
import {reviewMedia} from './media-picker.js'

import {playable,playTake,reels,shotPicker,takes} from './footage.js'

// Cell numbers in a template are placeholders. A separate shot list
// chooses real footage without changing imported layouts or saved media.
function scene(i){
  return {file:'scenes.webp',cols:8,rows:6,x:i%8,y:Math.floor(i/8)}
}
function showScene(pic,i,slot=i){
  const {file,cols,rows,x,y}=scene(i)
  if(pic.getAttribute('src')!==file)pictureSource(pic,file,pic.parentElement)
  pic.parentElement.className='still still-'+slot
  pic.parentElement.dataset.take=i
  const cx=(x+.5)*100/cols+'%',cy=(y+.5)*100/rows+'%'
  pic.style.transformOrigin=cx+' '+cy
  pic.style.transform='translate(-'+cx+',-'+cy+')'
}
// Templates use normal clips. Users can adjust every setting after creation.
const nClips=t=>t.grid?t.art.length+' panes':t.art.length===1?'1 clip':t.art.length+' clips'
const durationLabel=t=>Number(lengthOf(t).toFixed(2))+'s'
function poster(t){
  const item=frame(t)
  const [light,contrast,sat,gray,sepia]=looks[t.look]||looks.Original
  item.style.setProperty('--grade','brightness('+light+'%) contrast('+contrast+'%) saturate('+(t.sat??sat)+'%) grayscale('+gray+'%) sepia('+sepia+'%)')
  const title=item.querySelector('.cover-title')
  if(title){title.style.top=t.y+'%';title.style.fontFamily=t.font}
  return item
}
function frame(t){
  if(!t.grid){
    const item=thumb(takes(t)[0],t.art[0])
    if(t.title)item.append(el('span',t.title,'cover-title'))
    return item
  }
  const view=el('span',null,'grid-preview')
  let i=0
  for(const n of rows(t.art.length)){
    const row=el('span')
    for(let j=0;j<n;j++)row.append(thumb(takes(t)[i],t.art[i++]))
    view.append(row)
  }
  return view
}
function thumb(i,slot=i){
  const view=el('span'),pic=el('img')
  pic.alt='';pic.draggable=false;view.append(pic)
  showScene(pic,i,slot)
  return view
}
// Give each layout a distinct leading shot. A contact print would
// duplicate the next card on narrow screens. Split screens keep all panes.
function cover(t){
  const card=poster(t)
  const stamp=el('span',durationLabel(t),'sample-time')
  stamp.prepend(icon('play'));card.append(stamp)
  return card
}

// Show a mix of storyboards as the collection grows, without shuffling
// results each time a user returns. Each look remains individually searchable.
function browseOrder(){
  const families=new Map()
  const featured=[templates[0],editions[1],editions[2],editions[0],editions[3],templates[1]]
  const order=[...featured]
  for(const item of [...storyboards,...templates,...editions]){
    if(featured.includes(item))continue
    const key=item.name.split(' · ')[0]
    if(!families.has(key))families.set(key,[])
    families.get(key).push(item)
  }
  for(let i=0;families.size;i++){
    for(const [key,items] of families){
      order.push(items[i])
      if(items.length===i+1)families.delete(key)
    }
  }
  return order
}
export function chooseLayoutFile(choose,done){
  return choose('.json,application/json,text/plain',false,async files=>{
    const file=files[0]
    let layout
    try{
      if(file.size>12*1024**2)throw Error('Choose a preset under 12 MB.')
      layout=readLayout(await file.text())
    }catch(e){
      open('Could not read layout',note(e.message),primary('Choose another layout',()=>{
        close();chooseLayoutFile(choose,done)
      }),btn('Cancel',close))
      return
    }
    const [label,name]=input('Template name','My layout')
    open('Save a CapCut layout',note(nClips(layout)+' · '+layout.ratio+' · '+durationLabel(layout)+' · '+layout.labels.length+' text slots'),
      note('Only timing, framing format and text positions stay on this device. Replace the words and media yourself. Stickers, masks, audio, fonts, animation and effects are omitted.'),
      label,primary('Save layout',()=>{
        try{saveLayout(layout,name.value);close();done()}
        catch(e){error(e)}
      }))
    name.select()
  })
}

// One image per pane is still used for the small Orbit contact preview and
// as the compatibility fallback for browsers without AVC playback.
export async function sampleFiles(t){
  const files=await playable(takes(t))
  if(files)return files
  toast('Video previews unavailable. Using matching frames from the footage.')
  return stills(t)
}
async function stills(t){
  const sheets=new Map()
  for(const i of takes(t)){
    const {file}=scene(i)
    if(sheets.has(file))continue
    const sheet=new Image()
    sheet.src=file
    await sheet.decode()
    sheets.set(file,sheet)
  }
  return Promise.all(takes(t).map(async(i,j)=>{
    const {file,cols,rows,x,y}=scene(i)
    const sheet=sheets.get(file)
    const w=sheet.naturalWidth/cols,h=sheet.naturalHeight/rows
    const c=el('canvas')
    c.width=Math.floor(w)-6;c.height=Math.floor(h)-6
    c.getContext('2d').drawImage(sheet,x*w+3,y*h+3,c.width,c.height,0,0,c.width,c.height)
    const data=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.94))
    if(!data)throw Error('Could not prepare the sample. Try your own media.')
    return new File([data],'scene-'+(j+1)+'.jpg',{type:data.type})
  }))
}

function orbitPreview(card,t,animated){
  const preview=el('canvas')
  preview.width=360;preview.height=640
  const ctx=preview.getContext('2d')
  let cancelled=false,timer
  stills(t).then(async files=>{
    const images=await Promise.all(files.map(async file=>{
      const img=new Image(),url=URL.createObjectURL(file)
      try{img.src=url;await img.decode();return img}finally{URL.revokeObjectURL(url)}
    }))
    if(cancelled||!card.isConnected)return
    const sheet=el('canvas')
    sheet.width=360;sheet.height=640
    mosaic(sheet.getContext('2d'),images)
    preview.className='orbit-sample'
    card.append(preview)
    const label=el('span',t.title,'cover-title')
    label.style.top=t.y+'%';label.style.fontFamily=t.font
    card.append(label)
    const start=performance.now()
    function tick(){
      if(cancelled||!card.isConnected||!$('sheet').open)return
      const time=(performance.now()-start)/1000
      ctx.drawImage(sheet,0,0)
      orbit(ctx,{tiles:images.slice(1)},time)
      if(animated&&time<t.seconds)timer=setTimeout(tick,65)
    }
    tick()
  }).catch(()=>{if(!cancelled)toast('Showing the source photos. Open the sample to preview motion.')})
  return ()=>{cancelled=true;clearTimeout(timer)}
}

export function createBrowser({library,openDraft,start,run,add,choose,tools}){
  const catalogue=browseOrder().map(reels)
  const tabs=Array.from($('dock').querySelectorAll('button'))
  const show=(page,fromEdit=false)=>{
    stopPreview()
    $('dock').hidden=page==='lab'&&fromEdit
    $('closeTools').parentElement.hidden=!$('dock').hidden
    if(page==='lab')renderRecent()
    if(page==='templates'){
      // A wide editor can import or remove layouts while this tab is hidden.
      // Keep filters and scroll position when the collection hasn't changed.
      const fresh=savedLayouts()
      if(!gallery.hasChildNodes()||fresh.length!==saved.length||fresh.some((t,i)=>t.key!==saved[i].key)){
        saved=fresh;filter()
      }
    }
    for(const tab of tabs){
      const active=tab.dataset.page===page
      $(tab.dataset.page).hidden=!active
      if(active)tab.setAttribute('aria-current','page')
      else tab.removeAttribute('aria-current')
    }
    if(page==='library')library.reveal()
    window.scrollTo(0,0)
  }
  for(const tab of tabs)tab.onclick=()=>show(tab.dataset.page)
  $('find').onclick=()=>{show('library');library.search()}
  $('photo').onclick=tools.photo
  $('myProjects').onclick=()=>{show('library');library.reset()}
  $('storage').onclick=()=>open('Local storage',note('Your drafts live in this app on this device. Clearing app data or site storage deletes them. Export a copy before you switch devices.'),
    note('Trash keeps media until you delete it permanently. Your original files stay where they are.'),primary('Done',close))

  const orbitMix={name:'Orbit recap',art:[0,4,2,8,12,5,6,13,9],ratio:'9:16',look:'Original',grid:true,
    orbit:true,zoom:100,seconds:8,title:'In motion',font:'serif',y:63,entrance:'Pop',transition:'Cut'}
  const favoritesKey='corecut-favorite-templates-v1'
  let results=[],favorites=new Set(),releaseStage,shared=location.hash
  try{
    const names=JSON.parse(localStorage.getItem(favoritesKey))
    if(Array.isArray(names))favorites=new Set(names.filter(n=>typeof n==='string').slice(0,catalogue.length+1))
  }catch{}
  $('sheet').addEventListener('close',()=>{releaseStage?.();releaseStage=null})
  function use(t){
    const make=async(files,demo=false)=>{
      if(files.length!==t.art.length)throw Error('Select exactly '+nClips(t)+' for this template.')
      if(t.grid&&files.some(f=>!['image','video'].includes(f.type.split('/')[0])))throw Error('Choose videos or photos for the split screen.')
      close()
      await add(files,t.ratio,demo||t.grid?null:tools.review,false,m=>applyTemplate(t,m,files,demo))
    }
    const sample=()=>run(async()=>{
      const images=await sampleFiles(t)
      await make(images,true)
    })
    const select=()=>choose('video/*,image/*',true,files=>reviewMedia({files,template:t,run,apply:make}))
    const remove=()=>open('Remove this layout?',note('Projects made with it will stay in the Library.'),
      btn('Cancel',()=>use(t)),btn('Remove',()=>{
        try{forgetLayout(t.key);saved=savedLayouts();filter();close()}catch(e){error(e)}
      },null,'danger'))
    const player=el('section',null,'template-stage'),row=el('div',null,'sample-sequence')
    const deck=el('div',null,'template-reel'),teaser=poster(t),rail=el('div',null,'template-rail')
    const list=results.some(item=>item.name===t.name)?results:catalogue
    const at=list.findIndex(item=>item.name===t.name),before=at>0?list[at-1]:null,after=at>=0?list[at+1]:null
    const action=(name,glyph,fn)=>{
      const b=btn('',fn,glyph)
      b.title=name;b.setAttribute('aria-label',name)
      return b
    }
    const go=sibling=>{
      stopPreview();use(sibling)
      $('dismiss').focus({preventScroll:true})
    }
    const slide=item=>{
      const ghost=el('div',null,'template-neighbour')
      ghost.setAttribute('aria-hidden','true')
      ghost.append(poster(item));return ghost
    }
    if(before)deck.append(slide(before))
    row.append(teaser);deck.append(row)
    if(after)deck.append(slide(after))
    deck.setAttribute('aria-label','Template previews')
    deck.setAttribute('role','region')
    deck.setAttribute('aria-roledescription','carousel')
    const prev=action('Previous template','back',()=>go(before))
    const next=action('Next template','arrow',()=>go(after))
    prev.disabled=!before;next.disabled=!after
    let settle,snapped
    const align=()=>{
      if(!deck.isConnected||!deck.clientHeight||snapped===deck.clientHeight*(before?1:0))return
      snapped=deck.clientHeight*(before?1:0)
      deck.scrollTop=snapped
    }
    const observer=new ResizeObserver(align)
    observer.observe(deck)
    deck.onscroll=()=>{
      clearTimeout(settle)
      settle=setTimeout(()=>{
        if(!deck.isConnected||!$('sheet').open||!deck.clientHeight)return
        const delta=deck.scrollTop-snapped
        if(Math.abs(delta)>.75*deck.clientHeight){
          const sibling=delta<0?before:after
          if(sibling)go(sibling)
        }
      },105)
    }
    const stats=el('div',null,'template-info')
    stats.setAttribute('aria-live','polite')
    stats.append(el('strong',t.name),el('span',nClips(t)+' · '+t.ratio+' · '+durationLabel(t)+' · '+t.look))
    const actions=el('div',null,'template-actions')
    const play=action('Preview','play',()=>{
      if(row.classList.contains('sample-play')){
        if(activeCard===teaser){stopPreview();play.replaceChildren(icon('play'));play.setAttribute('aria-label','Play preview')}
        else start(true)
        return
      }
      row.classList.add('sample-play')
      const back=btn('Back',()=>go(t),'back')
      actions.lastElementChild.replaceWith(back)
      start(true)
    })
    const start=manual=>{
      if(t.orbit)teaser.querySelectorAll('canvas,.cover-title').forEach(el=>el.remove())
      preview(teaser,t,manual,()=>{
        if(row.classList.contains('sample-play')){
          play.replaceChildren(icon('play'));play.setAttribute('aria-label','Play preview')
        }
      })
      if(manual&&motion.matches){
        play.replaceChildren(icon('pause'));play.setAttribute('aria-label','Pause preview')
      }
    }
    if(!t.key){
      const save=action('Favorite template','sticker',()=>{
        const set=new Set(favorites)
        if(set.has(t.name))set.delete(t.name);else set.add(t.name)
        try{
          localStorage.setItem(favoritesKey,JSON.stringify([...set]))
          favorites=set
          save.setAttribute('aria-pressed',set.has(t.name))
          if(active==='Favorites')filter()
        }catch{toast('Local favorites are unavailable.')}
      })
      save.setAttribute('aria-pressed',favorites.has(t.name))
      save.replaceChildren(icon('heart'))
      const send=action('Share template','up',async()=>{
        try{
          const url='https://corecut.org/touch/#template='+encodeURIComponent(t.name)
          if(navigator.share)await navigator.share({title:t.name,url})
          else if(navigator.clipboard){await navigator.clipboard.writeText(url);toast('Template link copied')}
          else throw Error('Sharing unavailable')
        }catch(e){if(e.name!=='AbortError')toast('This device cannot share links here.')}
      })
      rail.append(save,send)
    }
    const closePreview=()=>{clearTimeout(settle);observer.disconnect();stopPreview()}
    player.onkeydown=e=>{
      if(e.key==='ArrowDown'&&after){e.preventDefault();go(after)}
      if(e.key==='ArrowUp'&&before){e.preventDefault();go(before)}
    }
    rail.append(prev,next,play)
    const extra=t.key?btn('Remove layout',remove):btn('Orbit remix',()=>use(orbitMix),'orbit')
    if(t.orbit)extra.hidden=true
    const sampleButton=btn('Try template',sample,'play')
    const main=primary('Use template',select)
    main.title='Use my media'
    actions.append(main,sampleButton,extra)
    player.append(deck,rail,stats,actions)
    releaseStage?.()
    releaseStage=closePreview
    open(t.name,player)
    align()
    start(false)
  }

  const montage=()=>choose('image/*,video/*',true,files=>reviewMedia({files,autoCut:true,run,
    apply:ordered=>add(ordered,'9:16',tools.remix,false,m=>{
      m.clips.forEach((c,i)=>{c.end=Math.min(c.end,2);c.toZoom=112;c.curve='Smooth';if(i)c.transition='Wipe'})
    })
  }))
  $('mix').onclick=montage
  initHero({
    templates:()=>{reset();show('templates')},
    motion:()=>start(null,tools.motion),
    montage,thumb
  })
  // Button order follows the task, independent of the editor's tool strip.
  const sections=[
    ['Quick edits',[
      ['AutoCut','mix',montage],
      ['Auto enhance','wand',()=>start(null,tools.enhance)],
      ['Captions','title',()=>start(null,tools.captions)],
      ['Remove background','frame',()=>start(null,tools.keyColor)],
    ]],
    ['Video editing',[
      ['Trim video','edit',()=>start(null,tools.trim,'video/*')],
      ['Speed','speed',()=>start(null,tools.speed,'video/*')],
      ['Transitions','transition',()=>start(null,tools.transitions)],
      ['Audio','audio',()=>start(null,tools.sound)],
      ['Motion','motion',()=>start(null,tools.motion)],
      ['Effects','fx',()=>start(null,tools.effects)],
      ['Overlay','overlay',()=>start(null,tools.overlay)],
      ['Export GIF','movie',()=>start(null,tools.exportSettings)],
    ]],
    ['Photo editing',[
      ['Photo tools','photo',$('photo').onclick],
      ['Retouch','person',()=>start(null,tools.retouch)],
      ['Crop','crop',()=>start(null,tools.crop)],
      ['Adjust','tone',()=>start(null,tools.adjust)],
      ['Filters','filter',()=>start(null,tools.filter)],
      ['Transform','transform',()=>start(null,tools.transform)],
      ['Stickers','sticker',()=>start(null,tools.stickers)],
      ['Text','text',()=>start(null,tools.labels)],
    ]],
    ['Projects',[
      ['Import from CapCut','import',()=>$('migrate').click()],
      ['Restore backup','up',()=>$('restoreProject').click()],
      ['My projects','folder',()=>$('myProjects').click()],
      ['Templates','templates',()=>{reset();show('templates')}],
    ]],
  ]
  const toolsByName=new Map(sections.flatMap(([,items])=>items.map(item=>[item[0],item])))
  // Keep only four tool references in this session. No project names or files.
  let recent=[]
  function remember(item){
    recent=[item,...recent.filter(other=>other!==item)].slice(0,4)
  }
  function make(item){
    const [name,ico,action]=item
    return btn(name,()=>{remember(item);action()},ico)
  }
  function groupTools(label,items){
    const section=el('section'),list=el('div')
    list.append(...items.map(make))
    section.append(el('h2',label),list)
    return section
  }
  function renderRecent(){
    recentTools.replaceChildren(...(recent.length?[groupTools('Recent',recent)]:[]))
  }
  const recentTools=el('div')
  $('actions').append(recentTools,...sections.map(([name,items])=>groupTools(name,items)))
  const formats=[['Story','9:16','portrait'],['Post','1:1','square'],['Film','16:9','movie']]
  for(const [label,ratio,ico] of formats){
    const b=btn(label,()=>start(ratio),ico);b.append(el('small',ratio));$('formats').append(b)
  }
  const quick=['AutoCut','Retouch','Effects','Photo tools','Audio','Auto enhance',
    'Text','Captions','Trim video','Remove background','Overlay','Import from CapCut',
    'Speed','Transitions','Crop','Stickers','Export GIF']
  // Keep the importer element itself so the migration and busy handlers work.
  const importer=$('migrate')
  importer.addEventListener('click',()=>remember(toolsByName.get('Import from CapCut')))
  let editOffset=0
  const allTools=btn('All tools ('+(toolsByName.size+formats.length)+')',()=>{
    editOffset=scrollY
    show('lab',true)
    $('allToolsHeading').focus({preventScroll:true})
  })
  const grid=el('span',null,'tools-icon')
  grid.setAttribute('aria-hidden','true')
  for(let i=0;i<4;i++)grid.append(el('i'))
  allTools.prepend(grid)
  $('quick').replaceChildren(...quick.map(name=>name==='Import from CapCut'?importer:make(toolsByName.get(name))),allTools)
  $('closeTools').onclick=()=>{
    show('create')
    window.scrollTo(0,editOffset)
    allTools.focus({preventScroll:true})
  }
  $('lab').addEventListener('keydown',e=>{
    if(e.key==='Escape'&&$('dock').hidden)$('closeTools').click()
  })

  let active='For you'
  let saved=savedLayouts()
  const categories=[...new Set(['Saved','For you','Split screen','Favorites',...catalogue.map(t=>t.category)])]
  $('layoutImport').onclick=()=>chooseLayoutFile(choose,()=>reset('Saved'))
  const topics=categories.map(name=>btn(name,()=>{active=name;filter()}))
  const selectFilter=(label,values)=>{
    const select=el('select')
    select.setAttribute('aria-label',label)
    select.append(new Option(label,''))
    for(const value of values)select.append(new Option(value,value))
    select.onchange=()=>filter()
    $('filters').append(select)
    return select
  }
  const ratio=selectFilter('Ratio',new Set(catalogue.map(t=>t.ratio)))
  const look=selectFilter('Look',Object.keys(looks))
  $('query').onkeydown=event=>{
    if(event.key==='Enter'&&!event.isComposing){
      event.preventDefault()
      $('gallery').querySelector('button')?.focus()
    }
  }
  $('topics').append(...topics)
  const gallery=$('gallery')
  const more=btn('Show more',()=>{limit+=24;filter(true)},null,'more-templates')
  const result=el('p',null,'match-count')
  result.setAttribute('role','status')
  // Announce just the count, never all of the new button labels.
  gallery.removeAttribute('aria-live')
  gallery.after(result,more)
  let limit=24,activeCard,stopPreview=()=>{}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPreview()})
  const motion=matchMedia('(prefers-reduced-motion: no-preference)')
  motion.addEventListener?.('change',()=>stopPreview())
  $('sheet').addEventListener('close',()=>stopPreview())
  function preview(card,t,manual=false,onEnd=()=>{}){
    stopPreview()
    if(!card.isConnected||!card.getClientRects().length)return
    if(t.orbit){
      activeCard=card
      const cancel=orbitPreview(card,t,motion.matches)
      stopPreview=()=>{cancel();activeCard=null;onEnd();stopPreview=()=>{}}
      return
    }
    if(!motion.matches)return
    const pics=[...card.querySelectorAll(t.grid?'img':':scope > img')]
    if(!pics.length)return
    activeCard=card
    const label=card.querySelector('.cover-title')
    let frame=0,timer,release=()=>{}
    const step=()=>{
      if(!card.isConnected||!card.getClientRects().length||frame>=(t.grid?1:manual?t.art.length:Math.min(t.art.length,6))){
        stopPreview();return
      }
      release()
      if(!t.grid)showScene(pics[0],takes(t)[frame],t.art[frame])
      const change=t.cuts?.[frame-1]
      if(label){
        const text=frame?(change?.text??(frame===t.art.length-1?t.closing:null)):t.title
        label.hidden=!text
        if(text)label.textContent=text
        if(t.closing)label.style.top=(frame?80:t.y)+'%'
      }
      const seconds=t.durations?.[frame]??t.seconds
      const ms=manual?Math.max(120,seconds*1000):t.grid||t.art.length===1?2000:Math.min(740,Math.max(380,seconds*310))
      // Use one decoder for normal previews. Even a nine-pane contact
      // sheet needs just one visible moving pane while browsing on a phone.
      const index=takes(t)[frame]
      release=playTake(pics[0].parentElement,index,{rate:Math.min(1,5/seconds)})
      if(!frame&&label){
        const entrance={
          Lift:{opacity:0,transform:'translateY(90%)'},
          Pop:{opacity:0,transform:'translateY(-50%) scale(.64)'},
          Reveal:{clipPath:'inset(0 100% 0 0)'}
        }[t.entrance]
        if(entrance)label.animate?.([entrance,{}],{duration:Math.min(300,ms/2),easing:'ease-out'})
      }
      // Pan only within the zoom margin, keeping adjacent shots out of view.
      const zoom=Math.max(1,Math.min(1.35,(change?.zoom??t.zoom??100)/100))
      const pan=(frame%2?-1:1)*(t.pan||0)
      const offset=Math.sign(pan)*Math.min(Math.abs(pan)/100,(zoom-1)/2)*card.clientWidth
      pics.forEach(pic=>{
        const key=(shift,scale)=>({transform:'translateX('+shift+'px) '+pic.style.transform+' scale('+scale+')'})
        pic.animate?.([key(0,1),key(offset,zoom)],{duration:ms,easing:frame%2?'ease-out':'ease-in-out'})
      })
      frame++
      timer=setTimeout(step,ms)
    }
    stopPreview=()=>{
      clearTimeout(timer)
      release()
      if(!t.grid)showScene(pics[0],takes(t)[0],t.art[0])
      if(label){
        label.textContent=t.title
        if(t.closing)label.style.top=t.y+'%'
        label.hidden=false
        for(const a of label.getAnimations?.()||[])a.cancel()
      }
      for(const pic of pics)for(const a of pic.getAnimations?.()||[])a.cancel()
      activeCard=null
      onEnd()
      stopPreview=()=>{}
    }
    step()
  }
  function filter(extend=false){
    stopPreview()
    if(extend!==true)limit=24
    for(const b of topics)b.setAttribute('aria-pressed',b.textContent===active)
    for(const select of $('filters').querySelectorAll('select'))select.toggleAttribute('data-active',!!select.value)
    const q=$('query').value.trim().toLowerCase(),count=Number($('amount').value),time=$('times').value
    if(extend!==true)gallery.replaceChildren()
    const rows=document.createDocumentFragment(),shown=gallery.childElementCount
    const pick=shotPicker()
    let matches=0,firstNew
    results=[]
    const list=active==='Favorites'?[orbitMix,...catalogue]:[...saved,...catalogue]
    for(const t of list){
      if(active==='Favorites'?!favorites.has(t.name):active!=='For you'&&active!==t.category)continue
      if(count&&(count===10?t.art.length<10:t.art.length!==count))continue
      if(time&&(lengthOf(t)<6?'short':'long')!==time)continue
      if(ratio.value&&t.ratio!==ratio.value)continue
      if(look.value&&t.look!==look.value)continue
      if(q&&![t.name,t.category,t.look,t.ratio].join(' ').toLowerCase().includes(q))continue
      results.push(pick(t))
      if(++matches>limit||matches<=shown)continue
      const view=results.at(-1)
      const b=btn('',()=>{stopPreview();use(view)}),card=cover(view)
      firstNew??=b
      card.setAttribute('aria-hidden','true')
      b.setAttribute('aria-description',durationLabel(t))
      b.onpointerenter=e=>{if(e.pointerType!=='touch')preview(card,view)}
      b.onpointerdown=e=>{if(e.pointerType==='touch')preview(card,view)}
      b.onfocus=()=>{if(b.matches(':focus-visible'))preview(card,view)}
      b.onpointerleave=b.onblur=()=>{if(activeCard===card)stopPreview()}
      const details=el('small',t.category+' · '+nClips(t)+' · '+t.ratio)
      details.prepend(icon(t.grid?'overlay':'edit'))
      b.append(card,el('strong',t.name),details)
      rows.append(b)
    }
    gallery.append(rows)
    result.textContent=matches===1?'1 template':matches+' templates'
    more.hidden=matches<=limit
    if(extend===true)firstNew?.focus()
    if(!gallery.children.length){
      const empty=el('div',null,'empty-templates')
      const noSaved=active==='Saved'&&!saved.length
      empty.append(el('p',noSaved?'Import a CapCut layout to save it on this device.':'No templates match these filters.'),
        btn(noSaved?'Browse all templates':'Clear filters',()=>{reset();$('query').focus()}))
      gallery.append(empty)
    }
  }
  function reset(topic='For you'){
    saved=savedLayouts()
    for(const id of ['amount','times','query'])$(id).value=''
    ratio.value=look.value=''
    active=topic
    $('topics').scrollLeft=$('filters').scrollLeft=0
    filter()
  }
  $('query').oninput=filter
  $('times').onchange=$('amount').onchange=filter
  $('clearFilters').onclick=()=>reset()
  return {render(cards){
    if(shared.startsWith('#template=')){
      const name=new URLSearchParams(shared.slice(1)).get('template')
      shared=''
      const chosen=[orbitMix,...catalogue].find(t=>t.name===name)
      if(chosen){reset();show('templates');use(chosen)}
    }
    const recent=$('recents')
    recent.replaceChildren()
    $('myCount').textContent=cards?String(cards.length):'Unavailable'
    if(!cards)recent.append(note('Draft storage unavailable. Export before closing.'))
    else if(cards.length){
      for(const card of cards.slice(0,4)){
        const b=btn('',()=>openDraft(card.id)),p=el('img')
        p.alt='';if(card.cover)pictureSource(p,card.cover)
        const label=el('span',card.name,'recent-label')
        label.prepend(icon('edit'));b.append(p,label);recent.append(b)
      }
    }else{
      for(const t of [templates[5],templates[2],templates[1],templates[0]].map((item,i)=>reels(item,32+i))){
        const b=btn('',()=>use(t)),label=el('span',t.name.split(' ')[0],'recent-label')
        b.setAttribute('aria-label','Try '+t.name+' template')
        label.prepend(icon('play'));b.append(thumb(takes(t)[0],t.art[0]),label);recent.append(b)
      }
    }
    if(cards){
      const more=btn('',()=>show(cards.length?'library':'templates'),'arrow','all-projects')
      more.setAttribute('aria-label',cards.length?'All projects':'All templates')
      recent.append(more)
    }
  }}
}
