// SPDX-License-Identifier: AGPL-3.0-or-later
// Playwright regression with a local editor origin. No report is sent to GitHub.
const {chromium,webkit}=require('playwright-core')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../www')
const files=new Set(fs.readdirSync(root))
const android=process.env.TOUCH_ANDROID==='1'
const http=require('node:http')
const engine=process.env.TOUCH_WEBKIT?webkit:chromium
async function main(){
  const server=await engine.launchServer(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--disable-quic','--disable-http2','--renderer-process-limit=2']})
  try{
    const base=android?'https://appassets.androidplatform.net/':'http://[::1]:'+localhost.address().port+'/CoreCut/'
    const entry=android?base+'index.html':base
    const browser=await engine.connect(server.wsEndpoint())
    const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
      reducedMotion:'reduce',serviceWorkers:'block'})
    const page=await context.newPage()
    const external=[],errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(25000)
    page.on('request',request=>{
      if(/^https?:/.test(request.url())&&!request.url().startsWith(base))external.push(request.url())
    })
    if(android)await context.route(/^https?:/,route=>{
      const url=route.request().url(),file=url.slice(base.length)||'index.html'
      if(!url.startsWith(base)||!files.has(file)){
        return route.abort()
      }
      return route.fulfill({path:path.join(root,file)})
    })
    const click=name=>page.getByRole('button',{name,exact:true}).click()
    const sheet=page.locator('#sheet')
    const visit=async()=>{
      await page.locator('[data-page=profile]').click()
      await click('Settings')
      await click('Error log')
    }
    const check=async name=>{
      for(const width of [320,844,390]){
        await page.setViewportSize({width,height:width===844?390:844})
        assert.ok(await sheet.evaluate(d=>d.scrollWidth<=d.clientWidth+1),name+' at '+width)
      }
      if(process.argv[2])await page.screenshot({path:path.join(process.argv[2],name+'.png'),animations:'disabled'})
    }
    await page.goto(entry,{waitUntil:'domcontentloaded',timeout:45000})
    await visit()
    assert.ok(await sheet.getByText('No recent errors').isVisible())
    await click('Done')
    if(process.argv[2]){
      await page.locator('#profileUpdate').scrollIntoViewIfNeeded()
      await page.screenshot({path:path.join(process.argv[2],android?'android-settings.png':'updates-settings.png'),animations:'disabled'})
    }
    await page.evaluate(()=>{
      localStorage.setItem('test-project','untouched')
      window.dispatchEvent(new ErrorEvent('error',{message:'secret-user private-file.mp4'}))
      window.dispatchEvent(new ErrorEvent('error',{message:'private-name.mov'}))
      const aborted=new Event('unhandledrejection')
      aborted.reason=new DOMException('cancelled','AbortError')
      window.dispatchEvent(aborted)
    })
    await page.reload()
    await visit()
    assert.equal(await sheet.locator('li').count(),1)
    assert.match(await sheet.innerText(),/2 times/)
    assert.doesNotMatch(await sheet.innerText(),/secret|private/i)
    await check('error-history')
    const row=sheet.locator('[data-code=RUNTIME]')
    await row.focus()
    await page.keyboard.press('Enter')
    const link=sheet.getByRole('link',{name:'Open GitHub draft'})
    const url=new URL(await link.getAttribute('href'))
    assert.equal(await link.getAttribute('rel'),'noreferrer')
    const details=await sheet.locator('.error-detail').textContent()
    if(android){
      assert.equal(url.href,'https://appassets.androidplatform.net/report/RUNTIME')
      assert.equal(await link.getAttribute('target'),null)
      assert.match(details,/RUNTIME on Android/)
    }else{
      assert.equal(url.origin+url.pathname,'https://github.com/GilboyJohn/CoreCut/issues/new')
      assert.equal(await link.getAttribute('target'),'_blank')
      assert.deepEqual([...url.searchParams.keys()],['title','body'])
      assert.equal(details,url.searchParams.get('title')+url.searchParams.get('body'))
    }
    assert.doesNotMatch(decodeURIComponent(url.href),/secret|private|\.mov|\.mp4|untouched/)
    await check('error-report')
    await click('Back to log')
    assert.ok(await row.evaluate(b=>b===document.activeElement))
    await click('Clear error log')
    await click('Cancel')
    assert.equal(await sheet.locator('li').count(),1)
    await click('Clear error log')
    await click('Clear log')
    await page.reload()
    await visit()
    assert.ok(await sheet.getByText('No recent errors').isVisible())
    assert.equal(await page.evaluate(()=>localStorage.getItem('test-project')),'untouched')
    await click('Done')
    await page.locator('#settingsBack').click()
    await page.locator('[data-page=create]').click()
    await page.locator('#migrate').click()
    const picker=page.waitForEvent('filechooser')
    await click('Choose draft JSON')
    await (await picker).setFiles({name:'private-trip.json',mimeType:'application/json',buffer:Buffer.from('broken')})
    await page.waitForFunction(()=>Object.entries(localStorage).some(([key,value])=>
      key.startsWith('corecut-errors:')&&value.includes('"IMPORT"')))
    await page.locator('#dismiss').click()
    await visit()
    assert.equal(await sheet.locator('[data-code=IMPORT]').count(),1)
    assert.doesNotMatch(await sheet.innerText(),/private-trip|broken/)
    assert.deepEqual(errors,[])
    assert.deepEqual(external,[])
    console.log('PASS empty, 2 grouped errors, abort, reload, review, privacy, keyboard, cancel, clear, 3 layouts')
  }finally{await Promise.race([server.kill(),new Promise(r=>setTimeout(r,5000))])}
}
// Serve the PWA on an ephemeral loopback port. Intercept only the Android HTTPS origin.
const localhost=http.createServer((req,res)=>{
  const item=req.url.slice('/CoreCut/'.length)||'index.html'
  if(!req.url.startsWith('/CoreCut/')||!files.has(item)){res.writeHead(404);return res.end()}
  const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.webmanifest':'application/manifest+json',
    '.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp'}
  res.writeHead(200,{'Content-Type':types[path.extname(item)]||'application/octet-stream'})
  res.end(fs.readFileSync(path.join(root,item)))
})
localhost.listen(0,'::1',()=>main().finally(()=>localhost.close()).then(()=>process.exit(0),e=>{
  console.error(e)
  process.exit(1)
}))
