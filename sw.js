// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='22fe178c192a4aadc7bf'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['index.html','manifest.webmanifest','studio.css','studio.js','controls.js','media.js','webm.js','timeline.js','save.js','sample.jpg','small.png','icon.png']
const urls=new Set(files.map(name=>new URL(name,base).href))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const next=await caches.open(cache)
  await next.addAll([...urls].map(url=>new Request(url,{cache:'reload'})))
})()))
// Leave an existing editor on its original revision until all tabs close.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cache)await caches.delete(name)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const r=event.request,url=new URL(r.url)
  if(r.method!=='GET'||url.origin!==base.origin)return
  if(url.pathname===base.pathname)url.pathname+='index.html'
  if(!urls.has(url.href))return
  event.respondWith(caches.open(cache).then(c=>c.match(url.href)).then(response=>response||fetch(r)))
})
