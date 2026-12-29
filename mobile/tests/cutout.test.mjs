// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {correct} from '../www/retouch.js'
import {pack,unpack} from '../www/backup.js'

const width=192,height=108
const point=(x,y)=>(y*width+x)*4
const pixel=(data,x,y)=>[...data.subarray(point(x,y),point(x,y)+4)]
const cut={subjectX:50,subjectY:50,background:'#123456',tolerance:20,softness:0}
function scene(cx,second=false,dark=false){
  const data=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const subject=(x-cx)**2+(y-54)**2<18**2
    const other=second&&x>135&&x<170&&y>=30&&y<83
    const backdrop=dark?[0,0,0]:y<74?[16+x,30+y,205]:[155,80+x/2,43]
    data.set([...(subject?[254,189,28]:other?[160,9,9]:backdrop),255],point(x,y))
  }
  return data
}
test('subject mode removes a two-tone gradient and keeps a moving object without frame history',()=>{
  for(const center of [100,35,141,35]){
    const data=scene(center)
    correct(data,width,cut,true)
    assert.deepEqual(pixel(data,center,54),[254,189,28,255])
    for(const [x,y] of [[28,11],[130,87],[center-14,40],[center+18,54]])assert.equal(pixel(data,x,y)[3],0)
  }
})
test('the subject point selects separate objects, with replacement, feather and source alpha',()=>{
  const data=scene(55,true)
  correct(data,width,{...cut,subjectX:81})
  assert.deepEqual(pixel(data,155,50),[160,9,9,255])
  assert.deepEqual(pixel(data,55,54),[18,52,86,255])
  const soft=scene(55,true,true)
  soft[point(55,54)+3]=89
  correct(soft,width,{...cut,subjectX:25,softness:50},true)
  assert.equal(pixel(soft,55,54)[3],89)
  assert.equal(pixel(soft,155,50)[3],0)
  const edge=pixel(soft,73,54)[3]
  assert.ok(edge>0&&edge<255)
})
test('backups preserve cutout settings and reject partial, mixed or out-of-range edits',async()=>{
  const clip={key:'photo',start:0,end:2,rate:1,volume:100,angle:0,flip:false,fit:'Fit',
    x:0,y:0,zoom:100,toX:0,toY:0,toZoom:100,light:100,contrast:100,sat:100,gray:0,sepia:0,blur:0,
    transition:'Cut',...cut}
  const model={name:'Scene',ratio:'16:9',clips:[clip],titles:[],sound:null,overlay:null,photoEdit:true}
  const assets=new Map([['photo',{file:new File(['fixture'],'sample.png',{type:'image/png'})}]])
  const password=crypto.randomUUID()
  const restored=await unpack(await pack(model,assets,password),password)
  assert.deepEqual(restored.project,model)
  for(const bad of [{subjectY:undefined},{subjectX:'8'},{subjectY:101},{keyColor:'#abc123'}]){
    await assert.rejects(pack({...model,clips:[{...clip,...bad}]},assets,password),/intact/)
  }
})
