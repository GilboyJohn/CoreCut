// SPDX-License-Identifier: AGPL-3.0-or-later
import {scaffold} from './loading.js'
import {$,btn,choices,close,el,input,note,open,primary,toast} from './controls.js'
import {templates,looks} from './catalog.js'
import {editions} from './editions.js'
import {storyboards} from './storyboards.js'
import {total} from './timeline.js'
import {categories,issueDraft,log} from './diagnostics.js'

// Keep the existing preview preference across upgrades. Scope new values to
// this installation path so a second editor under the same origin starts clean.
const prefix='corecut-profile:'+new URL('./',location.href).pathname+':'
const key=field=>field==='quality'?'corecut-quality':prefix+field
const ratios=['Auto','9:16','16:9','1:1','4:5','4:3','3:4','2:1']
const qualities=['Auto','Economy','Balanced','Sharp']
function read(field){
  try{return localStorage.getItem(key(field))}catch{return null}
}
const cleanName=text=>(text||'').slice(0,48).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim()
export const hideRecents=()=>read('recents')==='off'
export function defaultRatio(){
  const ratio=read('ratio')
  return ratios.includes(ratio)&&ratio!=='Auto'?ratio:null
}
// Only called on a fresh New video model. Existing drafts, templates, photo
// edits and imports must never acquire a mark on reopen or on export.
export function addEnding(model){
  if(read('ending')!=='on')return
  const end=total(model.clips)
  model.titles.push({value:'CoreCut',start:Math.max(0,end-1),end,color:'#ffffff',size:8,y:75,font:'sans-serif'})
}

export function initProfile({android,source,linkTo,quality,updates,library}){
  const page=$('profileSettings')
  const name=()=>cleanName(read('name'))
  const preview=()=>qualities.includes(quality())?quality():'Auto'
  const version=page.querySelector('.me-version span').textContent
  const docs='https://github.com/GilboyJohn/CoreCut/blob/touch-v0.1.18/mobile/'
  const release='https://github.com/GilboyJohn/CoreCut/releases?q=touch-v'
  const done=()=>primary('Done',close)
  const storageError='Unable to save. Check device storage and try again.'
  const status=el('p')
  status.setAttribute('role','status')
  page.querySelector('header').after(status)
  $('myTemplates').textContent=(templates.length+editions.length+storyboards.length).toLocaleString('en')
  $('myGrids').textContent=templates.filter(t=>t.grid).length
  $('myLooks').textContent=Object.keys(looks).length
  $('profileBuild').textContent='CoreCut Mobile · '+(android?'Android':'Web')+' preview'

  function refresh(){
    const label=name()
    $('displayName').textContent=label||'CoreCut Mobile'
    $('profileName').textContent=label
    $('removeName').hidden=!label
    $('qualityValue').textContent=preview()
    $('ratioValue').textContent=defaultRatio()||'Auto'
    $('defaultEnding').checked=read('ending')==='on'
    $('showRecents').checked=!hideRecents()
    $('recents').classList.toggle('hide-recents',!$('showRecents').checked)
  }
  function save(values){
    status.textContent=''
    try{
      for(const [field,value] of Object.entries(values)){
        if(value==null)localStorage.removeItem(key(field))
        else localStorage.setItem(key(field),value)
      }
      if($('sheet').open)close()
    }catch{
      log.record('SAVE')
      if($('sheet').open)toast(storageError)
      else status.textContent=storageError
    }
    refresh()
  }
  refresh()
  window.addEventListener('storage',e=>{
    if(!e.key||e.key===key('quality')||e.key.startsWith(prefix))refresh()
  })
  function editName(){
    const [label,field]=input('Display name',name())
    field.id='localDisplayName'
    field.name='nickname'
    field.autocomplete='nickname'
    field.maxLength=48
    field.dir='auto'
    field.autofocus=true
    label.htmlFor=field.id
    const form=el('form')
    form.id='profileForm'
    form.method='dialog'
    const submit=el('button','Save','primary')
    submit.type='submit'
    form.append(label,note('This name stays on this device. Leave it blank to use CoreCut Mobile.'),submit)
    form.onsubmit=event=>{
      event.preventDefault()
      save({name:cleanName(field.value)||null})
    }
    open('Edit profile',form)
    field.focus()
  }
  $('myName').onclick=$('editName').onclick=editName
  $('removeName').onclick=()=>open('Remove display name?',note('This only changes how your name appears on this device.'),
    btn('Cancel',close),primary('Remove name',()=>save({name:null})))
  $('resetPreferences').onclick=()=>open('Reset preferences?',
    note('Use automatic format and preview quality, turn off closing titles and show recent projects. Your name, drafts and saved layouts stay here.'),
    btn('Cancel',close),primary('Reset',()=>save({quality:null,ratio:null,ending:null,recents:null})))

  function pick(field,title,value,options,help){
    const draft={value}
    open(title,note(help),choices(draft,'value',options),
      primary('Save',()=>save({[field]:draft.value==='Auto'?null:draft.value})))
  }
  $('previewQuality').onclick=()=>pick('quality','Preview quality',preview(),qualities,
    'Auto adapts the preview resolution and frame rate to this device. Export quality stays the same.')
  $('newVideoRatio').onclick=()=>pick('ratio','New video format',defaultRatio()||'Auto',ratios,
    'Auto chooses landscape or portrait from your first clip. This setting only applies to New video.')
  $('defaultEnding').onchange=e=>save({ending:e.target.checked?'on':null})
  $('showRecents').onchange=e=>save({recents:e.target.checked?null:'off'})
  $('manageStorage').onclick=()=>{page.close();$('myProjects').click()}
  function collection(target){
    $('myProjects').click()
    library.reset(target)
  }
  $('myFavorites').onclick=()=>collection('Favorites')
  $('myRecent').onclick=()=>collection('Recent')
  $('meHelp').onclick=$('settingsHelp').onclick=()=>{
    const guide=el('section',null,'help-guide')
    const topics=el('div'),answers=el('div')
    topics.setAttribute('role','group')
    topics.setAttribute('aria-label','Help topics')
    const questions={
      Editing:[
        ['How do I try a project?', 'On Edit, choose Try a sample. You can also open Templates, choose a layout and tap Try template.'],
        ['How do I change the length of a clip?', 'Select a clip on the timeline and drag the handle at either end. Zoom in for a more precise trim.'],
        ['Where are the rest of the tools?', 'Scroll down on Edit and open All tools. Recent shows shortcuts you used in this session.'],
        ['Can I change the shape of a new video?', 'Open Me, then Settings and New video format. Auto follows the first clip.'],
      ],
      Projects:[
        ['Where are my edits saved?', 'Open Library on this device in the same app or browser. Back up projects before clearing app or site storage.'],
        ['How do I move a project?', 'In the editor choose Back up project. On the other device choose Me, then Restore backup and enter the passphrase.'],
        ['Can I recover a deleted project?', 'In Library, open Trash and choose Restore project from the project menu. Permanently deleted items need a backup.'],
        ['Can I hide recent projects?', 'In Me, open Settings and turn off Show recent projects on Edit. Your projects stay in Library.'],
      ],
      Playback:[
        ['What if the preview stutters?', 'In Me, open Settings and choose Economy under Preview quality. This leaves export quality unchanged.'],
        ['How can I avoid interruptions?', 'Keep the editor open and the screen awake until the export finishes. Close other apps if the device runs low on memory.'],
        ['How do I troubleshoot an error?', 'Open Me, Settings, then Error log. Review the report before deciding whether to send it to GitHub.'],
      ],
    }
    function choose(topic){
      for(const button of topics.children)button.setAttribute('aria-pressed',button.textContent===topic)
      answers.replaceChildren(...questions[topic].map(([question,answer])=>{
        const item=el('details')
        item.append(el('summary',question),el('p',answer))
        return item
      }))
    }
    for(const topic of Object.keys(questions))topics.append(btn(topic,()=>choose(topic)))
    choose('Editing')
    guide.append(el('h3','Quick answers'),topics,answers)
    open('Help Center',guide,...android?[]:[linkTo('CoreCut Mobile guide',docs+'README.md')],done())
  }
  $('settingsPrivacy').onclick=()=>open('Privacy and storage',
    note('Your profile, preferences, drafts and media stay on this device. Anyone using this unlocked profile may see them.'),
    note('The error log stays here until you open a report on GitHub. Only the error code, platform and current app version go into the link.'),
    note('Move projects to Trash in Library and delete them there to free space. Clearing app or site data removes all drafts. Back up important edits first.'),
    ...android?[]:[linkTo('Read the privacy policy',docs+'PRIVACY.md')],done())
  $('softwareNotice').onclick=()=>{
    const credit=el('section',null,'project-credit')
    const maintainer=document.querySelector('meta[name="author"]').content
    const heading=el('h3')
    // The offline Android shell only opens approved release and issue links.
    heading.append(android?maintainer:linkTo(maintainer,'https://github.com/GilboyJohn'))
    credit.append(heading,el('p','CoreCut project maintainer'))
    open('Credits and licenses',credit,
      note('CoreCut is based on Concat by Jareer Abdullah and contributors.'),
      note('CoreCut Mobile is free software under AGPL-3.0-or-later. Public-domain footage from the National Park Service, Miles Brothers and Edison Manufacturing Co.'),
      note('The editor uses CapCut Sans Text if installed. The bundled Inter font is from the Inter Project Authors under the SIL Open Font License 1.1.'),
      note('Whisper and whisper.cpp use the MIT license. Vosk and vosk-browser use Apache 2.0.'),
      ...[['Footage credits','footage.txt'],['Whisper license','whisper-license.txt'],['Vosk license','speech-license.txt'],['Font license','inter-license.txt'],['Title font licenses','title-fonts.txt']].map(([name,file])=>btn(name,async()=>{
        const text=el('pre','Loading…','tl-license')
        text.tabIndex=0
        text.setAttribute('role','region')
        text.setAttribute('aria-label',name)
        const copy=el('div',null,'sk-copy')
        const finish=scaffold(copy,'line',6)
        open(name,text,copy,btn('Back',()=>$('softwareNotice').click()))
        try{
          const reply=await fetch(file)
          if(!reply.ok)throw Error()
          text.textContent=await reply.text()
        }catch{text.textContent='Open the license in the editor package.'}
        finally{finish();copy.remove()}
      })),
      android?note(source):linkTo('Source and license',source),done())
  }
  function updateAction(){
    // The Android wrapper checks this exact release link and the error codes separately.
    if(android)return linkTo('View CoreCut Mobile releases on GitHub',release)
    const check=updates()
    if(!check)return note('Reopen the app online to check for updates.')
    return btn('Check for updates',()=>{close();page.close();check()})
  }
  $('myUpdates').onclick=()=>open('App updates',note('CoreCut Mobile '+version),updateAction(),done())
  function showLog(focusCode){
    const records=log.recent()
    const list=el('ul',null,'error-history')
    const privacy=note(log.temporary()?'Storage is unavailable. New errors stay in this window only.':
      'Only on this device. Errors are grouped by task and expire after 14 days without a repeat.')
    for(const {code,at,count} of records){
      const item=el('li'),row=btn('',()=>review(code))
      const time=new Date(at)
      const detail=el('small',time.toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+
        ' · '+(count===999?'999+':count)+(count===1?' time':' times'))
      row.dataset.code=code
      row.append(el('strong',categories[code]),detail,el('span','Review'))
      item.append(row)
      list.append(item)
    }
    const clear=btn('Clear error log',()=>{
      const cancel=btn('Cancel',()=>showLog())
      open('Clear error log?',note('Your projects, preferences and reports already on GitHub will stay unchanged.'),
        cancel,btn('Clear log',()=>{
          const removed=log.clear()
          showLog()
          toast(removed?'Error log cleared.':'Cleared this window only. Device storage is unavailable.')
        },null,'danger'))
      cancel.focus()
    },null,'danger')
    open('Error log',...(records.length?[privacy,list,clear]:[el('strong','No recent errors'),privacy]),done())
    const buttons=Array.from(list.querySelectorAll('button'))
    ;(buttons.find(button=>button.dataset.code===focusCode)||buttons[0]||$('fields').querySelector('button')).focus()
  }
  function review(code){
    const draft=issueDraft(code,version,android)
    const back=btn('Back to log',()=>showLog(code))
    if(!draft){
      open('Report unavailable',note('Reopen CoreCut and try again.'),back)
    }else{
      const details=el('div',null,'error-detail')
      details.append(el('strong',draft.title),el('p',draft.body))
      const link=linkTo('Open GitHub draft',draft.url)
      link.classList.add('error-report')
      open('Review report',note('Opening GitHub sends the draft below to GitHub. Issues are public once you submit. Check for duplicates first.'),
        details,link,back)
    }
    $('heading').tabIndex=-1
    $('heading').focus()
  }
  $('settingsErrors').onclick=()=>showLog()

  $('settings').onclick=()=>{
    refresh()
    status.textContent=''
    $('profileUpdate').replaceChildren(updateAction())
    page.showModal()
    page.scrollTop=0
  }
  $('settingsBack').onclick=()=>page.close()
  return {showLog}
}
