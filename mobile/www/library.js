// SPDX-License-Identifier: AGPL-3.0-or-later
import {pictureSource} from './loading.js'
import {btn,close,el,icon,input,note,open,primary} from './controls.js'
import {clock} from './timeline.js'

const date=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
// Calendar boundaries follow local time, including short or long DST days.
function editedAt(time){
  const today=new Date()
  today.setHours(0,0,0,0)
  const yesterday=new Date(today)
  yesterday.setDate(today.getDate()-1)
  const full=date.format(time)
  const label=time>=today&&time<=Date.now()?'Today':time>=yesterday&&time<today?'Yesterday':full
  const stamp=el('time',label)
  stamp.dateTime=new Date(time).toISOString()
  stamp.title=full
  if(label!==full)stamp.setAttribute('aria-label',label+', '+full)
  return stamp
}
const names=new Intl.Collator(undefined,{sensitivity:'base',numeric:true})
const orders={
  'Last edited':(a,b)=>b.time-a.time,
  'Oldest first':(a,b)=>a.time-b.time,
  'Name':(a,b)=>names.compare(a.name,b.name),
  'Longest first':(a,b)=>b.duration-a.duration,
  'Largest media first':(a,b)=>(b.bytes??0)-(a.bytes??0),
}
const collections={
  Projects:c=>!c.trashed,
  Favorites:c=>!c.trashed&&c.favorite,
  Recent:(c,now)=>!c.trashed&&now-c.time<7*86400000,
  Trash:c=>c.trashed,
}
const filters={
  All:()=>true,
  Video:c=>c.kind==='video',
  Photo:c=>c.kind==='photo',
  'Multiple clips':c=>c.count>1,
}
const paths={
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5.5 5.5',
  sort:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9.5 16V7L7 10m7.5-2v9l2.5-3',
  heart:'M12 21C8 18 2 14 2 8.5a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3C22 14 16 18 12 21Z',
  check:'M5 12l5 5L20 7',
}
function glyph(name){
  const svg=icon('plus')
  svg.firstChild.setAttribute('d',paths[name])
  return svg
}
function action(name,label,fn){
  const button=btn('',fn)
  button.append(paths[name]?glyph(name):icon(name))
  button.setAttribute('aria-label',label)
  return button
}
function fileSize(bytes){
  const units=['B','KB','MB','GB','TB']
  let n=0
  while(bytes>=1024&&n<units.length-1){bytes/=1024;n++}
  return Number(bytes.toFixed(bytes<10?1:0))+' '+units[n]
}
const count=n=>n+(n===1?' project':' projects')
const batchSize=24
const yieldForInput=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0))

// The Library reads only the card index. Opening a project loads its files.
export function createLibrary(root,handlers){
  let cards=[],visible=[],collection='Projects',filter='All',order='Last edited',selecting=false
  let generation=0,deferred=false
  const selected=new Set()
  const header=el('header'),title=el('h1','Library')
  const find=action('search','Search projects',()=>toggleSearch(searchBox.hidden))
  const searchBox=el('div',null,'lib-search'),query=el('input')
  query.type='search';query.autocomplete='off';query.placeholder='Search projects'
  query.setAttribute('aria-label','Project name')
  query.oninput=()=>{clearSelection();display()}
  searchBox.id='project-search';searchBox.hidden=true
  searchBox.append(query,btn('Cancel',()=>toggleSearch(false)))
  find.setAttribute('aria-controls',searchBox.id)
  find.setAttribute('aria-expanded','false')
  header.append(title,find,action('sort','Sort projects',sortMenu),action('dots','Library options',options))

  function buttons(labels,description,cls,choose){
    const group=el('div',null,cls)
    group.setAttribute('role','group')
    group.setAttribute('aria-label',description)
    for(const label of Object.keys(labels)){
      group.append(btn(label,()=>{choose(label);clearSelection();display()}))
    }
    return group
  }
  const tabs=buttons(collections,'Project collections','lib-tabs',value=>{collection=value})
  const chips=buttons(filters,'Project type','lib-filters',value=>{filter=value})
  const info=el('div',null,'lib-info'),status=el('h2')
  status.setAttribute('aria-live','polite')
  const select=btn('Select',()=>{clearSelection(!selecting);display()})
  const all=btn('Select all',()=>{
    if(selected.size===visible.length)selected.clear()
    else for(const card of visible)selected.add(card.id)
    syncSelection()
  })
  info.append(status,all,select)
  const list=el('ul'),empty=el('div',null,'empty')
  list.setAttribute('role','list')
  list.id='drafts'
  const create=btn('Create',handlers.create,'plus','lib-create')
  const bulk=el('div',null,'lib-bulk')
  const mark=btn('',()=>collection==='Trash'?restore([...selected]):favorite([...selected]))
  const remove=btn('',()=>confirm([...selected]),null,'lib-remove')
  bulk.append(mark,remove)
  root.append(header,searchBox,tabs,chips,info,list,create,bulk)
  root.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return
    if(selecting){clearSelection();display();select.focus()}
    else if(!searchBox.hidden)toggleSearch(false)
  })

  function clearSelection(active=false){
    selected.clear()
    selecting=active
  }
  function toggleSearch(show){
    searchBox.hidden=!show
    find.setAttribute('aria-expanded',String(show))
    if(!show){query.value='';clearSelection();display()}
    if(!root.hidden)(show?query:find).focus()
  }
  function sortMenu(){
    open('Sort projects',...Object.keys(orders).map(label=>{
      const option=btn(label,()=>{order=label;close();display()})
      option.setAttribute('aria-pressed',String(order===label))
      return option
    }))
  }
  function options(){
    open('Library options',
      btn(list.classList.contains('grid-view')?'Show list':'Show grid',()=>{list.classList.toggle('grid-view');close()}),
      btn('Import from CapCut',handlers.importDraft,'movie'),
      btn('Cancel',close))
  }
  function rename(card){
    const [label,field]=input('Project name',card.name)
    const save=primary('Save',()=>{if(field.value.trim())handlers.rename(card,field.value.trim())})
    field.oninput=()=>{save.disabled=!field.value.trim()}
    field.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing)save.click()}
    open('Rename project',label,save,btn('Cancel',close))
    field.focus();field.select()
  }
  function allFavorites(ids){return visible.every(c=>!ids.has(c.id)||c.favorite)}
  function selection(ids){
    const chosen=new Set(ids)
    return visible.filter(card=>chosen.has(card.id))
  }
  function favorite(ids){if(ids.length)handlers.update(selection(ids),{favorite:!allFavorites(new Set(ids))})}
  function restore(ids){if(ids.length)handlers.update(selection(ids),{trashed:false})}
  function confirm(ids){
    if(!ids.length)return
    const trash=collection==='Trash',chosen=selection(ids)
    const project=ids.length===1?'“'+chosen[0].name+'”':count(ids.length)
    const text=trash?'Permanently delete '+project+' and the local media copies? This cannot be undone. Original files stay on your device.'
      :'Move '+project+' to Trash? You can restore it later. The files will still use storage on this device.'
    const cancel=btn('Cancel',close)
    open(trash?'Delete permanently?':'Move to Trash?',note(text),
      btn(trash?'Delete permanently':'Move to Trash',()=>trash?handlers.remove(chosen):handlers.update(chosen,{trashed:true}),null,'danger'),cancel)
    cancel.focus()
  }
  function more(card){
    const ids=[card.id]
    const actions=card.trashed?[primary('Restore project',()=>restore(ids))]:[
      btn('Rename',()=>rename(card)),btn(card.favorite?'Remove from Favorites':'Add to Favorites',()=>favorite(ids))]
    open('Project options',el('strong',card.name),...actions,
      btn(card.trashed?'Delete permanently':'Move to Trash',()=>confirm(ids),null,'danger'))
  }

  function row(card){
    const li=el('li'),article=el('article'),label=el('span',null,'lib-label'),pic=el('img')
    pic.alt='';pic.loading='lazy';pic.decoding='async'
    if(card.cover)pictureSource(pic,card.cover)
    const name=el('strong',card.name)
    name.dir='auto'
    const details=el('small')
    details.append(icon(card.kind==='photo'?'photo':'edit'))
    if(card.bytes>0)details.append(el('span',fileSize(card.bytes)))
    details.append(el('span',clock(card.duration)))
    if(card.favorite)details.append(glyph('heart'))
    label.append(name,editedAt(card.time),details)
    const main=btn('',()=>{
      if(!selecting)return card.trashed?more(card):handlers.open(card.id)
      if(!selected.delete(card.id))selected.add(card.id)
      syncSelection(main)
    })
    main.className='lib-card'
    main.append(pic,label)
    article.append(main)
    if(selecting){
      main.append(glyph('check'))
      main.dataset.id=card.id
      main.setAttribute('aria-pressed',String(selected.has(card.id)))
    }else article.append(action('dots','More options for '+card.name,()=>more(card)))
    li.append(article)
    return li
  }

  function syncSelection(changed){
    const trash=collection==='Trash'
    all.hidden=bulk.hidden=!selecting
    create.hidden=selecting||trash
    select.hidden=!visible.length
    select.textContent=selecting?'Cancel':'Select'
    status.textContent=selecting?selected.size+' selected':count(visible.length)
    if(!selecting)return
    all.textContent=selected.size===visible.length?'Deselect all':'Select all'
    remove.textContent=trash?'Delete permanently':'Move to Trash'
    mark.textContent=trash?'Restore':selected.size&&allFavorites(selected)?'Unfavorite':'Favorite'
    remove.disabled=mark.disabled=!selected.size
    for(const card of changed?[changed]:list.querySelectorAll('.lib-card')){
      card.setAttribute('aria-pressed',String(selected.has(card.dataset.id)))
    }
  }
  // The full filtered index owns selection and bulk actions, even for rows
  // that have not been painted yet. A newer search cancels the previous pass.
  async function appendRemaining(token){
    let cursor=batchSize
    while(cursor<visible.length){
      await yieldForInput()
      if(token!==generation)return
      if(root.closest('[hidden]')){
        deferred=true
        list.replaceChildren()
        break
      }
      const rows=document.createDocumentFragment(),deadline=performance.now()+7
      const end=Math.min(visible.length,cursor+batchSize)
      do{rows.append(row(visible[cursor++]))}while(cursor<end&&performance.now()<deadline)
      list.append(rows)
    }
    list.removeAttribute('aria-busy')
  }
  function display(){
    const token=++generation
    deferred=false
    list.removeAttribute('aria-busy')
    for(const button of tabs.children)button.setAttribute('aria-pressed',String(button.textContent===collection))
    for(const button of chips.children)button.setAttribute('aria-pressed',String(button.textContent===filter))
    const needle=query.value.trim().normalize().toLocaleLowerCase(),now=Date.now()
    visible=(cards??[]).filter(c=>collections[collection](c,now)&&filters[filter](c)
      &&c.name.normalize().toLocaleLowerCase().includes(needle)).sort(orders[order])
    list.replaceChildren(...visible.slice(0,batchSize).map(row))
    syncSelection()
    if(visible.length>batchSize){
      list.setAttribute('aria-busy','true')
      appendRemaining(token)
    }
    if(!visible.length){
      const filtered=needle||filter!=='All'
      const message=!cards?'Local storage unavailable':filtered?'No matching projects':{
        Projects:'Your edits start here',Favorites:'No favorites yet',Recent:'No edits in the last 7 days',Trash:'Trash is empty',
      }[collection]
      const hint=!cards?'Check your storage settings and reopen CoreCut.':filtered?'Try a different name or project type.':{
        Projects:'Choose Create to start your first project.',Favorites:'Open a project’s options and choose Add to Favorites.',
        Recent:'Find older edits in Projects.',Trash:'Projects you move here can be restored until you delete them.',
      }[collection]
      empty.replaceChildren(icon('movie'),el('strong',message),el('p',hint))
      if(cards&&filtered)empty.append(btn('Clear filters',()=>{filter='All';query.value='';display();tabs.firstChild.focus()}))
      const li=el('li');li.append(empty);list.append(li)
    }
  }
  function reset(target='Projects'){
    clearSelection();collection=Object.hasOwn(collections,target)?target:'Projects';filter='All'
    query.value='';searchBox.hidden=true;find.setAttribute('aria-expanded','false');display()
  }
  return {
    render(index){
      cards=index
      clearSelection()
      // Home already has its own recent cards. Keep small libraries instant,
      // but avoid constructing a second, hidden tree for a large collection.
      if(root.hidden&&cards?.length>batchSize){
        generation++
        deferred=true
        visible=[]
        list.removeAttribute('aria-busy')
        list.replaceChildren()
      }else display()
    },
    reveal(){if(deferred)display()},
    reset,
    search(){reset();toggleSearch(true)},
  }
}
