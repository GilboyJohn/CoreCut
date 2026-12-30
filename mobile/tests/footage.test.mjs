// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {templates} from '../www/catalog.js'
import {editions} from '../www/editions.js'
import {storyboards} from '../www/storyboards.js'
import {shots} from '../www/footage-index.js'
import {film,reels,shotPicker,takeList} from '../www/footage.js'
import {applyTemplate,lengthOf} from '../www/presets.js'
import {total} from '../www/timeline.js'

const read=path=>readFileSync(new URL(path,import.meta.url))
const {sources,shots:cuts}=JSON.parse(read('../../docs/footage.json'))
const layouts=[...storyboards,...templates,...editions]
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

test('field footage has sources, digests and no overlapping time ranges',()=>{
  assert.equal(cuts.length,91)
  assert.equal(new Set(cuts.map(shot=>shot.sha256)).size,cuts.length)
  for(const [i,shot] of cuts.entries()){
    assert.equal(shot.id,i)
    assert.match(sources[shot.source].rights,/public domain/i)
    assert.match(sources[shot.source].source,/^https:\/\//)
    assert.ok(shot.start>=0&&shot.length>0)
    for(const prev of cuts.slice(0,i)){
      if(prev.source!==shot.source)continue
      assert.ok(prev.start+prev.length<=shot.start||shot.start+shot.length<=prev.start)
    }
  }
})
test('the hosted build can fingerprint every footage pack from a literal filename',()=>{
  const source=read('../www/footage.js').toString('utf8')
  const literals=Array.from(source.matchAll(/'(film-[a-z]\.bin)'/g),match=>match[1])
  assert.deepEqual(literals,Array.from('abcdefghij',letter=>'film-'+letter+'.bin'))
  assert.equal(literals.length,Math.ceil(shots.length/8))
})
test('silent local samples unpack byte for byte, without network access',async t=>{
  t.mock.method(globalThis,'fetch',async name=>{
    assert.match(name,/^film-[a-j]\.bin$/)
    return new Response(read('../www/'+name))
  })
  assert.equal(shots.length,76)
  await Promise.all(shots.map(async([label,size],i)=>{
    const file=await film(i)
    assert.equal(file.name,label+'.mp4')
    assert.equal(file.size,size)
    assert.equal(file.type,'video/mp4')
    const bytes=Buffer.from(await file.arrayBuffer())
    assert.equal(digest(bytes),cuts[i].sha256)
    assert.equal(bytes.toString('ascii',4,8),'ftyp')
    const tracks=bytes.subarray(0,bytes.indexOf('mdat'))
    assert.ok(tracks.includes('vide'))
    assert.ok(!tracks.includes('soun'))
  }))
  for(const id of [-1,76,NaN,'0',0.5])await assert.rejects(film(id),/Unknown shot/)
})
test('corrupt or absent film blocks fail closed and can be retried',async t=>{
  const fail=t.mock.method(globalThis,'fetch',async()=>new Response(new Uint8Array(10)))
  await assert.rejects(film(0),/Incomplete footage/)
  fail.mock.mockImplementation(async()=>new Response('',{status:404}))
  await assert.rejects(film(0),/unavailable/)
  fail.mock.mockImplementation(async()=>new Response(read('../www/film-a.bin')))
  assert.equal((await film(0)).size,shots[0][1])
})
test('cover rotation survives filtering, paging and saved layouts',()=>{
  const select=shotPicker()
  const page=Array.from({length:96},()=>select({...templates[0],takes:[7]}).takes)
  for(const offset of [0,48])assert.equal(new Set(page.slice(offset,offset+48).map(x=>x[0])).size,48)
  assert.notDeepEqual(page[0],page[48])
  for(const id of [-1,NaN,3.2])assert.throws(()=>takeList(id,2))
  for(const count of [0,33,NaN])assert.throws(()=>takeList(0,count))
})
test('no repeated clips within a layout or identical multi-shot edits across the catalog',()=>{
  const seen=new Set(),pick=shotPicker()
  for(const [index,t] of layouts.entries()){
    const ids=pick(reels(t,index)).takes
    assert.equal(ids.length,t.art.length)
    assert.equal(new Set(ids).size,ids.length)
    assert.ok(ids.every(id=>id>=0&&id<48))
    if(ids.length<2)continue
    assert.ok(!seen.has(ids.join(',')),t.name)
    seen.add(ids.join(','))
  }
})
test('using actual videos preserves the intended lengths of demo titles and cuts',()=>{
  for(const [index,t] of layouts.entries()){
    const ids=shotPicker()(reels(t,index)).takes
    const files=ids.map(()=>({type:'video/mp4'}))
    const clips=ids.map((id,k)=>({key:'c'+k,start:0,end:cuts[id].seconds,rate:1}))
    const model={clips,titles:[],ratio:t.ratio}
    applyTemplate(t,model,files,true)
    const duration=total(model.clips)
    assert.ok(Math.abs(lengthOf(t)-duration)<0.001,t.name+' '+duration+' vs '+lengthOf(t))
    assert.ok(model.titles.every(c=>c.start>=0&&c.end<=duration+.001),t.name)
  }
})


test('archival travel, wildlife and dance previews keep their subject in search',()=>{
  const select=name=>shotPicker()(storyboards.find(t=>t.name===name)).takes
  assert.deepEqual(select('Night train diary').map(i=>cuts[i].source),['market','ellis','ellis','market'])
  assert.equal(shots[select('At the reef')[0]][0],'Trout')
  assert.equal(cuts[select('First recital')[0]].source,'ali')
  const list=layouts.map(reels).map(shotPicker())
  for(let i=0;i<list.length;i+=48){
    const covers=list.slice(i,i+48).map(t=>t.takes[0])
    assert.equal(new Set(covers).size,covers.length)
  }
})
