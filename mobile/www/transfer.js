// SPDX-License-Identifier: AGPL-3.0-or-later
import {open,close,btn,note,input,primary,el,sheet} from './controls.js'
import {pack,unpack} from './backup.js'
import * as media from './media.js'
import {sourceLimit} from './layouts.js'
import {deliver} from './save.js'
import {recordFailure} from './diagnostics.js'

const cancelled=()=>new DOMException('Cancelled','AbortError')
function request(title,action,description,work,creating=false){
  const [label,value]=input('Passphrase','','password')
  const [again,confirm]=input('Repeat passphrase','','password')
  value.maxLength=confirm.maxLength=160
  value.autocomplete=creating?'new-password':'current-password'
  confirm.autocomplete='new-password'
  value.autofocus=true
  const message=note('')
  message.setAttribute('role','alert')
  message.hidden=true
  const progress=el('progress')
  progress.hidden=true;progress.max=1;progress.setAttribute('aria-label',action)
  const active=()=>sheet.open&&value.isConnected
  const submit=primary(action,async()=>{
    const password=value.value
    const warn=text=>{message.textContent=text;message.hidden=false}
    if(password.length<12||!password.trim()){warn('Use at least 12 characters.');value.focus();return}
    if(creating&&confirm.value!==password){warn('Passphrases do not match.');confirm.focus();return}
    value.disabled=confirm.disabled=submit.disabled=true
    message.hidden=true
    progress.removeAttribute('value');progress.hidden=false
    try{
      await work(password,p=>{
        if(!active())throw cancelled()
        progress.value=p
      })
    }catch(e){
      if(!active())return
      recordFailure(creating?'BACKUP':'RESTORE',e)
      warn(e.message||'Unable to process this backup.')
    }finally{
      value.value=confirm.value=''
      value.disabled=confirm.disabled=submit.disabled=false
      progress.hidden=true
    }
  })
  open(title,note(description),label,...(creating?[again]:[]),message,progress,submit,btn('Cancel',close))
  value.focus()
}

export function backUp(model){
  request('Back up project','Create encrypted file',
    'Include this edit and the full original clips, even trimmed footage. Up to 128 MB. Save the file to a device or cloud drive. Keep the passphrase separately. It cannot be recovered.',
    async(password,progress)=>{
      const blob=await pack(model,media.assets,password,progress)
      progress(1)
      deliver(blob,'CoreCut-'+Date.now()+'.cctouch')
    },true)
}

export async function relink(project,keys,files,pool,loaded,progress){
  const linked=new Map()
  for(const [i,key] of keys.entries()){
    progress(.65+.35*i/keys.length)
    const asset=await media.load(files[i],media.uid(),pool)
    loaded(asset.key)
    linked.set(key,asset)
  }
  progress(1)
  for(const c of project.clips){
    const asset=linked.get(c.key)
    if(asset.kind==='audio'||c.end>sourceLimit(c,linked)+.01)
      throw Error('A clip or pane is shorter than its saved trim. Check the original files.')
    if(c.tiles)c.tiles=c.tiles.map(key=>linked.get(key).key)
    c.key=asset.key
  }
  for(const [track,kind] of [[project.sound,'audio'],[project.overlay,'img']]){
    if(!track)continue
    const asset=linked.get(track.key)
    if(asset.kind!==kind)throw Error('An audio or overlay track is missing its media.')
    track.key=asset.key
  }
  project.id=media.uid()
}

export function restoreProject(file,enter,persist){
  request('Restore backup','Open as a copy',
    'Choose your own .cctouch backup. This creates a separate editable project on this device and leaves existing projects alone.',
    async(password,progress)=>{
      const added=[]
      try{
        const {project,keys,media:files}=await unpack(file,password,p=>progress(p*.65))
        await relink(project,keys,files,media.assets,key=>added.push(key),progress)
        project.name=('Copy of '+project.name).slice(0,60)
        close()
        enter(project)
      }catch(e){
        for(const key of added)media.dispose(key)
        throw e
      }
      await persist()
    })
}

export function backupHelp(select){
  open('Move a project',note('In the editor, choose Export → Back up project. Save the encrypted .cctouch file in Files or your cloud drive. On Android, move it from Downloads → CoreCut if needed.'),
    note('On the other device, open Me → Restore backup and choose that file. Each copy is independent. Changes do not sync automatically.'),
    primary('Choose backup',select),btn('Done',close))
}
