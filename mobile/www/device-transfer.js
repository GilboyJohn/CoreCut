// SPDX-License-Identifier: AGPL-3.0-or-later
// One transfer in either direction. A receiver never allocates an announced
// size, never writes a remote path and never accepts unsolicited chunks.
const block=16384
const maxFileBytes=128*1024*1024
// Only project backups carry the extra encrypted envelope.
export const maxBytes=maxFileBytes+4096
const limit=512*1024
const suffixes={'video/mp4':'mp4','video/webm':'webm','image/png':'png','image/jpeg':'jpg',
  'image/gif':'gif','image/webp':'webp','audio/mpeg':'mp3','audio/wav':'wav','audio/mp4':'m4a'}
const validId=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v)
const guard=ok=>{if(!ok)throw Error('Unexpected transfer.')}
const clean=name=>name.replace(/[\x00-\x1f\x7f-\x9f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,80)
export function describe(info){
  guard(info&&validId(info.id)&&typeof info.name==='string'&&info.name.length<=120&&clean(info.name))
  guard(Number.isSafeInteger(info.size)&&info.size>0&&info.size<=maxBytes)
  const {id,size,type}=info
  const name=clean(info.name)
  if(type==='draft'){
    guard(validId(info.source)&&validId(info.secret)&&validId(info.revision))
    guard(!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(info.name))
    return {id,size,type,name:info.name,source:info.source,revision:info.revision,secret:info.secret}
  }
  guard(size<=maxFileBytes&&typeof type==='string'&&Object.hasOwn(suffixes,type))
  return {id,size,type,name:'CoreCut-'+clean(name.replace(/\.[^.]*$/,'')).replaceAll('.','-')+'.'+suffixes[type]}
}

export function fileItem(file){
  const type=['audio/x-wav','audio/wave'].includes(file.type)?'audio/wav':
    file.type==='audio/x-m4a'?'audio/mp4':file.type
  if(!Object.hasOwn(suffixes,type))throw Error('Choose MP4, WebM, JPG, PNG, GIF, WebP, M4A, WAV or MP3.')
  if(!file.size||file.size>maxFileBytes)throw Error('Choose a nonempty file up to 128 MiB.')
  return {blob:file,info:{name:file.name,type}}
}

export async function checkFormat(blob,type){
  const b=new Uint8Array(await blob.slice(0,16).arrayBuffer())
  const tag=String.fromCharCode(...b)
  guard(b.length>=12)
  switch(type){
    case 'video/mp4':case 'audio/mp4':return guard(tag.slice(4,8)==='ftyp')
    case 'video/webm':return guard(tag.startsWith('\x1a\x45\xdf\xa3'))
    case 'image/png':return guard(tag.startsWith('\x89PNG\r\n\x1a\n'))
    case 'image/jpeg':return guard(tag.startsWith('\xff\xd8\xff'))
    case 'image/gif':return guard(/^GIF8[79]a/.test(tag))
    case 'image/webp':return guard(tag.startsWith('RIFF')&&tag.slice(8,12)==='WEBP')
    case 'audio/mpeg':return guard(tag.startsWith('ID3')||b[0]===255&&(b[1]&224)===224)
    case 'audio/wav':return guard(tag.startsWith('RIFF')&&tag.slice(8,12)==='WAVE')
    default:throw Error('Unsupported file.')
  }
}

export function transfers(channel,{offer,receive,progress,idle,stop}){
  let job,timeout,ended=false
  channel.bufferedAmountLowThreshold=limit/2
  function clear(){
    clearTimeout(timeout)
    job=null
    channel.onbufferedamountlow=null
  }
  function close(){
    ended=true
    channel.onmessage=null
    clear()
  }
  function fail(){
    if(ended)return
    close()
    stop('Transfer interrupted. Check the receiving device before retrying.')
  }
  function watch(){
    clearTimeout(timeout)
    timeout=setTimeout(fail,120000)
  }
  function tell(op,id,extra={}){
    channel.send(JSON.stringify({op,id,...extra}))
    watch()
  }
  function reset(ok,detail){
    const info=job.info,sent=job.out
    clear()
    idle({info,sent,ok,detail})
  }
  function advance(task){
    const percent=Math.floor(100*task.offset/task.info.size)
    if(task.percent!==percent){task.percent=percent;progress(task.out,percent)}
    watch()
  }
  async function pump(task){
    if(job!==task||task.pumping)return
    task.pumping=true
    try{
      while(task.offset<task.info.size){
        if(channel.bufferedAmount>limit){
          channel.onbufferedamountlow=()=>pump(task)
          return
        }
        channel.onbufferedamountlow=null
        const chunk=await task.blob.slice(task.offset,task.offset+block).arrayBuffer()
        if(job!==task)return
        guard(chunk.byteLength>0)
        channel.send(chunk)
        task.offset+=chunk.byteLength
        advance(task)
      }
      task.state='ack'
      tell('finish',task.info.id)
    }catch{fail()}finally{task.pumping=false}
  }
  function respond(task,accepted){
    if(task!==job||task.state!=='ask')return
    try{
      task.state='receive'
      tell(accepted?'ready':'decline',task.info.id)
      if(!accepted)reset(false,'Declined.')
      else advance(task)
    }catch{fail()}
  }
  async function commit(task){
    task.state='save'
    const {id,type}=task.info
    const blob=new Blob(task.parts,{type:type==='draft'?'application/octet-stream':type})
    task.parts=[]
    const live=()=>job===task&&!ended
    let outcome
    try{
      if(type!=='draft')await checkFormat(blob,type)
      if(live())outcome=await receive(task.info,blob,live)
    }catch{
      if(!live())return
      tell('failed',id)
      reset(false,'Could not store this transfer. Check space, media and open drafts.')
      return
    }
    if(!live())return
    tell('done',id)
    reset(true,outcome)
  }
  channel.onmessage=({data})=>{
    try{
      if(data instanceof ArrayBuffer){
        guard(job?.state==='receive'&&data.byteLength===Math.min(block,job.info.size-job.offset)&&data.byteLength)
        job.parts.push(data)
        job.offset+=data.byteLength
        advance(job)
        return
      }
      guard(typeof data==='string'&&data.length<=1536)
      const packet=JSON.parse(data)
      const {op,id}=packet
      guard(validId(id))
      if(op==='offer'){
        if(job){channel.send(JSON.stringify({op:'busy',id}));return}
        const info=describe(packet)
        const task=job={info,state:'ask',out:false,offset:0,parts:[]}
        watch()
        offer(info,accept=>respond(task,accept))
        return
      }
      guard(job?.info.id===id)
      if(job.state==='wait'){
        if(op==='busy'||op==='decline')return reset(false,op==='busy'?'Both devices sent at once. Retry one at a time.':'Declined on the other device.')
        guard(op==='ready')
        job.state='send'
        pump(job)
      }else if(job.state==='receive'){
        guard(op==='finish'&&job.offset===job.info.size)
        commit(job).catch(fail)
      }else{
        guard(job.state==='ack'&&(op==='done'||op==='failed'))
        reset(op==='done',op==='done'?(job.info.type==='draft'?'Saved on the other device.':'Received. Save the file on the other device.'):'The other device could not save this update.')
      }
    }catch{fail()}
  }
  return {
    busy:()=>!!job,
    close,
    send({blob,info}){
      if(ended||job||channel.readyState!=='open')throw Error('Finish the current transfer or reconnect.')
      const packet={...info,id:crypto.randomUUID(),size:blob.size}
      describe(packet)
      job={info:packet,blob,state:'wait',out:true,offset:0}
      try{tell('offer',packet.id,packet);return true}catch{fail();return false}
    },
  }
}
