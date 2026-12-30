// SPDX-License-Identifier: AGPL-3.0-or-later
import {total,length,split,timedTitles} from './timeline.js'

// Decode text and timing only. ASS drawings, overrides and attached fonts
// aren't rendered, and no URLs in a caption are resolved.
const stamp=s=>{
  const parts=/^(?:(\d{1,4}):)?(\d{1,5}):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(s.trim())
  if(!parts||parts[1]&&+parts[2]>59)return NaN
  return +(parts[1]||0)*3600+(+parts[2])*60+(+parts[3])+Number('0.'+(parts[4]||0))
}
function lyrics(text,limit,add){
  const offset=Number(text.match(/^[ \t]*\[offset:([+-]?\d{1,9})\]/im)?.[1]||0)
  const entries=[]
  for(const line of text.split('\n')){
    const matches=line.matchAll(/\[(\d{1,5}:[0-5]\d(?:[.:]\d{1,3})?)\]/g)
    const value=line.slice(line.lastIndexOf(']')+1).replace(/<\d+:\d\d[.]\d+>/g,'').trim().slice(0,240)
    for(const m of matches){
      if(entries.length>=5000)throw Error('Choose a shorter lyrics file.')
      const millis=Math.round(stamp(m[1].replace(/^(\d+:\d\d):/,'$1.'))*1000)
      entries.push([(millis+offset)/1000,value])
    }
  }
  entries.sort(([a],[b])=>a-b)
  for(let i=0;i<entries.length;){
    let j=i+1
    while(j<entries.length&&entries[j][0]===entries[i][0])j++
    add(entries[i][0],entries[j]?.[0]??limit,entries.slice(i,j).map(row=>row[1]).join('\n'))
    i=j
  }
}
function ass(text,add){
  let fields='layer,start,end,style,name,marginl,marginr,marginv,effect,text'.split(',')
  let events=false
  for(let line of text.split('\n')){
    line=line.trim()
    if(line.startsWith('['))events=line.toLowerCase()==='[events]'
    if(!events||line.length>16384)continue
    if(/^format:/i.test(line))fields=line.slice(7).toLowerCase().split(',').map(s=>s.trim())
    if(!/^dialogue:/i.test(line)||fields.at(-1)!=='text'||fields.length>32)continue
    const parts=line.slice(9).split(',')
    const value=parts.slice(fields.length-1).join(',')
    if(/\\p[1-9]/.test(value))continue
    add(stamp(parts[fields.indexOf('start')]||''),stamp(parts[fields.indexOf('end')]||''),
      value.replace(/\{[^{}]*\}/g,'').replace(/\\[Nn]/g,'\n').replace(/\\h/g,' '))
  }
}
export function readCues(name,body,limit){
  if(body.length>1048576)throw Error('Choose a caption file under 1 MB.')
  const text=body.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
  const out=[]
  function add(start,end,raw){
    start=Math.max(0,start);end=Math.min(end,limit)
    const value=raw.trim().slice(0,240)
    if(start<end&&value&&out.length<1000)out.push({start,end,value,y:83})
  }
  if(/\.lrc$/i.test(name))lyrics(text,limit,add)
  else if(/\.(ass|ssa)$/i.test(name))ass(text,add)
  else if(/\.vtt$/i.test(name)){
    for(const block of text.split(/\n[ \t]*\n/)){
      const lines=block.split('\n')
      if(/^(NOTE|STYLE|REGION|WEBVTT)\b/.test(lines[0]))continue
      const i=lines[0].includes('-->')?0:1
      const timing=lines[i]?.match(/^([\d:.]+)[ \t]+-->[ \t]+([\d:.]+)/)
      if(timing)add(stamp(timing[1]),stamp(timing[2]),lines.slice(i+1).join('\n')
        .replace(/<[^<>\n]{1,250}>/g,'').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'))
    }
  }else return timedTitles(text,limit)
  return out.sort((a,b)=>a.start-b.start)
}

// Use the same source-time and motion interpolation as the split command.
// Work on a new sequence so a rejected edit never partially mutates a draft.
export function cutCue(project,i){
  const target=project.titles[i]
  if(!target?.caption)throw Error('Select a timed caption.')
  if(project.sound)throw Error('Remove the separate soundtrack before cutting. This keeps it from drifting out of sync.')
  const start=target.start,end=Math.min(total(project.clips),target.end)
  if(!(start>=0&&end>start))throw Error('The caption is outside the timeline.')
  const clips=[]
  let pos=0
  for(const clip of project.clips){
    const size=length(clip),next=pos+size
    if(next<=start+1e-8||pos>=end-1e-8)clips.push(clip)
    else {
      const left=start-pos,right=next-end
      if(left>1e-8){
        const pair=[clip]
        split(pair,left)
        clips.push(pair[0])
      }
      if(right>1e-8){
        const pair=[clip]
        split(pair,size-right)
        clips.push(pair[1])
      }
    }
    pos=next
  }
  if(!clips.length)throw Error('Keep at least one clip in the project.')
  if(clips.length>32)throw Error('This cut would exceed the 32-clip limit.')
  const shift=t=>t<=start?t:t<end?start:t-(end-start)
  const adjust=item=>({...item,start:shift(item.start),end:shift(item.end)})
  const keep=t=>t.end-t.start>1e-8
  const titles=project.titles.filter((_,j)=>j!==i).map(adjust).filter(keep)
  const overlay=project.overlay&&adjust(project.overlay)
  return {clips,titles,overlay:overlay&&keep(overlay)?overlay:null}
}
