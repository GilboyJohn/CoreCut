// SPDX-License-Identifier: AGPL-3.0-or-later
import {readLayout} from './presets.js'

// One local key per preset. Reparse even our own stored records as untrusted
// input. Only the generic labels and timing ranges survive the import.
const prefix='corecut-layout-1:'+new URL('./',location.href).pathname+':'
export function saveLayout(layout,name){
  if(!name.trim())throw Error('Enter a template name.')
  const [width,height]=layout.ratio.split(':').map(Number)
  let at=0
  const slots=layout.durations.map(length=>{
    const duration=Math.round(length*1e6)
    const target_timerange={start:layout.grid?0:at,duration}
    at+=duration
    return {target_timerange}
  })
  const tracks=layout.grid?slots.map(slot=>({type:'video',segments:[slot]})):[{type:'video',segments:slots}]
  const texts=layout.labels.map((l,i)=>({id:String(i),text_color:l.color,text_size:l.size*6}))
  tracks.push({type:'text',segments:layout.labels.map((l,i)=>({
    material_id:String(i),
    target_timerange:{start:Math.round(l.start*1e6),duration:Math.round((l.end-l.start)*1e6)},
    clip:{transform:{x:(l.x-50)/50,y:(50-l.y)/50}}
  }))})
  const key=prefix+crypto.randomUUID()
  localStorage.setItem(key,JSON.stringify({name:name.trim().slice(0,60),canvas_config:{width,height},tracks,materials:{texts}}))
  return key
}
export function savedLayouts(){
  const result=[]
  try{
    for(const key of Object.keys(localStorage)){
      if(!key.startsWith(prefix))continue
      try{
        const data=localStorage.getItem(key)
        if(!data||data.length>64000)continue
        const layout=readLayout(data)
        const {name}=JSON.parse(data)
        if(typeof name==='string'&&name.trim())result.push({...layout,name:name.slice(0,60),key})
      }catch{/* Ignore incomplete entries without affecting the catalogue. */}
    }
  }catch{/* Storage may be disabled. Built-ins still work. */}
  return result.sort((a,b)=>a.name.localeCompare(b.name))
}
export function forgetLayout(key){
  if(key?.startsWith(prefix))localStorage.removeItem(key)
}
