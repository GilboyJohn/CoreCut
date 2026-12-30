// SPDX-License-Identifier: AGPL-3.0-or-later
import {loadFace,familyCSS,familyOptions} from './title-fonts.js'
import {btn,close,el,input,note,open,primary,toast} from './controls.js'
import {length,clock} from './timeline.js'
import {readKits,addKit,hex} from './brand-kits.js'
import {brandLibrary} from './brand-kit.js'

export function brandShelf(content,api,{read,remember,refresh,wrap,box,card,action,picture,previewLook,grade,set,loadFiles}){
  const {model,media,tools}=api,m=model()
  const data=readKits(read('kits',''),read('color','#16d9e5')),kit=data.kits[data.active]
  const save=()=>remember('kits',JSON.stringify(data))
  function update(){
    save();refresh()
    content.querySelector('.kit-select')?.focus()
  }
  const selector=el('select',null,'kit-select')
  selector.setAttribute('aria-label','Active brand kit')
  for(const [i,{name}] of data.kits.entries())selector.add(new Option(name,String(i)))
  selector.selectedIndex=data.active
  selector.onchange=()=>{data.active=selector.selectedIndex;update()}
  function edit(rename){
    const [label,name]=input('Kit name',rename?kit.name:'')
    name.maxLength=40
    const submit=primary(rename?'Rename kit':'Create kit',()=>{
      const text=name.value.trim()
      if(!text)return toast('Enter a name for this kit.')
      if(data.kits.some((k,i)=>(!rename||i!==data.active)&&k.name.toLowerCase()===text.toLowerCase()))return toast('Choose a different name.')
      if(rename)kit.name=text
      else if(!addKit(data,text))return toast('You can keep up to 12 kits here.')
      close();update()
    })
    const remove=btn('Delete kit',()=>{
      open('Delete '+kit.name+'?',note('Only these brand preferences will be removed. Your local library and projects stay intact.'),
        btn('Cancel',close),btn('Delete kit',()=>{
          data.kits.splice(data.active,1);data.active=0;close();update()
        },null,'danger'))
    },null,'danger')
    remove.hidden=data.kits.length<2
    open(rename?'Edit kit':'New brand kit',label,note('Only the name, colors and typeface are saved in this browser.'),submit,...(rename?[remove]:[]))
    name.focus()
  }
  const add=action('New brand kit','plus',()=>edit(false))
  add.disabled=data.kits.length===12
  content.append(box('kit-bar',selector,add,action('Edit kit','pencil',()=>edit(true))))
  const head=title=>content.append(el('h3',title))
  const presets=box('wb-grid wb-typography')
  const color=()=>kit.swatches[kit.selected]
  const picker=el('input')
  picker.type='color';picker.maxLength=7;picker.setAttribute('aria-label','Brand color')
  const code=el('b')
  const palette=box('kit-palette')
  const family=el('select')
  family.setAttribute('aria-label','Title typeface')
  familyOptions(family,kit.font)
  function paint(){
    loadFace(kit.font)?.catch(()=>{if(family.isConnected)toast('Typeface preview unavailable.')})
    picker.value=color()
    code.textContent=color()
    for(const [i,b] of [...palette.children].entries()){
      b.style.backgroundColor=kit.swatches[i]
      b.setAttribute('aria-label','Brand swatch '+(i+1)+' '+kit.swatches[i])
      b.setAttribute('aria-pressed',String(i===kit.selected))
    }
    for(const text of presets.querySelectorAll('.wb-poster')){
      text.style.fontFamily=familyCSS(kit.font);text.style.color=color()
      const [r,g,b]=[1,3,5].map(i=>parseInt(color().slice(i,i+2),16))
      text.style.backgroundColor=.299*r+.587*g+.114*b>145?'#14161a':'#fff'
    }
  }
  family.onchange=()=>{kit.font=family.value;paint();save()}
  for(const [i] of kit.swatches.entries())palette.append(btn('',()=>{kit.selected=i;paint();save()}))
  picker.oninput=()=>{if(hex(picker.value)){kit.swatches[kit.selected]=picker.value;paint()}}
  picker.onchange=()=>{picker.oninput();paint();save()}
  if(picker.type!=='color')code.hidden=true
  head('Brand colors')
  content.append(palette,box('wb-color',picker,code,family))
  content.append(brandLibrary(api,{color,font:()=>kit.font,refresh,loadFiles,applyColor:value=>{
    kit.swatches[kit.selected]=value
    paint();save()
    if(!picker.isConnected)refresh()
  }}))
  for(const [group,kind] of [['Videos','video'],['Images','img']]){
    const grid=box('wb-grid wb-brand'),seen=new Set()
    const label=el('h3',group)
    const choose=()=>api.choose(kind==='img'?'image/*':'video/*',true,files=>loadFiles(files,()=>{}))
    const upload=btn('Add',choose,'plus','wb-see')
    upload.setAttribute('aria-label','Add brand '+group.toLowerCase())
    content.append(box('wb-section',label,upload))
    for(const [i,source] of (m?.clips||[]).entries()){
      const asset=media.assets.get(source.key)
      if(!asset||seen.has(source.key)||asset.kind!==kind)continue
      seen.add(source.key)
      const tile=card(asset.file.name,picture(asset.thumb),wrap(()=>{api.seek(api.offset(i));api.selectClip()}),clock(length(source)))
      tile.dataset.media=source.key;tile.querySelector('img').draggable=false
      tile.draggable=true
      tile.ondragstart=e=>e.dataTransfer.setData('application/x-corecut-source',String(i))
      grid.append(tile)
    }
    content.append(grid.childElementCount?grid:btn('Choose '+group.toLowerCase()+' for this project',choose,'up','wb-command'))
  }
  head('Text presets')
  function title(size,y){
    return wrap(()=>api.title(-1,'',null,{color:color(),font:kit.font,size,y}))
  }
  for(const [name,size,y] of [['Heading',11,36],['Body',6,68],['Subtitle',5,86],['Signature',4,92]]){
    const text=el('span',name,'wb-poster')
    text.style.fontSize=(size+9)+'px'
    presets.append(card(name,text,title(size,y)))
  }
  paint()
  content.append(presets)
  const command=(label,id,fn)=>btn(label,wrap(fn),id,'wb-command')
  content.append(btn('Add branded title',title(10,70),'text','wb-command'),command('Logo overlay','overlay',tools.overlay))
  if(m){
    head('Adjustment presets')
    const looks=box('wb-grid wb-brand')
    for(const name of ['Cinema','Mono']){
      const values=grade(name)
      const image=picture(media.assets.get(api.clip().key).thumb)
      image.style.filter='brightness('+values.light+'%) saturate('+values.sat+'%) contrast('+values.contrast+'%) grayscale('+values.gray+'%) sepia('+values.sepia+'%)'
      looks.append(previewLook(card(name,image,()=>set(values)),values))
    }
    content.append(looks)
  }
  head('Stickers')
  content.append(command('Add sticker','sticker',tools.stickers))
  head('Music')
  content.append(command('Browse sounds','audio',tools.sounds),command('Volume & soundtrack','volume',tools.audio))
  content.append(note('Drag project media to reuse it on this timeline. Only files you add to the local library are available in other projects.'))
}
