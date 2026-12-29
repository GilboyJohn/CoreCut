// SPDX-License-Identifier: AGPL-3.0-or-later
// Extra adjustments run on the composited picture before text and overlays.
// The same path is used for preview, frame captures and every video format.
export const corrections={
  exposure:[-2,2],temperature:[-100,100],tint:[-100,100],shadows:[-100,100],
  highlights:[-100,100],sharpness:[0,100],straighten:[-45,45],
  cropLeft:[0,45],cropRight:[0,45],cropTop:[0,45],cropBottom:[0,45],
  tolerance:[0,100],softness:[0,100]
}
export function correct(pixels,width,c,transparent=false){
  const {temperature=0,tint=0,shadows=0,highlights=0,exposure=0,sharpness=0}=c
  const contrast=sharpness/100,exposureScale=2**exposure
  const key=c.keyColor?parseInt(c.keyColor.slice(1),16):null
  const target=parseInt((c.background||'#000000').slice(1),16)
  const threshold=(c.tolerance??20)*2.55
  const fade=Math.max(1,(c.softness??10)*2.55)
  const row=width*4
  // Only sharpness needs neighbouring source pixels.
  const src=contrast?pixels.slice():pixels
  for(let i=0;i<pixels.length;i+=4){
    const r=src[i],g=src[i+1],b=src[i+2]
    let alpha=1
    if(key!==null){
      const distance=Math.sqrt((r-(key>>16))**2+(g-(key>>8&255))**2+(b-(key&255))**2)
      alpha=Math.min(1,Math.max(0,(distance-threshold)/fade))
      if(transparent)pixels[i+3]=Math.round(alpha*pixels[i+3])
    }
    const luma=(r*54+g*183+b*19)/65280
    const shift=shadows*(1-luma)**2+highlights*luma**2
    const sharpen=contrast&&i>=row&&i<pixels.length-row&&i%row&&i%row!==row-4
    for(let channel=0;channel<3;channel++){
      const k=i+channel
      const saturation=channel===1?-tint*.42:tint*.15+temperature*(channel===0 ? .45 : -.45)
      const edge=sharpen?(src[k]*4-src[k-4]-src[k+4]-src[k-row]-src[k+row])*contrast*.42:0
      const adjusted=src[k]*exposureScale+edge+shift+saturation
      const matte=target>>(16-8*channel)&255
      pixels[k]=transparent?adjusted:alpha*adjusted+(1-alpha)*matte
    }
  }
}
export function finishPicture(ctx,c,transparent){
  if(!(c.temperature||c.tint||c.highlights||c.shadows||c.exposure||c.sharpness||c.keyColor))return
  const {width,height}=ctx.canvas
  const image=ctx.getImageData(0,0,width,height)
  correct(image.data,width,c,transparent)
  ctx.putImageData(image,0,0)
}
