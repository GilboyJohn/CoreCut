// SPDX-License-Identifier: AGPL-3.0-or-later
import {styled,splitCue,cleanHesitations} from './caption-timing.js'

// Manual transcription distributes complete lines, never estimates spoken
// words. All timestamps in the document are measured in timeline seconds.
function verify(text){
  if(!text.trim())throw Error('Each caption needs text. Use Remove text to delete a caption.')
  if(text.length>240||text.split('\n').length>6)
    throw Error('Keep each caption within six lines and 240 characters.')
}
export function writeLines(value,start,end,style,remaining){
  const lines=value.split(/\r\n?|\n/).map(x=>x.trim()).filter(Boolean)
  if(!lines.length)throw Error('Enter at least one line.')
  if(lines.length>Math.min(1000,remaining))throw Error('Use up to 1,000 captions at a time and 4,000 text items per project.')
  if(!(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end-start>=.04*lines.length))
    throw Error('Allow at least 0.04 seconds per line.')
  const at=i=>i===lines.length?end:start+(end-start)*i/lines.length
  return lines.map((value,i)=>{
    verify(value)
    return styled({value,y:83,start:at(i),end:at(i+1)},style)
  })
}

// Work only on caption objects in the visible transcript. Keep other text,
// including hidden captions outside a trimmed timeline, exactly as it was.
export function updateLines(lines,operation){
  const changes=new Map()
  for(const {cue} of lines){
    const replacement=operation(cue)
    if(replacement!==undefined&&replacement!==cue.value){
      verify(replacement)
      changes.set(cue,replacement)
    }
  }
  return changes
}
export function withoutFillers(cue){
  // The caption cleaner also normalizes whitespace. Don't reflow lines
  // without an actual hesitation, or silently erase an entire caption.
  const text=cue.value.split('\n').flatMap(line=>{
    const changed=cleanHesitations(line)
    if(changed===line.trim().replace(/[ \t]+/g,' '))return [line]
    return changed?[changed]:[]
  }).join('\n')
  return text.trim()?text:cue.value
}
export function replaceWords(lines,query,replacement){
  if(!query.trim())throw Error('Enter the text to find.')
  const pattern=new RegExp(query.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&'),'giu')
  return updateLines(lines,cue=>{
    const text=cue.value.replace(pattern,()=>replacement)
    return text===cue.value?text:text.trim()
  })
}
export function divideCaption(cue,time,duration){
  const result=splitCue({...cue,end:Math.min(duration,cue.end)},time)
  if(!result)throw Error('Move the playhead inside a caption with at least two words.')
  result[1].end=cue.end
  return result
}
export function joinCaptions(first,next){
  if(!next||first.end>next.start||next.start-first.end>2)
    throw Error('Choose two captions without overlap and no more than two seconds apart.')
  const value=first.value.trimEnd()+'\n'+next.value.trimStart()
  verify(value)
  return {...first,value,end:next.end}
}

export function subtitleText(lines,format,stamp){
  if(format==='txt')return lines.map(({cue})=>cue.value.trim()).join('\n')+'\n'
  const web=format==='vtt'
  const time=ms=>web?stamp(ms).replace(',','.'):stamp(ms)
  const rows=lines.map(({cue,start,stop},i)=>{
    let text=cue.value.trim().replace(/\r\n?/g,'\n').replace(/\n(?:[ \t]*\n)+/g,'\n')
    // VTT cue text can be interpreted as markup. Keep literal angle brackets
    // and ampersands in the authored caption.
    if(web)text=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    return (web?'':String(i+1)+'\n')+time(start)+' --> '+time(stop)+'\n'+text
  })
  return (web?'WEBVTT\n\n':'')+rows.join('\n\n')+'\n'
}
