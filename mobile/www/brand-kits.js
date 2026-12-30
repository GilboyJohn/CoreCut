// SPDX-License-Identifier: AGPL-3.0-or-later
// Style kits store preferences only. The separate local library holds
// files and presets explicitly saved for reuse across projects.
const colors=['#16d9e5','#0d1220','#ffffff','#fe6949','#f2cc43']
import {typefaces} from './title-fonts.js'
export {typefaces}
export const hex=value=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value)
const defaults=(name,color)=>({name,swatches:[hex(color)?color:colors[0],...colors.slice(1)],selected:0,font:typefaces[0]})
export function readKits(raw,legacy){
  const data={active:0,kits:[]}
  try{
    const value=JSON.parse(raw)
    if(Array.isArray(value.kits))for(const item of value.kits.slice(0,12)){
      if(!item||typeof item.name!=='string'||!item.name.trim())continue
      const kit=defaults(item.name.trim().slice(0,40))
      if(typefaces.includes(item.font))kit.font=item.font
      if(Number.isInteger(item.selected)&&item.selected>=0&&item.selected<5)kit.selected=item.selected
      if(Array.isArray(item.swatches))kit.swatches=colors.map((color,i)=>hex(item.swatches[i])?item.swatches[i]:color)
      data.kits.push(kit)
    }
    if(Number.isInteger(value.active)&&data.kits[value.active])data.active=value.active
  }catch{}
  if(!data.kits.length)data.kits.push(defaults('My brand',legacy))
  return data
}
export function addKit(data,name){
  if(data.kits.length>=12||!name.trim()||data.kits.some(k=>k.name.toLowerCase()===name.trim().toLowerCase()))return false
  data.active=data.kits.push(defaults(name.trim().slice(0,40)))-1
  return true
}
