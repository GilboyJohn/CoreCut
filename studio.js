// SPDX-License-Identifier: AGPL-3.0-or-later
import {$,icon,el,sheet,fields,open,close,btn,group,toast,error,primary,note,input,range,choices} from './controls.js'
import {clock,total,length,split,at,clamp,timedTitles} from './timeline.js'
import * as media from './media.js'
import {draftLimit,readDraft,matchFiles,assemble} from './migration.js'
import {deliver} from './save.js'
import {watchUpdates} from './updates.js'

let model,index=0,sec=0,zoom=1,serial=Promise.resolve(),unsaved=false,busy=false,record=false
const past=[],future=[],filters={Original:[100,100,100,0,0],Cinema:[96,125,78,0,12],Sunset:[107,108,143,0,30],Mono:[106,124,100,100,0],Paper:[117,85,75,0,24],Vivid:[104,119,160,0,0]}
const clip=()=>model.clips[index],duration=()=>total(model.clips)
const offset=i=>total(model.clips.slice(0,i))
const snapshot=()=>JSON.parse(JSON.stringify(model))
const byTime=(a,b)=>b.time-a.time
async function openDraft(id,position=0){
  const m=await media.read('edits',id)
  for(const key of media.keys(m))await media.load(await media.read('media',m.id+'/'+key),key)
  enter(m)
  if(position)seek(position)
}
async function home(){
  media.clear();model=null;past.length=future.length=0
  $('editor').hidden=true;$('home').hidden=false;$('drafts').replaceChildren()
  try{
    const cards=await media.read('cards')
    if(!cards.length){
      const empty=el('div',null,'empty')
      empty.append(icon('movie'),el('strong','Your edits start here'),note('Projects are saved on this device.'))
      $('drafts').append(empty)
    }
    for(const card of cards.sort(byTime)){
      const row=el('article'),label=el('span',null,'label'),pic=el('img')
      pic.alt='';pic.src=card.cover;pic.loading='lazy'
      label.append(el('strong',card.name),el('small',clock(card.duration)+'  •  '+new Date(card.time).toLocaleDateString()))
      const start=btn('',()=>run(()=>openDraft(card.id)))
      start.append(pic,label)
      const more=btn('',()=>open('Delete project?',note('This removes '+card.name+' and its local copies. Original files stay on your device.'),
        btn('Delete project',()=>run(async()=>{await media.persist(card,true);close();await home()}),null,'danger'),btn('Cancel',close)),'dots')
      more.setAttribute('aria-label','Delete '+card.name);row.append(start,more);$('drafts').append(row)
    }
  }catch{$('drafts').append(note('Local storage unavailable. Keep this tab open until you export.'))}
}
async function run(fn){
  if(busy)return
  // Home becomes visible before the draft index finishes reading. A picker
  // opened here would otherwise lose its selection to the busy check above.
  const actions=$('home').querySelectorAll('button:enabled')
  busy=true
  for(const action of actions)action.disabled=true
  try{await fn()}catch(e){if(!model)media.clear();error(e)}finally{
    busy=false
    for(const action of actions)action.disabled=false
  }
}
function persist(){
  unsaved=true
  const value=snapshot()
  const pending=serial.then(()=>media.persist(value)).then(()=>{if(serial===pending)unsaved=false},()=>{
    if(serial!==pending)return
    unsaved=true;toast('Could not save locally. Free storage and retry before leaving.')
  })
  serial=pending
  return serial
}
function choose(accept,multiple,fn){
  const files=$('files');files.value='';files.accept=accept;files.multiple=multiple
  files.onchange=()=>{
    const chosen=Array.from(files.files)
    if(chosen.length)run(()=>fn(chosen))
  }
  files.click()
}
const makeClip=a=>({key:a.key,start:0,end:a.length,rate:1,volume:100,angle:0,flip:false,fit:'Fill',
  x:0,y:0,zoom:100,toX:0,toY:0,toZoom:100,light:100,contrast:100,sat:100,gray:0,sepia:0,blur:0,transition:'Cut'})
async function add(files,ratio,tool,demo=false){
  const more=[]
  try{
    if(files.length+(model?.clips.length||0)>32)throw Error('Use up to 32 clips per project.')
    for(const file of files){
      const asset=await media.load(file)
      if(asset.kind==='audio'){media.dispose(asset.key);throw Error('Add a picture or video first.')}
      more.push(makeClip(asset))
    }
  }catch(e){for(const c of more)media.dispose(c.key);throw e}
  if(model){const i=model.clips.length;change(()=>model.clips.push(...more),i);return}
  const first=media.assets.get(more[0].key).el
  const landscape=(first.videoWidth||first.naturalWidth)>(first.videoHeight||first.naturalHeight)
  const m={id:media.uid(),name:demo?'Golden hour':files[0].name.replace(/\.[^.]*$/,'').slice(0,60)||'New project',
    clips:more,ratio:ratio||(landscape?'16:9':'9:16'),sound:null,overlay:null,titles:[]}
  if(demo){
    more[0].end=4;more[0].toZoom=114
    m.titles.push({value:'Golden hour',start:0,end:4,color:'#ffffff',size:9,y:75,font:'serif'})
  }
  enter(m);persist()
  if(tool)tool()
}
const start=(ratio,tool,accept='video/*,image/*')=>choose(accept,true,files=>add(files,ratio,tool))
$('new').onclick=()=>start()
function showImport(){
  const hint=note('Choose a readable draft_content.json or draft_info.json, then its original photos and videos. Files stay on this device.')
  hint.setAttribute('aria-live','polite')
  open('Import from CapCut',hint,
    primary('Choose draft JSON',()=>choose('application/json,text/plain',false,async([file])=>{
      let plan
      try{
        if(file.size>draftLimit)throw Error('Choose a draft under 12 MB.')
        plan=readDraft(await file.text())
      }catch(e){
        if(sheet.open&&hint.isConnected){
          hint.textContent=e instanceof DOMException?'Could not read this file. Choose a local copy.':e.message
          sheet.scrollTop=0
        }
        return
      }
      if(!sheet.open||!hint.isConnected)return
      const names=el('ul',null,'filelist')
      for(const name of plan.files)names.append(el('li',name))
      const select=primary('Link media and import',()=>choose('video/*,image/*',true,async files=>{
        const linked=matchFiles(plan,files),loaded=new Map()
        const status=note('Reading local files…')
        status.setAttribute('role','status')
        const progress=el('progress')
        progress.setAttribute('aria-label','Media linked')
        progress.max=linked.size
        progress.value=0
        const cancelled=()=>!sheet.open||!progress.isConnected
        open('Importing a copy',status,progress,btn('Cancel',close))
        try{
          for(const [name,file] of linked){
            if(cancelled()){media.clear();return}
            status.textContent='Linking '+(loaded.size+1)+' of '+linked.size
            loaded.set(name,await media.load(file))
            progress.value=loaded.size
          }
          if(cancelled()){media.clear();return}
          const clips=assemble(plan,loaded,makeClip)
          close()
          enter({id:media.uid(),name:plan.name,ratio:plan.ratio,clips,titles:plan.titles,sound:null,overlay:null})
          await persist()
          if(!unsaved)toast('Imported as a new project. Review before sharing.')
        }catch(e){
          if(!model&&!cancelled())open('Check your media',note(e.message),select,btn('Start over',showImport))
          throw e
        }
      }))
      open('Review import',el('strong',plan.name),note(plan.cuts.length+(plan.cuts.length===1?' clip · ':' clips · ')+plan.titles.length+(plan.titles.length===1?' text layer · ':' text layers · ')+clock(plan.duration)+' · '+plan.ratio),
        ...plan.notes.map(note),el('strong','Choose these original files'),names,select,btn('Start over',showImport))
    })),
    el('strong','Encrypted draft or complex edit?'),
    note('Export a video from CapCut. You can add new edits and import an SRT file under Captions. Original layers stay flattened.'),
    btn('Use exported video',()=>choose('video/*',false,async files=>{await add(files);close()}),'movie'))
}
$('migrate').onclick=showImport
$('demo').onclick=()=>run(async()=>{
  const r=await fetch('sample.jpg')
  if(!r.ok)throw Error('Sample unavailable. Choose your own photo instead.')
  await add([new File([await r.blob()],'sample.jpg',{type:'image/jpeg'})],'9:16',null,true)
})
$('quick').append(btn('Trim',()=>start(null,trim),'edit'),btn('Photo edit',()=>start('1:1',adjust,'image/*'),'photo'),
  btn('Captions',()=>start(null,captions),'title'),btn('Filters',()=>start(null,filter),'fx'))
for(const [label,ratio,ico] of [['Story','9:16','portrait'],['Post','1:1','square'],['Film','16:9','movie']]){
  const b=btn(label,()=>start(ratio),ico);b.append(el('small',ratio));$('formats').append(b)
}
const android=location.hostname==='appassets.androidplatform.net'
const source='https://github.com/GilboyJohn/CoreCut/tree/touch-v0.1.3/mobile'
function linkTo(text,url){
  const link=el('a',text,'link')
  link.href=url;link.rel='noreferrer'
  if(!android)link.target='_blank'
  return link
}
$('settings').onclick=()=>{
  const settings={tier:media.quality()}
  const save=()=>{try{localStorage.setItem('corecut-quality',settings.tier);close()}catch{toast('Storage is unavailable. Allow site storage to save settings.')}}
  open('Settings',el('strong',android?'Android · local preview':'CoreCut Touch · local preview'),
    android?linkTo('View Touch releases on GitHub','https://github.com/GilboyJohn/CoreCut/releases?q=touch-v'):
      checkUpdates?btn('Check for updates',()=>{save();checkUpdates()}):note('Reopen the app online to check for updates.'),
    el('strong','Preview quality'),choices(settings,'tier',['Auto','Economy','Balanced','Sharp']),
    note('Auto adapts resolution and frame rate to this device. Export quality is separate.'),
    el('strong','Privacy and storage'),note('Media and drafts stay on this device. Use the menu beside a project to remove its local copy. Clearing app data removes all drafts.'),
    note('CoreCut Touch is free software under AGPL-3.0-or-later. Sample photograph by Sou Jest on Unsplash.'),
    android?note(source):linkTo('Source and license',source),
    primary('Save',save))
}
function enter(m){
  model=m;unsaved=false;index=sec=0;zoom=1;past.length=future.length=0
  $('home').hidden=true;$('editor').hidden=false
  render();$('play').focus()
}
function halt(){
  media.stop(record);record=false
  $('play').replaceChildren(icon('play'));$('play').setAttribute('aria-label','Play')
}
function leave(){
  if(!model||busy)return
  halt()
  run(async()=>{
    await serial
    if(unsaved){
      open('Draft not saved',note('Keep editing or retry saving before leaving.'),primary('Retry save',async()=>{await persist();if(!unsaved){close();run(home)}}),
        btn('Discard unsaved edits',()=>{close();run(home)},null,'danger'));return
    }
    await home()
  })
}
$('leave').onclick=leave
window.addEventListener('beforeunload',e=>{if(unsaved||record){e.preventDefault();e.returnValue=''}})
function render(){
  media.resize(model.ratio)
  $('rename').textContent=model.name;$('ratio').textContent=model.ratio
  $('undo').disabled=!past.length;$('redo').disabled=!future.length
  $('seek').max=duration()
  $('strip').style.width=zoom*100+'%'
  $('clips').replaceChildren()
  model.clips.forEach((c,i)=>{
    const b=btn('',()=>{halt();index=i;sec=offset(i);render()})
    b.setAttribute('aria-label','Clip '+(i+1));b.setAttribute('aria-pressed',i===index)
    b.style.width=length(c)/duration()*100+'%'
    b.style.backgroundImage='url("'+media.assets.get(c.key).thumb+'")'
    b.append(el('span',Number(length(c).toFixed(2))+'s'));$('clips').append(b)
  })
  $('scale').replaceChildren(...Array.from({length:5},(_,i)=>el('span',(duration()*i/4).toFixed(1)+'s')))
  const sound=$('soundtrack'),text=$('textTrack')
  sound.replaceChildren(icon('audio'),model.sound?'Audio  •  '+media.assets.get(model.sound.key).file.name:'Add audio')
  text.replaceChildren(icon('text'),model.titles.length?model.titles.length===1?'1 text layer':model.titles.length+' text layers':'Add text')
  sound.classList.toggle('loaded',!!model.sound);text.classList.toggle('loaded',model.titles.length>0)
  $('minus').disabled=zoom<=1;$('zoom').disabled=zoom>=8
  seek(sec)
}
function tick(t){
  const d=duration(),strip=$('strip'),view=$('scroll')
  // Read layout once, before changing selection, clock or playhead styles.
  const x=strip.clientWidth*t/d,left=view.scrollLeft,width=view.clientWidth
  sec=t;$('seek').value=t
  const label=clock(t)+' / '+clock(d)
  if($('clock').value!==label)$('clock').value=label
  $('strip').style.setProperty('--pos',(100*t/duration())+'%')
  const pos=at(model.clips,t)
  if(index!==pos.i){
    $('clips').children[index]?.setAttribute('aria-pressed',false)
    index=pos.i;$('clips').children[index].setAttribute('aria-pressed',true)
  }
  if(x<left||x>left+width-5)view.scrollLeft=x-width/2
}
function seek(value){
  tick(clamp(value,0,duration()))
  media.paint(model,sec,true)
}
function change(fn,next,stay=false){
  halt()
  const old=snapshot()
  try{fn()}catch(e){model=old;error(e);return}
  past.push(old);if(past.length>35)past.shift();future.length=0
  if(next!==undefined){index=clamp(next,0,model.clips.length-1);sec=offset(index)}
  if(!stay)close()
  commit()
}
function commit(){
  const used=new Set([model,...past,...future].flatMap(media.keys))
  for(const key of media.assets.keys())if(!used.has(key))media.dispose(key)
  index=Math.min(index,model.clips.length-1)
  render();persist()
}
function restore(a,b){if(!a.length)return;halt();b.push(snapshot());model=a.pop();commit()}
$('undo').onclick=()=>restore(past,future)
$('redo').onclick=()=>restore(future,past)
$('minus').onclick=()=>{zoom/=2;render()}
$('zoom').onclick=()=>{zoom*=2;render()}
$('seek').oninput=e=>{halt();seek(Number(e.target.value))}
$('append').onclick=()=>{halt();start()}
$('rename').onclick=()=>{
  halt();const [l,name]=input('Project name',model.name)
  open('Rename project',l,primary('Save',()=>{if(name.value.trim())change(()=>model.name=name.value.trim())}))
}
$('ratio').onclick=()=>{
  halt();const draft={ratio:model.ratio}
  open('Aspect ratio',choices(draft,'ratio',['9:16','16:9','1:1','4:5','4:3','3:4','2:1']),primary('Apply',()=>change(()=>model.ratio=draft.ratio)))
}
$('play').onclick=()=>{
  if(media.running()){halt();return}
  $('play').replaceChildren(icon('pause'));$('play').setAttribute('aria-label','Pause')
  media.play(model,sec,{tick,end:halt,error:e=>{halt();error(e)}})
}
window.addEventListener('keydown',e=>{
  if(!model||sheet.open||$('update').open||e.target.matches('input,textarea,select'))return
  if(e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();$('play').click()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
  if(e.key==='Escape')leave()
})
function edit(){
  open('Edit clip',group(btn('Trim',trim,'edit'),btn('Split',cut),btn('Speed',speed,'speed'),
    btn('Duplicate',()=>model.clips.length>=32?toast('Use up to 32 clips per project.'):change(()=>model.clips.splice(index+1,0,{...clip()}),index+1)),
    btn('Move left',()=>move(-1)),btn('Move right',()=>move(1))),
    btn('Delete clip',()=>model.clips.length>1?change(()=>model.clips.splice(index,1),index):toast('Add another clip before removing this one.'),null,'danger'))
}
function move(by){
  const dest=index+by,clips=model.clips
  if(dest<0||dest>=clips.length)return toast('This clip is already at the edge.')
  change(()=>clips.splice(dest,0,...clips.splice(index,1)),dest)
}
function cut(){halt();change(()=>split(model.clips,sec))}
function trim(){
  const c={...clip()},asset=media.assets.get(c.key),limit=asset.kind==='img'?60:asset.length
  const from=range('Start',c,'start',0,limit-.1,.01,'s'),end=range('End',c,'end',.1,limit,.01,'s')
  open('Trim',from,end,primary('Apply',()=>{
    if(c.end-c.start<.099)return toast('Leave at least 0.1 seconds.')
    change(()=>Object.assign(clip(),c),index)
  }))
}
function speed(){
  const c={...clip()}
  open('Speed',range('Playback speed',c,'rate',.25,4,.05,'×'),primary('Apply',()=>change(()=>clip().rate=c.rate,index)))
}
function transform(){
  const c={...clip()}
  open('Transform',choices(c,'fit',['Fit','Fill']),choices(c,'angle',[0,90,180,270]),
    btn(c.flip?'Remove mirror':'Mirror',()=>change(()=>clip().flip=!clip().flip)),
    range('Scale',c,'zoom',25,320,1,'%'),range('Horizontal',c,'x',-80,80,1,'%'),range('Vertical',c,'y',-80,80,1,'%'),
    primary('Apply',()=>change(()=>Object.assign(clip(),c,{toX:c.x,toY:c.y,toZoom:c.zoom,curveStart:0,curveEnd:1}))))
}
function motion(){
  const c={curve:'Linear',...clip(),curveStart:0,curveEnd:1}
  open('End keyframe',note('Move from the current transform to these values by the end of the clip.'),choices(c,'curve',['Linear','Ease in','Ease out','Smooth']),
    range('End scale',c,'toZoom',25,320,1,'%'),range('End horizontal',c,'toX',-80,80,1,'%'),range('End vertical',c,'toY',-80,80,1,'%'),
    primary('Apply',()=>change(()=>Object.assign(clip(),c),index)))
}
function filter(){
  open('Filters',group(...Object.entries(filters).map(([name,[light,contrast,sat,gray,sepia]])=>
    btn(name,()=>change(()=>Object.assign(clip(),{light,contrast,sat,gray,sepia,blur:0}))))))
}
function adjust(){
  const c={...clip()}
  open('Adjust',range('Brightness',c,'light',10,200,1,'%'),range('Contrast',c,'contrast',10,200,1,'%'),
    range('Saturation',c,'sat',0,240,1,'%'),'filter' in media.ctx?range('Blur',c,'blur',0,15,.5,'px'):note('Blur is unavailable in this browser.'),
    primary('Apply',()=>change(()=>Object.assign(clip(),c))))
}
function transitions(){
  const c={entrance:.48,...clip()}
  open('Clip entrance',choices(c,'transition',['Cut','Fade','Flash','Slide','Wipe','Iris','Rise','Push in','Blinds']),
    range('Entrance duration',c,'entrance',.1,2,.01,'s'),note('Up to half the length of this clip.'),
    primary('Apply',()=>change(()=>Object.assign(clip(),c),index)))
}

function timing(d){
  return [range('Start',d,'start',0,duration(),.01,'s'),range('End',d,'end',0,duration(),.01,'s')]
}
function valid(d){
  if(d.end<=d.start||d.start>=duration()){toast('Adjust the start and end times.');return false}
  return true
}
function title(i=-1,sticker=''){
  const a=model.titles[i]?{x:50,fade:0,...model.titles[i]}:{x:50,fade:0,value:sticker,start:Math.min(sec,duration()-.01),end:duration(),y:sticker?30:76,color:'#ffffff',size:sticker?18:7,font:'sans-serif'}
  const [field,txt]=input('Text or emoji',a.value,'textarea'),[paint,color]=input('Text color',a.color,'color')
  open(i<0?'Add text':'Edit text',field,choices(a,'font',['sans-serif','serif','monospace']),paint,
    range('Size',a,'size',3,32,1,'%'),range('Horizontal position',a,'x',5,95,1,'%'),range('Vertical position',a,'y',6,94,1,'%'),range('Fade in and out',a,'fade',0,2,.05,'s'),...timing(a),
    primary('Apply',()=>{
      if(!txt.value.trim())return toast('Enter text first.')
      if(!valid(a))return
      a.value=txt.value.trim();a.color=color.value
      change(()=>{model.titles[i<0?model.titles.length:i]=a;sec=a.start})
    }))
  if(i>=0)fields.append(btn('Remove text',()=>change(()=>model.titles.splice(i,1)),null,'danger'))
}
function labels(){
  if(!model.titles.length)return title()
  open('Text',primary('Add text',()=>title()),...model.titles.map((a,i)=>btn(clock(a.start)+'   '+a.value.slice(0,30),()=>title(i))))
}
function captions(){
  open('Captions',primary('Import SRT',()=>choose('.srt,text/plain,application/x-subrip',false,async([file])=>{
    if(file.size>1024*1024)throw Error('Choose a caption file under 1 MB.')
    const cues=timedTitles(await file.text(),duration())
    if(!cues.length)throw Error('No valid subtitles overlap this timeline.')
    change(()=>model.titles.push(...cues))
  })),btn('Write a caption',()=>title()),note('Import timed subtitles or type your own. Edit each line under Text.'))
}
function stickers(){
  open('Stickers',group(...['🔥','🌈','👀','💬','⭐','❤️','🌸','🤍','✅','✨','☀️','💫'].map(v=>btn(v,()=>title(-1,v)))))
}
function overlay(){
  const importImage=()=>choose('image/*',false,async([file])=>{
    const a=await media.load(file)
    if(a.kind!=='img'){media.dispose(a.key);throw Error('Choose an image.')}
    change(()=>model.overlay={key:a.key,x:70,y:25,width:35,opacity:100,start:0,end:duration()})
    overlay()
  })
  if(!model.overlay)return importImage()
  const o={...model.overlay}
  open('Image overlay',range('Width',o,'width',5,140,1,'%'),range('Horizontal',o,'x',0,100,1,'%'),
    range('Vertical',o,'y',0,100,1,'%'),range('Opacity',o,'opacity',0,100,1,'%'),...timing(o),
    primary('Apply',()=>{if(valid(o))change(()=>model.overlay=o)}),
    btn('Replace',importImage),btn('Remove overlay',()=>change(()=>model.overlay=null),null,'danger'))
}
function sound(){
  const c={...clip()},track=model.sound?{...model.sound}:null
  open('Audio',range('Clip volume',c,'volume',0,150,1,'%'),
    btn(track?'Replace audio':'Add audio file',()=>choose('audio/*',false,async([file])=>{
      const a=await media.load(file)
      if(a.kind!=='audio'){media.dispose(a.key);throw Error('Choose an audio file.')}
      change(()=>model.sound={key:a.key,volume:70,loop:false})
    }),'audio'))
  if(track){
    const loop=btn(track.loop?'Loop on':'Loop off',()=>{track.loop=!track.loop;loop.textContent=track.loop?'Loop on':'Loop off'})
    fields.append(range('Audio track volume',track,'volume',0,150,1,'%'),loop,
      btn('Remove audio track',()=>change(()=>model.sound=null),null,'danger'))
  }
  fields.append(primary('Apply',()=>change(()=>{clip().volume=c.volume;model.sound=track})))
}
$('soundtrack').onclick=()=>{halt();sound()}
$('textTrack').onclick=()=>{halt();labels()}
for(const [label,fn,ico] of [
  ['Edit',edit,'edit'],['Audio',sound,'audio'],['Text',labels,'text'],['Overlay',overlay,'overlay'],['Filters',filter,'fx'],
  ['Adjust',adjust,'adjust'],['Split',cut,'edit'],['Speed',speed,'speed'],['Transform',transform,'transform'],
  ['Keyframe',motion,'frame'],['Transitions',transitions,'transition'],['Stickers',stickers,'sticker'],['Captions',captions,'title']
])$('tools').append(btn(label,()=>{halt();fn()},ico))

function effects(){
  const c={effect:'None',strength:50,...clip()}
  open('Effects',choices(c,'effect',['None','Vignette','Warm wash','Cool wash','Letterbox','Soft matte']),
    range('Intensity',c,'strength',0,100,1,'%'),
    primary('Apply',()=>change(()=>Object.assign(clip(),c),index)))
}
$('tools').append(btn('Effects',()=>{halt();effects()},'fx'))

function cancelRender(){
  if(!record)return
  halt();close();render();toast('Export cancelled. Your project is safe.')
}
sheet.addEventListener('cancel',cancelRender)
$('dismiss').onclick=()=>record?cancelRender():close()
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return
  if(record)cancelRender()
  else if(model)halt()
})
$('export').onclick=()=>{
  halt()
  const mime=media.format(model)
  const config={mime,height:720,fps:30}
  const photo=()=>media.ctx.canvas.toBlob(blob=>{
    if(blob)deliver(blob,'frame.png')
    else toast('Frame capture is unavailable.')
  },'image/png')
  if(!mime){open('Save frame',note('Video recording is unavailable on this device. Open this app in a browser with MediaRecorder for video export.'),primary('Save PNG',photo));return}
  open('Export',el('strong','Resolution'),choices(config,'height',[480,720,1080]),el('strong','Frames per second'),
    choices(config,'fps',[24,30,60]),note(media.photoExport(model,mime)?
      'Keep this window visible. Rendering each frame can take longer than playback.':
      'Keep this window visible. Real-time recording can drop frames on busy devices.'),
    primary('Export '+(mime.includes('mp4')?'MP4':'WebM'),()=>{
      const bar=el('progress');bar.value=0;bar.max=duration()
      bar.setAttribute('aria-label','Export progress')
      const status=note('Preparing…')
      record=true
      open('Exporting',bar,status,btn('Cancel',cancelRender))
      media.play(model,0,{
        tick:t=>{
          // Avoid rebuilding a hidden timeline at encoder frame rate.
          if(t-bar.value>=.1||t===duration()){bar.value=t;status.textContent=clock(t)+' / '+clock(duration())}
        },
        end:()=>{status.textContent='Finishing…'},
        error:e=>{halt();render();open('Export failed',note(e.message),btn('Close',close))},
        file:blob=>{
          record=false;render()
          deliver(blob,'CoreCut-'+Date.now()+'.'+(blob.type==='video/mp4'?'mp4':'webm'))
        }
      },config)
    }),btn('Save current frame',photo))
}
const resumeKey='corecut-touch-resume:'+new URL('./',location.href).pathname
const checkUpdates=!android&&'serviceWorker' in navigator&&watchUpdates({
  canReload:async()=>{
    const pending=serial
    await pending
    return pending===serial&&!busy&&!record&&!sheet.open&&!media.running()&&!(model&&unsaved)
  },
  beforeReload(){
    if(model)sessionStorage.setItem(resumeKey,JSON.stringify({id:model.id,position:sec}))
  }
})
run(async()=>{
  await home()
  let draft
  try{
    draft=JSON.parse(sessionStorage.getItem(resumeKey))
    sessionStorage.removeItem(resumeKey)
  }catch{}
  if(draft?.id)await openDraft(draft.id,draft.position)
})
