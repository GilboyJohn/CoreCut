// SPDX-License-Identifier: AGPL-3.0-or-later
// Serve mobile/www at 127.0.0.1:49627. Only synthetic local fixtures are used.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const output=process.argv[2]
const picture=path.join(__dirname,'../www/sample.jpg')
const fixture=require('../examples/bay-walk.json')
async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch(engine===webkit?{headless:true}:{executablePath:process.env.CHROME,headless:true,
    timeout:120000,args:['--disable-gpu','--renderer-process-limit=2']})
  try{
    for(const [width,height,reducedMotion] of [[390,844,'no-preference'],[1440,900,'reduce'],[320,568,'reduce']]){
      // Exercise the compact importer on touch devices, including large tablets.
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion,hasTouch:true,isMobile:true})
      const page=await ctx.newPage(),errors=[]
      // Hold the first real index result until the test has checked the picker.
      await page.addInitScript(()=>{
        const getAll=IDBObjectStore.prototype.getAll
        IDBObjectStore.prototype.getAll=function(...args){
          if(this.name==='cards'){
            const button=document.getElementById('migrate')
            if(button&&!button.disabled)throw Error('Import available before the library is ready')
          }
          const req=getAll.apply(this,args)
          if(this.name==='cards'&&!sessionStorage.getItem('indexChecked')){
            sessionStorage.setItem('indexChecked','1')
            req.addEventListener('success',event=>{
              event.stopImmediatePropagation()
              window.finishIndex=()=>req.onsuccess.call(req,event)
            },{once:true})
          }
          return req
        }
      })
      page.setDefaultTimeout(30000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:49627/'))errors.push(r.url())})
      const click=name=>page.getByRole('button',{name,exact:true}).click()
      const choose=async (name,value)=>{
        const p=page.waitForEvent('filechooser')
        await click(name)
        await (await p).setFiles(value)
      }
      const shot=async name=>{
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false)
        if(output&&width===390&&engine===chromium)await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'})
      }
      await page.goto('http://127.0.0.1:49627/',{waitUntil:'domcontentloaded',timeout:120000})
      await page.waitForFunction(()=>typeof window.finishIndex==='function')
      assert.equal(await page.locator('#migrate').isDisabled(),true)
      await page.locator('#migrate').evaluate(button=>button.click())
      assert.equal(await page.locator('#sheet').isVisible(),false)
      await page.evaluate(()=>window.finishIndex())
      await page.locator('#recents .all-projects').waitFor()
      assert.equal(await page.locator('#migrate').isEnabled(),true)
      await click('Import from CapCut')
      await shot('import')
      if(reducedMotion==='reduce')assert.equal(await page.locator('#sheet').evaluate(el=>getComputedStyle(el).animationName),'none')
      await choose('Choose draft JSON',{name:'draft_content.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))})
      await page.getByText('Review import',{exact:true}).waitFor()
      await shot('review')
      await choose('Link media and import',picture)
      await page.locator('#clips button').last().waitFor()
      assert.equal(await page.locator('#clips button').count(),2)
      await page.getByText('Imported as a new project.',{exact:false}).waitFor()
      await click('Effects')
      await click('Vignette')
      await shot('effects')
      await click('Apply')
      await click('Keyframe')
      await click('Smooth')
      await click('Apply')
      await click('Transitions')
      await click('Iris')
      await click('Apply')
      await click('Back to projects')
      await page.locator('#recents .recent-label').first().waitFor()
      await page.reload()
      await page.locator('#recents button:not(.all-projects)').first().click()
      await page.locator('#clips button').first().waitFor()
      assert.equal(await page.locator('#clips button').count(),2)
      assert.equal(await page.locator('#rename').textContent(),'Bay walk')
      await click('Effects')
      assert.equal(await page.getByRole('button',{name:'Vignette',exact:true}).getAttribute('aria-pressed'),'true')
      await page.keyboard.press('Escape')
      await click('Back to projects')
      const ambiguous=structuredClone(fixture)
      ambiguous.materials.videos.push({id:'q',path:'other/sample.jpg'})
      ambiguous.tracks[0].segments[1].material_id='q'
      await click('Import from CapCut')
      await choose('Choose draft JSON',{name:'draft_content.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(ambiguous))})
      await page.locator('#sheet [aria-live="polite"]').filter({hasText:'Different sources share a filename'}).waitFor()
      assert.equal(await page.getByRole('button',{name:'Link media and import'}).count(),0)
      assert.equal(await page.locator('#drafts article').count(),1)
      await shot('duplicate-source')
      await choose('Choose draft JSON',{name:'draft_content.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))})
      await page.getByText('Review import',{exact:true}).waitFor()
      await page.keyboard.press('Escape')
      await click('Import from CapCut')
      await choose('Choose draft JSON',{name:'draft_info.json',mimeType:'application/json',buffer:Buffer.from('unreadable')})
      await page.getByText(/unreadable or encrypted/).waitFor()
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('#drafts article').count(),1)
      assert.deepEqual(errors,[])
      console.log('PASS',engine.name(),width,'local import, effects, easing, transition, restore, encrypted fallback, reduced-motion preference')
      await ctx.close()
    }
  }finally{await Promise.race([browser.close(),new Promise(r=>setTimeout(r,5000))])}
}
check().then(()=>process.exit(0),error=>{console.error(error);process.exit(1)})
