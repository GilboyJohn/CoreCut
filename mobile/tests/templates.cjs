// SPDX-License-Identifier: AGPL-3.0-or-later
// Serve only checked-in files to isolated temporary browser profiles.
const {chromium,webkit}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path')
const root=path.join(__dirname,'../www')
const files=new Set(require('node:fs').readdirSync(root))
const url='http://127.0.0.1:49627/'
async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch({headless:true,timeout:90000,...(engine===chromium?
    {executablePath:process.env.CHROME,args:['--disable-gpu','--renderer-process-limit=2']}: {})})
  try{
    const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'no-preference',serviceWorkers:'block'})
    await context.route(/^https?:/,route=>{
      const target=route.request().url(),name=target.slice(url.length)||'index.html'
      if(!target.startsWith(url)||!files.has(name))return route.abort()
      return route.fulfill({path:path.join(root,name)})
    })
    const page=await context.newPage(),errors=[]
    page.setDefaultTimeout(30000)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url))errors.push('external request')})
    const shot=async name=>{
      if(!process.argv[2])return
      if(name!=='splash')await page.locator('#notice').waitFor({state:'hidden'})
      await page.screenshot({path:path.join(process.argv[2],name+'.png')})
    }
    // Pause only the capture session's CSS clock for a repeatable mid-launch view.
    await page.addInitScript(()=>{
      document.addEventListener('DOMContentLoaded',()=>{
        if(!sessionStorage.captured){
          sessionStorage.captured='1'
          for(const a of document.getAnimations())if(a.animationName?.match(/^(cut-in|leave-launch|word-in|scrub-in)$/)){
            a.pause();a.currentTime=700
          }
        }
      })
    })
    await page.goto(url)
    console.log('Loaded local editor')
    const button=name=>page.getByRole('button',{name,exact:true})
    const click=name=>button(name).click()
    const tabs=()=>page.locator('[data-page=templates]').click()
    await page.locator('#recents button').first().waitFor()
    const mark=page.locator('#splash img')
    await mark.waitFor()
    const rect=await mark.boundingBox()
    assert.ok(Math.abs(rect.x+rect.width/2-195)<1)
    await shot('splash')
    await page.evaluate(()=>document.getAnimations().forEach(a=>a.play()))
    await page.locator('#splash').waitFor({state:'hidden'})
    await tabs()
    await page.locator('#gallery button').first().waitFor()
    assert.equal(await page.locator('#gallery button').count(),24)
    await shot('templates')
    await click('Show more')
    const cards=page.locator('#gallery button')
    assert.equal(await cards.count(),48)
    assert.ok(await cards.nth(24).evaluate(b=>b.matches(':focus')))
    const search=page.locator('#query')
    await search.fill('Field notes')
    assert.equal(await cards.count(),24)
    assert.ok((await cards.allTextContents()).every(text=>text.includes('Field notes')))
    assert.equal(await button('Show more').isVisible(),false)
    await cards.first().click()
    await click('Preview')
    const play=page.locator('.sample-play .still').first()
    await play.waitFor()
    const startFrame=await play.getAttribute('class')
    await page.waitForFunction(start=>document.querySelector('.sample-play .still')?.className!==start,startFrame,{timeout:6500})
    await click('Back')
    await page.keyboard.press('Escape')
    await search.fill('')
    await click('Split screen')
    assert.equal(await page.locator('#gallery button').count(),8)
    await shot('split-templates')
    await page.locator('#gallery button').nth(2).click()
    await click('Try template')
    await page.locator('#editor:not([hidden])').waitFor()
    const pixels=()=>page.locator('#screen').evaluate(canvas=>canvas.toDataURL())
    const before=await pixels()
    assert.ok(before.length>2000)
    await shot('split-editor')
    await click('Clip 1')
    await click('Replace pane')
    await button('Photo 2').waitFor()
    await page.locator('#dismiss').click()
    await click('Back to editing tools')
    console.log('Rendered grid')
    await click('Edit')
    await click('Replace a pane')
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),click('Photo 2')])
    await picker.setFiles(path.join(__dirname,'../www/sample.jpg'))
    await page.locator('#sheet').waitFor({state:'hidden'})
    const after=await pixels()
    assert.notEqual(before,after)
    await page.locator('#undo').click()
    assert.equal(before,await pixels())
    await page.locator('#redo').click()
    assert.equal(after,await pixels())
    await click('Back to projects')
    await page.waitForSelector('#templates:not([hidden])')
    console.log('Saved grid')
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.reload()
    await page.locator('#recents button').first().waitFor()
    assert.equal(await page.locator('#splash').count(),0)
    await page.locator('#recents button').first().click()
    await page.locator('#editor:not([hidden])').waitFor()
    assert.equal(after,await pixels())
    await click('Back to projects')
    await tabs()
    const [json]=await Promise.all([page.waitForEvent('filechooser'),click('Import CapCut layout')])
    const content={materials:{texts:[{id:'t',content:'Private draft words'}]},tracks:[{type:'text',segments:[{material_id:'t',target_timerange:{duration:3000000,start:0}}]}]}
    await json.setFiles({name:'draft_content.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(content))})
    await page.locator('#fields input').fill('Harbor titles')
    await click('Save layout')
    assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('Private draft words')))
    await page.reload()
    await page.locator('#recents button').first().waitFor()
    await tabs()
    await click('Saved')
    await page.locator('#gallery button').first().click()
    await click('Try template')
    await page.locator('#editor:not([hidden])').waitFor()
    assert.equal(await page.textContent('#rename'),'Harbor titles')
    await click('Back to projects')
    await page.waitForSelector('#templates:not([hidden])')
    await page.locator('#gallery button').first().click()
    await click('Remove layout')
    await click('Remove')
    await click('For you')
    for(const width of [320,390,768,1024,1440]){
      await page.setViewportSize({width,height:740})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
    assert.deepEqual(errors,[])
    console.log('PASS launch and reduced motion, gallery, grid pixel change, undo/redo, reopen, layout import and removal, five widths')
  }finally{
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,5000))])
  }
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
