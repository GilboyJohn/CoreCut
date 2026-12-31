// SPDX-License-Identifier: AGPL-3.0-or-later
import {scaffold,opening,pictureSource,announce} from './loading.js'
import {$,icon,el,sheet,fields,open,close,btn,group,toast,error,primary,note,input,range,choices} from './controls.js'
import {workbench} from './workbench.js'
import {facePicker,titleGallery} from './title-picker.js'
import {titleFonts} from './title-fonts.js'
import {extractAudio,reverseClip} from './clip-processing.js'
import {command,boundaries,nearestCut,trimTo,insertStill} from './timeline-commands.js'
import {showGuide} from './timeline-strip.js'
import {readCues,cutCue} from './web-cues.js'
import {soundtrackBrowser} from './soundtrack-browser.js'
import {regions} from './portrait.js'
import {looksShelf} from './looks-shelf.js'
import {captionStyles,styled,splitCue,cleanHesitations,captionMix} from './caption-timing.js'
import {bundledEnglish} from './local-speech.js'
import {canWhisper,languages,whisperLanguage} from './whisper.js'
import {localEngine,transcribe} from './auto-captions.js'
import {corrections} from './retouch.js'
import {videoConfig,canEncodeAVC} from './encode.js'
import {dimensions,profile,exportSize,timeLeft,gifSizes,loopEstimate} from './export-options.js'
import {gifTrack} from './gif.js'
import {frameCount,frameRates} from './movie.js'
import {editorEffects,editorTransitions} from './motion-palette.js'
import {looks,sampleLook,styleSample,size,clock,total,length,split,at,clamp,timedTitles,frame as drawFrame} from './timeline.js'
import * as media from './media.js'
import {paneKeys,paneVideos,sourceLimit} from './layouts.js'
import {projectFiles} from './project-files.js'
import {draftLimit,readDraft,matchFiles,assemble} from './migration.js'
import {deliver,savingFile} from './save.js'
import {backUp,restoreProject,backupHelp} from './transfer.js'
import {inspect} from './enhance.js'
import {watchUpdates} from './updates.js'

import {looks as filters} from './catalog.js'
let model,samplePoster=false,index=0,sec=0,zoom=1,serial=Promise.resolve(),unsaved=false,busy=false,record=false
const past=[],future=[]
const splash=$('splash')
const dismissLaunch=()=>splash.remove()
// The CSS animation can finish before this module loads on a cold start.
// Retire the invisible splash even if no one touches the screen.
setTimeout(dismissLaunch,1800)
splash.addEventListener('animationend',e=>{if(e.target===splash)dismissLaunch()})
for(const event of ['pointerdown','keydown'])window.addEventListener(event,dismissLaunch,{once:true,capture:true})
if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)dismissLaunch()
const clip=()=>model.clips[index],duration=()=>total(model.clips)
const offset=i=>total(model.clips.slice(0,i))
const snapshot=()=>JSON.parse(JSON.stringify(model))
import {createLibrary} from './library.js'
import {initProfile,defaultRatio,addEnding,hideRecents} from './profile.js'
import {recordFailure,started} from './diagnostics.js'
import {createPhotoMode} from './photo-mode.js'
import {createBrowser,stills} from './browse.js'
import {applyTemplate} from './presets.js'
import {reviewMedia} from './media-picker.js'

let desk
const byTime=(a,b)=>b.time-a.time
let savedRevision=null,conflict=false
const manage=(cards,patch)=>run(async()=>{await media.manage(cards,patch);close();await home()},'SAVE')
const library=createLibrary($('library'),{
  open:id=>run(()=>openDraft(id),'STORAGE'),create:()=>start(),rename:(card,name)=>manage([card],{name}),
  update:manage,remove:cards=>manage(cards,null),importDraft:showImport,
})
async function openDraft(id,position=null){
  const {draft,revision}=await media.loadDraft(id)
  for(const key of media.keys(draft)){
    const file=await media.read('media',id+'/'+key)
    if(!file)throw new media.DraftConflict()
    await media.load(file,key)
  }
  for(const c of draft.clips)if(c.tiles&&c.end>sourceLimit(c,media.assets)+.01)throw Error('A saved pane is shorter than its trim. Check the original video.')
  if((await media.loadDraft(id)).revision!==revision)throw new media.DraftConflict()
  enter(draft,revision)
  if(position!=null)seek(position)
}
async function home(){
  finishRemix(false)
  $('notice').hidden=true
  closeReview();exitPortrait();closeCue();media.clear();model=null;photoMode.sync();past.length=future.length=0;unsaved=conflict=false
  cueRows.clear();cueIndices=[];cueLane.replaceChildren()
  document.querySelector('meta[name="theme-color"]').content='#ffffff'
  $('editor').hidden=true;$('home').hidden=false
  const finish=[
    announce('Loading projects…'),
    scaffold($('recents'),'block',5),
    scaffold(document.querySelector('.wb-projects'),'card',4),
    scaffold($('drafts'),'row',4)
  ]
  let cards
  try{cards=(await media.read('cards')).sort(byTime)}catch(e){recordFailure('STORAGE',e);cards=null}
  finally{for(const done of finish)done()}
  library.render(cards)
  const current=cards?.filter(c=>!c.trashed)
  browse.render(current)
  desk?.home(current)
}
async function run(fn,code='RUNTIME'){
  if(busy)return
  // Home becomes visible before the draft index finishes reading. A picker
  // opened here would otherwise lose its selection to the busy check above.
  const actions=$('home').querySelectorAll('button:enabled')
  // Loading files populates the media pool before the model references them.
  // An intervening edit (including undo) could dispose the pending files.
  const editor=model?$('editor'):null
  if(editor)editor.inert=true
  const loaded=code==='IMPORT'?opening('Preparing media…'):
    code==='STORAGE'?opening(model?'Updating library…':'Opening project…'):null
  busy=true
  for(const action of actions)action.disabled=true
  try{await fn()}catch(e){
    if(!model&&e instanceof media.DraftConflict){
      close();await home()
      open('Library changed',note('A project changed in another window. Nothing was applied. Review the refreshed list before trying again.'),primary('Review Library',close))
    }else{recordFailure(code,e);if(!model)media.clear();error(e)}
  }finally{
    loaded?.()
    busy=false
    if(editor)editor.inert=false
    for(const action of actions)action.disabled=false
  }
}
function showConflict(){
  if(!model||!conflict)return
  if(sheet.open){
    toast('Draft changed elsewhere. Close this panel to save a copy.')
    sheet.addEventListener('close',showConflict,{once:true})
    return
  }
  halt()
  const message=note('Another window changed, moved or deleted this project. Your edits are only in this window. Save a separate copy to keep them.')
  message.setAttribute('role','alert')
  const save=primary('Save as copy',async()=>{
    // Undo and redo must stay on the new ID as well.
    const id=media.uid()
    for(const state of [model,...past,...future])state.id=id
    model.name=('Copy of '+model.name).slice(0,60)
    savedRevision=null;conflict=false
    close();render()
    await persist()
    if(!unsaved)toast('Saved a separate copy.')
  })
  open('Draft changed elsewhere',message,save,btn('Keep editing',close),
    btn('Discard unsaved edits',()=>{close();run(home)},null,'danger'))
  save.focus()
}
function persist(cover){
  unsaved=true
  if(conflict){desk?.saving('Not saved');return serial}
  desk?.saving('Saving…')
  const value=snapshot()
  // Resolve the expected version when this save reaches the front of the
  // queue, after any previous local autosave has committed.
  const pending=serial.then(async()=>{savedRevision=await media.persist(value,savedRevision,cover)}).then(()=>{if(serial===pending){unsaved=false;desk?.saving('Saved locally')}},e=>{
    if(serial!==pending)return
    desk?.saving('Not saved')
    if(e instanceof media.DraftConflict){conflict=true;showConflict();return}
    recordFailure('SAVE',e)
    toast('Could not save locally. Free storage and retry before leaving.')
  })
  serial=pending
  return serial
}
function choose(accept,multiple,fn,directory=false){
  const files=$('files')
  files.value='';files.accept=accept;files.multiple=multiple
  files.toggleAttribute('webkitdirectory',directory)
  files.onchange=()=>{
    const chosen=Array.from(files.files)
    if(chosen.length)run(()=>fn(chosen),'IMPORT')
  }
  files.click()
}
const makeClip=a=>({key:a.key,start:0,end:a.length,rate:1,volume:100,angle:0,flip:false,fit:'Fill',
  x:0,y:0,zoom:100,toX:0,toY:0,toZoom:100,light:100,contrast:100,sat:100,gray:0,sepia:0,blur:0,transition:'Cut'})
async function add(files,ratio,tool,demo=false,style=null,pictureStyle=null){
  const more=[]
  try{
    if(files.length+(model?.clips.length||0)>32)throw Error('Use up to 32 clips per project.')
    for(const file of files){
      const asset=await media.load(file)
      if(asset.kind==='audio'){media.dispose(asset.key);throw Error('Add a picture or video first.')}
      const c=makeClip(asset)
      if(pictureStyle)Object.assign(c,pictureStyle)
      more.push(c)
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
  if(demo&&suggested){
    styleSample(more[0],m.titles[0],suggested)
    m.samplePoster=true
  }
  if(style)style(m)
  enter(m);persist()
  if(tool)await tool()
}
function create(files,ratio=defaultRatio(),tool,pictureStyle){
  const apply=ordered=>add(ordered,ratio,tool,false,addEnding,pictureStyle)
  if(files.length>1)return reviewMedia({files,run,apply})
  return apply(files)
}
const start=(ratio,tool,accept='video/*,image/*',newVideo=false)=>
  choose(accept,true,files=>newVideo?create(files,ratio,tool):add(files,ratio,tool))
$('new').onclick=()=>start(defaultRatio(),null,'video/*,image/*',true)
// Stage new media separately. A cancelled picker, an invalid source or a
// project switch leaves the previous clips, titles and undo history intact.
async function insertStoryboard(t,picked,expected){
  const valid=()=>model===expected&&!record
  if(!valid())throw Error('Reopen this template in the current project.')
  if(picked&&picked.length!==t.art.length)throw Error('Choose exactly '+t.art.length+(t.art.length===1?' file':' files')+' for this layout.')
  const added=t.grid?1:t.art.length
  if((model?.clips.length??0)+added>32)throw Error('This sequence would exceed 32 clips.')
  const files=picked??await stills(t)
  if(!valid())throw Error('Reopen this template in the current project.')
  if(!model)return add(files,t.ratio,null,false,m=>applyTemplate(t,m,files))
  const loaded=[],out={clips:[],titles:[]}
  try{
    for(const file of files){
      const asset=await media.load(file)
      loaded.push(asset.key)
      if(!valid()||asset.kind==='audio')throw Error('Use pictures or videos in the same draft.')
      out.clips.push(makeClip(asset))
    }
    if(model.clips.length+added>32)throw Error('This sequence would exceed 32 clips.')
    applyTemplate(t,out,files)
    if(out.titles.length+model.titles.length>4000)throw Error('Too many titles in this project.')
  }catch(e){for(const key of loaded)media.dispose(key);throw e}
  const start=duration(),first=model.clips.length
  for(const a of out.titles){a.start+=start;a.end+=start}
  change(()=>{
    model.clips.push(...out.clips)
    model.titles.push(...out.titles)
  },first)
}

function showImport(){
  const folders=!android&&'webkitdirectory' in $('files')
  const hint=note(folders?'Choose one local project folder. CoreCut finds the draft and matches its photos and videos on this device.':
    'Select a local draft and its photos and videos together. CoreCut matches files on this device.')
  hint.setAttribute('aria-live','polite')
  const review=async (picked,manual=false)=>{
      let plan,automatic
      try{
        const {drafts,files}=manual?{drafts:picked,files:[]}:projectFiles(picked)
        let issue
        for(const file of drafts){
          if(file.size>draftLimit)throw Error('Choose a draft under 12 MB.')
          try{plan=readDraft(await file.text());break}catch(e){
            issue=e
            // Do not replace an unsupported picture track with a sibling draft.
            if(!/unreadable|with local tracks/.test(e.message))throw e
          }
        }
        if(!plan)throw issue
        if(files.length){
          try{automatic=matchFiles(plan,files)}catch(e){plan.notes.push(e.message)}
        }
      }catch(e){
        if(sheet.open&&hint.isConnected){
          recordFailure('IMPORT',e)
          hint.textContent=e instanceof DOMException?'Could not read this file. Choose a local copy.':e.message
          sheet.scrollTop=0
        }
        return
      }
      if(!sheet.open||!hint.isConnected)return
      const names=el('ul',null,'filelist')
      for(const name of plan.files)names.append(el('li',name))
      const select=(automatic?btn:primary)('Link media and import',()=>choose('video/*,image/*',true,files=>link(matchFiles(plan,files))))
      const link=async linked=>{
        const loaded=new Map()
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
      }
      open('Review import',el('strong',plan.name),note(plan.cuts.length+(plan.cuts.length===1?' clip · ':' clips · ')+plan.titles.length+(plan.titles.length===1?' text layer · ':' text layers · ')+clock(plan.duration)+' · '+plan.ratio),
        ...plan.notes.map(note),el('strong',automatic?'Matched in your selection':'Choose these original files'),names,
        ...(automatic?[primary('Import matched files',()=>run(()=>link(automatic),'IMPORT'))]:[]),select,btn('Start over',showImport))
  }
  open('Import from CapCut',hint,
    primary(folders?'Choose project folder':'Choose project files',()=>choose('',true,review,folders)),
    btn('Choose draft JSON',()=>choose('application/json,text/plain',false,files=>review(files,true))),
    el('strong','Encrypted draft or complex edit?'),
    note('Export a video from CapCut. You can add new edits and import an SRT file under Captions. Original layers stay flattened.'),
    btn('Use exported video',()=>choose('video/*',false,async files=>{await add(files);close()}),'movie'))
}
$('migrate').onclick=showImport
$('restoreProject').onclick=()=>backupHelp(()=>choose('',false,([file])=>restoreProject(file,enter,persist)))
// The homepage proposes a validated look. Create a project only on tap.
const suggested=sampleLook(location.hash)
if(suggested){
  const sample=$('demo')
  if(sample.querySelector('span'))sample.querySelector('span').textContent='Try this look'
  const label=[suggested.effect,suggested.transition,suggested.motion].join(' · ')
  if(sample.querySelector('strong')?.firstChild)sample.querySelector('strong').firstChild.textContent=label+' '
  sample.setAttribute('aria-label','Try this look')
  sample.title=label
}
$('demo').onclick=()=>run(async()=>{
  const r=await fetch('sample.jpg')
  if(!r.ok)throw Error('Sample unavailable. Choose your own photo instead.')
  await add([new File([await r.blob()],'sample.jpg',{type:'image/jpeg'})],'9:16',null,true)
},'IMPORT')
const browse=createBrowser({
  library,openDraft:id=>run(()=>openDraft(id),'STORAGE'),start,run,add,choose,
  tools:{review:reviewTemplate,remix,trim,adjust,transform,motion,filter,transitions,captions,speed,labels,overlay,sound,stickers,enhance,retouch:portraitEntry,keyColor,effects,exportSettings:outputSettings,crop,
    photo:()=>choose('image/*',false,files=>add(files,'1:1',null,false,m=>photoMode.prepare(m)))}
})
const photoMode=createPhotoMode({state:()=>model,position:()=>sec,change,
  tools:{adjust,transform,filter,retouch,keyColor,crop,enhance,labels,stickers,overlay,effects}})
const android=location.hostname==='appassets.androidplatform.net'
const source='https://github.com/GilboyJohn/CoreCut/tree/touch-v0.1.20/mobile'
function linkTo(text,url){
  const link=el('a',text,'link')
  link.href=url;link.rel='noreferrer'
  if(!android)link.target='_blank'
  return link
}
// Unattended restarts require a closed editor, even when the open draft
// has just been saved. saveAndLeave awaits the save queue before Home.
function idle(){
  // WebView may not get DOM focus until the first touch. Android checks the
  // Activity's foreground state and window focus before accepting this reply.
  return !document.hidden&&(android||document.hasFocus())&&!model&&!busy&&!unsaved&&!conflict&&!record&&!media.running()&&
    !savingFile()&&!$('home').hidden&&$('editor').hidden&&!$('splash')&&!document.querySelector('dialog[open]:not(#profileSettings,#appUpdates,#update)')
}
const {showLog}=initProfile({android,source,linkTo,library,idle,quality:()=>media.quality(),updates:()=>checkUpdates})
function enter(m,revision=null){
  document.querySelector('meta[name="theme-color"]').content='#141414'
  savedRevision=revision;conflict=false
  exitPortrait()
  captionPreset='Classic'
  desk?.saving(revision===null?'':'Saved locally')
  model=m;unsaved=false;index=sec=0;zoom=1;past.length=future.length=0
  $('home').hidden=true;$('editor').hidden=false
  $('editor').scrollTop=0
  $('editor').classList.remove('expanded')
  $('expand').setAttribute('aria-pressed','false')
  showClipTools(false)
  $('tools').scrollLeft=0
  window.scrollTo(0,0)
  render()
  samplePoster=false
  if(m.samplePoster){seek(1.6);samplePoster=true}
  $(photoMode.active()?'leave':'play').focus({preventScroll:true})
}
function halt(){
  // Idle tool taps must not pause every loaded file or cancel a pending scrub.
  const play=$('play')
  if(media.running()||record)media.stop(!!record)
  record=false
  if(play.getAttribute('aria-label')==='Play')return
  $('level').value=0
  play.replaceChildren(icon('play'));play.setAttribute('aria-label','Play')
  desk?.refresh()
}
function leave(){
  if(!model||busy)return
  if(styleShelf)return finishRemix(false)
  if(!portraitTools.hidden)return exitPortrait()
  halt()
  if(photoMode.active()&&past.length){
    const hint=note('Your photo will stay in the Library. You can reopen it to keep editing.')
    hint.classList.add('photo-exit')
    open('Leave now?',hint,primary('Leave',()=>{close();saveAndLeave()}),btn('Cancel',close))
    return
  }
  saveAndLeave()
}
function saveAndLeave(){
  run(async()=>{
    await serial
    if(conflict){if(!sheet.open)showConflict();return}
    if(unsaved){
      open('Draft not saved',note('Keep editing or retry saving before leaving.'),primary('Retry save',async()=>{await persist();if(!unsaved){close();run(home)}}),
        btn('Discard unsaved edits',()=>{close();run(home)},null,'danger'));return
    }
    await home()
  })
}
$('leave').onclick=leave
window.addEventListener('beforeunload',e=>{if(unsaved||record){e.preventDefault();e.returnValue=''}})
// On compact screens the strip scrolls under a fixed playhead. Wide
// screens move the playhead over the strip, even when it fits in view.
let span=0,rulerDuration,rulerInterval,rulerReach
const zoomLimit=()=>Math.max(.25,Math.min(8,120000/Math.max(210,duration()*50)))
function ruler(){
  zoom=clamp(zoom,.25,zoomLimit())
  const d=duration(),px=Math.round(clamp(d*50*zoom,210*zoom,120000))
  $('strip').style.width=px+'px'
  $('zoomLevel').textContent=Number(zoom.toFixed(2))+'×'
  $('minus').disabled=zoom<=.25
  $('zoom').disabled=zoom>=zoomLimit()
  // Tick positions are percentages. A continuous pinch usually changes
  // just the scale, not the labels or their count.
  const interval=Math.max(1,Math.ceil(90*d/px),Math.ceil(d/300)),ticks=[]
  // Continue the ruler beyond the last clip without lengthening the
  // actual media, the seek inputs or the scroll range on compact screens.
  const wide=desk?.active()&&!$('editor').classList.contains('tl-center')
  const reach=wide?Math.max(d,($('scroll').clientWidth-166)*d/px):d
  if(d===rulerDuration&&interval===rulerInterval&&reach===rulerReach)return
  rulerDuration=d;rulerInterval=interval;rulerReach=reach
  $('strip').style.setProperty('--tl-reach',100*reach/d+'%')
  const divisions=wide?5:2
  for(let i=0;i*interval<=reach*divisions;i++){
    const t=i*interval/divisions
    const major=i%divisions===0
    const label=major?el('span',clock(t)):el('i')
    label.style.left=(100*t/d)+'%'
    ticks.push(label)
  }
  $('scale').replaceChildren(...ticks)
}
function alignTimeline(){
  if(!model||$('editor').hidden||$('editor').classList.contains('expanded'))return
  const view=$('scroll')
  ruler()
  if(desk?.tick(sec,duration(),true)){
    span=$('strip').offsetWidth
    layoutCues(Infinity)
    return
  }
  const width=view.clientWidth
  span=view.scrollWidth-width
  layoutCues(width)
  // At low zoom leave room to tap short clips and both adjacent handles.
  for(const [i,b] of [...$('joins').children].entries()){
    b.hidden=Math.min(length(model.clips[i]),length(model.clips[i+1]))*span/duration()<64
  }
  view.scrollLeft=span*sec/duration()
}
new ResizeObserver(alignTimeline).observe($('scroll'))
function lane(id,ico,caption,loaded,label=caption){
  const b=$(id)
  b.replaceChildren(icon(ico),el('span',caption))
  b.setAttribute('aria-label',label)
  b.classList.toggle('loaded',loaded)
}
function updateClip(){
  const c=clip(),muted=c.volume===0,video=paneVideos(c,media.assets).length>0
  $('mute').hidden=!video
  $('photoTime').hidden=video
  $('mute').setAttribute('aria-pressed',muted)
  $('mute').querySelector('span').textContent=muted?'Unmute':'Mute clip'
  showEdges(!$('clipTools').hidden&&video)
  if(!$('clipTools').hidden)syncClipTools()
}
// Fill filmstrip tiles from frames the player has already decoded. Never
// start a second decoder or scan an entire long video to build thumbnails.
const tiles=new Set()
let sampleAfter=0
function sampleTile(pos){
  const asset=media.assets.get(pos.c.key),video=asset.el
  if(pos.c.tiles||asset.kind!=='video'||!media.running()||tiles.size>=96||video.seeking||video.readyState<2)return
  // Copying a decoded video into a second surface can block the first
  // visible frame on Android. Start enriching the filmstrip once playing.
  if(performance.now()<sampleAfter)return
  const x=Math.floor(span*pos.elapsed/duration()/52)*52
  const tag=pos.i+':'+x
  if(tiles.has(tag))return
  tiles.add(tag)
  const tile=el('canvas'),w=video.videoWidth,h=video.videoHeight,edge=Math.min(w,h)
  tile.width=tile.height=88
  tile.style.left=x+'px'
  tile.setAttribute('aria-hidden','true')
  const ctx=tile.getContext('2d',{alpha:false})
  if(!ctx||!edge)return
  ctx.drawImage(video,(w-edge)/2,(h-edge)/2,edge,edge,0,0,88,88)
  $('clips').children[pos.i].prepend(tile)
}
function render(){
  cancelTrim()
  syncOutput()
  media.resize(model.ratio)
  $('rename').textContent=model.name;$('ratio').textContent=model.ratio
  $('undo').disabled=!past.length;$('redo').disabled=!future.length
  photoMode.sync()
  $('level').hidden=!model.sound&&!model.clips.some(c=>paneVideos(c,media.assets).length)
  $('seek').max=duration()
  ruler()
  $('clips').replaceChildren()
  $('joins').replaceChildren()
  $('joins').hidden=model.clips.length<2
  $('effectTrack').replaceChildren(icon('fx'))
  tiles.clear()
  model.clips.forEach((c,i)=>{
    const b=btn('',e=>{
      halt()
      // Keep an exact scrubbed frame for Split. A tap on another clip
      // previews the tapped frame instead of the start of its transition.
      if(i!==index){
        const rect=b.getBoundingClientRect()
        const part=e.detail&&rect.width?clamp((e.clientX-rect.left)/rect.width,0,.999):.5
        seek(offset(i)+length(c)*part)
      }
      showClipTools(true)
      if(!e.detail)$('clipTools').children[1].focus()
    })
    b.setAttribute('aria-label','Clip '+(i+1))
    b.setAttribute('aria-controls','clipTools')
    b.setAttribute('aria-current',i===index)
    b.setAttribute('aria-pressed',i===index&&!$('clipTools').hidden)
    b.style.width=length(c)/duration()*100+'%'
    b.style.backgroundImage='url("'+media.assets.get(c.key).thumb+'")'
    const tileLabel=el('span',Number(length(c).toFixed(2))+'s')
    tileLabel.dataset.name=media.assets.get(c.key).file.name
    b.title=tileLabel.dataset.name+' · '+tileLabel.textContent
    b.append(tileLabel);$('clips').append(b)
    if(i){
      const join=btn('',()=>{
        halt();seek(offset(i));showClipTools(false);transitions()
      },'transition')
      join.style.left=offset(i)/duration()*100+'%'
      join.setAttribute('aria-label','Transition into clip '+(i+1)+' · '+c.transition)
      if(c.transition!=='Cut')join.className='applied'
      $('joins').append(join)
    }
    const active=c.effect&&c.effect!=='None'
    const action=btn('',()=>{halt();if(index!==i)seek(offset(i));effects()})
    action.style.width=b.style.width
    action.classList.toggle('loaded',!!active)
    action.setAttribute('aria-label',(active?'Adjust '+c.effect:'Add effect')+' on clip '+(i+1))
    action.append(el('span',active?c.effect:'+ Add effect'))
    $('effectTrack').append(action)
  })
  const count=model.titles.length,audio=model.sound&&media.assets.get(model.sound.key)
  lane('soundtrack','audio',audio?audio.file.name:'+ Add audio',!!audio,audio?'Audio track '+audio.file.name:'Add audio')
  $('soundtrack').style.width=audio&&!model.sound.loop?Math.min(100,100*audio.length/duration())+'%':'100%'
  lane('textTrack','text',count?model.titles.slice(0,4).map(a=>a.value).join('   ·   '):'+ Add text',
    count>0,count?count+' text layer'+(count>1?'s':''):'Add text')
  renderCues()
  if(reviewPanel)renderSlots()
  desk?.redraw()
  updateClip()
  alignTimeline()
  seek(sec)
  const current=model
  titleFonts(current.titles)?.then(()=>{
    if(model===current&&!media.running()&&!record)media.paint(model,sec)
  }).catch(()=>{if(model===current)toast('A title font could not load. Retry before exporting.')})
}
function tick(t,scroll=true){
  const d=duration()
  $('level').value=media.peak()
  sec=t;$('seek').value=t
  if(Math.abs(t-cueCenter)>cueRadius/2)showCues(t)
  cueGuide()
  const label=clock(t)+' / '+clock(d)
  if($('clock').value!==label){
    $('clock').replaceChildren(el('span',clock(t)),' / '+clock(d))
    $('seek').setAttribute('aria-valuetext',label)
  }
  const pos=at(model.clips,t)
  sampleTile(pos)
  if(index!==pos.i){
    showClipTools(false)
    $('clips').children[index]?.setAttribute('aria-current',false)
    index=pos.i;$('clips').children[index].setAttribute('aria-current',true)
    if(reviewPanel){
      for(const [i,item] of [...slotList.children].entries())item.setAttribute('aria-pressed',i===index)
      const active=slotList.children[index]
      if(active)slotList.scrollLeft=active.offsetLeft-(slotList.clientWidth-active.offsetWidth)/2
    }
    updateClip()
  }
  if(!desk?.tick(t,d,scroll)&&scroll)$('scroll').scrollLeft=span*t/d
}
function seek(value,scroll=true){
  samplePoster=false
  tick(clamp(value,0,duration()),scroll)
  media.paint(stylePreview||model,sec,true)
}
const reel=$('scroll')
reel.addEventListener('scroll',()=>{
  if(!model||record||!span||pinch||trimming||media.running()||sheet.open||$('editor').classList.contains('expanded'))return
  if(desk?.active()&&!$('editor').classList.contains('tl-center'))return
  // Browsers round scrollLeft to device pixels. Never feed a playback
  // scroll or a sub-pixel rounding error back into the video decoder.
  if(Math.abs(reel.scrollLeft-span*sec/duration())>1){
    seek(duration()*reel.scrollLeft/span,false)
    if(snapCuts&&!desk?.active()){
      clearTimeout(snapTimer)
      const position=sec,current=model
      // Let the fling settle before moving the playhead onto a nearby cut.
      snapTimer=setTimeout(()=>{
        if(!snapCuts||model!==current||sec!==position||!span||pinch||trimming||grip||
            media.running()||sheet.open||record||desk?.active())return
        const snap=nearestCut(model,sec,span)
        if(snap!==sec)seek(snap)
      },150)
    }
  }
})
// Keep native one-finger momentum. Only consume a second touch on the
// timeline, leaving page magnification available everywhere else.
let pinch,zoomFrame
function setZoom(value){
  if(!model||trimming)return
  const next=clamp(value,.25,zoomLimit())
  if(next===zoom)return
  zoom=next
  ruler()
  // Only the strip's geometry changed. Preserve playback, focus and selection.
  if(tiles.size){
    for(const tile of $('clips').querySelectorAll('canvas'))tile.remove()
    tiles.clear()
  }
  alignTimeline()
}
function announceZoom(){
  $('timelineStatus').textContent='Timeline zoom '+$('zoomLevel').textContent
}
function distance([a,b]){return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
reel.addEventListener('touchstart',e=>{
  if(e.touches.length<2||!model||record)return
  if(![...e.touches].every(t=>reel.contains(t.target)))return
  if(e.cancelable)e.preventDefault()
  cancelTrim()
  if(!pinch)pinch={start:Math.max(1,distance(e.touches)),base:zoom,next:zoom}
},{passive:false})
reel.addEventListener('touchmove',e=>{
  if(!pinch)return
  if(e.cancelable)e.preventDefault()
  if(e.touches.length!==2)return
  pinch.next=pinch.base*distance(e.touches)/pinch.start
  zoomFrame??=requestAnimationFrame(()=>{zoomFrame=null;setZoom(pinch.next)})
},{passive:false})
function endPinch(e){
  if(!pinch||e.touches.length>=2)return
  cancelAnimationFrame(zoomFrame);zoomFrame=null
  if(model){setZoom(pinch.next);alignTimeline();announceZoom()}
  pinch=null
}
for(const event of ['touchend','touchcancel'])reel.addEventListener(event,endPinch)
// Touch uses native momentum scrolling. Dragging with a mouse also scrubs
// on laptops that have no touch screen or horizontal trackpad.
let grip,scrubbed=false
reel.addEventListener('pointerdown',e=>{
  if(e.button||!e.isPrimary)return
  scrubbed=false
  if(media.running())halt()
  if(e.pointerType==='mouse'&&e.target!==$('seek')&&!trimming){
    grip={id:e.pointerId,x:e.clientX,left:reel.scrollLeft,scrub:desk?.active()&&!!e.target.closest('#clips')}
  }
})
reel.addEventListener('pointermove',e=>{
  if(!grip||grip.id!==e.pointerId||!(e.buttons&1))return
  const delta=grip.x-e.clientX
  if(!reel.hasPointerCapture(e.pointerId)){
    if(Math.abs(delta)<4)return
    reel.setPointerCapture(e.pointerId)
    reel.classList.add('dragging')
  }
  if(grip.scrub&&model&&desk?.active()&&span){
    scrubbed=true
    const centered=$('editor').classList.contains('tl-center')
    const x=centered?grip.left+delta:e.clientX-$('strip').getBoundingClientRect().left
    const t=duration()*x/span
    seek(snapCuts&&!e.shiftKey?nearestCut(model,t,span):t,centered)
  }else reel.scrollLeft=grip.left+delta
})
function releaseGrip(e){
  if(grip?.id===e.pointerId){grip=null;reel.classList.remove('dragging')}
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])reel.addEventListener(event,releaseGrip)
// Handles are siblings of the clip buttons, so the controls are independently
// focusable and moving an edge never changes the set of selectable clips.
const edges=$('trimEdges')
let trimming,trimFrame
function showEdges(show){
  if(!show)cancelTrim()
  edges.hidden=!show
  if(!show)return
  edges.style.left=100*offset(index)/duration()+'%'
  edges.style.width=100*length(clip())/duration()+'%'
}
function edgeTime(c,edge,value){
  const limit=sourceLimit(c,media.assets),minimum=Math.min(.1,c.end-c.start)
  const rounded=Math.round(value*100)/100
  return edge==='start'?clamp(rounded,0,c.end-minimum):clamp(rounded,c.start+minimum,limit)
}
function applyEdge(edge,value){
  const c=clip()
  if(value===c[edge])return
  const source=at(model.clips,sec).time
  change(()=>{
    c[edge]=value
    // Hold the same source frame if it survived the cut. Stay just inside
    // the clip at the out point so selection cannot jump to its neighbor.
    sec=offset(index)+clamp((source-c.start)/c.rate,0,length(c)-.0001)
  })
  $('timelineStatus').textContent='Trim '+edge+' '+value.toFixed(2)+' seconds. Duration '+length(c).toFixed(2)+' seconds.'
}
function previewEdge(){
  trimFrame=null
  const {c,edge,value}=trimming,from=offset(index)
  const draft={...model,clips:model.clips.slice()}
  const preview={...c,[edge]:value}
  draft.clips[index]=preview
  const shift=(preview.start-c.start)/c.rate
  edges.style.left=100*(from+shift)/duration()+'%'
  edges.style.width=100*length(preview)/duration()+'%'
  $('trimTime').textContent=length(preview).toFixed(2)+'s'
  $('trimTime').hidden=false
  reel.parentElement.classList.add('trimming')
  media.paint(draft,from+(edge==='end'?Math.max(0,length(preview)-.001):0),true)
}
function cancelTrim(restorePreview=true){
  if(!trimming)return
  const {c,moved}=trimming
  trimming=null
  cancelAnimationFrame(trimFrame);trimFrame=null
  $('trimTime').hidden=true
  reel.parentElement.classList.remove('trimming')
  if(restorePreview&&moved&&model&&clip()===c){
    showEdges(true)
    media.paint(stylePreview||model,sec,true)
  }
}
for(const handle of edges.querySelectorAll('button')){
  const edge=handle.dataset.edge
  let suppressClick=false
  handle.onpointerdown=e=>{
    if(!e.isPrimary||e.button||pinch||trimming||record)return
    suppressClick=false
    handle.setPointerCapture(e.pointerId)
    trimming={id:e.pointerId,c:clip(),edge,x:e.clientX,scale:duration()/span}
  }
  handle.onpointermove=e=>{
    if(trimming?.id!==e.pointerId)return
    const {c,x,scale}=trimming,dx=e.clientX-x
    if(!trimming.moved&&Math.abs(dx)<4)return
    suppressClick=true
    trimming.moved=true
    trimming.value=dx?edgeTime(c,edge,c[edge]+dx*scale*c.rate):c[edge]
    trimFrame??=requestAnimationFrame(previewEdge)
  }
  handle.onpointerup=e=>{
    if(trimming?.id!==e.pointerId)return
    const {c,value,moved}=trimming
    const changed=moved&&model&&clip()===c&&value!==c[edge]&&!sheet.open
    cancelTrim(!changed)
    if(changed)applyEdge(edge,value)
  }
  handle.onpointercancel=handle.onlostpointercapture=e=>{
    if(trimming?.id===e.pointerId)cancelTrim()
  }
  handle.onclick=e=>{if(!e.detail||!suppressClick)trim()}
  handle.onkeydown=e=>{
    if(e.key==='Escape'&&trimming){e.stopPropagation();cancelTrim();return}
    if(!['ArrowLeft','ArrowRight'].includes(e.key)||trimming)return
    e.preventDefault()
    const step=(e.key==='ArrowLeft'?-1:1)*(e.shiftKey ? .1 : .01)
    applyEdge(edge,edgeTime(clip(),edge,clip()[edge]+step))
  }
}
window.addEventListener('blur',()=>cancelTrim())
function change(fn,next,stay=false){
  halt()
  const old=snapshot()
  try{fn()}catch(e){recordFailure('RUNTIME',e);model=old;error(e);return}
  delete model.samplePoster
  samplePoster=false
  past.push(old);if(past.length>35)past.shift();future.length=0
  if(next!==undefined){index=clamp(next,0,model.clips.length-1);sec=offset(index)}
  if(!stay)close()
  commit()
}
function commit(){
  finishRemix(false)
  const used=new Set([model,...past,...future].flatMap(media.keys))
  for(const key of media.assets.keys())if(!used.has(key))media.dispose(key)
  index=Math.min(index,model.clips.length-1)
  render();persist()
}
function restore(a,b){if(busy||!a.length)return;halt();b.push(snapshot());model=a.pop();commit()}
$('undo').onclick=()=>restore(past,future)
$('redo').onclick=()=>restore(future,past)
$('minus').onclick=()=>{setZoom(zoom/2);announceZoom()}
$('zoom').onclick=()=>{setZoom(zoom*2);announceZoom()}
let snapCuts=false,snapTimer
$('seek').oninput=e=>{
  halt()
  const t=Number(e.target.value)
  seek(snapCuts&&e.isTrusted?nearestCut(model,t,span):t)
}
$('append').onclick=()=>{halt();start()}
$('snapQuick').onclick=()=>perform('snap')
$('quickCaptions').onclick=()=>{halt();autoCaptions()}
$('coverFrame').onclick=()=>{
  halt()
  if(paneVideos(clip(),media.assets).some(a=>a.el.seeking||a.el.readyState<2)){
    return toast('Wait for the preview frame to load.')
  }
  const image=$('screen'),poster=el('canvas')
  const scale=320/Math.max(image.width,image.height)
  poster.width=Math.round(image.width*scale);poster.height=Math.round(image.height*scale)
  poster.getContext('2d').drawImage(image,0,0,poster.width,poster.height)
  poster.className='frame-cover'
  poster.setAttribute('aria-label','Project cover at '+clock(sec))
  function use(cover){
    close()
    persist(cover).then(()=>{if(!unsaved&&model)toast('Library cover saved')})
  }
  open('Project cover',poster,note('Move the playhead to pick another frame. This cover appears in your local Library.'),
    primary('Use this frame',()=>use(poster.toDataURL('image/jpeg',.86))),
    btn('Use first clip',()=>use(null)))
}
$('photoTime').onclick=()=>{halt();trim()}
$('mute').onclick=()=>change(()=>{
  const c=clip()
  if(c.volume){c.savedVolume=c.volume;c.volume=0}
  else c.volume=c.savedVolume||100
})
$('expand').onclick=()=>{
  const on=$('editor').classList.toggle('expanded')
  $('expand').setAttribute('aria-pressed',on)
  if(!on)alignTimeline()
}
$('rename').onclick=()=>{
  finishRemix(false)
  halt();const [l,name]=input('Project name',model.name)
  open('Rename project',l,primary('Save',()=>{if(name.value.trim())change(()=>model.name=name.value.trim())}))
}
$('ratio').onclick=()=>{
  finishRemix(false)
  halt();const draft={ratio:model.ratio}
  open('Aspect ratio',choices(draft,'ratio',['9:16','16:9','1:1','4:5','4:3','3:4','2:1']),primary('Apply',()=>change(()=>model.ratio=draft.ratio)))
}
$('play').onclick=()=>{
  if(media.running()){halt();return}
  showClipTools(false)
  if(samplePoster)seek(0)
  $('play').replaceChildren(icon('pause'));$('play').setAttribute('aria-label','Pause')
  sampleAfter=performance.now()+750
  media.play(stylePreview||model,sec,{tick,end:halt,error:e=>{recordFailure('PLAYBACK',e);halt();error(e)}})
}
function freezeFrame(){
  const position=at(model.clips,sec),current=position.c
  if(paneVideos(current,media.assets).some(v=>v.el?.seeking||v.seeking))return toast('Wait for the frame to finish seeking.')
  const canvas=el('canvas'),size=dimensions(model.ratio,1080)
  ;[canvas.width,canvas.height]=size
  // Keep titles and overlays live. Only the rendered picture is frozen.
  drawFrame(canvas.getContext('2d'),media.picture(current,...size),null,{...model,titles:[],overlay:null},sec)
  return run(async()=>{
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    if(!png)throw Error('This frame cannot be captured.')
    const frozen=await media.load(new File([png],'Freeze frame.png',{type:'image/png'}))
    let result
    try{
      result=insertStill(model.clips,position.i,position.elapsed,{...makeClip(frozen),end:2})
    }catch(e){media.dispose(frozen.key);throw e}
    change(()=>{model.clips=result.clips},result.index)
    toast('Two-second still inserted. Check timed text and soundtrack alignment.')
  },'IMPORT')
}
function processClip(reverse){
  if(paneVideos(clip(),media.assets).length===0)return toast('Select a video first.')
  const heading=reverse?'Reverse clip':'Extract audio'
  const details=reverse?'Creates a reversed video up to 30 seconds, at 1080p and 30 fps. Picture adjustments are baked in. Titles, overlays and separate audio stay in place.':
    'Move this clip’s trimmed sound to the audio lane at its original start time. This mutes the clip. The audio lane can hold the first minute.'+(model.sound?' This replaces your current soundtrack.':'')
  open(heading,note(details),primary(reverse?'Reverse video':model.sound?'Replace soundtrack':'Move to audio lane',()=>{
    const controller=new AbortController(),signal=controller.signal
    const bar=el('progress')
    bar.setAttribute('aria-label',heading)
    const cancel=()=>controller.abort()
    open(heading,bar,btn('Cancel',()=>{cancel();close()}))
    sheet.addEventListener('close',cancel,{once:true})
    const original=clip(),i=index
    run(async()=>{
      try{
        const file=reverse?await reverseClip(original,model,media,signal,t=>{bar.value=t/length(original)}):
          await extractAudio(i,model,media,signal)
        if(signal.aborted)return
        const asset=await media.load(file)
        if(signal.aborted||original!==clip()){media.dispose(asset.key);return}
        if(reverse){
          const replacement={...makeClip(asset),volume:original.volume,transition:original.transition}
          if(original.savedVolume!==undefined)replacement.savedVolume=original.savedVolume
          if(original.entrance!==undefined)replacement.entrance=original.entrance
          change(()=>{model.clips[i]=replacement},i)
        }else change(()=>{
          model.sound={key:asset.key,volume:original.volume||original.savedVolume||100,loop:false}
          original.savedVolume=model.sound.volume;original.volume=0
        })
      }catch(err){
        if(!signal.aborted)open(heading,note(err.message||'The clip could not be processed.'),btn('Close',close))
      }finally{
        sheet.removeEventListener('close',cancel)
        if(clip()===original)seek(sec)
      }
    },'IMPORT')
  }),btn('Cancel',close))
}
function execute(action){
  if(!model||busy||record||trimming||pinch)return
  if(action==='play')return $('play').click()
  halt()
  const wide=desk?.active()
  if(action==='help')return showGuide(wide)
  if(action==='split')return cut()
  if(action==='duplicate')return duplicate()
  if(action==='delete')return deleteClip()
  if(action==='freeze')return freezeFrame()
  if(action==='reverse'||action==='extract')return processClip(action==='reverse')
  if(action==='caption')return autoCaptions()
  if(action==='title')return title()
  if(action==='crop')return crop()
  if(action==='rotate')return change(()=>clip().angle=(clip().angle+90)%360)
  if(action==='mirror')return change(()=>clip().flip=!clip().flip)
  if(action==='pan'||action==='pointer')return desk?.stripTools.mode(action==='pan')
  if(action==='snap'){
    snapCuts=!snapCuts
    snapButton.setAttribute('aria-pressed',String(snapCuts))
    $('snapQuick').setAttribute('aria-pressed',String(snapCuts))
    desk?.stripTools.sync(snapCuts)
    toast(snapCuts?'Snap to edits on':'Snap to edits off')
    return
  }
  if(action==='left'||action==='right'){
    const keep=trimTo(clip(),sec-offset(index),action)
    change(()=>{model.clips[index]=keep;sec=offset(index)+(action==='right'?length(keep)-.0001:0)})
    return
  }
  if(action==='fit'){
    const width=$('scroll').clientWidth-(wide?180:36)
    setZoom(width/Math.max(210,duration()*50));announceZoom();return
  }
  if(action==='home'||action==='end')return seek(action==='home'?0:duration())
  if(action==='previous'||action==='next'){
    const ends=boundaries(model.clips)
    return seek(action==='previous'?(ends.reverse().find(t=>t<sec-.001)??0):(ends.find(t=>t>sec+.001)??duration()))
  }
  if(['nextSecond','prevSecond','nextFrame','prevFrame'].includes(action)){
    return seek(sec+(action.startsWith('next')?1:-1)*(action.endsWith('Second')?1:1/30))
  }
  if(action==='mute'&&$('mute').hidden)return
  if(['undo','redo','append','export','full','mute','zoom','minus'].includes(action))$(action==='full'?'expand':action).click()
}
function perform(action){
  try{execute(action)}catch(e){toast(e.message||'Cannot apply that edit here.')}
}
window.addEventListener('keydown',e=>{
  if(!model||busy||record||e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]')||
     e.target.closest('input:not([type=range]),textarea,select,[contenteditable]'))return
  if(e.target.matches('input[type=range]')&&/^(Arrow|Page|Home|End)/.test(e.key))return
  const key=command(e)
  if(key){
    if(['undo','redo'].includes(key)){e.preventDefault();perform(key);return}
    if(photoMode.active()||reviewPanel||styleShelf||!portraitTools.hidden||trimming||pinch)return
    if(key==='play'&&e.target.closest('button,a'))return
    if(key==='delete'&&$('clipTools').hidden)return
    if((key==='pointer'||key==='pan')&&!desk?.active())return
    if($('editor').classList.contains('expanded')&&!['play','full','prevFrame','nextFrame','prevSecond','nextSecond'].includes(key))return
    if(e.target.closest('#trimEdges,#cueTools,#clipTools,.wb-visual')&&/^(Arrow|Home|End)/.test(e.key))return
    e.preventDefault()
    perform(key)
    return
  }
  if(e.key==='Escape'){
    if($('editor').classList.contains('expanded'))$('expand').click()
    else if(reviewPanel)closeReview()
    else if(styleShelf)finishRemix(false)
    else if(!cueBar.hidden)closeCue(true)
    else if(!$('clipTools').hidden)exitClip()
    else leave()
  }
})
let reviewPanel,slotList
function closeReview(){
  if(!reviewPanel)return
  reviewPanel.remove();reviewPanel=slotList=null
  $('editor').classList.remove('reviewing')
  alignTimeline()
}
function renderSlots(){
  slotList.replaceChildren(...model.clips.map((c,i)=>{
    const item=btn(Number(length(c).toFixed(2))+'s',()=>{halt();seek(offset(i)+Math.min(.6,length(c)/2))})
    item.setAttribute('aria-label','Clip '+(i+1))
    item.setAttribute('aria-pressed',i===index)
    const img=el('img')
    pictureSource(img,media.assets.get(c.key).thumb);img.alt=''
    item.prepend(img)
    return item
  }))
}
function reviewTemplate(){
  halt()
  if(reviewPanel)return
  reviewPanel=el('section',null,'review-clips')
  reviewPanel.setAttribute('aria-label','Review template')
  slotList=el('div',null,'review-slots')
  const actions=el('div',null,'review-actions')
  const replace=()=>{
    halt()
    const selected=clip()
    choose('image/*,video/*',false,async([file])=>{
      const asset=await media.load(file)
      if(!reviewPanel||selected!==clip()){media.dispose(asset.key);return}
      const span=selected.end-selected.start
      if(asset.kind==='audio'||asset.kind==='video'&&asset.length<span-.001){
        media.dispose(asset.key)
        return toast('Choose a photo or a video at least '+span.toFixed(2)+' seconds long.')
      }
      change(()=>{Object.assign(selected,{key:asset.key,start:0,end:span})},index)
    })
  }
  actions.append(btn('Replace',replace,'photo'),btn('Audio',browseSounds,'audio'),
    btn('Text',()=>{halt();labels()},'text'),btn('Edit more',()=>{closeReview();$('play').focus()},'edit'))
  reviewPanel.append(slotList,actions)
  $('editor').append(reviewPanel)
  $('editor').classList.add('reviewing')
  renderSlots()
}
function changePane(){
  const current=clip(),keys=paneKeys(current)
  const buttons=keys.map((key,i)=>{
    const kind=media.assets.get(key).kind==='video'?'Video':'Photo'
    const button=btn(kind+' '+(i+1),()=>choose('video/*,image/*',false,async files=>{
      if(current!==clip())return
      const a=await media.load(files[0])
      if(current!==clip()){media.dispose(a.key);return}
      const ids=keys.slice()
      ids[i]=a.key
      const replacement={key:ids[0],tiles:ids.slice(1)}
      let limit
      try{
        limit=sourceLimit(replacement,media.assets)
        if(limit-current.start<.099)throw Error('Choose a video that reaches at least '+(current.start+.1).toFixed(2)+'s or trim the start earlier.')
      }catch(e){media.dispose(a.key);throw e}
      const end=Math.min(limit,current.end)
      const shorter=end<current.end
      change(()=>Object.assign(current,replacement,{end}))
      if(shorter)toast('The split screen now ends with the shorter video. Undo to restore it.')
    }))
    const img=el('img')
    pictureSource(img,media.assets.get(key).thumb);img.width=54;img.height=36;img.alt=''
    button.prepend(img)
    return button
  })
  const panes=group(...buttons)
  panes.classList.add('grid-chooser')
  open('Replace a pane',note('Choose a pane, then a video or photo. Trim and speed affect the whole split screen. The first video supplies sound.'),panes)
}
function edit(){
  open('Edit clip',...(clip().tiles?[primary('Replace a pane',changePane)]:[]),group(btn('Trim',trim,'edit'),btn('Split',cut),btn('Speed',speed,'speed'),
    btn('Duplicate',duplicate),
    btn('Move left',()=>move(-1)),btn('Move right',()=>move(1))),
    group(btn('Freeze frame',()=>perform('freeze'),'frame'),btn('Reverse',()=>perform('reverse'),'motion'),
      btn('Extract audio',()=>perform('extract'),'audio'),btn('Rotate',()=>perform('rotate'),'transform'),
      btn('Trim left',()=>perform('left'),'trim'),btn('Trim right',()=>perform('right'),'trim')),
    btn('Delete clip',deleteClip,null,'danger'))
}
function duplicate(){
  if(model.clips.length>=32)return toast('Use up to 32 clips per project.')
  change(()=>model.clips.splice(index+1,0,{...clip()}),index+1)
}
function deleteClip(){
  if(model.clips.length===1)return toast('Add another clip before removing this one.')
  change(()=>model.clips.splice(index,1),index)
}
function volume(){
  const c={...clip()}
  open('Clip volume',...(c.tiles?[note('Sound comes from the first video in reading order.')]:[]),range('Volume',c,'volume',0,150,1,'%'),
    primary('Apply',()=>change(()=>clip().volume=c.volume)))
}
function move(by){
  const dest=index+by,clips=model.clips
  if(dest<0||dest>=clips.length)return toast('This clip is already at the edge.')
  change(()=>clips.splice(dest,0,...clips.splice(index,1)),dest)
}
function cut(){halt();change(()=>{index=split(model.clips,sec)})}
function trim(){
  const c={...clip()},limit=sourceLimit(c,media.assets)
  const from=range('Start',c,'start',0,limit-.1,.01,'s'),end=range('End',c,'end',.1,limit,.01,'s')
  open('Trim',...(c.tiles?[note('This trim applies to all panes. The shortest video sets the maximum.')]:[]),from,end,primary('Apply',()=>{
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
    primary('Apply',()=>change(()=>Object.assign(clip(),c))),
    group(btn('Retouch',retouch),btn('Crop',crop),btn('Remove background',keyColor)))
}
const portraitTools=el('nav')
portraitTools.id='portraitTools'
portraitTools.setAttribute('aria-label','Portrait retouching')
portraitTools.hidden=true
$('editor').append(portraitTools)
function exitPortrait(){
  if(portraitTools.hidden)return
  portraitTools.hidden=true
  $('tools').hidden=false
}
function portraitEntry(){
  closeCue();showClipTools(false)
  $('tools').hidden=true;portraitTools.hidden=false
  portraitTools.replaceChildren(...regionButtons(),btn('Edit more',exitPortrait,'edit'))
}
function regionButtons(){
  return Object.keys(regions).map(name=>btn(name,()=>{halt();regionPanel(name)},name.toLowerCase()))
}
function regionPanel(name){
  const c=clip(),{label,...defaults}=regions[name]
  const settings={...defaults,...c.portrait?.[name]}
  const panel=el('div',null,'retouch-preview'),canvas=el('canvas',null,'compare-frame retouch-frame')
  canvas.setAttribute('aria-label',name+' preview')
  ;[canvas.width,canvas.height]=size(model.ratio,256)
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  const copy=snapshot(),newSettings={...c.portrait,[name]:settings}
  copy.clips[index].portrait=newSettings
  const source=media.picture(c),overlay=media.assets.get(model.overlay?.key)?.el
  let guide=true
  const draw=()=>{
    drawFrame(ctx,source,overlay,copy,sec)
    if(!guide)return
    ctx.lineWidth=2;ctx.strokeStyle='#65f0df';ctx.beginPath()
    ctx.ellipse(canvas.width*settings.x/100,canvas.height*settings.y/100,
      canvas.width*settings.width/200,canvas.height*settings.height/200,0,0,2*Math.PI)
    ctx.stroke()
  }
  const ring=btn('Guide',()=>{guide=!guide;ring.setAttribute('aria-pressed',guide);draw()})
  ring.setAttribute('aria-pressed',true)
  const reset=btn('Reset',()=>change(()=>{
    if(c.portrait){delete c.portrait[name];if(!Object.keys(c.portrait).length)delete c.portrait}
  }))
  panel.append(canvas,group(ring,reset,primary('Apply',()=>change(()=>{c.portrait=newSettings}))))
  const sliders=[[label,'amount'],['Horizontal','x'],['Vertical','y'],['Width','width'],['Height','height']]
    .map(([title,key],i)=>range(title,settings,key,i<3?0:5,100,1,'%',draw))
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect()
    for(const [i,value] of [[1,(e.clientX-r.left)/r.width],[2,(e.clientY-r.top)/r.height]]){
      const slider=sliders[i].querySelector('input')
      slider.value=Math.round(value*100);slider.oninput()
    }
  }
  open(name,panel,note('Tap to position this area. It stays fixed throughout the clip. The oval is a guide only.'),...sliders)
  draw()
}
function retouch(){pictureTools('Retouch')}
function keyColor(){pictureTools('Remove background')}
function crop(){pictureTools('Crop')}
function pictureTools(mode){
  const source=media.picture(clip())
  const canvas=el('canvas',null,'compare-frame retouch-frame')
  const [width,height]=size(model.ratio,240)
  canvas.width=width;canvas.height=height
  const context=canvas.getContext('2d',{willReadFrequently:true})
  const preview=snapshot(),target=preview.clips[index]
  const keyed=mode==='Remove background'
  const method={value:target.keyColor?'Color key':'Subject'}
  const changes=keyed?{keyColor:'#00ff00',subjectX:50,subjectY:50,background:'#111111',tolerance:20,softness:10,...target}:
    mode==='Crop'?{cropLeft:0,cropRight:0,cropTop:0,cropBottom:0,straighten:0,...target}:
    {exposure:0,temperature:0,tint:0,shadows:0,highlights:0,sharpness:0,...target}
  const keys=keyed?['keyColor','subjectX','subjectY','background','tolerance','softness']:
    mode==='Crop'?['cropLeft','cropRight','cropTop','cropBottom','straighten']:
    ['exposure','temperature','tint','shadows','highlights','sharpness']
  const copyTo=dest=>{
    for(const key of keys)dest[key]=changes[key]
    if(keyed){
      if(method.value==='Subject')delete dest.keyColor
      else{delete dest.subjectX;delete dest.subjectY}
    }
  }
  const still=at(model.clips,sec).i===index?sec:offset(index)+length(clip())/2
  const overlay=media.assets.get(model.overlay?.key)?.el
  let pending
  const draw=(original=false)=>{
    cancelAnimationFrame(pending)
    copyTo(target)
    if(original&&keyed)for(const key of keys)delete target[key]
    drawFrame(context,source,overlay,original&&!keyed?model:preview,still)
  }
  const update=()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(()=>draw())}
  const original=btn('Compare',()=>{
    const before=original.getAttribute('aria-pressed')!=='true'
    original.setAttribute('aria-pressed',before)
    draw(before)
  })
  const apply=primary('Apply',()=>change(()=>copyTo(clip())))
  const reset=btn('Reset',()=>change(()=>{for(const key of keys)delete clip()[key]}))
  const controls=[]
  canvas.setAttribute('aria-label',mode+' preview')
  const image=el('div',null,'retouch-preview')
  image.append(canvas,group(original,reset,apply))
  const onChange=()=>{original.setAttribute('aria-pressed','false');update()}
  const labels={cropLeft:'Left',cropTop:'Top',cropRight:'Right',cropBottom:'Bottom',
    straighten:'Straighten',exposure:'Exposure',temperature:'Warmth',tint:'Tint',
    shadows:'Shadows',highlights:'Highlights',sharpness:'Sharpness',tolerance:'Tolerance',softness:'Feather'}
  if(keyed){
    const [pick,color]=input('Remove color',changes.keyColor,'color')
    const [matte,paint]=input('Replace with',changes.background,'color')
    const hint=note('')
    hint.id='cutout-help'
    canvas.setAttribute('aria-describedby',hint.id)
    const position=group(range('Subject X',changes,'subjectX',0,100,1,'%',onChange),
      range('Subject Y',changes,'subjectY',0,100,1,'%',onChange))
    const methods=choices(method,'value',['Subject','Color key'],()=>{sync();onChange()})
    function sync(){
      const subject=method.value==='Subject'
      position.hidden=!subject
      pick.hidden=subject
      hint.textContent=subject?
        'Tap the subject to keep it, or adjust X and Y. Distinct edges work best. Check moving clips for missed details.':
        'Tap a background color to remove it. Use a plain backdrop for best results.'
    }
    sync()
    color.oninput=()=>{changes.keyColor=color.value;onChange()}
    paint.oninput=()=>{changes.background=paint.value;onChange()}
    controls.push(methods,hint,position,group(pick,matte))
    canvas.onclick=e=>{
      const r=canvas.getBoundingClientRect()
      const x=clamp((e.clientX-r.left)/r.width,0,1),y=clamp((e.clientY-r.top)/r.height,0,1)
      if(method.value==='Subject'){
        position.querySelectorAll('input').forEach((slider,i)=>{
          slider.value=Math.round((i?y:x)*100)
          slider.dispatchEvent(new Event('input'))
        })
        return
      }
      // Sample before the key, overlays and labels are composited.
      copyTo(target)
      for(const key of keys)delete target[key]
      drawFrame(context,source,null,{...preview,titles:[]},still)
      const pixel=context.getImageData(Math.min(width-1,Math.floor(x*width)),Math.min(height-1,Math.floor(y*height)),1,1).data
      changes.keyColor=color.value='#'+Array.from(pixel.slice(0,3),n=>n.toString(16).padStart(2,'0')).join('')
      onChange()
    }
  }
  for(const key of keys){
    if(!corrections[key]||!labels[key])continue
    controls.push(range(labels[key],changes,key,...corrections[key],
      key==='exposure'?.05:1,key==='exposure'?' EV':key==='straighten'?'°':'%',onChange))
  }
  if(keyed)controls.push(btn('Save transparent PNG',()=>{
    const output=el('canvas')
    ;[output.width,output.height]=dimensions(model.ratio,1080)
    copyTo(target)
    const ctx=output.getContext('2d',{willReadFrequently:true})
    const current=media.picture(clip(),output.width,output.height)
    drawFrame(ctx,current,overlay,preview,still,true)
    output.toBlob(blob=>{
      if(!canvas.isConnected)return
      if(blob)deliver(blob,'cutout.png')
      else toast('This device could not save the cutout.')
    })
  }))
  if(mode==='Retouch')controls.unshift(group(...regionButtons()))
  open(mode,image,...controls)
  draw()
}
function enhance(){
  const source=media.picture(clip())
  let levels
  try{levels=inspect(source)}catch(e){error(e);return}
  const canvas=el('canvas',null,'compare-frame')
  const [width,height]=size(model.ratio,220)
  canvas.width=width;canvas.height=height
  const context=canvas.getContext('2d')
  const preview=snapshot(),labels=['Original','Enhanced','Extra detail']
  const slider=el('input'),panel=el('div',null,'enhance-slider'),marks=el('div')
  slider.type='range';slider.min=0;slider.max=2;slider.step=1;slider.value=1
  slider.setAttribute('aria-label','Enhancement strength')
  const info=note('')
  const apply=primary('Apply enhancement',()=>{
    if(!Number(slider.value)){close();return}
    change(()=>Object.assign(clip(),adjustments()))
    toast('Enhancement applied')
  })
  const adjustments=()=>Number(slider.value)===2?{...levels,sharpness:Math.max(clip().sharpness||0,54)}:levels
  const draw=()=>{
    const strength=Number(slider.value)
    slider.setAttribute('aria-valuetext',labels[strength])
    for(const [i,b] of Array.from(marks.children).entries())b.setAttribute('aria-pressed',i===strength)
    canvas.setAttribute('aria-label',strength?'Enhanced preview':'Original preview')
    const position=at(model.clips,sec).i===index?sec:offset(index)+length(clip())/2
    preview.clips[index]={...clip(),...adjustments()}
    drawFrame(context,source,media.assets.get(model.overlay?.key)?.el,strength?preview:model,position)
    info.textContent=strength?'Brightness '+levels.light+'% · Contrast '+levels.contrast+'% · Saturation '+levels.sat+'%'+
      (strength===2?' · Sharpness '+adjustments().sharpness+'%':''):'No enhancement. Your existing adjustments stay in place.'
  }
  slider.oninput=draw
  for(const [i,name] of labels.entries())marks.append(btn(name,()=>{slider.value=i;draw()}))
  panel.append(slider,marks)
  open('Enhance',panel,canvas,info,apply)
  draw()
}
function transitions(){
  const c={entrance:.48,...clip()}
  open('Clip entrance',choices(c,'transition',editorTransitions),
    range('Entrance duration',c,'entrance',.1,2,.01,'s'),note('Up to half the length of this clip.'),
    primary('Apply',()=>change(()=>Object.assign(clip(),c),index)))
}

function timing(d){
  if(photoMode.active())return []
  return [range('Start',d,'start',0,duration(),.01,'s'),range('End',d,'end',0,duration(),.01,'s')]
}
function valid(d){
  if(d.end<=d.start||d.start>=duration()){toast('Adjust the start and end times.');return false}
  return true
}
function title(i=-1,sticker='',caption=null,preset=null){
  const a=model.titles[i]?{motion:'Still',x:50,fade:0,...model.titles[i]}:{motion:'Still',x:50,fade:0,value:sticker,start:Math.min(sec,duration()-.01),end:duration(),y:sticker?30:76,color:'#ffffff',size:sticker?18:7,font:'sans-serif'}
  if(preset)Object.assign(a,preset)
  if(caption)Object.assign(a,styled(a,caption),{end:Math.min(a.end,a.start+3)})
  const [field,txt]=input('Text or emoji',a.value,'textarea'),[paint,color]=input('Text color',a.color,'color')
  const picker=facePicker(a,txt)
  const templates=btn('Text templates',()=>{
    const rows=[...fields.children]
    titleGallery({model:()=>model,time:()=>sec,change,seek},()=>{
      open('Add text',...rows)
      templates.focus()
    })
  },'text','title-browse')
  open(i<0?'Add text':'Edit text',...(!sticker&&!caption&&i<0?[templates]:[]),field,picker,paint,
    ...(photoMode.active()?[]:[el('strong','Text entrance'),choices(a,'motion',looks.motion)]),
    range('Size',a,'size',3,32,1,'%'),range('Horizontal position',a,'x',5,95,1,'%'),range('Vertical position',a,'y',6,94,1,'%'),
    ...(photoMode.active()?[]:[range('Fade in and out',a,'fade',0,2,.05,'s'),...timing(a)]),
    primary('Apply',()=>{
      if(!txt.value.trim())return toast('Enter text first.')
      if(!valid(a))return
      a.value=txt.value.trim();a.color=color.value
      // Avoid an unnecessary hosted-only field in still-title backups.
      if(a.motion==='Still')delete a.motion
      change(()=>{model.titles[i<0?model.titles.length:i]=a;sec=a.start})
    }))
  if(i>=0)fields.append(btn('Remove text',()=>change(()=>model.titles.splice(i,1)),null,'danger'))
}
function labels(){
  if(!model.titles.length)return title()
  open('Text',primary('Add text',()=>title()),...model.titles.map((a,i)=>btn(clock(a.start)+'   '+a.value.slice(0,30),()=>title(i))))
}
function styleRibbon(draft,preview=()=>{}){
  const row=el('div',null,'caption-styles')
  row.setAttribute('role','group');row.setAttribute('aria-label','Caption templates')
  for(const [key,style] of Object.entries(captionStyles)){
    const sample=el('span',['Spotlight','Lemon'].includes(key)?'NOW':'Right now')
    sample.style.color=style.color
    sample.style.fontFamily=style.font
    const pick=btn(key,()=>{
      for(const b of row.children)b.setAttribute('aria-pressed',b===pick)
      draft.style=key;preview()
    })
    pick.prepend(sample);pick.setAttribute('aria-label',key)
    pick.setAttribute('aria-pressed',draft.style===key)
    row.append(pick)
  }
  return row
}
const cueBar=$('cueTools'),cueLane=$('cueLane'),guide=$('cueGuide')
const cueRows=new Map()
let cueIndices=[],cueRadius=Infinity,cueCenter=0,cueVersion=0
let selection=null
function closeCue(focus=false){
  if(cueBar.hidden)return
  cueBar.hidden=guide.hidden=true
  $('tools').hidden=!$('clipTools').hidden
  const current=cueLane.querySelector('[aria-pressed=true]')
  current?.setAttribute('aria-pressed',false)
  selection=null
  if(focus)(current||$('textTrack')).focus({preventScroll:true})
}
function cueGuide(){
  if(!selection)return
  const active=sec>=selection.start&&sec<selection.end
  if(guide.hidden===active)guide.hidden=!active
}
function positionGuide(){
  if(!selection)return
  const {width,height}=guide.parentNode.getBoundingClientRect()
  const [w,h]=size(model.ratio,360),scale=Math.min(width/w,height/h)
  const cx=width/2+((selection.x??50)-50)*scale*w/100
  const cy=height/2+(selection.y-50)*scale*h/100
  guide.style.left=cx+'px';guide.style.top=cy+'px'
  guide.style.width=w*scale*.96+'px'
  guide.style.height=Math.max(34,(selection.value.split('\n').length+.55)*Math.min(w,h)*scale*selection.size/100)+'px'
}
new ResizeObserver(positionGuide).observe(guide.parentNode)
function makeCueRow(index){
  const b=btn('',e=>{
    const {left,width}=b.getBoundingClientRect()
    const atPointer=e.detail&&width?clamp((e.clientX-left)/width,0,.99):.5
    selectCue(index,b,atPointer)
  })
  b.setAttribute('aria-controls','cueTools');b.setAttribute('aria-pressed',false)
  return {button:b}
}
function renderCues(){
  closeCue()
  const d=duration()
  cueIndices=[]
  if(!photoMode.active())model.titles.forEach((cue,i)=>{
    if(cue.caption&&cue.start<d)cueIndices.push(i)
  })
  cueLane.hidden=!cueIndices.length
  $('strip').classList.toggle('has-cues',!cueLane.hidden)
  // The timeline can be hidden in expanded view. Reconcile on realignment.
  cueRadius=Infinity
  cueCenter=NaN
  if(!cueIndices.length){cueRows.clear();cueLane.replaceChildren()}
}
function layoutCues(width){
  if(!cueIndices.length)return
  const radius=cueIndices.length>128&&width>0&&span>width*3?duration()*width/span:Infinity
  if(radius===cueRadius&&Number.isFinite(cueCenter)&&Math.abs(sec-cueCenter)<=radius/2)return
  cueRadius=radius
  showCues(sec)
}
// Keep a screen of segments either side of the playhead. The inner half
// covers ordinary playback without measuring layout or touching any rows.
// Iterate in project order, even for overlapping or out-of-order subtitles.
function showCues(time,extra=-1){
  cueCenter=time
  const d=duration(),version=++cueVersion,focus=document.activeElement
  let before=null
  for(let slot=cueIndices.length-1;slot>=0;slot--){
    const i=cueIndices[slot],cue=model.titles[i]
    let row=cueRows.get(i)
    if(slot!==0&&slot!==cueIndices.length-1&&i!==extra&&cue!==selection&&row?.button!==focus&&
        (cue.end<time-cueRadius||cue.start>time+cueRadius))continue
    if(!row){
      row=makeCueRow(i)
      cueRows.set(i,row)
      cueLane.insertBefore(row.button,before)
    }
    const b=row.button
    before=b;row.version=version;row.slot=slot
    if(row.value!==cue.value)b.textContent=cue.value
    if(row.value!==cue.value||row.start!==cue.start){
      b.setAttribute('aria-label','Caption '+(i+1)+' · '+clock(cue.start)+' · '+cue.value)
      row.value=cue.value
    }
    if(row.duration!==d||row.start!==cue.start||row.end!==cue.end){
      b.style.left=100*cue.start/d+'%'
      b.style.width=100*(Math.min(cue.end,d)-cue.start)/d+'%'
      row.start=cue.start;row.end=cue.end;row.duration=d
    }
  }
  for(const [i,row] of cueRows){
    if(row.version!==version){row.button.remove();cueRows.delete(i)}
  }
}
// Preserve native Tab and Shift+Tab order through unmounted segments.
// The first and last buttons stay in the lane for entry from either side.
cueLane.addEventListener('keydown',e=>{
  if(e.key!=='Tab'||cueRadius===Infinity)return
  for(const row of cueRows.values()){
    if(row.button!==e.target)continue
    const next=cueIndices[row.slot+(e.shiftKey?-1:1)]
    if(next!==undefined&&!cueRows.has(next))showCues(sec,next)
    break
  }
})
function selectCue(i,b,part=.5){
  exitPortrait();halt();showClipTools(false);closeCue()
  const cue=model.titles[i]
  selection=cue
  if(sec<cue.start||sec>=cue.end)seek(cue.start+part*(Math.min(duration(),cue.end)-cue.start))
  positionGuide();cueGuide()
  b.setAttribute('aria-pressed',true)
  $('tools').hidden=true
  cueBar.hidden=false
  const style=()=>captionStylesPanel(i)
  const split=()=>{
    const halves=splitCue(cue,sec)
    if(!halves)return toast('Move inside a caption with at least two words.')
    if(model.titles.length>=4000)return toast('This project already has 4,000 text items.')
    change(()=>model.titles.splice(i,1,...halves))
  }
  const duplicate=()=>{
    const start=cue.end,end=Math.min(duration(),start+cue.end-cue.start,
      ...model.titles.filter(t=>t.caption&&t.start>=start).map(t=>t.start))
    if(end-start<.04||model.titles.some(t=>t.caption&&t.start<start&&t.end>start))return toast('Leave a gap after this caption first.')
    if(model.titles.length>=4000)return toast('This project already has 4,000 text items.')
    change(()=>{model.titles.splice(i+1,0,{...cue,start,end});sec=start})
  }
  const clean=()=>{
    const value=cleanHesitations(cue.value)
    if(!value||value===cue.value)return toast('No removable “um” or “uh” sounds in this caption.')
    open('Remove filler words',note('Changes the written caption only.'),el('p',value),
      primary('Apply',()=>change(()=>{cue.value=value})),btn('Cancel',close))
  }
  const back=btn('',()=>closeCue(true),'back')
  back.setAttribute('aria-label','Back to editing tools')
  cueBar.replaceChildren(back,btn('Split',split,'edit'),btn('Style',style,'text'),
    btn('Edit captions',()=>title(i),'title'),btn('Duplicate',duplicate,'copy'),
    btn('Delete',()=>change(()=>model.titles.splice(i,1)),'trash'),btn('Remove filler words',clean,'trim'))
  cueBar.scrollLeft=0
}
guide.onclick=()=>{if(selection)title(model.titles.indexOf(selection))}
function captionStylesPanel(i){
  const cue=model.titles[i],draft={style:cue?.caption||captionPreset}
  const all=el('input'),label=el('label','Apply to all captions','caption-all')
  all.type='checkbox';label.prepend(all)
  open('Caption templates',styleRibbon(draft),note('Spotlight and Lemon show one word at a time, evenly spaced across each line.'),
    ...(cue?[label]:[]),primary('Apply',()=>{
      if(!cue){captionPreset=draft.style;captions();return}
      change(()=>{model.titles=model.titles.map(a=>(a===cue||all.checked&&a.caption)?styled(a,draft.style):a)})
    }))
}
let captionPreset='Classic'
function addCues(cues,style){
  if(!cues.length)return toast('Keep at least one line.')
  if(model.titles.length+cues.length>4000)return toast('This project can contain up to 4,000 text items.')
  change(()=>{model.titles.push(...cues.map(c=>styled(c,style)));sec=cues[0].start})
}
function autoCaptions(options={}){
  const preferred=options.language||navigator.language||'en-US'
  const [label,field]=input('Spoken language code',preferred)
  const local=canWhisper(),english=bundledEnglish('en-US')
  const engineLabel=el('label','Caption engine'),engine=el('select')
  const languageLabel=el('label','Spoken language'),language=el('select')
  function option(control,value,text){
    const item=el('option',text)
    item.value=value
    control.append(item)
  }
  if(local)option(engine,'whisper','Whisper Base · Multilingual')
  if(english)option(engine,'vosk','Vosk · Fast English')
  option(engine,'device','Installed language pack')
  engine.setAttribute('aria-label','Caption engine')
  language.setAttribute('aria-label','Spoken language')
  engineLabel.append(engine)
  languageLabel.append(language)
  option(language,'auto','Detect language')
  let names
  try{names=new Intl.DisplayNames(['en'],{type:'language'})}catch{}
  const named=languages.map(code=>{
    const display=code==='tl'?'Filipino / Tagalog':names?.of(code)||code
    return [code,display]
  }).sort((a,b)=>a[1].localeCompare(b[1],'en'))
  for(const [code,display] of named)option(language,code,display)
  language.value=whisperLanguage(preferred)||'auto'
  if(!local&&!/^en(-|$)/i.test(preferred))engine.value='device'
  const currentLanguage=()=>engine.value==='device'?field.value.trim():engine.value==='vosk'?'en-US':language.value
  const status=note(''),draft={style:captionPreset,source:options.source||'Mix'}
  status.setAttribute('role','status')
  const advanced=el('details'),clean=el('input'),remove=el('label','Suggest removing “um” and “uh”','caption-all')
  clean.type='checkbox';remove.prepend(clean)
  advanced.append(el('summary','Advanced options'),remove,note('The original sound stays intact. Check suggested changes before applying.'))
  const begin=primary('Generate captions',async()=>{
    const progress=note('Preparing your soundtrack…'),meter=el('progress')
    meter.setAttribute('aria-label','Generating captions')
    progress.setAttribute('role','status')
    const request=new AbortController()
    const abort=()=>request.abort()
    const stillOpen=()=>!request.signal.aborted&&progress.isConnected&&sheet.open
    const lines=el('div',null,'sk-copy')
    const done=scaffold(lines,'line',3)
    open('Generating captions',meter,progress,lines,btn('Cancel',()=>{abort();close()}))
    sheet.addEventListener('close',abort,{once:true})
    try{
      const cues=await transcribe(captionMix(snapshot(),draft.source),media.assets,duration(),currentLanguage(),request.signal,
        (index,total)=>{
          if(index===0){progress.textContent='Loading Whisper Base…';return}
          meter.max=total;meter.value=index-1
          progress.textContent='Transcribing '+index+' of '+total
        },engine.value)
      if(!stillOpen())return
      const time=t=>{
        const ms=Math.round(t*1000)
        return clock(ms/1000)+'.'+String(ms%1000).padStart(3,'0')
      }
      const review=cues.map(cue=>{
        if(clean.checked)cue.value=cleanHesitations(cue.value)||cue.value
        const [row,area]=input(time(cue.start)+' – '+time(cue.end),cue.value,'textarea')
        area.oninput=()=>{cue.value=area.value.trim()}
        return row
      })
      // Start the decoder while the review is visible, before Play and the
      // first caption compete for the same frame. Don't edit the saved draft
      // or move the playhead when the review is cancelled.
      const original=model,first=cues[0]
      let applied=false
      open('Review captions',note('Check the wording and timing. Clear a line to leave it out.'),
        ...review,primary('Add captions',()=>{
          const keep=cues.filter(cue=>cue.value)
          if(keep.length&&model.titles.length+keep.length<=4000)applied=true
          addCues(keep,draft.style)
        }))
      sheet.addEventListener('close',()=>{
        if(!applied&&model===original&&!media.running())media.paint(model,sec,true)
      },{once:true})
      if(first)media.paint({...model,titles:[...model.titles,styled(first,draft.style)]},first.start,true)
    }catch(e){
      if(stillOpen()){
        recordFailure('CAPTIONS',e)
        open('Auto captions',note(e.message),btn('Back to captions',captions))
      }
    }finally{done();sheet.removeEventListener('close',abort)}
  })
  let requestId=0
  const check=async()=>{
    const lang=currentLanguage(),id=++requestId,mode=engine.value
    label.hidden=mode!=='device'
    languageLabel.hidden=mode!=='whisper'
    begin.disabled=true
    status.textContent='Checking this language…'
    const canMix=!!(globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext)
    const supported=canMix&&
      (mode==='whisper'||mode==='vosk'||(typeof AudioContext!=='undefined'&&await localEngine(lang)))
    if(id!==requestId||currentLanguage()!==lang)return
    status.textContent=!canMix?'This browser cannot mix audio for captions. Import SRT or open a browser with Web Audio.':
      !supported?'No local recognition for this language. Choose another engine or import SRT.':
      mode==='whisper'?(android?'Included in this app. Audio stays on your device.':
        'First use loads a 60 MB model. Audio stays on your device.'):
      mode==='vosk'?'Built-in English for slower devices. Audio stays on your device.':
        'Ready on device. No audio is uploaded.'
    begin.disabled=!supported
  }
  engine.onchange=language.onchange=field.onchange=check
  field.oninput=()=>{requestId++;begin.disabled=true;status.textContent='Finish entering the language code to check it.'}
  open('Auto captions',el('strong','Generate from'),choices(draft,'source',model.sound?['Mix','Video','Audio']:['Mix','Video']),
    engineLabel,languageLabel,label,status,el('strong','Templates'),styleRibbon(draft),advanced,begin,btn('Back to captions',captions))
  check()
}
const importSrt=()=>choose(desk?.active()?'.srt,.ass,.ssa,.lrc,.vtt,text/plain,text/vtt,application/x-subrip':'.srt,text/plain,application/x-subrip',false,async([file])=>{
      if(file.size>1024*1024)throw Error('Choose a caption file under 1 MB.')
      const text=await file.text()
      const cues=desk?.active()?readCues(file.name,text,duration()):timedTitles(text,duration())
      if(!cues.length)throw Error('No valid subtitles overlap this timeline.')
      addCues(cues,captionPreset)
    })
function captions(){
  open('Captions',btn('Write a caption',()=>title(-1,'',captionPreset),'text'),
    primary('Auto captions',autoCaptions),btn('Caption templates',()=>captionStylesPanel(-1),'title'),
    btn('Import SRT',importSrt,'import'),note('New captions · '+captionPreset+' style. Tap a segment on the timeline to edit it.'))
}

function stickers(){
  open('Stickers',group(...['🔥','🌈','👀','💬','⭐','❤️','🌸','🤍','✅','✨','☀️','💫'].map(v=>btn(v,()=>title(-1,v)))))
}
async function stamp(file){
  const target=model,a=await media.load(file)
  if(!target||target!==model||a.kind!=='img'){media.dispose(a.key);throw Error('Choose an image.')}
  change(()=>model.overlay={key:a.key,x:70,y:25,width:35,opacity:100,start:0,end:duration()})
  overlay()
}
function overlay(){
  const importImage=()=>choose('image/*',false,([file])=>stamp(file))
  if(!model.overlay)return importImage()
  const o={...model.overlay}
  open('Image overlay',range('Width',o,'width',5,140,1,'%'),range('Horizontal',o,'x',0,100,1,'%'),
    range('Vertical',o,'y',0,100,1,'%'),range('Opacity',o,'opacity',0,100,1,'%'),...timing(o),
    primary('Apply',()=>{
      if(!valid(o))return
      // Opening an existing overlay must not consume an undo step.
      if(Object.keys(o).every(k=>o[k]===model.overlay[k]))return close()
      change(()=>model.overlay=o)
    }),
    btn('Replace',importImage),btn('Remove overlay',()=>change(()=>model.overlay=null),null,'danger'))
}
function browseSounds(){
  halt()
  const target=model
  soundtrackBrowser({model,assets:media.assets,choose,apply:(file,volume,visible)=>
    attachSound(file,volume,()=>target===model&&visible())})
}
async function attachSound(file,volume,visible){
  const a=await media.load(file)
  if(a.kind!=='audio'||!visible()){
    media.dispose(a.key);throw Error('Audio unavailable.')
  }
  change(()=>{model.sound={key:a.key,volume,loop:false}})
}
let styleShelf,stylePreview
function remix(){
  if(styleShelf||photoMode.active())return
  exitPortrait();halt();closeCue();showClipTools(false)
  styleShelf=looksShelf({model,thumbnail:media.assets.get(clip().key).thumb,
    preview:project=>{
      halt();stylePreview=project
      seek(sec>=duration()-.04?0:sec)
    },finish:finishRemix})
  $('editor').append(styleShelf)
  $('editor').classList.add('remixing')
  styleShelf.querySelector('button').focus({preventScroll:true})
}
function finishRemix(apply,music=false){
  if(!styleShelf)return
  halt()
  const preview=stylePreview
  styleShelf.remove()
  $('editor').classList.remove('remixing')
  stylePreview=styleShelf=null
  if(preview&&apply)change(()=>{model.clips=preview.clips})
  else {seek(sec);alignTimeline()}
  $('play').focus({preventScroll:true})
  if(music)browseSounds()
}
function sound(){
  const c={...clip()},track=model.sound?{...model.sound}:null
  open('Audio',range('Clip volume',c,'volume',0,150,1,'%'),btn('Browse sounds',browseSounds,'find'),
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
const editTools=[
  ['Edit',edit,'edit'],['Audio',sound,'audio'],['Text',labels,'text'],['Effects',effects,'fx'],
  ['Overlay',overlay,'overlay'],['Captions',captions,'title'],['Filters',filter,'photo'],
  ['Adjust',adjust,'adjust'],['AutoCut looks',remix,'mix'],['Split',cut,'edit'],['Speed',speed,'speed'],['Transform',transform,'transform'],
  ['Keyframe',motion,'frame'],['Transitions',transitions,'transition'],['Stickers',stickers,'sticker'],
  ['Auto enhance',enhance,'wand'],['Retouch',retouch,'adjust'],['Crop',crop,'transform'],['Remove background',keyColor,'photo'],['Back up project',()=>backUp(snapshot()),'up'],
  ['Shortcuts',()=>perform('help'),'info'],['Snap',()=>perform('snap'),'adjust'],['Fit timeline',()=>perform('fit'),'frame']
]
for(const [label,fn,ico] of editTools)$('tools').append(btn(label,()=>{halt();fn()},ico))
const snapButton=$('tools').children[editTools.findIndex(([label])=>label==='Snap')]
snapButton.setAttribute('aria-pressed','false')

// Playback follows the playhead. Only a deliberate clip activation opens
// this row, so scrolling or playing across a cut never starts editing it.
const clipBar=$('clipTools')
const clipActions=[
  ['Trim',trim,'trim'],['Split',cut,'edit'],['Speed',speed,'speed'],
  ['Duplicate',duplicate,'copy',()=>model.clips.length>=32,'duplicate'],
  ['Delete',deleteClip,'trash',()=>model.clips.length===1,'remove'],
  ['Replace pane',changePane,'photo'],['Volume',volume,'volume'],['Transform',transform,'transform'],
  ['Adjust',adjust,'adjust'],['Filters',filter,'filter'],['Effects',effects,'fx'],
  ['Transitions',transitions,'transition'],['Keyframe',motion,'frame'],
  ['Move left',()=>move(-1),'left',()=>index===0],
  ['Move right',()=>move(1),'right',()=>index===model.clips.length-1],
  ['Reverse',()=>perform('reverse'),'motion',()=>!paneVideos(clip(),media.assets).length],
  ['Extract audio',()=>perform('extract'),'audio',()=>!paneVideos(clip(),media.assets).length],
  ['Freeze',()=>perform('freeze'),'frame'],['Trim left',()=>perform('left'),'trim'],['Trim right',()=>perform('right'),'trim'],
  ['Auto enhance',enhance,'wand'],['Retouch',retouch,'adjust'],['Crop',crop,'transform'],['Remove background',keyColor,'photo']
]
const clipButtons=clipActions.map(([label,fn,ico,unavailable,cls])=>{
  const b=btn(label,()=>{if(!unavailable?.()){halt();fn()}},ico,cls)
  b.type='button'
  clipBar.append(b)
  return {b,fn,unavailable}
})
const nativeFocus='focusGroup' in HTMLElement.prototype
function syncClipTools(){
  clipBar.setAttribute('aria-label','Edit clip '+(index+1)+' of '+model.clips.length)
  for(const {b,fn,unavailable} of clipButtons){
    if(fn===changePane)b.hidden=!clip().tiles
    if(fn===volume)b.hidden=!paneVideos(clip(),media.assets).length
    if(unavailable)b.setAttribute('aria-disabled',unavailable())
  }
}
function showClipTools(show){
  if(show){exitPortrait();closeCue()}
  if(!show&&clipBar.hidden)return
  clipBar.hidden=!show
  $('tools').hidden=show
  $('clips').children[index]?.setAttribute('aria-pressed',show)
  showEdges(show&&paneVideos(clip(),media.assets).length>0)
  if(!show)return
  syncClipTools()
  clipBar.scrollLeft=0
  if(!nativeFocus)roving($('exitClip'))
}
function exitClip(){
  showClipTools(false)
  $('clips').children[index].focus({preventScroll:true})
}
$('exitClip').onclick=exitClip
$('screen').onclick=()=>{closeCue();showClipTools(false)}
reel.addEventListener('click',e=>{
  // Pointer capture retargets the click after a drag to the scroll area.
  if(scrubbed&&e.detail){scrubbed=false;return}
  if(e.target===reel||e.target===$('strip')||e.target===cueLane){closeCue();showClipTools(false)}
})
function roving(active){
  for(const item of clipBar.children)item.tabIndex=item===active?0:-1
}
if(!nativeFocus){
  clipBar.addEventListener('focusin',e=>roving(e.target))
  clipBar.addEventListener('keydown',e=>{
    const items=[...clipBar.children].filter(b=>!b.hidden)
    const step=getComputedStyle(clipBar).direction==='rtl'?-1:1
    const i=items.indexOf(e.target)
    const next={Home:0,End:items.length-1,ArrowRight:i+step,ArrowLeft:i-step}[e.key]
    if(typeof next!=='number')return
    e.preventDefault()
    items[(next+items.length)%items.length].focus()
  })
}
$('findTool').onclick=()=>{
  closeReview()
  finishRemix(false)
  halt()
  const [field,query]=input('Tool name','','search'),results=group()
  const all=[...editTools,['Trim',trim,'edit'],['Aspect ratio',()=>$('ratio').click(),'frame'],
    ['Rename project',()=>$('rename').click(),'text'],['Add media',()=>$('append').click(),'plus']]
  if(!$('minus').disabled)all.push(['Zoom out',()=>$('minus').click(),'minus'])
  if(!$('zoom').disabled)all.push(['Zoom in',()=>$('zoom').click(),'plus'])
  const items=all.map(([name,fn,ico])=>[name.toLowerCase(),btn(name,()=>{close();fn()},ico)])
  const empty=note('No matching tools. Try a shorter name.')
  empty.hidden=true
  results.append(...items.map(([,button])=>button),empty)
  query.oninput=()=>{
    const q=query.value.trim().toLowerCase()
    let count=0
    for(const [name,button] of items){
      const hide=!name.includes(q)
      if(button.hidden!==hide)button.hidden=hide
      if(!hide)count++
    }
    empty.hidden=count!==0
  }
  open('Find a tool',field,results)
  query.focus()
}

function effects(){
  const c={effect:'None',strength:50,...clip()}
  open('Effects',choices(c,'effect',editorEffects),
    range('Intensity',c,'strength',0,100,1,'%'),
    primary('Apply',()=>change(()=>Object.assign(clip(),c),index)))
}

function cancelRender(){
  if(!record)return
  finishOutput()
  close()
  toast('Export cancelled. Your project is still open.')
}

const output={height:720,fps:30,rate:0,flow:false}
let gifProject=null,previousLoop
const resolutionName=n=>n===2160?'4K':n===1440?'2K':n+'p'
function syncOutput(){
  $('resolution').textContent=gifProject===model.id?'GIF':resolutionName(output.height)
}

function finishOutput(){
  halt()
  sheet.classList.remove('exporting')
  const dismiss=$('dismiss')
  dismiss.replaceChildren(icon('close'))
  dismiss.setAttribute('aria-label','Close')
  render()
}
function outputIssue(title,message){
  finishOutput()
  recordFailure('EXPORT')
  open(title,note(message),primary('Export settings',outputSettings),btn('Back to editor',close),
    btn('Error log',()=>showLog('EXPORT')))
  fields.querySelector('button').focus()
}
function confirmStop(){
  const question=$('stopOutput')
  question.hidden=!question.hidden
  if(question.hidden)$('dismiss').focus()
  else question.querySelector('button').focus()
}
sheet.addEventListener('cancel',event=>{
  if(!record)return
  event.preventDefault()
  confirmStop()
})
$('dismiss').onclick=()=>record?confirmStop():close()
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return
  // Only live capture depends on wall time. MP4 and GIF resume at the
  // next frame, even when a notification temporarily hides the editor.
  if(record){
    if(record.startsWith('video/webm'))outputIssue('Export interrupted','Keep CoreCut visible until the file is ready. Your project is still open.')
  }else if(model)halt()
})

// Copy one frame before the encoder resizes its canvas. Capturing each
// output frame would compete with the recorder, especially on mobile.
function outputPreview(seconds){
  const source=media.ctx.canvas
  const frame=el('div',null,'output-frame')
  const image=el('canvas')
  const scale=Math.min(1,600/Math.max(source.width,source.height))
  image.width=Math.round(source.width*scale)
  image.height=Math.round(source.height*scale)
  image.setAttribute('aria-hidden','true')
  image.getContext('2d')?.drawImage(source,0,0,image.width,image.height)
  frame.style.setProperty('--ratio',source.width/source.height)

  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const line=document.createElementNS(svg.namespaceURI,'rect')
  svg.setAttribute('aria-hidden','true')
  line.setAttribute('width','100%')
  line.setAttribute('height','100%')
  line.setAttribute('pathLength','100')
  line.setAttribute('stroke-dashoffset','100')
  svg.append(line)
  const value=el('span','0%')
  value.setAttribute('aria-hidden','true')
  const bar=el('progress')
  bar.max=seconds
  bar.value=0
  bar.setAttribute('aria-label','Export progress')
  frame.append(image,svg,value,bar)
  function tick(t){
    if(t===bar.value)return
    bar.value=t
    const percent=Math.floor(bar.position*1000)/10
    line.setAttribute('stroke-dashoffset',100-percent)
    value.textContent=percent+'%'
    bar.setAttribute('aria-valuetext',value.textContent)
  }
  return {frame,tick}
}

function startOutput(config){
  if(record)return
  const seconds=config.seconds??duration()
  const {frame,tick}=outputPreview(seconds)
  const left=el('p','Preparing…','output-eta')
  const started=performance.now()
  const jpegStatus='Motion JPEG · No size estimate · 192 MiB limit'
  const status=el('p',config.motionJPEG?jpegStatus:'Keep CoreCut open and your screen unlocked.','output-status')
  status.setAttribute('role','status')
  const question=el('section')
  question.id='stopOutput'
  question.hidden=true
  question.setAttribute('aria-label','Stop this export?')
  question.append(el('h3','Stop this export?'),primary('Keep exporting',confirmStop),btn('Stop export',cancelRender,null,'danger'))
  question.querySelector('h3').id='stopQuestion'
  question.querySelector('button').setAttribute('aria-describedby','stopQuestion')
  sheet.classList.add('exporting')
  const dismiss=$('dismiss')
  dismiss.replaceChildren(icon('back'))
  dismiss.setAttribute('aria-label','Cancel')
  record=config.mime
  open(config.mime==='image/gif'?'Creating GIF…':'Exporting in '+(config.height===2160?'4K':config.height+'p')+'…',status,frame,left,question)
  dismiss.focus()
  const failed=e=>{
    if(record&&frame.isConnected)outputIssue('Export failed',e.message||'Try a lower resolution or frame rate.')
  }
  media.play(model,0,{
    fallback:()=>{status.textContent='H.264 unavailable. '+jpegStatus;tick(0)},
    tick:(t,i,n)=>{
      if(!record||!frame.isConnected)return
      tick(t)
      if(t>0){
        const remaining=(performance.now()-started)/1000*(seconds-t)/t
        left.textContent=(i&&n?i.toLocaleString()+' / '+n.toLocaleString()+' frames · ':'')+
          (t>=seconds?'Finishing…':'About '+timeLeft(remaining)+' left')
      }
    },
    end:()=>{status.textContent='Finishing the file…'},
    error:failed,
    file:(blob,info)=>{
      if(!record||!frame.isConnected)return
      gifProject=null
      finishOutput()
      const ext=blob.type==='image/gif'?'gif':blob.type==='video/mp4'?'mp4':'webm'
      deliver(blob,desk?.exportName(config.name,ext)||'CoreCut-'+Date.now()+'.'+ext,info)
      const thumbnail=frame.querySelector('canvas')
      thumbnail.className='output-still'
      fields.prepend(thumbnail)
      fields.querySelector('button').focus()
    }
  },config).catch(failed)
}

// Keep the keyboard-operable stops and a touch slider in sync. Resolution
// and frame rate use uneven numeric steps but equally spaced stops.
function outputScale(title,values,select){
  const row=el('div',null,'output-scale')
  const label=el('label',title),readout=el('span',null,title==='Resolution'?'output-details':'rate-details')
  const slider=el('input'),marks=el('div',null,'output-marks')
  slider.type='range'
  slider.min=0;slider.max=values.length-1;slider.step=1
  slider.id='export-'+title.toLowerCase().replaceAll(' ','-')
  label.htmlFor=slider.id
  slider.oninput=()=>select(values[Number(slider.value)])
  const buttons=values.map(n=>{
    const button=btn(title==='Resolution'?resolutionName(n):String(n),()=>select(n))
    if(title==='Resolution'&&n<1440)button.setAttribute('aria-label',String(n))
    return button
  })
  marks.append(...buttons)
  row.append(label,readout,slider,marks)
  function sync(value,text){
    slider.value=values.indexOf(value)
    slider.setAttribute('aria-valuetext',title==='Resolution'?resolutionName(value):value+' fps')
    slider.style.setProperty('--filled',100*Number(slider.value)/Number(slider.max)+'%')
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',values[i]===value))
    readout.textContent=text
  }
  return {row,sync}
}

function outputSettings(){
  const waiting=titleFonts(model.titles)
  if(waiting){
    halt()
    const current=model,loading=note('Preparing title fonts…')
    open('Export',loading,btn('Cancel',close))
    const active=()=>loading.isConnected&&sheet.open&&current===model
    waiting.then(()=>{
      if(!active())return
      media.paint(current,sec)
      outputSettings()
    }).catch(()=>{
      if(active())open('Title font unavailable',note('Export paused to preserve the selected typeface. Check that the editor finished installing.'),
        primary('Retry',outputSettings),btn('Back to editor',close))
    })
    return
  }
  finishRemix(true)
  halt()
  const webm=media.webmFormat(model)
  const wideExport=!!desk?.active()
  const photo=()=>media.ctx.canvas.toBlob(blob=>{
    if(blob)deliver(blob,(wideExport&&desk.exportName(fileName.value,'png'))||'frame.png')
    else toast('Frame capture is unavailable.')
  },'image/png')
  const seconds=duration()
  const panel=el('div',null,'output-panel')
  const bar=el('div',null,'output-bar')
  const video=btn('Video',()=>select(false)),gif=btn('GIF',()=>select(true))
  const fold=btn('',close)
  fold.setAttribute('aria-label','Close')
  const [fileLabel,fileName]=input('File name',model.name)
  fileLabel.classList.add('wb-filename')
  const encode=settings=>startOutput({...settings,name:wideExport?fileName.value:undefined})
  const submit=primary('Export',()=>encode(isGif?
    {...loop,mime:'image/gif'}:{...output,motionJPEG,mime:'video/mp4'}))
  submit.setAttribute('aria-describedby','mp4-size')
  bar.append(video,gif,fold,submit)
  const controls=el('div',null,'output-body')
  const advice=note('')
  advice.setAttribute('role','status')
  const summary=el('p',null,'export-summary')
  summary.id='mp4-size'
  const footer=el('div',null,'export-footer')
  footer.append(summary,advice)
  const alternative=btn('Export WebM',()=>encode({...output,flow:false,mime:webm}))
  alternative.title='Live WebM recording can skip frames'
  const extras=group(alternative,btn('Save current frame',photo),btn('Back up project',()=>backUp(snapshot()),'up'))
  extras.classList.add('output-extras')
  if(!wideExport)panel.append(bar,controls,footer,extras)

  const audio=!!model.sound||model.clips.some(c=>c.volume&&paneVideos(c,media.assets).length)
  const sizes=outputScale('Resolution',[480,720,1080,1440,2160],n=>{output.height=n;update()})
  const fps=outputScale('Frame rate',frameRates,n=>{output.fps=n;update()})
  const flow=btn('Optical flow',()=>{
    output.flow=!output.flow
    if(output.flow)output.fps=60
    update()
  })
  const motion=note('')
  motion.id='flow-hint'
  flow.setAttribute('aria-describedby',motion.id)
  flow.append(el('span',null,'flow-switch'))
  const mode=el('div',null,'motion-mode')
  mode.append(flow,motion)
  const bitrate=range('Video bitrate',output,'rate',1,60,1,' Mbps',update)
  const auto=btn('Auto',()=>{output.rate=0;update()})
  const row=el('div',null,'bitrate-row')
  const marks=el('div',null,'output-marks')
  for(const value of [1,15,30,45,60])marks.append(btn(String(value),()=>{
    output.rate=value
    update()
  }))
  for(const mark of marks.children)mark.setAttribute('aria-label',mark.textContent+' Mbps')
  row.append(bitrate,auto,marks)

  // Remember a folded GIF panel only for this project and timeline shape.
  // A trim or aspect change can invalidate the old time or resolution.
  const signature=[model.id,model.ratio,seconds].join('/')
  const loop=previousLoop?.signature===signature?previousLoop.settings:
    {height:320,fps:10,start:0,seconds:Math.min(10,seconds)}
  previousLoop={signature,settings:loop}
  let request,timer,motionJPEG=false,isGif=gifProject===model.id
  const cards=gifControls(loop,seconds,summary)
  const options=el('div',null,'wb-output'),advanced=el('details',null,'wb-advanced')
  const settings=el('div',null,'wb-settings')
  let preset=output.rate?'Custom':'Recommended',heightChoice,rateChoice,qualityChoice,formatChoice
  function field(name,items,apply){
    const label=el('label',name),select=el('select')
    for(const [value,title] of items){
      const item=el('option',title)
      item.value=String(value);select.append(item)
    }
    select.setAttribute('aria-label',name)
    select.onchange=()=>apply(select.value)
    label.append(select)
    return label
  }
  if(wideExport){
    const closeOutput=btn('Export settings',close,'back')
    const frame=el('canvas')
    frame.width=96;frame.height=54
    const preview=media.ctx.canvas
    const fit=Math.min(96/preview.width,54/preview.height),w=preview.width*fit,h=preview.height*fit
    frame.getContext('2d').drawImage(preview,(96-w)/2,(54-h)/2,w,h)
    frame.setAttribute('aria-hidden','true')
    const saveStill=btn('Save current frame',photo)
    saveStill.append(frame)
    heightChoice=field('Resolution',[480,720,1080,1440,2160].map(n=>[n,resolutionName(n)]),v=>{output.height=Number(v);update()})
    qualityChoice=field('Quality',['Recommended','Smaller file','Higher quality','Custom'].map(v=>[v,v]),v=>{
      preset=v
      if(preset==='Custom')advanced.open=true
      update()
    })
    rateChoice=field('Frame rate',frameRates.map(n=>[n,n+' fps']),v=>{output.fps=Number(v);update()})
    formatChoice=field('Format',[['mp4','MP4'],['gif','GIF']],v=>select(v==='gif'))
    options.append(heightChoice,qualityChoice,rateChoice)
    advanced.append(el('summary','Advanced settings'),controls)
    settings.append(closeOutput,saveStill,fileLabel,options,formatChoice)
    extras.children[1].remove()
    panel.classList.add('wb-export')
    panel.append(settings,advanced,footer,submit,extras)
    row.addEventListener('input',()=>{preset='Custom'},true)
    row.addEventListener('click',e=>{
      if(e.target.closest('button'))preset=e.target.closest('button')===auto?'Recommended':'Custom'
    },true)
  }
  function cancelProbe(){
    clearTimeout(timer)
    request?.abort()
  }
  function select(animated){
    cancelProbe()
    isGif=animated
    if(wideExport){
      options.hidden=isGif
      formatChoice.querySelector('select').value=isGif?'gif':'mp4'
      advanced.open=isGif||preset==='Custom'
      advanced.querySelector('summary').textContent=isGif?'GIF settings':'Advanced settings'
    }
    gifProject=isGif?model.id:null
    syncOutput()
    video.setAttribute('aria-pressed',!isGif)
    gif.setAttribute('aria-pressed',isGif)
    fold.replaceChildren($('resolution').textContent,icon('arrow'))
    submit.setAttribute('aria-label',isGif?'Export GIF':'Export MP4')
    submit.disabled=false
    extras.hidden=isGif
    if(isGif){
      controls.replaceChildren(...cards.rows)
      advice.textContent='Silent loop up to 10 seconds. Size uses one preview frame and may vary.'
      cards.update()
    }else{
      controls.replaceChildren(sizes.row,fps.row,mode,row)
      update()
    }
    sheet.scrollTop=0
  }
  function update(){
    syncOutput()
    fold.replaceChildren($('resolution').textContent,icon('arrow'))
    cancelProbe()
    request=new AbortController()
    const {signal}=request
    const [w,h]=dimensions(model.ratio,output.height)
    if(wideExport){
      heightChoice.querySelector('select').value=String(output.height)
      rateChoice.querySelector('select').value=String(output.fps)
      qualityChoice.querySelector('select').value=preset
      if(preset!=='Custom'){
        const target=profile(w,h,output.fps,0).bitrate/1e6
        output.rate=preset==='Recommended'?0:clamp(Math.round(target*(preset==='Smaller file'?.65:1.45)),1,60)
      }
    }
    const {bitrate:bits}=profile(w,h,output.fps,output.rate)
    output.bitrate=bits
    auto.setAttribute('aria-pressed',!output.rate)
    const input=bitrate.querySelector('input')
    input.value=Math.round(bits/1e6)
    const label=Number((bits/1e6).toFixed(1))+' Mbps'
    bitrate.querySelector('b').textContent=label
    input.setAttribute('aria-valuetext',label)
    input.style.setProperty('--filled',100*(Number(input.value)-1)/59+'%')
    const high=output.height>1080
    flow.disabled=high
    if(high||output.fps!==60)output.flow=false
    alternative.hidden=!webm||high||output.flow
    flow.setAttribute('aria-pressed',output.flow)
    motion.textContent=high?'Select 1080p or lower for optical flow.':
      'Fill between 30 fps frames at 60 fps. Fast motion can cause artifacts.'
    sizes.sync(output.height,w+' × '+h)
    fps.sync(output.fps,output.fps+' fps')
    summary.textContent='Checking…'
    submit.disabled=true
    row.hidden=false
    try{frameCount(seconds,output.fps)}
    catch(e){summary.textContent='Unavailable';advice.textContent=e.message;alternative.hidden=true;return}
    advice.textContent='Checking this device for H.264 support…'
    // Debounce the slider and discard probes for old settings or closed sheets.
    timer=setTimeout(async()=>{
      if(!panel.isConnected||!sheet.open)return
      let avc=false
      try{
        const config=await videoConfig(w,h,output.fps,signal,output.rate)
        avc=await canEncodeAVC(config,signal)
      }catch{if(signal.aborted)return}
      if(signal.aborted||!panel.isConnected||!sheet.open||isGif)return
      const showWebM=!alternative.hidden
      const size=exportSize({avc,high,webm:showWebM,seconds,bitrate:bits,audio})
      summary.textContent=size.summary
      advice.textContent=size.advice
      motionJPEG=!avc&&!high
      row.hidden=motionJPEG&&!showWebM
      if(wideExport)qualityChoice.hidden=motionJPEG
      submit.disabled=high&&!avc
    },150)
  }
  sheet.addEventListener('close',cancelProbe,{once:true})
  select(isGif)
  const selected=wideExport?fileName:isGif?gif:video
  selected.autofocus=true
  open('Export',panel)
  selected.focus({preventScroll:true})
}

function gifControls(settings,limit,summary){
  const details=note('')
  const length=range('Length',settings,'seconds',Math.min(limit,.1),Math.min(10,limit),.01,'s',update)
  const start=range('Start',settings,'start',0,Math.max(0,limit-.1),.01,'s',update)
  const sizes=gifSizes(model.ratio)
  const quality=choices(settings,'height',sizes,update)
  quality.classList.add('gif-cards')
  const labels=['Standard','High','Very high','Ultra']
  Array.from(quality.children).forEach((card,i)=>{
    card.replaceChildren(el('b',sizes[i]+'p'),el('span',labels[i]))
  })
  const speed=choices(settings,'fps',[6,10,12,15],update)
  speed.classList.add('gif-speed')
  const samples=new Map()
  function update(){
    const input=length.querySelector('input')
    const max=Math.min(10,limit-settings.start)
    input.max=max
    settings.seconds=Math.min(max,Number(input.value))
    const label=Number(settings.seconds.toFixed(2))+'s'
    length.querySelector('b').textContent=label
    input.setAttribute('aria-valuetext',label)
    const count=Math.ceil(settings.fps*settings.seconds-1e-7)
    const [w,h]=dimensions(model.ratio,settings.height)
    details.textContent=w+' × '+h+' · '+count+' frames · '+settings.fps+' fps'
    // Measure a single preview frame once per quality. Never seek media,
    // keep a second frame buffer or block the next slider move to estimate.
    if(!samples.has(w)){
      samples.set(w,0)
      setTimeout(()=>{
        if(!quality.isConnected||!sheet.open){samples.delete(w);return}
        const canvas=el('canvas')
        try{
          canvas.width=w;canvas.height=h
          const ctx=canvas.getContext('2d',{alpha:false})
          ctx.drawImage(media.ctx.canvas,0,0,w,h)
          const track=gifTrack(w,h,.1,10)
          track.add(ctx.getImageData(0,0,w,h).data)
          samples.set(w,track.finish().size)
          if(dimensions(model.ratio,settings.height)[0]===w)update()
        }catch{/* The encoder limit is still shown when no sample is available. */}
        finally{canvas.width=canvas.height=1}
      },100)
    }
    summary.textContent=loopEstimate(samples.get(w),count)
  }
  return {rows:[quality,details,el('strong','Frames per second'),speed,start,length],update}
}
$('export').onclick=outputSettings
$('resolution').onclick=outputSettings
if(!android)desk=workbench({
  stamp,attachSound,insertStoryboard,execute:perform,
  model:()=>model,clip,index:()=>index,media,run,halt,change,seek,offset,start,add,choose,title,create,defaultRatio,hideRecents,
  load:id=>run(()=>openDraft(id),'STORAGE'),time:()=>sec,busy:()=>busy||!!record,align:alignTimeline,
  selectClip:()=>showClipTools(true),
  scale:value=>{setZoom(value);announceZoom()},
  cutCaption:i=>{
    const cue=model.titles[i]
    let plan
    try{plan=cutCue(model,i)}catch(e){toast(e.message);return}
    halt()
    open('Cut footage and caption?',el('p',cue.value),
      note('Remove '+(Math.min(cue.end,duration())-cue.start).toFixed(2)+' seconds of picture and clip audio. Later titles and overlays will shift earlier. You can undo this cut.'),
      primary('Cut footage',()=>change(()=>{
        closeCue()
        showClipTools(false)
        Object.assign(model,plan)
        sec=Math.min(cue.start,total(model.clips))
        index=at(model.clips,sec).i
      })))
  },
  soundFile:file=>{
    halt()
    const attach=()=>run(async()=>{
      const a=await media.load(file)
      if(a.kind!=='audio'){media.dispose(a.key);throw Error('Choose an audio file.')}
      change(()=>{model.sound={key:a.key,volume:70,loop:false}})
    },'IMPORT')
    if(model.sound)open('Replace soundtrack?',note('Replace the current audio track with this file?'),primary('Replace',()=>{close();attach()}))
    else attach()
  },
  tools:{auto:autoCaptions,cutout:keyColor,effects,text:labels,filters:filter,audio:sound,backup:()=>backUp(snapshot()),
    remix,overlay,stickers,sounds:browseSounds,write:()=>title(-1,'',captionPreset),srt:importSrt,
    captionStyles:()=>captionStylesPanel(-1),adjust,enhance,retouch,cut,remove:deleteClip,duplicate,move,
    trim,crop,speed,transform,motion,edit,transitions}
})
desk?.stripTools.sync(snapCuts)
const resumeKey='corecut-touch-resume:'+new URL('./',location.href).pathname
const checkUpdates=!android&&'serviceWorker' in navigator&&watchUpdates({
  idle,
  canReload:async()=>{
    const pending=serial
    await pending
    return pending===serial&&!busy&&!record&&!document.querySelector('dialog[open]:not(#update)')&&!media.running()&&!(model&&unsaved)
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
  if(draft?.id){
    const done=opening('Restoring project…')
    try{await openDraft(draft.id,draft.position)}finally{done()}
  }
},'STARTUP').finally(started)
