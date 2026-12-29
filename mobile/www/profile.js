// SPDX-License-Identifier: AGPL-3.0-or-later
import {$,btn,choices,close,el,input,note,open,primary,toast} from './controls.js'
import {templates,looks} from './catalog.js'
import {editions} from './editions.js'
import {total} from './timeline.js'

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
  const docs='https://github.com/GilboyJohn/CoreCut/blob/touch-v'+version+'/mobile/'
  const release='https://github.com/GilboyJohn/CoreCut/releases?q=touch-v'
  const done=()=>primary('Done',close)
  const storageError='Unable to save. Check device storage and try again.'
  const status=el('p')
  status.setAttribute('role','status')
  page.querySelector('header').after(status)
  $('myTemplates').textContent=(templates.length+editions.length).toLocaleString('en')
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
    $('showRecents').checked=read('recents')!=='off'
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
  $('meHelp').onclick=$('settingsHelp').onclick=()=>open('Help Center',
    el('strong','Start an edit'),note('Choose New video to add clips in order, or open Templates and try a layout with sample media.'),
    el('strong','Keep an editable copy'),note('In the editor choose Back up project. On another device choose Me, then Restore backup and enter the passphrase.'),
    el('strong','Recover a project'),note('In Library, open Trash and choose Restore project from the project menu.'),
    ...android?[]:[linkTo('CoreCut Mobile guide',docs+'README.md')],done())
  $('settingsPrivacy').onclick=()=>open('Privacy and storage',
    note('Your profile, preferences, drafts and media stay on this device. Anyone using this unlocked profile may see them.'),
    note('Move projects to Trash in Library and delete them there to free space. Clearing app or site data removes all drafts. Back up important edits first.'),
    ...android?[]:[linkTo('Read the privacy policy',docs+'PRIVACY.md')],done())
  $('softwareNotice').onclick=()=>open('Open source software',
    note('CoreCut Mobile is free software under AGPL-3.0-or-later. Sample photograph by Sou Jest on Unsplash.'),
    android?note(source):linkTo('Source and license',source),done())
  function updateAction(){
    // The Android wrapper accepts only this fixed release destination.
    if(android)return linkTo('View CoreCut Mobile releases on GitHub',release)
    const check=updates()
    if(!check)return note('Reopen the app online to check for updates.')
    return btn('Check for updates',()=>{close();page.close();check()})
  }
  $('myUpdates').onclick=()=>open('App updates',note('CoreCut Mobile '+version),updateAction(),done())
  $('settings').onclick=()=>{
    refresh()
    status.textContent=''
    $('profileUpdate').replaceChildren(updateAction())
    page.showModal()
    page.scrollTop=0
  }
  $('settingsBack').onclick=()=>page.close()
}
