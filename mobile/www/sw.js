// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='2ae68c33f878a9f939cb'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['index.html','manifest.webmanifest','studio.css','studio.js','browse.css','library.css','editor.css','output.css','library.js','browse.js','stories.jpg','controls.js','migration.js','updates.js','media.js','webm.js','timeline.js','save.js','backup.js','transfer.js','enhance.js','sample.jpg','small.png','icon.png','catalog.js','layouts.js','presets.js','saved-layouts.js']
const integrity={"backup.js":"sha256-swYD4BEkIVpJo9Kl/TBcuOf3gzRIZfeUjcaUujrBrpI=","browse.css":"sha256-9FDcaGrnLDEpw+yaBZKxu0KO5CEDaq53J86Qxld7JrI=","browse.js":"sha256-pwJ5DFbsLB5ppvm7KjbsFSavdRx11U3VvZ/0VcFP7e8=","catalog.js":"sha256-qJbNQo3UNYYc6rj6CxBsc93vSo+wyLbIpJ7trFqGO80=","controls.js":"sha256-JNoeyuJ9x3W11YY447ylgF0Xz8jDl0AW0nQfrHBaNRo=","editor.css":"sha256-NaMMYnfTXEJ0sY8mmz4STj64S2/h3S+zjxotXqrw7KY=","enhance.js":"sha256-AfwqCgAqv2d83sVPdTlIdvaBLqS+Qv3F7CU6RSVloj8=","icon.png":"sha256-qjcIZfCM4ahx0RAhI+FVosp1SXIm1fFq5GXqeOp4O9c=","index.html":"sha256-P2dODAUO6vSw/M/7JGpxgc+N+joX0fD9P0Zcuc44VGI=","layouts.js":"sha256-qnwAnDJY9X6545Dvru5yYJxJEE2is2aR8BoIYrxVqcE=","library.css":"sha256-g+MLSGt3snXxz4Sy71a/0dh9rIbhxtQfMaAWQ6qelG8=","library.js":"sha256-KtfDEdLjglnqlWesJLJVaKW0xYHV1a6JD7UZaayFcV0=","manifest.webmanifest":"sha256-1YmTy4NLigC8hTrWr3gL5PyX6ykPRlLM+s44BSh3kgQ=","media.js":"sha256-lcr1AYz0poXrzUAhIlm7qkVqPSwGdVWGXEkzv3y1cxs=","migration.js":"sha256-zl/0EJa4/u96XO1SxTlgqehTCMn39TwI+0hcxwDRbXg=","output.css":"sha256-5e/L+uDch/OK2/YDrkjD0UgEzZO6V9aDZJ5tQ7Gj8js=","presets.js":"sha256-71x7pIzAcQayzz55FPDGb/sGX5hHMHcOL3yWm7OVUE4=","sample.jpg":"sha256-FStr3wJtc/yUbUvsf6gPoatUzAXxOXUDdRvM0SG49Zw=","save.js":"sha256-DEX6h1oevuGdLKKe2ASob8FKmoJTg3C/VGa+i0iFkA8=","saved-layouts.js":"sha256-TIBuejqC7X4cpqWwdY+zX49TiFyYyBssij65HYMMlJQ=","small.png":"sha256-p6T1qZ5YyteQCX4rI3EJketjbFG/wzxa+dcGfPnBnV8=","stories.jpg":"sha256-CP2cPVJw5w9KmbloUnuwt6JVspcyJXwMp2khBnE3sZ0=","studio.css":"sha256-KhixX0nNMkcytoDBEnVlLhGlJqa+ZWWm31w2Nh/0zIQ=","studio.js":"sha256-DOD+YLb7RDiNxyauxnJTXBzaXCmZ4rmW5ZUAmASOTNs=","timeline.js":"sha256-3wQGWwlIYG1Q2dpxycojvx5Uh3A0vsZ5PqvKnFT7ecw=","transfer.js":"sha256-HPYYh/PLrDHUh3AFjG8kA/HiA5U3xbpAndFib4Q9N4A=","updates.js":"sha256-IN77+bCM2+nitINciDLpKlcntFPPd0QhCYsbfQBKGag=","webm.js":"sha256-b84hj82KYomvyW+ARJ0pK/sgnSzH4aAg5cXfTk+SLgk="}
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
