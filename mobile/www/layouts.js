// SPDX-License-Identifier: AGPL-3.0-or-later
// Additional panes refer to media just like an ordinary clip. The leading
// photo is still the clip's primary source, including in the timeline strip.
export function mediaKeys(m){
  return [...new Set([...m.clips.flatMap(c=>[c.key,...(c.tiles??[])]),m.sound?.key,m.overlay?.key].filter(Boolean))]
}

// Pack shorter rows first. Each row spans the entire frame, even for primes.
export function rows(count){
  const n=count<=6?2:3
  return Array.from({length:n},(_,i)=>Math.floor(count/n)+(i>=n-count%n?1:0))
}
export function mosaic(ctx,photos){
  const {width,height}=ctx.canvas,layout=rows(photos.length)
  const gap=Math.max(1,Math.round(Math.min(width,height)*.004))
  ctx.fillStyle='#101216'
  ctx.fillRect(0,0,width,height)
  let i=0
  for(const [r,columns] of layout.entries()){
    for(let col=0;col<columns;col++){
      const photo=photos[i++]
      const x=Math.round(col*width/columns),y=Math.round(r*height/layout.length)
      const w=Math.round((col+1)*width/columns)-x-(col+1<columns?gap:0)
      const h=Math.round((r+1)*height/layout.length)-y-(r+1<layout.length?gap:0)
      const scale=Math.max(w/photo.naturalWidth,h/photo.naturalHeight)
      const a=w/scale,b=h/scale
      ctx.drawImage(photo,(photo.naturalWidth-a)/2,(photo.naturalHeight-b)/2,a,b,x,y,w,h)
    }
  }
}
