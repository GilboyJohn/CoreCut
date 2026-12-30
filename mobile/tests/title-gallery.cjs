// SPDX-License-Identifier: AGPL-3.0-or-later
// node mobile/tests/title-gallery.cjs [optional screenshot directory]
const {chromium,webkit}=require('playwright-core')
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const dir=path.join(__dirname,'../www'),files=new Set(fs.readdirSync(dir))
const base='http://[::1]:49631/touch/',out=process.argv[2]
const engine=process.env.TOUCH_WEBKIT?webkit:chromium

async function test(browser,phone){
  const page=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1440,height:932},
    hasTouch:phone,serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[]
  let reads=0
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(25000)
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),name=url.slice(base.length)||'index.html'
    if(!url.startsWith(base)||!files.has(name)){errors.push('Unexpected request');return route.abort()}
    if(name==='title-fonts.bin')reads++
    return route.fulfill({path:path.join(dir,name)})
  })
  const q=s=>page.locator(s)
  const click=(name,scope='#sheet')=>q(scope).getByRole('button',{name,exact:true}).click()
  const current=()=>page.evaluate(async()=>(await (await import('./media.js')).read('edits'))[0]?.titles??[])
  const waitTitles=async predicate=>{
    for(let attempt=0;attempt<150;attempt++){
      if(predicate(await current()))return
      await page.waitForTimeout(80)
    }
    throw Error('Title save timed out')
  }
  const draft=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#editor').inert)
    if(!phone)await page.getByText('Saved locally',{exact:true}).waitFor()
    await waitTitles(t=>t.length>0)
    return page.evaluate(async()=>(await (await import('./media.js')).read('edits'))[0].titles)
  }
  const shot=async name=>{
    if(!out)return
    await page.mouse.move(1,1)
    await q('#notice').waitFor({state:'hidden'})
    await page.screenshot({path:path.join(out,(phone?'compact':'wide')+'-'+name+'.png'),animations:'disabled'})
  }
  try{
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await q(phone?'#demo:enabled':'.wb-sample:enabled').click()
    await q('#editor').waitFor()
    const initial=await draft()
    assert.equal(reads,0)
    if(phone){
      await q('#textTrack').click()
      if(initial.length)await click('Add text')
      assert.equal(await q('#title-family option').count(),163)
      await click('Text templates')
      await page.getByLabel('Template category').selectOption('Openers')
      await click('Next')
      assert.equal(await q('.title-cards button').count(),4)
      await click('Previous')
      await page.waitForFunction(()=>document.fonts.check('20px CoreCutTitle0')&&
        [...document.fonts].some(f=>f.family==='CoreCutTitle0'&&f.status==='loaded'))
      await q('#fields').evaluate(n=>n.scrollTop=0)
      await shot('titles')
      await page.getByLabel('Search titles or fonts').fill('Abel')
      assert.equal(await q('.title-cards button').count(),1)
      await click('City Limits')
    }else{
      await click('Text','.wb-rail')
      await q('.wb-content .wb-search input').fill('City Limits')
      await click('City Limits','.wb-content')
    }
    await q('#word-layer-1').fill('NORTH PIER')
    await q('#word-layer-2').fill('A film in three parts')
    await q('.word-form [type=submit]:enabled').waitFor()
    assert.equal(await q('#fields').evaluate(n=>n.scrollWidth<=n.clientWidth+1),true)
    await shot('compose')
    await click('Add text layers')
    await q('#sheet').waitFor({state:'hidden'})
    await waitTitles(items=>items.some(t=>t.value==='NORTH PIER'))
    const result=await draft()
    assert.equal(result.length,initial.length+2)
    assert.equal(result.at(-2).font,'Abel')
    assert.equal(result.at(-1).value,'A film in three parts')
    await click('Undo','#editor')
    await waitTitles(items=>items.length===initial.length)
    await click('Redo','#editor')
    await waitTitles(items=>items.some(t=>t.value==='NORTH PIER'))
    await shot('result')
    // Exercise the real decoder with all primary faces, including off-screen cards.
    const decoded=await page.evaluate(async()=>{
      const {titleFonts,typefaces}=await import('./title-fonts.js')
      await titleFonts(typefaces.map(font=>({font})))
      return new Set([...document.fonts].filter(f=>f.family.startsWith('CoreCutTitle')&&f.status==='loaded').map(f=>f.family)).size
    })
    assert.equal(decoded,160)
    assert.equal(reads,1)
    await page.reload({waitUntil:'domcontentloaded'})
    await q(phone?'#recents button:not(.all-projects)':'.wb-projects .wb-card').first().click()
    await q('#editor').waitFor()
    await page.waitForFunction(()=>[...document.fonts].some(f=>f.family==='CoreCutTitle0'&&f.status==='loaded'))
    assert.deepEqual(await draft(),result)
    assert.deepEqual(errors,[])
    console.log(phone?'Compact':'Wide','composed, undid, restored, decoded all 160 faces and reopened.')
  }catch(e){
    console.error(String(e).slice(0,650),errors)
    if(out)await page.screenshot({path:path.join(out,'title-failure.png'),timeout:4000}).catch(()=>{})
    throw e
  }finally{await page.close()}
}

async function main(){
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--mute-audio','--renderer-process-limit=2','--disable-quic']})
  try{for(const phone of [true,false])await test(browser,phone)}
  finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
