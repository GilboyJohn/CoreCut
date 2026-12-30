// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import {webcrypto,createHash} from 'node:crypto'
import vm from 'node:vm'

const file=name=>new URL('../www/'+name,import.meta.url)
const script=readFileSync(file('sw.js'),'utf8')
const sample=Buffer.from('previous verified binary')
const sha=bytes=>'sha256-'+createHash('sha256').update(bytes).digest('base64')
const films=Array.from('abcdefghij',id=>'film-'+id+'.bin')
const packs=['speech-en.bin','speech.wasm','title-fonts.bin','whisper-runtime.wasm',...films]
const previous='corecut-touch:/touch/:previous'
const origin='https://editor.invalid/touch/'
const version=script.match(/const revision='(.*?)'/)[1]
const current='corecut-touch:/touch/:'+version

function installation({prior=true,corrupt,evicted,fail,subtle=true,existing=false,hasFilms=true}={}){
  const handlers={},downloads=[],copied=[],opened=[],deleted=[]
  const old={
    async match(url,options){
      assert.equal(options.ignoreSearch,true)
      const name=url.slice(origin.length)
      if(!hasFilms&&films.includes(name))return undefined
      if(name===evicted)throw Error('unreadable')
      if(!packs.includes(name))throw Error('unexpected asset')
      return new Response(name===corrupt?'stale':sample)
    }
  }
  const next={
    async put(request,response){
      const name=request.url.slice(origin.length)
      assert.equal(request.integrity,sha(sample))
      assert.equal(response.headers.get('Content-Type'),name.endsWith('.wasm')?'application/wasm':'application/octet-stream')
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),sample)
      copied.push(name)
      if(fail==='put')throw Error('quota exceeded')
    },
    async addAll(requests){
      for(const req of requests){
        assert.ok(req.url.startsWith(origin))
        assert.match(req.integrity,/^sha256-/)
        assert.equal(req.redirect,'error')
        downloads.push(req.url.slice(origin.length))
      }
      if(fail==='install')throw Error('bad integrity')
    }
  }
  const caches={
    async keys(){return [previous,'corecut-touch:/other/:abc','otherapp',...(existing?[current]:[])]},
    async open(name){
      opened.push(name)
      assert.ok(name===current||name===previous)
      return name===previous?old:next
    },
    async delete(name){deleted.push(name)}
  }
  const self={registration:{active:prior},crypto:subtle?webcrypto:{},location:{href:origin+'sw.js'},
    addEventListener(type,fn){handlers[type]=fn}}
  // Simulate small binary fixtures without weakening the production manifest.
  const manifest=JSON.parse(script.match(/^const integrity=(.*)$/m)[1])
  for(const name of packs)manifest[name]=sha(sample)
  vm.runInNewContext(script.replace(/^const integrity=.*$/m,'const integrity='+JSON.stringify(manifest)),
    {self,URL,caches,Request,Response,Uint8Array,btoa})
  let promise
  handlers.install({waitUntil(job){promise=job}})
  return {promise,downloads,copied,opened,deleted}
}

test('offline update only reuses byte-verified binary packs in the editor scope',async()=>{
  const first=installation({prior:false}),upgrade=installation()
  await Promise.all([first.promise,upgrade.promise])
  assert.deepEqual(first.opened,[current])
  assert.ok(!first.downloads.includes('whisper-base.bin'),'the multilingual model must stay on demand')
  assert.deepEqual(upgrade.opened,[previous,current])
  assert.deepEqual(upgrade.copied.sort(),[...packs].sort())
  assert.deepEqual(upgrade.downloads,first.downloads.filter(n=>!packs.includes(n)))
  const bytes=names=>names.reduce((n,name)=>n+statSync(file(name)).size,0)
  console.log('Static payload bytes, first install / unchanged packs:',bytes(first.downloads),bytes(upgrade.downloads))
  assert.equal(bytes(first.downloads)-bytes(upgrade.downloads),bytes(packs))
})
test('upgrading from the still gallery fetches new footage without reloading the model or fonts',async()=>{
  const upgrade=installation({hasFilms:false})
  await upgrade.promise
  assert.deepEqual(upgrade.copied.sort(),packs.filter(name=>!films.includes(name)).sort())
  assert.deepEqual(upgrade.downloads.filter(name=>packs.includes(name)).sort(),films)
  const repaired=installation({corrupt:films[3],evicted:films[7]})
  await repaired.promise
  assert.deepEqual(repaired.downloads.filter(name=>packs.includes(name)).sort(),[films[3],films[7]])
})
test('corruption, eviction or unavailable verification falls back to normal download',async()=>{
  const damaged=installation({corrupt:'speech-en.bin',evicted:'speech.wasm'})
  await damaged.promise
  assert.deepEqual(damaged.copied.sort(),packs.filter(name=>!name.startsWith('speech')).sort())
  assert.ok(damaged.downloads.includes('speech-en.bin')&&damaged.downloads.includes('speech.wasm'))
  const fallback=installation({subtle:false})
  await fallback.promise
  assert.ok(packs.every(n=>fallback.downloads.includes(n)))
})
test('an interrupted install only removes the unfinished cache, preserving the active version',async()=>{
  for(const fail of ['put','install']){
    const trial=installation({fail})
    await assert.rejects(trial.promise,/quota exceeded|bad integrity/)
    assert.deepEqual(trial.deleted,[current])
  }
  const retry=installation({existing:true,fail:'install'})
  await assert.rejects(retry.promise,/bad integrity/)
  assert.deepEqual(retry.deleted,[])
})
