// SPDX-License-Identifier: AGPL-3.0-or-later
import {shots} from './footage-index.js'

// Rotate all covers before reusing one. The second shot disambiguates up to
// 48 × 47 sequences. Walking the other 47 slots cannot repeat the first shot.
export function takeList(index,count){
  if(!Number.isSafeInteger(index)||index<0||!Number.isInteger(count)||count<1||count>32)throw RangeError('Invalid shot list')
  const first=index%48,pass=Math.floor(index/48)
  return Array.from({length:count},(_,i)=>i===0?first:(first+1+(pass+9+13*(i-1))%47)%48)
}
export const reels=(layout,index)=>({...layout,takes:takeList(index,layout.art.length)})
export const takes=layout=>layout.takes??takeList(0,layout.art.length)

// The hosted editor rewrites each literal asset name to a fingerprinted URL.
const packs=[
  'film-a.bin','film-b.bin','film-c.bin','film-d.bin','film-e.bin',
  'film-f.bin','film-g.bin','film-h.bin','film-i.bin','film-j.bin'
]
const fetching=new Map()
// Eight self-contained silent MP4s per block. The offline worker verifies
// each block. Only files selected for a project enter draft or backup storage.
export async function film(id){
  if(!Number.isInteger(id)||id<0||id>=shots.length)throw RangeError('Unknown shot')
  const group=Math.floor(id/8),start=8*group
  const name=packs[group]
  const size=end=>shots.slice(start,end).reduce((sum,item)=>sum+item[1],0)
  if(!fetching.has(name)){
    const read=fetch(name).then(async response=>{
      if(!response.ok)throw Error('Footage unavailable')
      const data=await response.blob()
      if(data.size!==size(start+8))throw Error('Incomplete footage')
      return data
    }).finally(()=>fetching.delete(name))
    fetching.set(name,read)
  }
  const block=await fetching.get(name)
  const begin=size(id)
  return new File([block.slice(begin,begin+shots[id][1])],shots[id][0]+'.mp4',{type:'video/mp4'})
}

export function videoCapable(){
  return !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"')
}

// Some embedded WebKit builds advertise support while their media
// backend cannot decode a single local MP4. Probe the exact file family.
let readable
async function probe(file){
  const v=document.createElement('video'),url=URL.createObjectURL(file)
  try{
    return await new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),4000)
      const done=result=>{clearTimeout(timer);resolve(result)}
      v.muted=true;v.playsInline=true;v.preload='auto'
      v.onloadeddata=()=>done(v.videoWidth>0&&v.videoHeight>0)
      v.onerror=()=>done(false)
      v.src=url
    })
  }finally{
    v.onloadeddata=v.onerror=null
    v.removeAttribute('src');v.load()
    URL.revokeObjectURL(url)
  }
}
export async function playable(ids){
  if(!videoCapable())return null
  try{
    const first=await film(ids[0])
    if(!await (readable??=probe(first)))return null
    return [first,...await Promise.all(ids.slice(1).map(film))]
  }catch{return null}
}

// Match the named storyboards to their subject. Keep the historical
// street and ferry material together, with separate shots for each beat.
const featured=new Map([
  ['Night train diary',[7,3,29,21]],
  ['Daybreak run',[43,0,6,28,25]],
  ['Night market',[2,40,8]],
  ['Street portraits',[29,21,7,3]],
  ['At the reef',[44,42,38,13,20]],
  ['Campfire journal',[8,6,10,46]],
  ['Snow line',[17,23,41]],
  ['Sun chaser',[28,25,37,45,46]],
  ['Courtyard vows',[4,35,19]],
  ['In good company',[10,18,24,0]],
  ['First recital',[1,47,2,37,46]],
  ['The invitation',[35,41]],
  ['Material study',[40,2,16]],
  ['Plate by plate',[30,36,19,4]],
  ['Uncut proof',[37,42,25,10,9]],
  ['Launch trailer',[45,6,25,16,12,28]],
  ['At the rail',[16,18,6,20]],
  ['Season opener',[6,9,10,43,25]],
  ['Studio session',[21,29,40]],
  ['Sound in motion',[42,36,11,14,13,9]],
  ['Beach roll',[33,27,42,20,38]],
  ['Paw prints',[26,34,11,15]],
  ['Between trains',[3,7,21,29]],
  ['Weekend reset',[27,19,39]]
])

// Avoid repeated covers within each 48-card result page, including search
// results and favorites. Keep the catalog cover when it is available.
export function shotPicker(){
  const used=new Set()
  let page=0
  return t=>{
    if(used.size===48){used.clear();page++}
    const chosen=t.key?null:featured.get(t.name)
    if(chosen?.length===t.art.length&&!used.has(chosen[0])){
      used.add(chosen[0])
      return {...t,takes:chosen}
    }
    let first=t.takes?.[0]??used.size
    while(used.has(first))first=(first+1)%48
    used.add(first)
    return reels(t,first+48*page)
  }
}

// A released tile must never resurrect its video after an asynchronous read.
// Leave the matching poster visible until the first decoded frame is ready.
export function playTake(target,id,{loop=false,rate=1,decoded=null}={}){
  let disposed=false,url,video
  const stop=()=>{
    if(disposed)return
    disposed=true
    if(video){
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
    if(url)URL.revokeObjectURL(url)
  }
  if(!videoCapable())return stop
  film(id).then(async file=>{
    if(disposed||!target.isConnected||document.hidden||!target.getClientRects().length)return
    video=document.createElement('video')
    video.muted=true;video.playsInline=true;video.loop=loop;video.tabIndex=-1
    video.width=384;video.height=288;video.className='field-shot'
    video.setAttribute('aria-hidden','true')
    video.onplaying=()=>{if(!disposed){video.classList.add('playing');decoded?.(video)}}
    video.onerror=stop
    video.src=url=URL.createObjectURL(file)
    if(!decoded)target.append(video)
    video.playbackRate=rate
    await video.play()
  }).catch(stop)
  return stop
}
