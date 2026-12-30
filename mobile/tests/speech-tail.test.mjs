// SPDX-License-Identifier: AGPL-3.0-or-later
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {recognize} from '../www/local-speech.js'

test('feed the recognizer quiet context without extending the timed caption or leaking the next phrase',async()=>{
  const previous=global.Worker
  const data=new Float32Array(16000).fill(1)
  data.fill(.25,4000,12000)
  const audio={numberOfChannels:1,sampleRate:16000,length:data.length,getChannelData:()=>data}
  const times=Object.freeze([Object.freeze({start:.25,end:.75})])
  let terminated=false
  try{
    global.Worker=class{
      postMessage(message){
        if(message==='load')return queueMicrotask(()=>this.onmessage({data:{ready:true}}))
        assert.equal(message.length,8000+4800)
        assert.ok(message.slice(0,8000).every(x=>x===8192))
        assert.ok(message.slice(8000).every(x=>x===0))
        queueMicrotask(()=>this.onmessage({data:{text:'Light'}}))
      }
      terminate(){terminated=true}
    }
    const abort=new AbortController()
    assert.deepEqual(await recognize(audio,times,abort.signal,()=>{}),['Light'])
    assert.ok(terminated)
    assert.equal(times[0].end,.75)
  }finally{global.Worker=previous}
})
