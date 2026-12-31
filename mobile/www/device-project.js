// SPDX-License-Identifier: AGPL-3.0-or-later
import * as media from './media.js'
import {pack,unpack} from './backup.js'
import {relink} from './transfer.js'

function check(live){
  if(!live())throw new DOMException('Sync stopped','AbortError')
}

export async function projectItem(id,expected,live){
  const {draft,revision}=await media.loadDraft(id)
  // Only send the version selected here or queued by a completed local save.
  if(revision!==expected)throw new media.DraftConflict()
  check(live)
  const files=new Map()
  for(const key of media.keys(draft)){
    check(live)
    const file=await media.read('media',id+'/'+key)
    if(!file)throw new media.DraftConflict()
    files.set(key,{file})
  }
  const secret=media.uid()
  const blob=await pack(draft,files,secret,()=>check(live))
  check(live)
  if((await media.loadDraft(id)).revision!==revision)throw new media.DraftConflict()
  return {blob,info:{type:'draft',name:draft.name,source:id,
    revision:/^[a-f0-9-]{36}$/.test(revision)?revision:media.uid(),secret}}
}

// Local IDs exist only in this tab. A peer cannot nominate a target draft.
// The first transfer always creates a copy. Later updates require the exact
// revision last written here, even when another tab edits or trashes the copy.
export async function acceptProject(info,blob,live,links,isOpen){
  const prior=links.get(info.source)
  const safe=()=>live()&&(!prior||!isOpen(prior.id))
  check(safe)
  const {project,keys,media:files}=await unpack(blob,info.secret,()=>check(safe))
  if(project.name!==info.name)throw Error('Name mismatch.')
  const pool=new Map()
  try{
    await relink(project,keys,files,pool,()=>{},()=>check(safe))
    check(safe)
    if(prior)project.id=prior.id
    const revision=await media.persist(project,prior?.revision??null,pool,safe)
    check(live)
    links.set(info.source,{id:project.id,revision})
    return prior?'Updated the synced copy in Library.':'Saved an editable copy in Library.'
  }finally{
    for(const key of pool.keys())media.dispose(key,pool)
  }
}
