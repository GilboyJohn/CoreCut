// SPDX-License-Identifier: AGPL-3.0-or-later
// Bidirectional, block-based optical flow. Search a small luma field, then
// warp full-resolution pixels halfway toward the neighbouring frame.
// Look for both ends of each trajectory around the output block's centre.
export function midpoints(a,b,w,h){
  const cols=Math.ceil(w/8),rows=Math.ceil(h/8)
  const vectors=new Int8Array(cols*rows*2)
  let error=0
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=i*8,y=j*8
    let best=Infinity
    const k=(j*cols+i)*2
    for(let v=-3;v<=3;v++)for(let u=-3;u<=3;u++){
      let total=0,n=0
      for(let yy=y;yy<y+8;yy+=2)for(let xx=x;xx<x+8;xx+=2){
        if(xx-Math.abs(u)<0||xx+Math.abs(u)>=w||yy-Math.abs(v)<0||yy+Math.abs(v)>=h)continue
        const p=yy*w+xx,d=v*w+u
        total+=Math.abs(a[p-d]-b[p+d]);n++
      }
      if(!n)continue
      const score=total/n+.55*(u*u+v*v)+Math.max(0,10-n)
      if(score<best){best=score;vectors[k]=u;vectors[k+1]=v}
    }
    error+=best
  }
  // Discontinuous source footage is safer as a cut than as a dissolve.
  return error/(cols*rows)>35?null:{cols,rows,vectors}
}
function luma(ctx,w,h){
  const src=ctx.getImageData(0,0,w,h).data
  const y=new Uint8Array(w*h)
  for(let i=0;i<y.length;i++)y[i]=(src[i*4]+2*src[i*4+1]+src[i*4+2])>>2
  return y
}
export function interpolate(ctx,prev,next){
  const {width:w,height:h}=ctx.canvas
  const small=document.createElement('canvas')
  const k=Math.min(1,256/Math.max(w,h))
  const sw=small.width=Math.round(w*k),sh=small.height=Math.round(h*k)
  const scratch=small.getContext('2d',{willReadFrequently:true})
  const samples=source=>{
    scratch.drawImage(source,0,0,sw,sh)
    return luma(scratch,sw,sh)
  }
  const flow=midpoints(samples(prev),samples(next),sw,sh)
  if(!flow){ctx.drawImage(prev,0,0);return}
  const {cols,rows,vectors}=flow
  const a=prev.getContext('2d').getImageData(0,0,w,h).data
  const b=next.getContext('2d').getImageData(0,0,w,h).data
  const output=ctx.createImageData(w,h)
  const data=output.data
  for(let y=0;y<h;y++){
    const j=Math.min(rows-1,Math.max(0,y*sh/h/8-.5)),row=Math.floor(j),v=j-row
    const below=row<rows-1?cols*2:0
    for(let x=0;x<w;x++){
      const i=Math.min(cols-1,Math.max(0,x*sw/w/8-.5)),col=Math.floor(i),u=i-col
      const p=(row*cols+col)*2,right=col<cols-1?2:0
      let delta=0
      for(let d=0;d<2;d++){
        const ix=p+d
        const top=(1-u)*vectors[ix]+u*vectors[ix+right]
        const bottom=(1-u)*vectors[ix+below]+u*vectors[ix+below+right]
        const offset=Math.round(((1-v)*top+v*bottom)/k)
        const edge=d===0?Math.min(x,w-x-1):Math.min(y,h-y-1)
        delta+=Math.min(edge,Math.max(-edge,offset))*(d===0?1:w)
      }
      const base=4*(y*w+x)
      for(let d=0;d<3;d++)data[base+d]=(a[base+d-4*delta]+b[base+d+4*delta]+1)>>1
      data[base+3]=255
    }
  }
  ctx.putImageData(output,0,0)
}
