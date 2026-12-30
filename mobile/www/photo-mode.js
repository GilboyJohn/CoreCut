// SPDX-License-Identifier: AGPL-3.0-or-later
import {titleFonts} from './title-fonts.js'
import {$,btn,el,icon,open,close,primary,note,range,sheet,error} from './controls.js'
import {assets,picture} from './media.js'
import {frame} from './timeline.js'
import {looks} from './catalog.js'
import {corrections} from './retouch.js'
import {inspect} from './enhance.js'
import {deliver} from './save.js'
import {photoViewport} from './photo-viewport.js'
import {backUp} from './transfer.js'

// Keep still edits portable to the movie editor. Fit retains all four edges
// even when the image is between two of CoreCut's supported project ratios.
const ratios=['1:1','4:5','3:4','4:3','16:9','9:16','2:1']
const edges={HD:1280,FHD:1920,'4K':3840}
const aspect=ratio=>{const [w,h]=ratio.split(':');return w/h}
function prepare(m){
  const asset=assets.get(m.clips[0].key)
  if(m.clips.length!==1||asset.kind!=='img')throw Error('Choose one still photo to edit.')
  const ratio=asset.el.naturalWidth/asset.el.naturalHeight
  const distance=r=>Math.abs(Math.log(ratio/aspect(r)))
  m.ratio=ratios.reduce((best,r)=>distance(r)<distance(best)?r:best)
  m.clips[0].fit='Fit'
  m.photoEdit=true
}
function dimensions(ratio,quality){
  const edge=edges[quality],scale=aspect(ratio)
  return scale>=1?[edge,Math.round(edge/scale)]:[Math.round(edge*scale),edge]
}
function toolbar(name,id){
  const bar=el('div')
  bar.id=id
  bar.setAttribute('role','toolbar')
  bar.setAttribute('aria-label',name)
  bar.setAttribute('aria-controls',id==='photoGroups'?'photoTools':'screen')
  bar.setAttribute('focusgroup','toolbar wrap')
  if(!('focusGroup' in HTMLElement.prototype)){
    bar.addEventListener('focusin',e=>{
      for(const b of bar.children)b.tabIndex=b===e.target?0:-1
    })
    bar.onkeydown=e=>{
      const keys=[...bar.children],i=keys.indexOf(e.target)
      const dir=getComputedStyle(bar).direction==='rtl'?-1:1
      const next={Home:0,End:keys.length-1,ArrowLeft:i-dir,ArrowRight:i+dir}[e.key]
      if(typeof next!=='number')return
      e.preventDefault()
      keys[(next+keys.length)%keys.length].focus()
    }
  }
  return bar
}
function put(bar,label,glyph,fn){
  const button=btn(label,fn)
  button.type='button'
  button.prepend(typeof glyph==='string'?icon(glyph):glyph)
  if(!('focusGroup' in HTMLElement.prototype))button.tabIndex=bar.childElementCount?-1:0
  bar.append(button)
  return button
}
const filterProps=([light,contrast,sat,gray,sepia])=>({light,contrast,sat,gray,sepia,blur:0})

export function createPhotoMode({state,position,change,tools}){
  const editor=$('editor'),screen=$('screen')
  const actions=toolbar('Photo tools','photoTools'),groups=toolbar('Photo categories','photoGroups')
  const quality=btn('HD',chooseQuality,null,'photo-quality')
  quality.setAttribute('aria-haspopup','dialog')
  const save=btn('Save',savePhoto,null,'photo-save')
  const history=['undo','redo'].map(id=>{
    const b=btn('',()=>$(id).click(),id,'photo-history')
    b.setAttribute('aria-label',$(id).getAttribute('aria-label'))
    return b
  })
  const header=[quality,save]
  const viewport=photoViewport(screen,history,()=>picture(clip()))
  editor.querySelector('.bar').append(...header)
  editor.append(actions,groups)
  let project=null,groupName='Edit',preset='HD'
  const clip=()=>state().clips[0]
  function active(){
    const m=state()
    return m?.photoEdit===true&&m.clips.length===1&&!m.sound&&!clip().tiles&&assets.get(clip().key)?.kind==='img'
  }
  function sync(){
    const editing=active()
    editor.classList.toggle('photo-mode',editing)
    for(const node of [...header,actions,groups])node.hidden=!editing
    screen.setAttribute('aria-label',editing?'Photo preview':'Video preview')
    if(!editing){
      project=null;viewport(null)
      // Drop small preview canvases and their references on exit.
      actions.replaceChildren()
      return
    }
    if(project!==state().id){
      project=state().id
      preset='HD'
      chooseGroup('Edit')
      groups.scrollLeft=0
    }
    history[0].disabled=$('undo').disabled
    history[1].disabled=$('redo').disabled
    history[0].hidden=history[1].hidden=history.every(b=>b.disabled)
    viewport(project)
    updateQuality()
    if(groupName==='Filters')syncFilters()
    if(groupName==='Edit'||groupName==='Elements'){
      actions.firstElementChild.lastChild.textContent=state().overlay?'Overlay':'Add photo'
    }
  }
  function updateQuality(){
    quality.textContent=preset
    quality.setAttribute('aria-label','Photo quality '+preset)
    const [w,h]=dimensions(state().ratio,preset)
    quality.title=w+' × '+h+' PNG'
  }
  function chooseQuality(){
    const sizes=Object.keys(edges).map(key=>{
      const [w,h]=dimensions(state().ratio,key)
      const button=btn(key+' · '+w+' × '+h,()=>{preset=key;updateQuality();close()})
      button.setAttribute('aria-pressed',key===preset)
      return button
    })
    open('Photo quality',note('Save a PNG copy. Larger sizes use more memory and cannot restore missing detail.'),...sizes)
  }
  function savePhoto(){
    const m=state(),[w,h]=dimensions(m.ratio,preset)
    const progress=note('Rendering '+w+' × '+h+' PNG…')
    progress.setAttribute('role','status')
    open('Preparing photo',progress,btn('Cancel',close))
    const current=()=>progress.isConnected&&sheet.open&&state()===m
    // Paint from original media at output resolution on a separate canvas.
    // A cancelled or superseded render must never reopen the save sheet.
    requestAnimationFrame(()=>requestAnimationFrame(async()=>{
      if(!current())return
      const canvas=el('canvas')
      try{
        try{await titleFonts(m.titles)}catch{
          if(current())open('Title font unavailable',note('Try again after the editor has finished loading. Your photo is unchanged.'),primary('Retry',savePhoto))
          return
        }
        if(!current())return
        canvas.width=w;canvas.height=h
        const ctx=canvas.getContext('2d',{willReadFrequently:true})
        frame(ctx,picture(clip()),assets.get(m.overlay?.key)?.el,m,position())
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
        if(!current())return
        if(!blob?.size)throw Error()
        deliver(blob,'CoreCut-photo.png')
      }catch{
        if(current())open('Could not save photo',note('Try a smaller size or free some memory. Your edit is still open.'),
          primary('Photo quality',chooseQuality),btn('Back to editor',close))
      }finally{canvas.width=canvas.height=1}
    }))
  }

  function lighting(label,key){
    const c=clip(),smart=!key
    const values=smart?{amount:100}:{[key]:c[key]??0}
    let levels
    if(smart){
      try{levels=inspect(picture(c))}catch(e){error(e);return}
    }
    const changes=()=>{
      if(!smart)return {[key]:values[key]}
      const mix=values.amount/100
      const blend=k=>Math.round(c[k]+mix*(levels[k]-c[k]))
      return {light:blend('light'),contrast:blend('contrast')}
    }
    const canvas=el('canvas',null,'compare-frame')
    canvas.setAttribute('aria-label',label+' preview')
    ;[canvas.width,canvas.height]=dimensions(state().ratio,'HD').map(n=>Math.round(n/3))
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    const draw=()=>{
      const preview={...state(),clips:[{...c,...changes()}]}
      frame(ctx,picture(c),assets.get(preview.overlay?.key)?.el,preview,position())
    }
    const slider=smart?range('Strength',values,'amount',0,100,1,'%',draw):
      range(label,values,key,...corrections[key],key==='exposure'?.05:1,key==='exposure'?' EV':'%',draw)
    open(label,canvas,slider,primary('Apply',()=>change(()=>Object.assign(c,changes()))))
    draw()
  }
  function syncFilters(){
    for(const button of actions.children){
      const props=filterProps(looks[button.textContent])
      button.setAttribute('aria-pressed',Object.keys(props).every(k=>clip()[k]===props[k]))
      const ctx=button.firstChild.getContext('2d',{willReadFrequently:true})
      frame(ctx,picture(clip()),null,{clips:[{...clip(),...props,fit:'Fill'}],titles:[]},0)
    }
  }
  function movie(){
    change(()=>{delete state().photoEdit},0)
    $('play').focus({preventScroll:true})
  }
  function chooseGroup(name){
    groupName=name
    for(const button of groups.children)button.setAttribute('aria-pressed',button.textContent===name)
    actions.replaceChildren()
    if(name==='Filters'){
      for(const [label,look] of Object.entries(looks)){
        const thumb=el('canvas')
        thumb.width=thumb.height=96
        thumb.setAttribute('aria-hidden','true')
        put(actions,label,thumb,()=>change(()=>Object.assign(clip(),filterProps(look))))
      }
      syncFilters()
    }else if(name==='Retouch'){
      put(actions,'Retouch','tone',tools.retouch)
      for(const [label,glyph,key] of [
        ['Exposure','cog','exposure'],['Warmth','fx','temperature'],['Tint','filter','tint'],
        ['Shadows','overlay','shadows'],['Highlights','wand','highlights'],['Sharpness','frame','sharpness']
      ])put(actions,label,glyph,()=>lighting(label,key))
    }else if(name==='Edit'||name==='Elements'){
      put(actions,state().overlay?'Overlay':'Add photo','photo',tools.overlay)
      if(name==='Edit'){
        put(actions,'Enhance','wand',tools.enhance)
        put(actions,'Crop','transform',tools.crop)
        put(actions,'Adjust','adjust',tools.adjust)
        put(actions,'Smart lighting','cog',()=>lighting('Smart lighting'))
        put(actions,'Transform','crop',tools.transform)
        put(actions,'Ratio','frame',()=>$('ratio').click())
      }else{
        put(actions,'Text','text',tools.labels)
        put(actions,'Stickers','sticker',tools.stickers)
        put(actions,'Effects','fx',tools.effects)
      }
      put(actions,'Remove background','portrait',tools.keyColor)
    }else{
      put(actions,'Video editor','movie',movie)
      put(actions,'Back up project','up',()=>backUp(JSON.parse(JSON.stringify(state()))))
      put(actions,'Rename','text',()=>$('rename').click())
      put(actions,'Ratio','frame',()=>$('ratio').click())
      put(actions,'Filters','filter',tools.filter)
      put(actions,'Remove background','portrait',tools.keyColor)
    }
    actions.scrollLeft=0
  }
  for(const [name,glyph] of [['Filters','filter'],['Retouch','tone'],['Edit','adjust'],['Elements','sticker'],['Studio','orbit']]){
    put(groups,name,glyph,()=>chooseGroup(name))
  }
  sync()
  return {active,prepare,sync}
}
