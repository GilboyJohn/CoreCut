// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {fitPhotoClock} from '../www/webm.js'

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
