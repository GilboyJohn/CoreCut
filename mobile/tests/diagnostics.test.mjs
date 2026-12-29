// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {categories,createLog,issueDraft} from '../www/diagnostics.js'

const key='corecut-errors:/CoreCut/'
function fixture(){
  let time=2000000000000
  const data=new Map([['unrelated','unchanged']])
  const storage={getItem:key=>data.get(key)??null,setItem:(key,row)=>data.set(key,row),removeItem:key=>data.delete(key)}
  const open=()=>createLog(()=>storage,key,()=>time)
  return {data,storage,open,advance:n=>{time+=n}}
}

test('recent failures are grouped, capped, ordered, reopened and expired without touching projects',()=>{
  const {open,data,advance}=fixture()
  const log=open()
  log.record('SAVE')
  advance(12000)
  log.record('EXPORT')
  advance(60)
  for(let i=0;i<1010;i++)log.record('SAVE')
  const rows=open().recent()
  assert.deepEqual(rows.map(({code,count})=>[code,count]),[['SAVE',999],['EXPORT',1]])
  advance(14*86400000-60)
  assert.deepEqual(open().recent(),[rows[0]])
  assert.ok(!data.get(key).includes('EXPORT'))
  advance(60)
  assert.deepEqual(open().recent(),[])
  log.record('SAVE')
  assert.equal(open().clear(),true)
  assert.deepEqual([...data],[['unrelated','unchanged']])
})

test('corrupt storage, extra fields, inherited keys and unsafe inputs cannot enter the report',()=>{
  const {data,open}=fixture()
  const log=open(),privateText='/private/alice/video.mov?key=SECRET'
  for(const raw of [privateText,'{}','null','['.repeat(4100)]){
    data.set(key,raw)
    assert.deepEqual(log.recent(),[])
  }
  data.set(key,JSON.stringify([{code:'EXPORT',count:3,at:2000000000000,name:privateText},
    {code:'constructor',count:1,at:2000000000000},{code:'IMPORT',count:'file',at:2000000000000}]))
  for(const code of ['constructor','__proto__',privateText,'EXPORT&body=secret',null,['IMPORT']]){
    log.record(code)
    assert.equal(issueDraft(code,'0.1.13',false),undefined)
  }
  assert.deepEqual(log.recent(),[{code:'EXPORT',count:3,at:2000000000000}])
  assert.ok(!data.get(key).includes('private'))
  for(const version of ['0.1.13?token=SECRET','0.1.13\n',privateText,{},'v0.1.13']){
    assert.equal(issueDraft('SAVE',version,false),undefined)
  }
})

test('blocked storage and a full device still permit reviewing errors and clearing the session',()=>{
  const blocked=createLog(()=>{throw Error('denied')},key)
  blocked.record('EXPORT')
  assert.equal(blocked.temporary(),true)
  assert.equal(blocked.recent()[0].code,'EXPORT')
  assert.equal(blocked.clear(),false)
  assert.deepEqual(blocked.recent(),[])
  const {storage,open}=fixture()
  storage.setItem=()=>{throw Error('full')}
  const full=open()
  full.record('STORAGE')
  assert.equal(full.temporary(),true)
  assert.equal(full.recent().length,1)
})

test('only the code, platform, current build and fixed prompts are sent to GitHub',()=>{
  assert.equal(Object.keys(categories).length,12)
  for(const code of Object.keys(categories)){
    const draft=issueDraft(code,'0.1.13',false)
    const url=new URL(draft.url)
    assert.equal(url.origin+url.pathname,'https://github.com/GilboyJohn/CoreCut/issues/new')
    assert.equal(url.searchParams.get('title'),'[CoreCut error] '+code+' on Web 0.1.13')
    assert.deepEqual([...url.searchParams],[['title',draft.title],['body',draft.body]])
    assert.equal(issueDraft(code,'0.1.13',true).url,'https://appassets.androidplatform.net/report/'+code)
  }
})
