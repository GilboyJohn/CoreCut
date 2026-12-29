// SPDX-License-Identifier: AGPL-3.0-or-later
// Keep a single editable line. Word steps use the cue duration, not guessed
// speech timestamps, and use the same boundaries for preview and export.
export const captionStyles={
  Classic:{color:'#ffffff',font:'sans-serif',size:6},
  Spotlight:{color:'#ffffff',font:'sans-serif',size:10},
  Lemon:{color:'#ffe04b',font:'sans-serif',size:9},
  Editorial:{color:'#ffffff',font:'serif',size:7},
  Typewriter:{color:'#85ffed',font:'monospace',size:6}
}
export function styled(cue,style){
  return {...cue,...captionStyles[style],caption:style}
}
export function wordAt(cue,time){
  if(cue.caption!=='Spotlight'&&cue.caption!=='Lemon')return {value:cue.value,next:cue.end}
  const words=cue.value.trim().split(/\s+/u)
  const step=(cue.end-cue.start)/words.length
  const current=Math.min(words.length-1,Math.max(0,Math.floor((time-cue.start)/step+1e-9)))
  return {value:words[current].toUpperCase(),next:Math.min(cue.end,cue.start+step*(current+1))}
}
export function splitCue(cue,sec){
  const matches=[...cue.value.matchAll(/\S+/gu)]
  if(sec-cue.start<.04||cue.end-sec<.04||matches.length<2)return
  const pos=Math.round(matches.length*(sec-cue.start)/(cue.end-cue.start))
  const offset=matches[Math.max(1,Math.min(matches.length-1,pos))].index
  return [{...cue,end:sec,value:cue.value.slice(0,offset).trimEnd()},
    {...cue,start:sec,value:cue.value.slice(offset)}]
}
// Only remove standalone hesitation sounds after the user reviews the text.
export function cleanHesitations(line){
  return line.replace(/(^|\s)(?:u+h+|u+m+|e+r+m+|h+m+)[,.]?(?=\s|$)/giu,'$1').replace(/[ \t]+/g,' ').trim()
}
export function captionMix(project,source){
  if(source==='Video')project.sound=null
  if(source==='Audio')for(const clip of project.clips)clip.volume=0
  return project
}
