// SPDX-License-Identifier: AGPL-3.0-or-later
// Standalone Playwright check. All requests resolve to the bundled editor.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const engine=process.env.TOUCH_WEBKIT?webkit:chromium
const root=path.join(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base=process.env.TOUCH_IPV6==='1'?'http://[::1]:49631/':'http://127.0.0.1:49631/'

async function check(browser,compact){
  const page=await browser.newPage({
    viewport:compact?{width:390,height:844}:{width:1440,height:900},
    isMobile:compact,hasTouch:compact,reducedMotion:'no-preference',serviceWorkers:'block'
  })
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(18000)
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),name=url.slice(base.length)||'index.html'
    if(!url.startsWith(base)||!files.has(name))return route.abort()
    return route.fulfill({path:path.join(root,name)})
  })
  const at=s=>page.locator(s)
  const shot=async name=>{
    if(!process.argv[2])return
    await at('#notice').waitFor({state:'hidden'})
    await page.screenshot({path:path.join(process.argv[2],name+'.png'),animations:'disabled'})
  }
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  const sample=()=>at('#screen').evaluate(async canvas=>{
    const style=getComputedStyle(canvas)
    const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
    const pixels=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)))
    return {pixels,width:canvas.width,height:canvas.height,time:document.querySelector('#seek').value,
      opacity:style.opacity,filter:style.filter}
  })
  const style=(selector,property,pseudo=null)=>at(selector).evaluate((el,[name,part])=>
    getComputedStyle(el,part).getPropertyValue(name),[property,pseudo])
  const focused=()=>page.evaluate(()=>document.activeElement.id)
  const surface=selector=>style(selector,'--glass-surface')
  const sheet=at('#sheet')
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:40000})
  await at('#recents button,.wb-launch button').first().waitFor({state:'attached'})
  await at(compact?'#demo':'.wb-sample').waitFor()
  assert.notEqual(await style('#dock','background-image'),'none')
  await shot(compact?'glass-mobile-home':'glass-home')
  if(compact){
    await at('#dock [data-page=library]').tap()
    assert.equal(await at('#dock [aria-current]').getAttribute('data-page'),'library')
    await at('#dock [data-page=create]').tap()
  }
  await at(compact?'#demo':'.wb-sample').click()
  await at('#clips button').first().waitFor()
  await at('#notice').waitFor({state:'hidden'})
  await frame()
  assert.equal(await at('#editor').evaluate(el=>el.classList.contains('wb-mode')),!compact)
  // Start from the same stopped frame. A tap on a different clip is a seek.
  await at('#seek').fill('1')
  await frame()
  const original=await sample()
  assert.equal(original.opacity,'1')
  assert.equal(original.filter,'none')
  assert.notEqual(await style('#editor>.bar','background-image'),'none')
  if(compact){
    await at('#clips button').first().tap()
    await at('#clipTools').waitFor()
    await shot('glass-mobile')
    await page.keyboard.press('Escape')
    await at('#tools').waitFor()
  }else{
    await at('.wb-rail').getByRole('button',{name:'Text',exact:true}).click()
    assert.equal(await at('.wb-rail [aria-pressed=true]').innerText(),'Text')
    await shot('glass-light')
    await at('#editor .wb-theme').click()
    await sheet.getByRole('button',{name:'Dark',exact:true}).click()
    await at('html.wb-dark').waitFor({state:'attached'})
    await shot('glass-dark')
    const shell=at('.wb-shell')
    await shell.getByRole('button',{name:'Hide side panel'}).click()
    await shell.getByRole('button',{name:'Show side panel'}).click()
    await at('.wb-shelf').waitFor()
  }
  await at('#resolution').focus()
  await page.keyboard.press('Enter')
  await sheet.waitFor()
  assert.notEqual(await style('#sheet','background-image'),'none')
  await shot(compact?'glass-mobile-output':'glass-output')
  await page.keyboard.press('Escape')
  await sheet.waitFor({state:'hidden'})
  assert.equal(await focused(),'resolution')
  assert.deepEqual(await sample(),original,'Changing editor chrome must preserve the preview pixels')
  await page.emulateMedia({reducedMotion:'reduce'})
  if(engine===chromium){
    const session=await page.context().newCDPSession(page)
    await session.send('Emulation.setEmulatedMedia',{features:[
      {name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}
    ]})
  }
  await at('#resolution').click()
  await sheet.waitFor()
  assert.equal(await style('#sheet','transition-duration'),'0s')
  assert.equal(await style('#dock','transition-duration','::after'),'0s')
  assert.equal(await style('#sheet','animation-name'),'none')
  if(await page.evaluate(()=>matchMedia('(prefers-reduced-transparency:reduce)').matches)){
    assert.equal(await surface('#sheet'),await style('#sheet','--glass-base'))
    assert.equal(await style('#sheet','backdrop-filter'),'none')
  }
  await page.keyboard.press('Escape')
  for(const width of compact?[320,375,768]:[960,1280,1920]){
    await page.setViewportSize({width,height:compact?790:820})
    await frame()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    assert.ok(await at('#export').isVisible())
  }
  assert.deepEqual(errors,[])
  console.log('PASS',engine.name(),compact?'compact':'wide','glass, motion preferences, sheet dismissal and canvas')
  await page.close()
}

async function main(){
  const browser=await engine.launch(engine===webkit?{}:{
    executablePath:process.env.CHROME,args:['--disable-gpu','--mute-audio','--renderer-process-limit=2','--disable-quic','--disable-http2']
  })
  try{await check(browser,true);await check(browser,false)}
  finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
