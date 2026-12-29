// SPDX-License-Identifier: AGPL-3.0-or-later
// Split screens share one source clock, trim range and playback rate.
// Repeated references reuse a single decoder. Pane order determines audio.
export const paneKeys=c=>[c.key,...(c.tiles??[])]
export function paneVideos(c,assets){
  return [...new Set(paneKeys(c))].map(key=>assets.get(key)).filter(a=>a?.kind==='video')
}
// One outstanding decode per pane. A new scrub replaces the pending target,
// never the decoder's in-flight seek. Paint only once the entire grid is ready.
export function seekPreview(videos,time,current,draw){
  let waiting=0
  for(const {el,length} of videos){
    const target=Math.min(length-.001,time)
    const arrived=()=>Math.abs(el.currentTime-target)<.001
    el.onseeked=null
    if(!el.seeking&&arrived())continue
    waiting++
    let queued=el.seeking
    el.onseeked=()=>{
      if(el.seeking)return
      if(!current()){el.onseeked=null;return}
      if(queued&&!arrived()){
        queued=false
        el.currentTime=target
        return
      }
      el.onseeked=null
      if(!--waiting)draw()
    }
    if(!queued)el.currentTime=target
  }
  if(!waiting)draw()
}
export function sourceLimit(c,assets){
  if(!c.tiles){
    const a=assets.get(c.key)
    return a.kind==='img'?60:a.length
  }
  let end=60
  for(const key of paneKeys(c)){
    const a=assets.get(key)
    if(a?.kind==='video')end=Math.min(end,a.length)
    else if(a?.kind!=='img')throw Error('Choose a video or photo for every pane.')
  }
  return end
}
export function mediaKeys(m){
  return [...new Set([...m.clips.flatMap(paneKeys),m.sound?.key,m.overlay?.key].filter(Boolean))]
}

// Pack shorter rows first. Each row spans the entire frame, even for primes.
export function rows(count){
  const n=count<=6?2:3
  return Array.from({length:n},(_,i)=>Math.floor(count/n)+(i>=n-count%n?1:0))
}
export function mosaic(ctx,panes){
  const {width,height}=ctx.canvas,layout=rows(panes.length)
  const gap=Math.max(1,Math.round(Math.min(width,height)*.004))
  ctx.fillStyle='#101216'
  ctx.fillRect(0,0,width,height)
  let i=0
  for(const [r,columns] of layout.entries()){
    for(let col=0;col<columns;col++){
      const media=panes[i++],sw=media.videoWidth||media.naturalWidth,sh=media.videoHeight||media.naturalHeight
      if(!sw||!sh)throw Error('A pane could not be displayed. Try a smaller video or fewer moving panes.')
      const x=Math.round(col*width/columns),y=Math.round(r*height/layout.length)
      const w=Math.round((col+1)*width/columns)-x-(col+1<columns?gap:0)
      const h=Math.round((r+1)*height/layout.length)-y-(r+1<layout.length?gap:0)
      const scale=Math.max(w/sw,h/sh)
      const a=w/scale,b=h/scale
      ctx.drawImage(media,(sw-a)/2,(sh-b)/2,a,b,x,y,w,h)
    }
  }
}
