// SPDX-License-Identifier: AGPL-3.0-or-later
// Run with Playwright Core against a local copy of the mobile shell.
// All edits use two synthetic test images and isolated draft storage.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const root=path.resolve(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base='http://127.0.0.1:49627/'

async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,args:['--disable-gpu']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
      reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(15000)
    await page.route(/^https?:/,route=>{
      const url=route.request().url(),name=url.slice(base.length)||'index.html'
      if(!url.startsWith(base)||!files.has(name))return route.abort()
      return route.fulfill({path:path.join(root,name)})
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const tap=name=>button(name).tap()
    const image=async (name,badge=false)=>{
      const data=await page.evaluate(badge=>{
        const canvas=document.createElement('canvas')
        canvas.width=800;canvas.height=1000
        const ctx=canvas.getContext('2d')
        if(badge){
          ctx.fillStyle='#65f0df'
          ctx.fillRect(0,0,800,1000)
        }else{
          // A high-contrast sunset with sharp edges, highlights and shadows.
          const sky=ctx.createLinearGradient(0,0,0,610)
          sky.addColorStop(0,'#184969');sky.addColorStop(.45,'#d46745');sky.addColorStop(1,'#ffcd6b')
          ctx.fillStyle=sky;ctx.fillRect(0,0,800,620)
          ctx.fillStyle='#fff5b2'
          ctx.beginPath();ctx.arc(315,465,147,0,2*Math.PI);ctx.fill()
          const sea=ctx.createLinearGradient(0,600,0,1000)
          sea.addColorStop(0,'#ee9762');sea.addColorStop(1,'#12324c')
          ctx.fillStyle=sea;ctx.fillRect(0,600,800,400)
          for(let i=0;i<180;i++){
            const y=605+i*1.9
            ctx.fillStyle=i%2?'#fff1a680':'#5a2c5630'
            ctx.fillRect(310+Math.sin(i*7)*(y-590)*.35-48,y,110*Math.cos(i*3)+45,2.5)
          }
          for(let j=0;j<3;j++){
            ctx.fillStyle=['#9c3b32','#573244','#172334'][j]
            ctx.beginPath();ctx.moveTo(800,310+j*110)
            for(let i=0;i<620-j*106;i++){
              ctx.lineTo(800-i,310+j*110+i*.47+Math.sin(i/46)*26+Math.sin(i/10)*4)
            }
            ctx.lineTo(800,640+70*j);ctx.fill()
          }
        }
        return canvas.toDataURL().split(',')[1]
      },badge)
      return {name,mimeType:'image/png',buffer:Buffer.from(data,'base64')}
    }
    const select=async (name,images)=>{
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),tap(name)])
      await picker.setFiles(images)
    }
    const preview=page.getByLabel('Photo preview',{exact:true})
    const pixel=()=>preview.evaluate(c=>[...c.getContext('2d').getImageData(c.width*.5,c.height*.2,1,1).data])
    const screenshot=async name=>{
      if(!process.argv[2])return
      await page.locator('#notice').waitFor({state:'hidden'})
      await page.screenshot({path:path.join(process.argv[2],name+'.png')})
    }
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:30000})
    await page.locator('#recents button').first().waitFor()
    const photo=await image('Headland.png'),badge=await image('Overlay.png',true)
    await select('Edit photo',photo)
    await preview.waitFor()
    const initial=await pixel()
    assert.equal(await button('Play').isVisible(),false)
    assert.equal(await page.locator('.tracks').isVisible(),false)
    await screenshot('photo-editor')
    for(const [w,h,top,bottom] of [[320,568,0,0],[375,812,44,34],[393,852,59,34],[430,932,62,34],
      [844,390,0,21],[568,320,0,0],[768,1024,20,20],[1366,768,0,0],[1920,1080,0,0],[390,844,0,0]]){
      await page.setViewportSize({width:w,height:h})
      await page.evaluate(([t,b])=>{
        document.documentElement.style.setProperty('--top',t+'px')
        document.documentElement.style.setProperty('--safe',b+'px')
      },[top,bottom])
      const metrics=await page.evaluate(()=>{
        const bounds=id=>document.querySelector(id).getBoundingClientRect()
        const editor=document.querySelector('#editor')
        return {overflow:editor.scrollWidth-editor.clientWidth,height:editor.scrollHeight-editor.clientHeight,
          save:bounds('.photo-save').top,groups:bounds('#photoGroups').bottom,stage:bounds('#screen').height}
      })
      assert.ok(metrics.overflow<=1&&metrics.height<=1&&metrics.save>=top&&metrics.groups<=h+1&&metrics.stage>=100,
        JSON.stringify({w,h,metrics}))
      if(w===568||w===393)await screenshot('photo-'+w)
    }
    await button('Add photo').focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Enhance')
    await page.keyboard.press('End')
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Remove background')
    await page.keyboard.press('Home')
    await tap('Enhance');await tap('Apply enhancement')
    await tap('Undo');assert.deepEqual(await pixel(),initial)
    await tap('Redo')
    await tap('Crop');await tap('Apply')
    await tap('Adjust');await tap('Apply')
    await tap('Smart lighting');await tap('Apply')
    await tap('Retouch')
    await tap('Exposure')
    const exposure=page.getByRole('slider',{name:'Exposure'})
    await exposure.evaluate(e=>{e.value=0.5;e.dispatchEvent(new Event('input'))})
    await tap('Apply')
    const brighter=await pixel()
    assert.notDeepEqual(brighter,initial)
    await tap('Filters')
    assert.equal(await page.locator('#photoTools button').count(),40)
    await page.locator('#photoTools button').nth(1).tap()
    assert.equal(await page.locator('#photoTools [aria-pressed=true]').count(),1)
    await screenshot('photo-filters')
    await tap('Elements');await select('Add photo',badge)
    await tap('Apply')
    await tap('Text')
    await page.getByLabel('Text or emoji').fill('Low tide')
    await tap('Apply')
    await tap('Photo quality HD')
    await tap('4K · 3072 × 3840')
    await tap('Photo quality 4K')
    await tap('FHD · 1536 × 1920')
    await tap('Save')
    await button('Save to device').waitFor()
    const [download]=await Promise.all([page.waitForEvent('download'),tap('Save to device')])
    const bytes=fs.readFileSync(await download.path())
    assert.equal(bytes.subarray(1,4).toString(),'PNG')
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1536,1920])
    const overlay=await page.evaluate(async png=>{
      const img=new Image()
      img.src='data:image/png;base64,'+png
      await img.decode()
      const ctx=document.createElement('canvas').getContext('2d')
      ctx.drawImage(img,1075,480,1,1,0,0,1,1)
      return [...ctx.getImageData(0,0,1,1).data]
    },bytes.toString('base64'))
    assert.deepEqual(overlay,[101,240,223,255])
    await tap('Back to editor')
    await tap('Back to projects')
    await screenshot('photo-leave')
    await tap('Cancel')
    await tap('Back to projects')
    await tap('Leave')
    await page.locator('#recents .recent-label').first().tap()
    await preview.waitFor()
    assert.equal(await button('Photo quality HD').count(),1)
    await tap('Studio');await tap('Back up project')
    await button('Create encrypted file').waitFor()
    await tap('Cancel')
    await tap('Video editor')
    await button('Play').waitFor()
    assert.equal(await preview.count(),0)
    await tap('Undo');await preview.waitFor()
    await tap('Redo');await button('Play').waitFor()
    await select('Add media',badge)
    await button('Clip 2').waitFor()
    await tap('Back to projects')
    await page.locator('#recents .recent-label').first().tap()
    await button('Clip 2').waitFor()
    assert.equal(await preview.count(),0)
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),'photo workspace, ten layouts, keyboard, edit, overlay, FHD PNG, reopen and video conversion')
  }finally{
    await Promise.race([browser.close(),new Promise(r=>setTimeout(r,10000).unref())])
  }
}
check().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
