// SPDX-License-Identifier: AGPL-3.0-or-later
import {$,icon,el,btn,open,close,note,primary,input,error} from './controls.js'
import {templates,looks} from './catalog.js'
import {applyTemplate,lengthOf,readLayout} from './presets.js'
import {saveLayout,savedLayouts,forgetLayout} from './saved-layouts.js'
import {rows} from './layouts.js'

// Contact sheet: one landscape banner, then six portrait stills.
// Templates use normal clips. Users can adjust every setting after creation.
const nClips=t=>t.grid?t.art.length+' panes':t.art.length===1?'1 clip':t.art.length+' clips'
const durationLabel=t=>Number(lengthOf(t).toFixed(2))+'s'
function poster(t){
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
  const view=el('span',null,'still still-'+i),pic=el('img')
  pic.src='stories.jpg';pic.alt='';pic.draggable=false;view.append(pic)
  return view
}
async function stills(t){
  const sheet=new Image()
  sheet.src='stories.jpg'
  await sheet.decode()
  const w=sheet.naturalWidth/6,h=sheet.naturalHeight/2
  return Promise.all(t.art.map(async(i,j)=>{
    const c=el('canvas')
    c.width=Math.floor(w)-6;c.height=Math.floor(h)-6
    c.getContext('2d').drawImage(sheet,i*w+3,h+3,c.width,c.height,0,0,c.width,c.height)
    const data=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.94))
    if(!data)throw Error('Could not prepare the sample. Try your own media.')
    return new File([data],'scene-'+(j+1)+'.jpg',{type:data.type})
  }))
}

export function createBrowser({library,openDraft,start,run,add,choose,tools}){
  const tabs=Array.from($('dock').querySelectorAll('button'))
  const show=page=>{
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
  $('photo').onclick=()=>start('1:1',tools.adjust,'image/*')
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
    if(t.grid)row.append(poster(t))
    else for(const i of t.art)row.append(thumb(i))
    const play=btn('Preview',()=>{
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
  }
  const montage=()=>choose('image/*,video/*',true,files=>add(files,'9:16',null,false,m=>{
    m.clips.forEach((c,i)=>{c.end=Math.min(c.end,2);c.toZoom=112;c.curve='Smooth';if(i)c.transition='Wipe'})
  }))
  $('mix').onclick=montage
  const shortcuts=[
    ['Montage','mix',montage],['Adjust','tone',()=>start(null,tools.adjust)],
    ['Trim video','edit',()=>start(null,tools.trim,'video/*')],
    ['Photo tools','photo',$('photo').onclick],['Transform','crop',()=>start(null,tools.transform)],
    ['Filters','wand',()=>start(null,tools.filter)],['Motion','motion',()=>start(null,tools.motion)],
    ['Captions','title',()=>start(null,tools.captions)],['Transitions','transition',()=>start(null,tools.transitions)],
    ['Audio','audio',()=>start(null,tools.sound)],['Overlay','overlay',()=>start(null,tools.overlay)],
    ['Speed','speed',()=>start(null,tools.speed,'video/*')],['Stickers','sticker',()=>start(null,tools.stickers)],
    ['Text','text',()=>start(null,tools.labels)],['Auto enhance','wand',()=>start(null,tools.enhance)],
    ['Crop','crop',()=>start(null,tools.crop)],
    ['Retouch','photo',()=>start(null,tools.retouch)],
    ['Remove background','crop',()=>start(null,tools.keyColor)],
    ['Effects','wand',()=>start(null,tools.effects)],
    ['Export GIF','movie',()=>start(null,tools.exportSettings)],
  ]
  const make=([name,ico,action])=>btn(name,action,ico)
  $('quick').prepend(...shortcuts.slice(0,8).map(make))
  $('quick').append(...shortcuts.slice(8,11).map(make))
  $('quick').append(btn('All tools',()=>show('lab'),'orbit'))
  $('actions').append(...shortcuts.map(make),btn('Import from CapCut',()=>$('migrate').click(),'import'))
  for(const [label,ratio,ico] of [['Story','9:16','portrait'],['Post','1:1','square'],['Film','16:9','movie']]){
    const b=btn(label,()=>start(ratio),ico);b.append(el('small',ratio));$('formats').append(b)
  }

  let active='For you'
  let saved=savedLayouts()
  const categories=[...new Set(['For you','Split screen','Saved',...templates.map(t=>t.category)])]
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
  $('topics').append(...topics)
  const gallery=$('gallery')
  const more=btn('Show more',()=>{limit+=24;filter(true)},null,'more-templates')
  const result=el('p',null,'match-count')
  result.setAttribute('role','status')
  gallery.before(result)
  gallery.after(more)
  let limit=24,stopPreview=()=>{}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPreview()})
  function preview(card,t){
    stopPreview()
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const pics=[...card.querySelectorAll('img')]
    if(!pics.length)return
    const label=card.querySelector('.cover-title')
    const first=pics[0].parentElement
    const original=first.className
    let frame=0,timer
    const step=()=>{
      if(!card.isConnected||!card.getClientRects().length||frame>=Math.min(t.grid?1:t.art.length,6)){
        stopPreview();return
      }
      if(!t.grid)first.className='still still-'+t.art[frame]
      if(label)label.hidden=frame>0
      const ms=t.grid||t.art.length===1?2000:Math.min(740,Math.max(380,t.seconds*310))
      // The image is a six-column contact sheet. Scale about the current
      // shot, keeping the adjacent columns outside the clipped frame.
      pics.forEach((pic,index)=>{
        const x=((t.art[t.grid?index:frame]+.5)*100/6)+'%'
        const zoom=Math.max(1,Math.min(1.25,(t.zoom||100)/100))
        const key=scale=>({transformOrigin:x+' 75%',transform:'translate(-50%,-75%) scale('+scale+')'})
        pic.animate?.([key(1),key(zoom)],{duration:ms})
      })
      frame++
      timer=setTimeout(step,ms)
    }
    stopPreview=()=>{
      clearTimeout(timer)
      first.className=original
      if(label)label.hidden=false
      for(const pic of pics)for(const a of pic.getAnimations?.()||[])a.cancel()
      stopPreview=()=>{}
    }
    step()
  }
  function filter(extend=false){
    stopPreview()
    if(extend!==true)limit=24
    for(const b of topics)b.setAttribute('aria-pressed',b.textContent===active)
    const q=$('query').value.trim().toLowerCase(),count=Number($('amount').value),time=$('times').value
    if(extend!==true)gallery.replaceChildren()
    let matches=0,firstNew
    for(const t of [...saved,...templates]){
      if(active!=='For you'&&active!==t.category)continue
      if(count&&(count===10?t.art.length<10:t.art.length!==count))continue
      if(time&&(lengthOf(t)<6?'short':'long')!==time)continue
      if(q&&![t.name,t.category,t.look,t.ratio].join(' ').toLowerCase().includes(q))continue
      if(++matches>limit||matches<=gallery.childElementCount)continue
      const b=btn('',()=>{stopPreview();use(t)}),card=poster(t)
      firstNew??=b
      const [light,contrast,sat,gray,sepia]=looks[t.look]||looks.Original
      for(const img of card.querySelectorAll('img')){
        img.style.filter='brightness('+light+'%) contrast('+contrast+'%) saturate('+(t.sat??sat)+'%) grayscale('+gray+'%) sepia('+sepia+'%)'
      }
      const title=card.querySelector('.cover-title')
      if(title){title.style.top=t.y+'%';title.style.fontFamily=t.font}
      b.onpointerenter=e=>{if(e.pointerType!=='touch')preview(card,t)}
      b.onpointerdown=e=>{if(e.pointerType==='touch')preview(card,t)}
      b.onfocus=()=>{if(b.matches(':focus-visible'))preview(card,t)}
      b.onpointerleave=b.onblur=()=>stopPreview()
      const stamp=el('span',durationLabel(t),'sample-time')
      stamp.prepend(icon('play'));card.append(stamp)
      b.append(card,el('strong',t.name),el('small',t.category+' · '+nClips(t)+' · '+t.ratio))
      gallery.append(b)
    }
    result.textContent=matches===1?'1 template':matches+' templates'
    more.hidden=matches<=limit
    if(extend===true)firstNew?.focus()
    if(!gallery.children.length)gallery.append(el('p',active==='Saved'&&!saved.length?'Import a readable CapCut preset JSON to save its layout here.':'No templates found.'),btn('Clear filters',()=>reset()))
  }
  function reset(topic='For you'){
    for(const id of ['amount','times','query'])$(id).value=''
    active=topic;filter()
  }
  $('query').oninput=filter
  $('times').onchange=$('amount').onchange=filter
  $('clearFilters').onclick=()=>reset()
  filter()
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
