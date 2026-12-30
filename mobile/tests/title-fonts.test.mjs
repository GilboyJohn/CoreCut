// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {typefaces,canvasFont,familyCSS} from '../www/title-fonts.js'
import {packHash,layouts,families} from '../www/title-catalog.js'
import {designs} from '../www/words-layouts.js'
import {readKits} from '../www/brand-kits.js'

const read=path=>readFileSync(new URL('../'+path,import.meta.url))
const digest=d=>createHash('sha256').update(d).digest('hex')
test('the offline font pack contains unmodified, individually attributed families',()=>{
  const {fonts}=JSON.parse(read('title-catalog.json'))
  const file=read('www/title-fonts.bin'),licenses=read('www/title-fonts.txt').toString()
  assert.equal(digest(file),packHash)
  assert.ok(fonts.length>=150)
  assert.equal(families.length,fonts.length)
  assert.equal(new Set(typefaces).size,fonts.length+3)
  assert.equal(new Set(fonts.map(x=>x.sha256)).size,fonts.length)
  let at=0
  for(const [i,x] of fonts.entries()){
    assert.deepEqual(families[i],[x.family,x.category,at,at+x.length])
    assert.equal(at,x.offset)
    assert.equal(digest(file.subarray(at,at+x.length)),x.sha256)
    assert.ok(licenses.includes('/ofl/'+x.source+'\n'))
    assert.ok(typefaces.includes(x.family))
    at+=x.length
  }
  assert.equal(file.length,at)
})
test('the same 160 original designs use real titles on desktop and two editable layers on the web',()=>{
  const {templates}=JSON.parse(read('title-catalog.json'))
  assert.ok(layouts.length>=160)
  assert.equal(layouts.length,templates.length)
  assert.equal(new Set(templates.map(t=>t.id)).size,templates.length)
  for(const t of templates){
    const [line,label]=designs.find(d=>d.name===t.name&&d.category===t.category).lines
    assert.deepEqual([line.value,label.value,line.font,line.color,label.color],[t.text,t.subtitle,t.font,t.color,t.accent])
    assert.notEqual(label.y,line.y)
    assert.ok(Math.abs(line.y-label.y)>line.size*.8)
    assert.equal(readKits(JSON.stringify({kits:[{name:'Test',font:t.font}]})).kits[0].font,t.font)
  }
})
test('custom family strings cannot inject external CSS or substitute another device font',()=>{
  for(const font of ['sans-serif','serif','monospace'])assert.equal(canvasFont(font,20),'700 20px '+font)
  assert.equal(familyCSS('system-ui, "My arbitrary font"'),'sans-serif')
  assert.equal(familyCSS('url(https://example.invalid/)'),'sans-serif')
  assert.equal(canvasFont(families[0][0],20),'400 20px CoreCutTitle0, sans-serif')
})
