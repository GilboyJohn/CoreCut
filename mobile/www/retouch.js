// SPDX-License-Identifier: AGPL-3.0-or-later
// Extra adjustments run on the composited picture before text and overlays.
// The same path is used for preview, frame captures and every video format.
export const corrections={
  exposure:[-2,2],temperature:[-100,100],tint:[-100,100],shadows:[-100,100],
  highlights:[-100,100],sharpness:[0,100],straighten:[-45,45],
  cropLeft:[0,45],cropRight:[0,45],cropTop:[0,45],cropBottom:[0,45],
  tolerance:[0,100],softness:[0,100],subjectX:[0,100],subjectY:[0,100]
}

// Work on a bounded grid even when saving a 4K still. Each video frame is
// independent, so seeking, reversing an edit and exporting give the same matte.
export function subjectMask(pixels,width,c,grid=false){
  const height=pixels.length/(4*width),scale=Math.min(1,224/Math.max(width,height))
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
  const n=w*h,colors=new Uint8Array(3*n),labels=new Int32Array(n),queue=new Int32Array(n)
  const dx=width/w,dy=height/h
  for(let y=0;y<h;y++){
    const top=Math.floor((y+.25)*dy)*width,bottom=Math.floor((y+.75)*dy)*width
    for(let x=0;x<w;x++){
      const left=Math.floor((x+.25)*dx),right=Math.floor((x+.75)*dx)
      const i=y*w+x
      for(let ch=0;ch<3;ch++){
        colors[3*i+ch]=(pixels[4*(top+left)+ch]+pixels[4*(top+right)+ch]+
          pixels[4*(bottom+left)+ch]+pixels[4*(bottom+right)+ch]+2)>>2
      }
    }
  }
  // Flood inward from the frame edges. Leave the lower middle open for
  // portraits, and skip black padding from Fit before starting each flood.
  let end=0
  function seed(i){
    if(!labels[i]){labels[i]=-1;queue[end++]=i}
  }
  function border(start,step,span,stride,depth,bottom=false){
    for(let line=0;line<depth;line++,start+=stride){
      let lit=0
      for(let j=0;j<span;j++){
        const k=3*(start+j*step)
        if(colors[k]+colors[k+1]+colors[k+2]>6)lit++
      }
      // A small first patch of color may be a subject on a black backdrop.
      if(line&&lit&&lit<span*.65)break
      for(let j=0;j<span;j++)if(!bottom||j<span*.16||j>=span*.84)seed(start+j*step)
      if(lit)break
    }
  }
  border(0,w,h,1,w);border(w-1,w,h,-1,w)
  border(0,1,w,w,h);border(n-w,1,w,-w,h,true)
  const limit=(9+(c.tolerance??20)*1.45)**2
  function visit(i,j,label){
    if(labels[j])return
    const a=3*i,b=3*j
    if(label<0&&(colors[a]-colors[b])**2+(colors[a+1]-colors[b+1])**2+
      (colors[a+2]-colors[b+2])**2>limit)return
    labels[j]=label;queue[end++]=j
  }
  function grow(label){
    for(let k=0;k<end;k++){
      const i=queue[k],x=i%w
      if(x)visit(i,i-1,label)
      if(x+1<w)visit(i,i+1,label)
      if(i>=w)visit(i,i-w,label)
      if(i+w<n)visit(i,i+w,label)
    }
  }
  const seeds=queue.slice(0,end)
  grow(-1)
  // Choose the nearest connected foreground, penalizing isolated noise.
  // The point need not stay on the same pixel when the subject moves.
  const tx=(c.subjectX??50)*(w-1)/100,ty=(c.subjectY??50)*(h-1)/100
  let best=Infinity,chosen=0,count=0,regions=0
  for(let i=0;i<n;i++)if(!labels[i]){
    regions++
    const label=i+1
    labels[i]=label;queue[0]=i;end=1
    grow(label)
    let distance=Infinity
    for(let k=0;k<end;k++){
      const j=queue[k]
      distance=Math.min(distance,(j%w-tx)**2+(Math.floor(j/w)-ty)**2)
    }
    const score=distance+n*.035/end
    if(score<best){best=score;chosen=label;count=end}
  }
  let alpha=new Uint8Array(n)
  for(let i=0;i<n;i++)if(labels[i]===chosen)alpha[i]=255
  // A textured subject can have many tiny disconnected features. In that
  // case compete two paths through the image instead of keeping one feature.
  // Each strong edge costs more to cross than a gradual change in lighting.
  if(count&&count<n*.035&&regions>8){
    const fg=new Float32Array(n).fill(Infinity),bg=new Float32Array(n).fill(Infinity)
    const center=Math.round(ty)*w+Math.round(tx)
    fg[center]=0
    // Recurring edge colors can also be seen through gaps in a subject.
    // Give them a head start without discarding matching detail at the tap.
    const palette=new Uint16Array(512)
    const bin=i=>((colors[i*3]>>5)<<6)|((colors[i*3+1]>>5)<<3)|(colors[i*3+2]>>5)
    for(const i of seeds){
      const color=bin(i)
      palette[color]++
      bg[i]=0
    }
    const frequent=[]
    for(let i=0;i<palette.length;i++)if(palette[i]>seeds.length*.04)frequent.push(i)
    const similar=(a,b)=>((a>>6)-(b>>6))**2+((a>>3&7)-(b>>3&7))**2+((a&7)-(b&7))**2<=2
    for(let i=0;i<n;i++){
      const color=bin(i)
      if(!bg[i]||similar(color,bin(center)))continue
      for(const edge of frequent)if(similar(color,edge)){bg[i]=60;break}
    }
    function relax(i,j){
      const a=3*i,b=3*j
      const d=(colors[a]-colors[b])**2+(colors[a+1]-colors[b+1])**2+(colors[a+2]-colors[b+2])**2
      const cost=1+Math.min(100,d/180)
      fg[i]=Math.min(fg[i],fg[j]+cost)
      bg[i]=Math.min(bg[i],bg[j]+cost)
    }
    for(let pass=0;pass<2;pass++){
      for(let i=0;i<n;i++){
        if(i%w)relax(i,i-1)
        if(i>=w)relax(i,i-w)
      }
      for(let i=n-1;i>=0;i--){
        if(i%w<w-1)relax(i,i+1)
        if(i+w<n)relax(i,i+w)
      }
    }
    const bias=1.9-(c.tolerance??20)*.015
    for(let i=0;i<n;i++)alpha[i]=fg[i]<bg[i]*bias?255:0
  }
  const feather=(c.softness??10)/100
  if(feather>0){
    let next=new Uint8Array(n)
    for(let pass=0;pass<feather*6;pass++){
      const amount=Math.min(1,feather*6-pass)
      for(let i=0;i<n;i++){
        const mean=(alpha[i%w?i-1:i]+alpha[i%w<w-1?i+1:i]+alpha[i>=w?i-w:i]+alpha[i+w<n?i+w:i])/4
        next[i]=Math.round(alpha[i]+(mean-alpha[i])*amount*.8)
      }
      const tmp=alpha;alpha=next;next=tmp
    }
  }
  if(grid)return alpha
  // Bilinear upsampling, guided by the original pixels where the mask
  // changes, keeps high-contrast edges aligned at export resolution.
  function weight(i,k){
    const j=3*i
    return 1/(1024+(colors[j]-pixels[k])**2+(colors[j+1]-pixels[k+1])**2+(colors[j+2]-pixels[k+2])**2)
  }
  return k=>{
    const p=k/4,x=Math.max(0,(p%width+.5)/dx-.5),y=Math.max(0,(Math.floor(p/width)+.5)/dy-.5)
    const col=Math.floor(x),row=Math.floor(y),fx=x-col,fy=y-row
    const a=row*w+col,b=col+1<w?a+1:a,d=row+1<h?a+w:a,e=d+b-a
    if(alpha[a]===alpha[b]&&alpha[a]===alpha[d]&&alpha[a]===alpha[e])return alpha[a]/255
    const wa=(1-fx)*(1-fy)*weight(a,k),wb=fx*(1-fy)*weight(b,k)
    const wd=(1-fx)*fy*weight(d,k),we=fx*fy*weight(e,k)
    return (wa*alpha[a]+wb*alpha[b]+wd*alpha[d]+we*alpha[e])/(255*(wa+wb+wd+we))
  }
}

export function correct(pixels,width,c,transparent=false){
  const {temperature=0,tint=0,shadows=0,highlights=0,exposure=0,sharpness=0}=c
  const contrast=sharpness/100,exposureScale=2**exposure
  const key=c.keyColor?parseInt(c.keyColor.slice(1),16):null
  const mask=key===null&&c.subjectX!==undefined?subjectMask(pixels,width,c):null
  const red=tint*.15+temperature*.45,green=-tint*.42,blue=tint*.15-temperature*.45
  // Ordinary colour adjustments leave alpha untouched. Avoid the per-channel
  // matte and neighbour work, and compute luma only for tonal adjustments.
  if(key===null&&!mask&&!contrast){
    if(!(temperature||tint||exposure||shadows||highlights))return
    for(let i=0;i<pixels.length;i+=4){
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
      let shift=0
      if(shadows||highlights){
        const luma=(r*54+g*183+b*19)/65280
        shift=shadows*(1-luma)**2+highlights*luma**2
      }
      pixels[i]=r*exposureScale+shift+red
      pixels[i+1]=g*exposureScale+shift+green
      pixels[i+2]=b*exposureScale+shift+blue
    }
    return
  }
  const target=parseInt((c.background||'#000000').slice(1),16)
  const threshold=(c.tolerance??20)*2.55
  const fade=Math.max(1,(c.softness??10)*2.55)
  const row=width*4
  // Sharpen in place. Preserve the two most recent source rows for the
  // top and left neighbours. The right and bottom pixels are still intact.
  const lines=contrast?new Uint8ClampedArray(row*2):null
  let line=0
  for(let i=0;i<pixels.length;i+=4){
    const col=lines?i%row:0
    if(lines&&!col){
      line=row-line
      lines.set(pixels.subarray(i,i+row),line)
    }
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
    let alpha=mask?mask(i):1
    if(key!==null){
      const distance=Math.sqrt((r-(key>>16))**2+(g-(key>>8&255))**2+(b-(key&255))**2)
      alpha=Math.min(1,Math.max(0,(distance-threshold)/fade))
    }
    if(transparent)pixels[i+3]=Math.round(alpha*pixels[i+3])
    if(!alpha||!(temperature||tint||shadows||highlights||exposure||contrast)){
      if(!transparent&&alpha<1){
        pixels[i]=alpha*r+(1-alpha)*(target>>16)
        pixels[i+1]=alpha*g+(1-alpha)*(target>>8&255)
        pixels[i+2]=alpha*b+(1-alpha)*(target&255)
      }
      continue
    }
    const luma=(r*54+g*183+b*19)/65280
    const shift=shadows*(1-luma)**2+highlights*luma**2
    const sharpen=col&&col!==row-4&&i>=row&&i<pixels.length-row
    for(let channel=0;channel<3;channel++){
      const k=i+channel
      const saturation=channel===1?green:channel===0?red:blue
      const x=col+channel
      const edge=sharpen?(pixels[k]*4-lines[line+x-4]-pixels[k+4]-lines[row-line+x]-pixels[k+row])*contrast*.42:0
      const adjusted=pixels[k]*exposureScale+edge+shift+saturation
      const matte=target>>(16-8*channel)&255
      pixels[k]=transparent?adjusted:alpha*adjusted+(1-alpha)*matte
    }
  }
}
// Fast canvas compositing keeps the readback and JS work at mask size,
// even for a full resolution movie. Reuse a single small scratch surface.
let scratch
function composite(ctx,c,transparent){
  const {width,height}=ctx.canvas,scale=Math.min(1,224/Math.max(width,height))
  const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
  scratch??=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
  if(scratch.canvas.width!==w)scratch.canvas.width=w
  if(scratch.canvas.height!==h)scratch.canvas.height=h
  scratch.globalCompositeOperation='copy'
  scratch.drawImage(ctx.canvas,0,0,w,h)
  const image=scratch.getImageData(0,0,w,h)
  const alpha=subjectMask(image.data,w,c,true)
  const matte=parseInt((c.background||'#000000').slice(1),16)
  for(let i=0;i<alpha.length;i++){
    image.data[i*4]=matte>>16
    image.data[i*4+1]=matte>>8&255
    image.data[i*4+2]=matte&255
    image.data[i*4+3]=255-alpha[i]
  }
  scratch.putImageData(image,0,0)
  ctx.save()
  if(transparent)ctx.globalCompositeOperation='destination-out'
  ctx.drawImage(scratch.canvas,0,0,width,height)
  ctx.restore()
}
export function finishPicture(ctx,c,transparent){
  if(c.subjectX!==undefined&&!c.keyColor&&typeof document!=='undefined'&&
    !(c.temperature||c.tint||c.highlights||c.shadows||c.exposure||c.sharpness))return composite(ctx,c,transparent)
  if(!(c.temperature||c.tint||c.highlights||c.shadows||c.exposure||c.sharpness||c.keyColor||c.subjectX!==undefined))return
  const {width,height}=ctx.canvas
  const image=ctx.getImageData(0,0,width,height)
  correct(image.data,width,c,transparent)
  ctx.putImageData(image,0,0)
}
