// SPDX-License-Identifier: AGPL-3.0-or-later
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'

const editor=readFileSync(new URL('../android/Editor.java',import.meta.url),'utf8')
const pattern=editor.match(/ASSET_NAME\s*=\s*Pattern\.compile\("([^"\\]+)"\)/)[1]
const allowed=new RegExp('^(?:'+pattern+')$')

test('the launcher uses the same icon name for fallback, adaptive and themed Android icons',()=>{
  const xml=path=>readFileSync(new URL('../android/'+path,import.meta.url),'utf8')
  assert.match(xml('AndroidManifest.xml'),/android:icon="@drawable\/icon"/)
  assert.match(xml('res/values/corecut_colors.xml'),/<color name="corecut_icon_ink">#[\da-f]{6}<\/color>/i)
  for(const api of [26,33]){
    const icon=xml('res/drawable-anydpi-v'+api+'/icon.xml')
    assert.match(icon,/<adaptive-icon\b/)
    assert.match(icon,/<background android:drawable="@color\/corecut_icon_ink"/)
    assert.match(icon,/<foreground android:drawable="@drawable\/corecut_fg"/)
    if(api===33)assert.match(icon,/<monochrome android:drawable="@drawable\/corecut_mono"/)
    else assert.doesNotMatch(icon,/<monochrome\b/)
  }
  const foreground=xml('res/drawable/corecut_fg.xml')
  const themed=xml('res/drawable/corecut_mono.xml')
  const paths=vector=>Array.from(vector.matchAll(/android:pathData="([^"]+)"/g),m=>m[1])
  assert.equal(paths(foreground).length,2)
  assert.deepEqual(paths(themed),paths(foreground))
  const fallback=readFileSync(new URL('../www/small.png',import.meta.url))
  assert.equal(fallback.readUInt32BE(16),192)
  assert.equal(fallback.readUInt32BE(20),192)
})

test('Android WebView serves every bundled file including the saved layouts module',()=>{
  assert.match(editor,/ASSET_NAME\.matcher\(name\)\.matches\(\)/)
  const files=readdirSync(new URL('../www/',import.meta.url),{withFileTypes:true})
  assert.ok(files.some(file=>file.name==='saved-layouts.js'))
  for(const file of files) assert.ok(file.isFile() && allowed.test(file.name),file.name)
  assert.ok(allowed.test('one-two-three.css'))
})

test('Android assets reject paths, noncanonical names and unsupported file types',()=>{
  for(const name of ['../index.html','js/studio.js','js\\studio.js','%2fstudio.js','x%2dy.js',
    'a--b.js','-clip.js','clip-.js','.js','Clip.js','clip1.js','clip.js?x','clip.js#x',
    'private.txt','engine.wasm','voice.bin','fake.gif','help-unknown.gif','other.woff2','../inter.woff2','inter.woff2?token','inter-license.js.txt','clip_js.js','clip.js.js','clip.svg','clip.json','clipXjs','clip.js\n'])
    assert.equal(allowed.test(name),false,name)
})

test('the privacy notice and source link match the Android preview',()=>{
  const file=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
  const version=file('android/AndroidManifest.xml').match(/android:versionName="(\d+\.\d+\.\d+)"/)?.[1]
  assert.ok(version)
  const manifest=file('android/AndroidManifest.xml')
  assert.match(manifest,/package="io\.github\.gilboyjohn\.corecut\.touch"/)
  assert.ok(Number(manifest.match(/android:versionCode="(\d+)"/)?.[1])>10)
  const docs=file('README.md')
  const release='https://github.com/GilboyJohn/CoreCut/releases/'
  // A pending preview has its own build number. Keep the public download examples usable until publication.
  const published=docs.match(/releases\/tag\/touch-v(\d+\.\d+\.\d+)"/)?.[1]
  assert.ok(published)
  if(published!==version){
    assert.ok(docs.includes('**'+version+' source preview**'))
    assert.ok(docs.includes('stay on '+published+' until the update ships'))
    assert.equal(published.split('.').slice(0,2).join('.'),version.split('.').slice(0,2).join('.'))
    assert.equal(Number(published.split('.')[2])+1,Number(version.split('.')[2]))
  }
  assert.ok(file('www/index.html').includes('Version<span>'+version+'</span>'))
  assert.ok(docs.includes(release+'tag/touch-v'+published+'"'))
  for(const suffix of ['Android.apk','Web.zip']){
    const filename='CoreCut-Mobile-'+published+'-'+suffix
    assert.ok(docs.includes(release+'download/touch-v'+published+'/'+filename+')'),filename)
  }
  assert.ok(docs.includes(release+'download/touch-v'+published+'/SHA256SUMS.txt)'))
  assert.ok(file('PRIVACY.md').includes('CoreCut Mobile '+version+' preview'))
  const studio=file('www/studio.js')
  assert.ok(studio.includes('/tree/touch-v'+version+'/mobile'))
  assert.ok(studio.includes('initProfile({android,source,linkTo'))
  const webRef=studio.match(/const source='https:\/\/github\.com\/GilboyJohn\/CoreCut\/tree\/([^/]+)\/mobile'/)[1]
  assert.ok(file('www/profile.js').includes('/blob/'+webRef+'/mobile/'))
})

test('offline installation verifies the actual bytes served from the Android and web source',()=>{
  const root=new URL('../www/',import.meta.url)
  const worker=readFileSync(new URL('sw.js',root),'utf8')
  const expected=JSON.parse(worker.match(/^const integrity=(\{.*\})$/m)[1])
  const files=readdirSync(root).filter(name=>name!=='sw.js').sort()
  assert.deepEqual(Object.keys(expected).sort(),files)
  for(const name of files){
    const raw=readFileSync(new URL(name,root))
    assert.equal('sha256-'+createHash('sha256').update(raw).digest('base64'),expected[name],name)
  }
})
