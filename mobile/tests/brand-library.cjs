// SPDX-License-Identifier: AGPL-3.0-or-later
// node mobile/tests/brand-library.cjs [directory for a synthetic capture]
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const root=path.join(__dirname,'../www'),files=new Set(fs.readdirSync(root))
const base='http://[::1]:49576/touch/',out=process.argv[2]
const engine=process.env.TOUCH_WEBKIT?webkit:chromium

async function logo(){
  const c=document.createElement('canvas')
  c.width=320;c.height=180
  const ctx=c.getContext('2d')
  ctx.fillStyle='#034c61'
  ctx.fillRect(0,0,320,180)
  ctx.fillStyle='#ffb745'
  ctx.beginPath();ctx.arc(160,72,39,0,Math.PI*2);ctx.fill()
  ctx.fillStyle='#86e3e0';ctx.fillRect(102,85,116,5)
  ctx.fillStyle='#034c61';ctx.fillRect(97,90,126,24)
  ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 28px sans-serif';ctx.fillText('BAY STUDIO',160,132)
  return c.toDataURL().split(',')[1]
}
async function movie(){
  const {renderMP4}=await import('./encode.js')
  const canvas=()=>{
    const c=document.createElement('canvas')
    c.width=320;c.height=180
    return c
  }
  const source=canvas(),ctx=source.getContext('2d')
  ctx.fillStyle='#a5dfed';ctx.fillRect(0,0,320,180)
  ctx.fillStyle='#ff9852';ctx.beginPath();ctx.arc(185,90,50,0,Math.PI*2);ctx.fill()
  ctx.fillStyle='#166778';ctx.fillRect(0,103,320,77)
  const clip={key:'v',start:0,end:1,rate:1,volume:0,x:0,y:0,toX:0,toY:0,angle:0,zoom:100,toZoom:140,
    fit:'Fill',light:100,contrast:100,sat:100,gray:0,sepia:0,blur:0,transition:'Cut'}
  const result=await renderMP4(canvas(),{clips:[clip],titles:[]},new Map([['v',{kind:'img',el:source}]]),
    24,{tick(){}},new AbortController().signal,()=>source)
  return Array.from(new Uint8Array(await result.blob.arrayBuffer()))
}
function silence(){
  const wav=Buffer.alloc(44+16000)
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32)
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40)
  return wav
}
// Read only the local metadata and the number of separately stored source files.
async function library(fill=false){
  const db=await new Promise((ok,no)=>{
    const req=indexedDB.open('corecut-web-brand-v1:/touch/')
    req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error)
  })
  const tx=db.transaction(['library','sources'],fill?'readwrite':'readonly')
  const rows=tx.objectStore('library').getAll(),bytes=tx.objectStore('sources').count()
  if(fill)rows.onsuccess=()=>{
    for(let i=rows.result.length;i<48;i++){
      tx.objectStore('library').add({name:'Blue '+i,kind:'color',style:{color:'#2370ee'}})
    }
  }
  await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no})
  db.close()
  return {rows:rows.result,sources:bytes.result}
}

async function check(){
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--mute-audio','--renderer-process-limit=2']})
  const page=await browser.newPage({viewport:{width:1440,height:960},serviceWorkers:'block',reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(18000)
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)})
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),name=url.slice(base.length)||'index.html'
    if(!url.startsWith(base)||!files.has(name)){errors.push('Unexpected resource request');return route.abort()}
    return route.fulfill({path:path.join(root,name)})
  })
  const q=s=>page.locator(s),pane=q('.wb-content'),kit=q('.wb-kit'),sheet=q('#sheet')
  const button=(name,scope=kit)=>scope.getByRole('button',{name,exact:true})
  const click=(name,scope)=>button(name,scope).click()
  const brand=()=>click('Brand kit',q('.wb-rail'))
  const save=async()=>{
    await page.waitForFunction(()=>!document.getElementById('editor').inert)
    await page.getByText('Saved locally',{exact:true}).waitFor()
  }
  const drafts=async()=>{await save();return page.evaluate(async()=>(await import('./media.js')).read('edits'))}
  const upload=async chosen=>{
    const [picker]=await Promise.all([page.waitForEvent('filechooser'),click('Add brand files')])
    await picker.setFiles(chosen)
  }
  const preset=async(type,name)=>{
    await kit.locator('summary').click()
    await click(type)
    await page.getByLabel('Preset name').fill(name)
    await click('Save preset',sheet)
    await button(name).waitFor()
  }
  const use=async(name,action)=>{await click(name);await click(action,sheet)}
  try{
    await page.goto(base,{waitUntil:'domcontentloaded'})
    await q('.wb-sample:enabled').click()
    await save()
    await brand()
    const image={name:'Bay.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(logo),'base64')}
    await upload([image,{...image,name:'Unsupported.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')}])
    await page.getByText(/SVG and documents are excluded/).waitFor()
    assert.deepEqual(await page.evaluate(library),{rows:[],sources:0})
    await upload({...image,buffer:Buffer.from('<svg/>')})
    await save()
    assert.equal((await page.evaluate(library)).sources,0)
    await upload(Array(49).fill(image))
    await page.getByText(/48 items and 64 MiB/).waitFor()
    assert.equal((await page.evaluate(library)).sources,0)
    await page.evaluate(()=>{
      // Reference a single chunk repeatedly so this case needs no large fixture.
      const chunk=new Blob([new Uint8Array(1024*1024)])
      const selected=new DataTransfer()
      selected.items.add(new File(Array(65).fill(chunk),'Large.mp4',{type:'video/mp4'}))
      const input=document.getElementById('files')
      input.files=selected.files
      input.dispatchEvent(new Event('change'))
    })
    await save()
    assert.match(await q('#notice').textContent(),/48 items and 64 MiB/)
    assert.equal((await page.evaluate(library)).sources,0)
    await page.getByLabel('Brand color',{exact:true}).fill('#2370ee')
    await preset('Save brand color','Harbor blue')
    await page.getByLabel('Brand color',{exact:true}).fill('#ff11ee')
    await click('Mono',pane)
    await save()
    await preset('Save clip adjustments','Black and white')
    await preset('Save title style','Opening title')
    const batch=[image]
    if(engine===chromium){
      batch.push({name:'Tide.mp4',mimeType:'video/mp4',buffer:Buffer.from(await page.evaluate(movie))},
        {name:'Air.wav',mimeType:'audio/wav',buffer:silence()})
    }
    await upload(batch)
    await button(image.name).waitFor()
    const {rows,sources}=await page.evaluate(library)
    const [first]=await drafts()
    assert.equal(first.clips.length,1)
    assert.equal(first.overlay,null)
    assert.equal(sources,batch.length)
    assert.equal(rows.length,3+batch.length)
    const text=rows.find(row=>row.kind==='title').style
    assert.equal(text.font,first.titles[0].font)
    assert.ok(!('value' in text||'start' in text||'end' in text))
    assert.ok(!JSON.stringify(rows).includes(first.id))
    assert.ok(rows.every(row=>!('file' in row||'bytes' in row)))
    console.log('Batch rejection, item limit, stored file separation and title privacy passed')
    await click('CoreCut',q('#editor'))
    await q('.wb-projects .wb-card').first().waitFor()
    await page.reload({waitUntil:'domcontentloaded'})
    await q('.wb-sample:enabled').click()
    const draft=async()=>(await drafts()).find(m=>m.id!==first.id)
    assert.equal((await draft()).overlay,null)
    await brand()
    await use('Harbor blue','Use brand color')
    assert.equal(await page.getByLabel('Brand color',{exact:true}).inputValue(),'#2370ee')
    await use('Black and white','Apply adjustments')
    assert.equal((await draft()).clips[0].gray,first.clips[0].gray)
    await use('Opening title','Add styled text')
    assert.equal(await page.getByLabel('Text or emoji').inputValue(),'')
    await page.getByLabel('Text or emoji').fill('Bay Studio')
    await click('Apply',sheet)
    assert.equal((await draft()).titles.at(-1).font,text.font)
    await click('Undo',q('#editor'))
    await save()
    await use(image.name,'Place as logo')
    await click('Apply',sheet)
    const overlay=(await draft()).overlay
    assert.ok(overlay.key)
    await use(image.name,'Place as logo')
    await click('Cancel',sheet)
    assert.deepEqual((await draft()).overlay,overlay)
    console.log('Reopened styles, clean text reuse, undo and overlay replacement cancellation passed')
    if(out){
      await page.mouse.move(1,1)
      await q('#notice').waitFor({state:'hidden'})
      await pane.evaluate(e=>{e.scrollTop=0})
      await page.screenshot({path:path.join(out,'brand-assets.png'),animations:'disabled'})
    }
    if(engine===chromium){
      await use('Tide.mp4','Append to timeline')
      assert.equal((await draft()).clips.length,2)
      await use('Air.wav','Use soundtrack')
      const sound=(await draft()).sound
      assert.ok(sound.key)
      await use('Air.wav','Use soundtrack')
      await click('Cancel',sheet)
      assert.deepEqual((await draft()).sound,sound)
      await use('Air.wav','Use soundtrack')
      await click('Replace soundtrack',sheet)
      assert.notEqual((await draft()).sound.key,sound.key)
      await click('Undo',q('#editor'))
      assert.deepEqual((await draft()).sound,sound)
      console.log('MP4 reuse, WAV reuse, soundtrack replacement, cancellation and undo passed')
    }
    await use(image.name,'Remove from library')
    await click('Cancel',sheet)
    assert.equal((await page.evaluate(library)).sources,sources)
    for(const {name} of batch){
      await use(name,'Remove from library')
      await click('Remove from kit',sheet)
      await button(name).waitFor({state:'detached'})
      await button('Opening title').waitFor()
    }
    assert.equal((await page.evaluate(library)).sources,0)
    assert.deepEqual((await draft()).overlay,overlay)
    assert.deepEqual((await drafts()).find(m=>m.id===first.id),first)
    for(const width of [960,1440]){
      await page.setViewportSize({width,height:width===960?560:960})
      assert.ok(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    }
    await click('CoreCut',q('#editor'))
    await q('.wb-projects .wb-card').first().waitFor()
    await page.reload({waitUntil:'domcontentloaded'})
    await q('.wb-projects .wb-card').first().click()
    await save();await brand()
    await click('Logo overlay',pane)
    await button('Remove overlay',sheet).waitFor()
    await page.keyboard.press('Escape')
    await click('CoreCut',q('#editor'))
    await q('.wb-create:enabled').click()
    await brand()
    await upload(image)
    await click(image.name)
    // Close the blank project in the same task as the start of the file
    // read. A delayed IDB result must not open a draft behind the user.
    await button('Start a project',sheet).evaluate(b=>{
      b.click()
      document.querySelector('.wb-blank').close()
    })
    await q('.wb-create:enabled').waitFor()
    assert.equal(await page.evaluate(async()=>(await (await import('./media.js')).read('edits')).length),2)
    await q('.wb-create:enabled').click()
    await brand()
    await use(image.name,'Start a project')
    const created=(await drafts()).find(row=>row.name==='Bay')
    assert.equal(created.clips.length,1)
    await brand()
    // A second writer fills the library while the first still has it open.
    await page.evaluate(library,true)
    await kit.locator('summary').click()
    await click('Save brand color');await click('Save preset',sheet)
    await page.getByText(/48 items and 64 MiB/).waitFor()
    assert.equal((await page.evaluate(library)).rows.length,48)
    assert.deepEqual(errors,[])
    console.log('Deletion, draft isolation, responsive layout, reopen, project creation and concurrent limits passed')
  }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
