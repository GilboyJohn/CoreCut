// SPDX-License-Identifier: AGPL-3.0-or-later
// CHROME must point to Chromium. Supply a short synthetic English MP4
// with speech beginning "Good morning" and at least six seconds of video.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const http=require('node:http')
const {chromium}=require('playwright-core')
const root=path.resolve(__dirname,'../www')
const files=new Set(fs.readdirSync(root))
const mime={'.js':'text/javascript','.html':'text/html','.png':'image/png','.jpg':'image/jpeg',
  '.css':'text/css','.wasm':'application/wasm','.txt':'text/plain','.woff2':'font/woff2',
  '.webmanifest':'application/manifest+json','.webp':'image/webp','.gif':'image/gif'}

async function check(){
  const video=path.resolve(process.argv[2]),mode=process.argv[3]||'whisper'
  assert.ok(['whisper','vosk'].includes(mode)&&video.endsWith('.mp4'))
  const server=http.createServer((req,res)=>{
    const name=req.url.split('?')[0].slice(1)||'index.html'
    if(req.method!=='GET'||!files.has(name))return res.writeHead(404).end()
    const file=path.join(root,name)
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream',
      'Content-Length':fs.statSync(file).size})
    fs.createReadStream(file).pipe(res)
  })
  const browser=await chromium.launch({executablePath:process.env.CHROME,
    args:['--disable-gpu','--mute-audio','--disable-quic','--renderer-process-limit=2']})
  try{
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'::1',resolve))
    const base='http://[::1]:'+server.address().port+'/'
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
      deviceScaleFactor:2,serviceWorkers:'block',reducedMotion:'reduce'})
    page.setDefaultTimeout(30000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base,{waitUntil:'domcontentloaded'})
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.click('#new')])
    await picker.setFiles(video)
    await page.waitForSelector('#editor:not([inert]):not([hidden]) #play')
    await page.evaluate(async()=>{
      const media=await import('./media.js')
      const video=[...media.assets.values()].find(a=>a.kind==='video').el
      const screen=document.querySelector('#screen').getContext('2d')
      const draw=screen.drawImage,fill=CanvasRenderingContext2D.prototype.fillText
      const at=()=>performance.now(),draws=[],blits=[],spikes=[]
      let fills=0,workers=0
      const offline=[]
      window.OfflineAudioContext=class extends OfflineAudioContext{
        constructor(...args){super(...args);offline.push(this.length)}
      }
      window.Worker=class extends Worker{
        constructor(...args){super(...args);workers++}
        terminate(){workers--;super.terminate()}
      }
      if(PerformanceObserver.supportedEntryTypes.includes('longtask'))
        new PerformanceObserver(l=>{for(const e of l.getEntries())spikes.push(e)}).observe({type:'longtask'})
      screen.drawImage=function(...args){
        if(args[0]===video)draws.push(at())
        else if(args[0] instanceof HTMLCanvasElement)blits.push(at())
        return draw.apply(this,args)
      }
      CanvasRenderingContext2D.prototype.fillText=function(...args){fills++;return fill.apply(this,args)}
      window.measure=async add=>{
        const get=id=>document.getElementById(id)
        if(add)Array.from(get('fields').querySelectorAll('button')).find(b=>b.textContent==='Add captions').click()
        const start=at(),drops=video.getVideoPlaybackQuality().droppedVideoFrames
        draws.length=blits.length=fills=0
        get('play').click()
        await new Promise(r=>setTimeout(r,4400))
        const elapsed=at()-start
        const value=+get('seek').value,source=video.currentTime
        const delta=draws.slice(1).map((t,i)=>t-draws[i]).sort((a,b)=>a-b)
        const result={worst:Math.round(delta.at(-1)),workers,offline:offline.slice(),first:Math.round(draws[0]-start),
          fps:+(draws.length*1000/elapsed).toFixed(1),p95:Math.round(delta[Math.floor(delta.length*.95)]),
          long:spikes.filter(e=>e.startTime>start).length,draws:draws.length,fills,blits:blits.length,
          dropped:video.getVideoPlaybackQuality().droppedVideoFrames-drops,
          active:media.running(),time:value,source,buttons:get('cueLane').childElementCount}
        if(media.running())get('play').click()
        return result
      }
    })
    const before=await page.evaluate(()=>window.measure(false))
    console.log('No captions',JSON.stringify(before))
    await page.locator('#seek').evaluate(s=>{s.value='0';s.dispatchEvent(new Event('input'))})
    const click=(scope,name)=>page.locator(scope).getByRole('button',{name,exact:true}).click()
    await click('#tools','Captions')
    await click('dialog[open]','Auto captions')
    await page.getByLabel('Caption engine').selectOption(mode)
    if(mode==='whisper')await page.getByLabel('Spoken language',{exact:true}).selectOption('en')
    await click('dialog[open]','Generate captions')
    await page.getByText('Review captions',{exact:true}).waitFor({timeout:270000})
    const first=await page.locator('dialog[open] textarea').first().inputValue()
    assert.match(first,/good morning/i)
    const after=await page.evaluate(()=>window.measure(true))
    console.log(mode+' immediate playback',JSON.stringify(after))
    assert.equal(after.workers,0)
    assert.deepEqual(after.offline,[1],'no duplicate stereo mix for an unchanged clip')
    assert.ok(after.blits>0&&after.fills<after.blits,'reuse static caption pixels')
    assert.ok(after.buttons&&after.draws>0&&after.active&&Math.abs(after.source-after.time)<.4)
    assert.deepEqual(errors,[])
  }finally{
    server.close();server.closeAllConnections()
    await browser.close()
  }
}
check().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
