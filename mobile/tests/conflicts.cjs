// SPDX-License-Identifier: AGPL-3.0-or-later
// Two tabs share real IndexedDB stores in an otherwise empty WebKit profile.
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')
const {webkit}=require('playwright-core')

const root=path.join(__dirname,'../www')
const files=new Set(fs.readdirSync(root))
const url='http://127.0.0.1:49627/'
const button=(page,name)=>page.getByRole('button',{name,exact:true}).click()
const clickOption=(page,name)=>button(page.getByRole('dialog'),name)
async function rename(page,name){
  await page.locator('#rename').click()
  await page.locator('#fields input').fill(name)
  await clickOption(page,'Save')
}
async function library(page){
  await page.goto(url)
  await page.locator('#recents button').first().waitFor()
  await page.locator('[data-page=library]').click()
}
async function options(page,name,choice){
  await button(page,'More options for '+name)
  await clickOption(page,choice)
}
async function openDraft(page,name){
  await library(page)
  await page.locator('#drafts').getByText(name,{exact:true}).click()
  await page.locator('#editor').waitFor()
}
async function leave(page){
  await button(page,'Back to projects')
  await page.locator('#editor').waitFor({state:'hidden'})
}
async function check(){
  const browser=await webkit.launch({headless:true})
  try{
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
    const errors=[]
    await context.route(/^https?:/,route=>{
      const request=route.request().url()
      const name=request.slice(url.length)||'index.html'
      if(!request.startsWith(url)||!files.has(name))return route.abort()
      return route.fulfill({path:path.join(root,name)})
    })
    context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)))
    context.setDefaultTimeout(15000)
    const a=await context.newPage(),b=await context.newPage()
    await a.goto(url)
    await a.locator('#recents button').first().waitFor()
    await button(a,'Try a sample')
    await leave(a)
    await a.locator('#drafts article').first().waitFor({state:'attached'})
    // A 0.1.3 project has no revision, type, favorite or trash metadata.
    await a.evaluate(async()=>{
      const media=await import('./media.js')
      const [{id,name,duration,cover,time}]=await media.read('cards')
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('corecut-touch-1',1)
        request.onsuccess=()=>resolve(request.result)
        request.onerror=()=>reject(request.error)
      })
      const tx=db.transaction('cards','readwrite')
      tx.objectStore('cards').put({id,name,duration,cover,time},id)
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
      db.close()
    })
    await openDraft(a,'Golden hour')
    await openDraft(b,'Golden hour')
    await rename(a,'First edit')
    await leave(a)
    await rename(b,'My edit')
    await b.locator('#sheet [role=alert]').waitFor()
    await clickOption(b,'Save as copy')
    assert.equal(await b.locator('#rename').textContent(),'Copy of My edit')
    // Undo and redo after the fork must keep saving to the new project.
    await button(b,'Undo')
    await button(b,'Redo')
    await leave(b)
    await library(a)
    assert.equal(await a.locator('#drafts article').count(),2)
    await openDraft(b,'Copy of My edit')
    await leave(b)

    // One stale project must roll back a whole multi-project change.
    await library(b)
    await button(b,'Select')
    await button(b,'Select all')
    await button(b,'Move to Trash')
    await options(a,'First edit','Add to Favorites')
    await a.locator('#sheet').waitFor({state:'hidden'})
    await clickOption(b,'Move to Trash')
    await clickOption(b,'Review Library')
    assert.equal(await b.locator('#drafts article').count(),2)

    await openDraft(b,'First edit')
    await options(a,'First edit','Move to Trash')
    await clickOption(a,'Move to Trash')
    await a.locator('#drafts strong').filter({hasText:'First edit'}).waitFor({state:'detached'})
    await rename(b,'Still open')
    await clickOption(b,'Keep editing')
    await button(b,'Back to projects')
    await clickOption(b,'Discard unsaved edits')
    await b.locator('#editor').waitFor({state:'hidden'})
    await library(b)
    await button(b,'Trash')
    await options(b,'First edit','Delete permanently')
    await button(a,'Trash')
    await options(a,'First edit','Restore project')
    await a.locator('#drafts article').waitFor({state:'detached'})
    await clickOption(b,'Delete permanently')
    await clickOption(b,'Review Library')
    await button(a,'Projects')
    await openDraft(b,'First edit')
    await options(a,'First edit','Move to Trash')
    await clickOption(a,'Move to Trash')
    await a.locator('#drafts strong').filter({hasText:'First edit'}).waitFor({state:'detached'})
    await button(a,'Trash')
    await options(a,'First edit','Delete permanently')
    await clickOption(a,'Delete permanently')
    await a.locator('#drafts article').waitFor({state:'detached'})
    await rename(b,'Recovered')
    await clickOption(b,'Save as copy')
    await leave(b)
    await library(a)
    assert.deepEqual((await a.locator('#drafts strong').allTextContents()).sort(),['Copy of My edit','Copy of Recovered'])
    await openDraft(a,'Copy of Recovered')
    await a.locator('#clips button').first().waitFor()
    // Create-only saves cannot replace an existing project, and when two
    // saves race with a single expected revision only one may commit.
    assert.deepEqual(await a.evaluate(async()=>{
      const media=await import('./media.js')
      const card=(await media.read('cards')).find(c=>c.name==='Copy of Recovered')
      const {draft,revision}=await media.loadDraft(card.id)
      const save=expected=>media.persist(draft,expected).then(()=>true,e=>{
        if(!(e instanceof media.DraftConflict))throw e
        return false
      })
      return [await save(null),...(await Promise.all([save(revision),save(revision)])).sort()]
    }),[false,false,true])
    assert.deepEqual(errors,[])
    console.log('PASS legacy project, simultaneous editors, copy and undo, batch rollback, Trash, restore, permanent deletion and racing saves')
  }finally{await Promise.race([browser.close(),new Promise(resolve=>setTimeout(resolve,4000))])}
}
check().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
