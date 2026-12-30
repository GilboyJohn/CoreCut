// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {whisper,whisperLanguage,languages,speechWindows,timedSegments,canWhisper} from '../www/whisper.js'
import {transcribe} from '../www/auto-captions.js'

const file=name=>readFileSync(new URL('../www/'+name,import.meta.url))
const audio={sampleRate:16000,numberOfChannels:1,length:16000,duration:1,
  getChannelData:()=>new Float32Array(16000).fill(-.25)}
const spans=[{start:.1,end:.9}]
const ignore=()=>{}

test('Base maps language tags, including Filipino, without treating unknown languages as auto',()=>{
  assert.equal(new Set(languages).size,99)
  const native=readFileSync(new URL('../../src/crates/corecut-speech/src/transcribe.rs',import.meta.url),'utf8')
  const table=native.split('pub const LANGUAGES:')[1].split('];')[0]
  assert.deepEqual(languages,Array.from(table.matchAll(/\("([a-z]{2,3})",/g),m=>m[1]).filter(code=>code!=='yue'))
  assert.equal(whisperLanguage(' fil-PH '),'tl')
  assert.equal(whisperLanguage('tl'),'tl')
  assert.equal(whisperLanguage('zh-Hant-TW'),'zh')
  assert.equal(whisperLanguage('jv-ID'),'jw')
  assert.equal(whisperLanguage('haw-US'),'haw')
  assert.equal(whisperLanguage('auto'),'')
  for(const tag of ['','unknown','yue','en-','en/xx','__proto__','fil.mp4'])assert.equal(whisperLanguage(tag),undefined)
})
test('group nearby speech, bound input windows and skip long silence',()=>{
  assert.deepEqual(speechWindows([],9),[])
  assert.deepEqual(speechWindows(spans,1),[{start:0,end:1}])
  const clips=Array.from({length:60},(_,i)=>({start:6*i,end:6*i+6}))
  const windows=speechWindows(clips,360)
  for(const [i,section] of windows.entries()){
    assert.ok(section.end>section.start&&section.end-section.start<25)
    assert.equal(section.start,i?windows[i-1].end:0)
  }
  assert.equal(windows.at(-1).end,360)
  const gap=speechWindows([...spans,{start:10,end:12}],20)
  assert.equal(gap.length,2)
  assert.ok(gap[1].start-gap[0].end>8)
})
test('clip timestamps to their source, keep punctuation and discard non-speech',()=>{
  const chunk={start:12,end:20}
  const result=timedSegments([
    {start:-.3,end:1,value:'  Yes  '},{start:1,end:1,value:'!'},
    {start:1,end:3,value:'[Music]'},{start:3,end:4,value:'no',silence:.96},
    {start:5,end:7,value:'Kumusta?'},{start:6,end:11,value:'  A  line.'},
  ],chunk)
  assert.deepEqual(result,[
    {start:12,end:13,value:'Yes!'},{start:17,end:19,value:'Kumusta?'},{start:19,end:20,value:'A line.'},
  ])
})
test('the worker receives normalized PCM only, with a silence tail, then terminates',async()=>{
  const old=globalThis.Worker
  let freed=false
  globalThis.Worker=class{
    constructor(url,options){
      assert.equal(options.type,'module')
      assert.ok(url.href.endsWith('/whisper-worker.js'))
    }
    postMessage(input,transfers){
      if(input==='load')return this.onmessage({data:{ready:true}})
      assert.equal(input.language,'tl')
      assert.equal(input.samples[0],-.25)
      assert.equal(input.samples.at(-1),0)
      assert.equal(input.samples.length,24000)
      assert.equal(transfers[0],input.samples.buffer)
      this.onmessage({data:{parts:[{value:'Subok',start:0,end:1.3}]}})
    }
    terminate(){freed=true}
  }
  try{
    const messages=[]
    const lines=await whisper(audio,spans,'fil-PH',new AbortController().signal,(i,total)=>messages.push([i,total]))
    assert.deepEqual(lines,[{start:0,end:1,value:'Subok'}])
    assert.deepEqual(messages,[[0,1],[1,1]])
    assert.ok(freed)
  }finally{globalThis.Worker=old}
})
test('silence does not load weights, cancellation and load failure release the worker',async()=>{
  const old=globalThis.Worker,abort=new AbortController()
  let created=0,freed=0
  globalThis.Worker=class{
    constructor(){created++}
    postMessage(){if(created===1)abort.abort();else this.onmessage({data:{failed:true}})}
    terminate(){freed++}
  }
  try{
    assert.ok(canWhisper())
    assert.deepEqual(await whisper(audio,[],'en',abort.signal,ignore),[])
    assert.equal(created,0)
    await assert.rejects(whisper(audio,spans,'auto',abort.signal,ignore),{name:'AbortError'})
    await assert.rejects(whisper(audio,spans,'en',new AbortController().signal,ignore),/Whisper could not start/)
    assert.equal(freed,2)
    await assert.rejects(transcribe({},new Map(),301,'en',abort.signal,ignore,'whisper'),/five minutes/)
  }finally{globalThis.Worker=old}
})
test('the browser worker pins the shipped CPU module and model and uses no shared memory',()=>{
  const code=file('whisper-worker.js').toString()
  const runtime=file('whisper-runtime.js').toString()
  assert.match(runtime,/Module\[['"]wasmBinary['"]\]/)
  assert.doesNotMatch(runtime,/\beval\(|new Function\(/)
  for(const name of ['whisper-runtime.wasm','whisper-base.bin']){
    const bytes=file(name)
    assert.ok(code.includes(createHash('sha256').update(bytes).digest('hex')))
    if(name.endsWith('.wasm')){
      assert.ok(WebAssembly.validate(bytes))
      assert.doesNotMatch(bytes.toString('latin1'),/(?:[A-Z]:[\\/]Users[\\/]|[\\/]home[\\/]|[\\/]\.codex[\\/])/i)
      const mod=new WebAssembly.Module(bytes)
      assert.ok(!WebAssembly.Module.imports(mod).some(it=>it.kind==='memory'))
    }else assert.equal(bytes.length,59707625)
  }
  assert.ok(!code.includes('http:')&&!code.includes('https:'))
  assert.ok(file('sw.js').toString().includes("name!=='whisper-base.bin'"))
})
test('two sentences separated by real silence do not leave words in the gap',()=>{
  const speech=[{start:.08,end:.76},{start:1.72,end:4.36}]
  const chunk={start:0,end:4.5}
  const parts=[{start:0,end:3,value:'Good morning. Today we learn'},{start:3,end:4.4,value:'to edit.'}]
  const aligned=timedSegments(parts,chunk,speech)
  assert.deepEqual(aligned,[{...speech[0],value:'Good morning.'},{...speech[1],value:'Today we learn to edit.'}])
  assert.deepEqual(timedSegments(parts,chunk,speech.slice(1)),parts)
  const long=[{start:0,end:3,value:'Good morning! Today we are going to learn how to edit a video.'}]
  const result=timedSegments(long,chunk,speech)
  assert.equal(result.length,3)
  assert.equal(result.map(p=>p.value).join(' '),long[0].value)
  assert.ok(result.every(p=>p.value.length<=42))
  assert.equal(result[1].end,result[2].start)
})
