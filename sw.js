// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='db5ad4bd4505e291f3de'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['index.html','manifest.webmanifest','studio.css','studio.js','browse.css','library.css','editor.css','output.css','library.js','browse.js','stories.jpg','controls.js','migration.js','updates.js','media.js','webm.js','timeline.js','save.js','backup.js','transfer.js','enhance.js','sample.jpg','small.png','icon.png','catalog.js','layouts.js','presets.js','saved-layouts.js','auto-captions.js','encode.js','export-options.js','flow.js','gif.js','movie.js','project-files.js','retouch.js']
const integrity={"auto-captions.js":"sha256-ujE3xb4bTbiPXfv3emQGE3GJfGGBPkvvs7W8+fl38Ag=","backup.js":"sha256-QuzIlrNxXOTdygdZtSpeHW0HpHdBYl4yIAN9OTxCyIk=","browse.css":"sha256-+TVGk6EFba1owjONiF/lfiDoJ6MyP8SRKr1czNvQ9N8=","browse.js":"sha256-thV2LVPEhXMjTU/lfCeGKbUGLfQOw5DrzSACuDOqD3w=","catalog.js":"sha256-ShRVDzpro+UWCWzOQrW9vLDeB8T3jd7jWr6gA/wNGn0=","controls.js":"sha256-Knj3n4kPIos092S04iCgKTxxHn/l6xAdpR/6B7bTGwY=","editor.css":"sha256-fQOYw5EGzNtEKw76306DdwQnS1itFsg9To7CGNoI1Wc=","encode.js":"sha256-K9+e3Y96pRMD95ovvQL/XHF2lsk7ZnzLCn3ItoI4J2Q=","enhance.js":"sha256-AfwqCgAqv2d83sVPdTlIdvaBLqS+Qv3F7CU6RSVloj8=","export-options.js":"sha256-AU5DvZXYXsOM9+PSTdfoaF4TM9m+RXsNYN5+kyimGBY=","flow.js":"sha256-V0dpCRu1LqgYsfoe+00zwlPJHT3QusXQAQuOBMJueb4=","gif.js":"sha256-nSs79qtbVlGw0C221TAi3CWZFaLEBBRxSRURP3ns/NE=","icon.png":"sha256-qjcIZfCM4ahx0RAhI+FVosp1SXIm1fFq5GXqeOp4O9c=","index.html":"sha256-PSFNERDN5WUPYzVcUCcLWrSD0NLePssQHLlby/or76c=","layouts.js":"sha256-qnwAnDJY9X6545Dvru5yYJxJEE2is2aR8BoIYrxVqcE=","library.css":"sha256-g+MLSGt3snXxz4Sy71a/0dh9rIbhxtQfMaAWQ6qelG8=","library.js":"sha256-KtfDEdLjglnqlWesJLJVaKW0xYHV1a6JD7UZaayFcV0=","manifest.webmanifest":"sha256-1YmTy4NLigC8hTrWr3gL5PyX6ykPRlLM+s44BSh3kgQ=","media.js":"sha256-vgw9AH3ijdZMeBwYdr2HRm9Y+liF8+ji6P99H9hQxzs=","migration.js":"sha256-zl/0EJa4/u96XO1SxTlgqehTCMn39TwI+0hcxwDRbXg=","movie.js":"sha256-PLtzp89iUbaGkbtm4NE3HMYv4Lo2k1C3J6Gd+1OpZHY=","output.css":"sha256-lRpehRYjUfZzo9XV8qlmStmE9RmAYvvXXmlIR+h6alA=","presets.js":"sha256-71x7pIzAcQayzz55FPDGb/sGX5hHMHcOL3yWm7OVUE4=","project-files.js":"sha256-vZCzrrR7ISmY8TyvEqdgcrLMm7jxmnj1dLg+eCvVTM8=","retouch.js":"sha256-sEnflsHUNl1sGjB4mLGW/f6ePyAdUBebEnXa5eQpG5g=","sample.jpg":"sha256-FStr3wJtc/yUbUvsf6gPoatUzAXxOXUDdRvM0SG49Zw=","save.js":"sha256-d3vtlphTQqG3CbFsPg40ekIt8tjEbOOBsVsPq4tP3u8=","saved-layouts.js":"sha256-TIBuejqC7X4cpqWwdY+zX49TiFyYyBssij65HYMMlJQ=","small.png":"sha256-p6T1qZ5YyteQCX4rI3EJketjbFG/wzxa+dcGfPnBnV8=","stories.jpg":"sha256-CP2cPVJw5w9KmbloUnuwt6JVspcyJXwMp2khBnE3sZ0=","studio.css":"sha256-KhixX0nNMkcytoDBEnVlLhGlJqa+ZWWm31w2Nh/0zIQ=","studio.js":"sha256-KK85pxJ3r48nCg2b/89nqII3bbS9QRn2dZwpbKt9hLQ=","timeline.js":"sha256-yydbRm5eQPp3pTX0XTaY0Z/yutlNPAdSncYSgaCRxSU=","transfer.js":"sha256-HPYYh/PLrDHUh3AFjG8kA/HiA5U3xbpAndFib4Q9N4A=","updates.js":"sha256-IN77+bCM2+nitINciDLpKlcntFPPd0QhCYsbfQBKGag=","webm.js":"sha256-aFjV6/oFHFHIXNkxzFM1WvFVV4pdoZt5cbeGyADf81A="}
const urls=new Map(files.map(name=>[new URL(name,base).href,name]))
const request=url=>new Request(url,{cache:'reload',redirect:'error',integrity:integrity[urls.get(url)]})
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const next=await caches.open(cache)
  // Cache only the complete shell. Reject stale files during a rolling deployment.
  await next.addAll([...urls.keys()].map(request))
})()))
function editor(client){
  if(client?.type!=='window')return false
  const url=new URL(client.url)
  return url.origin===base.origin&&(url.pathname===base.pathname||url.pathname===base.pathname+'index.html')
}
// Default to normal activation after all tabs close. Only a single editor
// can request an immediate restart so other projects cannot be interrupted.
self.addEventListener('message',event=>{
  if(event.data?.type!=='update-now'||!editor(event.source)||!event.ports[0])return
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    if(windows.some(client=>editor(client)&&client.id!==event.source.id)){
      event.ports[0].postMessage('other-tabs')
      return
    }
    await self.skipWaiting()
  })())
})
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cache)await caches.delete(name)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const r=event.request,url=new URL(r.url)
  if(r.method!=='GET'||url.origin!==base.origin)return
  if(url.pathname===base.pathname)url.pathname+='index.html'
  url.search=''
  url.hash=''
  if(!urls.has(url.href))return
  event.respondWith(caches.open(cache).then(c=>c.match(url.href)).then(response=>response||fetch(request(url.href))))
})
