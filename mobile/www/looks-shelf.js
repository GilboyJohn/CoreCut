// SPDX-License-Identifier: AGPL-3.0-or-later
import {pictureSource} from './loading.js'
import {el,btn} from './controls.js'
import {looks} from './catalog.js'

// Reuse CoreCut's calibrated grades. Switching variants always starts from
// the same original clips so a drag across the choices cannot stack edits.
export function applyLook(model,name,transition){
  const [light,contrast,sat,gray,sepia]=looks[name]
  const clips=model.clips.map((c,i)=>({...c,light,contrast,sat,gray,sepia,
    transition:i&&transition?transition:c.transition}))
  return {...model,clips}
}
export function looksShelf({model,thumbnail,preview,finish}){
  const shelf=el('section',null,'looks-shelf')
  shelf.setAttribute('aria-label','AutoCut looks')
  const categories=el('div',null,'look-types')
  const choices=el('div',null,'look-options')
  const done=btn('Done',()=>finish(true))
  const music=btn('Replace music',()=>finish(true,true),'audio')
  const meta=el('div',null,'look-controls')
  const cancel=btn('Cancel',()=>finish(false))
  meta.append(cancel,music,done)
  const names=Object.keys(looks).filter(n=>n!=='Original')
  let chosen,chosenMove
  function show(start,move){
    const edit=btn('Edit',()=>finish(true),'edit')
    choices.replaceChildren(edit)
    const list=move?[...names.slice(start),...names.slice(0,start)].slice(0,6):names
    for(const name of list){
      const [light,contrast,sat,gray,sepia]=looks[name]
      const b=btn(name,()=>{
        chosen=name;chosenMove=move
        preview(applyLook(model,name,move))
        for(const item of choices.children)item.setAttribute('aria-pressed',item===b)
      })
      const img=el('img')
      img.alt='';pictureSource(img,thumbnail)
      img.style.filter='brightness('+light+'%) contrast('+contrast+'%) saturate('+sat+'%) grayscale('+gray+'%) sepia('+sepia+'%)'
      b.prepend(img)
      b.setAttribute('aria-pressed',name===chosen&&move===chosenMove)
      choices.append(b)
    }
    choices.scrollLeft=0
  }
  for(const [i,[name,transition]] of [['For you',null],['Recap','Wipe'],['Daily','Fade'],['Selfie','Slide'],['Travel','Rise'],['Moments','Iris']].entries()){
    const tab=btn(name,()=>{
      for(const item of categories.children)item.setAttribute('aria-pressed',item===tab)
      show((i-1)*4,transition)
    })
    tab.setAttribute('aria-pressed',!i)
    categories.append(tab)
  }
  shelf.append(categories,choices,meta)
  show(0)
  return shelf
}
