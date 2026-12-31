// SPDX-License-Identifier: AGPL-3.0-or-later
// Reviewable, on-device captions from the *edited* soundtrack. Never switch
// to network recognition or install a language pack on the user's behalf.
import {bundledEnglish,recognize} from './local-speech.js'
import {canWhisper,whisper} from './whisper.js'
import {mix} from './encode.js'
import {scale} from './movie.js'

export async function localEngine(lang,engine=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition){
  if(!engine?.available||!('processLocally' in engine.prototype))return
  try{
    if(await engine.available({langs:[lang],processLocally:true})==='available')return engine
  }catch{}
}

// Prefer quiet boundaries. Only analyse short windows and never transfer
// the sound samples into the draft, undo stack or transcript.
export function phrases(audio){
  const windows=[],step=Math.max(1,Math.round(audio.sampleRate*.04))
  const channels=Array.from({length:audio.numberOfChannels},(_,i)=>audio.getChannelData(i))
  for(let pos=0;pos<audio.length;pos+=step){
    let energy=0
    const stop=Math.min(pos+step,audio.length)
    for(let i=pos;i<stop;i+=4){
      for(const samples of channels)energy+=samples[i]**2
    }
    windows.push(energy/Math.ceil((stop-pos)/4)/channels.length)
  }
  const spans=[]
  for(let i=0;i<windows.length;){
    if(windows[i]<.000025){i++;continue}
    const first=i
    let end=i+1,quiet=0,cut=0
    for(;i<Math.min(first+150,windows.length);i++){
      if(windows[i]>=.000025){end=i+1;quiet=0}
      else{
        if(++quiet>=3&&i-first>=65)cut=i+1
        if(quiet>=10)break
      }
    }
    if(i===first+150&&cut&&i<windows.length)end=i=cut
    const seconds=step/audio.sampleRate
    if(end-first>=3)spans.push({start:Math.max(0,first*seconds-.04),end:Math.min(audio.duration,end*seconds)})
  }
  return spans
}

function listen(engine,lang,ctx,audio,span,signal){
  const recognition=new engine()
  recognition.processLocally=true
  if(recognition.processLocally!==true)throw Error('Local transcription is unavailable.')
  recognition.lang=lang
  recognition.continuous=true
  const dest=ctx.createMediaStreamDestination(),source=ctx.createBufferSource()
  source.buffer=audio
  source.connect(dest)
  const [track]=dest.stream.getAudioTracks()
  if(track?.readyState!=='live')throw Error('Audio track recognition is unavailable.')
  return new Promise((resolve,reject)=>{
    let value='',done=false,stopTimer
    const timeout=setTimeout(()=>finish(Error('Recognition timed out. Try importing subtitles.')),20000)
    const abort=()=>finish(new DOMException('Cancelled','AbortError'))
    function finish(error){
      if(done)return
      done=true
      clearTimeout(timeout)
      clearTimeout(stopTimer)
      signal.removeEventListener('abort',abort)
      source.onended=null
      try{recognition.abort()}catch{}
      try{source.stop()}catch{}
      source.disconnect()
      track.stop()
      if(error)reject(error)
      else resolve(value.trim().slice(0,240))
    }
    recognition.onresult=e=>{
      for(let i=e.resultIndex;i<e.results.length;i++){
        if(e.results[i].isFinal)value+=e.results[i][0].transcript+' '
      }
    }
    recognition.onerror=e=>finish(e.error==='no-speech'?null:Error('This browser could not transcribe the track locally. Try importing subtitles.'))
    recognition.onend=()=>finish()
    recognition.onstart=()=>{
      if(!done)source.start(0,span.start,span.end-span.start)
    }
    source.onended=()=>{stopTimer=setTimeout(()=>{if(!done)recognition.stop()},300)}
    signal.addEventListener('abort',abort,{once:true})
    if(signal.aborted)return abort()
    try{recognition.start(track)}catch(e){finish(e)}
  })
}

// Built-in recognizers only read samples. Reuse the decoder's channels for
// an unchanged video instead of rendering a second full stereo buffer.
// The installed speech API needs a real AudioBuffer for its source node.
export async function captionAudio(model,assets,duration,signal,builtin){
  const frames=Math.ceil(duration*scale)
  const audio=await mix(model,assets,frames,signal,builtin)
  if(!audio||audio.sampleRate)return audio
  // A decoder may return fewer frames than the movie clock. The encoder
  // pads the difference, but speech detection must stay within the samples.
  const length=Math.min(frames,audio.getChannelData(0).length)
  return {length,duration:length/scale,sampleRate:scale,numberOfChannels:2,
    getChannelData:audio.getChannelData}
}

export async function transcribe(model,assets,duration,lang,signal,progress,mode='auto'){
  if(duration>300)throw Error('Use up to five minutes for on-device captions.')
  const useWhisper=mode==='whisper'||(mode==='auto'&&canWhisper())
  if(useWhisper&&!canWhisper())throw Error('Whisper is unavailable. Choose another local engine.')
  const bundled=!useWhisper&&mode!=='device'&&bundledEnglish(lang)
  if(mode==='vosk'&&!bundled)throw Error('Fast English is unavailable on this device.')
  const ctx=useWhisper||bundled?null:new AudioContext()
  try{
    if(ctx)await ctx.resume()
    const engine=ctx?await localEngine(lang):true
    if(!engine)throw Error('On-device transcription needs a supported browser and an installed language. You can still import subtitles.')
    const audio=await captionAudio(model,assets,duration,signal,useWhisper||bundled)
    if(!audio)throw Error('Add sound or unmute a clip first.')
    const spans=phrases(audio),titles=[]
    if(useWhisper){
      const segments=await whisper(audio,spans,lang,signal,progress)
      for(const {start,end,value} of segments){
        if(start<duration)titles.push({start,end:Math.min(duration,end),value,y:83,color:'#ffffff',size:6,font:'sans-serif'})
      }
      if(!titles.length)throw Error('No speech detected. Check clip volume and spoken language.')
      return titles
    }
    const lines=bundled?await recognize(audio,spans,signal,progress):null
    for(const [index,span] of spans.entries()){
      if(!lines)progress(index+1,spans.length)
      const value=lines?lines[index]:await listen(engine,lang,ctx,audio,span,signal)
      if(value)titles.push({...span,end:Math.min(span.end,duration),value,y:83,color:'#ffffff',size:6,font:'sans-serif'})
    }
    if(!titles.length)throw Error('No speech detected. Check clip volume and spoken language.')
    return titles
  }finally{await ctx?.close()}
}
