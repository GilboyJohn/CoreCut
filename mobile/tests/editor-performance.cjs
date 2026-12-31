// SPDX-License-Identifier: AGPL-3.0-or-later
// Real editor on a fresh origin with no service worker or user media.
// Run once with CHROME set and once with TOUCH_WEBKIT=1.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')
const folder=path.join(__dirname,'../www')
const files=new Set(fs.readdirSync(folder))
const base='http://localhost:49341/touch/'

async function editFixture(page,store,long=false){
  await page.evaluate(async ({store,long})=>{
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('corecut-touch-1')
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
    try{
      const tx=db.transaction(store,'readwrite'),table=tx.objectStore(store)
      const done=new Promise((resolve,reject)=>{
        tx.oncomplete=resolve
        tx.onabort=()=>reject(tx.error)
      })
      if(store==='cards'){
        table.clear()
        for(let i=0;i<400;i++){
          const id='sample'+i
          table.put({id,name:'Sample '+i,kind:'video',time:1700000000000+i,bytes:170000,duration:5},id)
        }
      }else{
        const read=table.getAll()
        read.onsuccess=()=>{
          const [draft]=read.result
          if(long)draft.clips[0].end=800
          const step=long?.2:.004
          draft.titles=Array.from({length:long?4000:1000},(_,i)=>({
            caption:'Classic',start:i*step,end:(i+1)*step,value:'Line '+i,size:6,font:'sans-serif',color:'#fff',y:76,
          }))
          table.put(draft,draft.id)
        }
      }
      await done
    }finally{db.close()}
  },{store,long})
}

async function previewPixels(page){
  const results=await page.evaluate(async()=>{
    const {frame,previewTitles}=await import('./timeline.js')
    const {styled}=await import('./caption-timing.js')
    const clips=[{key:'a',start:0,end:6,volume:100,rate:1,x:0,y:0,zoom:100,toZoom:100,
      angle:0,fit:'Fill',transition:'Cut',light:100,sat:100,contrast:100,gray:0,sepia:0,blur:0}]
    const make=alpha=>document.createElement('canvas').getContext('2d',{alpha,willReadFrequently:true})
    const source=make(false)
    source.fillStyle='#39748f';source.fillRect(0,0,300,150)
    const cue=styled({value:'Été at the bay\nÀ bientôt!',start:.2,end:2,y:80},'Classic')
    const titles=[cue,styled({...cue,start:2.2,end:5,value:'look for words'},'Spotlight'),
      {...cue,start:4.5,end:5.5,y:42,motion:'Lift'}]
    const view=previewTitles(titles)
    let largest=0,average=0,compared=0
    let clearError=0,boundsError=0
    function bounds(pixels,w,h){
      let left=w,right=0,top=h,bottom=0
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i]<190)continue
        const x=i/4%w,y=Math.floor(i/4/w)
        left=Math.min(left,x);right=Math.max(right,x)
        top=Math.min(top,y);bottom=Math.max(bottom,y)
      }
      return [left,right,top,bottom]
    }
    for(const alpha of [true,false])for(const [w,h] of [[360,640],[640,360]]){
      const direct=make(alpha),cached=make(alpha)
      for(const ctx of [direct,cached]){ctx.canvas.width=w;ctx.canvas.height=h}
      for(const t of [0,.2,.3,1.9,2,2.2,3.2,4.25,4.52,5,5.8,1]){
        frame(direct,source.canvas,null,{clips,titles},t)
        frame(cached,source.canvas,null,{clips,titles},t,false,view)
        const a=direct.getImageData(0,0,w,h).data,b=cached.getImageData(0,0,w,h).data
        let total=0
        for(let i=0;i<a.length;i++){
          const delta=Math.abs(a[i]-b[i])
          total+=delta;largest=Math.max(largest,delta)
        }
        const left=bounds(a,w,h),right=bounds(b,w,h)
        boundsError=Math.max(boundsError,...left.map((v,i)=>Math.abs(right[i]-v)))
        if(alpha)clearError=Math.max(clearError,total/a.length)
        average=Math.max(average,total/a.length);compared++
      }
    }
    return {largest,average,compared,clearError,boundsError}
  })
  console.log('Preview / output comparison',results)
  // Opaque Chromium surfaces can apply subpixel text antialiasing. Check
  // the ink bounds separately and compare like-for-like alpha surfaces.
  assert.ok(results.boundsError<=1)
  assert.ok(results.clearError<.05)
  assert.ok(results.average<.3)
}

async function captions(page){
  await page.click('#demo')
  await page.click('#leave')
  const recent='#recents button:not(.all-projects)'
  await page.waitForSelector(recent)
  await editFixture(page,'edits')
  await page.click(recent)
  await page.waitForFunction(()=>document.getElementById('cueLane').childElementCount===1000)
  const edits=await page.evaluate(()=>{
    const get=id=>document.getElementById(id)
    const lane=get('cueLane'),watch=new MutationObserver(()=>{})
    watch.observe(lane,{childList:true,subtree:true})
    get('rename').click()
    document.querySelector('#fields input').value='Week at sea'
    Array.from(document.querySelectorAll('#fields button')).find(b=>b.textContent==='Save').click()
    const renamed=get('rename').textContent
    get('undo').click()
    const undone=get('rename').textContent
    get('redo').click()
    const changes=watch.takeRecords().length
    watch.disconnect()
    return {changes,renamed,undone,redone:get('rename').textContent}
  })
  assert.equal(edits.renamed,'Week at sea')
  assert.notEqual(edits.undone,edits.renamed)
  assert.equal(edits.redone,edits.renamed)
  assert.equal(edits.changes,0)
  const deleteSecond=async()=>{
    await page.evaluate(()=>document.getElementById('cueLane').children[1].click())
    await page.locator('#cueTools').getByRole('button',{name:'Delete',exact:true}).click()
    return page.evaluate(()=>document.getElementById('cueLane').children[1].textContent)
  }
  assert.equal(await deleteSecond(),'Line 2')
  assert.equal(await deleteSecond(),'Line 3')
  await page.click('#undo')
  await page.click('#leave')
  await page.click(recent)
  await page.waitForFunction(()=>document.getElementById('cueLane').childElementCount===999)
  assert.equal(await page.locator('#cueLane button').nth(1).textContent(),'Line 2')
  await page.click('#leave')
  await page.waitForSelector(recent)
  console.log('PASS 1,000 captions, no row changes during rename/undo/redo, delete, restore and reopen')
}

async function longCaptions(page){
  const recent='#recents button:not(.all-projects)'
  await editFixture(page,'edits',true)
  await page.click(recent)
  const buttons=page.locator('#cueLane button')
  const jump=t=>page.locator('#seek').evaluate((s,t)=>{
    s.value=t;s.dispatchEvent(new Event('input'))
  },t)
  await buttons.first().waitFor()
  for(const t of [600.1,200.1,5.3,799.9,400.1]){
    await jump(t)
    assert.ok(await buttons.count()<100,'bounded row count')
    assert.ok(await page.locator('#cueLane').getByText('Line '+Math.floor(t*5),{exact:true}).isVisible())
  }
  await page.click('#zoom')
  assert.ok(await buttons.count()<60)
  // The first and last anchors remain focusable across a virtual gap.
  await buttons.first().focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Line 1')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Line 0')
  await jump(400.1)
  const middle=page.locator('#cueLane').getByText('Line 2000',{exact:true})
  await middle.click()
  await jump(750.1)
  assert.equal(await middle.getAttribute('aria-pressed'),'true')
  await page.locator('#cueTools').getByRole('button',{name:'Delete',exact:true}).click()
  await jump(400.1)
  assert.equal(await middle.count(),0)
  await page.click('#undo')
  await page.click('#leave')
  await page.click(recent)
  await buttons.first().waitFor()
  await jump(400.1)
  assert.ok(await middle.isVisible())
  await page.click('#leave')
  await page.waitForSelector(recent)
  console.log('PASS 4,000 captions, windowed seeks, keyboard, zoom, selection, delete, undo and reopen')
}

async function library(page){
  await editFixture(page,'cards')
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForSelector('#recents .all-projects')
  const rows=page.locator('#drafts .lib-card')
  assert.equal(await rows.count(),0)
  const opening=await page.evaluate(()=>{
    document.querySelector('[data-page=library]').click()
    const info=document.querySelector('.lib-info')
    const list=document.getElementById('drafts')
    const count=list.childElementCount
    info.lastElementChild.click()
    info.querySelector('button').click()
    return [count,info.querySelector('h2').textContent]
  })
  assert.deepEqual(opening,[24,'400 selected'])
  await page.waitForSelector('#drafts[aria-busy]',{state:'detached'})
  assert.equal(await rows.count(),400)
  assert.equal(await page.locator('#drafts [aria-pressed=true]').count(),400)
  await rows.first().click()
  assert.equal(await page.locator('.lib-info h2').textContent(),'399 selected')
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Search projects',exact:true}).click()
  await page.evaluate(()=>{
    const search=document.querySelector('#project-search input')
    for(const term of ['S','Sa','Sam','Sample 3','Sample 39']){
      search.value=term
      search.dispatchEvent(new Event('input'))
    }
  })
  await page.getByRole('button',{name:'Sort projects',exact:true}).click()
  await page.getByRole('button',{name:'Name',exact:true}).click()
  assert.deepEqual(await rows.locator('strong').allTextContents(),['Sample 39',...Array.from({length:10},(_,i)=>'Sample 39'+i)])
  await page.evaluate(()=>{
    document.querySelector('#project-search button').click()
    document.querySelector('[data-page=create]').click()
  })
  await page.waitForSelector('#drafts[aria-busy]',{state:'detached'})
  await page.click('[data-page=library]')
  await page.waitForFunction(()=>document.querySelectorAll('#drafts article').length===400)
  assert.equal(await rows.last().locator('strong').textContent(),'Sample 399')
  console.log('PASS 400 projects, hidden Home list, progressive selection, rapid search, sorting and navigation')
}

async function run(){
  const browser=await (process.env.TOUCH_WEBKIT?webkit:chromium).launch({
    headless:true,timeout:90000,...(process.env.TOUCH_WEBKIT?{}:{
      executablePath:process.env.CHROME,args:['--disable-gpu','--renderer-process-limit=2'],
    }),
  })
  try{
    console.log('Browser ready')
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route(/^https?:/,route=>{
      const url=route.request().url(),name=url.slice(base.length).split('?')[0]||'index.html'
      if(!url.startsWith(base)||!files.has(name))return route.abort()
      return route.fulfill({path:path.join(folder,name)})
    })
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:90000})
    await page.waitForSelector('#recents .all-projects')
    console.log('Home ready')
    await previewPixels(page)
    await captions(page)
    await longCaptions(page)
    await library(page)
    assert.deepEqual(errors,[])
  }finally{
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,5000))])
  }
}

const limit=setTimeout(()=>{console.error('Editor test timed out');process.exit(1)},150000)
run().then(()=>{clearTimeout(limit);process.exit(0)},e=>{console.error(e);process.exit(1)})
