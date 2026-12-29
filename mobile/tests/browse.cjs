// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercise the actual IndexedDB stores and built-in templates on loopback.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch({headless:true,...(engine===chromium?{executablePath:process.env.CHROME,args:['--disable-gpu']}: {})})
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const page=await ctx.newPage(),errors=[]
    page.setDefaultTimeout(16000)
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
    page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:49627/'))errors.push('external request')})
    const button=name=>page.getByRole('button',{name,exact:true})
    const click=name=>button(name).click()
    const tab=name=>page.locator('[data-page='+name+']').click()
    const shot=async name=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow on '+name)
      if(process.argv[2])await page.screenshot({path:path.join(process.argv[2],name+'.png'),animations:'disabled',timeout:20000})
    }
    const settled=()=>page.locator('#recents button').first().waitFor()
    await page.goto('http://127.0.0.1:49627/')
    await settled()
    await shot('welcome')
    await tab('templates')
    await shot('templates')
    await click('Travel')
    await page.fill('#query','drive')
    assert.equal(await page.locator('#gallery button').count(),1)
    await page.selectOption('#times','long')
    await click('Clear filters')
    for(const title of ['Move in color','Two step','Street eats','Island light','Sunset drive']){
      await page.locator('#gallery button').filter({has:page.getByText(title,{exact:true})}).click()
      await click('Try template')
      await page.locator('#editor:not([hidden])').waitFor()
      await page.waitForFunction(()=>!document.querySelector('#sheet').open)
      if(title==='Sunset drive'){
        await click('Effects');await click('Vignette');await click('Apply')
        await shot('editor')
        await page.setViewportSize({width:844,height:390})
        await shot('landscape')
        await page.setViewportSize({width:390,height:844})
        if(engine===chromium){
          await click('Export')
          await page.locator('#fields .primary').click()
          await page.waitForFunction(()=>document.querySelector('.exporting progress')?.value>0)
          await shot('progress')
          await click('Cancel');await click('Stop export')
          await page.waitForSelector('#sheet',{state:'hidden'})
        }
      }
      await click('Back to projects')
      await page.waitForSelector('#templates:not([hidden])')
    }
    await tab('create')
    await shot('home')
    await tab('library')
    await page.waitForFunction(()=>document.querySelectorAll('#drafts article').length===5)
    await shot('library')
    await click('Search projects')
    await page.getByLabel('Project name').fill('drive')
    assert.equal(await page.locator('#drafts article').count(),1)
    await click('Cancel')
    const more=async name=>click('More options for '+name)
    await more('Sunset drive');await click('Rename')
    await page.locator('#fields input').fill('Evening drive')
    await click('Save')
    await more('Evening drive');await click('Add to Favorites')
    await click('Favorites')
    assert.equal(await page.locator('#drafts article').count(),1)
    await more('Evening drive');await click('Move to Trash');await click('Move to Trash')
    await click('Trash');await more('Evening drive');await click('Restore project')
    await click('Projects')
    await page.reload()
    await settled()
    await page.locator('#recents button').first().click()
    await page.waitForSelector('#editor')
    assert.equal(await page.textContent('#rename'),'Evening drive')
    await click('Back to projects');await tab('library')
    await click('Favorites')
    assert.equal(await page.locator('#drafts article').count(),1)
    await more('Evening drive');await click('Move to Trash');await click('Move to Trash')
    await click('Trash');await more('Evening drive');await click('Delete permanently');await click('Delete permanently')
    await click('Projects')
    assert.equal(await page.locator('#drafts article').count(),4)
    for(const width of [320,375,576,768,1280,1920]){
      await page.setViewportSize({width,height:width<600?720:960})
      for(const label of ['library','templates','lab','profile','create']){
        await tab(label)
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' at '+width)
      }
    }
    assert.deepEqual(errors,[])
    console.log('PASS Templates, five real edits, Library actions, reopen, delete and six widths')
  }finally{await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,4000))])}
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
