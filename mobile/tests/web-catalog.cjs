// SPDX-License-Identifier: AGPL-3.0-or-later
// Standalone Playwright test. Use the site's real static modules in an isolated origin.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const root=path.join(__dirname,'../www')
const files=new Set(fs.readdirSync(root))
const http=require('node:http')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.webmanifest':'application/manifest+json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.wasm':'application/wasm'}
function serve(req,res){
  const name=req.url.split('?')[0].slice(1)||'index.html'
  if(!files.has(name)||req.method!=='GET')return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':mime[path.extname(name)]||'application/octet-stream'})
  fs.createReadStream(path.join(root,name)).pipe(res)
}
async function check(){
  const isWebKit=!!process.env.TOUCH_WEBKIT
  const engine=isWebKit?webkit:chromium
  const browser=await engine.launch(isWebKit?{}:{executablePath:process.env.CHROME,args:['--disable-gpu','--mute-audio','--renderer-process-limit=2','--disable-quic']})
  const server=http.createServer(serve)
  const watchdog=setTimeout(()=>{console.error('Timed out');process.exit(1)},150000)
  try{
    const page=await browser.newPage({viewport:{width:1366,height:820},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true})
    const errors=[]
    page.setDefaultTimeout(15000)
    page.setDefaultNavigationTimeout(40000)
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,process.env.TOUCH_IPV6==='1'?'::1':'127.0.0.1',resolve))
    const origin=(server.address().family==='IPv6'?'http://[::1]:':'http://127.0.0.1:')+server.address().port+'/'
    const button=(name,s='body')=>page.locator(s).getByRole('button',{name,exact:true})
    const click=(name,s)=>button(name,s).click()
    const tool=name=>click(name,'[aria-label="Project tools"]')
    const save=()=>page.getByText('Saved locally',{exact:true}).waitFor()
    const upload=async(name,s,file)=>{
      const [chooser]=await Promise.all([page.waitForEvent('filechooser'),click(name,s)])
      await chooser.setFiles(file)
    }
    await page.route(/^https?:/,route=>{
      if(route.request().url().startsWith(origin))return route.continue()
      errors.push('Unexpected network access')
      return route.abort()
    })
    await page.goto(origin,{waitUntil:'domcontentloaded'})
    await page.locator('.wb-sample:enabled').waitFor()
    const shot=async name=>{
      if(!process.argv[2])return
      await page.locator('#notice').waitFor({state:'hidden'})
      await page.screenshot({path:path.join(process.argv[2],name+'.png')})
    }
    const only=name=>page.locator('.wb-content .wb-card').filter({hasText:name}).first()
    const search=async(name,q)=>page.locator('.wb-content').getByLabel('Search '+name,{exact:true}).fill(q)
    const count=async n=>page.waitForFunction(n=>document.querySelectorAll('#clips button').length===n,n)
    await click('Create new')
    await tool('Templates')
    await page.getByText(/^1,124 layouts/).waitFor()
    await search('templates','Night train diary')
    await only('Night train diary').click()
    await click('Create sample project','#sheet')
    await count(4);await save()
    const length=()=>page.locator('#seek').evaluate(el=>Number(el.max))
    const titles=()=>page.textContent('#textTrack')
    const checkLayoutTitle=async()=>{
      // The timeline summarizes only the first four titles. Inspect the actual list.
      await click('5 text layers')
      await button('00:15 Your text','#sheet').waitFor()
      await page.keyboard.press('Escape')
    }
    assert.equal(await length(),7.8)
    assert.match(await titles(),/AFTER HOURS.*The city stays up/)
    await tool('Templates')
    await page.evaluate(()=>{
      const el=document.querySelector('#seek')
      el.value='1';el.dispatchEvent(new Event('input'))
    })
    await shot('storyboard-wide')
    await only('Night train diary').click()
    assert.deepEqual(await page.locator('.wb-shot>span:last-child').allTextContents(),['2.5s','1.1s','1.2s','3s'])
    await shot('storyboard-preview')
    await page.keyboard.press('Escape')
    console.log('Created four shots in a new draft')
    await tool('Templates')
    await search('templates','The invitation')
    await only('The invitation').click()
    await click('Append sample sequence','#sheet')
    await count(6);await save()
    assert.equal(await length(),15.3)
    assert.match(await titles(),/The city stays up.*SAVE THE DATE.*Join us at sunset/)
    await click('Undo');await count(4)
    assert.equal(await length(),7.8)
    assert.doesNotMatch(await titles(),/SAVE THE DATE/)
    await click('Redo');await count(6)
    await tool('Templates')
    await search('templates','Split screen · 4')
    await only('Split screen · 4').click()
    await click('Append sample sequence','#sheet')
    await count(7);await save();await click('Undo');await count(6)
    console.log('Append, undo, redo and split-screen insertion passed')
    const file={name:'Studio mark.png',mimeType:'image/png',buffer:fs.readFileSync(path.join(root,'icon.png'))}
    await tool('Templates')
    await search('templates','The invitation')
    await only('The invitation').click()
    await upload('Choose 2 files','#sheet',file)
    await page.getByText('Choose exactly 2 files for this layout.').waitFor()
    await count(6)
    assert.equal(await length(),15.3)
    await upload('Choose 2 files','#sheet',[file,{...file,name:'Second frame.png'}])
    await count(8);await save()
    await click('Undo');await count(6)
    console.log('File count rejected without changing the project, then two selected images appended')
    await tool('Templates')
    const layout={materials:{texts:[{id:'t',content:'Do not retain these words'}],
      videos:[{path:'/private/footage.mov'}]},tracks:[
        {type:'video',segments:[{target_timerange:{start:0,duration:3000000}}]},
        {type:'text',segments:[{material_id:'t',target_timerange:{start:0,duration:1700000}}]}
      ]}
    const importLayout=async(retry=false)=>{
      await upload(retry?'Choose another layout':'Import CapCut layout',retry?'#sheet':'.wb-content',
        {name:'layout.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(layout))})
      await page.getByLabel('Template name').fill('Waterfront title')
      await click('Save layout','#sheet')
      await only('Waterfront title').waitFor()
    }
    await upload('Import CapCut layout','.wb-content',{name:'broken.json',mimeType:'application/json',buffer:Buffer.from('invalid')})
    await page.getByText('Could not read layout',{exact:true}).waitFor()
    await count(6)
    await importLayout(true)
    assert.equal(await page.evaluate(()=>/Do not retain|footage[.]mov/.test(JSON.stringify(localStorage))),false)
    await tool('Elements');await tool('Templates')
    await only('Waterfront title').click()
    await click('Append sample sequence','#sheet')
    await count(7);await save()
    assert.equal(await length(),18.3)
    await checkLayoutTitle()
    await only('Waterfront title').click()
    await click('Remove layout','#sheet');await click('Remove','#sheet')
    await only('Waterfront title').waitFor({state:'detached'})
    await count(7);await click('Undo');await count(6)
    await button('4 text layers').waitFor()
    await click('Redo');await count(7);await save()
    console.log('Imported layout, stripped words and path, appended and removed the saved preset without changing the draft')
    await importLayout()
    await click('CoreCut','#editor')
    await page.reload({waitUntil:'domcontentloaded'})
    await page.locator('.wb-projects .wb-card').filter({hasText:'Night train diary'}).first().click()
    await count(7);await save()
    assert.equal(await length(),18.3)
    assert.match(await titles(),/The city stays up.*SAVE THE DATE.*Join us at sunset/)
    await checkLayoutTitle()
    await page.setViewportSize({width:960,height:560})
    await tool('Templates')
    await only('Waterfront title').click()
    await button('Choose 1 file','#sheet').waitFor()
    assert.ok(await page.evaluate(()=>document.querySelector('#sheet').scrollWidth<=document.querySelector('#sheet').clientWidth+1))
    await page.keyboard.press('Escape')
    await click('CoreCut','#editor')
    await page.setViewportSize({width:390,height:844})
    await page.locator('[data-page=templates]').click()
    await click('Saved','#topics')
    await page.locator('#gallery button').filter({hasText:'Waterfront title'}).click()
    await click('Try template','#sheet')
    await count(1)
    assert.equal(await length(),3)
    assert.match(await titles(),/Your text/)
    await click('Back to projects')
    await page.locator('#gallery button').filter({hasText:'Waterfront title'}).click()
    await click('Remove layout','#sheet')
    await click('Remove','#sheet')
    await page.locator('[data-page=create]').click()
    await page.setViewportSize({width:1366,height:820})
    await page.locator('.wb-sample:enabled').waitFor()
    await click('Create new')
    await tool('Templates')
    assert.equal(await only('Waterfront title').count(),0)
    await search('templates','The invitation')
    await only('The invitation').click()
    await upload('Choose 2 files','#sheet',[file,{...file,name:'Second frame.png'}])
    await count(2);await save()
    assert.equal(await length(),7.5)
    console.log('Reimport, save and reopen, compact recovery and a new draft from chosen files passed')
    assert.deepEqual(errors,[])
  }finally{
    server.close()
    clearTimeout(watchdog)
    // Keep slow browser shutdown on Windows separate from the edit assertions.
    let timer
    try{
      await Promise.race([browser.close(),new Promise(resolve=>{
        timer=setTimeout(()=>{console.warn('Browser shutdown exceeded 8 seconds');resolve()},8000)
      })])
    }finally{clearTimeout(timer)}
  }
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
