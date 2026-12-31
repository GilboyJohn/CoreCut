// SPDX-License-Identifier: AGPL-3.0-or-later
import {canvasFont} from './title-fonts.js'
import {portrait} from './portrait.js'
import {enter,extraEffects,extraTransitions,movingEffects,paintEffect} from './motion-palette.js'
import {orbit} from './orbit.js'
import {wordAt} from './caption-timing.js'
import {finishPicture} from './retouch.js'
export const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
export const length=c=>(c.end-c.start)/c.rate
export const total=clips=>clips.reduce((n,c)=>n+length(c),0)
export function at(clips,seconds){
  let offset=0
  for(const [i,c] of clips.entries()){
    const duration=length(c)
    if(seconds<offset+duration||i===clips.length-1){
      const elapsed=clamp(seconds-offset,0,duration)
      return {i,c,offset,duration,elapsed,time:c.start+elapsed*c.rate}
    }
    offset+=duration
  }
}
export function ease(c,t){
  const u=(c.curveStart??0),v=(c.curveEnd??1)
  const f=x=>c.curve==='Smooth'?x*x*(3-2*x):c.curve==='Ease in'?x*x:c.curve==='Ease out'?x*(2-x):x
  const scale=f(v)-f(u)
  return scale>1e-9?(f(u+(v-u)*t)-f(u))/scale:t
}
export function split(clips,seconds){
  const {c,i,time,elapsed,duration}=at(clips,seconds)
  if(Math.min(elapsed,duration-elapsed)<.1)throw Error('Move the playhead inside a longer clip.')
  if(clips.length>=32)throw Error('Use up to 32 clips per project.')
  const p=elapsed/duration,k=ease(c,p),left={...c,end:time},right={...c,start:time,transition:'Cut'}
  for(const [a,b] of [['x','toX'],['y','toY'],['zoom','toZoom']]){
    if(Number.isFinite(c[a])&&Number.isFinite(c[b]))left[b]=right[a]=c[a]+(c[b]-c[a])*k
  }
  const start=c.curveStart??0
  left.curveEnd=right.curveStart=start+((c.curveEnd??1)-start)*p
  clips.splice(i,1,left,right)
  return i+1
}
export function preview(profile,cores,ram,save){
  if(profile==='Economy'||(profile==='Auto'&&(save||cores<=4||ram<=4)))return [360,15]
  if(profile==='Sharp'||(profile==='Auto'&&cores>=8&&ram>=8))return [1080,30]
  return [720,24]
}
// Count each frame slot once, including rAF timestamps rounded just before
// a boundary. After a stall skip missed slots rather than drawing a burst.
export function playbackClock(fps,auto=false){
  let last=-1,pressure=0,limit=1080
  return (ms,side)=>{
    const slot=Math.floor((ms+.6)*fps/1000)
    if(slot<=last)return null
    if(auto){
      side=Math.min(side,limit)
      // A single delayed callback (e.g. the first decode) is not a trend.
      pressure=slot>last+1?pressure+2:Math.max(0,pressure-1)
      if(pressure>=6){
        limit=side>720?720:side>480?480:360
        side=limit
        pressure=0
      }
    }
    last=slot
    return side
  }
}
// The stage uses object-fit: contain. Budget pixels for the actual picture,
// not the bars around it. Keep even dimensions via size() at render time.
export function previewSide(width,height,short,widthPx,heightPx){
  if(!widthPx||!heightPx)return short
  const needed=short*Math.min(widthPx/width,heightPx/height)
  return Math.min(short,[360,480,720,1080].find(side=>side>=needed)??short)
}
// A still picture can stay on screen while audio, meters and the clock run.
// Return the next visual boundary, or the current time during motion. The
// caller excludes moving media and never skips an encoder frame.
export function holdUntil(model,pos,time){
  const {c,offset,duration,elapsed}=pos
  if(c.strength&&(c.effect==='Orbit'||movingEffects.includes(c.effect)))return time
  if(c.zoom!==c.toZoom||c.x!==c.toX||c.y!==c.toY)return time
  if(c.transition!=='Cut'&&elapsed<Math.min(c.entrance??.48,duration*.5))return time
  let next=offset+duration
  const o=model.overlay
  if(o&&o.end>time)next=Math.min(next,time<o.start?o.start:o.end)
  for(const title of model.titles){
    if(title.end<=time)continue
    if(time<title.start){next=Math.min(next,title.start);continue}
    const half=(title.end-title.start)/2
    if(title.motion&&title.motion!=='Still'&&time-title.start<Math.min(.55,half))return time
    const fade=Math.min(title.fade||0,half)
    if(fade&&(time-title.start<fade||title.end-time<=fade))return time
    next=Math.min(next,title.end-fade,wordAt(title,time).next)
  }
  return next
}
export function size(ratio,short){
  const [x,y]=ratio.split(':').map(Number)
  const px=n=>2*Math.round(short*n/Math.min(x,y)/2)
  return [px(x),px(y)]
}
export function clock(t){
  const n=Math.floor(t)
  return [Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':')
}
export function timedTitles(text,limit){
  const stamp=t=>t.split(':').reduce((s,v)=>60*s+Number(v.replace(',','.')),0)
  return text.replace(/\r/g,'').split(/\n\s*\n/).flatMap(block=>{
    const m=block.match(/^[ \t]*(\d{1,6}:\d\d:\d\d[,.]\d{3})[ \t]*-->[ \t]*(\d{1,6}:\d\d:\d\d[,.]\d{3})[^\n]*\n([\s\S]+)/m)
    if(!m)return []
    const start=stamp(m[1]),end=Math.min(limit,stamp(m[2]))
    const value=m[3].replace(/<[^<>]+>/g,'').trim().slice(0,240)
    return start<end&&value?[{value,start,end,y:83,color:'#ffffff',size:6,font:'sans-serif'}]:[]
  }).slice(0,1000)
}
// Keep the website preview, editor and exported frames on one rendering path.
export const looks={
  effect:['None','Light leak','Twilight','Scanlines'],
  transition:['Cut','Diagonal','Doors','Wheel'],
  motion:['Still','Lift','Reveal','Pop']
}

// A link from the website can suggest a look. Only a tap on Try a sample
// creates a draft. No media URLs, filenames or title text come from the link.
export function sampleLook(hash){
  if(!hash.startsWith('#sample?'))return null
  const params=new URLSearchParams(hash.slice(8))
  const look={}
  for(const [key,list] of Object.entries(looks)){
    const value=params.get(key)
    if(!list.includes(value))return null
    look[key]=value
  }
  return look
}
export function styleSample(clip,title,{effect,transition,motion}){
  Object.assign(clip,{effect,strength:75,transition,entrance:.8})
  Object.assign(title,{motion,start:transition==='Cut'?0:.55})
}

export function frame(ctx,source,stamp,model,sec,transparent=false,preview=null){
  const {width:w,height:h}=ctx.canvas
  const {c,duration,elapsed}=at(model.clips,sec)
  const p=ease(c,elapsed/duration)
  const t=c.transition==='Cut'?1:clamp(elapsed/Math.min(c.entrance??.48,duration*.5),0,1)
  const width=source.videoWidth||source.naturalWidth||source.width,height=source.videoHeight||source.naturalHeight||source.height
  const sx=width*(c.cropLeft||0)/100,sy=height*(c.cropTop||0)/100
  const sw=width-sx-width*(c.cropRight||0)/100,sh=height-sy-height*(c.cropBottom||0)/100
  ctx.fillStyle=c.transition==='Flash'?'#fff':'#000'
  if(transparent)ctx.clearRect(0,0,w,h)
  else ctx.fillRect(0,0,w,h)
  if(sw&&sh){
    ctx.save()
    if(c.transition==='Diagonal'&&t<1){
      const x=(w+h*.45)*t
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(x,0)
      ctx.lineTo(x-h*.45,h);ctx.lineTo(0,h);ctx.closePath();ctx.clip()
    }else if(c.transition==='Doors'&&t<1){
      ctx.beginPath();ctx.rect(w*(1-t)/2,0,w*t,h);ctx.clip()
    }else if(c.transition==='Wheel'&&t<1){
      const top=-Math.PI/2
      ctx.beginPath();ctx.moveTo(w/2,h/2)
      ctx.arc(w/2,h/2,Math.hypot(w,h)/2,top,top+Math.PI*2*t)
      ctx.closePath();ctx.clip()
    }else if(c.transition==='Wipe'){
      ctx.beginPath();ctx.rect(0,0,w*t,h);ctx.clip()
    }else if(c.transition==='Slide')ctx.translate((1-t)*w,0)
    else if(c.transition==='Rise')ctx.translate(0,h*(1-t))
    else if(c.transition==='Iris'){
      ctx.beginPath();ctx.arc(w/2,h/2,t*Math.hypot(w,h)/2,0,Math.PI*2);ctx.clip()
    }else if(c.transition==='Blinds'){
      ctx.beginPath()
      for(let i=0;i<8;i++)ctx.rect(i*w/8,0,t*w/8,h)
      ctx.clip()
    }else if(c.transition==='Push in'){
      ctx.translate(w/2,h/2);ctx.scale(t,t);ctx.translate(-w/2,-h/2)
    }else if(t<1&&extraTransitions.includes(c.transition))enter(ctx,c.transition,t)
    else ctx.globalAlpha=t
    const turn=c.angle%180,dx=w/(turn?sh:sw),dy=h/(turn?sw:sh)
    const tilt=Math.abs(c.straighten||0)*Math.PI/180
    const cover=Math.max((w*Math.cos(tilt)+h*Math.sin(tilt))/(turn?sh:sw),
      (h*Math.cos(tilt)+w*Math.sin(tilt))/(turn?sw:sh))
    const k=(c.fit==='Fill'?cover:Math.min(dx,dy))*(c.zoom+(c.toZoom-c.zoom)*p)/100
    ctx.translate(w/2+w*(c.x+(c.toX-c.x)*p)/100,h/2+h*(c.y+(c.toY-c.y)*p)/100)
    ctx.rotate((c.angle+(c.straighten||0))*Math.PI/180)
    ctx.scale(c.flip?-1:1,1)
    if('filter' in ctx&&(c.light!==100||c.contrast!==100||c.sat!==100||c.gray||c.sepia||c.blur))ctx.filter='brightness('+c.light+'%) contrast('+c.contrast+'%) saturate('+c.sat+'%) grayscale('+c.gray+'%) sepia('+c.sepia+'%) blur('+c.blur*w/720+'px)'
    ctx.drawImage(source,sx,sy,sw,sh,-sw*k/2,-sh*k/2,sw*k,sh*k)
    ctx.restore()
    if(!('filter' in ctx)&&(c.light!==100||c.contrast!==100||c.sat!==100||c.gray||c.sepia)){
      const pixels=ctx.getImageData(0,0,w,h),data=pixels.data
      const k=c.light*c.contrast/10000,base=128*(1-c.contrast/100)
      const sat=c.sat*(100-c.gray)/10000,sepia=c.sepia/100
      for(let i=0;i<data.length;i+=4){
        const value=.213*data[i]+.715*data[i+1]+.072*data[i+2]
        const r=(value+(data[i]-value)*sat)*k+base
        const g=(value+(data[i+1]-value)*sat)*k+base
        const b=(value+(data[i+2]-value)*sat)*k+base
        data[i]=r*(1-sepia)+sepia*(.393*r+.769*g+.189*b)
        data[i+1]=g*(1-sepia)+sepia*(.349*r+.686*g+.168*b)
        data[i+2]=b*(1-sepia)+sepia*(.272*r+.534*g+.131*b)
      }
      ctx.putImageData(pixels,0,0)
    }
  }
  finishPicture(ctx,c,transparent)
  portrait(ctx,c.portrait)
  if(c.effect&&c.effect!=='None'&&c.strength){
    ctx.save()
    ctx.globalAlpha=c.strength/100
    if(c.effect==='Orbit'){
      orbit(ctx,c,c.start+elapsed*c.rate)
    }else if(extraEffects.includes(c.effect)){
      paintEffect(ctx,c.effect,c.start+elapsed*c.rate,c)
    }else if(c.effect==='Scanlines'){
      const pitch=Math.max(3,Math.round(Math.min(w,h)/145))
      ctx.fillStyle='rgba(6,15,33,.48)'
      ctx.beginPath()
      for(let y=0;y<h;y+=pitch)ctx.rect(0,y,w,Math.round(pitch*.32))
      ctx.fill()
    }else if(c.effect==='Light leak'){
      const glow=ctx.createRadialGradient(0,h*.16,0,0,h*.16,w*.9)
      glow.addColorStop(0,'#fff1a8');glow.addColorStop(.38,'#ff5f2caa')
      glow.addColorStop(1,'#ff391800')
      ctx.globalCompositeOperation='screen';ctx.fillStyle=glow;ctx.fillRect(0,0,w,h)
    }else if(c.effect==='Twilight'){
      const tint=ctx.createLinearGradient(w,0,0,h)
      tint.addColorStop(0,'#4563c9');tint.addColorStop(.52,'#893773');tint.addColorStop(1,'#ff9564')
      ctx.globalCompositeOperation='soft-light';ctx.fillStyle=tint;ctx.fillRect(0,0,w,h)
    }else if(c.effect==='Letterbox'){
      ctx.fillStyle='#000'
      ctx.fillRect(0,0,w,h*.09);ctx.fillRect(0,h*.91,w,h*.09)
    }else{
      if(c.effect==='Vignette'){
        const shade=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.hypot(w,h)/2)
        shade.addColorStop(.34,'transparent');shade.addColorStop(1,'#000')
        ctx.fillStyle=shade
      }else ctx.fillStyle=c.effect==='Warm wash'?'#ff9d3b55':c.effect==='Cool wash'?'#688dff55':'#e8dcce55'
      ctx.fillRect(0,0,w,h)
    }
    ctx.restore()
  }
  const o=model.overlay
  if(stamp&&o&&sec>=o.start&&sec<o.end){
    const width=w*o.width/100,height=width*stamp.naturalHeight/stamp.naturalWidth
    ctx.save();ctx.globalAlpha=o.opacity/100
    ctx.drawImage(stamp,w*o.x/100-width/2,h*o.y/100-height/2,width,height);ctx.restore()
  }
  const titles=preview?preview.visible(sec):model.titles
  for(const a of titles){
    if(sec<a.start||sec>=a.end)continue
    const text=wordAt(a,sec).value
    if(preview&&titles.length===1&&a.caption&&a.end-a.start>=.1&&!a.fade&&(!a.motion||a.motion==='Still')
        &&preview.draw(ctx,a,text))continue
    ctx.save()
    if(a.fade)ctx.globalAlpha=clamp(Math.min(sec-a.start,a.end-sec)/Math.min(a.fade,(a.end-a.start)/2),0,1)
    const x=w*(a.x??50)/100,center=h*a.y/100
    const progress=clamp((sec-a.start)/Math.min(.55,(a.end-a.start)/2),0,1)
    const arrive=1-(1-progress)**3
    const fs=Math.min(w,h)*a.size/100
    if(progress<1){
      if(a.motion==='Lift'){
        ctx.translate(0,(1-arrive)*fs*1.4);ctx.globalAlpha*=arrive
      }else if(a.motion==='Pop'){
        const k=.64+.36*arrive+.085*Math.sin(progress*Math.PI)
        ctx.translate(x,center);ctx.scale(k,k);ctx.translate(-x,-center)
        ctx.globalAlpha*=arrive
      }else if(a.motion==='Reveal'){
        ctx.beginPath();ctx.rect(0,0,w*progress,h);ctx.clip()
      }
    }
    lettering(ctx,a,fs)
    writeLines(ctx,text.split('\n').slice(0,6),fs,w,x,center)
    ctx.restore()
  }
}

function lettering(ctx,a,fs){
  ctx.font=canvasFont(a.font,fs)
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
  ctx.fillStyle=a.color;ctx.strokeStyle='rgba(0,0,0,.8)';ctx.lineWidth=fs*.105
}
function writeLines(ctx,lines,fs,w,x,center){
  lines.forEach((line,i)=>{
    const y=center+fs*1.12*(i-(lines.length-1)/2)
    ctx.strokeText(line,x,y,w*.94);ctx.fillText(line,x,y,w*.94)
  })
}

// One playback session only. Edits, seeks, still exports and recordings use
// the uncached painter. Original title order determines overlapping layers.
export function previewTitles(titles){
  if(!titles.length)return null
  const starts=titles.map((_,i)=>i).sort((a,b)=>titles[a].start-titles[b].start)
  let cursor=0,previous=-Infinity,next=-Infinity,indices=[],active=[]
  function visible(t){
    if(t<previous){cursor=0;indices=[];next=-Infinity}
    previous=t
    if(t<next)return active
    indices=indices.filter(i=>titles[i].end>t)
    while(cursor<starts.length&&titles[starts[cursor]].start<=t){
      const i=starts[cursor++]
      if(titles[i].end>t)indices.push(i)
    }
    active=indices.sort((a,b)=>a-b).map(i=>titles[i])
    next=cursor===starts.length?Infinity:titles[starts[cursor]].start
    for(const a of active)next=Math.min(next,a.end)
    return active
  }

  // Keep one transparent band, at most 1 MiB of RGBA. Use actual ink
  // bounds for accents and descenders, and integral offsets for sharp text.
  let band,cache,first=true
  function draw(ctx,a,text){
    // Do not allocate an extra graphics surface on the first video frame.
    if(first){first=false;return false}
    const {width:w,height:h}=ctx.canvas
    if(cache?.cue!==a||cache.text!==text||cache.w!==w||cache.h!==h){
      cache={cue:a,text,w,h,y:null}
      band??=document.createElement('canvas')
      const ink=band.getContext('2d')
      if(!ink)return false
      const fs=Math.min(w,h)*a.size/100,center=h*a.y/100
      const lines=text.split('\n').slice(0,6)
      lettering(ink,a,fs)
      let extent=0
      for(const line of lines){
        const m=ink.measureText(line)
        extent=Math.max(extent,m.actualBoundingBoxAscent,m.actualBoundingBoxDescent)
      }
      extent+=fs*.56*(lines.length-1)+ink.lineWidth+2
      const y=Math.max(0,Math.floor(center-extent)),height=Math.min(h,Math.ceil(center+extent))-y
      if(!(height>0&&height*w<=262144))return false
      if(band.width!==w)band.width=w
      if(band.height!==height)band.height=height
      else ink.clearRect(0,0,w,height)
      lettering(ink,a,fs)
      writeLines(ink,lines,fs,w,w*(a.x??50)/100,center-y)
      cache.y=y
    }
    if(cache.y===null)return false
    ctx.drawImage(band,0,cache.y)
    return true
  }
  return {visible,draw}
}
