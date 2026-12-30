// SPDX-License-Identifier: AGPL-3.0-or-later
// Picture treatments operate on the current, already graded frame. Animation
// is a function of source seconds, including after a split or a seek.
import {subjectMask} from './retouch.js'

export const subjectStyles=['White outline','Neon outline','Ember outline','Echo outline',
  'Spotlight','Silhouette','Ghost print','Body glow']
export const animated=[
  'Handheld','Drift zoom','Double vision','Zoom trails','Wave glass','Signal tear','Tape roll',
  'Prism shift','Rolling mirror','Spin echo','Dream pulse','Ripple lens','Echo tunnel','Shutter jump',
  'Rain streaks','Fireflies','Falling leaves','Star dust','Confetti','Heart shower','Bubble rise',
  'Light prism','Sun halo','Flare ring','Light bars','Shooting stars','Film weave','Camcorder',
  'Countdown','Glitch','Lightning','Sparkles','Frost','Candlelight','Fireworks','Falling petals',
  'Echo outline','Body glow'
]
export const fixed=[
  'Four up','Mirror wall','Twin screen','Film strip','Pixel blocks','Soft focus','Edge echo',
  'Negative','Neon print','Cyan print','X-ray','White mount','Round lens','Corner tape',
  'White outline','Neon outline','Ember outline','Spotlight','Silhouette','Ghost print'
]
export const entrances=[
  'Slide left','Drop','Drift right','Drift up','Whip down','Whip left','Zoom out','Snap zoom',
  'Turn left','Turn right','Flip up','Swing','Rebound','Fold corner','Swing open','Tilt in',
  'Wipe left','Wipe up','Wipe down','Slant','Curtain','Cross cut','Pinch','Shutters',
  'Checker','Rain tiles','Ladder','Pixels','Ribbon','Zipper','Ripple','Brush',
  'Split circle','Star','Hexagon','Heart','Portholes','Clock back','Snowball','Venus',
  'Sunrise','Prism','Aurora','Film burn','Glint','Gold dust','Shards','Frost wipe'
]

const tau=2*Math.PI
const wrap=v=>v-Math.floor(v)
const clamp=v=>Math.max(0,Math.min(1,v))
const random=k=>wrap(Math.sin(13.561*k+2.16)*43758.5453)

function heart(ctx,x,y,r){
  ctx.moveTo(x,y+r)
  ctx.bezierCurveTo(x-r*.25,y+.65*r,x-r*1.27,y-.02*r,x-r*.9,y-.62*r)
  ctx.bezierCurveTo(x-r*.6,y-1.09*r,x-r*.12,y-.89*r,x,y-.42*r)
  ctx.bezierCurveTo(x+r*.12,y-.89*r,x+r*.6,y-1.09*r,x+r*.9,y-.62*r)
  ctx.bezierCurveTo(x+r*1.27,y-.02*r,x+r*.25,y+.65*r,x,y+r)
  ctx.closePath()
}

// Copy only when repeated draws would otherwise read their own results.
// Keep the overlay buffer bounded even for 4K stills.
let buffer
function copy(ctx,limit=1536){
  const {width:w,height:h}=ctx.canvas
  const scale=Math.min(1,limit/Math.max(w,h))
  const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale))
  buffer??=document.createElement('canvas')
  if(buffer.width!==width||buffer.height!==height){buffer.width=width;buffer.height=height}
  const dest=buffer.getContext('2d')
  dest.globalCompositeOperation='copy'
  dest.drawImage(ctx.canvas,0,0,width,height)
  return buffer
}

function shower(ctx,name,time,w,h,s){
  const rain=name==='Rain streaks',spark=name==='Star dust',meteor=name==='Shooting stars'
  const fire=name==='Fireflies',bubble=name==='Bubble rise',leaves=name==='Falling leaves'
  const petals=name==='Falling petals',up=bubble||fire||spark
  const colors=leaves?['#ffc352','#da5622','#ffa62d']:['#fff060','#eb7392','#6ed8f7','#ef786b','#8df1b8']
  if(fire||spark||meteor)ctx.globalCompositeOperation='screen'
  const count=rain?110:meteor?14:bubble?23:fire?47:60
  for(let i=0;i<count;i++){
    const phase=random(i+5),z=random(i+410),speed=(.45+z)*(rain?.84:meteor?.42:up?.095:.18)
    const radius=s*(.006+z*.021)
    const y=wrap(random(i)+time*speed)
    const x=wrap(phase+(rain?-.19*y:meteor?-.54*y:.055*Math.sin(time*1.26+i)))
    const px=x*(w+2*radius)-radius,py=(up?1-y:y)*(h+2*radius)-radius
    ctx.fillStyle=colors[i%colors.length]
    ctx.beginPath()
    if(rain||meteor){
      const r=radius*(meteor?7:2)
      ctx.lineWidth=Math.max(.6,s*.0018*z)
      ctx.strokeStyle=meteor?'#fffef7cb':'#e7f7ff9b'
      ctx.moveTo(px,py);ctx.lineTo(px+(meteor?.54:.19)*r,py-r);ctx.stroke()
    }else if(bubble){
      const r=radius*2
      ctx.strokeStyle='#deffffb9';ctx.lineWidth=s*.002
      ctx.arc(px,py,r,0,tau);ctx.stroke()
      ctx.beginPath();ctx.lineWidth=s*.004;ctx.strokeStyle='white'
      ctx.arc(px,py,r*.8,3.5,4.45);ctx.stroke()
    }else if(fire){
      const r=radius*1.6
      const g=ctx.createRadialGradient(px,py,0,px,py,r)
      g.addColorStop(0,'#fff79c');g.addColorStop(.24,'#ffd84375');g.addColorStop(1,'#ffd84300')
      ctx.fillStyle=g;ctx.fillRect(px-r,py-r,r*2,r*2)
    }else if(spark){
      const r=radius*(.78+.54*Math.sin(i+time*3))
      ctx.fillStyle='#fffbd2'
      for(let j=0;j<8;j++){
        const a=j*tau/8,len=j%2?r*.26:r
        ctx.lineTo(px+len*Math.cos(a),py+len*Math.sin(a))
      }
      ctx.fill()
    }else if(name==='Heart shower'){
      ctx.fillStyle=i%2?'#ff4866':'#ffafc2';heart(ctx,px,py,radius);ctx.fill()
    }else if(leaves||petals){
      if(petals)ctx.fillStyle=i%2?'#ffdbe8':'#ff7899'
      ctx.ellipse(px,py,radius*.54,radius*1.2,i+Math.sin(time*2+i),0,tau)
      ctx.fill()
    }else{
      ctx.save();ctx.translate(px,py);ctx.rotate(time*2+phase*tau)
      ctx.fillRect(-radius/2,-radius*.28,radius,radius*.56*Math.cos(time*3+i))
      ctx.restore()
    }
  }
}

function glow(ctx,name,time,w,h,s){
  const ring=name==='Flare ring',halo=name==='Sun halo'
  const x=w*(.5+.41*Math.sin(time*.85)),y=h*(.31+.17*Math.sin(time*1.8))
  ctx.globalCompositeOperation='screen'
  if(ring||halo){
    const r=(ring?.32:.88)*s
    const g=ctx.createRadialGradient(x,y,0,x,y,r)
    const colors=ring?[[0,'#19154500'],[.68,'#152af811'],[.79,'#6198ffa2'],[.81,'#ffc8a8'],[1,'#ff867100']]:
      [[0,'#fffce7'],[.18,'#ffd272ba'],[.54,'#ff873d5b'],[1,'#f24c2100']]
    for(const [pos,color] of colors)g.addColorStop(pos,color)
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
  }else{
    const bars=name==='Light bars'
    ctx.translate(x,y);ctx.rotate(bars?.28:-.62)
    const d=Math.hypot(w,h)
    const colors=bars?['#368aff','#35f9cc','#fe609d']:['#ff5275','#fff366','#65ffd7','#585fff']
    colors.forEach((color,i)=>{
      const a=(i-1)*s*(bars?.22:.065)
      const b=bars?s*.068:s*.19
      const g=ctx.createLinearGradient(a-b,0,a+b,0)
      g.addColorStop(0,color+'00');g.addColorStop(.5,color+'cc');g.addColorStop(1,color+'00')
      ctx.fillStyle=g;ctx.fillRect(a-b,-d,2*b,2*d)
    })
  }
}

function borders(ctx,name,time,w,h,s){
  if(name==='Round lens'){
    ctx.fillStyle='#050307'
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.arc(w/2,h/2,s*.467,0,tau)
    ctx.fill('evenodd')
  }else if(name==='White mount'||name==='Corner tape'){
    ctx.fillStyle='#fffbf1'
    if(name==='Corner tape'){
      for(const x of [0,w])for(const y of [0,h]){
        ctx.save();ctx.translate(x,y);ctx.rotate((x>0)===(y>0)?-.785:.785)
        ctx.fillRect(-s*.17,(y?-1:1)*s*.076-s*.035,s*.34,s*.07);ctx.restore()
      }
    }else{
      ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=s*.13
      ctx.strokeRect(0,0,w,h)
    }
  }else if(name==='Camcorder'){
    ctx.fillStyle='#ff4f46';ctx.beginPath();ctx.arc(w*.088,h*.12,s*.022,0,tau);ctx.fill()
    ctx.fillStyle='#fff';ctx.font='bold '+s*.051+'px monospace'
    ctx.textBaseline='middle'
    ctx.fillText('REC',w*.088+s*.041,h*.12)
    ctx.textAlign='right'
    const two=n=>String(Math.floor(n)%60).padStart(2,'0')
    ctx.fillText(two(time/60)+':'+two(time)+':'+two(time*30%30),w*.93,h*.88)
  }else{
    ctx.fillStyle='#070805'
    const slip=name==='Film weave'?wrap(time*1.9):0
    for(const x of [0,w-s*.074]){
      ctx.fillRect(x,0,s*.074,h)
      ctx.fillStyle='#d3c7ad'
      for(let j=-1;j<14;j++)ctx.fillRect(x+s*.016,(j+.23+slip)*h/14,s*.042,h*.038)
      ctx.fillStyle='#070805'
    }
    if(name==='Film weave'){
      ctx.fillStyle='#fff9c880'
      for(let i=0;i<4;i++)ctx.fillRect(w*random(i+Math.floor(time*8)),0,s*.0016,h)
    }
  }
}

// Reuse the local cutout matte, never a face profile or stored image.
// The mask is deliberately coarse. A busy background can confuse it.
let maskBrush
function subject(ctx,name,time,w,h,clip){
  const scale=Math.min(1,192/Math.max(w,h))
  const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale))
  maskBrush??=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
  const canvas=maskBrush.canvas
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
  maskBrush.globalCompositeOperation='copy'
  maskBrush.drawImage(ctx.canvas,0,0,width,height)
  const frame=maskBrush.getImageData(0,0,width,height),pixels=frame.data
  const body=clip?.portrait?.Body
  const mask=subjectMask(pixels,width,{subjectX:clip?.subjectX??body?.x??50,subjectY:clip?.subjectY??body?.y??50,
    tolerance:clip?.tolerance??18,softness:clip?.softness??15},true)
  if(!mask.some(a=>a>127))return
  const glow=name==='Body glow',echo=name==='Echo outline'
  const r=Math.max(1,Math.round(Math.min(width,height)*(echo?.05+.019*Math.sin(time*4):.018)))
  const rgb=name==='Neon outline'?[24,255,238]:name==='Ember outline'?[255,96,12]:
    echo?[251,82,188]:glow?[255,230+20*Math.sin(time*3),110]:[255,255,255]
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i++){
    const at=i*4
    if(name==='Ghost print'){
      pixels[at+3]=mask[i]
      continue
    }
    if(name==='Spotlight'||name==='Silhouette'){
      pixels[at]=pixels[at+1]=pixels[at+2]=0
      pixels[at+3]=name==='Spotlight'?(255-mask[i])*.86:mask[i]
      continue
    }
    const edge=Math.max(mask[i+Math.min(r,width-1-x)],mask[i-Math.min(x,r)],
      mask[i+Math.min(r,height-1-y)*width],mask[i-Math.min(y,r)*width])-mask[i]
    pixels[at]=rgb[0];pixels[at+1]=rgb[1];pixels[at+2]=rgb[2]
    pixels[at+3]=glow?edge+mask[i]*(.24+.18*Math.cos(time*3)):edge
  }
  maskBrush.putImageData(frame,0,0)
  if(name==='Ghost print'){
    ctx.globalAlpha*=.62
    ctx.drawImage(canvas,-w*.15,0,w,h);ctx.drawImage(canvas,w*.15,0,w,h)
  }else{
    if(glow)ctx.globalCompositeOperation='screen'
    ctx.drawImage(canvas,0,0,w,h)
  }
}

function accents(ctx,name,time,w,h,s){
  ctx.globalCompositeOperation='screen'
  if(name==='Countdown'){
    const x=w/2,y=h/2,r=s*.38
    ctx.lineWidth=s*.022;ctx.strokeStyle='#ffdb7d'
    ctx.beginPath();ctx.arc(x,y,r,-tau/4,tau*(.75-wrap(time)));ctx.stroke()
    ctx.fillStyle='white';ctx.font='bold '+s*.43+'px sans-serif'
    ctx.textBaseline='middle';ctx.textAlign='center'
    ctx.fillText(String(Math.max(0,5-Math.floor(time))),x,y+s*.018)
  }else if(name==='Lightning'){
    const seed=Math.floor(time*6),x=w*(.5+.21*Math.sin(seed))
    ctx.strokeStyle='#b5ddff';ctx.lineWidth=s*.009;ctx.beginPath()
    ctx.moveTo(x,0)
    for(let i=1;i<=21;i++)ctx.lineTo(x+(random(i+seed*4)-.5)*w*.2,i*h/21)
    ctx.stroke();ctx.lineWidth=s*.003;ctx.strokeStyle='white';ctx.stroke()
  }else if(name==='Glitch'){
    const tick=Math.floor(time*7)
    for(let i=0;i<26;i++){
      ctx.fillStyle=['#00ffff91','#e8008b9c','#e4fc1875'][i%3]
      ctx.fillRect(w*(random(tick+i)-.08),h*random(tick+i+7),w*random(i)*.49,h*(.004+.043*random(31+i)))
    }
  }else if(name==='Fireworks'||name==='Sparkles'){
    const burst=name==='Fireworks'
    for(let i=0;i<(burst?4:30);i++){
      const x=w*random(83+i),y=h*random(211+i)*(burst?.65:1)
      const t=wrap(time*.67+random(i))
      const r=s*(burst?.175*t:.036*Math.sin(t*Math.PI))
      ctx.strokeStyle=['#ffda87','#76f8db','#ff77c1','#ffffff'][i%4]
      ctx.lineWidth=s*.0038;ctx.beginPath()
      const count=burst?21:4
      for(let j=0;j<count;j++){
        const a=tau*j/count,dx=r*Math.cos(a),dy=r*Math.sin(a)
        ctx.moveTo(x+dx*(burst?.6:0),y+dy*(burst?.6:0));ctx.lineTo(x+dx,y+dy)
      }
      ctx.stroke()
    }
  }else{
    const frost=name==='Frost'
    const x=frost?w/2:w*.5+w*.25*Math.sin(time),y=frost?h/2:h
    const d=Math.hypot(w,h)*(.6+.04*Math.sin(time*4.2))
    const g=ctx.createRadialGradient(x,y,0,x,y,d)
    g.addColorStop(0,frost?'#62ccff00':'#ffcc70')
    g.addColorStop(.42,frost?'#81dcff00':'#fa6f0f69')
    g.addColorStop(1,frost?'#bbecff':'#eb631700')
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
  }
}

export function drawTreatment(ctx,name,time,clip){
  const {width:w,height:h}=ctx.canvas
  const s=Math.min(w,h),phase=Math.sin(time*3.48)
  if(subjectStyles.includes(name)){
    subject(ctx,name,time,w,h,clip)
  }else if(['Countdown','Lightning','Glitch','Fireworks','Sparkles','Frost','Candlelight'].includes(name)){
    accents(ctx,name,time,w,h,s)
  }else if(['Rain streaks','Fireflies','Falling leaves','Star dust','Confetti','Heart shower','Bubble rise','Shooting stars','Falling petals'].includes(name)){
    shower(ctx,name,time,w,h,s)
  }else if(['Sun halo','Flare ring','Light bars','Light prism'].includes(name)){
    glow(ctx,name,time,w,h,s)
  }else if(['Film strip','Film weave','White mount','Round lens','Corner tape','Camcorder'].includes(name)){
    borders(ctx,name,time,w,h,s)
  }else if(['Negative','X-ray','Cyan print','Neon print'].includes(name)){
    const negative=name==='Negative'||name==='X-ray'
    ctx.globalCompositeOperation=negative?'difference':'color'
    ctx.fillStyle=negative?'#ffffff':name==='Cyan print'?'#00b7ee':'#ff1e91'
    ctx.fillRect(0,0,w,h)
    if(name==='X-ray'){
      ctx.globalCompositeOperation='color';ctx.fillStyle='#57b3ff';ctx.fillRect(0,0,w,h)
    }
  }else if(name==='Pixel blocks'||name==='Soft focus'){
    const soft=name==='Soft focus'
    const src=copy(ctx,soft?20:34)
    ctx.imageSmoothingEnabled=soft
    ctx.drawImage(src,0,0,w,h)
  }else if(['Handheld','Shutter jump','Drift zoom','Dream pulse','Double vision','Rolling mirror'].includes(name)){
    if(name==='Handheld'||name==='Shutter jump'){
      const shake=name==='Handheld',seed=Math.floor(time*9)
      ctx.translate(w*(shake?Math.sin(time*14.5):random(seed)-.5)*.033,
        h*(shake?Math.cos(time*20.2)*.029:(random(seed+1)-.5)*.19))
      ctx.drawImage(ctx.canvas,-w*.044,-h*.1,w*1.088,h*1.2)
    }else if(name==='Rolling mirror'){
      ctx.translate(0,h+h*.07*phase);ctx.scale(1,-1);ctx.drawImage(ctx.canvas,0,0)
    }else if(name==='Double vision'){
      ctx.globalAlpha*=.56
      ctx.drawImage(ctx.canvas,w*(.062+.038*phase),h*.014)
    }else{
      const dream=name==='Dream pulse'
      const factor=dream?.042+.03*phase:.095+.095*Math.sin(time*1.22)
      if(dream){ctx.globalCompositeOperation='screen';ctx.globalAlpha*=.68}
      ctx.drawImage(ctx.canvas,-w*factor,-h*factor,w*(1+2*factor),h*(1+2*factor))
    }
  }else{
    const src=copy(ctx)
    if(name==='Four up'||name==='Twin screen'||name==='Mirror wall'){
      for(let i=0;i<2;i++)for(let j=0;j<(name==='Twin screen'?1:2);j++){
        ctx.save();ctx.translate(w*i/2,h*j/2)
        if(name==='Mirror wall'){
          ctx.translate(w*i/2,h*j/2);ctx.scale(i?-1:1,j?-1:1)
        }
        if(name==='Twin screen')ctx.drawImage(src,src.width/4,0,src.width/2,src.height,0,0,w/2,h)
        else ctx.drawImage(src,0,0,w/2,h/2)
        ctx.restore()
      }
    }else if(name==='Signal tear'||name==='Wave glass'||name==='Ripple lens'||name==='Tape roll'){
      const glitch=name==='Signal tear',roll=name==='Tape roll',ripple=name==='Ripple lens'
      const bands=glitch?18:roll?1:64
      const shift=roll?wrap(time*.38):0
      for(let i=0;i<bands;i++){
        const dy=h*i/bands,bh=Math.ceil(h/bands)+1
        const bend=glitch?(random(i+Math.floor(time*10))-.5)*.17:
          ripple?.048*Math.cos(i*.27-time*4):roll?0:.043*Math.sin(i*.35+time*4)
        const dx=ripple?-Math.abs(bend)*w:bend*w,span=ripple?w-2*dx:w
        const band=(x,y)=>ctx.drawImage(src,0,src.height*i/bands,src.width,src.height/bands,x,y,span,bh)
        band(dx,dy-shift*h)
        if(roll)band(0,h-shift*h)
        else if(dx&&!ripple)band(dx+(dx>0?-w:w),dy)
      }
    }else if(name==='Prism shift'){
      ctx.globalCompositeOperation='screen';ctx.globalAlpha*=.6
      ctx.drawImage(src,w*(.035+.024*phase),0,w,h)
      ctx.globalCompositeOperation='color';ctx.fillStyle='#ab36dd';ctx.fillRect(0,0,w/2,h)
      ctx.fillStyle='#49efd3';ctx.fillRect(w/2,0,w/2,h)
    }else if(name==='Echo tunnel'||name==='Edge echo'){
      const factor=name==='Echo tunnel'?.68+.1*phase:.8
      for(let j=1;j<=4;j++){
        const k=factor**j
        ctx.drawImage(src,(1-k)*w/2,(1-k)*h/2,k*w,k*h)
      }
    }else if(name==='Zoom trails'||name==='Spin echo'){
      ctx.translate(w/2,h/2)
      ctx.globalAlpha*=.24
      for(let j=0;j<5;j++){
        const k=1+(j+1)*(.052+.024*phase)
        if(name==='Spin echo')ctx.rotate(.094+.052*phase)
        ctx.drawImage(src,-w*k/2,-h*k/2,w*k,h*k)
      }
    }
  }
}

// Entrances retain the source duration and never consume adjacent frames.
// The caller supplies exact empty and full endpoints for all aspect ratios.
export function drawEntrance(ctx,name,t){
  const {width:w,height:h}=ctx.canvas
  const x=w/2,y=h/2,d=Math.hypot(x,y),left=1-t
  const circle=(cx,cy,r)=>{ctx.moveTo(cx+r,cy);ctx.arc(cx,cy,r,0,tau)}
  if(['Sunrise','Prism','Aurora','Film burn','Glint','Gold dust','Shards','Frost wipe'].includes(name)){
    ctx.save()
    ctx.globalAlpha=Math.sin(Math.PI*t)
    if(name==='Gold dust'||name==='Shards'){
      ctx.fillStyle=name==='Gold dust'?'#ffc069':'#75beef'
      for(let i=0;i<62;i++){
        const a=random(i)*w,b=wrap(random(i+62)+t*.44)*h,r=d*(.007+.04*random(i+124))
        ctx.beginPath()
        if(name==='Gold dust')circle(a,b,r)
        else {ctx.moveTo(a,b);ctx.lineTo(a+2*r,b+r);ctx.lineTo(a-r,b+3*r)}
        ctx.fill()
      }
    }else{
      const colors={Sunrise:['#371357','#ff7239','#fffcb3'],Prism:['#fa2576','#ffd868','#26bdee'],
        Aurora:['#04afb7','#4ee994','#322f8a'],'Film burn':['#ffe17d','#c34713','#270917'],
        Glint:['#3d4986','#ffffff','#233878'],'Frost wipe':['#a5f9ff','#79c1ea','#4268ba']}
      const g=name==='Sunrise'?ctx.createLinearGradient(0,0,0,h):
        name==='Film burn'?ctx.createRadialGradient(x*t,0,0,x*t,0,d):ctx.createLinearGradient(0,y*t,w,h)
      colors[name].forEach((color,i)=>g.addColorStop(i/2,color))
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
    }
    ctx.restore()
    ctx.globalAlpha=t
    return
  }
  if(name==='Slide left'||name==='Drop'){
    ctx.translate(name==='Drop'?0:-w*left,name==='Drop'?-h*left:0)
    return
  }
  if(name==='Drift right'||name==='Drift up'){
    ctx.globalAlpha=t
    ctx.translate(name==='Drift right'?-x*left:0,name==='Drift up'?y*left:0)
    return
  }
  if(name==='Whip down'||name==='Whip left'){
    const k=left**3
    ctx.translate(name==='Whip left'?w*k:0,name==='Whip down'?-h*k:0)
    return
  }
  if(['Zoom out','Snap zoom','Turn left','Turn right','Flip up','Swing','Rebound','Fold corner','Swing open','Tilt in'].includes(name)){
    const cx=name==='Swing open'||name==='Fold corner'?0:x,cy=name==='Swing'||name==='Fold corner'?0:y
    ctx.translate(cx,cy)
    if(name==='Zoom out'||name==='Snap zoom'){
      const k=name==='Zoom out'?1+1.1*left**2:1-left**3+.15*Math.sin(t*tau*1.5)*left
      ctx.scale(k,k)
      if(name==='Zoom out')ctx.globalAlpha=t
    }else if(name==='Turn left'||name==='Turn right'){
      ctx.rotate((name==='Turn left'?-1:1)*left*Math.PI/2);ctx.scale(t,t)
    }else if(name==='Flip up')ctx.scale(1,Math.sin(t*Math.PI/2))
    else if(name==='Swing')ctx.rotate(-left*2.2)
    else if(name==='Rebound')ctx.translate(w*left**2*Math.cos(t*7.1),0)
    else if(name==='Fold corner')ctx.scale(t,t)
    else if(name==='Swing open')ctx.transform(t,.24*left,0,1,0,0)
    else if(name==='Tilt in'){ctx.rotate(.34*left);ctx.scale(.7+.3*t,.7+.3*t);ctx.globalAlpha=t}
    ctx.translate(-cx,-cy)
    return
  }
  ctx.beginPath()
  if(name==='Wipe left')ctx.rect(w*left,0,w*t,h)
  else if(name==='Wipe up')ctx.rect(0,h*left,w,h*t)
  else if(name==='Wipe down')ctx.rect(0,0,w,h*t)
  else if(name==='Slant'){
    ctx.moveTo(w,0);ctx.lineTo(w*(1-1.4*t),0);ctx.lineTo(w*(1.4-1.4*t),h);ctx.lineTo(w,h)
  }else if(name==='Curtain'){
    ctx.rect(0,0,w*t/2,h);ctx.rect(w*(1-t/2),0,w*t/2,h)
  }else if(name==='Cross cut'){
    ctx.rect(0,0,w*t,y);ctx.rect(w*left,y,w*t,y)
  }else if(name==='Pinch'){
    ctx.rect(0,0,w,h*t/2);ctx.rect(0,h*(1-t/2),w,h*t/2)
  }else if(name==='Shutters'){
    for(let i=0;i<7;i++)ctx.rect(w*(i+left/2)/7,0,w*t/7+.5,h)
  }else if(['Checker','Rain tiles','Ladder','Pixels'].includes(name)){
    const cols=name==='Ladder'?1:7,rows=7
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const lag=name==='Checker'?(i+j)%2:name==='Rain tiles'?(random(i)*.5+j/12):
        name==='Ladder'?j/6:random(i+j*cols)
      const p=clamp(t*2-lag)
      if(!p)continue
      const dx=w/cols,dy=h/rows
      if(name==='Ladder')ctx.rect(0,j*dy,w*p,dy+1)
      else if(name==='Rain tiles')ctx.rect(i*dx,j*dy,dx+.5,p*(dy+1))
      else ctx.rect((i+.5-p/2)*dx,(j+.5-p/2)*dy,p*(dx+1),p*(dy+1))
    }
  }else if(['Ribbon','Zipper','Ripple','Brush'].includes(name)){
    const n=name==='Zipper'?16:56
    for(let j=0;j<n;j++){
      const gap=name==='Zipper'?(j%2):name==='Brush'?random(j):
        .5+.5*Math.sin((name==='Ripple'?.6:.14)*j+t*6)
      const u=clamp(1.3*t-gap*.3)
      if(u)ctx.rect(0,h*j/n,w*u,h/n+.8)
    }
  }else if(name==='Split circle'){
    const r=Math.hypot(x/2,y)*t
    circle(x/2,y,r);circle(x*1.5,y,r)
  }else if(name==='Star'||name==='Hexagon'){
    const star=name==='Star',n=star?10:6
    for(let i=0;i<n;i++){
      const a=i*tau/n-Math.PI/2,r=d*t*(star?(i%2?1.02:2.1):1.16)
      ctx.lineTo(x+r*Math.cos(a),y+r*Math.sin(a))
    }
  }else if(name==='Heart')heart(ctx,x,y-d*.36*t,d*1.78*t)
  else if(name==='Portholes'){
    for(let i=0;i<4;i++)circle((i+.5)*w/4,y,Math.hypot(x/4,y)*clamp(1.6*t-.2*i))
  }else if(name==='Clock back'){
    ctx.moveTo(x,y);ctx.arc(x,y,d,-Math.PI/2,-Math.PI/2-tau*t,true)
  }else if(name==='Snowball')circle(w*(1.1-t*.6),h*(.25+t*.25),d*t)
  else if(name==='Venus')ctx.ellipse(x,y,Math.SQRT2*x*t,Math.SQRT2*y*t*t,0,0,tau)
  ctx.clip()
}
