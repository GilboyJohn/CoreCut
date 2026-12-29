// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {soundBank,renderSound} from '../www/sound-bank.js'

const loops=soundBank.filter(r=>r.kind==='music'),effects=soundBank.filter(r=>r.kind==='sfx')
test('the original bank contains 160 sources, eight actions per source and 32 loops',()=>{
  assert.equal(soundBank.length,1312)
  assert.equal(loops.length,32)
  assert.equal(effects.length,1280)
  assert.equal(new Set(soundBank.map(r=>r.id)).size,1312)
  assert.equal(new Set(soundBank.map(r=>r.name)).size,1312)
  assert.equal(new Set(loops.map(r=>r.category)).size,8)
  assert.equal(new Set(effects.map(r=>r.category)).size,20)
  const sources=new Map()
  for(const r of soundBank){
    assert.equal(r.license,'CC0-1.0')
    assert.match(r.id,/^studio-(?:fx|loop)-[a-z0-9-]+$/)
    assert.ok(r.duration>0&&r.duration<30)
    if(r.kind==='music'){
      const bpm=Number(r.tags[r.tags.indexOf('bpm')-1])
      assert.ok(Math.abs(r.duration-16*60/bpm)<1/48000)
    }else{
      const [source,action]=r.name.split(' · ')
      assert.ok(source&&action)
      if(!sources.has(source))sources.set(source,new Set())
      sources.get(source).add(action)
    }
  }
  assert.equal(sources.size,160)
  for(const actions of sources.values())assert.equal(actions.size,8)
})
test('stereo PCM has the declared length, headroom and quiet endpoints',async()=>{
  for(const item of [effects[0],effects.at(-1),loops[0],loops.at(-1)]){
    const file=await renderSound(item.id)
    assert.equal(file.name,item.name+'.wav')
    assert.equal(file.type,'audio/wav')
    const b=Buffer.from(await file.arrayBuffer())
    assert.equal(b.toString('ascii',0,4),'RIFF')
    assert.equal(b.toString('ascii',8,12),'WAVE')
    assert.equal(b.readUInt16LE(20),1)
    assert.equal(b.readUInt16LE(22),2)
    assert.equal(b.readUInt32LE(24),48000)
    assert.equal(b.readUInt16LE(34),16)
    assert.equal(b.readUInt32LE(40),b.length-44)
    assert.equal(b.length-44,Math.round(48000*item.duration)*4)
    assert.equal(b.readUInt32LE(44),0)
    assert.equal(b.readUInt32LE(b.length-4),0)
    let peak=0
    for(let i=44;i<b.length;i+=2)peak=Math.max(peak,Math.abs(b.readInt16LE(i)))
    assert.ok(peak>3200&&peak<23000)
  }
})
test('preview order never changes an effect and unknown IDs cannot choose a file',async()=>{
  const render=async row=>Buffer.from(await (await renderSound(row.id)).arrayBuffer())
  const initial=await render(effects[11])
  assert.notDeepEqual(await render(effects[12]),initial)
  assert.deepEqual(await render(effects[11]),initial)
  for(const id of [null,'../file','__proto__','https://example.invalid/sound.wav'])await assert.rejects(renderSound(id),/Unknown sound/)
})
