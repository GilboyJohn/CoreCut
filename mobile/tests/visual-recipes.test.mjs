// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test'
import assert from 'node:assert/strict'
import {editorEffects,editorTransitions} from '../www/motion-palette.js'
import {currentGrade,visualFilters,visualGrade,sections,matches} from '../www/visual-recipes.js'
import {subjectStyles} from '../www/visual-motion.js'
import {looks} from '../www/catalog.js'

test('every preview belongs to exactly one group and references a local scene',()=>{
  for(const [groups,names] of [
    [[...sections.Effects,...sections.Body],editorEffects],
    [sections.Transitions,editorTransitions],[sections.Filters,visualFilters],[sections.Body,subjectStyles]
  ]){
    for(const [title,scene,items] of groups){
      assert.ok(title&&Number.isInteger(scene)&&scene>=0&&scene<12)
      assert.ok(items.length>0)
    }
    assert.deepEqual(groups.flatMap(group=>group[2]).sort(),[...names].sort())
  }
})

test('filters have distinct adjustments and can recover intensity after a draft reopens',()=>{
  assert.equal(visualFilters.length,80)
  const values=new Set()
  for(const name of visualFilters){
    const full=visualGrade(name)
    values.add(JSON.stringify(full))
    assert.deepEqual(currentGrade(full),{name,amount:100})
    assert.deepEqual(visualGrade(name,0),visualGrade('Original'))
    if(looks[name])assert.deepEqual([full.light,full.contrast,full.sat,full.gray,full.sepia],looks[name])
    for(const amount of [1,45,99]){
      if(name==='Original')continue
      const clip=JSON.parse(JSON.stringify({...visualGrade(name,amount),temperature:34,sharpness:11}))
      assert.deepEqual(currentGrade(clip),{name,amount})
    }
  }
  assert.equal(values.size,80)
  assert.equal(currentGrade({...visualGrade('Mono'),blur:1}),null)
  assert.equal(currentGrade({...visualGrade('Late show'),light:134}),null)
})

test('search covers public names, topics and synonyms without treating user input as a pattern',()=>{
  assert.ok(matches('Soft focus','Trending',' BLUR '))
  assert.ok(matches('Drift zoom','Motion','Lens  ZOOM'))
  assert.ok(matches('Mono','Black and white','monochrome'))
  assert.ok(matches('Gate dust','Film','Noise'))
  assert.ok(!matches('Glitch','Trending','.*'))
  assert.ok(!matches('Glitch','Trending','[?'))
})
