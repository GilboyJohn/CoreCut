// SPDX-License-Identifier: AGPL-3.0-or-later
// Serve only bundled assets to two separate temporary browser profiles.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const path=require('node:path')
const {webkit,chromium}=require('playwright-core')
const fixture='http://127.0.0.1:49627/'
const root=path.join(__dirname,'../www')
const files=new Set(fs.readdirSync(root))

async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch({headless:true,timeout:90000,...(engine===chromium?
    {executablePath:process.env.CHROME,args:['--disable-gpu','--renderer-process-limit=2']}: {})})
  const errors=[]
  try{
    const open=async width=>{
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,acceptDownloads:true,serviceWorkers:'block'})
      await page.route(/^https?:/,route=>{
        const url=route.request().url()
        const name=url.slice(fixture.length)||'index.html'
        if(!url.startsWith(fixture)||!files.has(name))return route.abort()
        return route.fulfill({path:path.join(root,name)})
      })
      page.setDefaultTimeout(45000)
      page.on('pageerror',e=>errors.push(e.message))
      page.on('request',req=>{if(/^https?:/.test(req.url())&&!req.url().startsWith(fixture))errors.push('Unexpected network destination')})
      await page.goto(fixture)
      await page.waitForSelector('#recents button')
      return page
    }
    const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()
    const shot=async(p,name)=>{
      if(process.argv[2])await p.screenshot({path:path.join(process.argv[2],name+'.png'),animations:'disabled'})
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
    const a=await open(390)
    await a.locator('#demo').click()
    await a.locator('#editor:not([hidden])').waitFor()
    await click(a,'Auto enhance')
    await click(a,'Original')
    const sample=()=>a.locator('.compare-frame').evaluate(c=>c.toDataURL())
    const before=await sample()
    await click(a,'Enhanced')
    assert.notEqual(before,await sample())
    await shot(a,'enhance')
    await click(a,'Apply enhancement')
    await click(a,'Undo');await click(a,'Redo')
    await click(a,'Export')
    await shot(a,'export-backup')
    await click(a.locator('#sheet'),'Back up project')
    await shot(a,'backup')
    const pass=randomUUID()
    await a.getByLabel('Passphrase',{exact:true}).fill(pass)
    await a.getByLabel('Repeat passphrase').fill(pass+'x')
    await click(a,'Create encrypted file')
    await a.getByText('Passphrases do not match.').waitFor()
    await a.getByLabel('Repeat passphrase').fill(pass)
    await click(a,'Create encrypted file')
    const download=a.waitForEvent('download')
    await click(a,'Save to device')
    const f=await download
    assert.match(f.suggestedFilename(),/\.cctouch$/)
    const file=await f.path()
    const b=await open(320)
    await b.locator('[data-page=profile]').click()
    await click(b,'Restore backup')
    await shot(b,'restore-backup')
    const pick=b.waitForEvent('filechooser')
    await click(b,'Choose backup')
    await (await pick).setFiles(file)
    await b.getByLabel('Passphrase',{exact:true}).fill(pass+'x')
    await click(b,'Open as a copy')
    await b.getByText(/Wrong passphrase/).waitFor()
    await b.getByLabel('Passphrase',{exact:true}).fill(pass)
    await click(b,'Open as a copy')
    await b.locator('#editor:not([hidden])').waitFor()
    assert.equal(await b.locator('#rename').textContent(),'Copy of Golden hour')
    await click(b,'Back to projects')
    await b.locator('#editor').waitFor({state:'hidden'})
    await b.reload()
    await b.locator('[data-page=library]').click()
    await b.locator('#drafts article').first().waitFor()
    assert.equal(await b.locator('#drafts article').count(),1)
    await b.locator('#drafts').getByText('Copy of Golden hour',{exact:true}).click()
    await b.locator('#editor:not([hidden])').waitFor()
    await click(b,'Adjust')
    const values=await b.locator('#fields input').evaluateAll(nodes=>nodes.slice(0,3).map(n=>n.value))
    assert.notDeepEqual(values,['100','100','100'])
    assert.equal(await a.locator('#rename').textContent(),'Golden hour')
    assert.deepEqual(errors,[])
    console.log('PASS enhancement, undo, encrypted backup, wrong passphrase retry, separate profiles, reopen and adjustments')
  }finally{
    // Bound shutdown after the assertions. Some Windows runners stall
    // closing a headless Chrome session after a file download.
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,5000))])
  }
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
