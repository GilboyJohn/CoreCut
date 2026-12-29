// SPDX-License-Identifier: AGPL-3.0-or-later
// Reuse an image of the finished grade, not a second group of decoders.
// Tile grid cells along concentric rings. Each ring moves by one complete
// radial step per period so its successor lands in exactly the same place.
import {rows} from './layouts.js'
let scratch
export function orbit(ctx,c,time){
  const {width:w,height:h}=ctx.canvas
  scratch??=document.createElement('canvas')
  const scale=Math.min(1,1536/Math.max(w,h))
  const sw=Math.round(w*scale),sh=Math.round(h*scale)
  if(scratch.width!==sw||scratch.height!==sh){scratch.width=sw;scratch.height=sh}
  const brush=scratch.getContext('2d')
  brush.globalCompositeOperation='copy'
  brush.drawImage(ctx.canvas,0,0,sw,sh)
  const layout=c.tiles?rows(c.tiles.length+1):[1],cells=[]
  for(const [j,count] of layout.entries()){
    const cw=sw/count,ch=sh/layout.length
    const edge=Math.min(cw*.96,ch*.8)
    for(let i=0;i<count;i++)cells.push([cw*(i+.5)-edge/2,ch*(j+.5)-edge*.6,edge,edge*1.2])
  }
  const phase=time*.42,step=Math.floor(phase),u=phase-step
  ctx.save()
  ctx.fillStyle='#08090c';ctx.fillRect(0,0,w,h)
  ctx.translate(w/2,h*.52)
  const max=Math.hypot(w,h)*.56
  for(let j=0;j<7;j++){
    const id=j-step,r=max/1.86**(j-u)
    if(r*.57>max)continue
    ctx.save()
    ctx.rotate(Math.PI*(.11*time+.045*id))
    for(let k=0;k<12;k++){
      const rect=cells[((id+k)%cells.length+cells.length)%cells.length]
      ctx.drawImage(scratch,...rect,-.215*r,-1.15*r,.43*r,.538*r)
      ctx.rotate(Math.PI/6)
    }
    ctx.restore()
  }
  ctx.restore()
}
