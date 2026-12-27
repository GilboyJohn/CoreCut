// SPDX-License-Identifier: AGPL-3.0-or-later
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
export function split(clips,seconds){
  const {c,i,time,elapsed,duration}=at(clips,seconds)
  if(Math.min(elapsed,duration-elapsed)<.1)throw Error('Move the playhead inside a longer clip.')
  clips.splice(i,1,{...c,end:time},{...c,start:time,transition:'Cut'})
  return i+1
}
export function preview(profile,cores,ram,save){
  if(profile==='Economy'||(profile==='Auto'&&(save||cores<=4||ram<=4)))return [360,15]
  if(profile==='Sharp'||(profile==='Auto'&&cores>=8&&ram>=8))return [1080,30]
  return [720,24]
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
    const m=block.match(/(\d+:\d\d:\d\d[,.]\d{3})\s*-->\s*(\d+:\d\d:\d\d[,.]\d{3})[^\n]*\n([\s\S]+)/)
    if(!m)return []
    const start=stamp(m[1]),end=Math.min(limit,stamp(m[2]))
    const value=m[3].replace(/<[^>]+>/g,'').trim().slice(0,240)
    return start<end&&value?[{value,start,end,y:83,color:'#ffffff',size:6,font:'sans-serif'}]:[]
  }).slice(0,1000)
}
export function frame(ctx,source,stamp,model,sec){
  const {width:w,height:h}=ctx.canvas
  const {c,duration,elapsed}=at(model.clips,sec)
  const p=elapsed/duration
  const t=c.transition==='Cut'?1:clamp(elapsed/Math.min(.48,duration*.5),0,1)
  const sw=source.videoWidth||source.naturalWidth,sh=source.videoHeight||source.naturalHeight
  ctx.fillStyle=c.transition==='Flash'?'#fff':'#000'
  ctx.fillRect(0,0,w,h)
  if(sw&&sh){
    ctx.save()
    if(c.transition==='Wipe'){
      ctx.beginPath();ctx.rect(0,0,w*t,h);ctx.clip()
    }else if(c.transition==='Slide')ctx.translate((1-t)*w,0)
    else ctx.globalAlpha=t
    const turn=c.angle%180,dx=w/(turn?sh:sw),dy=h/(turn?sw:sh)
    const k=(c.fit==='Fill'?Math.max:Math.min)(dx,dy)*(c.zoom+(c.toZoom-c.zoom)*p)/100
    ctx.translate(w/2+w*(c.x+(c.toX-c.x)*p)/100,h/2+h*(c.y+(c.toY-c.y)*p)/100)
    ctx.rotate(c.angle*Math.PI/180)
    ctx.scale(c.flip?-1:1,1)
    if('filter' in ctx)ctx.filter='brightness('+c.light+'%) contrast('+c.contrast+'%) saturate('+c.sat+'%) grayscale('+c.gray+'%) sepia('+c.sepia+'%) blur('+c.blur*w/720+'px)'
    ctx.drawImage(source,-sw*k/2,-sh*k/2,sw*k,sh*k)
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
  const o=model.overlay
  if(stamp&&o&&sec>=o.start&&sec<o.end){
    const width=w*o.width/100,height=width*stamp.naturalHeight/stamp.naturalWidth
    ctx.save();ctx.globalAlpha=o.opacity/100
    ctx.drawImage(stamp,w*o.x/100-width/2,h*o.y/100-height/2,width,height);ctx.restore()
  }
  for(const a of model.titles){
    if(sec<a.start||sec>=a.end)continue
    const fs=Math.min(w,h)*a.size/100
    ctx.font='700 '+fs+'px '+a.font
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
    ctx.fillStyle=a.color;ctx.strokeStyle='rgba(0,0,0,.8)';ctx.lineWidth=fs*.105
    const lines=a.value.split('\n').slice(0,6)
    lines.forEach((line,i)=>{
      const y=h*a.y/100+fs*1.12*(i-(lines.length-1)/2)
      ctx.strokeText(line,w/2,y,w*.94);ctx.fillText(line,w/2,y,w*.94)
    })
  }
}
