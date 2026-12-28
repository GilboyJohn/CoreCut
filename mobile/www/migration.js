// SPDX-License-Identifier: AGPL-3.0-or-later
// Load only the files deliberately selected in the picker. Draft paths are
// untrusted labels, never locations to open, fetch or save in a CoreCut Mobile draft.
import {clamp} from './timeline.js'

export const draftLimit=12*1024*1024
const basename=s=>typeof s==='string'?s.split(/[\\/]/).pop().normalize('NFC').trim().toLowerCase():''
const list=x=>Array.isArray(x)?x:[]
const num=(n,f)=>Number.isFinite(n)?n:f
const seconds=n=>num(n,0)/1e6
const span=r=>({start:seconds(r?.start),duration:seconds(r?.duration)})
const fail=message=>{throw Error(message)}
const fallback='Try an exported video with optional SRT subtitles.'
const clean=s=>typeof s==='string'?s.replace(/[\u0000-\u0009\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim():''
function materialIndex(items){
  const m=new Map()
  for(const item of list(items)){
    if(typeof item?.id!=='string'||!item.id)continue
    if(m.has(item.id))fail('Duplicate material IDs. '+fallback)
    m.set(item.id,item)
  }
  return m
}
function getTitle(item){
  let raw=item?.content??item?.text
  if(typeof raw==='string'&&raw.trimStart().startsWith('{')){
    try{raw=JSON.parse(raw).text}catch{return ''}
  }
  return clean(raw).slice(0,240)
}
const ratios=['9:16','16:9','1:1','4:5','4:3','3:4','2:1']
export function readDraft(raw){
  if(typeof raw!=='string'||raw.length>draftLimit)fail('Choose a readable draft under 12 MB.')
  let source
  try{source=JSON.parse(raw.replace(/^\uFEFF/,''))}catch{fail('This draft is unreadable or encrypted. '+fallback)}
  const tracks=list(source?.tracks)
  if(!tracks.length||!source?.materials)fail('Choose draft_content.json or draft_info.json with local tracks.')
  const videos=materialIndex(source.materials.videos),texts=materialIndex(source.materials.texts)
  const notes=new Set(),titles=[],cuts=[],files=new Map(),labels=new Map()
  let skipped=0
  const w=num(source.canvas_config?.width,0),h=num(source.canvas_config?.height,0)
  const ratio=ratios.find(s=>{const [x,y]=s.split(':').map(Number);return w>0&&h>0&&Math.abs(w/h-x/y)<.01})
  if(!ratio)notes.add('Canvas set to 16:9. Check the framing.')
  for(const track of tracks){
    const parts=list(track?.segments)
    if(!parts.length)continue
    if(track.type==='text'||track.type==='subtitle'){
      for(const part of parts){
        const {start,duration}=span(part?.target_timerange)
        if(duration<=0||titles.length>=1000||part?.visible===false){skipped++;continue}
        const item=texts.get(part?.material_id)
        if(!item){skipped++;continue}
        if(!labels.has(item))labels.set(item,getTitle(item))
        const value=labels.get(item)
        if(!value){skipped++;continue}
        const y=clamp(50-num(part.clip?.transform?.y,-.52)*50,6,94)
        titles.push({start:Math.max(0,start),end:start+duration,value,y,size:6,font:'sans-serif',color:'#ffffff'})
      }
      continue
    }
    if(track.type!=='video'||cuts.length){skipped+=parts.length;continue}
    if(parts.length>32)fail('CoreCut Mobile supports 32 main clips per draft. '+fallback)
    for(const part of parts){
      const item=videos.get(part?.material_id)
      const file=basename(item?.path)||basename(item?.material_name)
      if(!file||file.length>255||part.visible===false||item?.type==='draft'||item?.type==='compound')fail('A main clip is hidden, nested or has no local filename. '+fallback)
      // A file picker returns basenames only. Never link two different
      // source locations to a single selection, even on repeated clips.
      const path=basename(item.path)?item.path.replaceAll('\\','/'):''
      const origin=path.includes('/')?'path:'+path:'id:'+item.id
      if(files.has(file)&&files.get(file)!==origin)fail('Different sources share a filename. Use unique media names in a copy of the draft or import an exported video.')
      const target=span(part.target_timerange),trim=span(part.source_timerange)
      if(target.duration<.1||target.start<0||trim.start<0||trim.duration<0||target.start+target.duration>86400)fail('Invalid or unsupported clip timing. '+fallback)
      const rate=trim.duration>0?trim.duration/target.duration:num(part.speed,1)
      if(rate<.24999||rate>4.00001)fail('A clip falls outside the 0.25× to 4× speed range. '+fallback)
      const x=clamp(num(part.clip?.transform?.x,0)*50,-80,80)
      const y=clamp(-num(part.clip?.transform?.y,0)*50,-80,80)
      const zoom=clamp(num(part.clip?.scale?.x,1)*100,25,320)
      const angle=(num(part.clip?.rotation,0)%360+360)%360
      if(angle%90)notes.add('Only quarter turns are retained.')
      const volume=part.has_audio===false||item.has_audio===false?0:clamp(num(part.volume,1)*100,0,150)
      cuts.push({file,at:target.start,seconds:target.duration,start:trim.start,rate:clamp(rate,.25,4),
        x,y,zoom,toX:x,toY:y,toZoom:zoom,angle:angle%90?0:angle,flip:!!part.clip?.flip?.horizontal,volume})
      files.set(file,origin)
    }
  }
  if(!cuts.length)fail('No main picture track was found. '+fallback)
  cuts.sort((a,b)=>a.at-b.at)
  let end=0
  for(const c of cuts){
    if(Math.abs(c.at-end)>.002)fail('Gaps or overlapping main clips would shift this edit. '+fallback)
    end+=c.seconds
  }
  if(seconds(source.duration)>end+.04)fail('The project continues beyond its picture track. '+fallback)
  for(const t of titles)t.end=Math.min(end,t.end)
  const visible=titles.filter(t=>t.start<t.end)
  skipped+=titles.length-visible.length
  if(skipped)notes.add(skipped+' additional or unsupported items omitted, including any separate audio or overlay tracks.')
  if(visible.length)notes.add('Text is editable. Check the default fonts and positioning.')
  notes.add('Review before sharing. Masks, privacy blurs, effects, transitions, keyframes and speed curves do not transfer.')
  return {name:clean(source.name).slice(0,60)||'Imported project',ratio:ratio||'16:9',cuts,titles:visible,files:[...files.keys()],notes:[...notes],duration:end}
}

export function matchFiles(plan,picked){
  const matched=new Map()
  for(const file of picked){
    const name=basename(file.name)
    if(!plan.files.includes(name))continue
    if(matched.has(name))fail('Two files share a name. Choose only one copy of each file.')
    matched.set(name,file)
  }
  const missing=plan.files.filter(name=>!matched.has(name))
  if(missing.length)fail('Missing '+missing.length+' files. Select the full set, including '+missing[0].slice(0,65)+'.')
  return matched
}
export function assemble(plan,loaded,makeClip){
  return plan.cuts.map(({file,at,seconds,start,rate,...view})=>{
    const asset=loaded.get(file)
    if(!asset||asset.kind==='audio')fail('A picture or video could not be linked.')
    if(asset.kind==='img'){
      if(seconds>60)fail('Photo clips longer than one minute are unsupported.')
      return {...makeClip(asset),...view,end:seconds}
    }
    const end=start+rate*seconds
    if(end>asset.length+.002)fail('A selected video is shorter than its trim. Check the original files.')
    return {...makeClip(asset),...view,start,end,rate}
  })
}
