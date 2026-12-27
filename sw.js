// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='8e29b10d1820ec4ad67c'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['index.html','manifest.webmanifest','studio.css','studio.js','controls.js','updates.js','media.js','webm.js','timeline.js','save.js','sample.jpg','small.png','icon.png']
const integrity={"controls.js":"sha256-VntlWR4BvbiIXylg4PwzOqVFtTapP2Tp0vr9/4QE66c=","icon.png":"sha256-qjcIZfCM4ahx0RAhI+FVosp1SXIm1fFq5GXqeOp4O9c=","index.html":"sha256-XmLxmT7I7ox9IU2xTIxkQCYqV5CHdi1+Twfgd4QF+Dc=","manifest.webmanifest":"sha256-LsCp6sURL32RvmX80OFG07x9lL5JRUmbLKwvy/NrjQg=","media.js":"sha256-sHzSy1Zf4TYiior8+O2aryE2PI80FQyGmncpdGJmclY=","sample.jpg":"sha256-FStr3wJtc/yUbUvsf6gPoatUzAXxOXUDdRvM0SG49Zw=","save.js":"sha256-BKHTJysLC3RcdFu9lMknXJhWdB4fyjteKClC9T3MAlM=","small.png":"sha256-p6T1qZ5YyteQCX4rI3EJketjbFG/wzxa+dcGfPnBnV8=","studio.css":"sha256-4g/IilZS1OpTvU+fLeILDujGaL5c5PCPRkIVp0mT7dg=","studio.js":"sha256-CVuR6e1h3lsO8Uw0e4xq3ultr7GWCQU6xsGmUgBRmsY=","timeline.js":"sha256-KstzjT++mmErE/+I1OU4cBR/8/75akXFl5afMK57baw=","updates.js":"sha256-sF3XCRBaoCOEzK+wI0ySt/UAKgnQ+sDwGZIsBUAbjCI=","webm.js":"sha256-I2mxSX/T36p4OXhGZ7+g0gJWa8PSoa32YWomIVswCMU="}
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
