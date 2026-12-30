// SPDX-License-Identifier: AGPL-3.0-or-later
import {length,total,split} from './timeline.js'

// Shared with the help sheet. Keep native text editing, browser zoom and
// assistive-technology modifier combinations out of the editor dispatch.
export const shortcuts=[
  ['Space','Play or pause','play'],['← / →','Step one frame','step'],
  ['Shift + ← / →','Step one second','second'],['↑ / ↓','Previous or next cut','jump'],
  ['Home / End','Start or end','ends'],['S / Ctrl + B','Split at playhead','split'],
  ['Q / W','Trim left or right to playhead','trim'],['Ctrl + D','Duplicate','duplicate'],
  ['Delete','Delete selected clip','delete'],['M','Mute or restore volume','mute'],
  ['F','Insert still at playhead','freeze'],['C','Crop','crop'],['T','Add text','title'],
  ['R','Rotate clockwise','rotate'],['N','Snap to cuts and captions','snap'],
  ['− / +','Timeline zoom','zoom'],['0','Fit timeline','fit'],
  ['Ctrl + Z','Undo','undo'],['Ctrl + Shift + Z','Redo','redo'],
  ['Ctrl + I','Import media','append'],['Ctrl + Shift + F','Full screen preview','full'],
  ['Ctrl + E','Export','export'],['?','Shortcut guide','help']
]
export function command(e){
  if(e.altKey||e.isComposing||e.defaultPrevented)return
  const key=e.key.toLowerCase()
  if(e.metaKey||e.ctrlKey){
    if(e.repeat)return
    if(e.shiftKey)return {z:'redo',f:'full'}[key]
    return {z:'undo',y:'redo',b:'split',d:'duplicate',i:'append',e:'export'}[key]
  }
  if(key==='arrowright'||key==='arrowleft')return (key==='arrowright'?'next':'prev')+(e.shiftKey?'Second':'Frame')
  if(key==='?'&&!e.repeat)return 'help'
  if(key==='+'||key==='=')return 'zoom'
  if(e.shiftKey)return
  if(key==='-')return 'minus'
  if(e.repeat)return
  return {arrowup:'previous',arrowdown:'next',home:'home',end:'end',s:'split',q:'left',w:'right',
    delete:'delete',backspace:'delete',m:'mute',f:'freeze',c:'crop',t:'title',r:'rotate',n:'snap',
    '0':'fit',' ':'play',h:'pan',v:'pointer'}[key]
}
export function boundaries(clips){
  let t=0
  return [0,...clips.map(c=>t+=length(c))]
}
export function nearestCut(model,time,width){
  const ends=boundaries(model.clips)
  let distance=Math.min(.16,ends.at(-1)*6/Math.max(1,width)),result=time
  function consider(point){
    const d=Math.abs(point-time)
    if(d<distance&&point>=0&&point<=ends.at(-1)){distance=d;result=point}
  }
  for(const p of ends)consider(p)
  for(const t of model.titles){consider(t.start);consider(t.end)}
  return result
}

// Reuse split so trimming a keyframed, retimed clip keeps its motion curve.
export function trimTo(clip,elapsed,side){
  const pair=[clip]
  split(pair,elapsed)
  return side==='left'?pair[1]:pair[0]
}
export function insertStill(clips,index,elapsed,still){
  const span=length(clips[index])
  const middle=elapsed>=.1&&elapsed<=span-.1
  if(clips.length+(middle?2:1)>32)throw Error('A freeze frame needs another clip slot. Use fewer than 32 clips.')
  const next=clips.slice()
  if(middle)split(next,total(next.slice(0,index))+elapsed)
  const at=index+Number(elapsed>=.1)
  next.splice(at,0,still)
  return {clips:next,index:at}
}
