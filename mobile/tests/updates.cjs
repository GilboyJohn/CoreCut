// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercise a real worker lifecycle with isolated synthetic revisions on loopback.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const http=require('node:http')
const path=require('node:path')
const {chromium}=require('playwright-core')

const root=path.join(__dirname,'../www')
const files=new Map(fs.readdirSync(root).map(name=>[name,fs.readFileSync(path.join(root,name))]))
const types={wasm:'application/wasm',bin:'application/octet-stream',gif:'image/gif',woff2:'font/woff2',txt:'text/plain',js:'text/javascript',css:'text/css',html:'text/html',jpg:'image/jpeg',webp:'image/webp',png:'image/png',webmanifest:'application/manifest+json'}
let revision='initial',broken=false,checks=0
const binaryRequests=[]
function asset(name){
  let body=files.get(name)
  if(!body)return {status:404,body:''}
  if(name==='sw.js'){
    checks++
    body=body.toString().replace(/const revision='[^']+'/,()=>"const revision='"+revision+"'")
  }
  if(broken&&name==='studio.css')body+='/* stale file */'
  return {status:200,contentType:types[name.split('.').pop()],body}
}
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.replace(/^\/CoreCut\//,'')||'index.html'
  if(/\.(bin|wasm)$/.test(name))binaryRequests.push(name)
  const file=asset(name)
  res.writeHead(file.status,{'Content-Type':file.contentType||'text/plain','Cache-Control':'no-store'})
  res.end(file.body)
})

async function test(){
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,timeout:120000,
    args:['--disable-gpu','--renderer-process-limit=2','--disable-http2']})
  try{
    console.log('Chrome started')
    const ipv6=process.env.TOUCH_IPV6==='1'
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,ipv6?'::1':'127.0.0.1',resolve))
    const home='http://'+(ipv6?'[::1]':'127.0.0.1')+':'+server.address().port+'/CoreCut/'
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    ctx.setDefaultTimeout(45000)
    const page=await ctx.newPage(),errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const shot=async name=>{
      if(process.argv[2]){
        await page.locator('#notice').waitFor({state:'hidden'})
        await page.screenshot({path:path.join(process.argv[2],name+'.png'),animations:'disabled'})
      }
    }
    const check=type=>page.evaluate(type=>window.dispatchEvent(new Event(type)),type)
    // Browsers may restore a scroll position with the Home hero folded.
    // Reopen the named draft through the always accessible Library tab.
    const reopen=async()=>{
      await page.click('[data-page=library]')
      await page.locator('#drafts .lib-card').filter({hasText:'Golden hour, second edit'}).click()
      await page.waitForSelector('#editor')
    }
    const waiting=()=>page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting)
    console.log('Loading editor')
    await page.goto(home,{waitUntil:'domcontentloaded',timeout:120000})
    assert.equal(await page.title(),'CoreCut Mobile')
    const manifest=JSON.parse(files.get('manifest.webmanifest'))
    assert.equal(manifest.name,'CoreCut Mobile')
    assert.equal(manifest.short_name,'CoreCut Mobile')
    assert.equal(manifest.id,'./')
    console.log('Waiting for initial shell')
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null)
    assert.deepEqual([...new Set(binaryRequests)].sort(),['speech-en.bin','speech.wasm','title-fonts.bin','whisper-runtime.wasm'])
    binaryRequests.length=0
    assert.equal(await page.isVisible('#update'),false)
    // Exercise the visible controls, not a synthetic focus or online event.
    await page.click('[data-page=profile]')
    await page.click('#profileCheck')
    await page.locator('#notice').filter({hasText:'up to date on this site'}).waitFor()
    await page.click('#myUpdates')
    await ctx.setOffline(true)
    await page.getByRole('dialog').getByRole('button',{name:'Check for updates'}).click()
    await page.locator('#sheetUpdateResult').filter({hasText:'offline'}).waitFor()
    await ctx.setOffline(false)
    await page.getByRole('button',{name:'Done',exact:true}).click()
    await page.click('#settings')
    await page.locator('#profileUpdate button').press('Enter')
    await page.locator('#settingsUpdateResult').filter({hasText:'up to date on this site'}).waitFor()
    assert.ok(await page.isVisible('#profileSettings'))
    assert.equal(await page.locator('#profileUpdate a').getAttribute('href'),
      'https://corecut.org/#check-web-'+await page.textContent('.me-version span'))
    await page.locator('#profileUpdate').scrollIntoViewIfNeeded()
    await shot('updates-settings')
    await page.click('#settingsBack')
    await page.click('[data-page=create]')
    console.log('PASS current editor, keyboard, manual offline and web ZIP controls')
    await page.click('#demo')
    await page.click('#export')
    revision='second'
    await check('online')
    await waiting()
    assert.equal(await page.isVisible('#update'),false)
    await page.getByRole('button',{name:'Close',exact:true}).click()
    await page.getByRole('dialog',{name:'CoreCut update ready'}).waitFor()
    await shot('update')
    assert.equal(await page.evaluate(()=>document.activeElement.id),'later')
    await page.click('#later')
    await check('focus')
    await page.click('#leave')
    await page.click('[data-page=profile]')
    await page.click('#settings')
    // Pairing stays active after the panel closes. A manual check must not
    // replace that session, even when an update is already waiting.
    await page.click('#syncSettings')
    await page.click('#dsJoin')
    await page.waitForSelector('#dsEnd')
    await page.click('#deviceSync header button')
    const manual=page.locator('#profileSettings').getByRole('button',{name:'Check for updates'})
    await manual.click()
    await page.locator('#settingsUpdateResult').filter({hasText:'Finish device sync'}).waitFor()
    assert.ok(await page.isVisible('#profileSettings'))
    assert.equal(await page.isVisible('#update'),false)
    await page.click('#syncSettings')
    await page.click('#dsEnd')
    await page.click('#deviceSync header button')
    await manual.click()
    await page.waitForSelector('#update')
    console.log('PASS active pairing defers a manual update until disconnected')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#update',{state:'hidden'})
    await page.click('[data-page=create]')
    await page.click('#recents button:not(.all-projects)')
    await page.click('#rename')
    await page.fill('#fields input','Golden hour, second edit')
    await page.getByRole('button',{name:'Save',exact:true}).click()
    console.log('PASS first install, online update, deferred modal, Later, manual check and Escape')

    const tab=await ctx.newPage()
    await tab.goto(home+'index.html?source=second',{waitUntil:'domcontentloaded',timeout:120000})
    await tab.waitForSelector('#update')
    await tab.click('#updateNow')
    await tab.getByText(/Close other CoreCut tabs/).waitFor()
    assert.equal(await tab.isEnabled('#later'),true)
    assert.equal(await page.textContent('#rename'),'Golden hour, second edit')
    await tab.close()
    await page.bringToFront()
    await page.reload()
    await page.waitForSelector('#update')
    await page.click('#later')
    await reopen()
    console.log('PASS already waiting and other tab protected')

    // A newer release must be offered even after dismissing an earlier one.
    revision='third'
    await check('focus')
    await page.waitForSelector('#update')
    await Promise.all([page.waitForNavigation(),page.click('#updateNow')])
    await page.waitForSelector('#editor')
    assert.equal(await page.textContent('#rename'),'Golden hour, second edit')
    assert.equal(await page.isVisible('#update'),false)
    assert.deepEqual(await page.evaluate(()=>caches.keys()),['corecut-touch:/CoreCut/:third'])
    assert.deepEqual(binaryRequests,[],'reuse verified packs on successive updates')
    await ctx.setOffline(true)
    await page.reload()
    await reopen()
    assert.equal(await page.textContent('#rename'),'Golden hour, second edit')
    assert.ok(await page.evaluate(async()=>{
      const response=await fetch('./speech.wasm')
      return response.ok&&response.headers.get('Content-Type')==='application/wasm'&&
        (await response.arrayBuffer()).byteLength>0
    }),'reused speech runtime available offline')
    await ctx.setOffline(false)
    console.log('PASS newer offer, update now, single reload, draft restoration and offline reopening')

    revision='bad'
    broken=true
    const before=checks
    await page.evaluate(async()=>{
      const reg=await navigator.serviceWorker.getRegistration()
      window.failedInstall=new Promise(resolve=>reg.addEventListener('updatefound',()=>{
        const worker=reg.installing
        worker.addEventListener('statechange',()=>{
          if(['installed','redundant'].includes(worker.state))resolve(worker.state)
        })
      },{once:true}))
    })
    await check('focus')
    await page.waitForFunction(()=>window.failedInstall)
    assert.equal(await page.evaluate(()=>window.failedInstall),'redundant')
    assert.ok(checks>before)
    assert.equal(await page.isVisible('#update'),false)
    await ctx.setOffline(true)
    await page.reload()
    await reopen()
    assert.equal(await page.textContent('#rename'),'Golden hour, second edit')
    assert.deepEqual(errors,[])
    console.log('PASS focus check, mixed revision rejected, offline editor preserved')

    broken=false
    // The Android bundle runs in its own WebView, never on the PWA's
    // service worker. Isolate it from the preceding failed update trial.
    await ctx.close()
    const wide=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'})
    wide.on('pageerror',error=>errors.push(error.message))
    await wide.goto(home,{waitUntil:'domcontentloaded'})
    await wide.waitForFunction(()=>navigator.serviceWorker.controller)
    const shortcut=wide.getByRole('button',{name:'Check for updates',exact:true})
    if(process.argv[2])await wide.screenshot({path:path.join(process.argv[2],'web-dashboard.png'),animations:'disabled'})
    await shortcut.press('Enter')
    await wide.locator('#notice').filter({hasText:'up to date on this site'}).waitFor()
    if(process.argv[2])await wide.screenshot({path:path.join(process.argv[2],'updates-wide.png'),animations:'disabled'})
    await wide.setViewportSize({width:960,height:560})
    assert.ok(await shortcut.isVisible())
    const size=await shortcut.evaluate(el=>[el.scrollWidth,el.clientWidth,el.clientHeight])
    assert.ok(size[0]<=size[1]&&size[2]<=44,'one line at normal text size '+size)
    await wide.setViewportSize({width:375,height:740})
    await wide.click('[data-page=profile]')
    assert.equal(await shortcut.count(),1)
    await wide.close()
    console.log('PASS wide home check and compact handoff')
    const android='https://appassets.androidplatform.net/'
    const apk=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    apk.on('pageerror',error=>errors.push(error.message))
    await apk.route('**/*',route=>{
      const url=route.request().url()
      return url.startsWith(android)?route.fulfill(asset(url.slice(android.length))):route.abort()
    })
    await apk.goto(android+'index.html',{waitUntil:'domcontentloaded',timeout:120000})
    assert.match(fs.readFileSync(path.join(__dirname,'../android/AndroidManifest.xml'),'utf8'),/android:label="CoreCut Mobile"/)
    await apk.click('[data-page=profile]')
    assert.equal(await apk.locator('.identity strong').textContent(),'CoreCut Mobile')
    const checkLink='https://appassets.androidplatform.net/check-update'
    assert.equal(await apk.locator('#profileCheck').getAttribute('href'),checkLink)
    await apk.click('#myUpdates')
    assert.equal(await apk.locator('#sheet').getByRole('link',{name:'Check for updates'}).getAttribute('href'),checkLink)
    await apk.getByRole('button',{name:'Done',exact:true}).click()
    await apk.click('#settings')
    const checkApk=apk.locator('#profileSettings').getByRole('link',{name:'Check for updates',exact:true})
    assert.equal(await checkApk.getAttribute('href'),checkLink)
    assert.equal(await checkApk.getAttribute('target'),null)
    await checkApk.scrollIntoViewIfNeeded()
    const link=apk.getByRole('link',{name:'View CoreCut Mobile releases on GitHub'})
    assert.equal(await link.getAttribute('href'),'https://github.com/GilboyJohn/CoreCut/releases?q=touch-v')
    assert.equal(await apk.evaluate(async()=>!!await navigator.serviceWorker.getRegistration()),false)
    assert.deepEqual(errors,[])
    if(process.argv[2])await apk.screenshot({path:path.join(process.argv[2],'android-settings.png'),animations:'disabled'})
    console.log('PASS bundled Android check on Me, in Settings and in App updates, release link and no worker')
  }finally{
    server.close()
    // Some Windows Chrome builds hang during headless shutdown.
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,5000))])
  }
}
test().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1)})
