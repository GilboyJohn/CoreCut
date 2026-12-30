// SPDX-License-Identifier: AGPL-3.0-or-later
// node tests/sound-library.cjs [synthetic screenshot directory]
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright-core')
const root=path.resolve(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base='http://[::1]:49568/'

async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--mute-audio','--renderer-process-limit=2']})
  const out=process.argv[2]
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(20000)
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
    const sheet=page.locator('#sheet'),items=sheet.locator('.sound-results .sound-play')
    const types=page.getByRole('group',{name:'Sound type'}),category=page.getByLabel('Sound category',{exact:true})
    const search=page.getByRole('searchbox',{name:'Search sounds and music'})
    const use=sheet.locator('.sound-add').first(),lane=page.locator('#soundtrack')
    const open=async(wide=false)=>{
      await click('Audio',page.locator(wide?'#editor .wb-rail':'#tools'))
      if(wide){
        const shelf=page.locator('.wb-content')
        await shelf.locator('.audio-listen').first().waitFor()
        const local=shelf.getByText('Add or extract local audio',{exact:true})
        if(!await button('Browse sounds',shelf).isVisible())await local.click()
        await click('Browse sounds',shelf)
      }else await click('Browse sounds')
      await items.first().waitFor()
    }
    await page.addInitScript(()=>{
      // Count real preview starts and stops, including delayed audio decoding.
      window.previewEvents={start:0,stop:0}
      if(!window.AudioBufferSourceNode)return
      for(const method of ['start','stop']){
        const original=AudioBufferSourceNode.prototype[method]
        AudioBufferSourceNode.prototype[method]=function(...args){
          const result=original.apply(this,args)
          window.previewEvents[method]++
          return result
        }
      }
    })
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
    await page.locator('#demo').click()
    await page.locator('#clips button').first().waitFor()
    await open()
    assert.equal(await items.count(),16)
    const original=await items.first().innerText()
    await click('Next sounds')
    assert.notEqual(await items.first().innerText(),original)
    assert.equal(await items.count(),16)
    await click('Previous sounds')
    assert.equal(await items.first().innerText(),original)
    await search.fill('no_such_query_345')
    assert.equal(await items.count(),0)
    await click('Clear filters')
    const effect=await page.evaluate(async()=>(await import('./sound-bank.js')).soundBank.find(s=>s.kind==='sfx'))
    await click('SFX · Sound effects',types)
    await category.selectOption(effect.category)
    await search.fill(effect.tags[0].toUpperCase()+' '+effect.name)
    assert.ok((await items.first().innerText()).includes(effect.name))
    await click('Originals')
    assert.equal(await page.locator('.sound-browser>ul li').count(),0)
    await click('Extract audio')
    await button('Choose video').waitFor()
    await click('Library')
    await click('All',types)
    for(const [width,height] of [[320,568],[375,667],[768,1024],[844,390],[390,844]]){
      await page.setViewportSize({width,height})
      assert.ok(await sheet.evaluate(s=>s.scrollWidth<=s.clientWidth+1),'sheet fits '+width)
      assert.ok(await items.first().evaluate(b=>b.clientWidth>90))
      await page.evaluate(()=>document.documentElement.style.fontSize='32px')
      assert.ok(await sheet.evaluate(s=>s.scrollWidth<=s.clientWidth+1),'sheet fits enlarged text '+width)
      await page.evaluate(()=>document.documentElement.style.fontSize='')
    }
    await shot('sound-library')
    await click('SFX · Sound effects',types)
    await shot('sound-effects')
    await category.selectOption('Wildlife')
    await search.fill('frog chorus')
    assert.equal(await items.count(),1)
    assert.match(await items.first().innerText(),/Pond frog · Chorus/)
    await search.fill('')
    await click('Music',types)
    await shot('sound-music')
    await category.selectOption('Bossa')
    await search.fill('108 lemon')
    assert.equal(await items.count(),1)
    assert.match(await items.first().innerText(),/Lemon Press/)
    await shot('sound-bossa')
    await items.first().focus()
    await page.keyboard.press('Enter')
    if(engine===webkit&&!await page.evaluate(()=>!!globalThis.AudioContext)){
      await sheet.getByText(/Preview unavailable/).waitFor()
      console.log('Windows WebKit lacks Web Audio. Verified fallback.')
    }else{
      await page.waitForFunction(()=>window.previewEvents.start===1)
      await page.keyboard.press('Space')
      assert.equal(await page.evaluate(()=>window.previewEvents.stop),1)
      assert.equal(await sheet.locator('.sound-play.playing').count(),0)
      await items.first().click()
      await page.waitForFunction(()=>window.previewEvents.start===2)
    }
    await page.keyboard.press('Escape')
    await sheet.waitFor({state:'hidden'})
    if(await page.evaluate(()=>window.previewEvents.start))await page.waitForFunction(()=>window.previewEvents.stop===2)
    assert.ok(!await lane.evaluate(b=>b.classList.contains('loaded')))
    console.log('PASS compact search, category, paging, keyboard preview and dismissal')
    await open()
    await click('SFX · Sound effects',types)
    await category.selectOption('Sports')
    await search.fill('basketball dribble')
    assert.equal(await items.count(),1)
    await use.click()
    const failed=sheet.getByText(/Could not add/)
    await failed.or(page.locator('#soundtrack.loaded')).waitFor()
    if(engine===webkit&&await failed.isVisible()){
      assert.ok(!await page.evaluate(()=>!!globalThis.AudioContext))
      await click('Close')
      assert.ok(!await lane.evaluate(b=>b.classList.contains('loaded')))
      console.log('PASS unsupported WAV leaves the draft intact')
    }else{
      await page.locator('#soundtrack.loaded').waitFor()
      const first=await lane.innerText()
      await click('Undo')
      assert.ok(!await lane.evaluate(b=>b.classList.contains('loaded')))
      await click('Redo')
      assert.equal(await lane.innerText(),first)
      await open()
      await click('Music',types)
      await category.selectOption('Felt Piano')
      await search.fill('porch letters')
      assert.equal(await items.count(),1)
      await use.click()
      await shot('sound-replace')
      await click('Cancel')
      assert.equal(await lane.innerText(),first)
      await use.click()
      // A failed local media load cannot remove or replace the current track.
      await page.evaluate(()=>{
        const create=URL.createObjectURL
        URL.createObjectURL=file=>{
          URL.createObjectURL=create
          if(file.type==='audio/wav')throw Error('Simulated unsupported media')
          return create(file)
        }
      })
      await click('Replace soundtrack')
      await failed.waitFor()
      assert.equal(await lane.innerText(),first)
      await click('Replace soundtrack')
      await sheet.waitFor({state:'hidden'})
      const second=await lane.innerText()
      assert.notEqual(second,first)
      await click('Undo')
      assert.equal(await lane.innerText(),first)
      await click('Redo')
      assert.equal(await lane.innerText(),second)
      await click('Back to projects')
      await page.locator('#recents button:not(.all-projects)').first().click()
      await page.locator('#soundtrack.loaded').waitFor()
      assert.equal(await lane.innerText(),second)
      assert.equal(await page.evaluate(async()=>(await (await import('./media.js')).read('edits'))[0].sound.loop),false)
      console.log('PASS add, replace cancellation, replace, undo/redo, single playback and draft reopen')
    }
    await page.setViewportSize({width:1366,height:820})
    await open(true)
    await click('Music',types)
    await shot('sound-library-wide')
    await category.selectOption('Chiptune')
    await search.fill('tin comet')
    assert.equal(await items.count(),1)
    assert.match(await items.first().innerText(),/144 BPM/)
    await search.fill('')
    await click('SFX · Sound effects',types)
    await shot('sound-effects-wide')
    if(await lane.evaluate(b=>b.classList.contains('loaded'))){
      await use.click()
      await shot('sound-replace-wide')
      await click('Cancel')
    }
    await click('Close')
    await click('Theme · Light',page.locator('#editor'))
    await click('Dark',sheet)
    await open(true)
    await shot('sound-library-dark')
    for(const [width,height] of [[960,560],[1280,720],[1920,1080]]){
      await page.setViewportSize({width,height})
      assert.ok(await sheet.evaluate(s=>s.scrollWidth<=s.clientWidth+1),'wide sheet fits '+width)
    }
    await page.keyboard.press('Escape')
    await sheet.waitFor({state:'hidden'})
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),'wide Audio shelf, dark and light themes')
  }finally{
    await Promise.race([browser.close(),new Promise(r=>setTimeout(r,5000))])
  }
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
