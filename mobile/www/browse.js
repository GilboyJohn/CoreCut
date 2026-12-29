// SPDX-License-Identifier: AGPL-3.0-or-later
import {$,icon,el,btn,open,close,note,primary,input,error} from './controls.js'
import {templates,looks} from './catalog.js'
import {editions} from './editions.js'
import {applyTemplate,lengthOf,readLayout} from './presets.js'
import {saveLayout,savedLayouts,forgetLayout} from './saved-layouts.js'
import {initHero} from './hero.js'
import {rows} from './layouts.js'

// The first square sheet has a banner above six stills. The second has
// three rows of four. Share cell coordinates across the gallery and sample.
function scene(i){
  return i<6?{file:'stories.jpg',cols:6,rows:2,x:i,y:1}:
    {file:'scenes.webp',cols:4,rows:3,x:(i-6)%4,y:Math.floor((i-6)/4)}
}
function showScene(pic,i){
  const {file,cols,rows,x,y}=scene(i)
  if(pic.getAttribute('src')!==file)pic.src=file
  pic.parentElement.className='still still-'+i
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
    const item=thumb(t.art[0])
    if(t.title)item.append(el('span',t.title,'cover-title'))
    return item
  }
  const view=el('span',null,'grid-preview')
  let i=0
  for(const n of rows(t.art.length)){
    const row=el('span')
    for(let j=0;j<n;j++)row.append(thumb(t.art[i++]))
    view.append(row)
  }
  return view
}
function thumb(i){
  const view=el('span'),pic=el('img')
  pic.alt='';pic.draggable=false;view.append(pic)
  showScene(pic,i)
  return view
}
// The contact print is only a cover. Playback and export use the actual
// sequence, in order. Simultaneous split screens always show their layout.
function cover(t){
  const card=poster(t)
  if(!t.key&&!t.grid&&t.art.length>1&&(t===templates[0]||t.art.length>=4&&t.art[0]%3===0)){
    const print=el('span',null,'contact-print')
    for(const i of t.art.slice(0,4))print.append(thumb(i))
    const words=(t.title||t.name).split(' ')
    const headline=el('span',null,'print-title')
    const end=words.pop()
    const last=end[0]+end.slice(1).toLowerCase()
    if(words.length)headline.append(el('span',words.join(' ')))
    headline.append(el('em',last))
    print.append(headline)
    card.append(print)
  }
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
  for(const item of [...templates,...editions]){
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
async function stills(t){
  const sheets=new Map()
  for(const i of t.art){
    const {file}=scene(i)
    if(sheets.has(file))continue
    const sheet=new Image()
    sheet.src=file
    await sheet.decode()
    sheets.set(file,sheet)
  }
  return Promise.all(t.art.map(async(i,j)=>{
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

export function createBrowser({library,openDraft,start,run,add,choose,tools}){
  const catalogue=browseOrder()
  const tabs=Array.from($('dock').querySelectorAll('button'))
  const show=page=>{
    stopPreview()
    if(page==='templates'&&!gallery.hasChildNodes())filter()
    for(const tab of tabs){
      const active=tab.dataset.page===page
      $(tab.dataset.page).hidden=!active
      if(active)tab.setAttribute('aria-current','page')
      else tab.removeAttribute('aria-current')
    }
    window.scrollTo(0,0)
  }
  for(const tab of tabs)tab.onclick=()=>show(tab.dataset.page)
  $('find').onclick=()=>{show('library');library.search()}
  $('photo').onclick=tools.photo
  $('myProjects').onclick=()=>{show('library');library.reset()}
  $('storage').onclick=()=>open('Local storage',note('Your drafts live in this app on this device. Clearing app data or site storage deletes them. Export a copy before you switch devices.'),
    note('Trash keeps media until you delete it permanently. Your original files stay where they are.'),primary('Done',close))

  function use(t){
    const make=async files=>{
      if(files.length!==t.art.length)throw Error('Select exactly '+nClips(t)+' for this template.')
      if(t.grid&&files.some(f=>!['image','video'].includes(f.type.split('/')[0])))throw Error('Choose videos or photos for the split screen.')
      close()
      await add(files,t.ratio,null,false,m=>applyTemplate(t,m,files))
    }
    const sample=()=>run(async()=>{
      const images=await stills(t)
      await make(images)
    })
    const select=()=>choose('video/*,image/*',t.art.length>1,make)
    const row=el('div',null,'sample-sequence')
    const teaser=poster(t)
    row.append(teaser)
    // Leave the chosen shots visible even with reduced motion.
    if(!t.grid&&t.art.length>1){
      const strip=el('span',null,'sample-strip')
      for(const i of t.art.slice(0,6))strip.append(thumb(i))
      row.append(strip)
    }
    const play=btn('Preview',()=>{
      stopPreview()
      const card=poster(t)
      const area=el('div',null,'sample-play')
      area.append(card)
      open(t.name,area,note(t.look+' · '+t.transition+' · '+t.ratio),
        primary('Use my media',select),btn('Try template',sample,'play'),btn('Back',()=>use(t)))
      requestAnimationFrame(()=>preview(card,t))
    },'play')
    const remove=()=>open('Remove this layout?',note('Projects made with it will stay in the Library.'),
      btn('Cancel',()=>use(t)),btn('Remove',()=>{
        try{forgetLayout(t.key);saved=savedLayouts();filter();close()}catch(e){error(e)}
      },null,'danger'))
    open(t.name,row,note(nClips(t)+' · '+t.ratio+' · '+durationLabel(t)+' · '+t.look),
      note(t.grid?'Choose videos or photos in reading order. The shortest video limits the trim. Sound comes from the first video. Select the clip to replace a pane.':
        'Choose media in playback order. Shorter videos keep their duration.'),
      primary('Use my media',select),btn('Try template',sample,'play'),play,
      ...(t.key?[btn('Remove layout',remove)]:[]))
    preview(teaser,t)
  }
  const montage=()=>choose('image/*,video/*',true,files=>add(files,'9:16',null,false,m=>{
    m.clips.forEach((c,i)=>{c.end=Math.min(c.end,2);c.toZoom=112;c.curve='Smooth';if(i)c.transition='Wipe'})
  }))
  $('mix').onclick=montage
  initHero({
    templates:()=>{reset();show('templates')},
    motion:()=>start(null,tools.motion),
    montage,thumb
  })
  const shortcuts=[
    ['Montage','mix',montage],['Adjust','tone',()=>start(null,tools.adjust)],
    ['Trim video','edit',()=>start(null,tools.trim,'video/*')],
    ['Photo tools','photo',$('photo').onclick],['Transform','transform',()=>start(null,tools.transform)],
    ['Filters','filter',()=>start(null,tools.filter)],['Motion','motion',()=>start(null,tools.motion)],
    ['Captions','title',()=>start(null,tools.captions)],['Transitions','transition',()=>start(null,tools.transitions)],
    ['Audio','audio',()=>start(null,tools.sound)],['Overlay','overlay',()=>start(null,tools.overlay)],
    ['Speed','speed',()=>start(null,tools.speed,'video/*')],['Stickers','sticker',()=>start(null,tools.stickers)],
    ['Text','text',()=>start(null,tools.labels)],['Auto enhance','wand',()=>start(null,tools.enhance)],
    ['Crop','crop',()=>start(null,tools.crop)],
    ['Retouch','person',()=>start(null,tools.retouch)],
    ['Remove background','frame',()=>start(null,tools.keyColor)],
    ['Effects','fx',()=>start(null,tools.effects)],
    ['Export GIF','movie',()=>start(null,tools.exportSettings)],
  ]
  const make=([name,ico,action])=>btn(name,action,ico)
  $('quick').prepend(...shortcuts.slice(0,8).map(make))
  $('quick').append(...shortcuts.slice(8).map(make))
  $('quick').append(btn('All tools',()=>show('lab'),'orbit'))
  $('actions').append(...shortcuts.map(make),btn('Import from CapCut',()=>$('migrate').click(),'import'))
  for(const [label,ratio,ico] of [['Story','9:16','portrait'],['Post','1:1','square'],['Film','16:9','movie']]){
    const b=btn(label,()=>start(ratio),ico);b.append(el('small',ratio));$('formats').append(b)
  }

  let active='For you'
  let saved=savedLayouts()
  const categories=[...new Set(['Saved','For you','Split screen',...catalogue.map(t=>t.category)])]
  $('layoutImport').onclick=()=>choose('.json,application/json,text/plain',false,async files=>{
    const file=files[0]
    if(file.size>12*1024**2)throw Error('Choose a preset under 12 MB.')
    const layout=readLayout(await file.text())
    const [label,name]=input('Template name','My layout')
    open('Save a CapCut layout',note(nClips(layout)+' · '+layout.ratio+' · '+durationLabel(layout)+' · '+layout.labels.length+' text slots'),
      note('Only timing, framing format and text positions stay on this device. Replace the words and media yourself. Stickers, masks, audio, fonts, animation and effects are omitted.'),
      label,primary('Save layout',()=>{
        try{saveLayout(layout,name.value);saved=savedLayouts();close();reset('Saved')}
        catch(e){error(e)}
      }))
    name.select()
  })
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
  function preview(card,t){
    stopPreview()
    if(!motion.matches||!card.isConnected||!card.getClientRects().length)return
    const pics=[...card.querySelectorAll(t.grid?'img':':scope > img')]
    if(!pics.length)return
    activeCard=card
    const print=card.querySelector('.contact-print')
    if(print)print.hidden=true
    const label=card.querySelector('.cover-title')
    let frame=0,timer
    const step=()=>{
      if(!card.isConnected||!card.getClientRects().length||frame>=Math.min(t.grid?1:t.art.length,6)){
        stopPreview();return
      }
      if(!t.grid)showScene(pics[0],t.art[frame])
      if(label)label.hidden=frame>0
      const seconds=t.durations?.[frame]??t.seconds
      const ms=t.grid||t.art.length===1?2000:Math.min(740,Math.max(380,seconds*310))
      if(!frame&&label){
        const entrance={
          Lift:{opacity:0,transform:'translateY(90%)'},
          Pop:{opacity:0,transform:'translateY(-50%) scale(.64)'},
          Reveal:{clipPath:'inset(0 100% 0 0)'}
        }[t.entrance]
        if(entrance)label.animate?.([entrance,{}],{duration:Math.min(300,ms/2),easing:'ease-out'})
      }
      // Pan only within the zoom margin, keeping adjacent shots out of view.
      const zoom=Math.max(1,Math.min(1.35,(t.zoom||100)/100))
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
      if(!t.grid)showScene(pics[0],t.art[0])
      if(label){
        label.hidden=false
        for(const a of label.getAnimations?.()||[])a.cancel()
      }
      if(print)print.hidden=false
      for(const pic of pics)for(const a of pic.getAnimations?.()||[])a.cancel()
      activeCard=null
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
    let matches=0,firstNew
    for(const t of [...saved,...catalogue]){
      if(active!=='For you'&&active!==t.category)continue
      if(count&&(count===10?t.art.length<10:t.art.length!==count))continue
      if(time&&(lengthOf(t)<6?'short':'long')!==time)continue
      if(ratio.value&&t.ratio!==ratio.value)continue
      if(look.value&&t.look!==look.value)continue
      if(q&&![t.name,t.category,t.look,t.ratio].join(' ').toLowerCase().includes(q))continue
      if(++matches>limit||matches<=shown)continue
      const b=btn('',()=>{stopPreview();use(t)}),card=cover(t)
      firstNew??=b
      card.setAttribute('aria-hidden','true')
      b.setAttribute('aria-description',durationLabel(t))
      b.onpointerenter=e=>{if(e.pointerType!=='touch')preview(card,t)}
      b.onpointerdown=e=>{if(e.pointerType==='touch')preview(card,t)}
      b.onfocus=()=>{if(b.matches(':focus-visible'))preview(card,t)}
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
    const recent=$('recents')
    recent.replaceChildren()
    $('myCount').textContent=cards?String(cards.length):'Unavailable'
    if(!cards)recent.append(note('Draft storage unavailable. Export before closing.'))
    else if(cards.length){
      for(const card of cards.slice(0,4)){
        const b=btn('',()=>openDraft(card.id)),p=el('img')
        p.alt='';p.src=card.cover
        const label=el('span',card.name,'recent-label')
        label.prepend(icon('edit'));b.append(p,label);recent.append(b)
      }
    }else{
      for(const t of [templates[5],templates[2],templates[1],templates[0]]){
        const b=btn('',()=>use(t)),label=el('span',t.name.split(' ')[0],'recent-label')
        b.setAttribute('aria-label','Try '+t.name+' template')
        label.prepend(icon('play'));b.append(thumb(t.art[0]),label);recent.append(b)
      }
    }
    if(cards){
      const more=btn('',()=>show(cards.length?'library':'templates'),'arrow','all-projects')
      more.setAttribute('aria-label',cards.length?'All projects':'All templates')
      recent.append(more)
    }
  }}
}
