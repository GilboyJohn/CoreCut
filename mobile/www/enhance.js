// SPDX-License-Identifier: AGPL-3.0-or-later
import {clamp} from './timeline.js'

// Fit three luminance groups directly to the selected frame. The clusters
// separate shadows, midtones and highlights without sending pixels off device.
export function analyze(rgba){
  const bins=new Uint32Array(256)
  let count=0,sum=0,color=0
  for(let i=0;i<rgba.length;i+=4){
    if(rgba[i+3]<128)continue
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2],y=Math.round(.2126*r+.7152*g+.0722*b)
    ++bins[y];count++;sum+=y
    color+=Math.max(r,g,b)-Math.min(r,g,b)
  }
  if(!count)throw Error('Choose a frame with a visible image.')
  let lo=0,hi=255
  while(!bins[lo])lo++
  while(!bins[hi])hi--
  const center=[lo,(lo+hi)/2,hi]
  const weight=[0,0,0]
  for(let pass=0;pass<10;pass++){
    const totals=[0,0,0]
    weight.fill(0)
    for(let v=0;v<256;v++)if(bins[v]){
      const k=v<(center[0]+center[1])/2?0:v<(center[1]+center[2])/2?1:2
      totals[k]+=v*bins[v];weight[k]+=bins[v]
    }
    for(let k=0;k<3;k++)if(weight[k])center[k]=totals[k]/weight[k]
  }
  const levels=center.filter((_,i)=>weight[i]>count*.025)
  const spread=levels.at(-1)-levels[0]
  const mid=sum/count
  const contrast=spread<12?100:clamp(Math.round(100+(148-spread)*.18),94,123)
  const target=mid+.38*(120-mid)
  const light=clamp(Math.round((128+(target-128)*100/contrast)*100/Math.max(1,mid)),80,140)
  const chroma=color/count
  return {light,contrast,sat:chroma<3?100:clamp(Math.round(100+(56-chroma)*.3),90,119)}
}

export function inspect(source){
  const image=document.createElement('canvas')
  image.width=96;image.height=96
  const ctx=image.getContext('2d')
  ctx.drawImage(source,0,0,96,96)
  return analyze(ctx.getImageData(0,0,96,96).data)
}
