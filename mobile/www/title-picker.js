// SPDX-License-Identifier: AGPL-3.0-or-later
import {el,btn,open} from './controls.js'
import {loadFace,familyOptions,familyCSS} from './title-fonts.js'
import {designs} from './words-layouts.js'
import {templateCard,compose} from './words-shelf.js'

export function facePicker(item,field){
  const row=el('div',null,'face-picker')
  const label=el('label','Typeface'),select=el('select')
  select.id='title-family'
  label.htmlFor=select.id
  familyOptions(select,item.font)
  const specimen=el('output',null,'face-example')
  specimen.setAttribute('aria-hidden','true')
  const status=el('span')
  status.setAttribute('role','status')
  const paint=()=>{
    specimen.textContent=field.value.trim().split('\n')[0]||'Aa  0123'
  }
  function choose(){
    item.font=select.value
    const name=item.font
    specimen.style.fontFamily=familyCSS(name)
    paint()
    status.textContent=''
    loadFace(name)?.catch(()=>{
      if(name===item.font)status.textContent='Font unavailable. Select another typeface or retry.'
    })
  }
  field.addEventListener('input',paint)
  select.onchange=choose
  choose()
  row.append(label,select,specimen,status)
  return row
}

// One page at a time keeps canvas memory bounded on a phone. Search matches
// the editable words too, so an author can find a design by its second line.
export function titleGallery(api,back){
  const root=el('div',null,'title-browser')
  const search=el('input')
  search.type='search'
  search.placeholder='Search titles or fonts'
  search.setAttribute('aria-label',search.placeholder)
  const categories=el('select')
  categories.setAttribute('aria-label','Template category')
  const list=designs.filter(d=>d.lines.length>1)
  categories.add(new Option('All templates',''))
  for(const category of new Set(list.map(d=>d.category)))categories.add(new Option(category,category))
  const grid=el('div',null,'title-cards')
  const note=el('span')
  note.setAttribute('role','status')
  const size=12
  let start=0
  const previous=btn('Previous',()=>{start-=size;render(true)})
  const next=btn('Next',()=>{start+=size;render(true)})
  const change=()=>{start=0;render()}
  search.oninput=change
  categories.onchange=change
  const pagination=el('div',null,'title-pages')
  pagination.append(previous,note,next)
  const card=(label,canvas,fn)=>{
    const b=btn('',fn)
    b.append(canvas,el('span',label))
    return b
  }
  function show(){
    open('Text templates',root)
  }
  function render(moveFocus=false){
    const needle=search.value.toLowerCase().trim()
    const results=list.filter(d=>(!categories.value||categories.value===d.category)&&
      [d.category,d.name,...d.lines.flatMap(l=>[l.font,l.value])].join(' ').toLowerCase().includes(needle))
    grid.replaceChildren()
    for(const design of results.slice(start,start+size)){
      grid.append(templateCard(design,card,()=>compose(api,design,show)))
    }
    previous.disabled=start===0
    next.disabled=start+size>=results.length
    note.textContent=results.length?(start+1)+'–'+Math.min(start+size,results.length)+' of '+results.length:'No matches'
    if(moveFocus)grid.firstElementChild?.focus()
  }
  const filters=el('div',null,'title-filters')
  filters.append(search,categories)
  root.append(btn('Back to text',back),filters,pagination,grid)
  render()
  show()
}
