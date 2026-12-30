// SPDX-License-Identifier: AGPL-3.0-or-later
import {playTake} from './footage.js'
import {sheetCover} from './loading.js'
import {$,icon} from './controls.js'

// Edit is a document scroll surface. Keep the full, untransformed header in
// flow, so folding the controls never changes the length of the gesture.
function collapse(reel){
  const feature=reel.parentElement, recent=$('recents')
  const slot=feature.querySelector('.starter-slot'),header=reel.querySelector('header')
  const native=!!CSS.registerProperty&&CSS.supports('(animation-timeline: scroll()) and (animation-range: 0% 100%)')
  if(native)feature.classList.add('scroll-linked')
  let distance=0,last=-1
  // A faded control must never intercept a tap or a keyboard shortcut.
  function conceal(element,away){
    if(element.inert===away)return
    if(away&&element.contains(document.activeElement))$('new').focus({preventScroll:true})
    element.inert=away
  }
  function update(){
    if(!distance)return
    const fraction=Math.max(0,Math.min(1,scrollY/distance))
    if(fraction===last)return
    last=fraction
    if(!native)feature.style.setProperty('--fold',fraction)
    conceal(header,fraction>=.55)
    conceal(recent,fraction>=.76)
    conceal(reel,fraction>=.9)
    feature.classList.toggle('folded',reel.inert)
  }
  function measure(){
    if(!feature.offsetHeight){distance=0;return}
    const compactTop=header.offsetTop+10
    distance=Math.max(1,feature.offsetHeight-compactTop-50)
    $('create').style.setProperty('--travel',distance+'px')
    feature.style.setProperty('--lift',(reel.offsetHeight-compactTop)+'px')
    feature.style.setProperty('--shrink',(slot.offsetHeight-50)+'px')
    last=-1
    update()
  }
  const size=new ResizeObserver(measure)
  for(const item of [feature,reel,slot])size.observe(item)
  window.addEventListener('scroll',update,{passive:true})
  measure()
}

export function initHero({templates,motion,montage,thumb}){
  const reel=$('heroReel'), sample=$('demo'), action=$('heroAction'), next=$('heroNext'), pause=$('heroPause')
  const art=reel.querySelector('.hero-art')
  sheetCover(art,'winter.webp')
  const panels=[...art.children]
  const ideas=[null,['Photo and video','Browse templates',templates],
    ['Pan and zoom','Add motion',motion],['Your best moments','Make a montage',montage]]
  for(const i of [6,9,10,12,14])art.querySelector('.prints').append(thumb(i))
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let current=0,paused=false,gesture=null,ignoreClick=false
  let showing=-1,clear=()=>{}
  const surfaces=['.portrait','.night','.road','.recap'].map(selector=>art.querySelector(selector))
  const refresh=()=>{
    const n=paused||document.hidden||reduced.matches||reel.inert||!reel.getClientRects().length?-1:current
    if(n===showing)return
    clear()
    showing=n
    if(n>=0)clear=playTake(surfaces[n],[72,73,75,74][n],{loop:true})
  }
  new ResizeObserver(refresh).observe(reel)
  new MutationObserver(refresh).observe(reel,{attributes:true,attributeFilter:['inert']})
  function playback(){
    refresh()
    reel.classList.toggle('paused',paused||document.hidden)
    pause.hidden=reduced.matches
    pause.setAttribute('aria-label',paused?'Play animation':'Pause animation')
    pause.replaceChildren(icon(paused?'play':'pause'))
  }
  pause.onclick=()=>{paused=!paused;playback()}
  document.addEventListener('visibilitychange',playback)
  reduced.addEventListener('change',playback)
  playback()

  const wrap=i=>(i+panels.length)%panels.length
  function caption(index){
    const idea=ideas[index]
    const focused=document.activeElement===sample||document.activeElement===action
    sample.hidden=!!idea
    action.hidden=!idea
    if(idea){
      action.firstElementChild.textContent=idea[0]
      action.querySelector('b').textContent=idea[1]
      action.onclick=idea[2]
    }
    next.setAttribute('aria-label','Next idea, '+(index+1)+' of '+panels.length)
    next.style.setProperty('--page',index)
    if(focused)(idea?action:sample).focus({preventScroll:true})
  }
  // Each scene is the width of the reel. Wrap the opposite edge without
  // cloning interactive content or translating the headline and search.
  const shifts=new Map()
  function place(position,animate){
    const delta=position-current
    for(let i=0;i<panels.length;i++){
      const panel=panels[i]
      let side=wrap(i-current)
      if(side>panels.length/2)side-=panels.length
      const end='translateX('+((side-delta)*100)+'%)'
      const from=panel.style.transform||'translateX('+(side*100)+'%)'
      shifts.get(panel)?.cancel()
      shifts.delete(panel)
      panel.style.transform=end
      if(animate&&!reduced.matches&&side*delta>=0&&Math.abs(side)<=1)
        shifts.set(panel,panel.animate([{transform:from},{transform:end}],{duration:300,easing:'cubic-bezier(.18,.72,.22,1)'}))
    }
  }
  function advance(step){
    place(current+step,true)
    current=wrap(current+step)
    for(const [i,panel] of panels.entries())panel.classList.toggle('current',i===current)
    reel.dataset.scene=current
    caption(current)
    refresh()
    // Park the far panel on the opposite side for the following swipe.
    const far=panels[wrap(current+2)]
    far.style.transform='translateX(200%)'
    panels[wrap(current-1)].style.transform='translateX(-100%)'
    panels[wrap(current+1)].style.transform='translateX(100%)'
  }
  place(0,false)
  next.onclick=()=>advance(1)
  reel.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    advance(e.key==='ArrowRight'?1:-1)
  })
  reel.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return
    ignoreClick=false
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,width:reel.clientWidth,drag:false}
  })
  reel.addEventListener('pointermove',e=>{
    const g=gesture
    if(!g||e.pointerId!==g.id)return
    const dx=g.x-e.clientX,dy=g.y-e.clientY
    if(!g.drag){
      if(Math.max(Math.abs(dx),Math.abs(dy))<8)return
      if(Math.abs(dy)>=Math.abs(dx)){gesture=null;return}
      reel.setPointerCapture(g.id)
      ignoreClick=g.drag=true
    }
    g.shift=Math.max(-1,Math.min(1,dx/g.width))
    if(!reduced.matches){
      place(current+g.shift,false)
      const preview=Math.abs(g.shift)>.35?Math.sign(g.shift):0
      if(preview!==(g.preview||0)){
        caption(wrap(current+preview))
        g.preview=preview
      }
    }
  })
  function release(e){
    // Changing implicit touch capture from a caption to the reel also fires
    // lostpointercapture on the caption. Only a loss on the reel ends a drag.
    if(e.type==='lostpointercapture'&&e.target!==reel)return
    if(!gesture||gesture.id!==e.pointerId)return
    const {drag,shift}=gesture
    gesture=null
    if(drag)advance(e.type==='pointerup'&&Math.abs(shift)>.16?Math.sign(shift):0)
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])reel.addEventListener(event,release)
  reel.addEventListener('click',e=>{
    if(ignoreClick&&e.detail){e.preventDefault();e.stopPropagation();ignoreClick=false}
  },true)
  collapse(reel)
}
