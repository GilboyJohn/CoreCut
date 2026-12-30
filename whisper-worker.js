// SPDX-License-Identifier: AGPL-3.0-or-later
// This module never receives a URL, filename, model or script from the project.
// One job per worker. Termination stops the native decoder even mid-inference.
import init from './whisper-runtime.js'
const wasmHash='a981d4f55e2cc911fbfdb0ee05dd65103d0e770b78be23d3d6574a09268e85f0'
const modelHash='422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'

async function verified(response,digest){
  if(!response.ok)throw Error('Missing asset')
  const bytes=await response.arrayBuffer()
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==digest)throw Error('Unexpected asset')
  return bytes
}
function asset(file){
  return fetch(new URL(file,import.meta.url),{mode:'same-origin',credentials:'omit',redirect:'error'})
}
async function modelBytes(){
  const file='whisper-base.bin',url=new URL(file,import.meta.url)
  // Android always has the packaged model. Hosted editors only fetch the
  // weights on first use. Cache storage can be unavailable or evicted.
  let cache
  if(location.hostname!=='appassets.androidplatform.net'){
    try{
      cache=await caches.open('corecut-whisper-base-v1')
      const stored=await cache.match(url)
      if(stored)return await verified(stored,modelHash)
    }catch{
      try{await cache?.delete(url)}catch{}
    }
  }
  const bytes=await verified(await asset(file),modelHash)
  if(cache)try{await cache.put(url,new Response(bytes))}catch{}
  return bytes
}
let runtime
async function prepare(){
  const wasmBinary=await verified(await asset('whisper-runtime.wasm'),wasmHash)
  const wasm=await init({wasmBinary,print(){},printErr(){}})
  const bytes=await modelBytes()
  const address=wasm._malloc(bytes.byteLength)
  if(!address)throw Error('Out of memory')
  try{
    wasm.HEAPU8.set(new Uint8Array(bytes),address)
    if(!wasm._cc_load(address,bytes.byteLength))throw Error('Model unavailable')
  }finally{wasm._free(address)}
  return wasm
}
function decode({samples,language}){
  if(!(samples instanceof Float32Array)||!samples.length||samples.length>30*16000||
    typeof language!=='string'||!/^([a-z]{2,3})?$/.test(language))throw Error('Invalid request')
  const code=language.charCodeAt(0)|language.charCodeAt(1)<<8|language.charCodeAt(2)<<16
  const address=runtime._malloc(samples.byteLength)
  if(!address)throw Error('Out of memory')
  try{
    runtime.HEAPU8.set(new Uint8Array(samples.buffer,samples.byteOffset,samples.byteLength),address)
    const count=runtime._cc_decode(address,samples.length,code)
    if(count<0||count>1024)throw Error('Cannot transcribe')
    const parts=[]
    for(let i=0;i<count;i++){
      parts.push({start:runtime._cc_start(i)/100,end:runtime._cc_end(i)/100,
        value:runtime.UTF8ToString(runtime._cc_text(i)),silence:runtime._cc_probability(i)})
    }
    return parts
  }finally{runtime._free(address)}
}
self.onmessage=async({data})=>{
  try{
    if(data==='load'&&!runtime){
      runtime=await prepare()
      self.postMessage({ready:true})
    }else self.postMessage({parts:decode(data)})
  }catch{self.postMessage({failed:true})}
}
