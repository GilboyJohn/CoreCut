// SPDX-License-Identifier: AGPL-3.0-or-later
import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {materials,photos,marks,portraits,backdrops,atlas} from '../www/material-bank.js'
import {editorEffects,movingEffects} from '../www/motion-palette.js'
import {readKits,addKit} from '../www/brand-kits.js'

test('element references resolve to valid local art and motion effects',()=>{
  assert.equal(new Set(materials.map(m=>m.name)).size,materials.length,'drag IDs must be unique')
  assert.equal(photos.length,30)
  assert.equal(marks.length,24)
  assert.equal(Object.keys(backdrops).length,28)
  assert.equal(materials.filter(item=>item.brand&&item.path).length,12)
  assert.equal(materials.length,124)
  const cells=new Set()
  for(const item of materials){
    if(item.portrait!==undefined){assert.equal(portraits[item.portrait],item.name);continue}
    if(item.path){assert.match(item.path,/^M.+Z$/);continue}
    if(typeof item.source==='number'){
      assert.ok(photos[item.source])
      const {file,col,row,cols,rows}=atlas(item.source)
      assert.ok(col>=0&&row>=0&&col<cols&&row<rows)
      assert.ok(['stories.jpg','places.webp','scenes.webp'].includes(file))
      if(!item.effect)cells.add([file,col,row].join('/'))
    }else assert.ok(Object.hasOwn(backdrops,item.source))
    if(item.effect){
      assert.ok(editorEffects.includes(item.effect),item.name)
      assert.ok(movingEffects.includes(item.effect),item.name)
    }
  }
  assert.equal(cells.size,30)
  assert.equal(materials.filter(m=>m.effect).length,24)
})
test('legacy brand color survives and invalid or foreign keys stay out',()=>{
  const initial=readKits('invalid','#123456')
  assert.equal(initial.kits[0].swatches[0],'#123456')
  assert.equal(addKit(initial,' My brand '),false)
  assert.equal(addKit(initial,'   '),false)
  assert.equal(addKit(initial,'Studio'),true)
  assert.equal(initial.active,1)
  const kit=initial.kits[1]
  kit.selected=-1
  kit.font='url(https://example.invalid)'
  kit.swatches=['red','url()','#ffeeaa',5,'#112233ee']
  kit.media=['private file']
  const stored=readKits(JSON.stringify(initial))
  assert.deepEqual(stored.kits[1],{name:'Studio',selected:0,font:'sans-serif',swatches:['#16d9e5','#0d1220','#ffeeaa','#fe6949','#f2cc43']})
  for(let i=0;i<10;i++)assert.equal(addKit(stored,'Company '+i),true)
  assert.equal(addKit(stored,'Overflow'),false)
  assert.equal(stored.kits.length,12)
})
test('offline interface font and notice stay confined to packaged local assets',()=>{
  const read=name=>readFileSync(new URL('../www/'+name,import.meta.url))
  assert.equal(read('inter.woff2').subarray(0,4).toString(),'wOF2')
  assert.match(read('inter-license.txt').toString(),/SIL OPEN FONT LICENSE/i)
  assert.match(read('index.html').toString(),/font-src 'self';/)
  assert.match(read('studio.css').toString(),/--ui-face:"CapCut Sans Text","CoreCut Inter"/)
  assert.match(read('workbench.css').toString(),/var\(--ui-face\)/)
})
