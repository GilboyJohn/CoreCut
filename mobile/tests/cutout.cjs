// SPDX-License-Identifier: AGPL-3.0-or-later
// Run with Playwright Core. All media is generated in the local browser.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require(process.env.NODE_PATH?path.join(process.env.NODE_PATH,'playwright-core'):'playwright-core')
const root=path.resolve(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base='http://127.0.0.1:49653/'
const engine=process.env.TOUCH_WEBKIT?webkit:chromium

async function check(){
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,args:['--disable-gpu']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
      reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.setDefaultTimeout(15000)
    await page.route(/^https?:/,route=>{
      const url=route.request().url(),name=url.slice(base.length)||'index.html'
      if(!url.startsWith(base)||!files.has(name))return route.abort()
      return route.fulfill({path:path.join(root,name)})
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const tap=name=>button(name).click()
    const x=page.getByLabel('Subject X',{exact:true})
    const frame=page.locator('.retouch-frame')
    const area=(canvas,px,py)=>canvas.evaluate((c,[x,y])=>[...c.getContext('2d')
      .getImageData(x*c.width,y*c.height,1,1).data],[px,py])
    const capture=async name=>{
      if(process.argv[2])await page.screenshot({path:path.join(process.argv[2],name+'.png')})
    }
    const select=async video=>{
      const data=await page.evaluate(async video=>{
        const c=document.createElement('canvas'),ctx=c.getContext('2d')
        c.width=360;c.height=640
        const paint=t=>{
          const sky=ctx.createLinearGradient(0,0,360,640)
          sky.addColorStop(0,'#2a357e');sky.addColorStop(1,'#59cfe5')
          ctx.fillStyle=sky;ctx.fillRect(0,0,360,640)
          ctx.fillStyle='#f59149';ctx.beginPath()
          ctx.arc(video?105+t*100:165,320,58,0,2*Math.PI);ctx.fill()
          if(!video){
            ctx.fillStyle='#ede5ff';ctx.beginPath();ctx.arc(295,170,41,0,2*Math.PI);ctx.fill()
          }
        }
        if(!video){paint(0);return c.toDataURL().split(',')[1]}
        const {renderPhotos}=await import('./webm.js')
        const blob=await renderPhotos(c,1.5,24,paint,()=>{},new AbortController().signal)
        if(!blob)throw Error('VP8 encoding unavailable')
        return Array.from(new Uint8Array(await blob.arrayBuffer()))
      },video)
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),tap(video?'New video':'Edit photo')])
      await picker.setFiles({name:video?'Move.webm':'Orbit.png',mimeType:video?'video/webm':'image/png',
        buffer:video?Buffer.from(data):Buffer.from(data,'base64')})
      await page.locator('#editor').waitFor().catch(async e=>{throw Error(await page.locator('#notice').innerText()+' '+e)})
    }
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:45000})
    await page.locator('#recents button').first().waitFor()
    await select(false)
    await tap('Remove background')
    assert.equal(await button('Subject').getAttribute('aria-pressed'),'true')
    assert.deepEqual(await area(frame,.46,.5),[245,145,73,255])
    assert.deepEqual(await area(frame,.82,.27),[17,17,17,255])
    for(const [width,height] of [[320,568],[568,320],[768,1024],[1366,768],[390,844]]){
      await page.setViewportSize({width,height})
      assert.ok(await page.locator('#sheet').evaluate(node=>node.scrollWidth<=node.clientWidth+1))
    }
    await capture('subject')
    await tap('Compare')
    const box=await frame.boundingBox()
    await frame.tap({position:{x:box.width*.82,y:box.height*.27}})
    await page.waitForFunction(()=>Number(document.querySelector('[aria-label="Subject X"]').value)>79)
    await x.press('ArrowLeft')
    const saved=await x.inputValue()
    await tap('Apply')
    await tap('Undo');await tap('Redo')
    await tap('Back to projects');await tap('Leave')
    await page.locator('#recents .recent-label').first().click()
    await page.locator('#editor').waitFor()
    await tap('Remove background')
    assert.equal(await x.inputValue(),saved)
    assert.deepEqual(await area(frame,.46,.5),[17,17,17,255])
    assert.deepEqual(await area(frame,.82,.27),[237,229,255,255])
    await tap('Save transparent PNG')
    const [download]=await Promise.all([page.waitForEvent('download'),tap('Save to device')])
    const png=fs.readFileSync(await download.path())
    assert.deepEqual(await page.evaluate(async image=>{
      const photo=new Image();photo.src='data:image/png;base64,'+image;await photo.decode()
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      c.width=photo.width;c.height=photo.height;ctx.drawImage(photo,0,0)
      return [[.1,.1],[.46,.5],[.82,.27]].map(([x,y])=>ctx.getImageData(c.width*x,c.height*y,1,1).data[3])
    },png.toString('base64')),[0,0,255])
    await tap('Back to editor');await tap('Remove background');await tap('Color key')
    await frame.click({position:{x:30,y:30}})
    await tap('Apply');await tap('Remove background')
    assert.equal(await button('Color key').getAttribute('aria-pressed'),'true')
    assert.equal(await x.isVisible(),false)
    await tap('Reset');await tap('Back to projects');await tap('Leave')
    console.log('PASS',engine.name(),'subject selection, keyboard, undo, reopen, PNG alpha, color key and reset')
    if(engine===chromium){
      await select(true)
      await tap('Remove background')
      await tap('Apply')
      const screen=page.locator('#screen')
      for(const [t,pos] of [[.1,.32],[1.25,.64]]){
        await page.locator('#seek').evaluate((s,t)=>{s.value=t;s.dispatchEvent(new Event('input'))},t)
        await page.waitForFunction(x=>{
          const c=document.getElementById('screen')
          return c.getContext('2d').getImageData(c.width*x,c.height*.5,1,1).data[0]>210
        },pos)
        assert.deepEqual(await area(screen,.12,.12),[17,17,17,255])
      }
      await capture('subject-video')
      console.log('PASS video cutout on two different frames')
    }
    assert.deepEqual(errors,[])
  }finally{
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,6000).unref())])
  }
}
check().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
