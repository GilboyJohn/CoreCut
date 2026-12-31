// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercise the Android HTML bundle using a synthetic native endpoint. No
// GitHub traffic, APK or access to an actual Android device is required.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.join(__dirname,'../www')
const base='https://appassets.androidplatform.net/'
const files=new Set(fs.readdirSync(root))
const version=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/me-version">Version<span>([^<]+)/)[1]
const stock={state:'idle',version,latest:'',notes:'',message:'',received:0,size:0,
  consent:false,decided:false,autoCheck:false,network:'wifi',autoInstall:false,notify:true,beta:false}
const offer={state:'available',latest:'0.9.99',size:125500000,notes:'More caption styles. Keep your project open while you download.'}
async function test(){
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-gpu']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
    const errors=[]
    page.setDefaultTimeout(20000)
    page.on('pageerror',error=>errors.push(error.message))
    await page.route('**/*',route=>{
      const url=route.request().url()
      if(!url.startsWith(base)){errors.push('Unexpected request outside bundle');return route.abort()}
      const name=url.slice(base.length)
      return files.has(name)?route.fulfill({path:path.join(root,name)}):route.abort()
    })
    const click=id=>page.locator('#'+id).click()
    const panel=page.locator('#appUpdates')
    const shot=async name=>{
      assert.ok(await panel.evaluate(d=>d.scrollWidth<=d.clientWidth+1),name)
      if(process.argv[2])await page.screenshot({path:path.join(process.argv[2],name+'.png'),animations:'disabled'})
    }
    const wait=fn=>page.waitForFunction(fn)
    const read=async action=>{
      await wait(()=>window.messages.length)
      const frame=await page.evaluate(()=>window.messages.shift())
      assert.equal(frame.action,action)
      return frame
    }
    let state={...stock}
    const reply=packet=>page.evaluate(packet=>window.native.postMessage('update:'+JSON.stringify(packet)),packet)
    const emit=async patch=>{
      state={...state,prompt:false,...patch}
      await reply(state)
    }
    const save=async expected=>{
      const packet=await read('preferences')
      for(const [name,value] of Object.entries(expected))assert.equal(packet[name],value,name)
      await emit({...packet,decided:true})
      await wait(()=>!document.querySelector('#updatePreferences').hasAttribute('aria-busy'))
    }
    const connect=async()=>{
      await page.goto(base+'index.html',{waitUntil:'domcontentloaded'})
      await page.evaluate(()=>{
        const {port1,port2}=new MessageChannel()
        window.native=port1
        window.messages=[]
        port1.onmessage=({data})=>{
          if(data.startsWith('update:'))window.messages.push(JSON.parse(data.slice(7)))
        }
        window.dispatchEvent(new MessageEvent('message',{data:'corecut-save',ports:[port2],origin:''}))
      })
      await read('state')
      await emit({})
    }
    await connect()
    await page.click('[data-page=profile]')
    if(process.argv[2])await page.screenshot({path:path.join(process.argv[2],'android-update-consent.png'),animations:'disabled'})
    await click('skipUpdates')
    await save({consent:false,autoCheck:false,network:'off',autoInstall:false,beta:false})
    await page.locator('#updateOffer').waitFor({state:'hidden'})
    await click('settings')
    await page.locator('#profileUpdate').getByText('Updates',{exact:true}).click()
    assert.match(await page.textContent('#installedBuild'),new RegExp(version.replaceAll('.','\\.')))
    assert.equal(await page.isDisabled('#appNetwork'),true)
    await click('updateCheck')
    await read('check')
    await emit({state:'error',message:'Check your connection and try again.'})
    await panel.getByText('Check your connection and try again.').waitFor()
    await click('appAutoCheck')
    await save({consent:true,autoCheck:true,network:'wifi',autoInstall:false,notify:true,beta:false})
    await emit({state:'current',message:''})
    await panel.getByText('CoreCut Mobile is up to date.').waitFor()
    await shot('mobile-updates')
    await page.selectOption('#appNetwork','any')
    await save({network:'any'})
    await click('appAutoInstall')
    await save({autoInstall:true})
    await page.selectOption('#appNetwork','off')
    await save({autoInstall:false,network:'off'})
    await click('appNotify')
    await save({notify:false})
    await click('appBeta')
    await save({beta:true})
    await click('updatesBack')
    await click('settingsBack')
    await page.click('[data-page=create]')
    await emit({...offer,prompt:true})
    await click('demo')
    await page.waitForSelector('#editor')
    assert.equal(await panel.isVisible(),false)
    console.log('PASS consent, manual check, offline, networks, beta, notification and install preferences')

    // A ready packet may arrive when actively editing. Keep the draft intact.
    await emit({state:'ready',consent:true,autoInstall:true,network:'wifi',notify:true,beta:false,prompt:true})
    await reply({token:'busy',automatic:true})
    assert.deepEqual(await read('safe'),{action:'safe',token:'busy',ready:false})
    assert.equal(await panel.isVisible(),false)
    await click('leave')
    await panel.waitFor()
    await click('updateLater')
    await read('later')
    await page.click('[data-page=profile]')
    await click('myUpdates')
    await click('updateAction')
    await read('install')
    await page.keyboard.press('Escape')
    await read('later')
    await reply({token:'stale',automatic:false})
    assert.equal((await read('safe')).ready,false)
    await click('settings')
    await page.locator('#profileUpdate').getByText('Updates',{exact:true}).click()
    await click('updateAction')
    await read('install')
    await reply({token:'safe',automatic:false})
    assert.deepEqual(await read('safe'),{action:'safe',token:'safe',ready:true})
    await emit({state:'installing'})
    await page.keyboard.press('Escape')
    assert.ok(await panel.isVisible())
    await click('updateAction')
    await read('cancel')
    await emit({...offer,message:'',notes:'<img src="file:///ignored"> \nEditing improvements.'})
    await panel.getByText(/Editing improvements/).waitFor()
    assert.equal(await panel.locator('details img').count(),0)
    await click('updateAction')
    await read('download')
    await emit({state:'downloading',received:42000000})
    await panel.getByText(/42.0 MB of 125.5 MB/).waitFor()
    assert.equal(await page.locator('#appDownload').evaluate(p=>p.value),42000000)
    await click('updateAction')
    await read('cancel')
    await emit(offer)
    for(const [width,height] of [[320,640],[844,390],[768,1024],[390,844]]){
      await page.setViewportSize({width,height})
      await shot('offer-'+width)
    }
    await page.evaluate(()=>document.documentElement.style.fontSize='200%')
    await shot('offer-zoom')
    await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
    await click('updateAction')
    await read('download')
    await emit({state:'ready'})
    await panel.getByRole('button',{name:'Install now',exact:true}).waitFor()
    await click('updatesBack')
    await read('later')
    await click('settingsBack')
    await page.click('[data-page=create]')
    await reply({token:'automatic',automatic:true})
    assert.equal((await read('safe')).ready,true)
    await emit({state:'error',message:'Android could not install this update.'})
    await click('updatesBack')
    await page.click('#recents button:not(.all-projects)')
    await page.waitForSelector('#editor')
    assert.equal(await page.textContent('#rename'),'Golden hour')
    assert.deepEqual(errors,[])
    console.log('PASS edit deferral, stale requests, release notes as text, progress, manual/automatic install, cancellation, responsive layouts, saved draft')
  }finally{
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,6000))])
  }
}
test().then(()=>process.exit(0)).catch(error=>{console.error(error);process.exit(1)})
