// SPDX-License-Identifier: AGPL-3.0-or-later
// node tests/motion-palette.cjs [synthetic screenshot directory]
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright-core')
const root=path.resolve(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base='http://[::1]:49569/'

async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--mute-audio','--renderer-process-limit=2']})
  const out=process.argv[2]
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(12000)
    await page.route(/^https?:/,r=>{
      const u=r.request().url(),file=u.slice(base.length)||'index.html'
      if(!u.startsWith(base)||!files.has(file)){errors.push('Unexpected request');return r.abort()}
      return r.fulfill({path:path.join(root,file)})
    })
    const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
    const click=(name,scope)=>button(name,scope).click()
    const shot=async name=>{
      if(out){
        await page.locator('#notice').waitFor({state:'hidden'})
        await page.mouse.move(4,4)
        await page.screenshot({path:path.join(out,name+'.png')})
      }
    }
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
    const count=await page.evaluate(async()=>{
      const {frame}=await import('./timeline.js')
      const {movingEffects,extraEffects,extraTransitions}=await import('./motion-palette.js')
      let total=0
      for(const [w,h] of [[160,90],[90,160],[97,97]]){
        const canvas=document.createElement('canvas'),src=document.createElement('canvas')
        canvas.width=src.width=w;canvas.height=src.height=h
        const ctx=canvas.getContext('2d',{willReadFrequently:true}),art=src.getContext('2d')
        const g=art.createLinearGradient(0,0,w,h)
        g.addColorStop(0,'#ab281a');g.addColorStop(1,'#3cacd9')
        art.fillStyle=g;art.fillRect(0,0,w,h);art.fillStyle='#ebca51';art.fillRect(17,25,31,37)
        function draw(effect='None',transition='Cut',time=.5,strength=90){
          const clip={effect,transition,strength,entrance:1,start:0,end:4,rate:1,angle:0,fit:'Fill',
            x:0,y:0,toX:0,toY:0,zoom:100,toZoom:100,light:100,contrast:100,sat:100,gray:0,sepia:0,blur:0}
          frame(ctx,src,null,{clips:[clip],titles:[]},time)
          const data=ctx.getImageData(0,0,w,h).data
          let hash=0
          for(const n of data)hash=(Math.imul(hash,31)+n)|0
          return hash
        }
        const visible=draw(),hidden=draw('None','Fade',0),seen=new Set([visible,hidden])
        for(const fx of extraEffects){
          const value=draw(fx)
          if(seen.has(value)||draw(fx,'Cut',.5,0)!==visible)throw Error(fx+' static')
          if((draw(fx,'Cut',1.1)!==value)!==movingEffects.includes(fx)||draw(fx)!==value)throw Error(fx+' clock')
          seen.add(value);total++
        }
        for(const tr of extraTransitions){
          const value=draw('None',tr)
          if(seen.has(value)||draw('None',tr,0)!==hidden||draw('None',tr,1)!==visible)throw Error(tr+' endpoints or midpoint')
          seen.add(value);total++
        }
      }
      return total
    })
    assert.equal(count,495)
    console.log('PASS 165 distinct treatments at each of 3 aspect ratios, source time, intensity and endpoints')
    await page.locator('#demo').click()
    await page.locator('#clips button').first().waitFor()
    const sheet=page.locator('#sheet'),tools=page.locator('#tools')
    async function apply(tool,item,filename){
      await click(tool,tools)
      await click(item,sheet)
      await shot(filename)
      await click('Apply',sheet)
      await sheet.waitFor({state:'hidden'})
    }
    await apply('Effects','City bokeh','motion-effect')
    await apply('Transitions','Mosaic','motion-entrance')
    await click('Back to projects')
    const saved=await page.evaluate(async()=>(await (await import('./media.js')).read('edits'))[0].clips[0])
    assert.equal(saved.effect,'City bokeh')
    assert.equal(saved.transition,'Mosaic')
    await page.locator('#recents button:not(.all-projects)').first().click()
    await click('Effects',tools)
    assert.equal(await button('City bokeh',sheet).getAttribute('aria-pressed'),'true')
    await click('Close')
    await page.setViewportSize({width:1366,height:820})
    const rail=page.locator('#editor .wb-rail')
    await click('Transitions',rail)
    await click('View all Camera')
    await button('Corkscrew').click()
    await click('Effects',rail)
    await click('View all Motion')
    await button('Lens sweep').click()
    await page.locator('#seek').fill('1.25')
    const previews=page.locator('#editor .wb-categories canvas.wb-art')
    const samples=await previews.evaluateAll(tiles=>tiles.map(canvas=>canvas.toDataURL()))
    assert.ok(samples.length>=12)
    assert.equal(new Set(samples).size,samples.length)
    await shot('motion-wide')
    await click('Undo')
    await click('Redo')
    assert.deepEqual(errors,[])
    console.log('PASS compact and wide controls, save, reopen, undo and redo')
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
