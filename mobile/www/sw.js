// SPDX-License-Identifier: AGPL-3.0-or-later
// Bump the revision with mobile/version.py whenever the shell changes.
const revision='00d8d989d1a585fc1036'
const base=new URL('./',self.location.href)
const prefix='corecut-touch:'+base.pathname+':'
const cache=prefix+revision
const files=['footage.js','footage-index.js','footage.txt','film-a.bin','film-b.bin','film-c.bin','film-d.bin','film-e.bin','film-f.bin','film-g.bin','film-h.bin','film-i.bin','film-j.bin','web-cues.js','workbench.js','workbench.css','index.html','manifest.webmanifest','studio.css','loading.css','loading.js','diagnostics.js','studio.js','browse.css','hero.css','hero.js','winter.webp','scenes.webp','editions.js','profile.css','profile.js','photo-mode.css','photo-mode.js','library.css','editor.css','output.css','library.js','browse.js','stories.jpg','controls.js','migration.js','updates.js','media.js','webm.js','timeline.js','save.js','backup.js','transfer.js','enhance.js','sample.jpg','small.png','icon.png','catalog.js','layouts.js','presets.js','saved-layouts.js','auto-captions.js','encode.js','export-options.js','flow.js','gif.js','movie.js','project-files.js','retouch.js','caption-timing.js','media-picker.css','media-picker.js','orbit.js','photo-viewport.js','workflow.css','looks-shelf.js','soundtrack-browser.css','soundtrack-browser.js','sound-shelf.js','sound-bank.js','motion-palette.js','soundtrack-pcm.js','portrait.js','brand-kits.js','brand-rail.js','inter-license.txt','inter.woff2','library-shelf.css','material-bank.js','material-shelf.js','places.webp','sound-rail.js','visual-motion.js','visual-recipes.js','visual-shelf.css','visual-shelf.js','words-cues.js','words-layouts.js','words-shelf.css','words-shelf.js','avatars.webp','brand-kit.js','story-motion.js','storyboards.js','clip-processing.js','help-captions.gif','help-captions.png','help-split.gif','help-split.png','help-trim.gif','help-trim.png','help-zoom.gif','help-zoom.png','local-speech.js','speech-en.bin','speech-license.txt','speech-runtime.js','speech-worker.js','speech.wasm','whisper.js','whisper-worker.js','whisper-runtime.js','whisper-runtime.wasm','whisper-base.bin','whisper-license.txt','timeline-commands.js','timeline-strip.css','timeline-strip.js','glass.css','title-catalog.js','title-fonts.bin','title-fonts.js','title-fonts.txt','title-picker.js']
const integrity={"auto-captions.js":"sha256-82xKwL7P8C8fo6EnEnv2Axl3S+Qz0aV8TD/cVKmcerg=","avatars.webp":"sha256-pqSYhnR6JZ763n/d5SVvz/ixek4LGvxA2Eyd0T5f4Os=","backup.js":"sha256-cEQiz4AMivx8TNc5mbbAHBcMeGRyYTI6QFOTMm1RHJ8=","brand-kit.js":"sha256-1IkZMqA029ivFBXWcU2AfLrncZrhcl+AEZ6DIvKRNLU=","brand-kits.js":"sha256-ka8dOYd1BfWdDBQUr8ZMjamUy7WaCWoGqMx6MGdyARo=","brand-rail.js":"sha256-VD+7J28qxcwsGBZMrASnulYob1lkYDHMs0hgPtgqkpM=","browse.css":"sha256-xFINObkAxvAfCNtHM6X1oZBefWUhzjQiJTOdvLflNpg=","browse.js":"sha256-8KQUS4Y3832Vu25eJRCtgEX8IMXqc6WJA5uS8dK8jA0=","caption-timing.js":"sha256-GoAKrXe0bRmDnQ5ST39rpbRbqbcvp1FYK/f+XHCLW+k=","catalog.js":"sha256-TOS6/RIDVjUGs7DwAgfFlNZibIx1aycsE2ZEF5R9ycI=","clip-processing.js":"sha256-04HD/nzMw4FEAtl+BYwxMH3vA0YgnDWe7xo+O7+DVF4=","controls.js":"sha256-bAtetxXy6NSVAinVRJE76qHDrVu7K9ptMXjXbIeQJJA=","diagnostics.js":"sha256-VKR3Lb4zDkggFr0eBAFIoFrZS/sBYrWnuAEwueYs7cI=","editions.js":"sha256-/wIZxTxjVq92Q3wofRoZFfQ2mxVspW3JIIA5TRGF2Ng=","editor.css":"sha256-CciL+EqmcjzctBE3hZ8TTxX2sPIeLP57Q/b525dOry0=","encode.js":"sha256-gGgM52PbB4zbIydSwjd3tuqyAg+NA0hVubCdsipuVBQ=","enhance.js":"sha256-AfwqCgAqv2d83sVPdTlIdvaBLqS+Qv3F7CU6RSVloj8=","export-options.js":"sha256-38cUerdhNVjQKB/WFkEL9wZZPyaM6YxMUYo4aFGWwL4=","film-a.bin":"sha256-do8IaXvr/5+EWXEAT9CmFTaAnZD7iqonr4RL5VE+Pe0=","film-b.bin":"sha256-e/c2wzWWdptPo8N+5S1tVfFrAw2Es1Oo+yIdHIPE268=","film-c.bin":"sha256-2yeJcMdlIgXLKLl4AisopAH3R+xTrE3tYTi38Nr4c5Q=","film-d.bin":"sha256-bgygEck95lIG32g6ny1elHUj6aXduHaG/gkrVMl9wqg=","film-e.bin":"sha256-u9fFddLJricOXbC3ojhMvoOaQDEN+06Qnr9hzsZHYnA=","film-f.bin":"sha256-kwkCNItPVQqUpA6zSvQFSyrtAG9T5TmBTFbWrLeVmBE=","film-g.bin":"sha256-HLpO1mMsS5DCpUg8RTSOFvNqDXWDGPLb2AQQ7iblAnY=","film-h.bin":"sha256-D2GcJNhyYwmob0CyGb/cbwNO+FrgT4eAkHJHWoTPdXk=","film-i.bin":"sha256-Xo13LsiVjASOvrCiep1AuTqQag4XabrysBGwRis3YaY=","film-j.bin":"sha256-NlbcsNjWrBHr9MRh4oTXV0ddbSJfHC9BefhVxGa3UGQ=","flow.js":"sha256-V0dpCRu1LqgYsfoe+00zwlPJHT3QusXQAQuOBMJueb4=","footage-index.js":"sha256-eoWhwmwGhLZMJMCo+T5aapxO9/nm2ftonra6mtCYsjY=","footage.js":"sha256-dwjMpywnTgADc9aozf3F2V43w34TzGlcYnnPmS830po=","footage.txt":"sha256-KCKmmghuVB5g6o0XLC2GP3buyw06gSRvM5UbaWGDbzE=","gif.js":"sha256-R0UAQmX0ZXE4Kutsb9ZI7+Kd2qHIrdpI77XJjviIWws=","glass.css":"sha256-OGu/U8lMJiMPXjTaJNOcBVOxlaiMH4JyuR/JNX6bcWg=","help-captions.gif":"sha256-NAMsFJuXoYkBHfW60VSKQqSAj9tfslcG17SdJSK3/bw=","help-captions.png":"sha256-oVxQxzIj1rMbSv/gwIjdaZu6IaxauV7XPf1PSWjExck=","help-split.gif":"sha256-NsJZ/I8HAXozx62Qs7rhjmG15uFLKrbxv3P9OM8Pjjk=","help-split.png":"sha256-zw6v81W5CHtW9baxtwqDyKjP0ZFi4nOgoyNoaRn2F6c=","help-trim.gif":"sha256-rjXwDjyCsj1kvxmZ/RuQd7WzEaJ4rtemiZcaqil2tSQ=","help-trim.png":"sha256-vnxMQyrW9bZLxlf0JsCfGELVWUzHmFBns/03eqvfQhM=","help-zoom.gif":"sha256-nlN94jiqA10OxeUJLwN7XI1G+VATpmkDJqvS05CEZtg=","help-zoom.png":"sha256-y+Pqax+aDogp6D6z2N/xTSkLCf80T0CoFxyAdjtfL1w=","hero.css":"sha256-Cu/ag5+RekUQwi6bLxKNdWn6oSXnSOW53woLjgphzFc=","hero.js":"sha256-mlKqvN2VzT8UUa+0OyWoug2eGMDtfiaiEXMXh4KvQXo=","icon.png":"sha256-jigqhrA2IEh4dxOf9qa5c+RjUuF8mb6evYVBtIpb1eM=","index.html":"sha256-BjfbS1WGljTgxVwrrW7Aw9Yju7teYxk4R+K5GZcrt0M=","inter-license.txt":"sha256-JiSB6ERSGzJvXs0FPlm5jIstp4yO4b27boF0MF5Uk1o=","inter.woff2":"sha256-aTt31PMu6bi/yZVYm1+tXpmt8oMnOGYfVAL5l4QpqOM=","layouts.js":"sha256-5nvP8hBXN3ZURdk2DyFzUcf8tXYVmAXBTsNwm7xkC9k=","library-shelf.css":"sha256-PJAu9cZcKpWcQEggs7bA94uini5+pIatRzcV/FFVULA=","library.css":"sha256-1Bq5/NTS574NCfZeXtDe+6bThFQhohmM888zsz/MP70=","library.js":"sha256-LgBp/qeUOugUV/wTubaOAN9OZ0I2kGNbm3c2EvIUCno=","loading.css":"sha256-EKNGiY6Ej81P/r8NUpfR11Ver6cvq+t4EKeadqVZukw=","loading.js":"sha256-5ZdBTZk3mOQSayi14g916a4xXcYuDdkLPTMBsI2Z33k=","local-speech.js":"sha256-rFgY2W8b83ktjpuPTH+9NAbT+GSDQCFWYXR2l9jIFOk=","looks-shelf.js":"sha256-TE14Y8miI11oWgIWupdJGw3W4ims5O+fnAGLTtc46bo=","manifest.webmanifest":"sha256-1YmTy4NLigC8hTrWr3gL5PyX6ykPRlLM+s44BSh3kgQ=","material-bank.js":"sha256-5D2LKkenVRRAuGc9uMHQqRUQPFGB9iU3OMS563+AkhU=","material-shelf.js":"sha256-+d80YfmaTG6aefHgOsSQWuKHoWAhOzbbw4/FxyxNuCI=","media-picker.css":"sha256-TPtYytghqWunvAtYHq4gKK/y5vNaCQa1R4exXm8WOM0=","media-picker.js":"sha256-slgztKripCr2axz3fl/wpx4BXzi1rUHUL4w67FiYRUc=","media.js":"sha256-GGEHlJxw/Uj11ZqX4lDSZS2L1GsFXD9juXQ7OxCLPvs=","migration.js":"sha256-zl/0EJa4/u96XO1SxTlgqehTCMn39TwI+0hcxwDRbXg=","motion-palette.js":"sha256-/o+GrP0gwcUsJTZaCZoFhs4smljWENoZyBOze2NdmL4=","movie.js":"sha256-KXvCVKEsyQxQJLsJV9gdDEO+xp/OEF+M3MI9cxQfJQ4=","orbit.js":"sha256-6jiH5A+p6W0wqP6bjH/oYXvdzPx4wpH93EAML677YBE=","output.css":"sha256-zbhQI6oxxYO4krHGkhdH5swLc3TLlZFkt3oz1AwDlo0=","photo-mode.css":"sha256-54/advHsg6Ib6SY+NJ2Bm9rG0a9UutHY3xxYQ0hI0Ro=","photo-mode.js":"sha256-fM/ZwZJaUsqD0TODddYuvedBxa7OmJjSI1iCA+beafc=","photo-viewport.js":"sha256-HWaORWoXB2Ua2cm5px9c8nTQck2XLOfUkAI5LWMpPG0=","places.webp":"sha256-ogRr58841I8e8Tsa6/mHHfapjgbBlNCPctrfjrsDn2Y=","portrait.js":"sha256-yIMZZ1m2+A+vQrK4/+7rYzKDugYhf3mCfHNyJL4fCnE=","presets.js":"sha256-I5YDWc2W4UyRTDvn6BGJUJtsOmGQgAEddP9Min3/FBQ=","profile.css":"sha256-ptXi6vKQLqZi8DnxmZymkVVUNEQll8w/tEGDxmXztZ0=","profile.js":"sha256-T/jA+U6vS+wCbd9Kf3K616ea90TmcWOfftbBpLVqPpk=","project-files.js":"sha256-vZCzrrR7ISmY8TyvEqdgcrLMm7jxmnj1dLg+eCvVTM8=","retouch.js":"sha256-+/lhqEAVbur75NuWD71POLdFmIdtpQyGda0uPDVmpts=","sample.jpg":"sha256-Te9ecNYoas5D3O8XA87iXhfj/KBcH5hwn8E8ZGfMAuo=","save.js":"sha256-KUzWdh7Ya9urwTCvVBZMdqhqTwipEhzdDeBTmOMw3Xc=","saved-layouts.js":"sha256-TIBuejqC7X4cpqWwdY+zX49TiFyYyBssij65HYMMlJQ=","scenes.webp":"sha256-TAbggkQqylxm1Bz8grjqr4Dg9AGQNxWiQ37ec8u9bhU=","small.png":"sha256-Sbrj57sdHbcsE7cny+I7NCe3oDt/z73qbalpxOtnopM=","sound-bank.js":"sha256-v7LZjt1HIUnGLDUHIDUIDh0vz0eh8cMjC2akS+ClkI0=","sound-rail.js":"sha256-5C+spafc4b8PXtMWj0U3Qppkx10Qc1/bEcdfl8WD6/E=","sound-shelf.js":"sha256-BM/qn4HO/PAj3pqb4ulDlnApp/QQIOJDLjq07mMxsrc=","soundtrack-browser.css":"sha256-4DCCNKJdwjHkVa+wnQ6ixsqu4+04B7ZPUpq2tD+khpI=","soundtrack-browser.js":"sha256-daKwMw3t/MERG0xtfXuF6y97mUNxayE5oV+Kg+i9dDc=","soundtrack-pcm.js":"sha256-2ju7TUdRooXDuT+nKcqHHY437S5YT3r/jOWVCzTlR2o=","speech-en.bin":"sha256-MPJiQsTrRJ+UjkLLMC3XpobLKaNCOoNn+Z/0F4CUJJg=","speech-license.txt":"sha256-W8/OFFZOLih1UlJ9WuS873+bqzA8rMgHwZZJs44Mcsk=","speech-runtime.js":"sha256-h9LA3rpZNRv78C5GpQjG5LMgqLTTUQHVoKQV9a4GHDc=","speech-worker.js":"sha256-xFKdxGKOmp6P7KpggBgvncKYpLEQvGVRC7mOXRHGN0k=","speech.wasm":"sha256-DxOSDnTLEi0/h5ubv8mtNrXz2Xml8FELfiYidnMApO8=","stories.jpg":"sha256-j4iGcM0nOD42Lt4P9RIu/iIbHRAkpmr7huAOK8YPqHA=","story-motion.js":"sha256-ovIorUqqax8K/+cMCOg93cO5P8O1cekP0NMEARFR3HM=","storyboards.js":"sha256-7rcTl/kvyWv77bby3WVeUe2XiVwMqHjthaWCrs2h2E8=","studio.css":"sha256-XYKRifHadsgjOZpVds2BwxJYE1A3LRoIFR0QaLu9iPA=","studio.js":"sha256-0rfdJv9hqHbly1Rv0RifkavE+L4ZxENbnG/vS7ZVyv4=","timeline-commands.js":"sha256-bi/wbHN1hGquq5gVuWJezNDxBRXJbMO+gM7KSiWQcNs=","timeline-strip.css":"sha256-wcB62RwnQXX2ljFiyMTH7jN5qQ4uVkeeRoOXHgu2a2o=","timeline-strip.js":"sha256-K4CvObbqSKZh48I6VGcFQGPxo1xXZlNYs4fLLiwR0n8=","timeline.js":"sha256-AdeZq1+0lNR8v4mxPNvyi/Z4M/hx+2+rJrhABewl350=","title-catalog.js":"sha256-KXkfhQuMf+NcYvNO6iDghB3R/7JMTxkecZTHzyRDSb8=","title-fonts.bin":"sha256-fevVffIIyxuUsCz9KxJMqcMD1ksfS3Tr1A0lYxosB34=","title-fonts.js":"sha256-rOA74ACftgg1B/eOfPAP/iGPHQMGpEmnN++7ynZZCW4=","title-fonts.txt":"sha256-bQN/dbTr5o/bC0IPCh0/7JxUVMyJRqnEemWR/Q67CiE=","title-picker.js":"sha256-4gEW5OrxanPB/CLz7+7cSEKlG+DeGG7Zra3YI6vP1Mw=","transfer.js":"sha256-zY+46BY9GIpxdSLzYn0OcIR+d6dXIkXn/lm4b3bksas=","updates.js":"sha256-kgziMxVeGEzCkWVrqMkPqPTA6kC9VGHhQWJOAyK9Afs=","visual-motion.js":"sha256-J5sIk5UJYjdRjte77VrsyiFj2hrEnOO1tQdF6rXJOKA=","visual-recipes.js":"sha256-5IIjek53o2a6f93nymTT0x7EqlirAEUyr39bAdhV9Ro=","visual-shelf.css":"sha256-Anuu34aRiHmqgNHx18j+TrMlSLkga3o0MjbHUnEUPak=","visual-shelf.js":"sha256-3I4mPJGEK30n77b1jd6ig2FrfnT7FVoR0GCPc/SajWY=","web-cues.js":"sha256-TNg9dPtNwzMrbs/JnqJCx0sqasIwMFZHPXCLCjVeB+Q=","webm.js":"sha256-Bj9VYI/+UK9K7um6u9uBu+GVQsb4c+h/P27XNikNjAc=","whisper-base.bin":"sha256-Qi8a5FKt5vMKAE1+XGpDGV5EM7w3C/I/rJzFkfAaiJg=","whisper-license.txt":"sha256-RmNQwe25FVHrDJIXMwm1dfa26sB8IzwcDmG3JWm4nYk=","whisper-runtime.js":"sha256-3LjGQn5244dmjdshGB6OUL6P2UC1xK/tyHFtj/vh0+Q=","whisper-runtime.wasm":"sha256-qYHU9V4syRH7/bDuBd1lED0Odwt4viPT1ldKCSaOhfA=","whisper-worker.js":"sha256-f6aRnvpjkPjHqMUMu0pNsoAZxdx5K3kN/tpwv1tSHu8=","whisper.js":"sha256-f6Ee+5MG+KrvW7vJnli8N/4wsNLBrFGCTprmDhKYl28=","winter.webp":"sha256-wdm8fyxcBE0XgYnuftDtp+gSpQTP8ePIpDoFFpT9eVc=","words-cues.js":"sha256-ka2rdXqjgd5KRQUHK09gAMLgOeVLzSuZKfjYyGeNaAA=","words-layouts.js":"sha256-Gt1Ck8zpPrxT3rAJX2TQ6dYddOqwAgoTuWwiWGPf230=","words-shelf.css":"sha256-9tg96xpeIZIXqjlrMC7iMCC8OpuAxPQGgJgU/S59I6w=","words-shelf.js":"sha256-XVDza5FVeROZVl/S7099XpnLxY5C8I4aiGKa8rWsp5I=","workbench.css":"sha256-GjEgmOMCG4vY0a+iDgjjUBz11BKbN38ezm8sN77PuQM=","workbench.js":"sha256-5IM25Bq04iVgsHQSon9qfzhgjCVaXVDtel4KERuYDE8=","workflow.css":"sha256-Dt14ZfgL8Oy8qBWBka4Bzx8n/Per4rZ7kXAHUhNjlVE="}
// The 60 MB caption weights are verified and cached by the inference
// worker on first use. Editor installation must not depend on that download.
const urls=new Map(files.filter(name=>name!=='whisper-base.bin').map(name=>[new URL(name,base).href,name]))
const request=url=>new Request(url,{cache:'reload',redirect:'error',integrity:integrity[urls.get(url)]})
// Reuse verified model, runtime, font and footage packs across updates.
// Match the previous release even on hosts that version every query string.
// Cache.match does not check integrity, so validate against the NEW manifest
// before reusing anything. Do this for one binary at a time on small devices.
async function verifiedPack(previous,url){
  const name=urls.get(url)
  if(!previous||!(/\.(bin|wasm)$/.test(name))||!self.crypto?.subtle)return
  try{
    const hit=await previous.match(url,{ignoreSearch:true})
    if(hit?.status!==200||hit.redirected)return
    const blob=await hit.blob()
    if(!blob.size||blob.size>64*1024*1024)return
    const hash=await self.crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
    if(integrity[name]!=='sha256-'+btoa(String.fromCharCode(...new Uint8Array(hash))))return
    // Rebuild from exactly the bytes checked. Do not copy a stale encoding,
    // content length or other response headers into the new release.
    const type=name.endsWith('.wasm')?'application/wasm':'application/octet-stream'
    return new Response(blob,{headers:{'Content-Type':type}})
  }catch{
    // An unreadable or evicted copy takes the normal integrity-checked path.
  }
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const names=self.registration?.active?await caches.keys():[]
  const prior=!names.includes(cache)&&names.reverse().find(name=>name.startsWith(prefix))
  const previous=prior?await caches.open(prior):null
  const next=await caches.open(cache)
  const download=[]
  try{
    for(const url of urls.keys()){
      const pack=await verifiedPack(previous,url)
      if(pack)await next.put(request(url),pack)
      else download.push(request(url))
    }
    // Never activate an incomplete revision, even during a rolling deployment.
    await next.addAll(download)
  }catch(error){
    if(!names.includes(cache))await caches.delete(cache)
    throw error
  }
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
