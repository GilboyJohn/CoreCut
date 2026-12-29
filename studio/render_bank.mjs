// SPDX-License-Identifier: AGPL-3.0-or-later
// Offline desktop build. No network requests, npm dependencies or samples.
import {createHash} from 'node:crypto'
import {lstat,readdir,writeFile} from 'node:fs/promises'
import {isAbsolute,join} from 'node:path'
import {renderSound,soundBank} from '../mobile/www/sound-bank.js'

const folder=process.argv[2]
if(!folder||!isAbsolute(folder)||!(await lstat(folder)).isDirectory()||(await readdir(folder)).length)
  throw Error('Choose a new empty absolute directory')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const rows=[]
for(const sound of soundBank){
  if(!/^studio-(fx|loop)-[a-z0-9-]+$/.test(sound.id))throw Error('Unsafe library ID')
  const bytes=Buffer.from(await (await renderSound(sound.id)).arrayBuffer())
  const count=Math.round(48000*sound.duration)
  if(bytes.length!==44+4*count||bytes.toString('ascii',0,4)!=='RIFF'||bytes.readUInt32LE(24)!==48000)
    throw Error('Invalid WAV for '+sound.id)
  // Use the exact same 64 contiguous segments as NumPy array_split, with
  // remainder frames assigned to the earliest columns.
  const peaks=[]
  let offset=44
  for(let i=0;i<64;i++){
    const n=Math.floor(count/64)+(i<count%64?1:0)
    let peak=0
    for(let k=0;k<n*2;k++,offset+=2)peak=Math.max(peak,Math.abs(bytes.readInt16LE(offset)))
    peaks.push(peak)
  }
  const peak=Math.max(...peaks)
  if(peak<3200||peak>=23000)throw Error('Invalid headroom for '+sound.id)
  const bars=peaks.map(value=>Number((value/peak).toFixed(4)))
  const file=sound.id+'-'+hash(bytes.subarray(44)).slice(0,12)+'.wav'
  await writeFile(join(folder,file),bytes,{flag:'wx'})
  rows.push({...sound,file,bars,sha256:hash(bytes)})
}
process.stdout.write(JSON.stringify(rows))
