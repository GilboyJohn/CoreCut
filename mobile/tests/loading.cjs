// SPDX-License-Identifier: AGPL-3.0-or-later
// node mobile/tests/loading.cjs [optional screenshot directory]
// Serve only files from the local editor. No user projects or external services.
const {chromium,webkit}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base='https://editor.test/CoreCut/',out=process.argv[2]
const engine=process.env.TOUCH_WEBKIT?webkit:chromium

async function verify(browser,width){
  const mobile=width<960
  const page=await browser.newPage({viewport:{width,height:mobile?844:1040},serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[],blocks=new Map()
  const pause=file=>{
    let go
    const hold=new Promise(r=>{go=r})
    blocks.set(file,{hold,go})
    return fail=>{blocks.delete(file);go(fail)}
  }
  const q=s=>page.locator(s)
  const hidden=s=>q(s).first().waitFor({state:'hidden'})
  const visible=s=>q(s).first().waitFor()
  const shot=async name=>{
    if(!out)return
    if(name==='projects')await page.locator('#notice').waitFor({state:'hidden'})
    await page.evaluate(()=>document.fonts.load('14px "CoreCut Inter"').then(()=>true))
    await page.screenshot({path:path.join(out,name+'-'+width+'.png')})
  }
  page.setDefaultTimeout(30000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route(/^https?:/,async route=>{
    const url=route.request().url(),name=url.slice(base.length)||'index.html'
    if(!url.startsWith(base)||!files.has(name)){
      errors.push('Unexpected asset '+name)
      return route.abort()
    }
    if((name!=='sample.jpg'||route.request().resourceType()==='fetch')&&await blocks.get(name)?.hold)return route.fulfill({status:404,body:''})
    return route.fulfill({path:path.join(root,name)})
  })
  await page.addInitScript(()=>{
    const get=IDBObjectStore.prototype.getAll
    IDBObjectStore.prototype.getAll=function(...args){
      const req=get.apply(this,args)
      if(this.name==='cards'&&!window.releaseCards){
        req.addEventListener('success',event=>{
          event.stopImmediatePropagation()
          window.releaseCards=()=>req.onsuccess.call(req,event)
        },{once:true})
      }
      return req
    }
  })
  try{
    const sample=pause('film-j.bin'),still=pause('sample.jpg')
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>!!window.releaseCards)
    const region=mobile?'#recents':'.wb-projects'
    const tile=region+(mobile?' .sk-block':' .sk-card i')
    await visible(tile)
    assert.equal(await q(region).getAttribute('aria-busy'),'true')
    assert.equal(await q(region+' .sk-item[aria-hidden=true]').count(),mobile?5:4)
    assert.equal(await q(region+' .sk-item :is(button,input,a)').count(),0)
    const anim=()=>q(tile).first().evaluate(n=>getComputedStyle(n).animationName)
    assert.equal(await anim(),'none')
    await page.waitForFunction(()=>document.querySelector('#loadingStatus').textContent.startsWith('Loading projects'))
    console.log(width,'pending library')
    await shot('projects')
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.waitForFunction(s=>getComputedStyle(document.querySelector(s)).animationName==='sk-light',tile)
    await page.evaluate(()=>window.releaseCards())
    await hidden(region+' [aria-hidden=true].sk-item')
    assert.equal(await q(region).getAttribute('aria-busy'),null)
    assert.equal(await q('#loadingStatus').textContent(),'')
    await page.evaluate(async()=>{
      const {waiting,scaffold,opening}=await import('./loading.js')
      const list=document.createElement('ul')
      const a=waiting(list),b=waiting(list)
      a()
      if(!list.hasAttribute('aria-busy'))throw Error('A stale request removed the loading state')
      b()
      const row=document.createElement('li')
      list.append(row)
      const finish=scaffold(list,'row',3)
      if(list.childElementCount!==1||list.firstChild!==row)throw Error('A refresh replaced existing content')
      finish()
      const done=opening('Quick open')
      done()
      await new Promise(r=>setTimeout(r,190))
      if(document.querySelector('.sk-opening')||document.querySelector('#loadingStatus').textContent)
        throw Error('A fast load left a stale indicator')
    })
    const start=mobile?'#demo':'.wb-sample'
    await q(start).click()
    await visible('.sk-opening')
    assert.equal(await q('#home').evaluate(n=>n.inert),true)
    console.log(width,'pending project')
    await shot('opening')
    sample(mobile);still(mobile)
    await hidden('.sk-opening')
    assert.equal(await q('#home').evaluate(n=>n.inert),false)
    if(mobile){
      await page.getByText(/Sample unavailable/).first().waitFor()
      assert.equal(await q('#demo').isEnabled(),true)
      await page.evaluate(async()=>{
        const {reviewMedia}=await import('./media-picker.js')
        reviewMedia({files:[new File(['broken'],'Unreadable.jpg',{type:'image/jpeg'})]})
      })
      await visible('.pick-cell .pick-art svg')
      assert.equal(await q('.sk-thumbnail').count(),0)
      await q('#mediaPicker button[aria-label="Close media picker"]').click()
    }else{
      await visible('#editor.wb-mode')
      const panel=name=>q('.wb-rail').getByRole('button',{name,exact:true}).click()
      const images=pause('places.webp')
      await panel('Elements')
      await visible('.mat-tile canvas[data-wait]')
      images(false)
      await visible('.mat-tile canvas[data-ready]')
      await hidden('.mat-tile canvas[data-wait]')
      const sound=pause('sound-bank.js')
      await panel('Audio')
      await visible('.sk-audio .sk-row')
      await page.emulateMedia({reducedMotion:'reduce'})
      await shot('audio')
      await panel('Text')
      sound(false)
      await panel('Audio')
      await visible('.audio-listen')
      await hidden('.sk-audio')
      await panel('Brand kit')
      await page.getByText(/Reuse logos/).waitFor()
      await hidden('.wb-kit-items .sk-block')
      assert.equal(await q('#editor').evaluate(n=>n.inert),false)
    }
    assert.deepEqual(errors,[])
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false)
    console.log('PASS',width,'loading, motion, error recovery and cleanup')
  }catch(error){
    console.error('Failed at',page.url(),errors,error.message)
    throw error
  }finally{
    for(const pending of blocks.values())pending.go(false)
    await page.close()
  }
}
;(async()=>{
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--disable-background-networking','--disable-quic','--mute-audio','--renderer-process-limit=2']})
  try{for(const width of [390,1440])await verify(browser,width)}
  finally{
    const timer=setTimeout(()=>{console.error('Browser shutdown timed out');process.exit(1)},45000)
    timer.unref()
    await browser.close()
    clearTimeout(timer)
  }
})().catch(e=>{console.error(e);process.exitCode=1})
