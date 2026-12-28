// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='ea56ca25ea6d8ea0e9dd'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['index.html','manifest.webmanifest','studio.css','studio.js','browse.css','library.css','editor.css','output.css','library.js','browse.js','stories.jpg','controls.js','migration.js','updates.js','media.js','webm.js','timeline.js','save.js','backup.js','transfer.js','enhance.js','sample.jpg','small.png','icon.png']
const integrity={"backup.js":"sha256-hAqw4VV8nCOWW7Vxu7sOxKyVfmOU0SokEuwkJP1RmpE=","browse.css":"sha256-QO1xR9x34a6nRmR+Bqo/rBbG0yKULJE+czUTxGl677k=","browse.js":"sha256-HmWo/JUoJxpLhcc8hYubX35UCtIbymUor1zm/CZUca0=","controls.js":"sha256-JNoeyuJ9x3W11YY447ylgF0Xz8jDl0AW0nQfrHBaNRo=","editor.css":"sha256-oCqgmsALyetKbMtzEfYZAdcyGGr5svdJ2W4DeSs+4jg=","enhance.js":"sha256-AfwqCgAqv2d83sVPdTlIdvaBLqS+Qv3F7CU6RSVloj8=","icon.png":"sha256-qjcIZfCM4ahx0RAhI+FVosp1SXIm1fFq5GXqeOp4O9c=","index.html":"sha256-MTPbKIgCFaGRmCISJD2Ub+XwazCbp0NHKc+XXPTbwdI=","library.css":"sha256-g+MLSGt3snXxz4Sy71a/0dh9rIbhxtQfMaAWQ6qelG8=","library.js":"sha256-KtfDEdLjglnqlWesJLJVaKW0xYHV1a6JD7UZaayFcV0=","manifest.webmanifest":"sha256-1YmTy4NLigC8hTrWr3gL5PyX6ykPRlLM+s44BSh3kgQ=","media.js":"sha256-y37+MI0DiylHcPFo2B0875G4V2/SAzzuzT7FCG8LdjI=","migration.js":"sha256-zl/0EJa4/u96XO1SxTlgqehTCMn39TwI+0hcxwDRbXg=","output.css":"sha256-5e/L+uDch/OK2/YDrkjD0UgEzZO6V9aDZJ5tQ7Gj8js=","sample.jpg":"sha256-FStr3wJtc/yUbUvsf6gPoatUzAXxOXUDdRvM0SG49Zw=","save.js":"sha256-DEX6h1oevuGdLKKe2ASob8FKmoJTg3C/VGa+i0iFkA8=","small.png":"sha256-p6T1qZ5YyteQCX4rI3EJketjbFG/wzxa+dcGfPnBnV8=","stories.jpg":"sha256-CP2cPVJw5w9KmbloUnuwt6JVspcyJXwMp2khBnE3sZ0=","studio.css":"sha256-G7DJ6buk0PcGPSTMRhB/PB/hGmtgIAW2zrK0o9CFbQI=","studio.js":"sha256-5bzdBw8xK3LLdv+oEswvj7wj8uIIs4Q63XtFgN3w7VA=","timeline.js":"sha256-ZiTxh58zEhtZoEacEXCbxAt27mhRkddFmJ9JRKpr+ks=","transfer.js":"sha256-/Y8vuZ49R5woYbc/IHIJPpZ64/CuDbb75/VLKsSe0EM=","updates.js":"sha256-IN77+bCM2+nitINciDLpKlcntFPPd0QhCYsbfQBKGag=","webm.js":"sha256-b84hj82KYomvyW+ARJ0pK/sgnSzH4aAg5cXfTk+SLgk="}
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
