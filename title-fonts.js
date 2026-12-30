// SPDX-License-Identifier: AGPL-3.0-or-later
// The pack is part of the offline shell. Open it only for type previews or
// projects that use bundled faces. Never turn draft text into a URL or CSS.
import {families,packHash} from './title-catalog.js'

export const generics=['sans-serif','serif','monospace']
const catalog=new Map(families.map(([family,group,from,to],i)=>
  [family,{group,from,to,alias:'CoreCutTitle'+i}]))
export const typefaces=Object.freeze([...generics,...Array.from(catalog.keys()).sort()])
const loaded=new Set(),pending=new Map()
let binary

export function familyCSS(name){
  const face=catalog.get(name)
  return face?face.alias+', sans-serif':generics.includes(name)?name:'sans-serif'
}

export function canvasFont(name,px){
  return (catalog.has(name)?'400 ':'700 ')+px+'px '+familyCSS(name)
}

async function readPack(){
  const response=await fetch(new URL('./title-fonts.bin',import.meta.url),{credentials:'omit',redirect:'error'})
  if(!response.ok)throw Error('Title fonts are unavailable.')
  const data=await response.arrayBuffer()
  if(data.byteLength!==families.at(-1)[3])throw Error('Incomplete title fonts.')
  // A stale mix of a newer catalogue and an older bundle must never render
  // a different face or make it into an export.
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data))
  if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==packHash)
    throw Error('The title fonts need an update.')
  return data
}

export function loadFace(name){
  const face=catalog.get(name)
  if(!face||loaded.has(name))return null
  if(pending.has(name))return pending.get(name)
  binary??=readPack().catch(e=>{binary=null;throw e})
  const request=binary.then(async data=>{
    const font=new FontFace(face.alias,data.slice(face.from,face.to))
    await font.load()
    document.fonts.add(font)
    loaded.add(name)
  }).finally(()=>pending.delete(name))
  pending.set(name,request)
  return request
}

// Synchronous when ready to preserve a gesture for playback and file dialogs.
export function titleFonts(titles){
  const fonts=[...new Set(titles.map(item=>item.font))]
  const waiting=fonts.map(loadFace).filter(Boolean)
  return waiting.length?Promise.all(waiting):null
}

export function familyOptions(select,current){
  const groups=new Map()
  for(const [i,family] of typefaces.entries()){
    const label=catalog.get(family)?.group??'System'
    if(!groups.has(label)){
      const group=document.createElement('optgroup')
      group.label=label
      groups.set(label,group)
      select.append(group)
    }
    groups.get(label).append(new Option(['Sans','Serif','Mono'][i]??family,family))
  }
  select.value=catalog.has(current)||generics.includes(current)?current:generics[0]
}
