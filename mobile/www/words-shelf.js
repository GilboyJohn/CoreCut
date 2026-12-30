// SPDX-License-Identifier: AGPL-3.0-or-later
// Wide-editor views. The same model, undo transaction and subtitle parser
// are used by the compact editor. No project text is stored in preferences.
import {btn,el,icon,toast,open,close,input,note,primary,group} from './controls.js'
import {clock,total,frame} from './timeline.js'
import {typefaces,titleFonts} from './title-fonts.js'
import {captionStyles,styled} from './caption-timing.js'
import {designs,makeTitles,letterStyles,effects,lettering} from './words-layouts.js'
import {writeLines,updateLines,withoutFillers,replaceWords,divideCaption,joinCaptions,subtitleText} from './words-cues.js'

const remaining=m=>4000-m.titles.length
const duration=api=>total(api.model().clips)
const full='This project can contain up to 4,000 text items.'
function field(name,value,type='text'){
  const [label,control]=input(name,value,type)
  control.id='word-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-')
  label.htmlFor=control.id
  return [label,control]
}
function timing(start,stop,limit){
  const pair=(label,value)=>{
    const [row,control]=field(label,Math.min(limit,Number(value.toFixed(6))),'number')
    control.min=0;control.max=limit;control.step='any';control.required=true
    return [row,control]
  }
  const [a,from]=pair('Start (s)',start),[b,to]=pair('End (s)',stop)
  function read(){
    for(const control of [from,to])if(!control.reportValidity())return
    if(to.valueAsNumber<=from.valueAsNumber){
      to.focus()
      toast('Set the end after the start.')
      return
    }
    return [from.valueAsNumber,Math.min(limit,to.valueAsNumber)]
  }
  return [group(a,b),read]
}
function form(label,apply,...rows){
  const form=el('form',null,'word-form')
  form.setAttribute('aria-label',label)
  const submit=primary(label,null)
  submit.type='submit'
  const warn=note('')
  warn.setAttribute('role','alert')
  form.append(...rows,warn,submit)
  form.onsubmit=e=>{
    e.preventDefault()
    try{apply()}catch(error){warn.textContent=error.message}
  }
  return form
}

// Render the poster using the actual export drawing code on an empty backing.
// No footage is decoded and no effect or hover state enters project history.
const backing={width:0,height:0}
const clips=[{start:0,end:2,rate:1,transition:'Cut'}]
function poster(canvas,titles,sec=.8){
  frame(canvas.getContext('2d'),backing,null,{titles,clips},sec,true)
}
// Decode only faces that can be seen. Each observer disconnects as soon as
// its card enters the shelf, including keyboard navigation into a row.
function previewFont(canvas,titles){
  const paint=()=>{
    titleFonts(titles)?.then(()=>{
      if(canvas.isConnected)poster(canvas,titles)
    }).catch(()=>{canvas.title='Typeface preview unavailable'})
  }
  if(!('IntersectionObserver' in window))return paint()
  const view=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)){view.disconnect();paint()}
  },{rootMargin:'75px'})
  view.observe(canvas)
}

export function templateCard(design,card,choose){
  const canvas=el('canvas',null,'word-sample')
  canvas.setAttribute('aria-hidden','true')
  canvas.width=canvas.height=240
  // Crop title arrangements to the type, including lower thirds. The larger
  // preview in the composer shows the actual project aspect and placement.
  const middle=design.lines.reduce((n,t)=>n+t.y,0)/design.lines.length
  const effect=design.category==='Text effects'
  const titles=design.lines.map(t=>({...t,start:0,end:2,
    y:effect?t.y:50+1.45*(t.y-middle),
    size:effect?t.size:design.lines.length===1?Math.min(30,t.size+14):Math.max(9,t.size*1.3)}))
  poster(canvas,titles)
  const button=card(design.name,canvas,choose)
  if(titles.some(t=>typefaces.indexOf(t.font)>2))previewFont(canvas,titles)
  if(!titles.some(t=>t.motion&&t.motion!=='Still'||t.fade))return button
  let timer
  function stop(){
    cancelAnimationFrame(timer)
    poster(canvas,titles)
  }
  function play(){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const start=performance.now()
    cancelAnimationFrame(timer)
    function draw(now){
      if(!button.isConnected)return
      const sec=(now-start)/1000
      if(sec>.8)return stop()
      poster(canvas,titles,Math.max(sec,0))
      timer=requestAnimationFrame(draw)
    }
    timer=requestAnimationFrame(draw)
  }
  button.onmouseenter=button.onfocus=play
  button.onmouseleave=button.onblur=stop
  return button
}

export function compose(api,design,back=null){
  const m=api.model(),limit=duration(api)
  if(remaining(m)<design.lines.length)return toast(full)
  const start=Math.min(api.time(),Math.max(0,limit-.1))
  const [times,read]=timing(start,Math.min(limit,start+3),limit)
  const canvas=el('canvas',null,'word-preview')
  const [w,h]=m.ratio.split(':').map(Number)
  canvas.width=Math.round(640*w/Math.max(w,h));canvas.height=Math.round(640*h/Math.max(w,h))
  canvas.setAttribute('aria-hidden','true')
  const fields=design.lines.map((item,i)=>field('Layer '+(i+1),item.value,'textarea'))
  const contents=()=>fields.map(([,control])=>control.value)
  function preview(){
    poster(canvas,design.lines.map((layer,i)=>({...layer,value:fields[i][1].value,start:0,end:2})))
  }
  for(const [,control] of fields){control.oninput=preview;control.required=true}
  preview()
  const save=()=>{
    const range=read()
    if(!range)return
    const titles=makeTitles(design,contents(),...range)
    api.change(()=>m.titles.push(...titles))
    api.seek(range[0]+Math.min(.6,(range[1]-range[0])/2))
  }
  const controls=form('Add text layers',save,canvas,...fields.map(([label])=>label),times)
  open(design.name,...(back?[btn('Back to templates',back)]:[]),controls)
  const wait=titleFonts(design.lines)
  if(wait){
    const add=controls.querySelector('button[type=submit]')
    add.disabled=true
    wait.then(()=>{
      if(!controls.isConnected)return
      preview()
      add.disabled=false
    }).catch(()=>{controls.querySelector('[role=alert]').textContent='Font unavailable. Reopen the template to retry.'})
  }
  fields[0][1].select()
}

function selector(title,choices,value){
  const row=el('div',null,'word-select')
  const label=el('label',title)
  const control=el('select')
  label.htmlFor=control.id='word-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-')
  for(const item of choices)control.append(el('option',item))
  control.value=value
  row.append(label,control)
  return [row,control]
}

// A seek across a cut rebuilds the shelf. Keep uncommitted lettering in
// memory only for this project, never in preferences, backups or history.
const letteringDrafts=new WeakMap()
function designer(content,api,ready,sample=letteringDrafts.get(api.model())||letterStyles[0]){
  const base=sample.lines.at(-1)
  const [text,value]=field('Text',base.value)
  const [type,method]=selector('Effect',effects,sample.name)
  const [family,font]=selector('Typeface',typefaces,base.font)
  const [animation,motion]=selector('Entrance',['Still','Pop','Reveal','Lift'],base.motion)
  const [paint,color]=field('Fill',base.color,'color')
  const [depth,accent]=field('Back',sample.lines[0].color,'color')
  for(const picker of [color,accent]){
    picker.required=true
    picker.pattern='#[a-fA-F0-9]{6}'
    picker.title='Use a six-digit hex color such as #16d9e5.'
  }
  const [height,size]=field('Size (%)',base.size,'number')
  size.min=3;size.max=26;size.required=true
  value.required=true
  const canvas=el('canvas',null,'word-sample')
  canvas.setAttribute('aria-hidden','true')
  canvas.width=384;canvas.height=260
  const design=()=>lettering(method.value,value.value,color.value,accent.value,font.value,motion.value,Number(size.value))
  const submit=ready(()=>{
    if(!value.value.trim())return toast('Enter text first.')
    if(![color,accent].every(picker=>/^#[a-f0-9]{6}$/i.test(picker.value)))return toast('Use six-digit hex colors.')
    const item=design(),m=api.model(),end=duration(api)
    if(item.lines.length>remaining(m))return toast(full)
    const start=Math.min(api.time(),Math.max(0,end-.1)),stop=Math.min(start+3,end)
    const titles=makeTitles(item,item.lines.map(a=>a.value),start,stop)
    api.change(()=>m.titles.push(...titles))
    api.seek(start+Math.min(.6,(stop-start)/2))
  })
  const controls=form('Add text effect',submit,canvas,text,group(type,family),group(animation,height),
    group(paint,depth),note('Each copy becomes an editable text layer at the playhead.'))
  controls.classList.add('word-designer')
  controls.oninput=()=>{
    if(!size.validity.valid||!color.validity.valid||!accent.validity.valid)return
    const current=design()
    if(api.model())letteringDrafts.set(api.model(),current)
    const titles=current.lines.map(t=>({...t,start:0,end:2}))
    poster(canvas,titles)
    titleFonts(titles)?.then(()=>{
      if(canvas.isConnected&&font.value===titles[0].font)poster(canvas,titles)
    }).catch(()=>{if(canvas.isConnected)toast('Typeface preview unavailable.')})
  }
  controls.oninput()
  content.append(controls)
}

function layersMenu(m,ready,api){
  const layers=el('details',null,'word-layers')
  layers.append(el('summary','Text layers ('+m.titles.length+')'))
  layers.firstChild.onkeydown=e=>{if(e.key===' ')e.stopPropagation()}
  let count=0
  const more=btn('More layers',show,null,'wb-more')
  function show(){
    const end=Math.min(count+40,m.titles.length)
    // The most recently added layer should be immediately editable.
    for(let n=count;n<end;n++){
      const i=m.titles.length-1-n,t=m.titles[i]
      const edit=btn(t.value,ready(()=>api.title(i)),t.caption?'title':'text','wb-command')
      edit.title=clock(t.start)+' · '+t.value
      layers.insertBefore(edit,more)
    }
    count=end;more.hidden=end>=m.titles.length
  }
  layers.append(more)
  layers.ontoggle=()=>{if(layers.open&&!count)show()}
  return layers
}

const textViews=new WeakMap()
export function textShelf(content,api,ready,collections,card){
  const m=api.model(),key=m||content
  const add=style=>ready(()=>{
    if(!remaining(api.model()))return toast(full)
    api.title(-1,'',null,style)
  })
  const tabs=el('div',null,'wb-pair word-tabs')
  tabs.setAttribute('role','group')
  tabs.setAttribute('aria-label','Text tools')
  for(const name of ['Templates','Effects','Text FX']){
    const b=btn(name,()=>render(name))
    tabs.append(b)
  }
  function render(view,sample){
    textViews.set(key,view)
    if(!tabs.isConnected)content.replaceChildren(tabs)
    else while(tabs.nextSibling)tabs.nextSibling.remove()
    content.scrollTop=0
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.textContent===view))
    if(m?.titles.length)content.append(layersMenu(m,ready,api))
    if(view==='Text FX')return designer(content,api,ready,sample)
    const templates=view==='Templates'
    if(templates){
      const quick=el('div',null,'word-add')
      for(const [name,size,y] of [['Add heading',11,36],['Add body text',5,64]])
        quick.append(btn(name,add({size,y}),null,'wb-command'))
      content.append(el('h3','Basic'),quick)
    }
    const filters=el('div',null,'word-filters')
    content.append(filters)
    const items=templates?designs.filter(t=>t.lines.length>1):[...letterStyles,...designs.filter(t=>t.lines.length===1)]
    collections(templates?'text templates':'text effects',items,t=>t.category,t=>{
      if(t.category==='Text effects')return templateCard(t,card,()=>{
        render('Text FX',t)
        content.querySelector('input').focus()
      })
      if(t.lines.length>1)return templateCard(t,card,ready(()=>compose(api,t)))
      const {value,...style}=t.lines[0]
      return templateCard(t,card,add(style))
    },t=>[t.name,...t.lines.flatMap(a=>[a.motion,a.font,a.value])].join(' '))
    const search=content.querySelector('.wb-search')
    const favorites=search.querySelector('.wb-icon')
    const all=btn('All',()=>{if(favorites.getAttribute('aria-pressed')==='true')favorites.click()})
    all.setAttribute('aria-pressed','true')
    favorites.classList.remove('wb-icon')
    favorites.append('Favorites')
    favorites.setAttribute('aria-label',templates?'Favorites for text templates':'Favorites for text effects')
    favorites.addEventListener('click',()=>all.setAttribute('aria-pressed',String(favorites.getAttribute('aria-pressed')!=='true')))
    filters.append(all,favorites)
    filters.before(search)
    if(!m)content.append(note('Choose a design, then select a video or photo to start editing.'))
  }
  render(textViews.get(key)||'Templates')
}

function stylePicker(){
  return selector('Caption style',Object.keys(captionStyles),'Classic')
}
function writeScript(api){
  const m=api.model(),limit=duration(api)
  if(!remaining(m))return toast(full)
  const [timingFields,read]=timing(api.time()<limit?api.time():0,limit,limit)
  const [row,area]=field('One caption per line','','textarea')
  area.maxLength=241000;area.rows=6;area.required=true
  const [label,style]=stylePicker()
  const add=()=>{
    const range=read()
    if(!range)return
    const cues=writeLines(area.value,...range,style.value,remaining(m))
    api.change(()=>m.titles.push(...cues))
    api.seek(cues[0].start)
  }
  open('Paste captions',form('Add captions',add,
    note('CoreCut divides the time equally between lines. Adjust the timing of individual lines after adding them.'),
    row,timingFields,label))
  area.focus()
}

function transcription(api,wrap){
  const pane=el('div',null,'word-transcribe')
  const guide=el('div',null,'wb-transcribe')
  const sample=el('div',null,'word-demo')
  sample.setAttribute('aria-hidden','true')
  const text=el('span')
  text.append('We caught ',el('mark','the first ferry'),' out.')
  sample.append(el('small','00:04 – 00:07'),text)
  guide.append(el('h3','Transcript-based editing'),sample,
    note('Select a line to jump to the scene. Correct the text, or cut the matching picture and sound.'))
  pane.append(guide)
  const languages={'en-US':'English (US)','en-GB':'English (UK)','es-ES':'Español','fr-FR':'Français',
    'de-DE':'Deutsch','pt-BR':'Português (Brasil)','it-IT':'Italiano','nl-NL':'Nederlands',
    'fil-PH':'Filipino','id-ID':'Bahasa Indonesia','ja-JP':'日本語','ko-KR':'한국어',
    'zh-CN':'中文 (简体)','zh-TW':'中文 (繁體)','hi-IN':'हिन्दी','ar-SA':'العربية'}
  const preferred=navigator.language||'en-US'
  const [langRow,lang]=selector('Spoken language',[...new Set([preferred,...Object.keys(languages)])],preferred)
  for(const option of lang.options){
    option.value=option.textContent
    option.textContent=languages[option.value]||option.value
  }
  const [sourceRow,source]=selector('Generate from',api.model()?.sound?['Mix','Video','Audio']:['Mix','Video'],'Mix')
  const transcribe=wrap(()=>api.tools.auto({language:lang.value,source:source.value}))
  pane.append(langRow,sourceRow,note('US English is included on supported devices. Other languages need an installed speech engine.'),
    primary('Transcribe',transcribe))
  return pane
}
export function captionShelf(content,api,wrap,transcript){
  const {tools}=api
  const list=el('div',null,'word-actions')
  const add=(title,desc,id,fn)=>{
    const b=btn(title,wrap(fn))
    const row=el('div',null,'word-method')
    const copy=el('small',desc)
    copy.id='word-help-'+id
    b.setAttribute('aria-describedby',copy.id)
    row.append(icon(id),b,copy,icon('arrow'))
    list.append(row)
  }
  if(transcript)content.append(transcription(api,wrap))
  else{
    content.append(el('h3','Generate captions'))
    add('Auto captions','Transcribe up to five minutes of speech on this device.','title',tools.auto)
  }
  add('Write a caption','Enter text manually at the playhead.','text',tools.write)
  add('Import SRT','Upload an SRT, ASS, SSA, LRC or WebVTT file.','import',tools.srt)
  if(!transcript)add('Auto lyrics','Try local speech recognition on vocals. Review each line for missed words.',
    'audio',()=>tools.auto({source:api.model().sound?'Audio':'Mix'}))
  add('Paste captions','Give each line of a script the same duration.','copy',()=>writeScript(api))
  add('Caption styles','Set the look of new captions.','tone',tools.captionStyles)
  content.append(list)
}

function review(api,changes,title,empty){
  if(!changes.size)return toast(empty)
  const items=el('div',null,'word-review')
  items.tabIndex=0
  items.setAttribute('role','region')
  items.setAttribute('aria-label','Proposed changes')
  const more=btn('Show more',show)
  const entries=[...changes]
  let n=0
  function show(){
    for(const [cue,text] of entries.slice(n,n+40)){
      const line=el('p')
      line.append(el('small',clock(cue.start)+' '),el('del',cue.value),el('ins',text))
      items.append(line)
      n++
    }
    more.hidden=n===changes.size
  }
  show()
  const count=changes.size+' caption'+(changes.size===1?'':'s')
  open(title,note('Review changes to '+count+'. Picture, sound and timing stay intact.'),
    items,more,primary('Apply changes',()=>api.change(()=>{
      for(const [cue,text] of changes)cue.value=text
    })),btn('Cancel',close))
  items.focus()
}
function replaceDialog(api,cues,query){
  const [a,find]=field('Find',query),[b,text]=field('Replace with','')
  find.required=true
  const preview=()=>review(api,replaceWords(cues,find.value,text.value),'Review replacements','No captions would change.')
  open('Find and replace',form('Review replacements',preview,a,b,
    note('Matches the exact characters in every caption on the timeline, ignoring case.')))
  find.select()
}

function lineOptions(api,lines,i){
  const m=api.model(),{cue,index}=lines[i],next=lines[i+1]
  const [times,read]=timing(cue.start,Math.min(cue.end,duration(api)),duration(api))
  const [label,style]=stylePicker()
  style.value=cue.caption
  const all=el('input'),row=el('label','Apply style to all captions','caption-all')
  all.type='checkbox'
  all.id=row.htmlFor='word-style-all'
  row.prepend(all)
  const apply=()=>{
    const range=read()
    if(!range)return
    const [start,out]=range
    const end=out===duration(api)&&cue.end>out?cue.end:out
    const t=!all.checked&&style.value===cue.caption?cue:styled(cue,style.value)
    api.change(()=>{
      if(all.checked)for(const l of lines)m.titles[l.index]=styled(l.cue,style.value)
      m.titles[index]={...t,start,end}
    })
    api.seek(start)
  }
  const split=()=>{
    if(!remaining(m))return toast(full)
    let halves
    try{halves=divideCaption(cue,api.time(),duration(api))}catch(e){return toast(e.message)}
    api.change(()=>m.titles.splice(index,1,...halves))
  }
  const join=()=>{
    let joined
    try{joined=joinCaptions(cue,next?.cue)}catch(e){return toast(e.message)}
    open('Merge two captions?',el('p',joined.value,'word-combined'),
      note('The first style applies to both lines. Keep the original picture and audio.'),
      primary('Merge captions',()=>api.change(()=>{
        m.titles[index]=joined
        m.titles.splice(next.index,1)
      })),btn('Cancel',close))
  }
  open('Caption timing',el('p',cue.value,'word-combined'),
    form('Apply timing and style',apply,times,label,row),
    btn('Split at playhead',split,'edit'),...(next?[btn('Merge with next',join,'title')]:[]))
}

const filters=new WeakMap()
export function transcriptShelf(content,api,cues,transcript,stamp,{action,search,invoke}){
  const m=api.model(),state=filters.get(m)||{query:'',page:0}
  filters.set(m,state)
  const commands=(...items)=>{
    const bar=el('div',null,'word-commands')
    bar.append(...items)
    content.append(bar)
  }
  const downloads=['SRT','VTT','TXT'].map(ext=>{
    const save=btn(ext,()=>saveTranscript(cues,ext.toLowerCase(),stamp),'up')
    save.setAttribute('aria-label','Download '+ext)
    save.title='Download '+ext
    return save
  })
  function add(){
    open('Add captions',primary('Auto captions',api.tools.auto),
      btn('Write a caption',api.tools.write,'text'),btn('Paste captions',()=>writeScript(api),'copy'),
      btn('Import SRT',api.tools.srt,'import'),btn('Caption styles',api.tools.captionStyles,'tone'))
  }
  commands(btn('Add captions',invoke(add),'plus'),btn('Import SRT',invoke(api.tools.srt),'import'))
  const list=el('ol',null,'word-list')
  list.setAttribute('role','list')
  list.setAttribute('aria-label','Timed captions')
  const summary=note('')
  summary.classList.add('word-summary')
  summary.setAttribute('role','status')
  const searchBox=el('search')
  const field=search(transcript?'transcript':'captions',()=>{
    state.query=q.value
    state.page=0
    render()
  })
  const q=field.querySelector('input')
  q.maxLength=60;q.value=state.query
  searchBox.append(field)
  content.append(searchBox)
  commands(btn('Find and replace',invoke(()=>replaceDialog(api,cues,q.value))),
    btn('Remove filler words',invoke(()=>{
      try{review(api,updateLines(cues,withoutFillers),'Review filler words','No removable filler words found.')}
      catch(e){toast(e.message)}
    })))
  commands(...downloads)
  const paginate=el('div',null,'word-commands')
  const prev=btn('Previous',()=>page(-1),'back')
  const next=btn('Next',()=>page(1),'arrow')
  paginate.append(prev,next)
  content.append(summary,paginate,list)
  const pageSize=60
  let current,rows=[],notify
  function page(step){
    state.page+=step
    render()
    list.querySelector('button')?.focus()
  }
  const labelFor=({cue},i)=>{
    const at=clock(cue.start)
    const repeats=other=>other&&clock(other.cue.start)===at
    return repeats(cues[i-1])||repeats(cues[i+1])?at+' · line '+(i+1):at
  }
  function render(){
    const term=state.query.trim().toLowerCase()
    const matches=[]
    for(const [i,{cue}] of cues.entries())if(!term||cue.value.toLowerCase().includes(term))matches.push(i)
    state.page=Math.max(0,Math.min(state.page,Math.ceil(matches.length/pageSize)-1))
    const start=state.page*pageSize,end=Math.min(start+pageSize,matches.length)
    prev.disabled=start===0;next.disabled=end===matches.length
    paginate.hidden=matches.length<=pageSize
    clearTimeout(notify)
    notify=setTimeout(()=>{
      summary.textContent=matches.length?(start+1)+'–'+end+' of '+matches.length+' caption'+(matches.length===1?'':'s'):
        'No matching captions. Try a different search.'
    },180)
    list.replaceChildren()
    list.start=start+1
    current=null
    rows=matches.slice(start,end).map(i=>{
      const {cue,index,stop}=cues[i],at=labelFor(cues[i],i)
      const row=btn(cue.value,invoke(()=>api.seek(cue.start)),null,'wb-word')
      const time=ms=>clock(ms/1000)+'.'+String(ms%1000).padStart(3,'0')
      row.prepend(el('small',time(cues[i].start)+' – '+time(stop)))
      const line=el('li',null,'wb-cue')
      line.append(row,action('Edit caption at '+at,'text',invoke(()=>api.title(index))),
        action('Caption timing at '+at,'dots',invoke(()=>lineOptions(api,cues,i))))
      if(transcript)line.append(action('Cut footage at '+at,'edit',invoke(()=>api.cutCaption(index))))
      list.append(line)
      return {cue,row}
    })
    active(api.time())
  }
  function active(sec){
    // Compare only the current page and update DOM on a cue boundary.
    const found=rows.find(a=>sec>=a.cue.start&&sec<a.cue.end)?.row
    if(found===current)return
    current?.removeAttribute('aria-current')
    current=found
    current?.setAttribute('aria-current','time')
  }
  content.onCueTime=active
  render()
}

function saveTranscript(cues,format,stamp){
  const text=subtitleText(cues,format,stamp)
  const link=el('a')
  const type=(format==='vtt'?'text/vtt':'text/plain')+';charset=utf-8'
  link.href=URL.createObjectURL(new Blob([text],{type}))
  link.download=(format==='txt'?'transcript':'captions')+'.'+format
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
