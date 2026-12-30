// SPDX-License-Identifier: AGPL-3.0-or-later
// Run against a local, synthetic English WAV starting with "Good morning".
// Never use a production profile or upload a recording for this test.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const http=require('node:http')
const path=require('node:path')
const {chromium}=require('playwright-core')
const root=path.join(__dirname,'../www')
const files=new Set(fs.readdirSync(root))
const mime={'.js':'text/javascript','.html':'text/html','.png':'image/png','.jpg':'image/jpeg',
  '.css':'text/css','.wasm':'application/wasm','.txt':'text/plain','.woff2':'font/woff2',
  '.webmanifest':'application/manifest+json','.webp':'image/webp','.gif':'image/gif'}

async function check(){
  const fixture=process.argv[2]
  if(!fixture||!fixture.endsWith('.wav')||fs.statSync(fixture).size>2*1024*1024)
    throw Error('Pass a short synthetic WAV as the first argument.')
  const voice=fs.readFileSync(fixture)
  let requests=0
  const server=http.createServer((req,res)=>{
    const name=req.url.split('?')[0].replace(/^\/touch\//,'')||'index.html'
    if(req.method!=='GET'||!files.has(name))return res.writeHead(404).end()
    if(name==='whisper-base.bin')requests++
    const file=path.join(root,name)
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream',
      'Cache-Control':'no-store','Content-Length':fs.statSync(file).size})
    fs.createReadStream(file).pipe(res)
  })
  const service=await chromium.launchServer({executablePath:process.env.CHROME,timeout:90000,
    args:['--disable-gpu','--mute-audio','--renderer-process-limit=2','--disable-quic']})
  try{
    const host=process.env.TOUCH_IPV6==='1'?'::1':'127.0.0.1'
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,host,resolve))
    const base=(host==='::1'?'http://[::1]:':'http://127.0.0.1:')+server.address().port+'/touch/'
    const browser=await chromium.connect(service.wsEndpoint())
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'})
    page.setDefaultTimeout(60000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const click=(name,scope='body')=>page.locator(scope).getByRole('button',{name,exact:true}).first().click()
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active,null,{timeout:120000})
    await click('Try a sample')
    await click('Audio','#editor nav')
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),click('Add audio file','dialog[open]')])
    await picker.setFiles({name:'Example.wav',mimeType:'audio/wav',buffer:voice})
    await page.locator('dialog[open]').waitFor({state:'hidden'})
    await click('Captions')
    await click('Auto captions','dialog[open]')
    const engine=page.getByLabel('Caption engine')
    const language=page.locator('#sheet').getByRole('combobox',{name:'Spoken language',exact:true})
    assert.equal(await engine.inputValue(),'whisper')
    assert.equal(await language.locator('option').count(),100)
    await language.selectOption('tl')
    await engine.selectOption('vosk')
    assert.equal(await language.isVisible(),false)
    await engine.selectOption('whisper')
    assert.equal(await language.inputValue(),'tl')
    await language.selectOption('en')
    assert.equal(requests,0)
    await click('Generate captions')
    await page.getByText('Review captions',{exact:true}).waitFor({timeout:270000})
    const rows=page.locator('dialog[open] textarea')
    assert.match(await rows.first().inputValue(),/good morning/i)
    assert.match(await page.locator('dialog[open]').innerText(),/\d\d:\d\d\.\d{3}/)
    await rows.first().fill('Reviewed words')
    await click('Add captions','dialog[open]')
    await page.locator('#cueLane button[aria-label*="Reviewed words"]').first().waitFor()
    assert.equal(requests,1)
    console.log('Caption review and timeline passed')
    await page.context().setOffline(true)
    await page.reload({waitUntil:'domcontentloaded'})
    const success=await page.evaluate(async base64=>{
      const {transcribe}=await import('./auto-captions.js')
      const file=new File([Uint8Array.from(atob(base64),s=>s.charCodeAt(0))],'Example.wav',{type:'audio/wav'})
      const assets=new Map([['voice',{kind:'audio',file,length:4}]])
      const project={clips:[],sound:{key:'voice',volume:90,loop:false}}
      const lines=await transcribe(project,assets,4,'en',new AbortController().signal,()=>{},'whisper')
      return /good morning/i.test(lines[0].value)&&lines.every((row,i)=>
        row.start>=(lines[i-1]?.end||0)&&row.start<row.end&&row.end<=4)
    },voice.toString('base64'))
    assert.ok(success)
    assert.equal(requests,1)
    assert.deepEqual(errors,[])
    console.log('Offline transcription and timing passed with one model fetch')
  }finally{
    server.close()
    server.closeAllConnections()
    await Promise.race([service.close().catch(()=>{}),new Promise(resolve=>setTimeout(resolve,15000).unref())])
    if(service.process().exitCode===null)service.process().kill()
  }
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  // The Windows automation transport can outlive its isolated browser.
  setTimeout(()=>process.exit(process.exitCode||0),1000).unref()
})
