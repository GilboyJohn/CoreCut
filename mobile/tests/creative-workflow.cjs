// SPDX-License-Identifier: AGPL-3.0-or-later
// node tests/creative-workflow.cjs [synthetic screenshot directory]
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright-core')
const root=path.resolve(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base='http://[::1]:49732/'
function silence(){
  const b=Buffer.alloc(16044)
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
  b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32)
  b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(16000,40)
  return {name:'Field recording.wav',mimeType:'audio/wav',buffer:b}
}
async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,args:['--disable-gpu','--mute-audio']})
  const out=process.argv[2]
  let page
  try{
    page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
    page.setDefaultTimeout(25000)
    await page.route(/^https?:/,r=>{
      const u=r.request().url(),file=u.slice(base.length)||'index.html'
      if(!u.startsWith(base)||!files.has(file)){errors.push('Unexpected request');return r.abort()}
      return r.fulfill({path:path.join(root,file)})
    })
    const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
    const tap=(name,scope)=>button(name,scope).click()
    const choose=async(name,file)=>{
      const [picker]=await Promise.all([page.waitForEvent('filechooser'),tap(name)])
      await picker.setFiles(file)
    }
    const snap=async name=>{
      if(!out)return
      await page.locator('#notice').waitFor({state:'hidden'})
      await page.screenshot({path:path.join(out,name+'.png')})
    }
    const seek=t=>page.locator('#seek').evaluate((x,t)=>{x.value=t;x.dispatchEvent(new Event('input'))},t)
    const frame=()=>page.locator('#screen').evaluate(c=>c.toDataURL())
    const clips=page.locator('#cueLane button')
    const events=page.locator('#cueTools')
    const open=async()=>{
      await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
      await page.locator('#recents button').first().waitFor()
    }
    await open()
    await page.locator('[data-page=templates]').click()
    await page.locator('#gallery button').first().click()
    const name=await page.textContent('#heading')
    await tap('Favorite template')
    await snap('template-reel')
    await tap('Next template')
    assert.notEqual(await page.textContent('#heading'),name)
    await page.locator('.template-reel').evaluate(el=>{el.scrollTop=0})
    await page.waitForFunction(name=>document.getElementById('heading').textContent===name,name)
    assert.equal(await button('Favorite template').getAttribute('aria-pressed'),'true')
    for(const [width,height] of [[320,568],[844,390],[390,844]]){
      await page.setViewportSize({width,height})
      const inside=await page.locator('.template-actions').evaluate(e=>{
        const rect=e.getBoundingClientRect()
        return rect.width<=innerWidth+1&&rect.bottom<=innerHeight+1
      })
      assert.ok(inside,'template controls fit at '+width)
      assert.ok(await page.evaluate(()=>document.querySelector('.template-rail').getBoundingClientRect().bottom<=
        document.querySelector('.template-actions').getBoundingClientRect().top),'template actions are never covered')
    }
    await tap('Orbit remix')
    await page.locator('.orbit-sample').waitFor()
    await tap('Try template')
    await button('Clip 1').waitFor()
    assert.equal(await page.textContent('#rename'),'Orbit recap')
    await seek(1)
    const first=await frame()
    await seek(2)
    assert.ok(first!==await frame())
    await snap('orbit-recap')
    await tap('Back to projects')
    await tap('Favorites',page.locator('#templates'))
    assert.equal(await page.locator('#gallery button').count(),1)
    await page.locator('[data-page=create]').click()
    await page.locator('#demo').click()
    await button('Clip 1').waitFor()
    console.log('PASS template, next, swipe, favorites, orbit preview')
    await tap('Captions')
    await tap('Caption templates')
    await tap('Spotlight')
    await tap('Apply')
    const text='1\n00:00:00,000 --> 00:00:02,000\nFollow the coastal path\n\n2\n00:00:02,000 --> 00:00:03,000\nFresh air'
    await choose('Import SRT',{name:'Harbor.srt',mimeType:'text/plain',buffer:Buffer.from(text)})
    await clips.first().waitFor()
    assert.equal(await clips.count(),2)
    await seek(1)
    await clips.first().click()
    await snap('caption-segments')
    await tap('Split',events)
    assert.equal(await clips.count(),3)
    await tap('Undo')
    assert.equal(await clips.count(),2)
    await clips.first().click()
    await tap('Style',events)
    await tap('Lemon')
    await page.getByRole('checkbox',{name:'Apply to all captions'}).check()
    await tap('Apply')
    await clips.last().click()
    await tap('Duplicate',events)
    assert.equal(await clips.count(),3)
    await clips.last().click()
    await tap('Delete',events)
    assert.equal(await clips.count(),2)
    await clips.first().click()
    await page.keyboard.press('Escape')
    assert.ok(await button('Captions').isVisible())
    await tap('Back to projects')
    await page.locator('#recents button').first().click()
    await clips.first().waitFor()
    await clips.first().click()
    await tap('Style',events)
    assert.equal(await button('Lemon').getAttribute('aria-pressed'),'true')
    await tap('Close')
    await tap('Back to editing tools')
    console.log('PASS caption segments, split, style, undo, duplicate, remove, Escape, reopen')
    await tap('Audio')
    await tap('Browse sounds')
    if(engine===chromium){
      await choose('Choose audio file',silence())
      await button('Use sound').waitFor()
      await snap('browse-sounds')
      await tap('Use sound')
      await page.locator('#soundtrack.loaded').waitFor()
      await tap('Undo')
    }else{
      await tap('Extract audio')
      await button('Choose video').waitFor()
      await tap('Close')
    }
    await tap('AutoCut looks')
    await tap('Daily')
    await page.locator('.look-options button').nth(2).click()
    await tap('Cancel')
    assert.ok(await button('Play').isVisible())
    await tap('Back to projects')
    await choose('Retouch',path.join(root,'sample.jpg'))
    const bar=page.locator('#portraitTools')
    await bar.waitFor()
    await snap('portrait-tools')
    for(const name of ['Face','Body','Hair']){
      await tap(name,bar)
      await page.locator('.retouch-frame').click()
      await tap('Apply')
    }
    await tap('Edit more')
    await tap('Back to projects')
    await choose('Edit photo',path.join(root,'sample.jpg'))
    await button('Zoom photo preview').waitFor()
    const canvas=page.locator('#screen'),px=await frame()
    await tap('Zoom photo preview')
    assert.match(await canvas.evaluate(e=>e.style.transform),/scale\(2\)/)
    assert.ok(px===await frame())
    await tap('Enhance')
    await tap('Extra detail')
    await snap('detail-levels')
    await tap('Apply enhancement')
    await tap('Compare with original')
    assert.ok(await page.locator('.photo-source').isVisible())
    await tap('Compare with original')
    await tap('Undo')
    assert.ok(px===await frame())
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),'sound browser, AutoCut cancel, photo detail, comparison and viewport')
  }catch(e){
    if(page&&out)await page.screenshot({path:path.join(out,'workflow-failure.png'),timeout:5000}).catch(()=>{})
    throw e
  }finally{
    await Promise.race([browser.close(),new Promise(r=>setTimeout(r,5000))])
  }
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
