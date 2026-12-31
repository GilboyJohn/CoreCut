// SPDX-License-Identifier: AGPL-3.0-or-later
export const $=id=>document.getElementById(id)
const paths={
 update:'M20 10a8 8 0 0 0-14-3L4 10m0-6v6h6m-6 4a8 8 0 0 0 14 3l2-3m0 6v-6h-6',
 pencil:'M4 16L15 5l4 4L8 20l-5 1zM15 5l2-2q1-1 2 0l2 2q1 1 0 2l-2 2',
 face:'M4 19V11a8 8 0 1 1 16 0v8M8 10q3 0 6-3l2 3v5a4 4 0 0 1-8 0z',
 body:'M8 3q3 5 0 9t0 9M16 3q-3 5 0 9t0 9M8 3h8M8 21h8M9 10h6',
 hair:'M12 3c-5 0-7 4-7 8q0 4-3 5 3 3 7 2M12 3q-2 6 2 9t0 9M13 3q5 1 6 7t3 6q-2 2-4 2M10 8q-2 5 2 8',

 heart:'M12 21 3 12C-3 4 7-1 12 6 17-1 27 4 21 12Z',
 trim:'M5 4v16M19 4v16M5 12h14M9 9l-3 3 3 3m6-6 3 3-3 3',
 copy:'M9 4h10a2 2 0 0 1 2 2v10M5 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2M7 14.5h6m-3-3v6',
 trash:'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
 volume:'M3 9h4l5-5v16l-5-5H3zM16 9q2 3 0 6m3-9q5 6 0 12',
 left:'M20 12H4m7-7-7 7 7 7',
 right:'M4 12h16m-7-7 7 7-7 7',
 find:'M19 10.5a8 8 0 1 1-16 0 8 8 0 1 1 16 0M17 16.5l5 5',
 templates:'M4 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM20 5v14',
 orbit:'M7 8C-2 10 0 16 12 16S25 9 16 8M9 18c1 5 6 5 7-5M8 13C7 5 12-1 15 5M19 2v4m-2-2h4',
 folder:'M3 18V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 9h18',
 person:'M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0M3 21a9 7 0 0 1 18 0',
 import:'M20 10V6q0-2-2-2H6Q4 4 4 6v12q0 2 2 2h7M10 9l4 3-4 3ZM19 14v8m-3-3 3 3 3-3',
 mix:'M20 10V6q0-2-2-2H5Q3 4 3 6v12q0 2 2 2h7M9 9l4 3-4 3ZM20 13l-4 5h5l-4 4',
 crop:'M3 6h12q3 0 3 3v12M6 3v12q0 3 3 3h12M13 11l7-7m-5 0h5v5',
 wand:'M3 18 15 6l3 3L6 21ZM11 10l3 3M6 3v5M3.5 5.5h5M19 14v5M16.5 16.5h5',
 info:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 11v6m0-10v.5',
 motion:'M20 7l-4-4-4 4M16 4v10a6 6 0 1 1-12 0V9m17 12H10',
 filter:'M21 14a6 6 0 1 1-12 0 6 6 0 1 1 12 0M15 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0',
 tone:'M3 3v4M1 5h4M19 17v4m-2-2h4M20 13a8 8 0 1 0-8 8M9 11h.5m5 0h.5m-5.5 4q2.5 2 5 0',
 cog:'M12 3v3m0 12v3M3 12h3m12 0h3M6 6l2 2m8 8 2 2M6 18l2-2m8-8 2-2 M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 add:'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1M7 12h10m-5-5v10',
 plus:'M4 12h16M12 4v16',minus:'M5 12h14',close:'M5 5l14 14M19 5 5 19',back:'M15 4l-8 8 8 8',arrow:'M7 4l8 8-8 8',up:'M6 8l6-6 6 6m-6-6v14M4 14v7h16v-7',
 play:'M6 3l14 9-14 9z',pause:'M7 4v16m10-16v16',undo:'M9 3 3 9l6 6M3 9h11a6 6 0 0 1 0 12',redo:'M15 3l6 6-6 6m6-6H10a6 6 0 0 0 0 12',
 edit:'M6 3a3 3 0 1 1 0 6 3 3 0 1 1 0-6M6 15a3 3 0 1 1 0 6 3 3 0 1 1 0-6M8 8l13 12M8 16 21 4',
 audio:'M9 17V5l11-2v12M9 9l11-2M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 text:'M4 8V4h16v4m-8-4v16m-4 0h8',sticker:'M20 14a9 9 0 1 0-6 6l6-6h-6v6M9 9v1m6-1v1M8 13q1 2 3 2',
 frame:'M4 8V4h4m8 0h4v4M4 16v4h4m8 0h4v-4M8 8h8v8H8z',overlay:'M3 3h13v4H7v9H3zM10 10h11v11H10z',
 fx:'M9 3q1 7 7 8-6 1-7 9-1-8-7-9 6-1 7-8M18 2v5m-2.5-2.5h5M19 15v6m-3-3h6',
 speed:'M3 18a10 10 0 1 1 18 0M12 15l6-8M5 12h2M9 7l1 2M19 13h1',
 title:'M2 5h20v14H2zM10 10q-5-3-5 2t5 2m9-4q-5-3-5 2t5 2',
 transition:'M3 4h18v16H3zM15 4 9 20M6 8v6M18 10v6',
 transform:'M7 2v15h15M2 7h15v15M11 3h9v9',adjust:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
 movie:'M3 5h18v14H3zM9 8l6 4-6 4z',portrait:'M6 2h12v20H6zM10 19h4',square:'M3 3h18v18H3z',dots:'M4 12h1m6 0h1m6 0h1',
 photo:'M3 3h18v18H3zM3 16l5-5 6 6 3-3 4 4M16 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
}
export function icon(key){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const path=document.createElementNS(svg.namespaceURI,'path')
  for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':key==='dots'?3:1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))svg.setAttribute(k,v)
  path.setAttribute('d',paths[key]);svg.append(path);return svg
}
for(const e of document.querySelectorAll('[data-icon]'))e.prepend(icon(e.dataset.icon))
export function el(name,text,cls){
  const x=document.createElement(name)
  if(text!=null)x.textContent=text
  if(cls)x.className=cls
  return x
}
export const sheet=$('sheet'),fields=$('fields')
export function close(){
  const n=$('notice')
  if(sheet.contains(n)){n.hidden=true;document.body.append(n)}
  sheet.close();fields.replaceChildren()
}
$('dismiss').onclick=close
export function open(title,...kids){
  $('heading').textContent=title;fields.replaceChildren(...kids)
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
}
export function btn(label,fn,ico,cls){
  const b=el('button',label,cls)
  if(ico)b.prepend(icon(ico))
  b.onclick=fn
  return b
}
export function group(...nodes){
  const g=el('div',null,'options');g.append(...nodes);return g
}
let timer
export function toast(msg){
  const n=$('notice')
  if(sheet.open)sheet.append(n);else document.body.append(n)
  n.textContent=msg;n.hidden=false;clearTimeout(timer)
  timer=setTimeout(()=>n.hidden=true,4100)
}
export const error=e=>toast(e.message||'Unable to finish that action.')
export const primary=(label,fn)=>btn(label,fn,null,'primary')
export const note=text=>el('p',text,'sub')
export function input(label,value,type='text'){
  const l=el('label',label),x=el(type==='textarea'?'textarea':'input')
  if(type!=='textarea')x.type=type
  x.maxLength=type==='textarea'?240:60;x.value=value
  l.append(x)
  return [l,x]
}
export function range(title,obj,key,min,max,step=1,suffix='',preview=()=>{}){
  const l=el('label'),row=el('span',title),label=el('b'),x=el('input')
  x.type='range';x.min=min;x.max=max;x.step=step;x.value=obj[key];x.setAttribute('aria-label',title)
  const sync=()=>{label.textContent=x.value+suffix;x.setAttribute('aria-valuetext',label.textContent)}
  sync()
  x.oninput=()=>{obj[key]=Number(x.value);sync();preview()}
  row.append(label);l.append(row,x);return l
}
export function choices(obj,key,values,preview=()=>{}){
  const nodes=values.map(value=>btn(String(value),()=>{obj[key]=value;sync();preview()}))
  function sync(){nodes.forEach((node,i)=>node.setAttribute('aria-pressed',obj[key]===values[i]))}
  sync();return group(...nodes)
}
