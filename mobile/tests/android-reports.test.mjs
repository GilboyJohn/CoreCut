// SPDX-License-Identifier: AGPL-3.0-or-later
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {execFileSync,spawnSync} from 'node:child_process'
import {categories,issueDraft} from '../www/diagnostics.js'

const android=fileURLToPath(new URL('../android/',import.meta.url))
const read=file=>readFileSync(join(android,file),'utf8')

test('Android keeps navigation in the editor and requires a direct tap from the main document',()=>{
  const method=read('Editor.java').split('boolean shouldOverrideUrlLoading')[1].split('@Override')[0]
  for(const guard of ['v==view','HOME.equals(v.getUrl())','req.isForMainFrame()','req.hasGesture()',
    '!req.isRedirect()','"GET".equals(req.getMethod())','GitHubLinks.RELEASES','GitHubLinks.report(link,version)',
    'GitHubLinks.checkUpdate(link,version)',
    'getPackageInfo(getPackageName(),0).versionName','if(target==null)return true;']){
    assert.ok(method.includes(guard),guard)
  }
  assert.match(method,/Intent\.ACTION_VIEW,Uri\.parse\(target\)/)
  assert.match(method,/return true;\s*}\s*$/)
  assert.doesNotMatch(method,/return false|loadUrl\(|addJavascriptInterface/)
  const grants=[...read('AndroidManifest.xml').matchAll(/uses-permission android:name="([^"]+)"/g)]
  assert.deepEqual(grants.map(m=>m[1]),['android.permission.INTERNET'])
  const source=read('Editor.java')
  assert.match(source,/if\(LOGIN_ORIGIN\.isEmpty\(\)\)return false/)
  assert.match(source,/!req\.isForMainFrame\(\) && !req\.isRedirect\(\) && loginRequest/)
  assert.match(source,/403,"Blocked"/)
  for(const path of ['/oauth/device/code','/oauth/token','/userinfo']){
    assert.ok(source.includes('url.equals(LOGIN_ORIGIN+"'+path+'")'))
  }
})

test('Android only builds a GitHub draft from a listed code and the package version',t=>{
  const opts={encoding:'utf8',windowsHide:true}
  if(spawnSync('javac',['-version'],opts).error?.code==='ENOENT')return t.skip('Requires a JDK')
  const dir=mkdtempSync(join(tmpdir(),'corecut-links-'))
  try{
    const helper=join(dir,'CheckLinks.java')
    writeFileSync(helper,`package io.github.gilboyjohn.corecut.touch;
public final class CheckLinks {
    public static void main(String[] args){
        System.out.println(GitHubLinks.RELEASES);
        String check="https://appassets.androidplatform.net/check-update";
        System.out.println(GitHubLinks.checkUpdate(check,args[1]));
        for(String link:new String[]{check+"/",check+"?version=1.0.0",check+"#x",
                "https://example.org/check-update","https://corecut.org/",args[0]}){
            if(GitHubLinks.checkUpdate(link,args[1])!=null)throw new AssertionError(link);
        }
        for(String version:new String[]{null,"","01.02.03","1.2","1.2.3?x","1.2.3#x","1.2.3/","1.2.3\\n","1000.0.1"}){
            if(GitHubLinks.checkUpdate(check,version)!=null)throw new AssertionError(version);
        }
        for(int i=0;i<args.length;i+=2)System.out.println(GitHubLinks.report(args[i],args[i+1]));
    }
}`)
    execFileSync('javac',['--release','8','-d',dir,join(android,'GitHubLinks.java'),helper],opts)
    const version=read('AndroidManifest.xml').match(/android:versionName="([^"]+)"/)[1]
    const allowed=Object.keys(categories)
    assert.equal(allowed.length,12)
    const base='https://appassets.androidplatform.net/report/'
    const rejected=['','export','UNKNOWN','%45XPORT','EXPORT/','EXPORT?q=x','EXPORT#x','EXPORT\n',
      'EXPORT&body=x','EXPORT%0a','EXPORT/../SAVE'].map(code=>[base+code,version])
    rejected.push(['https://github.com/GilboyJohn/CoreCut/issues/new',version],
      ['https://appassets.androidplatform.net.example/report/SAVE',version],
      [base+'SAVE','0.1.2&body=x'],[base+'SAVE','bad'],[base+'SAVE',''],[base+'SAVE','1000.0.1'])
    const drafts=allowed.map(code=>issueDraft(code,version,true))
    const input=[...drafts.map(draft=>[draft.url,version]),...rejected]
    const output=execFileSync('java',['-cp',dir,'io.github.gilboyjohn.corecut.touch.CheckLinks',
      ...input.flat()],opts).trim().split(/\r?\n/)
    assert.equal(output.shift(),'https://github.com/GilboyJohn/CoreCut/releases?q=touch-v')
    assert.equal(output.shift(),'https://corecut.org/#check-android-'+version)
    for(const {title,body} of drafts){
      const url=new URL(output.shift())
      assert.equal(url.href.split('?')[0],'https://github.com/GilboyJohn/CoreCut/issues/new')
      assert.equal(url.hash,'')
      assert.deepEqual([...url.searchParams],[['title',title],['body',body]])
    }
    assert.deepEqual(output,rejected.map(()=>'null'))
  }finally{rmSync(dir,{recursive:true,force:true})}
})
