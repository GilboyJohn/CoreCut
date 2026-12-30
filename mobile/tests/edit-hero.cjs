// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercise the Edit banner and pinned creation shortcuts on an isolated origin.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const http=require('node:http')
const path=require('node:path')
const {chromium,webkit}=require('playwright-core')

const root=path.join(__dirname,'../www')
const types={js:'text/javascript',css:'text/css',html:'text/html',jpg:'image/jpeg',webp:'image/webp',png:'image/png',
  webmanifest:'application/manifest+json',woff2:'font/woff2',wasm:'application/wasm',gif:'image/gif'}
const files=new Set(fs.readdirSync(root))
const server=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html'
  if(!files.has(file))return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':types[file.split('.').pop()]||'application/octet-stream'})
  res.end(fs.readFileSync(path.join(root,file)))
})

async function check(){
  const engine=process.env.TOUCH_WEBKIT?webkit:chromium
  const browser=await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,args:['--disable-gpu','--disable-http2','--renderer-process-limit=2']})
  try{
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'::1',resolve))
    const base='http://[::1]:'+server.address().port+'/'
    const page=await browser.newPage({viewport:{width:390,height:866},hasTouch:true,isMobile:true,
      reducedMotion:'no-preference',serviceWorkers:'block'})
    page.setDefaultTimeout(15000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route(/^https?:/,route=>{
      if(route.request().url().startsWith(base))return route.continue()
      errors.push('Unexpected external request')
      return route.abort()
    })
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:40000})
    await page.evaluate(()=>document.documentElement.style.setProperty('--top','42px'))
    await page.locator('#recents button').first().waitFor()
    const reel=page.locator('#heroReel')
    const pause=page.locator('#heroPause')
    const scene=async i=>page.waitForFunction(i=>document.getElementById('heroReel').dataset.scene===String(i),i)
    assert.equal(await reel.count(),1,'Edit has a swipeable hero')
    const moving=()=>reel.evaluate(node=>node.getAnimations({subtree:true})
      .some(a=>a.playState==='running'&&a.effect.getTiming().iterations===Infinity))
    await scene(0)
    assert.equal(await moving(),true,'The initial idea is animated')
    assert.match(await pause.getAttribute('aria-label'),/pause/i)
    await pause.tap()
    assert.match(await pause.getAttribute('aria-label'),/play|resume/i)
    assert.equal(await moving(),false,'Pause stops the artwork')
    await page.locator('#heroNext').tap()
    await scene(1)
    await page.getByRole('button',{name:/Browse templates/}).tap()
    await page.locator('#gallery button').first().waitFor()
    await page.locator('[data-page=create]').tap()
    await reel.press('ArrowRight')
    await scene(2)
    await reel.press('ArrowLeft')
    await scene(1)
    // A drag must change panels without activating the action under the pointer.
    const swipe=async(start,end)=>{
      await page.mouse.move(start,125)
      await page.mouse.down()
      await page.mouse.move(end,125,{steps:12})
      await page.mouse.up()
    }
    await swipe(60,310)
    await scene(0)
    await swipe(60,310)
    await scene(3)
    await swipe(310,60)
    await scene(0)
    assert.equal(await page.isVisible('#editor'),false)

    const scroll=async y=>page.evaluate(async y=>{
      scrollTo(0,y)
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)
      const rect=id=>document.getElementById(id).getBoundingClientRect()
      return {top:rect('new').top,height:rect('new').height,photo:rect('photo').height,
        dock:rect('dock').top,tools:rect('quick').top}
    },y)
    const wide=await scroll(0)
    assert.ok(Math.abs(wide.height-114)<10)
    const half=await scroll(175)
    const small=await scroll(9999)
    assert.ok(wide.height>half.height&&half.height>small.height,'Shortcuts collapse progressively')
    assert.ok(Math.abs(small.top-52)<5&&Math.abs(small.height-50)<5,'Shortcuts respect the top inset')
    assert.equal(small.photo,small.height)
    assert.ok(small.tools<wide.tools-300)
    assert.equal(small.dock,wide.dock)
    for(const name of ['New video','Edit photo']){
      const action=page.getByRole('button',{name,exact:true})
      assert.equal(await action.count(),1)
      // Locator.tap scrolls sticky items into view, masking tap interception.
      assert.ok(await action.evaluate(b=>{
        const r=b.getBoundingClientRect()
        return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
      }),name+' receives taps while pinned')
    }
    // Opacity alone must not leave invisible interactive controls behind.
    const hidden=await page.evaluate(()=>{
      const nodes=document.querySelectorAll('#heroPause,#heroNext,#demo,#find,#recents button')
      const reachable=[]
      for(const node of nodes){
        node.focus({preventScroll:true})
        const r=node.getBoundingClientRect()
        if(document.activeElement===node||node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
          reachable.push(node.id||node.textContent)
      }
      return reachable
    })
    assert.deepEqual(hidden,[])
    const allTools=page.locator('#quick').getByRole('button',{name:/^All tools/})
    const lab=page.locator('#lab'),dock=page.locator('#dock')
    const label=await allTools.textContent()
    const initialOffset=await page.evaluate(()=>scrollY)
    await allTools.tap()
    assert.equal(await page.evaluate(()=>document.activeElement.id),'allToolsHeading')
    assert.equal(await dock.isVisible(),false)
    assert.equal(await lab.getByText('Recent',{exact:true}).count(),0)
    const toolCount=await lab.locator('#actions button,#formats button').count()
    assert.equal(label,'All tools ('+toolCount+')')
    await page.keyboard.press('Escape')
    assert.equal(await dock.isVisible(),true)
    assert.ok(await allTools.evaluate(button=>button===document.activeElement))
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-initialOffset)<3)
    await allTools.tap()
    await lab.getByRole('button',{name:'My projects'}).tap()
    assert.equal(await page.isVisible('#library'),true)
    await page.locator('[data-page=lab]').tap()
    assert.equal(await dock.isVisible(),true)
    assert.equal(await lab.locator('section').first().locator('h2').textContent(),'Recent')
    assert.equal(await lab.locator('section').first().locator('button').textContent(),'My projects')
    for(const width of [320,390,844,1440]){
      await page.setViewportSize({width,height:width===844?390:866})
      assert.ok(await lab.evaluate(node=>node.scrollWidth<=innerWidth+1),'Tool layout at '+width)
    }
    await page.setViewportSize({width:390,height:866})
    await page.locator('[data-page=create]').tap()
    await allTools.tap()
    await lab.getByRole('button',{name:'Close all tools'}).tap()
    assert.equal(await page.isVisible('#create'),true)
    assert.deepEqual(await scroll(0),wide)
    await page.locator('[data-page=templates]').tap()
    assert.equal(await reel.isVisible(),false)
    await page.locator('[data-page=create]').tap()
    assert.equal(await reel.isVisible(),true)
    await pause.tap()
    assert.equal(await moving(),true)
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.waitForFunction(()=>!document.querySelector('#heroReel').getAnimations({subtree:true})
      .some(a=>a.playState==='running'&&a.effect.getTiming().iterations===Infinity))
    await page.locator('#heroNext').tap()
    await scene(1)
    await reel.press('ArrowLeft')
    await scene(0)
    await page.locator('#demo').tap()
    await page.locator('#editor').waitFor()
    assert.equal(await page.textContent('#rename'),'Golden hour')
    assert.deepEqual(errors,[])
    console.log('PASS Edit swipes, keyboard, pause, pinned shortcuts, tab switch, reduced motion and sample')
  }finally{
    server.close()
    await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,4000))])
  }
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
