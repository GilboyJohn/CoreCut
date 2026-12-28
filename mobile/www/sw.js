// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='53eefa6e9841abac0708'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['index.html','manifest.webmanifest','studio.css','studio.js','browse.css','library.css','editor.css','output.css','library.js','browse.js','stories.jpg','controls.js','migration.js','updates.js','media.js','webm.js','timeline.js','save.js','sample.jpg','small.png','icon.png']
const integrity={"browse.css":"sha256-3He0ANKr3Ie/TBD+QDexB5ReQdTUPTox9tSEX9g9LF0=","browse.js":"sha256-7MoPAPMKYph4du5+EKPakHbub+r/ytVRuma2pstpzoU=","controls.js":"sha256-GQabi7mnZ1jcubVSFFSJwItH+4DFU7qWoUzLtibI3tA=","editor.css":"sha256-mHRc3P9fMrdQtSY9VOqbJiYvIMXSE2+VOI2WeWkKNOs=","icon.png":"sha256-qjcIZfCM4ahx0RAhI+FVosp1SXIm1fFq5GXqeOp4O9c=","index.html":"sha256-ok5FLk/KxImdmgUcel3JvghKTKVDhw4cCOgcm40uF80=","library.css":"sha256-g+MLSGt3snXxz4Sy71a/0dh9rIbhxtQfMaAWQ6qelG8=","library.js":"sha256-lnkQ7O0SbkDEWMhccYf+K+Po25qsqYsYG5MvJm1UruA=","manifest.webmanifest":"sha256-CBf90BImrL8Z/LCrucHwn5ktdAT464HoNiGbay6N33E=","media.js":"sha256-H09tgdtuYVmTZyYMjRjOuR5qHphVCP6RTSrPH2lCr14=","migration.js":"sha256-RujILxNOTvDyN1dIf7R4MXbYeCpBbiVzdmZooJ7OFTE=","output.css":"sha256-A/6PfW5G67XQ1w/Cs9DR5e6WjInj1NRaSs7YPyrYJ98=","sample.jpg":"sha256-FStr3wJtc/yUbUvsf6gPoatUzAXxOXUDdRvM0SG49Zw=","save.js":"sha256-BKHTJysLC3RcdFu9lMknXJhWdB4fyjteKClC9T3MAlM=","small.png":"sha256-p6T1qZ5YyteQCX4rI3EJketjbFG/wzxa+dcGfPnBnV8=","stories.jpg":"sha256-CP2cPVJw5w9KmbloUnuwt6JVspcyJXwMp2khBnE3sZ0=","studio.css":"sha256-5rhcuEjg7Aysbo4S9xF8Afqrl5NeL5h1qoyUh+S8VFc=","studio.js":"sha256-TB7DbPLvyq8MfM4l1CRnVSiMjy95lM7waxwHhBOuGVs=","timeline.js":"sha256-ZiTxh58zEhtZoEacEXCbxAt27mhRkddFmJ9JRKpr+ks=","updates.js":"sha256-IN77+bCM2+nitINciDLpKlcntFPPd0QhCYsbfQBKGag=","webm.js":"sha256-I2mxSX/T36p4OXhGZ7+g0gJWa8PSoa32YWomIVswCMU="}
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
