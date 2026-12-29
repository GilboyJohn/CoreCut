// SPDX-License-Identifier: AGPL-3.0-or-later
// node mobile/tests/media-picker.cjs [optional synthetic screenshot folder]
const {chromium,webkit}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const dir=path.join(__dirname,'../www'),out=process.argv[2]
const local='http://127.0.0.1:49657/'
const names=new Set(fs.readdirSync(dir))

async function pictures(){
  const art=new Image()
  art.src='scenes.webp'
  await art.decode()
  const c=document.createElement('canvas')
  c.width=240;c.height=320
  const ctx=c.getContext('2d'),w=art.width/4,h=art.height/3
  return Array.from({length:12},(_,i)=>{
    ctx.drawImage(art,i%4*w+4,Math.floor(i/4)*h+4,w-8,h-8,0,0,c.width,c.height)
    return c.toDataURL('image/jpeg',.9).split(',')[1]
  })
}

async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch({headless:true,timeout:90000,...(engine===chromium?
    {executablePath:process.env.CHROME,args:['--disable-gpu','--renderer-process-limit=2']}: {})})
  try{
    const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844},
      reducedMotion:'reduce',serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route(/^https?:/,route=>{
      const url=route.request().url(),file=url.slice(local.length)||'index.html'
      if(!url.startsWith(local)||!names.has(file)){
        errors.push('Unexpected request')
        return route.abort()
      }
      return route.fulfill({path:path.join(dir,file)})
    })
    page.setDefaultTimeout(30000)
    await page.goto(local,{waitUntil:'domcontentloaded',timeout:90000})
    console.log('Opened CoreCut with bundled assets')
    await page.locator('#recents button').first().waitFor()
    const files=(await page.evaluate(pictures)).map((data,i)=>({
      name:'Scene '+i+'.jpg',mimeType:'image/jpeg',buffer:Buffer.from(data,'base64')
    }))
    const picker=page.locator('#mediaPicker')
    const button=(name,scope=picker)=>scope.getByRole('button',{name,exact:true})
    const tap=name=>button(name).click()
    const select=async(name,batch,scope=page)=>{
      const [choice]=await Promise.all([page.waitForEvent('filechooser'),button(name,scope).click()])
      await choice.setFiles(batch)
      await picker.waitFor()
      await picker.locator('.pick-cell img').last().waitFor()
    }
    const tray=()=>picker.locator('.pick-slot>button:first-child').evaluateAll(
      list=>list.map(x=>x.getAttribute('aria-label')))
    const shot=async name=>{if(out)await page.screenshot({path:path.join(out,name+'.png')})}
    await select('New video',files)
    console.log('Opened selection')
    await picker.locator('.pick-cell img').nth(11).waitFor()
    await tap('Videos')
    await picker.locator('.pick-empty').waitFor()
    await tap('Photos')
    await tap('Remove slot 2')
    assert.match((await tray())[1],/Scene 2/)
    await tap('Move earlier')
    assert.match((await tray())[0],/Scene 2/)
    await tap('Undo')
    await tap('Undo')
    assert.equal((await tray()).length,12)
    await tap('All')
    for(const [width,height] of [[320,640],[768,960],[844,390],[1440,900],[390,844]]){
      await page.setViewportSize({width,height})
      await shot('picker-'+width)
      const overflow=await picker.evaluate(d=>Math.max(d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight))
      assert.ok(overflow<=1,'Picker exceeds '+width+' by '+overflow)
    }
    await page.keyboard.press('Escape')
    console.log('Checked five widths')
    await picker.waitFor({state:'detached'})
    assert.ok(await page.locator('#editor').isHidden())
    const assets=()=>page.evaluate(async()=>[...(await import('./media.js')).assets.values()].map(a=>a.file.name))
    assert.deepEqual(await assets(),[])
    await select('New video',files.slice(0,2))
    await tap('Move later')
    await tap('Next')
    await page.locator('#editor:not([hidden])').waitFor()
    assert.deepEqual(await assets(),['Scene 1.jpg','Scene 0.jpg'])
    await button('Back to projects',page).click()
    await page.locator('[data-page=templates]').click()
    await page.locator('#gallery button').first().click()
    await select('Use template',files.slice(0,2))
    assert.match((await tray())[2],/Scene 0/)
    await tap('Undo')
    assert.ok(await button('Next').isDisabled())
    await tap('Repeat to fill empty slots')
    assert.ok(await button('Next').isEnabled())
    await tap('Remove slot 3')
    await select('Add media',files.slice(2),picker)
    await picker.locator('.pick-cell img').nth(11).waitFor()
    assert.match((await tray())[2],/Scene 2/)
    await picker.locator('.pick-slot>button:first-child').nth(2).click()
    await picker.locator('.pick-cell').first().click()
    await shot('picker-template')
    await tap('Next')
    await page.locator('#editor:not([hidden])').waitFor()
    await button('Clip 3',page).click()
    assert.ok(Number(await page.locator('#seek').inputValue())>4.48,'review beyond entrance flash')
    await shot('review-slots')
    const [replacement]=await Promise.all([page.waitForEvent('filechooser'),button('Replace',page).click()])
    await replacement.setFiles(files[0])
    await page.locator('#undo:enabled').waitFor()
    await button('Undo',page).click()
    await button('Edit more',page).click()
    assert.equal(await page.locator('#seek').getAttribute('max'),'6')
    await button('Back to projects',page).click()
    await select('Auto cut',files)
    await picker.locator('.pick-cell img').nth(11).waitFor()
    await tap('Pick for me')
    assert.equal((await tray()).length,8)
    await shot('picker-autocut')
    await tap('Undo')
    assert.equal((await tray()).length,12)
    await tap('AutoCut')
    await page.locator('#editor:not([hidden])').waitFor()
    await page.locator('.looks-shelf button').filter({hasText:'Cancel'}).click()
    assert.equal(await page.locator('#seek').getAttribute('max'),'24')
    assert.deepEqual(errors,[])
    console.log('PASS local gallery, filtering, cancellation, move, Undo, repeat, add, Next and AutoCut across five sizes')
  }finally{
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,5000))])
  }
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
