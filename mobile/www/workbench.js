// SPDX-License-Identifier: AGPL-3.0-or-later
// A pointer-friendly view of the existing local editor, with a single project,
// history, storage and renderer across both layouts.
import {pictureSource,sheetCover} from './loading.js'
import {$,btn,el,icon,toast,open,close,primary,note,group,sheet} from './controls.js'
import {reels,takes,playTake,shotPicker} from './footage.js'
import {looks as grades,templates} from './catalog.js'
import {editions} from './editions.js'
import {storyboards} from './storyboards.js'
import {lengthOf} from './presets.js'
import {chooseLayoutFile} from './browse.js'
import {savedLayouts,forgetLayout} from './saved-layouts.js'
import {editorEffects as effects,editorTransitions as transitions} from './motion-palette.js'
import {clamp,clock,length,ease,total} from './timeline.js'
import {mountStrip} from './timeline-strip.js'
import {textShelf,captionShelf,transcriptShelf} from './words-shelf.js'
import {visualShelf,visualGrade,visualFilters} from './visual-shelf.js'
import {audioShelf} from './sound-rail.js'
import {brandShelf} from './brand-rail.js'
import {elementShelf} from './material-shelf.js'

const fullShelf=[...storyboards,...templates,...editions].map(reels)
const sections=[
  ['Media','up'],['Templates','templates'],['Elements','sticker'],['Audio','audio'],
  ['Text','text'],['Captions','title'],['Transcript','edit'],['Effects','fx'],
  ['Transitions','transition'],['Filters','filter'],['Brand kit','folder']
]
const themes=['Light','Dark','System']
const root=document.documentElement
const byId=id=>()=>$(id).click()
const preferencePrefix='corecut.web:'+new URL('./',location.href).pathname+':'
function remember(key,value){
  try{localStorage.setItem(preferencePrefix+key,value)}catch{toast('This preference will last until you close the tab.')}
}
function read(key,fallback){
  try{return localStorage.getItem(preferencePrefix+key)??fallback}catch{return fallback}
}
function box(cls,...nodes){
  const node=el('div',null,cls)
  node.append(...nodes)
  return node
}
function action(label,id,fn){
  const button=btn('',fn,id,'wb-icon')
  button.title=label
  button.setAttribute('aria-label',label)
  return button
}
function art(i){
  const frame=el('span',null,'wb-art'),image=el('span')
  frame.append(image)
  const n=i%48
  frame.dataset.take=n
  image.style.aspectRatio='4 / 3'
  sheetCover(frame,'scenes.webp')
  image.style.backgroundImage='url(scenes.webp)'
  image.style.backgroundSize='800% 600%'
  image.style.backgroundPosition=(n%8)*100/7+'% '+Math.floor(n/8)*20+'%'
  return frame
}
function card(name,pic,fn,sub){
  const b=btn('',fn,null,'wb-card')
  b.title=name
  b.append(pic,el('b',name))
  if(sub)b.append(el('small',sub))
  return b
}
function picture(url){
  const img=el('img',null,'wb-art')
  img.alt=''
  if(url)pictureSource(img,url)
  return img
}
function search(name,render){
  const field=el('input')
  field.type='search'
  field.placeholder='Search '+name.toLowerCase()
  field.setAttribute('aria-label',field.placeholder)
  field.addEventListener('input',()=>render(field.value.toLowerCase().trim()))
  return box('wb-search',icon('find'),field)
}
function grade(name){
  const [light,contrast,sat,gray,sepia]=grades[name]
  return {light,contrast,sat,gray,sepia,blur:0}
}
// Keep the name collected when the export panel opened, even after a resize.
// The encoder's actual output format always determines the final extension.
function exportName(value,ext){
  if(typeof value!=='string'||!['mp4','gif','webm','png'].includes(ext))return
  const stem=value.trim().replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'-')
    .replace(/[. ]+$/,'').replace(/(?:\.(?:mp4|webm|gif|png))+$/i,'').replace(/[. ]+$/,'')
  if(!stem||/^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[\d¹²³]) *(?:\.|$)/i.test(stem))return
  return stem+'.'+ext
}
// A shorter timeline can hide old captions. Keep the originals for Undo, but
// never put hidden text or out-of-range times into the downloadable file.
function transcript(m){
  const end=total(m.clips)
  return m.titles.flatMap((cue,index)=>{
    if(!cue.caption)return []
    const start=Math.round(Math.max(0,cue.start)*1000)
    const stop=Math.round(Math.min(end,cue.end)*1000)
    if(!(stop>start)||!cue.value.trim())return []
    return [{cue,index,start,stop}]
  }).sort((a,b)=>a.start-b.start)
}
function srtTime(n){
  const pad=(v,l=2)=>String(v).padStart(l,'0')
  return pad(Math.floor(n/3600000))+':'+pad(Math.floor(n/60000)%60)+':'+pad(Math.floor(n/1000)%60)+','+pad(n%1000,3)
}

export function workbench(api){
  const {model,clip,index,media,run,halt,change,seek,offset,tools}=api
  const editor=$('editor'),home=$('home'),dock=$('dock'),stage=editor.querySelector('.stage')
  const wide=matchMedia('(min-width: 960px) and (min-height: 560px) and (any-pointer: fine)')
  const dark=matchMedia('(prefers-color-scheme: dark)')
  let theme=read('theme','Light'),panel='Media',cards=[],ratio,scale=1
  const audioState={kind:'music',q:'',category:'',order:'Recommended',limit:12,saved:false}
  let library
  function resetLibrary(){
    library?.stop()
    library?.dispose?.()
    library=null
  }
  if(!themes.includes(theme))theme='Light'
  const active=()=>root.classList.contains('wide')&&!!model()&&!editor.matches('.photo-mode,.remixing,.reviewing,.expanded')&&$('portraitTools').hidden
  const shell=el('div',null,'wb-shell wb-only')
  const rail=el('nav',null,'wb-rail')
  rail.setAttribute('aria-label','Project tools')
  const shelf=el('aside',null,'wb-shelf')
  shelf.setAttribute('aria-label','Tool settings')
  const shelfHead=el('h2'),content=box('wb-content')
  const collapse=action('Hide side panel','back',()=>togglePanel(shell.classList.contains('folded')))
  function togglePanel(show){
    if(!show){restoreLook();library?.stop()}
    shell.classList.toggle('folded',!show)
    editor.classList.toggle('wb-folded',!show)
    blank.classList.toggle('wb-folded',!show)
    collapse.setAttribute('aria-expanded',String(show))
    collapse.title=show?'Hide side panel':'Show side panel'
    collapse.setAttribute('aria-label',collapse.title)
  }
  const tabs=sections.map(([label,key])=>{
    const b=btn(label,()=>select(label),key)
    b.title=label
    rail.append(b)
    return b
  })
  shelf.append(shelfHead,content)
  shell.append(rail,shelf,collapse)
  editor.append(shell)

  function applyTheme(){
    const night=theme==='Dark'||theme==='System'&&dark.matches
    root.classList.toggle('wb-dark',night)
    document.querySelector('meta[name="theme-color"]').content=root.classList.contains('wide')?
      (night?'#111214':'#ffffff'):model()?'#141414':'#ffffff'
    for(const b of document.querySelectorAll('.wb-theme')){
      b.title='Theme · '+theme
      b.setAttribute('aria-label','Theme · '+theme)
    }
  }
  function themeDialog(){
    halt()
    const buttons=themes.map(label=>btn(label,()=>{
      theme=label;remember('theme',label);applyTheme();close()
    }))
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(themes[i]===theme)))
    open('Appearance',group(...buttons),note('This preference is saved in this browser.'))
  }
  function themeButton(){
    const b=action('Theme','tone',themeDialog)
    b.classList.add('wb-theme')
    return b
  }
  dark.addEventListener('change',applyTheme)
  const mark=el('img')
  mark.src='small.png';mark.alt=''
  const go=page=>()=>dock.querySelector('[data-page="'+page+'"]').click()
  const logo=btn('CoreCut',go('create'),null,'wb-logo wb-only')
  logo.prepend(mark)
  const newButton=btn('New project',()=>{if(!model()){go('create')();empty()}},'plus','wb-only wb-new')
  dock.prepend(logo,newButton)
  const dashboard=box('wb-home wb-only')
  const launch=el('div',null,'wb-launch')
  const projects=box('wb-projects')
  const createButton=btn('Create new',()=>empty(),'plus','wb-create')
  const homeHeader=box('wb-home-header',el('h1','Video editor'),btn('Import from CapCut',byId('migrate'),'import'),themeButton())
  const sample=btn('',byId('demo'),null,'wb-sample')
  sample.append(picture('sample.jpg'),el('strong','Try a sample'),icon('play'))
  launch.append(createButton,sample)
  const jump=box('wb-jump')
  const begin=tool=>()=>api.choose('video/*,image/*',true,files=>api.create(files,undefined,tool))
  const shortcuts=[
    ['Edit photo',7,byId('photo')],['Templates',4,go('templates')],['Auto captions',10,begin(tools.auto)],
    ['Remove background',0,begin(tools.cutout)],['Video effects',9,begin(tools.effects)],
    ['Text & titles',1,begin(tools.text)],['Color filters',2,begin(tools.filters)],
    ['Audio',13,begin(tools.audio)]
  ]
  const summary=['Crop, adjust and retouch','Start with a ready-made layout','Turn speech into timed text','Select a subject or a color','Style individual clips','Add a title to your video','Find a look for your footage','Mix a local soundtrack']
  shortcuts.forEach(([name,n,fn],i)=>jump.append(card(name,art(n),fn,summary[i])))
  const recentHead=box('wb-head',el('h2','Recent projects'),btn('Library',go('library'),'folder'))
  dashboard.append(homeHeader,launch,box('wb-head',el('h2','Start with a tool'),btn('All tools',go('lab'),'arrow')),jump,
    recentHead,projects)
  $('create').append(dashboard)
  const safety=btn('Restore backup',byId('restoreProject'),'up','wb-only wb-restore')
  dock.append(safety)
  function recent(items){
    cards=items
    projects.replaceChildren()
    projects.hidden=recentHead.hidden=!!items&&api.hideRecents()
    if(projects.hidden)return
    if(!items)return projects.append(note('Storage unavailable. Export your work before closing.'))
    if(!items.length)return projects.append(btn('Choose footage to start a project',begin(),'up','wb-first'))
    for(const item of cards.slice(0,12)){
      projects.append(card(item.name,picture(item.cover),()=>api.load(item.id),new Date(item.time).toLocaleDateString()))
    }
  }
  const blank=el('dialog',null,'wb-blank')
  blank.setAttribute('aria-label','New project')
  const blankRatio=el('select')
  blankRatio.setAttribute('aria-label','New project aspect ratio')
  for(const value of ['Original','16:9','9:16','1:1','4:5','4:3','3:4','2:1'])blankRatio.append(el('option',value))
  blankRatio.onchange=()=>{ratio=blankRatio.selectedIndex?blankRatio.value:null}
  const back=()=>blank.close()
  const upload=()=>api.choose('video/*,image/*',true,files=>loadFiles(files))
  const sampleStart=()=>{back();$('demo').click()}
  const drop=btn('Click to upload',upload,'plus','wb-drop')
  drop.append(el('small','Or drag and drop a file here'))
  const dropMethods=box('wb-methods',btn('Try a sample',sampleStart,'play'),
    btn('Restore backup',()=>{back();$('restoreProject').click()},'folder'))
  const backHome=btn('CoreCut',back,null,'wb-logo')
  backHome.prepend(mark.cloneNode())
  const emptyTitle=box('wb-blank-title',backHome,el('h2','New project'),btn('Projects',back,'folder'),themeButton())
  const blankTime=box('wb-empty-bar',icon('play'),el('span','00:00:00   |   00:00:00'))
  const ticks=box('wb-steps',...['00:00','00:30','01:00','01:30'].map(t=>el('span',t)))
  blank.append(emptyTitle,box('wb-empty',blankRatio,drop,dropMethods),box('wb-empty-timeline',blankTime,ticks,
    btn('Drag and drop media here',upload,'movie','wb-empty-track')))
  document.body.append(blank)
  blank.addEventListener('close',()=>{if(!blank.open){editor.append(shell);if(!model())select('Media')}})
  // The mobile Settings panel can change while the wide dashboard is hidden.
  function visibility(){
    recent(cards)
    if(!model()&&panel==='Media')refresh()
  }
  new MutationObserver(visibility).observe($('recents'),{attributes:true,attributeFilter:['class']})
  window.addEventListener('storage',e=>{
    if(e.key===null||e.key.endsWith(':recents'))visibility()
  })
  function empty(){
    if(api.busy()||model()||blank.open)return
    blankRatio.value=api.defaultRatio()||'Original'
    ratio=undefined
    blank.append(shell)
    select('Media')
    blank.showModal()
    drop.focus()
  }
  async function loadFiles(files,after){
    if(!files.length)return
    if(model())return api.add(files)
    const useRatio=blank.open?ratio:undefined
    if(blank.open)back()
    await api.create(files,useRatio,after)
  }
  // With multiple files the picker returns before the order is confirmed.
  // Use the same post-creation callback as the dashboard shortcuts.
  function chooseFor(name){
    return fn=>()=>api.choose('video/*,image/*',true,files=>loadFiles(files,()=>{
      select(name)
      return fn()
    }))
  }
  for(const event of ['dragover','dragleave','drop'])window.addEventListener(event,e=>{
    if(!root.classList.contains('wide')||!e.dataTransfer?.types.includes('Files'))return
    e.preventDefault()
    root.classList.toggle('wb-dropping',event==='dragover')
    if(event!=='drop'||gesture||api.busy()||document.querySelector('dialog[open]:not(.wb-blank)')||model()&&!active())return
    const files=Array.from(e.dataTransfer.files)
    if(files.length===1&&model()&&files[0].type.startsWith('audio/'))return api.soundFile(files[0])
    halt()
    run(()=>loadFiles(files),'IMPORT')
  })

  function select(name){
    panel=name
    togglePanel(true)
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(sections[i][0]===name)))
    refresh()
    content.scrollTop=0
  }
  function invoke(fn){
    return ()=>{halt();fn()}
  }
  function set(patch){
    change(()=>Object.assign(clip(),patch))
  }
  function list(label,items,make,terms=x=>x){
    const grid=box('wb-grid')
    const more=btn('Show more',()=>paint(limit+24),null,'wb-more')
    let visible=items,limit=0
    function paint(max){
      for(const x of visible.slice(limit,max))grid.append(make(x))
      limit=max
      if(!visible.length)grid.append(note('No matches. Try another search.'))
      more.hidden=visible.length<=max
    }
    const field=search(label,q=>{
      visible=items.filter(x=>terms(x).toLowerCase().includes(q))
      grid.replaceChildren();limit=0;paint(24)
    })
    paint(24)
    content.append(field,grid,more)
  }
  // Paint a temporary look only while playback is paused. Discarding a
  // preview never edits the project or writes an undo or storage entry.
  let hovering
  function restoreLook(){
    if(!hovering)return
    hovering=null
    if(active()&&!media.running()&&!api.busy())media.paint(model(),api.time())
  }
  function previewLook(tile,values){
    function paint(){
      if(!active()||api.busy()||media.running()||gesture||sheet.open)return
      const m=model(),clips=m.clips.slice()
      clips[index()]={...clip(),...values}
      hovering=tile
      media.paint({...m,clips},api.time())
    }
    const clear=()=>{if(hovering===tile)restoreLook()}
    // Relayout can fire mouseenter on a stationary cursor when search
    // results change. Wait for an intentional gesture before previewing.
    tile.onpointermove=e=>{if(e.pointerType!=='touch'&&hovering!==tile)paint()}
    tile.onfocus=paint
    tile.onmouseleave=tile.onblur=clear
    return tile
  }
  function styleValues(t,c){
    return {...grade(t.look),sat:t.sat??grades[t.look][2],toZoom:t.zoom,transition:t.transition,
      curve:'Smooth',toX:t.pan??c.x,curveStart:0,curveEnd:1,...(t.effect?{effect:t.effect,strength:66}:{})}
  }
  function collections(label,items,key,make,terms=x=>x){
    // Only local catalogue keys belong in preferences. Never store filenames or project data here.
    const storage='favorites.'+label.toLowerCase()
    const keyOf=item=>typeof item==='string'?item:item.key??(item.category||item.group)+'/'+item.name
    const favorites=new Set()
    const allowed=new Set(items.map(keyOf))
    try{
      const saved=JSON.parse(read(storage,'[]'))
      if(Array.isArray(saved))for(const id of saved)if(allowed.has(id))favorites.add(id)
    }catch{}
    let onlySaved=false
    const filter=action('Show favorite '+label.toLowerCase(),'heart',()=>{
      onlySaved=!onlySaved;focus='';render()
    })
    function entry(item){
      const card=make(item),id=keyOf(item)
      const save=action('Favorite '+card.title,'heart',()=>{
        if(favorites.has(id))favorites.delete(id)
        else favorites.add(id)
        remember(storage,JSON.stringify([...favorites]))
        if(onlySaved){
          render()
          filter.focus()
        }else save.setAttribute('aria-pressed',String(favorites.has(id)))
      })
      save.setAttribute('aria-pressed',String(favorites.has(id)))
      return box('wb-choice',card,save)
    }
    const groups=new Map()
    for(const item of items){
      const group=key(item)
      if(!groups.has(group))groups.set(group,[])
      groups.get(group).push(item)
    }
    let focus='',query=''
    const rows=box('wb-categories')
    function render(){
      restoreLook()
      rows.replaceChildren()
      filter.setAttribute('aria-pressed',String(onlySaved))
      const pickShot=shotPicker()
      const selected=onlySaved?[['Favorites',items.filter(v=>favorites.has(keyOf(v)))]]:groups
      for(const [name,values] of selected){
        if(focus&&focus!==name)continue
        const matches=values.filter(item=>!query||(name+' '+terms(item)).toLowerCase().includes(query))
        if(!matches.length)continue
        const title=el('h3',name)
        const reveal=btn(focus?'All categories':'View all',()=>{
          focus=focus?'':name;render();content.scrollTop=0
          rows.querySelector('button')?.focus({preventScroll:true})
        },null,'wb-see')
        reveal.setAttribute('aria-label',(focus?'Return to all categories from ':'View all ')+name)
        const heading=box('wb-section',title,reveal)
        const track=box(focus?'wb-grid wb-catalog':'wb-row')
        const limit=focus?60:label==='Elements'?32:8
        let count=0
        const more=btn('Show more',()=>append(60),null,'wb-more')
        function append(n){
          for(const item of matches.slice(count,count+n))track.append(entry(label==='templates'?pickShot(item):item))
          count+=n;more.hidden=count>=matches.length
        }
        append(limit)
        const lane=box('wb-lane',track)
        rows.append(heading,lane)
        if(focus)rows.append(more)
        else {
          function step(direction){
            const delta=direction*Math.max(1,track.clientWidth*.8)
            track.scrollBy({left:delta,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
          }
          const prev=action('Previous '+name,'back',()=>step(-1)),next=action('Next '+name,'arrow',()=>step(1))
          const sync=()=>{
            prev.disabled=track.scrollLeft<1
            next.disabled=track.scrollLeft+track.clientWidth>=track.scrollWidth-1
          }
          lane.append(prev,next)
          track.onscroll=sync
          requestAnimationFrame(sync)
        }
      }
      if(!rows.childElementCount)rows.append(note(onlySaved&&!favorites.size?'Choose the heart on a tile to save it in this browser.':'No matches. Try another search.'))
    }
    const field=search(label,q=>{query=q;focus='';render()})
    field.append(filter)
    content.prepend(field)
    content.append(rows)
    render()
  }
  function templateShelf(c){
    const source=model()
    const local=savedLayouts()
    const reopen=()=>{if(model()===source&&panel==='Templates')select('Templates')}
    content.append(btn('Import CapCut layout',()=>{
      halt()
      chooseLayoutFile(api.choose,reopen)
    },'up','wb-command'),note(fullShelf.length.toLocaleString('en-US')+' layouts'+(local.length?' · '+local.length+' saved':'')+' · Try a sample or choose your files.'))
    const chooseLayout=t=>{
      restoreLook();halt()
      const strip=el('ol',null,'wb-sequence')
      strip.setAttribute('aria-label',t.grid?'Panes':'Shot durations')
      for(const [i,a] of takes(t).entries()){
        const shot=el('li',null,'wb-shot')
        const duration=Number((t.durations?.[i]??t.seconds).toFixed(2))+'s'
        shot.append(art(a),el('span',t.grid?'Pane '+(i+1):duration))
        strip.append(shot)
      }
      const describe=[t.art.length+(t.grid?' panes':t.art.length===1?' clip':' clips'),t.ratio,Number(lengthOf(t).toFixed(2))+'s',t.look,t.effect,t.transition].filter(Boolean)
      const make=async files=>{
        for(const button of controls)button.disabled=true
        try{
          await api.insertStoryboard(t,files,source)
          if(!source){
            close()
            if(blank.open)back()
            $('play').focus({preventScroll:true})
          }
        }finally{for(const button of controls)button.disabled=false}
      }
      const sample=primary(source?'Append sample sequence':'Create sample project',()=>run(()=>make(null),'IMPORT'))
      const own=btn('Choose '+t.art.length+(t.art.length===1?' file':' files'),()=>api.choose('video/*,image/*',true,make),'up')
      const controls=[sample,own]
      if(t.key)controls.push(btn('Remove layout',()=>open('Remove saved layout?',el('p',t.name),
        note('Projects made with this layout keep their clips and titles.'),
        primary('Remove',()=>{
          try{forgetLayout(t.key);close();reopen()}
          catch{toast('This browser could not remove the layout.')}
        }),btn('Cancel',close)),null,'danger'))
      if(c&&!t.grid&&!t.key)controls.push(btn('Apply style to current clip',()=>set(styleValues(t,c)),'filter'))
      open(t.name,strip,note(describe.join(' · ')),note(source?
        'Append in this project’s ratio. Choose media in shot order. Undo removes the whole sequence.':
        'Start a new draft using your files in selection order or try the sample footage.'),...controls)
    }
    collections('templates',[...local,...fullShelf],t=>t.category,t=>{
      const artboard=art(takes(t)[0])
      const tile=card(t.name,artboard,()=>chooseLayout(t),t.category)
      let cancel
      const quiet=matchMedia('(prefers-reduced-motion: reduce)')
      function stop(){
        if(!cancel)return
        cancel();cancel=null
        clearTimeout(timer)
        document.removeEventListener('visibilitychange',stop)
        quiet.removeEventListener?.('change',stop)
      }
      let timer
      function preview(){
        if(cancel||quiet.matches||api.media.running())return
        cancel=playTake(artboard,takes(t)[0])
        timer=setTimeout(stop,4200)
        document.addEventListener('visibilitychange',stop)
        quiet.addEventListener?.('change',stop)
      }
      tile.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')preview()})
      tile.addEventListener('focus',()=>{if(tile.matches(':focus-visible'))preview()})
      for(const event of ['pointerleave','blur','click'])tile.addEventListener(event,stop)
      const label=el('span',t.grid?t.art.length+' panes':t.art.length===1?'1 clip':t.art.length+' clips','wb-slot-count')
      label.setAttribute('aria-hidden','true')
      tile.setAttribute('aria-label',t.name+', '+label.textContent)
      tile.append(label)
      return c&&!t.grid&&!t.key?previewLook(tile,styleValues(t,c)):tile
    },t=>[t.name,t.look,t.ratio,t.title,t.closing,t.effect,t.transition,t.art.length+(t.grid?' panes':t.art.length===1?' clip':' clips')].join(' '))
  }
  function quickStart(){
    const shortcuts=box('wb-quick')
    shortcuts.append(el('h3','What do you want to create?'))
    const options=box('wb-shortcuts')
    for(const [name,key] of [['Templates','templates'],['Text','text'],['Captions','title']])
      options.append(btn(name,()=>select(name),key))
    shortcuts.append(options)
    return shortcuts
  }
  function captionCards(wrap){
    captionShelf(content,api,wrap,panel==='Transcript')
  }
  function browseEmpty(name){
    if(name!=='Templates')content.append(note('Choose a style, then select your footage to apply it.'))
    if(name==='Templates'){
      content.prepend(btn('Browse templates',()=>{back();go('templates')()},'templates','wb-command'))
      templateShelf(null)
    }else if(name==='Text'){
      textActions(null)

    }else if(name==='Filters')filterActions(null)
    else styleActions(null)
  }
  function refresh(){
    restoreLook()
    if(!root.classList.contains('wide'))return
    resetLibrary()
    content.onCueTime=null
    shelfHead.textContent=panel
    shell.dataset.panel=panel
    const previous=content.scrollTop
    content.replaceChildren()
    const buttons=(...items)=>{for(const [label,key,fn] of items)content.append(btn(label,invoke(fn),key,'wb-command'))}
    const hint=text=>content.append(note(text))
    const head=text=>content.append(el('h3',text))
    const m=model()
    if(['Elements','Audio','Brand kit'].includes(panel)){
      const wrap=m?invoke:chooseFor(panel)
      if(panel==='Elements'){
        const chooseMaterial=(file,preset)=>{
          if(model()!==m)return
          if(!m){
            if(!blank.open)return
            back()
            return api.create([file],ratio,()=>select('Elements'),preset)
          }
          return api.add([file],null,null,false,null,preset)
        }
        library=elementShelf(content,api,{wrap,collections,card,chooseMaterial,read})
      }else if(panel==='Audio'){
        library=audioShelf(content,api,{wrap,action,search,box,read,remember,state:audioState})
      }else{
        brandShelf(content,api,{wrap,read,remember,refresh,box,card,action,picture,previewLook,grade,set,
          loadFiles:files=>loadFiles(files,()=>select('Brand kit'))})
        markCurrent()
      }
      content.scrollTop=previous
      return
    }
    if(!m&&['Templates','Filters','Effects','Transitions','Text'].includes(panel)){
      browseEmpty(panel)
      return
    }
    if(!m){
      const requested=panel
      if(panel==='Media'){
        content.append(quickStart(),btn('Upload',upload,'up','wb-upload'))
        if(api.hideRecents())return
        head('Recent projects')
        const grid=box('wb-grid')
        for(const item of (cards||[]).slice(0,8))grid.append(card(item.name,picture(item.cover),()=>{back();api.load(item.id)}))
        if(!grid.childElementCount)hint('Projects you save in this browser will appear here.')
        else content.append(grid)
      }else if(panel==='Captions'||panel==='Transcript'){
        captionCards(chooseFor(requested))
        hint('Choose footage first, then add timed text.')
      }else{
        hint('Choose a video or photo to start using '+panel.toLowerCase()+'.')
        buttons(['Choose files','up',()=>api.choose('video/*,image/*',true,files=>{back();return api.create(files,ratio,()=>select(requested))})])
      }
      return
    }
    const c=clip()
    const full=()=>api.choose('video/*,image/*',true,loadFiles)
    if(panel==='Media'){
      content.append(quickStart(),btn('Upload',full,'up','wb-upload'))
      const sources=new Map()
      for(const [i,item] of m.clips.entries())if(!sources.has(item.key))sources.set(item.key,i)
      const rows=Array.from(sources.values())
      list('media',rows,i=>{
        const item=m.clips[i],asset=media.assets.get(item.key)
        const tile=card(asset.file.name,picture(asset.thumb),invoke(()=>{seek(offset(i));api.selectClip()}),clock(asset.kind==='img'?length(item):asset.length||length(item)))
        tile.querySelector('img').draggable=false
        tile.draggable=true
        tile.ondragstart=e=>e.dataTransfer.setData('application/x-corecut-source',String(i))
        tile.dataset.media=item.key
        const more=action('Append '+asset.file.name,'plus',()=>{
          if(m.clips.length===32)return toast('Use up to 32 clips per project.')
          change(()=>m.clips.push(structuredCopy(item)),m.clips.length)
        })
        return box('wb-source',tile,more)
      },i=>media.assets.get(m.clips[i].key).file.name)
      head('Project')
      buttons(['Rename','edit',byId('rename')],['Back up project','up',tools.backup])
    }else if(panel==='Templates'){
      buttons(['AutoCut looks','mix',tools.remix])
      templateShelf(c)
    }else if(panel==='Text'){
      textActions(m,buttons,head)
    }else if(panel==='Captions'||panel==='Transcript'){
      cueActions(transcript(m),buttons,hint,head)
    }else if(panel==='Effects'||panel==='Transitions'){
      styleActions(c,buttons,hint)
    }else if(panel==='Filters'){
      filterActions(c,buttons)
    }
    content.scrollTop=previous
    markCurrent()
  }
  function textActions(m){
    textShelf(content,api,m?invoke:chooseFor('Text'),collections,card)
  }
  function cueActions(cues){
    if(!cues.length){
      captionCards(invoke)
      return
    }
    transcriptShelf(content,api,cues,panel==='Transcript',srtTime,{action,search,invoke})
  }
  function styleActions(c){
    visualShelf(content,panel,api,{
      ready:c?invoke:chooseFor(panel),card,action,read,remember,previewLook,restoreLook,set
    })
  }
  function filterActions(c){
    styleActions(c)
  }
  for(const event of ['dragover','drop'])$('scroll').addEventListener(event,e=>{
    if(!active()||api.busy()||panel!=='Elements'||!e.dataTransfer?.types.includes('application/x-corecut-element'))return
    e.preventDefault()
    if(event==='drop')library?.drop?.(e.dataTransfer.getData('application/x-corecut-element'))
  })
  function structuredCopy(item){return JSON.parse(JSON.stringify(item))}
  function markCurrent(){
    if(model())for(const node of content.querySelectorAll('[data-media]')){
      node.setAttribute('aria-pressed',String(clip().key===node.dataset.media))
    }
  }
  for(const event of ['dragover','drop'])$('clips').addEventListener(event,e=>{
    if(!active()||!e.dataTransfer?.types.includes('application/x-corecut-style'))return
    const target=e.target.closest('button'),i=[...$('clips').children].indexOf(target)
    if(i<0)return
    e.preventDefault()
    if(event==='dragover')return
    let data
    try{data=JSON.parse(e.dataTransfer.getData('application/x-corecut-style'))}catch{return}
    if(!Array.isArray(data))return
    const [type,name]=data
    if(type==='Filters'&&visualFilters.includes(name))change(()=>Object.assign(model().clips[i],visualGrade(name)),i)
    if(type==='Effects'&&effects.includes(name))change(()=>{model().clips[i].effect=name;model().clips[i].strength??=50},i)
    if(type==='Transitions'&&transitions.includes(name)){
      const bounds=target.getBoundingClientRect()
      const j=i<model().clips.length-1&&e.clientX>=bounds.right-Math.min(12,bounds.width*.2)?i+1:i
      change(()=>{model().clips[j].transition=name;model().clips[j].entrance??=.48},j)
    }
  })

  for(const event of ['dragover','drop'])$('scroll').addEventListener(event,e=>{
    if(!active()||api.busy()||!e.dataTransfer?.types.includes('application/x-corecut-source'))return
    e.preventDefault()
    if(event==='dragover')return
    const value=e.dataTransfer.getData('application/x-corecut-source')
    const m=model()
    if(!/^\d{1,2}$/.test(value)||!m.clips[value])return
    if(m.clips.length>=32)return toast('Use up to 32 clips per project.')
    const b=e.target.closest('#clips button'),rect=b?.getBoundingClientRect()
    const dest=b?[...$('clips').children].indexOf(b)+Number(e.clientX>rect.left+rect.width/2):m.clips.length
    change(()=>m.clips.splice(dest,0,structuredCopy(m.clips[value])),dest)
  })
  const top=editor.querySelector('.bar'),transport=editor.querySelector('.transport')
  const markSmall=mark.cloneNode()
  const returnHome=btn('CoreCut',byId('leave'),null,'wb-logo wb-only')
  returnHome.prepend(markSmall)
  top.prepend(returnHome)
  const status=el('span','','wb-only wb-state')
  const zoom=el('select')
  zoom.title='Canvas zoom'
  zoom.setAttribute('aria-label',zoom.title)
  for(const option of ['Fit','50%','75%','100%','125%','150%','200%'])zoom.append(el('option',option))
  const move=action('Pan canvas','motion',()=>panMode(move.getAttribute('aria-pressed')!=='true'))
  const pointer=action('Select','back',()=>panMode(false))
  pointer.querySelector('path').setAttribute('d','M5 3 20 13 12 14 8 21Z')
  const keys=action('Keyboard shortcuts','info',()=>api.execute('help'))
  const topUndo=box('wb-history')
  const groupTop=box('wb-only wb-preferences',pointer,move,zoom,topUndo,keys,themeButton())
  top.insertBefore(status,$('resolution'))
  top.insertBefore(groupTop,$('resolution'))
  const cut=action('Split at playhead','edit',invoke(tools.cut))
  const remove=action('Delete clip','trash',invoke(tools.remove))
  const duplicate=action('Duplicate clip','copy',invoke(tools.duplicate))
  const left=action('Move clip left','left',invoke(()=>tools.move(-1)))
  const right=action('Move clip right','arrow',invoke(()=>tools.move(1)))
  const toolStrip=box('wb-only wb-commands',cut,remove,duplicate,action('Trim','trim',invoke(tools.trim)),
    action('Crop','crop',invoke(tools.crop)),action('Speed','speed',invoke(tools.speed)),left,right)
  transport.prepend(toolStrip)
  const selection=box('wb-only wb-selection',btn('Adjust',invoke(tools.adjust),'adjust'),
    action('Crop picture','crop',invoke(tools.crop)),
    action('Mirror picture','transform',invoke(()=>set({flip:!clip().flip}))),
    action('Rotate clockwise','motion',invoke(()=>set({angle:(clip().angle+90)%360}))),
    action('End keyframe','frame',invoke(tools.motion)),action('More actions','dots',invoke(tools.edit)))
  const ratioSlot=box('wb-only wb-ratio')
  stage.append(ratioSlot)
  const position=el('span'),endTime=el('span')
  const playback=box('wb-only wb-clock',position,el('span','|'),endTime)
  playback.setAttribute('aria-live','off')
  const toolsRight=box('wb-only wb-right')
  const slider=el('input')
  slider.type='range';slider.min='.25';slider.max='8';slider.step='.05'
  slider.setAttribute('aria-label','Timeline scale')
  slider.oninput=()=>api.scale(Number(slider.value))
  slider.ondblclick=()=>api.scale(1)
  const zoomBox=editor.querySelector('.timeline-zoom')
  const audioMeter=$('level')
  transport.append(playback,toolsRight)
  const stripTools=mountStrip({api,run:api.execute,action,editor,cut,keys,strip:toolStrip,right:toolsRight,selection,move,pointer,active})
  const slots=[[$('ratio'),ratioSlot],[$('undo'),topUndo],[$('redo'),topUndo],[$('play'),playback],
    [audioMeter,playback],[zoomBox,toolsRight],[$('expand'),toolsRight]].map(([node,slot])=>{
      const anchor=document.createComment('Compact control')
      node.before(anchor)
      return {node,slot,anchor}
    })
  function placeControls(wide){
    if(!wide){slider.remove();hovering=null}
    for(const {node,slot,anchor} of slots){
      if(!wide)anchor.after(node)
      else if(node.id==='play')slot.prepend(node)
      else slot.append(node)
    }
    if(wide)$('zoomLevel').before(slider)
  }
  function timeCode(seconds){
    const frames=Math.max(0,Math.floor(seconds*30+1e-7))
    return clock(Math.floor(frames/30))+':'+String(frames%30).padStart(2,'0')
  }
  stage.append(selection)
  const pane=el('div',null,'wb-only wb-needle')
  $('strip').append(pane)
  let panX=0,panY=0,drag
  function viewport(){
    const canvas=$('screen')
    const xMax=canvas.clientWidth*Math.max(0,scale-1)/2
    const yMax=canvas.clientHeight*Math.max(0,scale-1)/2
    panX=clamp(panX,-xMax,xMax);panY=clamp(panY,-yMax,yMax)
    if(active())frame()
    canvas.style.transform=active()?'translate('+panX+'px,'+panY+'px) scale('+scale+')':''
  }
  function panMode(on){
    stage.classList.toggle('wb-pan',on)
    if(active())frame()
    pointer.setAttribute('aria-pressed',String(!on))
    move.setAttribute('aria-pressed',String(on))
    if(on&&scale<=1){zoom.value='150%';zoom.onchange()}
  }
  function fit(){
    zoom.value='Fit';scale=1;panX=panY=0;panMode(false);viewport()
  }
  zoom.onchange=()=>{
    scale=zoom.selectedIndex?parseInt(zoom.value,10)/100:1
    if(scale<=1)panMode(false)
    viewport()
  }
  const canvas=$('screen')
  pointer.setAttribute('aria-pressed','true')
  move.setAttribute('aria-pressed','false')
  canvas.addEventListener('dblclick',()=>{if(active())fit()})
  canvas.addEventListener('pointerdown',e=>{
    if(!active()||e.button||!e.isPrimary||!stage.classList.contains('wb-pan'))return
    drag=[e.pointerId,panX-e.clientX,panY-e.clientY]
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove',e=>{
    if(drag?.[0]===e.pointerId&&active()){
      panX=e.clientX+drag[1];panY=e.clientY+drag[2];viewport()
    }
  })
  canvas.addEventListener('lostpointercapture',()=>{drag=null})
  new ResizeObserver(viewport).observe(stage)
  document.addEventListener('keydown',e=>{
    if(gesture){
      if(e.key==='Escape'){e.preventDefault();dropGesture(false)}
      e.stopImmediatePropagation()
    }
  },true)
  const reel=$('scroll')
  // Preview transforms are transient. Only a completed drag enters undo history.
  const bounds=box('wb-only wb-bounds')
  bounds.hidden=true
  const handles=[]
  let gesture=null,previewFrame=0
  for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
    const h=el('span')
    h.style.left=x===1?'100%':'0'
    h.style.top=y===1?'100%':'0'
    h.style.cursor=x===y?'nwse-resize':'nesw-resize'
    handles.push(h)
    bounds.append(h)
  }
  bounds.setAttribute('aria-hidden','true')
  stage.append(bounds)
  function geometry(c){
    const target=media.picture(c),w=canvas.width,h=canvas.height
    const width=target.videoWidth||target.naturalWidth||target.width
    const height=target.videoHeight||target.naturalHeight||target.height
    const sw=width*(1-((c.cropLeft||0)+(c.cropRight||0))/100)
    const sh=height*(1-((c.cropTop||0)+(c.cropBottom||0))/100)
    const screen=Math.min(canvas.clientWidth/w,canvas.clientHeight/h)*scale
    const turn=c.angle%180,dx=w/(turn?sh:sw),dy=h/(turn?sw:sh)
    const p=ease(c,clamp((api.time()-offset(index()))/length(c),0,1))
    const z=(c.zoom+(c.toZoom-c.zoom)*p)/100
    const k=(c.fit==='Fill'?Math.max(dx,dy):Math.min(dx,dy))*z*screen
    const x=stage.clientWidth/2+panX+w*screen*(c.x+(c.toX-c.x)*p)/100
    const y=canvas.offsetTop+canvas.clientHeight/2+panY+h*screen*(c.y+(c.toY-c.y)*p)/100
    return {x,y,w:w*screen,h:h*screen,width:k*(turn?sh:sw),height:k*(turn?sw:sh)}
  }
  function frame(c=clip()){
    if(active()&&stripTools.guidesVisible()){
      const k=Math.min(canvas.clientWidth/canvas.width,canvas.clientHeight/canvas.height)*scale
      const w=k*canvas.width,h=k*canvas.height
      stripTools.frame((stage.clientWidth-w)/2+panX,canvas.offsetTop+(canvas.clientHeight-h)/2+panY,w,h)
    }
    bounds.hidden=!active()||media.running()||$('clipTools').hidden||stage.classList.contains('wb-pan')||!!c.straighten
    if(bounds.hidden)return
    const r=geometry(c)
    // Keep handles clear of the toolbar when Fill or zoom extends the source
    // past the canvas. Drag math still uses the full source geometry.
    const left=Math.max(canvas.offsetLeft,r.x-r.width/2)
    const right=Math.min(canvas.offsetLeft+canvas.clientWidth,r.x+r.width/2)
    const top=Math.max(canvas.offsetTop,r.y-r.height/2)
    const bottom=Math.min(canvas.offsetTop+canvas.clientHeight,r.y+r.height/2)
    if(right<=left||bottom<=top){bounds.hidden=true;return}
    bounds.style.width=(right-left)+'px';bounds.style.height=(bottom-top)+'px'
    bounds.style.left=(left+right)/2+'px';bounds.style.top=(top+bottom)/2+'px'
  }
  bounds.onpointerdown=e=>{
    if(!active()||api.busy()||e.button||!e.isPrimary||gesture)return
    halt()
    const r=geometry(clip()),rect=stage.getBoundingClientRect()
    gesture={id:e.pointerId,i:index(),source:clip(),x:e.clientX,y:e.clientY,r,
      stretch:handles.includes(e.target),cx:rect.left+r.x,cy:rect.top+r.y}
    bounds.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  bounds.onpointermove=e=>{
    const g=gesture
    if(!g||e.pointerId!==g.id||!active()||clip()!==g.source)return
    const a=g.source
    if(g.stretch){
      const factor=Math.hypot(e.clientX-g.cx,e.clientY-g.cy)/Math.max(1,Math.hypot(g.x-g.cx,g.y-g.cy))
      const f=clamp(factor,25/Math.min(a.zoom,a.toZoom),320/Math.max(a.zoom,a.toZoom))
      g.patch={zoom:Math.round(a.zoom*f),toZoom:Math.round(a.toZoom*f)}
    }else{
      const delta=(d,k,end)=>clamp(Math.round(d),-80-Math.min(k,end),80-Math.max(k,end))
      const x=delta(100*(e.clientX-g.x)/g.r.w,a.x,a.toX),y=delta(100*(e.clientY-g.y)/g.r.h,a.y,a.toY)
      g.patch={x:a.x+x,y:a.y+y,toX:a.toX+x,toY:a.toY+y}
    }
    if(!previewFrame)previewFrame=requestAnimationFrame(()=>{
      previewFrame=0
      if(g!==gesture||!active()||clip()!==g.source)return
      const m=model(),clips=m.clips.slice()
      clips[g.i]={...g.source,...g.patch}
      media.paint({...m,clips},api.time())
      frame(clips[g.i])
    })
  }
  function dropGesture(commit){
    const g=gesture
    gesture=null
    cancelAnimationFrame(previewFrame)
    previewFrame=0
    if(!g||!model()||!active()||clip()!==g.source)return
    if(commit&&g.patch&&Object.keys(g.patch).some(k=>g.patch[k]!==g.source[k]))set(g.patch)
    else {media.paint(model(),api.time());frame()}
  }
  bounds.onpointerup=e=>{if(e.pointerId===gesture?.id)dropGesture(true)}
  bounds.onlostpointercapture=bounds.onpointercancel=()=>dropGesture(false)
  const selected=new MutationObserver(()=>{if(active())frame()})
  selected.observe($('clipTools'),{attributes:true,attributeFilter:['hidden']})
  $('clips').addEventListener('contextmenu',e=>{
    const b=e.target.closest('button')
    const i=Array.from($('clips').children).indexOf(b)
    if(i===-1||!active()||api.busy())return
    e.preventDefault()
    halt()
    if(index()!==i)seek(offset(i))
    api.selectClip()
    tools.edit()
  })
  let lastClip=-1
  function syncClip(){
    if(!active())return
    lastClip=index()
    left.disabled=lastClip===0
    right.disabled=lastClip===model().clips.length-1
    duplicate.disabled=model().clips.length>=32
    remove.disabled=model().clips.length<=1
    stripTools.selection()
    if(panel==='Media')markCurrent()
    // During playback keep the mute action accurate at each cut. Rebuild
    // heavier galleries when playback stops, not on every passing clip.
    else if(panel==='Audio'||!media.running())refresh()
  }
  function tick(t,seconds,follow){
    if(!active())return false
    if(media.running())library?.stop()
    if(panel==='Transcript'||panel==='Captions')content.onCueTime?.(t,follow)
    if(lastClip!==index())syncClip()
    if(!media.running())frame()
    const label=timeCode(t),finish=timeCode(seconds)
    if(position.textContent!==label)position.textContent=label
    if(endTime.textContent!==finish)endTime.textContent=finish
    const level=parseFloat($('zoomLevel').textContent)
    if(Number(slider.value)!==level&&Number.isFinite(level)){
      slider.value=String(level)
      slider.setAttribute('aria-valuetext',level+' times')
    }
    const portion=t/seconds
    pane.style.left=100*portion+'%'
    if(follow){
      const x=$('strip').offsetLeft+portion*$('strip').offsetWidth
      if(editor.classList.contains('tl-center'))reel.scrollLeft=x-reel.clientWidth/2
      else if(x<reel.scrollLeft+36||x>reel.scrollLeft+reel.clientWidth-46)
        reel.scrollLeft=Math.max(0,x-reel.clientWidth*.28)
    }
    return true
  }
  let lastModel
  function redraw(){
    syncMode()
    if(!active())return
    if(lastModel!==model().id){
      panel='Media';lastModel=model().id;fit();select(panel)
    }else if(panel==='Media')refresh()
    syncClip()
  }
  function syncMode(){
    const show=active()
    if(editor.classList.contains('wb-mode')===show)return
    if(!show)resetLibrary()
    editor.classList.toggle('wb-mode',show)
    placeControls(show)
    viewport()
    if(show){refresh();syncClip()}
    api.align()
  }
  const modes=new MutationObserver(syncMode)
  modes.observe(editor,{attributes:true,attributeFilter:['class','hidden']})
  modes.observe($('portraitTools'),{attributes:true,attributeFilter:['hidden']})
  function layout(){
    if(gesture)dropGesture(false)
    root.classList.toggle('wide',wide.matches)
    if(!wide.matches&&blank.open)back()
    syncMode()
    if(wide.matches&&model())redraw()
    applyTheme()
    viewport()
    api.align()
  }
  wide.addEventListener('change',layout)
  layout()
  return {stripTools,active,tick,redraw,refresh:syncClip,exportName,home(items){lastModel=null;recent(items);applyTheme()},
    saving(label){status.textContent=label}}
}
