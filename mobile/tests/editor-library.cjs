// SPDX-License-Identifier: AGPL-3.0-or-later
// node mobile/tests/editor-library.cjs [directory for captures of the local sample]
const {chromium,webkit}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const dir=path.join(__dirname,'../www'),files=new Set(fs.readdirSync(dir))
const base='http://[::1]:49231/touch/',out=process.argv[2]
const engine=process.env.TOUCH_WEBKIT?webkit:chromium
async function check(){
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--mute-audio','--renderer-process-limit=2','--disable-quic']})
  const page=await browser.newPage({viewport:{width:1440,height:932},serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>{errors.push(e.message);console.error('Page error',e.message)})
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),name=url.slice(base.length)||'index.html'
    if(!url.startsWith(base)||!files.has(name)){errors.push('Unexpected resource request');return route.abort()}
    return route.fulfill({path:path.join(dir,name)})
  })
  const q=s=>page.locator(s),pane=q('.wb-content')
  const button=(name,scope=pane)=>scope.getByRole('button',{name,exact:true})
  const click=(name,scope)=>button(name,scope).click()
  const panel=name=>click(name,q('.wb-rail'))
  const save=async()=>{await page.waitForFunction(()=>!document.getElementById('editor').inert);await page.getByText('Saved locally',{exact:true}).waitFor()}
  const draft=async()=>{await save();return page.evaluate(async()=>(await (await import('./media.js')).read('edits'))[0])}
  const fonts=async target=>{
    const loaded=await q(target).evaluate(async n=>{
      await document.fonts.ready
      return [getComputedStyle(n).fontFamily,(await document.fonts.load('14px "CoreCut Inter"'))[0]?.status]
    })
    assert.match(loaded[0],/CapCut Sans Text.*CoreCut Inter/)
    assert.equal(loaded[1],'loaded')
  }
  const shot=async name=>{
    if(!out)return
    await page.mouse.move(1,1)
    await q('#notice').waitFor({state:'hidden'})
    await page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'})
  }
  try{
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await q('.wb-create:enabled').waitFor()
    await fonts('.wb-create')
    await shot('home')
    await click('Create new',q('#home'))
    await shot('blank')
    await panel('Audio')
    await button('Sound effects').waitFor()
    await q('.audio-listen').first().waitFor()
    await panel('Elements')
    assert.equal(await q('.mat-tile').count(),124)
    await click('Favorite Tidal pull')
    await click('Show favorite elements')
    assert.equal(await q('.mat-tile').count(),1)
    await click('Tidal pull')
    await q('#editor.wb-mode').waitFor()
    assert.equal((await draft()).clips[0].effect,'Ripple lens')
    await fonts('.wb-rail button:first-child')
    await click('Favorite Tidal pull')
    await page.locator('#seek').fill('1')
    await page.waitForFunction(()=>document.querySelectorAll('.mat-tile canvas[data-ready]').length>=6)
    await shot('elements')
    await page.getByLabel('Search elements').fill('Lupines')
    assert.equal(await q('.mat-tile').count(),1)
    await click('Lupines')
    assert.equal((await draft()).clips.length,2)
    await click('Undo',q('#editor'))
    assert.equal((await draft()).clips.length,1)
    await click('Bird portrait')
    await click('Apply',q('#sheet'))
    assert.ok((await draft()).overlay.key)
    await click('Undo',q('#editor'))
    await click('Flash')
    await click('Apply',q('#sheet'))
    const stamp=(await draft()).overlay.key
    await click('Daisy')
    await click('Cancel',q('#sheet'))
    assert.equal((await draft()).overlay.key,stamp)
    await click('Undo',q('#editor'))
    assert.equal((await draft()).overlay,null)
    console.log('Applied a motion clip, a photo and a transparent stamp. Cancel and Undo preserved the edit.')
    await panel('Audio')
    const audio=await page.evaluate(()=>!!globalThis.AudioContext)
    let sound
    if(audio){
      await click('Preview Pocket Sun')
      await page.waitForFunction(()=>document.querySelector('.audio-listen.playing small')?.textContent.includes('BPM'))
      await click('Stop preview Pocket Sun')
    }else{
      assert.equal(engine,webkit)
      await click('Save WAV Pocket Sun')
      await button('Save to device',q('#sheet')).waitFor()
      const [download]=await Promise.all([page.waitForEvent('download'),click('Save to device',q('#sheet'))])
      const wav=fs.readFileSync(await download.path())
      assert.equal(wav.toString('ascii',0,4),'RIFF')
      assert.equal(wav.length,44+48000*10*4)
      await click('Back to editor',q('#sheet'))
      console.log('Verified the WAV fallback when Web Audio is absent.')
    }
    await click('Favorite Pocket Sun')
    await click('Show favorite sounds')
    assert.equal(await q('.audio-listen').count(),1)
    await click('Show favorite sounds')
    await shot('music')
    if(audio){
      await click('Add Pocket Sun')
      sound=(await draft()).sound.key
      await click('Sound effects')
      await q('.audio-item').first().waitFor()
      await shot('sounds')
      await click('Risers',q('.audio-categories'))
      await q('.audio-order').selectOption('Longest')
      await q('.audio-item').first().locator('button').last().click()
      await click('Cancel',q('#sheet'))
      assert.equal((await draft()).sound.key,sound)
      await q('.audio-item').first().locator('button').last().click()
      await click('Replace soundtrack',q('#sheet'))
      assert.notEqual((await draft()).sound.key,sound)
      await click('Undo',q('#editor'))
      assert.equal((await draft()).sound.key,sound)
      console.log('Music preview, favorites, category, sort, SFX replace, cancellation and undo passed.')
    }
    await panel('Brand kit')
    await click('New brand kit')
    await q('#sheet input').fill('Saltwater Studio')
    await click('Create kit',q('#sheet'))
    await page.getByLabel('Title typeface').selectOption('serif')
    await q('.kit-palette button').nth(3).click()
    await shot('brand')
    await click('Add branded title')
    await q('#sheet textarea').fill('High tide')
    await click('Apply',q('#sheet'))
    const title=(await draft()).titles[0]
    assert.equal(title.color,'#fe6949')
    assert.equal(title.font,'serif')
    await panel('Elements')
    await page.getByLabel('Search elements').fill('Brand solid')
    const brandSample=button('Brand solid').locator('canvas[data-ready]')
    await brandSample.waitFor()
    assert.deepEqual(await brandSample.evaluate(canvas=>
      [...canvas.getContext('2d').getImageData(10,10,1,1).data]),[254,105,73,255])
    await click('Brand solid')
    assert.equal((await draft()).clips.length,2)
    await click('Undo',q('#editor'))
    assert.equal((await draft()).clips.length,1)
    await click('CoreCut',q('#editor'))
    await q('.wb-projects .wb-card').first().waitFor()
    await page.reload({waitUntil:'domcontentloaded'})
    await q('.wb-projects .wb-card').first().click()
    assert.equal((await draft()).sound?.key,sound)
    await panel('Brand kit')
    assert.equal(await q('.kit-select option:checked').innerText(),'Saltwater Studio')
    assert.equal(await page.getByLabel('Title typeface').inputValue(),'serif')
    await click('Edit kit')
    await click('Delete kit',q('#sheet'))
    await click('Delete kit',q('#sheet'))
    assert.equal((await draft()).titles[0].font,'serif')
    await panel('Audio')
    await click('Show favorite sounds')
    await button(audio?'Preview Pocket Sun':'Save WAV Pocket Sun').waitFor()
    assert.equal(await q('.audio-listen').count(),1)
    console.log('Reopened saved sound, titles and brand settings. Removing the kit left the project intact.')
    for(const width of [960,1180,1440,1920]){
      await page.setViewportSize({width,height:width===960?560:900})
      for(const name of ['Brand kit','Elements','Audio']){
        await panel(name)
        if(name==='Audio')await q('.audio-item').first().waitFor()
        const overflow=await pane.evaluate(n=>n.scrollWidth-n.clientWidth)
        assert.ok(overflow<=1,name+' overflow at '+width+': '+overflow)
      }
    }
    await page.setViewportSize({width:390,height:844})
    await q('.wb-shell').waitFor({state:'hidden'})
    await fonts('#editor')
    await shot('phone')
    await page.setViewportSize({width:1366,height:820})
    await q('#editor.wb-mode').waitFor()
    assert.equal((await draft()).clips[0].effect,'Ripple lens')
    assert.deepEqual(errors,[])
    console.log('Tested offline font, kit validation, layout, network isolation and compact return.')
  }catch(error){
    await shot('failed').catch(()=>{})
    throw error
  }finally{
    await page.close().catch(()=>{})
    let timer
    try{await Promise.race([browser.close(),new Promise(resolve=>{timer=setTimeout(()=>{console.warn('Browser took more than 15 seconds to close');resolve()},15000)})])}
    finally{clearTimeout(timer)}
  }
}
check().then(()=>process.exit(0),err=>{console.error(err);process.exit(1)})
