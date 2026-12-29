// SPDX-License-Identifier: AGPL-3.0-or-later
// node mobile/tests/video-grid.cjs [optional output folder]
// Generate two silent moving clips from the bundled demo artwork in Chrome.
// No remote media, accounts or permissions are required.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const fs=require('node:fs')
const http=require('node:http')
const path=require('node:path')
const www=path.join(__dirname,'../www')
const out=process.argv[2]
const files=new Set(fs.readdirSync(www))
const types={js:'text/javascript',html:'text/html',css:'text/css',jpg:'image/jpeg',png:'image/png',webmanifest:'application/manifest+json'}
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html'
  if(!files.has(name)){res.writeHead(404);return res.end()}
  res.setHeader('Content-Type',types[name.split('.').pop()]||'application/octet-stream')
  res.end(fs.readFileSync(path.join(www,name)))
})
async function readFile(download){
  const chunks=[]
  for await(const chunk of await download.createReadStream())chunks.push(chunk)
  return Buffer.concat(chunks)
}
async function fixtures(){
  const query=new URL(document.querySelector('script[type=module]').src).search
  const {renderPhotos}=await import('./webm.js'+query)
  const {assets}=await import('./media.js'+query)
  const art=new Image()
  art.src='stories.jpg'
  await art.decode()
  const c=document.createElement('canvas')
  c.width=c.height=320
  const ctx=c.getContext('2d')
  const w=art.width/6,h=art.height/2
  async function clip(index,seconds){
    const movie=await renderPhotos(c,seconds,24,t=>{
      const x=t/seconds
      ctx.drawImage(art,index*w+4,h+4+(h-w)*x,w-8,w-8,0,0,320,320)
    },()=>{},new AbortController().signal)
    if(!movie)throw Error('Use a Chrome test build with VP8 encoding.')
    return new File([movie],'Take-'+index+'.webm',{type:movie.type})
  }
  const still=await fetch('sample.jpg').then(r=>r.blob())
  const data=[new File([still],'Studio.jpg',{type:still.type}),await clip(3,4),await clip(4,3)]
  window.chooseGrid=indices=>{
    const items=new DataTransfer(),picker=document.querySelector('#files')
    for(const n of indices)items.items.add(data[n])
    picker.files=items.files
    picker.dispatchEvent(new Event('change'))
  }
  window.videoState=()=>[...assets.values()].filter(a=>a.kind==='video')
    .map(({el})=>({time:el.currentTime,muted:el.muted,paused:el.paused,seeking:el.seeking}))
}
async function run(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port+'/'
  const service=await chromium.launchServer({headless:true,channel:'chrome',executablePath:process.env.CHROME,
    args:['--disable-gpu','--renderer-process-limit=2']})
  try{
    const browser=await chromium.connect(service.wsEndpoint())
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce',acceptDownloads:true})
    page.setDefaultTimeout(35000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url))errors.push('External request')})
    const button=name=>page.getByRole('button',{name,exact:true})
    const tap=name=>button(name).click()
    const id=name=>page.locator('#'+name).click()
    const change=(loc,value)=>loc.evaluate((a,n)=>{a.value=n;a.dispatchEvent(new Event('input'))},value)
    const seek=async value=>{
      await change(page.locator('#seek'),value)
      await page.waitForFunction(()=>window.videoState().every(a=>!a.seeking))
    }
    const state=()=>page.evaluate(()=>window.videoState())
    const clickFile=async(name,indices)=>{
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),tap(name)])
      const accept=await picker.element().getAttribute('accept')
      assert.ok(accept.includes('image/*')&&accept.includes('video/*'))
      await page.evaluate(picks=>window.chooseGrid(picks),indices)
    }
    const shot=async name=>{
      if(!out)return
      await page.locator('#notice').waitFor({state:'hidden'})
      await page.screenshot({path:path.join(out,name+'.png')})
    }
    await page.goto(url)
    await page.locator('#recents button').first().waitFor()
    await page.evaluate(fixtures)
    await page.locator('[data-page=templates]').click()
    await tap('Split screen')
    await page.locator('#gallery button').nth(1).click()
    await clickFile('Use template',[0,1,2])
    await tap('Next')
    await button('Clip 1').waitFor()
    assert.equal(Number(await page.locator('#seek').getAttribute('max')),3)
    await seek(1.25)
    let videos=await state()
    assert.equal(videos.length,2)
    assert.ok(videos.every(v=>Math.abs(v.time-1.25)<.01))
    await tap('Clip 1')
    await shot('video-grid')
    await tap('Replace pane')
    await shot('video-panes')
    await clickFile('Video 3',[0])
    await page.locator('#sheet').waitFor({state:'hidden'})
    await tap('Undo')
    await tap('Redo')
    await tap('Undo')
    await tap('Trim')
    assert.equal(await page.getByLabel('End',{exact:true}).getAttribute('max'),'3')
    await change(page.getByLabel('Start',{exact:true}),.5)
    await tap('Apply')
    await tap('Speed')
    await change(page.getByLabel('Playback speed'),1.25)
    await tap('Apply')
    assert.equal(Number(await page.locator('#seek').getAttribute('max')),2)
    await seek(.8)
    videos=await state()
    assert.ok(videos.every(v=>Math.abs(v.time-1.5)<.01))
    await tap('Split')
    await tap('Undo')
    await seek(0)
    await id('play')
    await page.waitForFunction(()=>window.videoState().every(a=>!a.paused&&a.time>.9))
    videos=await state()
    assert.equal(videos.filter(v=>!v.muted).length,1)
    assert.ok(Math.abs(videos[0].time-videos[1].time)<.15)
    console.log('Two videos playing at 1.25x',videos)
    await id('play')
    await id('mute')
    await id('leave')
    await page.waitForSelector('#templates:not([hidden])')
    await page.reload()
    await page.locator('#recents .recent-label').first().click()
    await button('Clip 1').waitFor()
    assert.equal(Number(await page.locator('#seek').getAttribute('max')),2)
    assert.equal(await page.locator('#mute').getAttribute('aria-pressed'),'true')
    const pass=randomUUID()
    await id('export')
    await page.locator('#sheet').getByRole('button',{name:'Back up project'}).click()
    for(const input of await page.locator('#sheet input[type=password]').all())await input.fill(pass)
    await tap('Create encrypted file')
    await page.locator('#fields').getByText(/Save to device|Choose an intact/).first().waitFor()
    assert.equal(await page.locator('#fields [role=alert]:not([hidden])').count(),0)
    console.log('Created backup after muting')
    const [backup]=await Promise.all([page.waitForEvent('download'),tap('Save to device')])
    await tap('Done')
    await id('leave')
    await page.locator('[data-page=profile]').click()
    await id('restoreProject')
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),tap('Choose backup')])
    await picker.setFiles({name:'Split.cctouch',mimeType:'application/octet-stream',buffer:await readFile(backup)})
    await page.locator('#sheet input[type=password]').fill(pass)
    await tap('Open as a copy')
    await button('Clip 1').waitFor()
    assert.match(await page.locator('#rename').innerText(),/^Copy of/)
    console.log('Saved, reopened and restored encrypted mixed grid')
    await id('export')
    await tap('480')
    await tap('24')
    await page.getByRole('button',{name:/^Export (MP4|WebM)$/}).first().click()
    const [movie]=await Promise.all([page.waitForEvent('download',{timeout:120000}),tap('Save to device')])
    if(out)await movie.saveAs(path.join(out,movie.suggestedFilename()))
    const moving=await page.evaluate(async({bytes,type})=>{
      const data=Uint8Array.from(atob(bytes),ch=>ch.charCodeAt(0))
      const url=URL.createObjectURL(new Blob([data],{type}))
      try{
        const v=document.createElement('video')
        v.muted=true;v.playsInline=true
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=64
        const ctx=canvas.getContext('2d',{willReadFrequently:true})
        return await new Promise((resolve,reject)=>{
          let start,delta=[0,0],frames=0
          const timer=setTimeout(()=>reject(Error('Output failed to play.')),15000)
          v.onerror=()=>reject(Error('Cannot decode output'))
          v.onended=()=>{clearTimeout(timer);resolve({delta,frames,time:v.currentTime})}
          function frame(){
            ctx.drawImage(v,0,0,64,64)
            const data=ctx.getImageData(0,0,64,64).data
            if(!start)start=data
            frames++
            for(let side=0;side<2;side++){
              let sum=0
              for(let y=34;y<62;y++)for(let x=2;x<30;x++){
                const i=(y*64+side*32+x)*4
                sum+=Math.abs(start[i]-data[i])
              }
              delta[side]=Math.max(delta[side],sum/(28*28))
            }
            v.requestVideoFrameCallback(frame)
          }
          v.src=url;v.requestVideoFrameCallback(frame);v.play().catch(reject)
        })
      }finally{URL.revokeObjectURL(url)}
    },{bytes:(await readFile(movie)).toString('base64'),type:movie.suggestedFilename().endsWith('.mp4')?'video/mp4':'video/webm'})
    console.log('Decoded both moving panes',moving)
    assert.ok(moving.frames>2&&moving.delta.every(v=>v>6))
    assert.deepEqual(errors,[])
  }finally{
    const closed=await Promise.race([service.close().then(()=>true),new Promise(r=>setTimeout(()=>r(false),4000).unref())])
    if(!closed)await service.kill()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close())
