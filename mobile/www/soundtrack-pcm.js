// SPDX-License-Identifier: AGPL-3.0-or-later
// The picker processes one short local source at a time, including metadata
// checks before reading compressed bytes, and a second bound after decoding.
export const rate=48000
const bytes=32*1024*1024,seconds=60
const types={
  audio:/^audio\/(?:mpeg|mp3|aac|mp4|aiff|x-aiff|m4a|x-m4a|wav|x-wav|wave|vnd\.wave|webm|ogg|opus|flac|x-flac|3gpp)$/,
  video:/^video\/(?:mp4|x-m4v|quicktime|webm|ogg|x-matroska|3gpp)$/,
}
const extensions={
  mp3:'audio/mpeg',aac:'audio/aac',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',
  opus:'audio/opus',flac:'audio/flac',mov:'video/quicktime',mp4:'video/mp4',
  webm:'video/webm',m4v:'video/mp4',mkv:'video/x-matroska',
}

export function localSound(file,kind){
  if(!(file instanceof Blob)||!file.size||file.size>bytes)throw Error('Choose a nonempty file up to 32 MiB.')
  const name=file.name||''
  let type=file.type.split(';')[0].trim()
  if(!type||type==='application/octet-stream')type=extensions[name.split('.').pop().toLowerCase()]
  if(!types[kind]?.test(type)||/\.(?:m3u8?|pls|mpd)$/i.test(name))throw Error('Choose a local '+kind+' file.')
  return type===file.type.split(';')[0]?file:new File([file],name,{type})
}
export function checkLength(duration){
  if(!Number.isFinite(duration)||duration<.1||duration>seconds)
    throw Error('Choose a file with a duration between 0.1 and 60 seconds.')
}

// Write the PCM directly to one bounded output buffer. Mono sources feed
// both sides. Never silently drop other channels from a multichannel mix.
export function stereoWav(audio){
  if(!audio||audio.sampleRate!==rate||![1,2].includes(audio.numberOfChannels)||
    !Number.isSafeInteger(audio.length))throw Error('Choose a video with mono or stereo audio.')
  checkLength(audio.length/rate)
  const left=audio.getChannelData(0),right=audio.numberOfChannels===1?left:audio.getChannelData(1)
  if(left.length!==audio.length||right.length!==audio.length)throw Error('Incomplete audio data.')
  const size=audio.length*4,buffer=new ArrayBuffer(44+size),view=new DataView(buffer)
  const tag=(at,value)=>{for(let i=0;i<4;i++)view.setUint8(at+i,value.charCodeAt(i))}
  tag(0,'RIFF');view.setUint32(4,36+size,true);tag(8,'WAVE');tag(12,'fmt ')
  view.setUint32(16,16,true)
  view.setUint16(20,1,true)
  view.setUint16(22,2,true)
  view.setUint32(24,rate,true)
  view.setUint32(28,4*rate,true)
  view.setUint16(32,4,true)
  view.setUint16(34,16,true)
  tag(36,'data');view.setUint32(40,size,true)
  const pcm=value=>Number.isFinite(value)?Math.round(Math.max(-1,Math.min(1,value))*(value<0?32768:32767)):0
  for(let i=0;i<audio.length;i++){
    view.setInt16(44+i*4,pcm(left[i]),true)
    view.setInt16(46+i*4,pcm(right[i]),true)
  }
  return new File([buffer],'Extracted audio.wav',{type:'audio/wav'})
}
