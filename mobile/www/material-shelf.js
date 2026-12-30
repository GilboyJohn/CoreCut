// SPDX-License-Identifier: AGPL-3.0-or-later
import {waiting} from './loading.js'
import {btn,el,note,open,close,primary} from './controls.js'
import {atlas,backdrop,materials} from './material-bank.js'
import {readKits} from './brand-kits.js'
import {playable,playTake} from './footage.js'
import {frame} from './timeline.js'

const sources=new Map()
async function image(file){
  if(!sources.has(file)){
    const img=new Image()
    img.src=file
    sources.set(file,img.decode().then(()=>img).catch(error=>{sources.delete(file);throw error}))
  }
  return sources.get(file)
}
function canvas(width,height){
  const result=el('canvas')
  result.width=width;result.height=height
  return result
}
const overlay=item=>!!item.path||item.portrait!==undefined
export async function artwork(item,small=false){
  if(item.portrait!==undefined){
    const i=item.portrait,img=await image('avatars.webp')
    const w=img.naturalWidth/3,h=img.naturalHeight/2
    const tile=canvas(small?168:w,small?168:h)
    tile.getContext('2d').drawImage(img,(i%3)*w,Math.floor(i/3)*h,w,h,0,0,tile.width,tile.height)
    return tile
  }
  if(item.path){
    const tile=canvas(small?160:768,small?160:768)
    const c=tile.getContext('2d'),path=new Path2D(item.path)
    c.scale(tile.width/100,tile.height/100)
    if(!item.brand){c.strokeStyle='#fff';c.lineWidth=7;c.lineJoin='round';c.stroke(path)}
    c.fillStyle=item.color;c.fill(path,'evenodd')
    return tile
  }
  if(typeof item.source==='number'){
    const {file,col,row,cols,rows}=item.film===undefined?atlas(item.source):
      {file:'places.webp',cols:6,rows:4,col:item.source%6,row:Math.floor(item.source/6)}
    const img=await image(file)
    const w=img.naturalWidth/cols,h=img.naturalHeight/rows
    // Trim the two-pixel seam around each photo in the offline contact sheet.
    const tile=canvas(Math.floor(w)-4,Math.floor(h)-4)
    tile.getContext('2d').drawImage(img,w*col+2,h*row+2,tile.width,tile.height,0,0,tile.width,tile.height)
    return tile
  }
  const tile=canvas(small?320:1920,small?180:1080)
  backdrop(tile.getContext('2d'),item.source,item.color)
  return tile
}
const preset=item=>item.effect?{effect:item.effect,strength:82,toZoom:115,end:4,curve:'Smooth'}:{}
async function materialFile(item){
  if(item.film!==undefined){
    const files=await playable([item.film])
    if(files)return files[0]
  }
  const art=await artwork(item)
  const data=await new Promise(resolve=>art.toBlob(resolve,'image/png'))
  if(!data)throw Error('This browser could not prepare the image.')
  return new File([data],item.name+'.png',{type:'image/png'})
}
export function elementShelf(content,api,{wrap,collections,card,chooseMaterial,read}){
  const {model,halt,tools}=api
  const group=el('div',null,'material-tools')
  const action=(label,id,fn)=>btn(label,wrap(fn),id)
  group.append(action('Image overlay','overlay',tools.overlay),action('Stickers','sticker',tools.stickers),
    action('Remove background','frame',tools.cutout))
  const chips=el('div',null,'material-tags')
  for(const tag of ['Black','White','New year','Heart','Motion','Travel','Winter','Portrait','Arrow']){
    chips.append(btn(tag,()=>{
      const field=content.querySelector('.wb-search input')
      field.value=field.value===tag?'':tag
      field.dispatchEvent(new Event('input'))
      field.focus()
    }))
  }
  let playing
  const quiet=matchMedia('(prefers-reduced-motion: reduce)')
  const pending=new WeakMap()
  // A full catalog view has over a hundred canvases. Paint only nearby rows and
  // release detached nodes when switching between search and full groups.
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting&&target.isConnected)continue
      observer.unobserve(target)
      if(target.isConnected)pending.get(target)?.()
      pending.delete(target)
    }
  },{root:content,rootMargin:'180px'}):null
  const prune=observer&&new MutationObserver(changes=>{
    for(const change of changes)for(const old of change.removedNodes){
      for(const node of old.querySelectorAll?.('.mat-tile canvas')||[])observer.unobserve(node)
    }
  })
  prune?.observe(content,{childList:true,subtree:true})
  function render(item){
    const cutout=overlay(item)
    const pic=canvas(cutout?158:240,cutout?158:144)
    pic.className='wb-art';pic.setAttribute('aria-hidden','true')
    const tile=card(item.name,pic,()=>apply(item))
    tile.setAttribute('aria-label',item.name)
    tile.classList.add('mat-tile')
    if(item.effect)tile.append(el('span','00:04','mat-duration'))
    if(cutout)tile.classList.add('mat-sticker')
    tile.draggable=true
    tile.ondragstart=e=>e.dataTransfer.setData('application/x-corecut-element',item.name)
    const ctx=pic.getContext('2d')
    const slide={clips:[{x:0,y:0,toX:0,toY:0,zoom:100,toZoom:100,angle:0,fit:'Fill',
      rate:1,light:100,sat:100,gray:0,sepia:0,contrast:100,blur:0,transition:'Cut',start:0,end:4,...preset(item)}],titles:[]}
    function load(){
      const ready=waiting(pic)
      return artwork(item,true).then(src=>{
        if(!pic.isConnected)return
        let video,release
        const draw=t=>cutout?ctx.drawImage(src,0,0,pic.width,pic.height):frame(ctx,video?.readyState>=2?video:src,null,slide,t)
        draw(item.effect ? .64 : 0)
        pic.dataset.ready='true'
        if(!item.effect)return
        let last=-100,handle
        function stop(){
          if(playing!==stop)return
          cancelAnimationFrame(handle);playing=null;release?.();video=null
          draw(.64)
        }
        function start(){
          if(quiet.matches||playing===stop||api.media.running())return
          playing?.();playing=stop
          release=playTake(pic,item.film,{loop:true,decoded:el=>{video=el}})
          const startTime=performance.now()
          function advance(t){
            if(!pic.isConnected||document.hidden||quiet.matches||api.media.running()||!pic.getClientRects().length)return stop()
            if(t-last>55){draw(((t-startTime)/1000)%4);last=t}
            handle=requestAnimationFrame(advance)
          }
          handle=requestAnimationFrame(advance)
        }
        tile.onmouseenter=tile.onfocus=start
        tile.onmouseleave=tile.onblur=stop
      }).catch(()=>{tile.disabled=true;tile.querySelector('b').textContent='Unavailable'}).finally(ready)
    }
    if(observer){pending.set(pic,load);observer.observe(pic)}else load()
    return tile
  }
  async function insert(item){
    const file=await materialFile(item)
    return chooseMaterial(file,preset(item))
  }
  function apply(item){
    if(!item||api.busy())return
    playing?.();halt()
    if(!overlay(item))return api.run(()=>insert(item),'IMPORT')
    const attach=()=>{
      const target=model()
      if(!target)return
      const go=()=>api.run(async()=>{
        const file=await materialFile(item)
        if(model()!==target)return
        await api.stamp(file)
      },'IMPORT')
      if(!target.overlay)return go()
      open('Replace image overlay?',note('Replace the existing overlay with '+item.name+'? You can undo this change.'),
        btn('Cancel',close),primary('Replace overlay',()=>{close();go()}))
    }
    if(model())attach()
    else wrap(async()=>api.stamp(await materialFile(item)))()
  }
  // A single grid implementation keeps search, paging and favorites consistent.
  const data=readKits(read('kits',''),read('color','#16d9e5')),kit=data.kits[data.active]
  // The stored file freezes this color. Editing a kit cannot change the timeline.
  const all=materials.map(item=>item.brand?{...item,color:kit.swatches[kit.selected]}:item)
  collections('Elements',all,item=>item.group,render,item=>item.name+' '+item.tags)
  content.querySelector('.wb-search').after(chips)
  content.append(group,note('Motion clips use four seconds of public-domain footage with editable effects. Devices without video support use a matching frame. Avatars, stickers and shapes use the image overlay. Brand shapes use the active kit color.'))
  return {stop:()=>playing?.(),dispose(){prune?.disconnect();observer?.disconnect()},drop:name=>apply(all.find(item=>item.name===name))}
}
