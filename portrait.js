// SPDX-License-Identifier: AGPL-3.0-or-later
// Manual, frame-relative retouching. Preserve pixels outside the ellipse.
// Do not infer a person's identity or run a tracker.
export const regions={
  Face:{x:50,y:36,width:40,height:31,amount:45,label:'Fill light'},
  Body:{x:50,y:68,width:62,height:48,amount:40,label:'Warmth'},
  Hair:{x:50,y:20,width:46,height:21,amount:35,label:'Contrast'}
}
export function portrait(ctx,settings){
  if(!settings)return
  const {width,height}=ctx.canvas
  for(const name of Object.keys(regions)){
    const p=settings[name]
    if(!p?.amount)continue
    const x=width*p.x/100,y=height*p.y/100,rx=width*p.width/200,ry=height*p.height/200
    const left=Math.max(0,Math.floor(x-rx)),top=Math.max(0,Math.floor(y-ry))
    const w=Math.min(width,Math.ceil(x+rx))-left,h=Math.min(height,Math.ceil(y+ry))-top
    if(w<1||h<1)continue
    const patch=ctx.getImageData(left,top,w,h),buf=patch.data
    for(let j=0;j<h;j++){
      const dy=((j+top+.5-y)/ry)**2
      for(let i=0;i<w;i++){
        const d=((i+left+.5-x)/rx)**2+dy
        if(d>=1)continue
        const t=(1-d)*(1-d)*p.amount/100,k=(j*w+i)*4
        if(name==='Face'){
          for(let n=k;n<k+3;n++)buf[n]+=(255-buf[n])*.28*t
        }else if(name==='Body'){
          buf[k]+=30*t;buf[k+1]+=6*t;buf[k+2]-=21*t
        }else{
          for(let n=k;n<k+3;n++)buf[n]+=(buf[n]-93)*.54*t
        }
      }
    }
    ctx.putImageData(patch,left,top)
  }
}
