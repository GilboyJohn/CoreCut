// SPDX-License-Identifier: AGPL-3.0-or-later
// Time is source time, never wall time. A seek, split or export at the same
// source frame must have exactly the same particle positions.
import {animated,fixed,entrances,drawTreatment,drawEntrance} from './visual-motion.js'
import {storyEffects,storyMoving,storyEntrances,storyLayer,storyEntrance} from './story-motion.js'
const originalMotion=['Snow drift','City bokeh','Gate dust','Lens sweep','Speed rays','Sun shutters']
export const movingEffects=[...originalMotion,...animated,...storyMoving]
export const extraEffects=[...originalMotion,'Focus guides','Newsprint','Silver matte','Apricot sky','Night neon','Paper border',
  ...animated,...fixed,...storyEffects]
export const extraTransitions=['Diamond','Cascade','Mosaic','Corners','Folding fan','Sawtooth',
  'Bubble grid','Venetian','Corkscrew','Bounce','Card turn','Center split',...entrances,...storyEntrances]
export const editorEffects=['None','Vignette','Warm wash','Cool wash','Letterbox','Soft matte','Orbit',
  'Light leak','Twilight','Scanlines',...extraEffects]
export const editorTransitions=['Cut','Fade','Flash','Slide','Wipe','Iris','Rise','Push in','Blinds',
  'Diagonal','Doors','Wheel',...extraTransitions]
const turn=2*Math.PI
const fract=n=>n-Math.floor(n)
const noise=i=>fract(3717.97*Math.sin(i*17.21+1.8))
const progress=n=>Math.max(0,Math.min(1,n))

// The caller saves and restores canvas state and sets the effect strength.
// Bound the number of paths independently of the source resolution.
export function paintEffect(ctx,name,time,clip){
  if(storyEffects.includes(name))return storyLayer(ctx,name,time,ctx.canvas.width,ctx.canvas.height)
  if(animated.includes(name)||fixed.includes(name))return drawTreatment(ctx,name,time,clip)
  const {width:w,height:h}=ctx.canvas
  const s=Math.min(w,h),d=Math.hypot(w,h)
  if(name==='City bokeh'||name==='Snow drift'||name==='Gate dust'){
    const glow=name==='City bokeh',dust=name==='Gate dust'
    if(!dust)ctx.globalCompositeOperation='screen'
    const tick=dust?Math.floor(time*11):0
    const palette=['#ffe7a9','#8edaff','#ff947a','#f4a4fb']
    for(let i=0;i<(glow?22:dust?54:94);i++){
      const z=noise(i+1),seed=i+tick*131
      const r=glow?s*(.022+z*.09):dust?s*(.0008+z*.002):s*(.0015+z*z*.005)
      const shift=dust?0:Math.sin(time*(.32+z*.4)+i)*.053
      const x=(w+2*r)*fract(noise(seed+125)+shift)-r
      const speed=dust?0:(glow?-.037:.14)*(.35+z)
      const y=(h+2*r)*fract(noise(seed+542)+time*speed)-r
      if(glow){
        const light=ctx.createRadialGradient(x,y,0,x,y,r),color=palette[i%4]
        light.addColorStop(0,color+'65');light.addColorStop(.86,color+'36')
        light.addColorStop(.93,color+'66');light.addColorStop(1,color+'00')
        ctx.fillStyle=light
      }else ctx.fillStyle=dust&&i%4===0?'#36190377':z>.48?'#ffffffe6':'#fffeff80'
      ctx.beginPath();ctx.arc(x,y,r,0,turn);ctx.fill()
    }
  }else if(name==='Lens sweep'){
    const x=w*(.5+.65*Math.sin(time*.95)),y=h*(.25+.16*Math.cos(time*1.9))
    ctx.globalCompositeOperation='screen'
    ctx.translate(x,y);ctx.scale(1,.13)
    const light=ctx.createRadialGradient(0,0,0,0,0,w*.85)
    light.addColorStop(0,'#fff9da');light.addColorStop(.09,'#8fdafaaf')
    light.addColorStop(1,'#3989ff00')
    ctx.fillStyle=light;ctx.fillRect(-w,-w,2*w,2*w)
  }else if(name==='Speed rays'){
    ctx.translate(w/2,h/2)
    ctx.fillStyle='#ffffff97';ctx.beginPath()
    for(let i=0;i<64;i++){
      const r=s*(.25+.31*noise(i)+.075*Math.sin(time*7+i))
      ctx.rotate(turn/64);ctx.moveTo(r,0);ctx.lineTo(d*.51,d*.005);ctx.lineTo(d*.51,-d*.005)
    }
    ctx.fill()
  }else if(name==='Sun shutters'){
    ctx.translate(w/2,h/2);ctx.rotate(-.42);ctx.globalCompositeOperation='overlay'
    const width=d/12,offset=Math.sin(time*.8)*width*.66
    for(let i=-7;i<=7;i++){
      const x=i*width+offset
      const light=ctx.createLinearGradient(x,0,x+width,0)
      for(const [at,color] of [[0,'#40281380'],[.25,'#40281380'],[.42,'#ffda88af'],[.84,'#ffdfa4af'],[1,'#40281380']])light.addColorStop(at,color)
      ctx.fillStyle=light;ctx.fillRect(x,-d,width,d*2)
    }
  }else if(name==='Focus guides'){
    ctx.lineWidth=Math.max(1,s*.004);ctx.strokeStyle='#ffffffed';ctx.beginPath()
    for(const a of [-1,1])for(const b of [-1,1]){
      const x=w*(.5+a*.423),y=h*(.5+b*.423)
      ctx.moveTo(x-a*s*.093,y);ctx.lineTo(x,y);ctx.lineTo(x,y-b*s*.093)
      ctx.moveTo(w/2+a*s*.025,h/2);ctx.lineTo(w/2,h/2);ctx.lineTo(w/2,h/2+b*s*.025)
    }
    ctx.stroke()
  }else if(name==='Newsprint'){
    const pitch=Math.max(4,Math.max(w,h)/90)
    ctx.fillStyle='#27132a80';ctx.beginPath()
    for(let j=0;j*pitch<h;j++)for(let x=(j%2)*pitch;x<w;x+=pitch*2){
      ctx.moveTo(x+pitch*.37,j*pitch);ctx.arc(x,j*pitch,pitch*.37,0,turn)
    }
    ctx.fill()
  }else if(name==='Paper border'){
    ctx.lineWidth=s*.07;ctx.strokeStyle='#faf7ed';ctx.strokeRect(0,0,w,h)
    ctx.fillStyle='#faf7ed';ctx.fillRect(0,h-s*.095,w,s*.095)
  }else{
    const silver=name==='Silver matte',warm=name==='Apricot sky'
    const colors=silver?['#323232','#bcbcbc','#616161']:warm?['#fa8c50','#ffe3b0','#6a386a']:['#ec31ac','#4336a0','#06e8dc']
    const tint=ctx.createLinearGradient(0,0,warm?0:w,h)
    colors.forEach((c,i)=>tint.addColorStop(i*.5,c))
    ctx.globalCompositeOperation=silver?'color':'soft-light'
    ctx.fillStyle=tint;ctx.fillRect(0,0,w,h)
  }
}

// These are clip entrances, not between-clip overlaps. Skip all masks and
// transforms once complete so the end frame is the unmodified picture.
export function enter(ctx,name,t){
  if(t>=1)return
  if(t<=0){ctx.globalAlpha=0;return}
  if(storyEntrances.includes(name))return storyEntrance(ctx,name,t,ctx.canvas.width,ctx.canvas.height)
  if(entrances.includes(name))return drawEntrance(ctx,name,t)
  const {width:w,height:h}=ctx.canvas
  const cx=w/2,cy=h/2
  if(name==='Corkscrew'||name==='Bounce'||name==='Card turn'){
    ctx.translate(cx,cy)
    if(name==='Corkscrew'){ctx.rotate((t-1)*1.22);ctx.scale(t,t)}
    if(name==='Bounce')ctx.translate(0,-h*(1-t)**2*Math.cos(t*7.1))
    if(name==='Card turn')ctx.scale(Math.sin(t*Math.PI/2),1)
    ctx.translate(-cx,-cy)
    return
  }
  ctx.beginPath()
  if(name==='Diamond'){
    ctx.moveTo(cx,cy-t*h);ctx.lineTo(cx+t*w,cy);ctx.lineTo(cx,cy+t*h);ctx.lineTo(cx-t*w,cy);ctx.closePath()
  }else if(name==='Cascade'){
    for(let i=0;i<8;i++){
      const u=progress(t*1.7-i*.1)
      ctx.rect(i%2?w*(1-u):0,i*h/8,u*w,h/8+1)
    }
  }else if(name==='Mosaic'||name==='Bubble grid'){
    const bw=w/6,bh=h/6
    for(let i=0;i<6;i++)for(let j=0;j<6;j++){
      const u=progress(t*1.6-.06*(i+j)),x=(i+.5)*bw,y=(j+.5)*bh
      if(!u)continue
      if(name==='Mosaic')ctx.rect(x-u*(bw+.8)/2,y-u*(bh+.8)/2,u*(bw+.8),u*(bh+.8))
      else{
        const r=(Math.hypot(bw,bh)/2+.7)*u
        ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,turn)
      }
    }
  }else if(name==='Corners'){
    for(const x of [0,w])for(const y of [0,h]){
      ctx.moveTo(x,y);ctx.lineTo(x+(x?-w:w)*t,y);ctx.lineTo(x,y+(y?-h:h)*t);ctx.closePath()
    }
  }else if(name==='Folding fan'){
    const r=Math.hypot(w,h)
    for(let i=0;i<6;i++){
      ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,i*turn/6,(i+t)*turn/6);ctx.closePath()
    }
  }else if(name==='Sawtooth'){
    ctx.moveTo(0,0)
    for(let i=0;i<=20;i++)ctx.lineTo((1.12*t-(i%2)*.12)*w,i*h/20)
    ctx.lineTo(0,h);ctx.closePath()
  }else if(name==='Venetian'){
    for(let i=0;i<10;i++)ctx.rect(0,(i+(1-t)/2)*h/10,w,(h/10+1)*t)
  }else if(name==='Center split'){
    ctx.rect(0,cy*(1-t),w,h*t);ctx.rect(cx*(1-t),0,w*t,h)
  }
  ctx.clip()
}
