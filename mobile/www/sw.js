// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='8b61bbea74d7fe32ac8f'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['web-cues.js','workbench.js','workbench.css','index.html','manifest.webmanifest','studio.css','diagnostics.js','studio.js','browse.css','hero.css','hero.js','winter.webp','scenes.webp','editions.js','profile.css','profile.js','photo-mode.css','photo-mode.js','library.css','editor.css','output.css','library.js','browse.js','stories.jpg','controls.js','migration.js','updates.js','media.js','webm.js','timeline.js','save.js','backup.js','transfer.js','enhance.js','sample.jpg','small.png','icon.png','catalog.js','layouts.js','presets.js','saved-layouts.js','auto-captions.js','encode.js','export-options.js','flow.js','gif.js','movie.js','project-files.js','retouch.js','caption-timing.js','media-picker.css','media-picker.js','orbit.js','photo-viewport.js','workflow.css','looks-shelf.js','soundtrack-browser.css','soundtrack-browser.js','sound-shelf.js','sound-bank.js','motion-palette.js','soundtrack-pcm.js','portrait.js']
const integrity={"auto-captions.js":"sha256-ujE3xb4bTbiPXfv3emQGE3GJfGGBPkvvs7W8+fl38Ag=","backup.js":"sha256-cOWIRksca8R3ED4coa2tmrmKCa3iqtlhHvUOPU6PSIw=","browse.css":"sha256-tgYULsZOaCLVKlPmkb28xiWOReXZIdf7kEOBQP8sPzc=","browse.js":"sha256-Z/h3j1X4vEpadpMAxg9UsTPUBDQs1H3Wq1xRZCrfiJE=","caption-timing.js":"sha256-GoAKrXe0bRmDnQ5ST39rpbRbqbcvp1FYK/f+XHCLW+k=","catalog.js":"sha256-TOS6/RIDVjUGs7DwAgfFlNZibIx1aycsE2ZEF5R9ycI=","controls.js":"sha256-Ush7xOp7ry7diaoGighAUCT/OhhKUy/DJlnjj9m3y/Q=","diagnostics.js":"sha256-VKR3Lb4zDkggFr0eBAFIoFrZS/sBYrWnuAEwueYs7cI=","editions.js":"sha256-/wIZxTxjVq92Q3wofRoZFfQ2mxVspW3JIIA5TRGF2Ng=","editor.css":"sha256-CciL+EqmcjzctBE3hZ8TTxX2sPIeLP57Q/b525dOry0=","encode.js":"sha256-ITQGLaAp4LlX34N32D8/UhGoL5KY1cn6IXurH6IVYOw=","enhance.js":"sha256-AfwqCgAqv2d83sVPdTlIdvaBLqS+Qv3F7CU6RSVloj8=","export-options.js":"sha256-38cUerdhNVjQKB/WFkEL9wZZPyaM6YxMUYo4aFGWwL4=","flow.js":"sha256-V0dpCRu1LqgYsfoe+00zwlPJHT3QusXQAQuOBMJueb4=","gif.js":"sha256-nSs79qtbVlGw0C221TAi3CWZFaLEBBRxSRURP3ns/NE=","hero.css":"sha256-6s9ha6V/F96jlpFJ+gol2NWQpjfQwJFKLlSag+OkpH4=","hero.js":"sha256-Cbpa4cXqegPClEka2nxXDXRN83HsFRU3j/WOEdzFprI=","icon.png":"sha256-qjcIZfCM4ahx0RAhI+FVosp1SXIm1fFq5GXqeOp4O9c=","index.html":"sha256-UwedqFx/pTsufwGFALAo2ieA7VZNyRFjrvWhaE9MnTI=","layouts.js":"sha256-5nvP8hBXN3ZURdk2DyFzUcf8tXYVmAXBTsNwm7xkC9k=","library.css":"sha256-1MjLSdn9KtphWy0f52hMAUnHK8+8H6+olL0jNGWNIQk=","library.js":"sha256-AM8YhXgH5P6eWWgzTzlkGsV8c1Jl/Gdsxsj7HLOaT2w=","looks-shelf.js":"sha256-p3AzRgS96cb6yG6ByVn525E/Wa7DPU5UbWruDFOJfH8=","manifest.webmanifest":"sha256-1YmTy4NLigC8hTrWr3gL5PyX6ykPRlLM+s44BSh3kgQ=","media-picker.css":"sha256-TPtYytghqWunvAtYHq4gKK/y5vNaCQa1R4exXm8WOM0=","media-picker.js":"sha256-rg6QRSRPou93p53zBAyR2Thn9MXIY2V7QozlndK7Zmk=","media.js":"sha256-haU03rCn6oXOAOxxh4RXmBGL9Kzky/VJ1oQJDDgqjjM=","migration.js":"sha256-zl/0EJa4/u96XO1SxTlgqehTCMn39TwI+0hcxwDRbXg=","motion-palette.js":"sha256-RG8a2/cLgBXu0ZK5wRjrcO/TVyQ8Cn2lRVYh0ZnYvlM=","movie.js":"sha256-KXvCVKEsyQxQJLsJV9gdDEO+xp/OEF+M3MI9cxQfJQ4=","orbit.js":"sha256-6jiH5A+p6W0wqP6bjH/oYXvdzPx4wpH93EAML677YBE=","output.css":"sha256-zbhQI6oxxYO4krHGkhdH5swLc3TLlZFkt3oz1AwDlo0=","photo-mode.css":"sha256-54/advHsg6Ib6SY+NJ2Bm9rG0a9UutHY3xxYQ0hI0Ro=","photo-mode.js":"sha256-WTOtuBGOqdJvSLzm1kVKyBTxZJ2hGIm1Qz1svJTsFYE=","photo-viewport.js":"sha256-HWaORWoXB2Ua2cm5px9c8nTQck2XLOfUkAI5LWMpPG0=","portrait.js":"sha256-yIMZZ1m2+A+vQrK4/+7rYzKDugYhf3mCfHNyJL4fCnE=","presets.js":"sha256-/Err+oDoK9XqvsOQ/pJuG1+umPgz5z9p2Yrymf3o738=","profile.css":"sha256-7wN33PhdCBUWm3ukpQfOGmq1szztFxk2/HiXnyiXp7Y=","profile.js":"sha256-K/r5FyjMr/Pheq80z+m2LXTzOGoWcZEm3KTZhNhUpjE=","project-files.js":"sha256-vZCzrrR7ISmY8TyvEqdgcrLMm7jxmnj1dLg+eCvVTM8=","retouch.js":"sha256-vHSfwvLmxQrKwP8LU9WDTiajtYHm4Bn5kPGBu3WZdno=","sample.jpg":"sha256-FStr3wJtc/yUbUvsf6gPoatUzAXxOXUDdRvM0SG49Zw=","save.js":"sha256-KUzWdh7Ya9urwTCvVBZMdqhqTwipEhzdDeBTmOMw3Xc=","saved-layouts.js":"sha256-TIBuejqC7X4cpqWwdY+zX49TiFyYyBssij65HYMMlJQ=","scenes.webp":"sha256-Zn+bSU7lzBiVgXd3wuZAH7uSuY4D3gkrb5Q53XHeiPU=","small.png":"sha256-p6T1qZ5YyteQCX4rI3EJketjbFG/wzxa+dcGfPnBnV8=","sound-bank.js":"sha256-uFXkb/U8PB/CxcVjryw0qIJ1uVBnKOcBX6RmFcPHgF8=","sound-shelf.js":"sha256-mkK5kafEZ6kUZQ0ruh8d1Vn51P8Lv327EWt3CHHkPbI=","soundtrack-browser.css":"sha256-4DCCNKJdwjHkVa+wnQ6ixsqu4+04B7ZPUpq2tD+khpI=","soundtrack-browser.js":"sha256-R90CT7Pjj7fhvSBBT5cnI1w34HghjlLXDAF0ho8IOGM=","soundtrack-pcm.js":"sha256-2ju7TUdRooXDuT+nKcqHHY437S5YT3r/jOWVCzTlR2o=","stories.jpg":"sha256-CP2cPVJw5w9KmbloUnuwt6JVspcyJXwMp2khBnE3sZ0=","studio.css":"sha256-CatKXfpgoIP5t8/hsrfltDD0EEe8DZDPEZQCsb6n818=","studio.js":"sha256-llP2KQauhz31frFgd9aUi4ku30xaguhDgm0Xe3njTXk=","timeline.js":"sha256-tkNvK2ue3xIVumu0aJYxSpF94xYG5B6AhCMmOABm9fM=","transfer.js":"sha256-zY+46BY9GIpxdSLzYn0OcIR+d6dXIkXn/lm4b3bksas=","updates.js":"sha256-kgziMxVeGEzCkWVrqMkPqPTA6kC9VGHhQWJOAyK9Afs=","web-cues.js":"sha256-3uN5QRp0R1eOJ46BOWVrYtjvzOFEfnFdLVz6ubnYDyE=","webm.js":"sha256-Bj9VYI/+UK9K7um6u9uBu+GVQsb4c+h/P27XNikNjAc=","winter.webp":"sha256-yxPKNx6Uk8ZBvIME9ocZvi5gtAGKW4lp5Z3AUA4a/Y0=","workbench.css":"sha256-iIw6ILgOR2Iggbhh97MASBO4X4JSri+u7zfJguiKll4=","workbench.js":"sha256-tSNJMqta9GKd0oR/Ekujz4gFsd5ahR6ds7idhdXVyrA=","workflow.css":"sha256-Dt14ZfgL8Oy8qBWBka4Bzx8n/Per4rZ7kXAHUhNjlVE="}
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
