// SPDX-License-Identifier: AGPL-3.0-or-later
import {el,btn,icon} from './controls.js'

// Inspect the photo without rewriting the crop or any export settings.
export function photoViewport(screen,history,original){
  const stage=screen.parentElement
  const before=el('img'),dock=el('div',null,'photo-view')
  before.alt='Unedited photo';before.hidden=dock.hidden=true
  before.className='photo-source'
  stage.append(before,dock)
  const points=new Map()
  let project,scale=1,x=0,y=0,start
  const compare=btn('',()=>toggle(before.hidden),'transition')
  const zoom=btn('1×',()=>setZoom(scale>=3?1:scale>=1.7?4:2))
  compare.setAttribute('aria-label','Compare with original')
  zoom.setAttribute('aria-label','Zoom photo preview')
  dock.append(...history,zoom,compare)
  function toggle(show){
    if(show){
      const image=original()
      before.src=image.currentSrc||image.src
    }
    before.hidden=!show
    compare.setAttribute('aria-pressed',show)
  }
  function draw(){
    const clamp=(n,d)=>Math.max(-d,Math.min(d,n))
    const w=screen.clientWidth,h=screen.clientHeight,k=Math.min(w/screen.width,h/screen.height)
    x=clamp(x,Math.max(0,(k*screen.width*scale-w)/2))
    y=clamp(y,Math.max(0,(k*screen.height*scale-h)/2))
    screen.style.transform=before.style.transform=scale===1?'':'translate('+x+'px,'+y+'px) scale('+scale+')'
    zoom.textContent=Number(scale.toFixed(1))+'×'
    zoom.title=scale===1?'Zoom in':'Inspect details · double-tap the photo to reset'
  }
  function setZoom(value){
    scale=Math.max(1,Math.min(5,value));draw()
  }
  function measure(){
    const [a,b=a]=points.values()
    const r=stage.getBoundingClientRect()
    return {cx:(a.clientX+b.clientX)/2-r.left-r.width/2,cy:(a.clientY+b.clientY)/2-r.top-r.height/2,
      distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),scale,x,y}
  }
  stage.addEventListener('pointerdown',e=>{
    if(dock.hidden||e.target.closest('button')||e.button!==0||points.size>1)return
    points.set(e.pointerId,e)
    stage.setPointerCapture(e.pointerId)
    start=measure()
  })
  stage.addEventListener('pointermove',e=>{
    if(!points.has(e.pointerId))return
    points.set(e.pointerId,e)
    const now=measure()
    const next=Math.max(1,Math.min(5,start.distance?start.scale*now.distance/start.distance:start.scale))
    x=now.cx-(start.cx-start.x)*next/start.scale
    y=now.cy-(start.cy-start.y)*next/start.scale
    setZoom(next)
  })
  function release(e){
    if(points.delete(e.pointerId)&&points.size)start=measure()
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,release)
  stage.addEventListener('dblclick',e=>{
    if(!dock.hidden&&!e.target.closest('button'))setZoom(scale===1?2:1)
  })
  new ResizeObserver(()=>{if(!dock.hidden)draw()}).observe(stage)
  return id=>{
    dock.hidden=!id
    if(project!==id){
      project=id;points.clear();before.removeAttribute('src');setZoom(1)
    }
    toggle(false)
    compare.hidden=!id||history.every(b=>b.disabled)
    zoom.hidden=!id
  }
}
