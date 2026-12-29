// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {fitPhotoClock,photoTrack} from '../www/webm.js'

// Minimal live Matroska container. The fake frame payloads are intentionally
// opaque. The timing pass must never decode them or modify their contents.
const open='01ffffffffffffff'
const start='1a45dfa39f'+'00'.repeat(31)+'18538067'+open
const info='1549a966992ad7b1830f42404d80864368726f6d655741864368726f6d65'
const cluster='1f43b675'+open
const track='ae83d78101'
const frame='a38581000080ff'
const chunk=cluster+'e78100'+frame+'a3858103e880ab'
function make(blocks=chunk,tracks='1654ae6b85'+track){
  return new Blob([Buffer.from(start+info+tracks+blocks,'hex')],{type:'video/webm'})
}
test('silent camera moves retain the timeline duration, even across clusters',async()=>{
  const source=make(chunk+cluster+'e78207d0'+frame)
  const out=await fitPhotoClock(source,4,30)
  const data=Buffer.from(await out.arrayBuffer())
  const scale=data.readUIntBE(57,3)
  assert.ok(Math.abs(scale*2000/1e9-3.966667)<.00001)
  assert.ok(Math.abs(scale*data.readDoubleBE(81)/1e9-4)<.00001)
  assert.deepEqual(data.subarray(89),Buffer.from(await source.slice(78).arrayBuffer()))
})
test('leave complete, unfamiliar, multi-track and truncated containers alone',async()=>{
  const samples=[make(),make(chunk,'1654ae6b8a'+track+track),make(chunk+'a38581'),
    make(chunk+'e78107'),make(cluster+'e78100'+frame),new Blob(['x'],{type:'video/mp4'})]
  for(const [i,b] of samples.entries())assert.equal(await fitPhotoClock(b,i?4:1,30),b)
})

const packet=(i,fps=30)=>({
  type:i%(2*fps)?'delta':'key',byteLength:3,
  timestamp:Math.round(i*1e6/fps),
  copyTo:data=>data.set([0xfe,i>>8,i])
})
test('silent exports include every requested frame and a second cluster on time',async()=>{
  for(const fps of [24,25,30,50,60]){
    const track=photoTrack(480,854,4,fps)
    assert.equal(track.count,4*fps)
    for(let i=0;i<track.count;i++)track.add(packet(i,fps))
    const video=track.finish()
    assert.equal(video.type,'video/webm')
    const b=Buffer.from(await video.arrayBuffer())
    assert.equal(b.readUInt32BE(0),0x1a45dfa3)
    assert.equal(b.toString('latin1').split('CoreCut Mobile').length-1,2) // muxing and writing app
    assert.equal(b.readDoubleBE(b.indexOf(Buffer.from('448910000008','hex'))+6),4000)
    let pos=0
    for(let i=0;i<track.count;i++){
      const time=Math.round(i*1000/fps)%2000
      const block=Buffer.from([0xa3,16,0,0,7,0x81,time>>8,time,time?0:128,0xfe,i>>8,i])
      pos=b.indexOf(block,pos)
      assert.ok(pos>=0,'missing frame '+i)
      pos+=block.length
    }
  }
})
test('partial final frames survive, but incomplete or reordered exports fail',()=>{
  assert.throws(()=>photoTrack(480,854,4321,50),/216,000/)
  assert.throws(()=>photoTrack(480,854,4,48))
  assert.equal(photoTrack(480,854,4.001,30).count,121)
  assert.equal(photoTrack(480,854,4.0000000001,30).count,120)
  const track=photoTrack(480,854,4,30)
  assert.throws(()=>track.add({...packet(0),type:'delta'}),/skipped/)
  track.add(packet(0))
  assert.throws(()=>track.add(packet(2)),/skipped/)
  assert.throws(()=>track.finish(),/incomplete/)
  assert.throws(()=>track.add({...packet(1),byteLength:96*1024*1024}),/shorter project/)
})
