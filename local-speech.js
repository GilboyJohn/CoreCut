// SPDX-License-Identifier: AGPL-3.0-or-later
export function bundledEnglish(lang){
  if(!/^en(?:-[a-z0-9]{2,8})*$/i.test(lang)||!globalThis.crypto?.subtle||
    typeof Worker==='undefined'||typeof WebAssembly==='undefined')return false
  try{new DecompressionStream('deflate-raw');return true}catch{return false}
}

// Convert a single phrase to mono 16 kHz PCM at the amplitude expected by
// Vosk. Average input sample coverage over each output interval.
export function pcm(audio,{start,end}){
  const rate=audio.sampleRate/16000,first=start*audio.sampleRate
  const channels=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i))
  const out=new Float32Array(Math.round((end-start)*16000))
  for(let i=0;i<out.length;i++){
    const a=first+i*rate,b=a+rate
    let sum=0
    for(let k=Math.floor(a);k<b&&k<audio.length;k++){
      const weight=Math.min(b,k+1)-Math.max(k,a)
      for(const channel of channels)sum+=channel[k]*weight
    }
    out[i]=Math.max(-32768,Math.min(32767,32768*sum/(rate*channels.length)))
  }
  return out
}

export async function recognize(audio,spans,signal,progress){
  const worker=new Worker(new URL('./speech-worker.js',import.meta.url))
  const cancelled=()=>new DOMException('Cancelled','AbortError')
  const unavailable=()=>Error('Offline English could not start. Reopen the editor or import subtitles.')
  function request(payload){
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>done(unavailable()),90000)
      const abort=()=>done(cancelled())
      function done(error,result){
        clearTimeout(timeout)
        worker.onmessage=worker.onerror=worker.onmessageerror=null
        signal.removeEventListener('abort',abort)
        if(error)reject(error)
        else resolve(result)
      }
      worker.onmessage=({data})=>{
        if(data?.ready===true&&payload==='load')done()
        else if(typeof data?.text==='string')done(null,data.text)
        else done(unavailable())
      }
      worker.onerror=worker.onmessageerror=()=>done(unavailable())
      signal.addEventListener('abort',abort,{once:true})
      if(signal.aborted)return abort()
      try{worker.postMessage(payload,payload.buffer?[payload.buffer]:[])}catch{done(unavailable())}
    })
  }
  try{
    const lines=[]
    if(!spans.length)return lines
    await request('load')
    for(const [i,span] of spans.entries()){
      progress(i+1,spans.length)
      // Supply a short quiet tail to the decoder after the final phoneme.
      // Never read across the cut or extend a cue into the next phrase.
      const samples=pcm(audio,span)
      const padded=new Float32Array(samples.length+4800)
      padded.set(samples)
      lines.push(await request(padded))
    }
    return lines
  }finally{worker.terminate()}
}
