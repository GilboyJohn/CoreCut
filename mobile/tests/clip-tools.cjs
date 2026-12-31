// SPDX-License-Identifier: AGPL-3.0-or-later
// Real template clips and isolated IndexedDB. No network or personal media.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const root=path.join(__dirname,'../www')
const files=new Set(fs.readdirSync(root))
const base='http://127.0.0.1:49627/'

async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,args:['--disable-gpu']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
      reducedMotion:'reduce',serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(20000)
    await page.route(/^https?:/,route=>{
      const url=route.request().url(),name=url.slice(base.length)||'index.html'
      if(!url.startsWith(base)||!files.has(name))return route.abort()
      return route.fulfill({path:path.join(root,name)})
    })
    const clips=page.locator('#clips button'),bar=page.locator('#clipTools')
    const button=name=>page.getByRole('button',{name,exact:true})
    const seek=value=>page.locator('#seek').evaluate((x,v)=>{x.value=v;x.dispatchEvent(new Event('input'))},value)
    const lengths=()=>clips.allTextContents()
    const active=()=>page.locator('#clips [aria-pressed=true]').getAttribute('aria-label')
    const focused=()=>page.evaluate(()=>document.activeElement.textContent)
    const shot=async name=>{
      if(!process.argv[2])return
      await page.locator('#notice').waitFor({state:'hidden'})
      await page.screenshot({path:path.join(process.argv[2],name+'.png')})
    }
    await page.goto(base)
    await page.locator('#recents button').first().waitFor()
    await page.locator('[data-page=templates]').tap()
    await page.locator('#gallery button').first().tap()
    await button('Try template').tap()
    await clips.nth(1).waitFor()
    assert.equal(await bar.isVisible(),false)
    // Android sends an inset in physical pixels, converted by the local
    // bridge. A top inset must move controls but never the surface itself.
    await page.evaluate(()=>document.documentElement.style.setProperty('--android-top','37px'))
    for(const width of [320,375,390,430]){
      await page.setViewportSize({width,height:844})
      const [surface,bar,exit,save]=await page.evaluate(()=>['#editor','#editor>.bar','#leave','#export']
        .map(s=>{const {x,y,width,height}=document.querySelector(s).getBoundingClientRect();return {x,y,width,height}}))
      assert.equal(surface.y,0)
      assert.equal(bar.y,37)
      assert.ok(exit.y>=37&&save.y>=37&&save.x+save.width<=width)
    }
    await page.setViewportSize({width:390,height:844})
    await page.evaluate(()=>document.documentElement.style.removeProperty('--android-top'))
    await shot('phone-timeline')
    await page.locator('#quickCaptions').tap()
    assert.equal(await page.textContent('#heading'),'Auto captions')
    await page.click('#dismiss')
    await page.locator('#snapQuick').tap()
    assert.equal(await button('Snap').getAttribute('aria-pressed'),'true')
    await page.locator('#snapQuick').tap()
    await page.locator('#joins button').first().tap()
    assert.equal(await page.textContent('#heading'),'Clip entrance')
    await page.click('#dismiss')
    await seek(2.88)
    // Cover is a local Library preference, and must survive editing and undo.
    await page.locator('#coverFrame').tap()
    await button('Use this frame').tap()
    await page.getByText('Library cover saved',{exact:true}).waitFor()
    const cover=()=>page.evaluate(async()=>{
      const db=await new Promise((ok,fail)=>{
        const req=indexedDB.open('corecut-touch-1')
        req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)
      })
      try{return await new Promise((ok,fail)=>{
        const req=db.transaction('cards').objectStore('cards').getAll()
        req.onsuccess=()=>ok(req.result.find(c=>c.customCover)?.cover)
        req.onerror=()=>fail(req.error)
      })}finally{db.close()}
    })
    const poster=await cover()
    assert.match(poster,/^data:image\/jpeg;base64,/)
    await seek(2.88)
    await clips.nth(1).tap()
    assert.equal(await active(),'Clip 2')
    assert.equal(await page.inputValue('#seek'),'2.88')
    assert.equal(await bar.isVisible(),true)
    assert.equal(await page.locator('#tools').isVisible(),false)
    assert.equal(await button('Volume').count(),0)
    await shot('clip-tools')
    await button('Split').tap()
    assert.deepEqual(await lengths(),['2s','0.88s','1.12s','2s'])
    assert.equal(await active(),'Clip 3')
    await button('Undo').tap()
    assert.deepEqual(await lengths(),['2s','2s','2s'])
    await clips.nth(1).tap()
    await button('Trim').tap()
    await page.getByLabel('End',{exact:true}).evaluate(x=>{x.value=1.5;x.dispatchEvent(new Event('input'))})
    await button('Apply').tap()
    assert.deepEqual(await lengths(),['2s','1.5s','2s'])
    await button('Duplicate').tap()
    assert.deepEqual(await lengths(),['2s','1.5s','1.5s','2s'])
    assert.equal(await active(),'Clip 3')
    await button('Move right').tap()
    assert.deepEqual(await lengths(),['2s','1.5s','2s','1.5s'])
    assert.equal(await button('Move right').getAttribute('aria-disabled'),'true')
    await button('Delete').tap()
    assert.deepEqual(await lengths(),['2s','1.5s','2s'])
    await button('Back to editing tools').tap()
    assert.ok(await page.locator('#tools').isVisible())
    await clips.nth(1).focus()
    await page.keyboard.press('Enter')
    assert.equal(await focused(),'Trim')
    await page.keyboard.press('ArrowRight')
    assert.equal(await focused(),'Split')
    for(const label of ['Reverse','Extract audio','Freeze','Trim left','Trim right'])
      assert.equal(await page.locator('#clipTools').getByRole('button',{name:label,exact:true}).count(),1)
    await page.keyboard.press('End')
    assert.equal(await focused(),'Remove background')
    await page.keyboard.press('Home')
    assert.equal(await focused(),'Back')
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#tools').isVisible())
    assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Clip 2')
    await seek(2.6)
    await clips.nth(1).tap()
    await seek(4.2)
    assert.equal(await bar.isVisible(),false)
    await clips.nth(2).tap()
    await page.locator('#screen').tap()
    assert.ok(await page.locator('#tools').isVisible())
    await button('Back to projects').tap()
    await page.locator('[data-page=create]').tap()
    await page.locator('#recents .recent-label').first().tap()
    await clips.first().waitFor()
    assert.deepEqual(await lengths(),['2s','1.5s','2s'])
    assert.equal(await bar.isVisible(),false)
    assert.equal(await cover(),poster)
    await clips.first().tap()
    // Inject equivalent insets at the CSS variable boundary. A platform
    // that already insets the window reports zero additional space.
    for(const [width,height,top,bottom] of [[320,568,0,0],[375,812,44,34],[393,852,59,34],
      [430,932,62,34],[844,390,0,21],[568,320,0,0],[768,1024,20,20],[1366,768,0,0]]){
      await page.setViewportSize({width,height})
      const geometry=await page.evaluate(async([top,bottom])=>{
        const css=document.documentElement.style
        css.setProperty('--top',top+'px')
        css.setProperty('--safe',bottom+'px')
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
        const box=s=>document.querySelector(s).getBoundingClientRect()
        const bar=box('#editor .bar'),tools=box('#clipTools'),preview=box('.stage')
        return [bar.top,bar.bottom<=preview.top+1,tools.bottom,innerHeight,
          box('#exitClip').bottom<=innerHeight-bottom+1,document.documentElement.scrollWidth<=innerWidth+1,
          box('.tracks').bottom<=tools.top+1,box('#editor').top]
      },[top,bottom])
      const [y,head,foot,h,safe,fits,tracks,edge]=geometry
      assert.ok(y===top&&head&&Math.abs(foot-h)<=1&&safe&&fits&&tracks&&edge===0,width+' '+JSON.stringify(geometry))
    }
    await button('Back to projects').click()
    await page.locator('#demo').click()
    await clips.first().tap()
    assert.equal(await button('Delete').getAttribute('aria-disabled'),'true')
    await button('Delete').evaluate(b=>b.click())
    assert.deepEqual(await lengths(),['4s'])
    await button('Play').click()
    assert.equal(await bar.isVisible(),false)
    await button('Pause').click()
    if(engine===chromium&&await page.evaluate(()=>typeof VideoEncoder==='function')){
      await button('Back to projects').click()
      // Generate a two-second silent WebM in memory for video-only controls.
      const fixture=await page.evaluate(async()=>{
        const {renderPhotos}=await import('./webm.js')
        const c=document.createElement('canvas'),ctx=c.getContext('2d')
        const movie=await renderPhotos(c,2,24,t=>ctx.fillRect(t*50,10,4,4),()=>{},new AbortController().signal)
        return movie?Array.from(new Uint8Array(await movie.arrayBuffer())):null
      })
      if(fixture){
        const chooser=page.waitForEvent('filechooser')
        await button('New video').click()
        await (await chooser).setFiles({name:'Test.webm',mimeType:'video/webm',buffer:Buffer.from(fixture)})
        await clips.first().tap()
        await button('Duplicate').tap()
        await button('Volume').tap()
        await page.getByLabel('Volume',{exact:true}).evaluate(x=>{x.value=35;x.dispatchEvent(new Event('input'))})
        await button('Apply').tap()
        await button('Speed').tap()
        await page.getByLabel('Playback speed').evaluate(x=>{x.value=2;x.dispatchEvent(new Event('input'))})
        await button('Apply').tap()
        assert.deepEqual(await lengths(),['2s','1s'])
        await button('Volume').tap()
        assert.equal(await page.getByLabel('Volume',{exact:true}).inputValue(),'35')
        await button('Close').tap()
        await clips.first().tap()
        await button('Volume').tap()
        assert.equal(await page.getByLabel('Volume',{exact:true}).inputValue(),'100')
        await button('Close').tap()
        console.log('PASS two independent video volume and speed settings')
      }
    }
    assert.deepEqual(errors,[])
    await page.close()
    console.log('PASS',engine.name(),'clip selection, split, trim, duplicate, move, delete, keyboard, restore and eight viewport checks')
  }finally{
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,10000).unref())])
  }
}
check().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
