// SPDX-License-Identifier: AGPL-3.0-or-later
// Never serialize exceptions, stack traces, file names, URLs or editor state.
// A constant error code is the only information accepted from the caller.
export const categories=Object.freeze({
  STARTUP:'Starting CoreCut', RUNTIME:'Editor error', RESOURCE:'Loading app files',
  IMPORT:'Importing media', PLAYBACK:'Playing a preview', EXPORT:'Exporting a video or image',
  SAVE:'Saving changes', STORAGE:'Reading local storage', BACKUP:'Creating a backup',
  RESTORE:'Restoring a backup', CAPTIONS:'Generating captions', UPDATE:'Updating CoreCut'
})
const known=code=>typeof code==='string'&&Object.hasOwn(categories,code)
const lifetime=14*86400000
const maxCount=999
const valid=(item,now)=>known(item?.code)&&Number.isSafeInteger(item.at)&&item.at<=now&&
  item.at>now-lifetime&&Number.isInteger(item.count)&&item.count>0&&item.count<=maxCount

// Bounded to one group per action. Malformed and unknown entries never reach the UI.
export function createLog(storage,key,clock=Date.now){
  let memory=[],temporary=false
  function recent(){
    const now=clock()
    let rows=memory,raw=null
    if(!temporary){
      try{
        raw=storage().getItem(key)
        rows=raw&&raw.length<=4096?JSON.parse(raw):[]
      }catch(error){
        if(error instanceof SyntaxError)rows=[]
        else temporary=true
      }
    }
    const groups=new Map()
    if(Array.isArray(rows))for(const item of rows){
      if(!valid(item,now))continue
      const {code,at,count}=item
      if(!groups.has(code)||groups.get(code).at<at)groups.set(code,{code,at,count})
    }
    memory=[...groups.values()].sort((a,b)=>b.at-a.at)
    if(raw!==null&&!temporary&&raw!==JSON.stringify(memory))write(memory)
    return memory.map(row=>({...row}))
  }
  function write(rows){
    memory=rows
    if(temporary)return
    try{storage().setItem(key,JSON.stringify(rows))}
    catch{temporary=true}
  }
  function record(code){
    if(!known(code))return
    const rows=recent()
    const count=rows.find(item=>item.code===code)?.count||0
    write([{code,at:clock(),count:Math.min(maxCount,count+1)},...rows.filter(item=>item.code!==code)])
  }
  function clear(){
    memory=[]
    try{storage().removeItem(key);temporary=false;return true}
    catch{temporary=true;return false}
  }
  return {recent,record,clear,temporary:()=>temporary}
}

export function issueDraft(code,version,android){
  if(!known(code)||typeof version!=='string'||!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version))return
  const platform=android?'Android':'Web'
  const title='[CoreCut error] '+code+' on '+platform+' '+version
  const body='CoreCut Mobile '+version+'\nPlatform: '+platform+'\nError code: '+code+
    '\n\nWhat happened just before this error?\n\nPlease leave out personal details, media and file paths.'
  const url=android?'https://appassets.androidplatform.net/report/'+code:
    'https://github.com/GilboyJohn/CoreCut/issues/new?'+new URLSearchParams({title,body})
  return {title,body,url}
}

const browser=typeof window!=='undefined'&&typeof window.addEventListener==='function'&&!!window.location?.href
const scope=browser?new URL('./',window.location.href).pathname:'/'
export const log=createLog(()=>window.localStorage,'corecut-errors:'+scope)
export const recordFailure=(code,error)=>{
  if(error?.name!=='AbortError')log.record(code)
}
let ready=false
export function started(){ready=true}
if(browser){
  window.addEventListener('error',event=>{
    if(event.target===window)log.record(ready?'RUNTIME':'STARTUP')
    else if(['SCRIPT','LINK'].includes(event.target?.tagName))log.record('RESOURCE')
  },true)
  window.addEventListener('unhandledrejection',event=>recordFailure(ready?'RUNTIME':'STARTUP',event.reason))
  // Forget expired groups at launch. Do not touch unrelated browser data.
  log.recent()
}
