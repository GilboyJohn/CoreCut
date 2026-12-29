// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercise touch and keyboard search on the real editor in an isolated profile.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const base='http://127.0.0.1:49657/'
const root=path.join(__dirname,'../www')
const files=new Set(fs.readdirSync(root))

async function run(){
  const browser=process.env.TOUCH_WEBKIT?await webkit.launch():
    await chromium.launch({executablePath:process.env.CHROME,args:['--disable-gpu']})
  try{
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844},serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route(/^https?:/,route=>{
      const url=route.request().url(),name=url.slice(base.length)||'index.html'
      if(!url.startsWith(base)||!files.has(name))return route.abort()
      return route.fulfill({path:path.join(root,name)})
    })
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await page.locator('#recents button').first().waitFor()
    assert.equal(await page.locator('#gallery button').count(),0)
    await page.tap('[data-page=templates]')
    const cards=page.locator('#gallery button')
    assert.equal(await cards.count(),24)
    await page.tap('.more-templates')
    assert.equal(await cards.count(),48)
    await page.tap('[data-page=create]')
    await page.tap('#demo')
    await page.locator('#editor').waitFor()
    await page.locator('#play').evaluate(button=>{
      window.playIcon=button.firstElementChild
    })
    await page.tap('#findTool')
    const tools=page.locator('#fields button')
    const search=page.locator('#fields input')
    assert.ok(await tools.count()>10)
    const first=await tools.first().elementHandle()
    await search.fill('xyzzy')
    assert.ok(await page.getByText('No matching tools.',{exact:false}).isVisible())
    await search.fill('TrIm')
    assert.equal(await page.locator('#fields button:visible').count(),1)
    assert.equal(await first.evaluate(node=>node.isConnected),true)
    await page.locator('#fields button:visible').press('Enter')
    await page.getByLabel('End',{exact:true}).waitFor()
    await page.tap('#dismiss')
    assert.ok(await page.locator('#play').evaluate(button=>button.firstElementChild===window.playIcon))
    assert.deepEqual(errors,[])
    console.log('PASS deferred gallery, load more, menu reuse, keyboard Trim and idle transport')
  }finally{await Promise.race([browser.close(),new Promise(r=>setTimeout(r,4000))])}
}
run().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
