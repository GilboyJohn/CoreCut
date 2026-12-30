// SPDX-License-Identifier: AGPL-3.0-or-later
// Dedicated to one transcription. The parent terminates it on success, error
// or cancel, releasing the model, native heap and all transferred audio.
importScripts('speech-runtime.js')
async function asset(file,digest){
  const response=await fetch(file,{redirect:'error',credentials:'omit',mode:'same-origin'})
  if(!response.ok)throw Error('Missing speech asset')
  const bytes=await response.arrayBuffer()
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==digest)throw Error('Invalid speech asset')
  return bytes
}
async function prepare(){
  const wasmBinary=await asset('speech.wasm',engineHash)
  const runtime=await LoadVosk({wasmBinary,print(){},printErr(){}})
  runtime.SetLogLevel(-1)
  const fs=runtime.FS
  const archive=await asset('speech-en.bin',packHash)
  for(const dir of ['','/am','/conf','/graph','/graph/phones','/ivector'])fs.mkdir('/speech'+dir)
  // Only trusted offsets and paths from our build, never a user archive.
  for(const [name,start,bytes,count,method] of parts){
    const raw=new Uint8Array(archive,start,bytes)
    const decoded=method?new Uint8Array(await new Response(
      new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()):raw
    if(decoded.byteLength!==count)throw Error('Invalid speech data')
    fs.writeFile('/speech/'+name,decoded)
  }
  return {runtime,model:new runtime.Model('/speech')}
}
let state
self.onmessage=async({data})=>{
  try{
    if(data==='load'){
      state=await prepare()
      self.postMessage({ready:true})
      return
    }
    if(!(data instanceof Float32Array)||data.length>16000*7)throw Error('Invalid segment')
    const {model,runtime}=state
    const decoder=new runtime.Recognizer(model,16000)
    const address=runtime._malloc(data.byteLength)
    if(!address)throw Error('No memory')
    const words=[]
    try{
      runtime.HEAPF32.set(data,address/4)
      for(let i=0;i<data.length;i+=4000){
        if(decoder.AcceptWaveform(address+i*4,Math.min(4000,data.length-i))){
          words.push(JSON.parse(decoder.Result()).text)
        }
      }
      words.push(JSON.parse(decoder.FinalResult()).text)
      self.postMessage({text:words.filter(Boolean).join(' ').slice(0,240)})
    }finally{runtime._free(address);decoder.delete()}
  }catch{self.postMessage({failed:true})}
}
