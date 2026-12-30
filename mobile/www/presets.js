// SPDX-License-Identifier: AGPL-3.0-or-later
import {clamp} from './timeline.js'
import {looks} from './catalog.js'

export const lengthOf=t=>t.grid?t.seconds:t.durations?.reduce((a,b)=>a+b,0)??t.art.length*t.seconds
export function applyTemplate(t,m,files,demo=false){
  const [light,contrast,sat,gray,sepia]=looks[t.look]
  m.name=t.name
  let gridEnd
  if(t.grid){
    // Keep all panes inside their sources, even when pane one is a still.
    gridEnd=Math.min(t.seconds,...m.clips.map((c,i)=>files[i].type.startsWith('image/')?60:c.end))
    const [first,...others]=m.clips
    first.tiles=others.map(c=>c.key)
    if(t.orbit)Object.assign(first,{effect:'Orbit',strength:100})
    m.clips=[first]
  }
  let duration=0
  for(const [i,c] of m.clips.entries()){
    const seconds=t.durations?.[i]??t.seconds
    const change=t.cuts?.[i-1]
    // Stretch a bundled cut to fit a longer storyboard beat. Preserve
    // native source times for trim bounds, backup and export.
    const stretch=demo&&!t.grid&&files[i].type.startsWith('video/')&&c.end<seconds
    c.end=gridEnd??(files[i].type.startsWith('image/')?seconds:Math.min(c.end,seconds))
    if(stretch)c.rate=c.end/seconds
    const span=c.end/(c.rate||1)
    // Anchor editable titles to actual shot boundaries. A short video can
    // shorten the opening or move a later cue, never detach it from its shot.
    const text=i?change?.text:t.title
    if(text)m.titles.push({value:text,start:duration,end:duration+span,fade:.2,
      color:'#ffffff',font:t.font,size:i?6:8,y:t.y,...(t.entrance?{motion:t.entrance}:{})})
    if(t.closing&&i===m.clips.length-1)m.titles.push({value:t.closing,start:duration,end:duration+span,fade:.2,
      color:'#ffffff',font:t.font,size:5,y:80,motion:'Lift'})
    duration+=span
    Object.assign(c,{light,contrast,sat:t.sat??sat,gray,sepia,toZoom:change?.zoom??t.zoom,curve:'Smooth'})
    if(t.pan!==undefined){
      c.toX=i%2?-t.pan:t.pan
      c.curve=i%2?'Ease out':'Smooth'
      // Quick inserts still need a few frames outside the transition.
      if(i)c.entrance=Math.min(.48,Math.max(.1,span*.4))
    }
    if(i)c.transition=change?.transition??t.transition
    if(t.effect&&(i===0||i===m.clips.length-1))Object.assign(c,{effect:t.effect,strength:66})
  }
  // A shorter source removes only the tail of its slot. Preserve the local
  // offsets of later imported titles and trim cues that span a removed tail.
  function atShot(time){
    let offset=0
    for(const [i,c] of m.clips.entries()){
      const seconds=t.durations?.[i]??t.seconds
      if(time<=seconds)return offset+Math.min(time,c.end/(c.rate||1))
      time-=seconds
      offset+=c.end/(c.rate||1)
    }
    return duration
  }
  for(const a of t.labels??[]){
    const start=atShot(a.start),end=atShot(a.end)
    if(start<end)m.titles.push({...a,start,end})
  }
}

const list=x=>Array.isArray(x)?x:[]
const finite=(x,fallback=0)=>Number.isFinite(x)?x:fallback
const secs=x=>finite(x)/1e6
const indexed=items=>{
  const map=new Map()
  for(const a of list(items)){
    if(typeof a?.id!=='string'||map.has(a.id))throw Error('Invalid or duplicate material ID.')
    map.set(a.id,a)
  }
  return map
}
const ratios=['9:16','1:1','16:9','4:5','4:3','3:4','2:1']
function ratioOf(source){
  const {width:w,height:h}=source?.canvas_config??{}
  return ratios.find(r=>{const [x,y]=r.split(':');return w>0&&h>0&&Math.abs(w/h-x/y)<.012})
}

// Keep layout, not source footage, creator text, fonts, file paths or URLs.
// A shared template should never expose the words in a private draft.
export function readLayout(raw){
  if(typeof raw!=='string'||raw.length>12*1024**2)throw Error('Choose a preset under 12 MB.')
  let source
  try{source=JSON.parse(raw.replace(/^\uFEFF/,''))}catch{throw Error('Choose a readable, unencrypted preset JSON.')}
  if(!source?.materials||!Array.isArray(source.tracks))throw Error('No editable tracks in this preset.')
  const labels=[],durations=[]
  let ratio=ratioOf(source),grid=false,remaining=4000
  const visual=source.tracks.filter(t=>t?.type==='video'&&list(t.segments).length)
  if(visual.length>1){
    const spans=visual.map(t=>t.segments[0]?.target_timerange)
    if(visual.length>9||visual.some(t=>t.segments.length!==1)||spans.some(r=>!r||r.start!==0||r.duration!==spans[0].duration))
      throw Error('Overlapping clips need equal start and duration for a split screen.')
    grid=true
  }
  let end=0
  for(const track of visual){
    for(const s of track.segments){
      const start=secs(s?.target_timerange?.start),duration=secs(s?.target_timerange?.duration)
      if(s?.visible===false||duration<.1||duration>60||(!grid&&Math.abs(start-end)>.002)||durations.length>=32)
        throw Error('Use 1–32 adjoining slots of 0.1 to 60 seconds each.')
      durations.push(duration)
      end=start+duration
    }
  }
  function scan(d,base,minimum,maximum,x,y,scale,depth){
    if(depth>5||!Array.isArray(d?.tracks)||!d.materials)throw Error('Cannot read this nested preset.')
    const texts=indexed(d.materials.texts),drafts=indexed(d.materials.drafts)
    for(const t of d.tracks)for(const s of list(t?.segments)){
      if(--remaining<0)throw Error('This layout is too complex.')
      if(!s||s.visible===false)continue
      const at=base+secs(s.target_timerange?.start)
      const start=Math.max(minimum,at),finish=Math.min(maximum,at+secs(s.target_timerange?.duration))
      if(!(finish>start))continue
      const cx=x+finite(s.clip?.transform?.x)*scale*50,cy=y-finite(s.clip?.transform?.y)*scale*50
      const k=scale*clamp(finite(s.clip?.scale?.x,1),.1,4)
      if(t.type==='text'||t.type==='subtitle'){
        const text=texts.get(s.material_id)
        if(!text)continue
        if(labels.length>=64)throw Error('Use a layout with up to 64 titles.')
        const color=typeof text.text_color==='string'&&/^#[a-f0-9]{6}$/i.test(text.text_color)?text.text_color:'#ffffff'
        labels.push({value:'Your text',x:clamp(cx,4,96),y:clamp(cy,4,96),font:'sans-serif',
          size:clamp(finite(text.text_size,36)*k/6,3,16),color,start,end:finish})
      }
      if(t.type!=='video')continue
      for(const ref of list(s.extra_material_refs)){
        if(--remaining<0)throw Error('This layout is too complex.')
        const child=drafts.get(ref)?.draft
        if(!child)continue
        if(finite(s.speed,1)!==1)throw Error('Retimed nested layouts need a desktop edit.')
        ratio??=ratioOf(child)
        scan(child,at-secs(s.source_timerange?.start),start,finish,cx,cy,k,depth+1)
      }
    }
  }
  scan(source,0,0,end||60,50,50,1,0)
  if(!durations.length&&labels.length)durations.push(Math.max(.1,...labels.map(l=>l.end)))
  if(!durations.length)throw Error('No supported picture slots or titles in this preset.')
  return {name:'My layout',category:'Saved',art:durations.map((_,i)=>[1,3,2,4,5,0][i%6]),
    seconds:durations[0],durations,ratio:ratio??'9:16',grid,zoom:100,look:'Original',transition:'Cut',labels}
}
