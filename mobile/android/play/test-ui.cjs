// SPDX-License-Identifier: AGPL-3.0-or-later
// Serve the staged editor only. A synthetic native port stands in for Google Play.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.resolve(process.argv[2],'src/main/assets')
const files=new Set(fs.readdirSync(root))
const origin='https://appassets.androidplatform.net/'

async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-gpu']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
    page.setDefaultTimeout(20000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',route=>{
      const url=route.request().url()
      if(!url.startsWith(origin)){errors.push('Unexpected network request');return route.abort()}
      const name=url.slice(origin.length)
      return files.has(name)?route.fulfill({path:path.join(root,name)}):route.abort()
    })
    await page.goto(origin+'index.html',{waitUntil:'domcontentloaded'})
    await page.evaluate(()=>{
      const {port1,port2}=new MessageChannel()
      window.playPort=port1
      window.queue=[]
      port1.onmessage=({data})=>{
        if(data.startsWith('update:'))window.queue.push(JSON.parse(data.slice(7)))
      }
      window.dispatchEvent(new MessageEvent('message',{data:'corecut-save',ports:[port2],origin:''}))
    })
    const click=id=>page.locator('#'+id).click()
    const emit=data=>page.evaluate(packet=>window.playPort.postMessage('update:'+JSON.stringify(packet)),{code:22,...data})
    const receive=async action=>{
      await page.waitForFunction(()=>window.queue.length>0)
      const value=await page.evaluate(()=>window.queue.shift())
      assert.equal(value.action,action)
      return value
    }
    const panel=page.locator('#appUpdates')
    const capture=async name=>{
      assert.ok(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1))
      if(process.argv[3])await page.screenshot({path:path.join(process.argv[3],name+'.png'),animations:'disabled'})
    }
    await receive('state')
    await emit({state:'idle'})
    await page.click('[data-page=profile]')
    await click('settings')
    await page.locator('#profileUpdate').getByText('Updates',{exact:true}).click()
    assert.equal(await panel.locator('a').getAttribute('href'),
      'https://play.google.com/store/apps/details?id=io.github.gilboyjohn.corecut.touch')
    assert.equal(await page.locator('#updateOffer,#updatePreferences').count(),0)
    await click('updateCheck')
    await receive('check')
    await emit({state:'error'})
    await panel.getByText(/Check your connection/).waitFor()
    await click('updateCheck')
    await receive('check')
    await emit({state:'available'})
    await panel.getByText('Update with Google Play').waitFor()
    await capture('play-available')
    await click('updateAction')
    await receive('download')
    await emit({state:'downloading',size:1234,received:617})
    await page.locator('#appDownload').waitFor()
    assert.equal(await page.locator('#appDownload').evaluate(p=>p.position),.5)
    await click('updatesBack')
    await click('settingsBack')
    await page.click('[data-page=create]')
    await click('demo')
    await page.waitForSelector('#editor')
    await emit({state:'ready',prompt:true})
    await emit({token:'busy'})
    assert.equal((await receive('safe')).ready,false)
    assert.equal(await panel.isVisible(),false)
    await click('leave')
    await panel.waitFor()
    await click('updateLater')
    await receive('later')
    await page.click('[data-page=profile]')
    await click('myUpdates')
    await panel.getByText('Restart now').waitFor()
    await capture('play-restart')
    await page.setViewportSize({width:320,height:568})
    await capture('play-narrow')
    await click('updateAction')
    await receive('install')
    await page.keyboard.press('Escape')
    await receive('later')
    await emit({token:'stale'})
    assert.equal((await receive('safe')).ready,false)
    await click('myUpdates')
    await click('updateAction')
    await receive('install')
    await emit({token:'ready'})
    assert.deepEqual(await receive('safe'),{action:'safe',token:'ready',ready:true})
    await emit({state:'installing'})
    await page.keyboard.press('Escape')
    assert.ok(await panel.isVisible())
    await emit({state:'error'})
    await click('updatesBack')
    assert.deepEqual(errors,[])
    console.log('PASS Play settings, retry, progress, editing, safe restart and cancellation')
  }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
