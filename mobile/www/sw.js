// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='003a71f1625384713208'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['index.html','manifest.webmanifest','studio.css','diagnostics.js','studio.js','browse.css','hero.css','hero.js','winter.webp','scenes.webp','editions.js','profile.css','profile.js','photo-mode.css','photo-mode.js','library.css','editor.css','output.css','library.js','browse.js','stories.jpg','controls.js','migration.js','updates.js','media.js','webm.js','timeline.js','save.js','backup.js','transfer.js','enhance.js','sample.jpg','small.png','icon.png','catalog.js','layouts.js','presets.js','saved-layouts.js','auto-captions.js','encode.js','export-options.js','flow.js','gif.js','movie.js','project-files.js','retouch.js']
const integrity={"auto-captions.js":"sha256-ujE3xb4bTbiPXfv3emQGE3GJfGGBPkvvs7W8+fl38Ag=","backup.js":"sha256-EZ+q/W/0n8SdgnCLT/wlAaZ4uIa9esjJR05j+xv/HYU=","browse.css":"sha256-R7I8OI1x6YFl0VomRyGo6TM4qBIARHpvJqgjVrINPF4=","browse.js":"sha256-XIfFohNVa9bGGtkMNlC4PygNegzb2+w1ruK1mlLN4b4=","catalog.js":"sha256-ShRVDzpro+UWCWzOQrW9vLDeB8T3jd7jWr6gA/wNGn0=","controls.js":"sha256-Knj3n4kPIos092S04iCgKTxxHn/l6xAdpR/6B7bTGwY=","diagnostics.js":"sha256-VKR3Lb4zDkggFr0eBAFIoFrZS/sBYrWnuAEwueYs7cI=","editions.js":"sha256-/wIZxTxjVq92Q3wofRoZFfQ2mxVspW3JIIA5TRGF2Ng=","editor.css":"sha256-jY2CIKHmuzo+wrLqmmLVMf/dy+xCf0fNB9whLcUmq2A=","encode.js":"sha256-K9+e3Y96pRMD95ovvQL/XHF2lsk7ZnzLCn3ItoI4J2Q=","enhance.js":"sha256-AfwqCgAqv2d83sVPdTlIdvaBLqS+Qv3F7CU6RSVloj8=","export-options.js":"sha256-AU5DvZXYXsOM9+PSTdfoaF4TM9m+RXsNYN5+kyimGBY=","flow.js":"sha256-V0dpCRu1LqgYsfoe+00zwlPJHT3QusXQAQuOBMJueb4=","gif.js":"sha256-nSs79qtbVlGw0C221TAi3CWZFaLEBBRxSRURP3ns/NE=","hero.css":"sha256-ZnPJNeSnOSwavwUJ3LlhR+1x/3LsUr7sEq+dbQsyCKI=","hero.js":"sha256-Cbpa4cXqegPClEka2nxXDXRN83HsFRU3j/WOEdzFprI=","icon.png":"sha256-qjcIZfCM4ahx0RAhI+FVosp1SXIm1fFq5GXqeOp4O9c=","index.html":"sha256-eril0EZsBiybOkLlvIaJIHUy7iR+aOFBJ+1Z27LIJw4=","layouts.js":"sha256-qnwAnDJY9X6545Dvru5yYJxJEE2is2aR8BoIYrxVqcE=","library.css":"sha256-g+MLSGt3snXxz4Sy71a/0dh9rIbhxtQfMaAWQ6qelG8=","library.js":"sha256-1EiZFjuJ+mWBxyokr//LYawkinjTTNl44yqlhT1SgFI=","manifest.webmanifest":"sha256-1YmTy4NLigC8hTrWr3gL5PyX6ykPRlLM+s44BSh3kgQ=","media.js":"sha256-wCKPhnQUuC3W4bBLsEZP96SNDsyCifeLepl8b1MaiSw=","migration.js":"sha256-zl/0EJa4/u96XO1SxTlgqehTCMn39TwI+0hcxwDRbXg=","movie.js":"sha256-PLtzp89iUbaGkbtm4NE3HMYv4Lo2k1C3J6Gd+1OpZHY=","output.css":"sha256-lRpehRYjUfZzo9XV8qlmStmE9RmAYvvXXmlIR+h6alA=","photo-mode.css":"sha256-54/advHsg6Ib6SY+NJ2Bm9rG0a9UutHY3xxYQ0hI0Ro=","photo-mode.js":"sha256-HMw+uk3wye5pTbrVEXdUu0QauyQBjZFgXzZXImpe0gE=","presets.js":"sha256-oiewLikmfXUtxcHx2xvdF6YNyUGmqmO5mhut4brmmOE=","profile.css":"sha256-pDXcYtZmrLeyYHCp74aKcCoBasK0SjqrYG1jLGPmM3U=","profile.js":"sha256-gyhlMcL0zbB0fdjJLEuRnRulbRlW9dYve11EdOrlk4s=","project-files.js":"sha256-vZCzrrR7ISmY8TyvEqdgcrLMm7jxmnj1dLg+eCvVTM8=","retouch.js":"sha256-ciT1gIe59t8aozgnmOX7vQrEFEu+samXZTu7I3NxI5Q=","sample.jpg":"sha256-FStr3wJtc/yUbUvsf6gPoatUzAXxOXUDdRvM0SG49Zw=","save.js":"sha256-KUzWdh7Ya9urwTCvVBZMdqhqTwipEhzdDeBTmOMw3Xc=","saved-layouts.js":"sha256-TIBuejqC7X4cpqWwdY+zX49TiFyYyBssij65HYMMlJQ=","scenes.webp":"sha256-Zn+bSU7lzBiVgXd3wuZAH7uSuY4D3gkrb5Q53XHeiPU=","small.png":"sha256-p6T1qZ5YyteQCX4rI3EJketjbFG/wzxa+dcGfPnBnV8=","stories.jpg":"sha256-CP2cPVJw5w9KmbloUnuwt6JVspcyJXwMp2khBnE3sZ0=","studio.css":"sha256-CatKXfpgoIP5t8/hsrfltDD0EEe8DZDPEZQCsb6n818=","studio.js":"sha256-AGjuJ1RqhOuzWO0cycWjqGx8/3KIhl+lWz5hsn7ZGxc=","timeline.js":"sha256-Fsg2NzQpQd+i8nttgzLneSo/rzoq1bxLzW1C9hLb+Qc=","transfer.js":"sha256-zY+46BY9GIpxdSLzYn0OcIR+d6dXIkXn/lm4b3bksas=","updates.js":"sha256-kgziMxVeGEzCkWVrqMkPqPTA6kC9VGHhQWJOAyK9Afs=","webm.js":"sha256-aFjV6/oFHFHIXNkxzFM1WvFVV4pdoZt5cbeGyADf81A=","winter.webp":"sha256-yxPKNx6Uk8ZBvIME9ocZvi5gtAGKW4lp5Z3AUA4a/Y0="}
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
