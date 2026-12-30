// SPDX-License-Identifier: AGPL-3.0-or-later
import {loadFace,familyCSS} from './title-fonts.js'
// This private, device-local store is separate from drafts. A clip added
// from this library gets a normal project key and survives library removal.
import {pictureSource,scaffold} from './loading.js'
import {btn,primary,close,open,el,note,input,toast,icon} from './controls.js'
import {hex,typefaces} from './brand-kits.js'
import {corrections} from './retouch.js'

const cap=64*1024*1024,slots=48
const types=['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/quicktime','video/webm',
  'audio/aac','audio/x-wav','audio/wav','audio/webm','audio/mpeg','audio/mp4','audio/ogg']
const unsupported='Choose supported pictures, video or audio. SVG and documents are excluded.'
const limit='Brand kit holds up to 48 items and 64 MiB. Remove an item or choose smaller files.'
// Reject renamed documents before creating an object URL. The normal
// decoder then verifies the file and the availability of its codec.
async function verify(file){
  if(!file.size||file.size>cap||!types.includes(file.type))throw Error(unsupported)
  const head=String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()))
  const suffix=file.type.split('/')[1]
  const match={
    png:head.startsWith('\x89PNG\r\n\x1a\n'),jpeg:head.startsWith('\xff\xd8\xff'),
    webp:head.startsWith('RIFF')&&head.slice(8)==='WEBP',
    wav:head.startsWith('RIFF')&&head.slice(8)==='WAVE',ogg:head.startsWith('OggS'),
    mp4:head.slice(4,8)==='ftyp',quicktime:['ftyp','wide','mdat','moov'].includes(head.slice(4,8)),
    webm:head.startsWith('\x1a\x45\xdf\xa3'),
    mpeg:head.startsWith('ID3')||head.charCodeAt(0)===255&&(head.charCodeAt(1)&224)===224
  }
  if(!match[({avif:'mp4','x-wav':'wav',aac:'mpeg'})[suffix]||suffix])throw Error(unsupported)
}
function connect(){
  return new Promise((resolve,reject)=>{
    let blocked=false
    const request=indexedDB.open('corecut-web-brand-v1:'+new URL('./',location.href).pathname,2)
    request.onblocked=()=>{blocked=true;reject(Error('Close other CoreCut tabs and reopen Brand kit.'))}
    request.onupgradeneeded=({oldVersion})=>{
      if(!oldVersion)request.result.createObjectStore('library',{keyPath:'id',autoIncrement:true})
      request.result.createObjectStore('sources')
    }
    request.onerror=()=>reject(Error('Library unavailable. Allow local site storage and try again.'))
    request.onsuccess=()=>{
      const db=request.result
      if(blocked)return db.close()
      db.onversionchange=()=>db.close()
      resolve(db)
    }
  })
}
const size=row=>row.size??row.file?.size??0
function thumbnail(a){
  if(a.kind!=='img')return a.thumb
  const canvas=el('canvas'),w=a.el.naturalWidth,h=a.el.naturalHeight
  canvas.width=240;canvas.height=135
  const k=Math.min(canvas.width/w,canvas.height/h)
  canvas.getContext('2d').drawImage(a.el,(canvas.width-w*k)/2,(canvas.height-h*k)/2,w*k,h*k)
  return canvas.toDataURL('image/png')
}
// The shelf only reads names, settings and thumbnails. Load the bytes for
// one item on demand. Private WebKit stores can reject structured File data.
async function readSource(row){
  if(row.file)return row.file
  const db=await connect()
  try{
    const data=await new Promise((resolve,reject)=>{
      const req=db.transaction('sources').objectStore('sources').get(row.id)
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(Error('Cannot read this item. Try reopening Brand kit.'))
    })
    if(!(data instanceof ArrayBuffer)||data.byteLength!==row.size)throw Error('This file is no longer available. Reopen Brand kit.')
    return new File([data],row.name,{type:row.type})
  }finally{db.close()}
}
async function library(op){
  const db=await connect()
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(op?['library','sources']:'library',op?'readwrite':'readonly'),store=tx.objectStore('library')
      const req=store.getAll()
      let rows=[]
      req.onsuccess=()=>{
        rows=req.result
        if(!op)return
        const sources=tx.objectStore('sources')
        if(op.deleteId){store.delete(op.deleteId);sources.delete(op.deleteId);return}
        const items=[...rows,...op.items]
        if(items.length>slots||items.reduce((n,row)=>n+size(row),0)>cap){
          tx.abort();reject(Error(limit));return
        }
        for(const {bytes,...row} of op.items){
          const added=store.add(row)
          if(bytes)added.onsuccess=()=>{sources.add(bytes,added.result)}
        }
      }
      tx.oncomplete=()=>resolve(rows.reverse())
      tx.onabort=()=>reject(Error('Local storage could not complete this change. Check the available space.'))
    })
  }finally{db.close()}
}
// Copy only reusable settings. A saved style never includes draft text,
// timings, media references, face selections or a project identifier.
const tones={light:[10,200],contrast:[10,200],sat:[0,240],gray:[0,100],sepia:[0,100],blur:[0,15]}
const extra=['exposure','temperature','tint','shadows','highlights','sharpness']
const geometry={size:[1,32],x:[0,100],y:[0,100],fade:[0,2]}
const inside=(value,[lo,hi])=>Number.isFinite(value)&&value>=lo&&value<=hi
function preset(kind,source){
  if(!source)return
  const style={}
  if(kind==='grade'){
    for(const [key,range] of Object.entries(tones)){
      if(!inside(source[key],range))return
      style[key]=source[key]
    }
    for(const key of extra)if(inside(source[key],corrections[key]))style[key]=source[key]
    return style
  }
  if(!hex(source.color))return
  style.color=source.color
  if(kind==='color')return style
  if(kind!=='title'||!typefaces.includes(source.font))return
  style.font=source.font
  for(const [key,range] of Object.entries(geometry))if(inside(source[key],range))style[key]=source[key]
  if(['Still','Lift','Pop','Reveal'].includes(source.motion))style.motion=source.motion
  return style
}
function tile(row,style,manage){
  const {kind,thumb,name}=row,b=btn('',()=>manage(row,style),null,'wb-kit-item')
  const glyph=el('span')
  const label={img:'Image',video:'Video',audio:'Audio',color:'Color',title:'Title style',grade:'Adjustments'}[kind]
  b.title=label+' · '+name
  glyph.setAttribute('aria-hidden','true')
  if(typeof thumb==='string'&&/^data:image\/(jpeg|png);base64,/.test(thumb)){
    const img=el('img')
    img.alt='';pictureSource(img,thumb);glyph.append(img)
    if(kind==='video')glyph.append(icon('play'))
  }else if(kind==='color'&&style)glyph.style.backgroundColor=style.color
  else if(kind==='title'&&style){
    glyph.textContent='Aa'
    glyph.style.color=style.color
    glyph.style.fontFamily=familyCSS(style.font)
    loadFace(style.font)?.catch(()=>{glyph.title='Typeface preview unavailable'})
    const [r,g,b]=style.color.slice(1).match(/../g).map(c=>parseInt(c,16))
    glyph.style.backgroundColor=(r*299+g*587+b*114)<128000?'#fff':'#111'
  }else glyph.append(icon(kind==='audio'?'audio':'adjust'))
  b.append(glyph,el('bdi',name))
  return b
}

export function brandLibrary(api,{color,font,refresh,applyColor,loadFiles}){
  const {media,run,choose,halt,model,clip,change}=api
  const target=model(),current=()=>model()===target
  const root=el('section',null,'wb-kit'),gallery=el('div',null,'wb-kit-items')
  root.setAttribute('aria-label','Local library')
  const status=el('p','Reading saved assets…','sub')
  status.setAttribute('role','status')
  const update=()=>{if(current()&&document.querySelector('.wb-kit'))refresh()}
  const own=async files=>{
    if(!files.length||files.length>slots||files.reduce((n,f)=>n+f.size,0)>cap)throw Error(limit)
    const records=[]
    for(const file of files){
      await verify(file)
      const a=await media.load(file)
      try{
        records.push({bytes:await file.arrayBuffer(),type:file.type,size:file.size,
          kind:a.kind,name:file.name.split(/[\\/]/).pop().slice(0,120)||'Untitled',thumb:thumbnail(a)})
      }finally{media.dispose(a.key)}
    }
    await library({items:records})
    update()
  }
  const save=(kind,source)=>{
    const style=preset(kind,source)
    if(!style)return toast('Choose a supported style.')
    halt()
    const [field,name]=input('Preset name',kind==='title'?'Title style':kind==='color'?style.color:'Color treatment')
    open('Save to brand kit',field,note('Save settings in this browser. Your project text and pictures stay in the project.'),
      primary('Save preset',()=>{
        const value=name.value.trim()
        if(!value)return toast('Name this preset first.')
        close()
        run(async()=>{await library({items:[{kind,style,name:value}]});update()},'STORAGE')
      }),btn('Cancel',close))
    name.focus();name.select()
  }
  const upload=()=>{
    halt()
    choose(types.join(','),true,own)
  }
  const title=()=>{
    const timed=(target?.titles||[]).filter(t=>!t.caption).reverse()
    const t=timed.find(a=>a.start<=api.time()&&api.time()<a.end)??timed[0]
    save('title',t||{color:color(),font:font(),size:10,y:50})
  }
  const heading=el('div',null,'wb-section'),actions=el('details')
  const add=btn('Add brand files',upload,'plus','wb-see')
  heading.append(el('h3','Local library'),add)
  const grade=btn('Save clip adjustments',()=>save('grade',clip()),'adjust','wb-command')
  grade.disabled=!target
  actions.append(el('summary','Save a preset'),
    btn('Save brand color',()=>save('color',{color:color()}),'tone','wb-command'),
    grade,btn('Save title style',title,'text','wb-command'),
    note('Save the visible title style, the last title style or the active kit’s color and typeface.'))
  root.append(heading,status,actions,gallery)
  const groups=[['Saved files',['img','video','audio']],['Saved presets',['color','title','grade']]]

  function manage(row,style){
    halt()
    const asset=el('strong',row.name)
    const remove=()=>open('Remove from brand kit?',el('p',row.name),
      note('Only this library copy will be removed. Your projects and original file stay intact.'),
      btn('Cancel',close),btn('Remove from kit',()=>{
        close()
        run(async()=>{await library({deleteId:row.id});update()},'STORAGE')
      },null,'danger'))
    const use=(fn,replace)=>()=>{
      const apply=()=>{
        close()
        run(async()=>{
          const file=await readSource(row)
          await verify(file)
          // A blank project has no model to compare. Its dialog may have
          // closed during the read, e.g. when the viewport became compact.
          if(!current()||(!target&&!root.closest('.wb-blank[open]')))return
          await fn(file)
        },'IMPORT')
      }
      if(!replace)return apply()
      open('Replace '+replace+'?',note('Use '+row.name+' instead? You can undo this change.'),
        btn('Cancel',close),primary('Replace '+replace,apply))
    }
    const ops=[]
    if(row.kind==='color'&&style)ops.push(primary('Use brand color',()=>{close();if(current())applyColor(style.color)}))
    if(target&&row.kind==='img')ops.push(primary('Place as logo',use(api.stamp,target.overlay&&'overlay')))
    if(row.kind==='img'||row.kind==='video')ops.push(btn(target?'Append to timeline':'Start a project',use(file=>loadFiles([file])),'plus'))
    if(target&&row.kind==='audio')ops.push(primary('Use soundtrack',use(file=>api.attachSound(file,70,current),target.sound&&'soundtrack')))
    if(target&&row.kind==='title'&&style)ops.push(primary('Add styled text',()=>{if(current())api.title(-1,'',null,style)}))
    if(target&&row.kind==='grade'&&style)ops.push(primary('Apply adjustments',()=>{
      if(current())change(()=>{
        const c=clip()
        for(const key of extra)delete c[key]
        Object.assign(c,style)
      })
    }))
    if(!ops.length)ops.push(note(target?'This preset is unavailable.':'Open a project to use this item.'))
    open('Brand asset',asset,...ops,btn('Remove from library',remove,'trash','danger'))
  }
  const ready=scaffold(gallery,'block',3)
  library().then(rows=>{
    if(!root.isConnected||!current())return
    const used=rows.reduce((n,r)=>n+size(r),0)
    const space=used<1048576?Math.ceil(used/1024)+' KiB':(used/1048576).toFixed(1)+' MiB'
    status.textContent=rows.length?rows.length+' / '+slots+' items · '+space+' / 64 MiB · This browser only':
      'Reuse logos, videos, audio and presets across kits in this browser. Keep the originals.'
    for(const [label,kinds] of groups){
      const grid=el('div',null,'wb-kit-grid')
      for(const kind of kinds){
        for(const row of rows.filter(r=>r.kind===kind))grid.append(tile(row,preset(kind,row.style),manage))
      }
      if(grid.childElementCount)gallery.append(el('h4',label),grid)
    }
  }).catch(()=>{
    add.disabled=true;actions.hidden=true
    status.textContent='Library unavailable. Allow local storage and close other CoreCut tabs, then try again.'
  }).finally(ready)
  return root
}
