// SPDX-License-Identifier: AGPL-3.0-or-later
import {pcm} from './local-speech.js'

// Base uses the original 99-language vocabulary. Cantonese has its own
// token only in the larger v3 models. Never silently switch it to Mandarin.
export const languages='af az id ms jw su bs br ca cs sn cy da de et en es eu fo fr gl ha hr is it sw ht la lv lb lt ln hu mg mt mi nl no nn oc haw uz pl pt ro sq sk sl so fi sv tl vi tr tk yo el ba be bg kk mk mn ru sr tt tg uk hy yi he ur ar sd fa ps ne mr sa hi as bn pa gu ta te kn ml si th lo bo my ka ko am km zh ja'.split(' ')
export function whisperLanguage(tag){
  const name=String(tag).trim().toLowerCase()
  if(name==='auto')return ''
  if(!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(name))return
  const code=name.split('-')[0]
  const base=({fil:'tl',jv:'jw',iw:'he',in:'id',nb:'no'})[code]||code
  return languages.includes(base)?base:undefined
}
export function canWhisper(){
  try{
    // A minimal module returning a v128 (i8x16.splat). No GPU or shared memory.
    return !!globalThis.crypto?.subtle&&typeof Worker!=='undefined'&&
      WebAssembly.validate(Uint8Array.of(0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,8,1,6,0,65,0,253,15,11))
  }catch{return false}
}

// Preserve enough context for punctuation without joining distant speakers
// or transcribing minutes of silence. No PCM is shared between windows.
export function speechWindows(spans,duration){
  const chunks=[]
  for(const span of spans){
    const last=chunks.at(-1)
    if(last&&span.start-last.end<2&&span.end-last.start<=24){
      last.end=span.end
    }else{
      const start=Math.max(0,last?.end||0,span.start-.24)
      chunks.push({start,end:span.end})
    }
  }
  return chunks.map(({start,end},i)=>({start,end:Math.min(duration,end+.2,chunks[i+1]?.start??duration)}))
}

// Short spoken sentences can straddle Whisper's line breaks. Only realign
// when there is exactly one sentence for each well-separated voice span.
// If the evidence disagrees, keep the decoder timings instead of guessing.
function alignPauses(lines,spans,window){
  const voice=spans.filter(s=>s.start>=window.start&&s.end<=window.end)
  if(voice.length<2||voice.some((s,i)=>s.end-s.start<.45||i&&s.start-voice[i-1].end<.4))return lines
  const sentences=lines.map(s=>s.value).join(' ').split(/(?<=[.!?。？！])\s+/u)
  if(sentences.length!==voice.length||sentences.some(t=>t.length>84))return lines
  const result=[]
  for(const [i,span] of voice.entries()){
    const value=sentences[i]
    if(value.length<=42){
      result.push({...span,value})
      continue
    }
    // Balance two lines at a word boundary. Avoid fragments, and retain
    // the original cue layout when the script has no suitable whitespace.
    const breaks=Array.from(value.matchAll(/ /g),m=>m.index)
      .filter(b=>b<=42&&value.length-b-1<=42)
      .sort((a,b)=>Math.abs(2*a-value.length)-Math.abs(2*b-value.length))
    if(!breaks.length||span.end-span.start<1.5)return lines
    const cut=breaks[0],at=span.start+(span.end-span.start)*cut/value.length
    result.push({start:span.start,end:at,value:value.slice(0,cut)},
      {start:at,end:span.end,value:value.slice(cut+1)})
  }
  return result
}

export function timedSegments(parts,window,spans=[]){
  const lines=[]
  for(const part of parts){
    const value=part.value.trim().replace(/\s+/g,' ')
    if(!value||/^(?:\[.*\]|\(.*\)|[♪♫\s.]+)$/u.test(value)||part.silence>.85)continue
    const start=Math.max(window.start+part.start,lines.at(-1)?.end??window.start)
    const end=Math.min(window.start+part.end,window.end)
    if(!Number.isFinite(start+end))continue
    // Token splitting can leave a final fragment with zero duration. Keep
    // its words on the previous line without introducing an overlapping cue.
    if(end-start<.04){
      const prev=lines.at(-1)
      if(prev&&prev.value.length+value.length<240&&part.start<window.end-window.start+.2){
        prev.value+=(/^[,.;:!?]/.test(value)?'':' ')+value
      }
      continue
    }
    lines.push({start,end,value})
  }
  return alignPauses(lines,spans,window)
}

export async function whisper(audio,spans,lang,signal,progress){
  const language=whisperLanguage(lang)
  if(language===undefined)throw Error('Choose a language supported by Whisper.')
  const windows=speechWindows(spans,audio.duration)
  if(!windows.length)return []
  const stopped=()=>new DOMException('Cancelled','AbortError')
  if(signal.aborted)throw stopped()
  const unavailable=()=>Error('Whisper could not start. On the web, connect for the first use. Try fast English or import subtitles.')
  let worker
  try{worker=new Worker(new URL('./whisper-worker.js',import.meta.url),{type:'module'})}
  catch{throw unavailable()}
  function ask(payload){
    return new Promise((resolve,reject)=>{
      const abort=()=>finish(stopped())
      const timeout=setTimeout(()=>finish(Error('Whisper timed out. Try a shorter edit or fast English.')),240000)
      function finish(error,value){
        worker.onmessage=worker.onerror=worker.onmessageerror=null
        clearTimeout(timeout)
        signal.removeEventListener('abort',abort)
        if(error)reject(error)
        else resolve(value)
      }
      worker.onerror=worker.onmessageerror=()=>finish(unavailable())
      worker.onmessage=({data})=>{
        if(payload==='load'&&data?.ready)finish()
        else if(payload!=='load'&&Array.isArray(data?.parts))finish(null,data.parts)
        else finish(payload==='load'?unavailable():Error('Whisper could not transcribe this section. Try a shorter clip.'))
      }
      signal.addEventListener('abort',abort,{once:true})
      if(signal.aborted)return abort()
      try{worker.postMessage(payload,payload.samples?[payload.samples.buffer]:[])}
      catch{finish(unavailable())}
    })
  }
  try{
    progress(0,windows.length)
    await ask('load')
    const lines=[]
    for(const [i,window] of windows.entries()){
      progress(i+1,windows.length)
      const raw=pcm(audio,window)
      const samples=new Float32Array(raw.length+8000)
      for(let j=0;j<raw.length;j++)samples[j]=raw[j]/32768
      const parts=await ask({samples,language})
      lines.push(...timedSegments(parts,window,spans))
    }
    return lines
  }finally{worker.terminate()}
}
