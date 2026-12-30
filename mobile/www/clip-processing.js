// SPDX-License-Identifier: AGPL-3.0-or-later
import {length,total} from './timeline.js'
import {renderMP4,mix} from './encode.js'
import {rate,stereoWav} from './soundtrack-pcm.js'
import {dimensions} from './export-options.js'

// No project objects or original media are changed here. A successful
// operation supplies an ordinary new asset, so undo and backups work on
// older clients without embedding execution instructions in the draft.
export async function reverseClip(clip,model,media,signal,tick){
  const seconds=length(clip)
  if(seconds>30)throw Error('Split the clip first. Reverse supports up to 30 seconds at a time.')
  const copy={...clip,volume:100,transition:'Cut'}
  const canvas=document.createElement('canvas')
  ;[canvas.width,canvas.height]=dimensions(model.ratio,1080)
  const view={clips:[copy],titles:[],ratio:model.ratio}
  try{
    const {blob}=await renderMP4(canvas,view,media.assets,30,{tick},signal,media.picture,{height:1080,reverse:true})
    return new File([blob],'Reversed clip.mp4',{type:'video/mp4'})
  }finally{canvas.width=canvas.height=1}
}

export async function extractAudio(index,model,media,signal){
  const clip=model.clips[index],end=total(model.clips.slice(0,index+1))
  if(end>60)throw Error('The audio lane supports the first 60 seconds. Trim the edit first.')
  // Preserve the clip offset by mixing earlier clips at zero volume.
  const clips=model.clips.slice(0,index+1).map((c,i)=>({...c,volume:i===index?100:0}))
  const audio=await mix({clips},media.assets,Math.round(end*rate),signal)
  if(!audio)throw Error('This clip has no readable soundtrack.')
  return stereoWav(audio)
}
