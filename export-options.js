// SPDX-License-Identifier: AGPL-3.0-or-later
import {size} from './timeline.js'

// Cap the long edge for cinema projects. A 2:1 image cannot fit 2160 by 4320
// on the UHD encoder path, so show the exact 3840 by 1920 dimensions instead.
export function dimensions(ratio,height){
  const [w,h]=size(ratio,height)
  if(Math.max(w,h)<=3840)return [w,h]
  const k=3840/Math.max(w,h)
  return [w,h].map(n=>2*Math.round(k*n/2))
}
export function profile(width,height,fps,rate){
  const blocks=Math.ceil(width/16)*Math.ceil(height/16),work=blocks*fps
  const bitrate=Math.round((rate||Math.min(60,Math.max(1,width*height*fps*.17/1e6)))*1e6)
  const levels=[
    [3600,108000,14,31],[5120,216000,20,32],[8192,245760,20,40],
    [8192,245760,50,41],[8704,522240,50,42],[22080,589824,135,50],
    [36864,983040,240,51],[36864,2073600,240,52]
  ]
  const result=levels.find(([maxBlocks,maxWork,mbps])=>blocks<=maxBlocks&&work<=maxWork&&bitrate<=mbps*1e6)
  if(!result)throw Error('Lower the frame rate, resolution or bitrate.')
  return {bitrate,level:result[3].toString(16)}
}
export function estimate(seconds,bitrate,audio){
  return ((bitrate+(audio?160000:0))*seconds/8/1048576).toFixed(1)+' MiB'
}
export function gifSizes(ratio){
  // The GIF encoder bounds each edge, including the long edge of portrait edits.
  return [240,320,480,640].filter(edge=>Math.max(...dimensions(ratio,edge))<=960)
}
export function loopEstimate(sampleBytes,frames){
  if(!sampleBytes)return '48 MiB limit'
  const size=sampleBytes*frames/1048576
  return (size<.1?'< 0.1':'≈ '+size.toFixed(1))+' MiB'+(size>48?' · May exceed 48 MiB':'')
}
export function exportSize({avc,high,webm,seconds,bitrate,audio}){
  const limit='MP4 limit 192 MiB.'
  const size=()=>estimate(seconds,bitrate,audio)
  if(avc)return {summary:'H.264 ≈ '+size(),advice:'Keep CoreCut visible until the file is ready. '+limit}
  if(high)return {summary:'Unavailable',advice:'UHD encoding is unavailable. Try fewer frames per second or select 1080p.'}
  return {summary:'Motion JPEG',advice:'No size estimate for Motion JPEG. '+limit+
    (webm?' Bitrate applies only to WebM (about '+size()+').':'')}
}
export function timeLeft(seconds){
  const s=Math.max(1,Math.ceil(seconds))
  return s<60?s+'s':Math.floor(s/60)+'m '+s%60+'s'
}
