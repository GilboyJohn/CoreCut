// SPDX-License-Identifier: AGPL-3.0-or-later
// Two separate storage profiles and actual browser WebRTC. All HTTP requests
// must resolve to static local editor assets. Never send codes to a service.
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const {chromium}=require('playwright-core')
const root=path.join(__dirname,'../www')
const known=new Set(fs.readdirSync(root))
const origin='http://localhost:49437/touch/'
const configured=process.env.SYNC_TEST_WWW
const auth='https://example-test.us.auth0.com'
const violations=[]
const views=[]
async function open(browser,width,context){
  const profile=context||await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  const page=await profile.newPage()
  views.push(page)
  if(process.env.SYNC_TRACE){
    page.on('console',m=>{if(m.text().startsWith('ICE state '))console.log(m.text())})
    await page.addInitScript(()=>{
      const Peer=window.RTCPeerConnection
      window.RTCPeerConnection=class extends Peer{
        constructor(...args){
          super(...args)
          this.oniceconnectionstatechange=()=>console.log('ICE state '+this.iceConnectionState)
          this.addEventListener('connectionstatechange',()=>console.log('ICE state peer '+this.connectionState))
          this.onicecandidate=e=>{if(e.candidate)console.log('ICE state '+e.candidate.type+' '+(e.candidate.address?.endsWith('.local')?'mDNS':'IP'))}
        }
        createDataChannel(...values){
          const dc=super.createDataChannel(...values)
          for(const kind of ['open','error','close'])dc.addEventListener(kind,event=>console.log('ICE state channel '+kind+' '+(event.error?.errorDetail||'')))
          return dc
        }
      }
    })
  }
  page.setDefaultTimeout(24000)
  page.on('pageerror',e=>{violations.push(e.message);console.error('client error',e.message)})
  page.on('websocket',()=>violations.push('websocket'))
  await page.route(/^https?:/,route=>{
    const req=route.request(),url=req.url(),name=url.slice(origin.length)||'index.html'
    if(configured&&url.startsWith(auth+'/')){
      const headers={'access-control-allow-origin':new URL(origin).origin,
        'access-control-allow-methods':'GET, POST, OPTIONS','access-control-allow-headers':'authorization'}
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
      const responses={
        '/oauth/device/code':{device_code:'synthetic',user_code:'TEST-CODE',expires_in:300,verification_uri:auth+'/activate'},
        '/oauth/token':{token_type:'Bearer',access_token:'synthetic',expires_in:3600},
        '/userinfo':{email_verified:true,sub:'fixture',email:'demo@example.invalid'}
      }
      if(responses[url.slice(auth.length)])return route.fulfill({json:responses[url.slice(auth.length)],headers})
    }
    if(!url.startsWith(origin)||!known.has(name)||req.method()!=='GET'||req.postData()){
      violations.push('unexpected HTTP request')
      return route.abort()
    }
    return route.fulfill({path:path.join(configured||root,name)})
  })
  await page.goto(origin,{waitUntil:'domcontentloaded',timeout:60000})
  await page.waitForFunction(()=>!document.getElementById('demo').disabled)
  return page
}
async function panel(page){
  if(await page.isVisible('#profileSettings[open]')){
    await page.click('#syncSettings')
  }else if(await page.locator('.wb-home-header').isVisible()){
    await page.locator('.wb-home-header').getByText('Devices & sync').click()
  }else{
    await page.getByRole('button',{name:'Me',exact:true}).first().click()
    await page.click('#settings')
    await page.click('#syncSettings')
  }
  await page.waitForSelector('#deviceSync[open]')
}
async function exchange(a,b){
  await a.click('#dsCreate')
  await b.click('#dsJoin')
  await a.waitForSelector('#dsCode')
  if(process.env.SYNC_WIFI_HINT){
    const host=Object.values(require('node:os').networkInterfaces()).flat()
      .find(x=>!x.internal&&x.family==='IPv4'&&/^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(x.address))
    if(!host)throw Error('No private LAN for local discovery test')
    for(const page of [a,b]){
      await page.click('#dsNetwork summary')
      await page.fill('#dsAddress',host.address)
    }
  }
  await b.fill('#dsPaste',await a.inputValue('#dsCode'))
  await b.click('#dsSubmit')
  await b.waitForSelector('#dsCode')
  await a.fill('#dsPaste',await b.inputValue('#dsCode'))
  await a.click('#dsSubmit')
  for(const p of [a,b])await p.waitForSelector('#dsMatch')
  assert.ok((await a.textContent('#dsKey'))===(await b.textContent('#dsKey')),'screen verification mismatch')
  await a.click('#dsMatch')
  assert.equal(await a.isVisible('#dsNow'),false)
  await b.click('#dsMatch')
  for(const p of [a,b])await p.waitForSelector('#dsChoose')
}
async function cards(page){
  return page.evaluate(async()=>{const m=await import('./media.js');return (await m.read('cards')).map(c=>[c.name,c.bytes,c.revision])})
}
async function check(){
  const browser=await chromium.launch({executablePath:process.env.CHROME,
    args:['--disable-gpu','--mute-audio','--disable-quic','--renderer-process-limit=2']})
  try{
    const a=await open(browser,390)
    await a.waitForSelector('#demo')
    await a.click('#demo')
    await a.waitForSelector('#leave')
    await a.click('#leave')
    await a.waitForSelector('#recents button:not(.all-projects)')
    const b=await open(browser,process.env.BOTH_COMPACT?360:1366)
    console.log('Sample saved')
    const editor=await open(browser,390,a.context())
    const renameInSecondTab=name=>editor.evaluate(async name=>{
      const m=await import('./media.js')
      await m.manage(await m.read('cards'),{name})
    },name)
    const original=(await cards(a))[0][0]
    await panel(a);await panel(b)
    if(configured){
      for(const page of [a,b]){
        await page.click('#dsLogin')
        await page.waitForSelector('#dsVerify')
        assert.equal(await page.getAttribute('#dsActivate','href'),auth+'/activate')
        await page.waitForFunction(()=>document.querySelector('#dsAccount').textContent.includes('demo@example.invalid'))
        assert.ok(!await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('demo@example.invalid')))
      }
      console.log('Simulated verified provider passed on both devices')
    }
    await exchange(a,b)
    console.log('Direct pairing and mutual confirmation passed')
    await a.waitForFunction(()=>!document.getElementById('dsNow').disabled)
    await renameInSecondTab(original)
    await a.click('#dsNow')
    await a.waitForFunction(()=>document.querySelector('#dsStatus').textContent.startsWith('This project changed'))
    assert.equal(await b.isVisible('#dsAccept'),false)
    console.log('A stale manual selection did not send another tab’s revision')
    await a.click('#dsNow')
    await b.waitForSelector('#dsAccept')
    assert.deepEqual(await cards(b),[])
    await b.click('#dsDecline')
    await a.waitForFunction(()=>document.querySelector('#dsStatus').textContent.startsWith('Declined'))
    assert.deepEqual(await cards(b),[])
    await a.click('#dsNow')
    await b.check('#dsAcceptNext')
    await b.click('#dsAccept')
    await a.waitForFunction(()=>document.querySelector('#dsStatus').textContent.startsWith('Saved on'))
    const before=await cards(b)
    assert.equal(before.length,1)
    assert.ok(before[0][1]>0)
    assert.deepEqual(before[0].slice(0,2),(await cards(a))[0].slice(0,2))
    console.log('Decline, encrypted project and original media passed')
    await a.check('#dsAuto')
    if(process.env.SYNC_CAPTURE)await a.screenshot({path:process.env.SYNC_CAPTURE})
    await a.click('#deviceSync header button')
    await a.click('#settingsBack')
    await a.getByRole('button',{name:'Edit',exact:true}).first().click()
    await a.click('#recents button:not(.all-projects)')
    await a.click('#rename')
    await a.fill('#fields input','Fern trails')
    await a.locator('#sheet').getByRole('button',{name:'Save',exact:true}).click()
    await b.waitForFunction(()=>document.querySelector('#dsStatus').textContent.startsWith('Updated the synced'))
    const after=await cards(b)
    assert.equal(after.length,1)
    assert.equal(after[0][0],'Fern trails')
    assert.equal(after[0][1],before[0][1])
    assert.notEqual(after[0][2],before[0][2])
    console.log('Auto-sync while editing passed')
    await a.click('#leave')
    await panel(a)
    const png=fs.readFileSync(path.join(root,'icon.png'))
    const [picker]=await Promise.all([b.waitForEvent('filechooser'),b.click('#dsChoose')])
    await picker.setFiles(path.join(root,'icon.png'))
    await a.click('#dsAccept')
    await a.click('#dsSave')
    const pending=a.waitForEvent('download')
    await a.locator('#sheet').getByText('Save to device').click()
    const stream=await (await pending).createReadStream(),chunks=[]
    for await(const chunk of stream)chunks.push(chunk)
    assert.ok(Buffer.concat(chunks).equals(png))
    console.log('Reverse media file byte comparison passed')
    await a.click('#dismiss')
    await panel(a)
    await a.click('#dsDrop')
    // Queue a local save and change it in a second tab before the debounce time expires.
    await a.click('#deviceSync header button')
    await a.click('#settingsBack')
    await a.getByRole('button',{name:'Edit',exact:true}).first().click()
    await a.click('#recents button:not(.all-projects)')
    await a.click('#rename')
    await a.fill('#fields input','Selected version')
    await a.locator('#sheet').getByRole('button',{name:'Save',exact:true}).click()
    await editor.waitForFunction(async()=>(await (await import('./media.js')).read('cards'))[0].name==='Selected version')
    await renameInSecondTab('Different tab')
    await a.waitForFunction(()=>document.querySelector('#dsStatus').textContent.startsWith('This project changed'))
    assert.deepEqual(await cards(b),after)
    assert.equal(await a.isChecked('#dsAuto'),false)
    await a.click('#leave')
    await panel(a)
    await a.check('#dsAuto')
    await editor.close()
    console.log('Queued sync did not send another tab’s revision')
    await b.evaluate(async()=>{
      const m=await import('./media.js')
      await m.manage(await m.read('cards'),{name:'Keep local'})
    })
    const edited=await cards(b)
    await a.click('#dsNow')
    await a.waitForFunction(()=>document.querySelector('#dsStatus').textContent.includes('could not save'))
    assert.deepEqual(await cards(b),edited)
    assert.ok(!await a.isChecked('#dsAuto'))
    await a.click(configured?'#dsLogin':'#dsEnd')
    if(configured)assert.ok(!await a.locator('#dsAccount').getByText('demo@example.invalid').count())
    await b.waitForSelector('#dsInitial')
    await b.reload({waitUntil:'domcontentloaded'})
    assert.deepEqual(await cards(b),edited)
    assert.deepEqual(violations,[])
    console.log('Local edit protected, disconnect, reopen and HTTP boundary passed')
    // Disconnect after IndexedDB commits, before the write promise resolves.
    // A completed copy may remain, but the previous pairing must have no new mapping.
    const outcome=await b.evaluate(async()=>{
      const m=await import('./media.js'),p=await import('./device-project.js')
      const [card]=await m.read('cards')
      const item=await p.projectItem(card.id,card.revision,()=>true)
      const proto=IDBTransaction.prototype,original=Object.getOwnPropertyDescriptor(proto,'oncomplete')
      let live=true,aborted=false
      const links=new Map()
      try{
        Object.defineProperty(proto,'oncomplete',{...original,set(fn){
          if(this.mode!=='readwrite')return original.set.call(this,fn)
          return original.set.call(this,event=>{live=false;fn.call(this,event)})
        }})
        await p.acceptProject(item.info,item.blob,()=>live,links,()=>false)
      }catch(error){aborted=error.name==='AbortError'}
      finally{Object.defineProperty(proto,'oncomplete',original)}
      return [aborted,links.size,(await m.read('cards')).length]
    })
    assert.deepEqual(outcome,[true,0,2])
    assert.deepEqual(violations,[])
    console.log('A late IndexedDB completion did not restore disconnected draft links')
  }catch(e){
    for(const page of views)console.error(await page.evaluate(()=>[document.querySelector('#dsStatus')?.textContent,
      Array.from(document.querySelectorAll('dialog[open]')).map(n=>n.id)]).catch(()=>null))
    throw e
  }finally{
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,8000))])
  }
}
check().then(()=>process.exit(0),e=>{console.error(e.message.substring(0,550));process.exit(1)})
