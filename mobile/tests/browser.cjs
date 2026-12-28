// SPDX-License-Identifier: AGPL-3.0-or-later
// Pass a local folder containing clip.mp4 and tone.wav. No remote media is loaded.
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium}=require('playwright-core')
const dir=process.argv[2]
if(!dir)throw Error('Provide a private test media folder.')
async function test(){
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,timeout:120000,args:['--disable-gpu','--renderer-process-limit=2']})
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const page=await ctx.newPage()
    page.setDefaultTimeout(60000)
    const errors=[]
    page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
    page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,190))})
    const click=async name=>{console.log('Click',name);await page.getByRole('button',{name,exact:true}).click()}
    const expect=selector=>page.locator(selector).first().waitFor({state:'visible'})
    const shot=async name=>{console.log('Capture',name);await page.screenshot({path:path.join(dir,name+'.png'),timeout:60000,animations:'disabled'})}
    const checkLayout=async()=>{
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
      assert.ok(overflow<=1,'horizontal overflow '+overflow)
    }
    await page.goto('http://127.0.0.1:49627/',{waitUntil:'domcontentloaded',timeout:180000})
    await expect('#recents .all-projects')
    await checkLayout()
    await click('Try a sample')
    await expect('#clips button')
    // Exercise a WebM-only device even on hosts that prefer MP4. Keep the
    // actual canvas, VP8 encoder, file download and playback decoder.
    const vp8=await page.evaluate(async()=>{
      if(!globalThis.VideoEncoder||!MediaRecorder.isTypeSupported('video/webm'))return false
      const probe=await VideoEncoder.isConfigSupported({codec:'vp8',width:480,height:854,framerate:30})
      if(!probe.supported)return false
      const supports=MediaRecorder.isTypeSupported.bind(MediaRecorder)
      MediaRecorder.isTypeSupported=mime=>mime.includes('webm')&&supports(mime)
      return true
    })
    if(vp8){
      await click('Export');await click('480');await click('Export WebM')
      await expect('progress');await click('Cancel');await click('Stop export')
      await click('Export');await click('480')
      await checkLayout();await shot('export')
      await click('Export WebM')
      const download=page.waitForEvent('download',{timeout:120000})
      await page.getByRole('button',{name:'Save to device'}).click({timeout:110000})
      const output=await download
      await output.saveAs(path.join(dir,'slideshow.webm'))
      await click('Back to editor')
      await page.reload({waitUntil:'domcontentloaded'})
      await page.locator('#recents button:not(.all-projects)').first().click()
      await expect('#clips button')
      console.log('PASS cancelled and exported silent sample')
    }else console.log('SKIP offline VP8 encoder unavailable')
    await click('Play');await page.waitForTimeout(600);await click('Pause')
    await shot('editor');await checkLayout()
    await click('Split')
    assert.equal(await page.locator('#clips button').count(),2)
    await click('Undo');assert.equal(await page.locator('#clips button').count(),1)
    await click('Redo')
    await click('Filters');await click('Vivid')
    await click('Transitions');await click('Wipe');await click('Apply')
    await click('Back to projects')
    await expect('#recents .recent-label')
    await shot('home')
    console.log('Reload');await page.reload({waitUntil:'domcontentloaded',timeout:60000});console.log('Loaded')
    console.log('Open first draft');await page.locator('#recents button:not(.all-projects)').first().click()
    await expect('#clips button')
    assert.equal(await page.locator('#clips button').count(),2)
    for(const [width,height] of [[320,568],[844,390],[1440,900]]){
      await page.setViewportSize({width,height});await checkLayout();await shot('editor-'+width)
    }
    await page.setViewportSize({width:390,height:844})
    await click('Back to projects')
    await expect('#recents .recent-label')
    const upload=async(name,file)=>{
      const chooser=page.waitForEvent('filechooser');await click(name)
      await (await chooser).setFiles(file)
    }
    await upload('New video',{name:'bad.mp4',mimeType:'video/mp4',buffer:Buffer.from('bad')})
    await expect('#notice')
    await upload('New video',path.join(dir,'clip.mp4'))
    await expect('#clips button')
    await click('Text')
    await page.getByRole('textbox',{name:'Text or emoji'}).fill('First take')
    await click('Apply')
    await click('Captions')
    await upload('Import SRT',{name:'sub.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:00,000 --> 00:00:01,000\nCoreCut')})
    await page.getByRole('button',{name:'2 text layers'}).waitFor()
    await click('Audio')
    await upload('Add audio file',path.join(dir,'tone.wav'))
    await expect('#soundtrack.loaded')
    await click('Export')
    await click('480')
    await page.locator('#fields .primary').click()
    await expect('progress');await click('Cancel');await click('Stop export');await page.waitForTimeout(300)
    await click('Export');await click('480')
    await page.locator('#fields .primary').click()
    await expect('progress')
    const saved=page.waitForEvent('download',{timeout:90000})
    await click('Save to device')
    const result=await saved
    await result.saveAs(path.join(dir,'render'+path.extname(result.suggestedFilename())))
    console.log('Export',result.suggestedFilename())
    await click('Back to editor')
    await click('Back to projects')
    await expect('#recents .recent-label')
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>1))
    await ctx.setOffline(true)
    console.log('Reload');await page.reload({waitUntil:'domcontentloaded',timeout:60000});console.log('Loaded')
    await expect('#recents .recent-label')
    assert.equal(await page.locator('#drafts article').count(),2)
    console.log('Open first draft');await page.locator('#recents button:not(.all-projects)').first().click()
    await expect('#soundtrack.loaded')
    assert.deepEqual(errors,[])
    console.log('PASS layout, sample, edit, undo/redo, drafts, error recovery, video, SRT, audio, export, offline')
  }catch(e){console.error(e);throw e}finally{await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,5000))])}
}
test().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
