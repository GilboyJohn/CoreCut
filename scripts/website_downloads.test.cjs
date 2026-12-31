// SPDX-License-Identifier: AGPL-3.0-or-later
// Run with node --test scripts/website_downloads.test.cjs. No network access.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(path.join(__dirname, '..', 'website', file), 'utf8');
const source = new vm.Script(read('downloads.js'), { filename: 'downloads.js' });
const html = read('index.html');
const root = 'https://github.com/GilboyJohn/CoreCut/releases/';
const interval = 300000;
const settle = () => new Promise(resolve => setImmediate(resolve));

function release(version, touch = false, brand = 'Mobile') {
  const tag = (touch ? 'touch-v' : 'v') + version;
  const names = touch ? ['Android.apk', 'Web.zip'].map(end => 'CoreCut-' + brand + '-' + version + '-' + end)
    : ['Setup.exe', 'Portable.zip'].map(end => 'CoreCut-' + version + '-Windows-x64-' + end);
  names.push('SHA256SUMS.txt');
  return {
    tag_name: tag, draft: false, prerelease: touch, published_at: '2026-12-28T00:00:00Z',
    assets: names.map(name => ({
      name, size: 100, state: 'uploaded', digest: 'sha256:' + 'a'.repeat(64),
      browser_download_url: root + 'download/' + tag + '/' + name
    }))
  };
}

async function page(feed, storage = new Map(), start = Date.UTC(2026, 11, 28), markup = html, hash = '') {
  const links = Array.from(markup.matchAll(/data-release="(\w+)" href="([^"]+)"/g),
    ([,release,href]) => ({dataset:{release},href}));
  const labels = Array.from(markup.matchAll(/data-version="(\w+)">([^<]+)/g),
    ([,version,textContent]) => ({dataset:{version},textContent}));
  const dates = Array.from(markup.matchAll(/<time data-published="(\w+)" datetime="([^"]+)">([^<]+)/g),
    ([,published,dateTime,textContent]) => ({dataset:{published},dateTime,textContent,hidden:false}));
  const ids = Object.fromEntries(Array.from(markup.matchAll(/<span id="([\w-]+)">([^<]+)/g),
    ([,id,textContent]) => [id,{textContent}]));
  const events = {};
  const numbers = Array.from(markup.matchAll(/data-count="(\w+)"/g),
    ([,count]) => ({dataset:{count},textContent:''}));
  const rows = [...markup.matchAll(/data-downloads hidden/g)].map(() => ({
    hidden:true, setAttribute(name,value){this[name]=value;}, removeAttribute(name){delete this[name];}
  }));
  for (const id of ['download-status','download-stats','update-check','update-result','update-file','update-title','update-retry']) {
    if (markup.includes('id="'+id+'"')) ids[id] = {hidden:true,textContent:''};
  }
  const location = {hash};
  ids['update-title'].focus = () => { document.activeElement = ids['update-title']; };
  ids['update-check'].scrollIntoView = () => { state.scrolled = true; };
  const state = {rows, numbers:()=>Object.fromEntries(numbers.map(n=>[n.dataset.count,n.textContent])),feed, now:start, requests:[], links, labels, ids,
    dates, href: key => links.find(link => link.dataset.release === key).href};
  const addEventListener = (type, fn) => { events[type] = fn; };
  const document = {hidden:false, addEventListener,
    querySelector: key => labels.find(label => key.includes('"'+label.dataset.version+'"')),
    querySelectorAll: key => ({
      '[data-release]':links, '[data-version]':labels, '[data-count]':numbers, '[data-downloads]':rows,
      '[data-published]':dates
    })[key] || [],
    getElementById: id => ids[id]
  };
  const context = {
    document, window:{addEventListener,location}, AbortController, AbortSignal,
    Date: class extends Date { static now() { return state.now; } },
    localStorage:{getItem:key=>storage.get(key) ?? null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    setInterval:(fn,ms)=>{state.check=fn;state.interval=ms},clearTimeout,setTimeout,
    fetch:async (url, options)=>{
      state.requests.push({url,options});
      if(typeof state.feed==='function') return state.feed(url);
      if(state.feed instanceof Error) throw state.feed;
      if(state.feed === 403) return {ok:false};
      return {ok:true,json:async()=>state.feed};
    }
  };
  state.refresh = async (next, elapsed=interval, hidden=false) => {
    state.now += elapsed;
    document.hidden = hidden;
    state.feed = next;
    await events.visibilitychange();
  };
  state.navigate = async hash => {
    location.hash = hash;
    events.hashchange();
    await settle();
  };
  state.focus = () => document.activeElement;
  source.runInNewContext(context);
  await settle();
  return state;
}

test('Android and offline ZIP checks compare complete Mobile releases and keep local values out of the feed', async () => {
  const cache = new Map();
  const data = [release('1.0.0'), release('0.1.19', true), release('0.1.18', true)];
  const s = await page(data, cache, undefined, html, '#check-android-0.1.9');
  assert.equal(s.ids['update-check'].hidden, false);
  assert.equal(s.focus(),s.ids['update-title']);
  assert.equal(s.scrolled,true);
  assert.equal(s.ids['update-title'].textContent, 'CoreCut for Android 0.1.9');
  assert.match(s.ids['update-result'].textContent, /0\.1\.19 is available/);
  assert.equal(s.ids['update-file'].href, s.href('apk'));
  assert.equal(s.ids['update-file'].hidden,false);
  await s.navigate('#check-web-0.1.18');
  assert.equal(s.ids['update-file'].href,s.href('web'));
  assert.equal(s.ids['update-file'].textContent,'Download web ZIP');
  await s.navigate('#check-web-0.1.19');
  assert.match(s.ids['update-result'].textContent,/up to date/);
  assert.equal(s.ids['update-file'].hidden,true);
  await s.navigate('#check-android-0.2.0');
  assert.match(s.ids['update-result'].textContent,/newer than/);
  assert.equal(s.ids['update-file'].hidden,true);
  assert.equal(s.requests.length,4);
  for (const {url,options} of s.requests) {
    assert.equal(url,'https://api.github.com/repos/GilboyJohn/CoreCut/releases?per_page=100');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.credentials,'omit');
  }
  assert.doesNotMatch(JSON.stringify([...cache]),/0\.1\.9|0\.2\.0|#check-/);
});

test('only exact app fragments show a check and a partial or missing feed never confirms the current version', async () => {
  const s = await page([release('0.1.18',true)]);
  for (const hash of ['','#downloads','#check-test-0.1.18','#check-web-01.2.3','#check-web-1.2.3/next',
    '#check-android-1.2.3?x=1','#check-web-1%2E2.3','#check-web-1.2','#check-web-1.2.1000000']) {
    await s.navigate(hash);
    assert.equal(s.ids['update-check'].hidden,true);
  }
  assert.equal(s.requests.length,1);
  const partial=release('0.1.19',true);
  partial.assets.pop();
  s.feed=[partial,release('0.1.18',true)];
  await s.navigate('#check-android-0.1.18');
  assert.match(s.ids['update-result'].textContent,/missing files/);
  assert.equal(s.ids['update-file'].hidden,true);
  for(const failure of [403,[],[partial],[release('1.0.0')],[release('0.1.15',true)],new Error('offline')]){
    await s.refresh(failure);
    assert.match(s.ids['update-result'].textContent,/Couldn’t verify/);
    assert.equal(s.ids['update-retry'].hidden,false);
  }
  s.feed=[{...partial,draft:true},release('0.1.18',true)];
  s.ids['update-retry'].onclick();
  await settle();
  assert.match(s.ids['update-result'].textContent,/up to date/);
  assert.equal(s.ids['update-retry'].hidden,true);
  await s.navigate('#downloads');
  assert.equal(s.ids['update-check'].hidden,true);
});

test('an app check bypasses fresh counts and reports cached releases honestly during an outage',async()=>{
  const cache=new Map();
  await page([counted('0.2.20',false,1,0),counted('0.1.19',true,2,0)],cache);
  const s=await page(403,cache,undefined,html,'#check-web-0.1.19');
  assert.equal(s.requests.length,1);
  assert.match(s.ids['update-result'].textContent,/Couldn’t verify.*saved release is 0.1.19/);
  assert.equal(s.ids['update-file'].hidden,true);
  assert.match(s.href('web'),/0\.1\.19-Web.zip$/);
  await s.refresh([release('0.1.20',true)]);
  assert.match(s.ids['update-file'].href,/0\.1\.20-Web.zip$/);
  assert.equal(s.ids['update-file'].hidden,false);
});

test('each card pairs its version with the complete release’s UTC publication day, even offline', async () => {
  const cache = new Map();
  const s = await page(403, cache);
  const visible = view => view.dates.map(d => d.hidden ? null : [d.dateTime, d.textContent]);
  const original = [
    ['2026-12-30', 'Updated Dec 30, 2026'],
    ['2026-12-30', 'Updated Dec 30, 2026'],
    ['2026-12-30', 'Updated Dec 30, 2026']
  ];
  assert.deepEqual(visible(s), original);
  const windows = {...release('1.0.0'), published_at:'2027-01-01T00:02:00Z'};
  const mobile = {...release('1.1.0',true), published_at:'2027-01-02T23:59:59Z'};
  const incomplete = release('2.0.0',true);
  incomplete.assets.pop();
  await s.refresh([windows, {...release('2.0.0'),prerelease:true}, incomplete]);
  const winDate = ['2027-01-01', 'Updated Jan 1, 2027'];
  assert.deepEqual(visible(s), [original[0], winDate, original[2]]);
  await s.refresh([mobile, release('1.0.0',true), {...release('2.0.0'),published_at:'invalid'}]);
  const mobileDate = ['2027-01-02', 'Updated Jan 2, 2027'];
  assert.deepEqual(visible(s), [mobileDate, winDate, mobileDate]);
  const offline = await page(403, cache, s.now);
  assert.deepEqual(visible(offline), visible(s));
  await offline.refresh(403,86400000);
  assert.deepEqual(visible(offline), original);
});

test('an undated cached version never borrows the pinned date and can recover without a version change', async () => {
  const at = Date.UTC(2027,0,2);
  const cache = new Map([['corecut.downloads.v1.windows',JSON.stringify({version:'1.0.0',at})]]);
  const s = await page(403, cache, at);
  const date = s.dates.find(d => d.dataset.published === 'windows');
  assert.ok(s.href('setup').includes('/v1.0.0/'));
  assert.equal(date.hidden,true);
  await s.refresh([release('1.0.0')]);
  assert.equal(date.hidden,false);
  assert.equal(date.textContent,'Updated Dec 28, 2026');
});

test('published stable Windows and CoreCut Mobile releases advance independently and update every control', async () => {
  const page1 = await page([release('1.9.9'), release('1.11.0'), release('1.10.0'), release('2.1.0', true)]);
  assert.equal(page1.href('setup'),root+'download/v1.11.0/CoreCut-1.11.0-Windows-x64-Setup.exe');
  assert.equal(page1.href('portable'),root+'download/v1.11.0/CoreCut-1.11.0-Windows-x64-Portable.zip');
  assert.equal(page1.href('windowsNotes'),root+'tag/v1.11.0');
  assert.equal(page1.href('touchNotes'),root+'tag/touch-v2.1.0');
  assert.equal(page1.ids['setup-name'].textContent,'CoreCut-1.11.0-Windows-x64-Setup.exe');
  assert.doesNotMatch(page1.ids.signing.textContent,/unsigned/);
  assert.doesNotMatch(page1.ids['android-build'].textContent,/signed/);
  assert.equal(page1.links.filter(l=>l.dataset.release==='web').length,2);
  for(const {dataset,href} of page1.links) {
    const touch = /^(web|apk|touch|server)/.test(dataset.release);
    assert.ok(href.includes(touch ? '/touch-v2.1.0/' : '/v1.11.0/') || href===root+'tag/'+(touch?'touch-v2.1.0':'v1.11.0'),href);
  }
  for(const {dataset,textContent} of page1.labels)assert.equal(textContent,dataset.version==='touch'?'2.1.0':'1.11.0');
  const {url,options} = page1.requests[0];
  assert.equal(url,'https://api.github.com/repos/GilboyJohn/CoreCut/releases?per_page=100');
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.cache,'no-store');
});

test('drafts, prerelease Windows, malformed tags, partial uploads and redirected assets are skipped',async()=>{
  const bad = [
    r=>r.prerelease=true, r=>r.draft=true, r=>r.published_at=null, r=>r.tag_name+='-rc1',
    r=>r.tag_name='touch-v4.0.0', r=>r.assets.shift(), r=>r.assets.pop(), r=>r.assets.splice(1,1),
    r=>r.assets[0].size=0, r=>r.assets[0].state='starter', r=>r.assets[2].digest=null,
    r=>r.assets.push(r.assets[1]), r=>r.assets[0].browser_download_url='https://example.org/setup.exe',
    r=>r.assets[1].browser_download_url+='?fake=true', r=>r.assets[1].name='other.zip'
  ].map(change=>{const r=release('4.0.0');change(r);return r});
  const touch=release('3.0.0',true);touch.assets.pop();
  const state=await page([null,{},...bad,touch,release('1.0.0'),release('1.0.0',true)]);
  assert.ok(state.href('setup').includes('/v1.0.0/'));
  assert.ok(state.href('web').includes('/touch-v1.0.0/'));
});

test('refresh, visibility, older page, partial release, outage, poisoned storage and cache expiry',async()=>{
  const cache=new Map();
  const s=await page([release('1.0.0'),release('1.0.0',true)],cache);
  const next=[release('2.0.0'),release('2.0.0',true)];
  assert.equal(s.interval,interval);
  await s.refresh(next,interval-1);
  await s.refresh(next,100,true);
  assert.equal(s.requests.length,1);
  await s.refresh(next,0);
  assert.equal(s.requests.length,2);
  const incomplete=release('3.0.0');incomplete.assets.pop();
  await s.refresh([incomplete,release('1.0.0'),release('3.0.0',true)]);
  assert.ok(s.href('setup').includes('/v2.0.0/'));
  assert.ok(s.href('web').includes('/touch-v3.0.0/'));
  for(const failed of [403,new Error('offline'),null,[],{error:'limit'}]){
    await s.refresh(failed);
    assert.ok(s.href('setup').includes('/v2.0.0/'));
  }
  const cached=await page(403,cache,s.now);
  assert.ok(cached.href('setup').includes('/v2.0.0/'));
  await cached.refresh(403,86400000);
  assert.equal(cached.href('setup'),(await page(403)).href('setup'));
  assert.match(cached.ids.signing.textContent,/unsigned/);
  cache.set('corecut.downloads.v1.windows',JSON.stringify({version:'2.3.4/../evil',at:s.now}));
  const poisoned=await page(403,cache,s.now);
  assert.equal(poisoned.href('setup'),cached.href('setup'));
  const restricted=await page(next,null);
  assert.ok(restricted.href('setup').includes('/v2.0.0/'));
});

test('Windows 0.2.21 keeps the unsigned manual fallback, then advances only to a complete stable build', async () => {
  const cache = new Map([['corecut.downloads.v1.windows',
    JSON.stringify({version:'0.2.19',at:Date.UTC(2026,11,28)})]]);
  const s = await page(new Error('offline'), cache);
  const mobile = s.href('apk');
  const checksums = s.links.filter(link=>link.dataset.release==='windowsChecksums');
  assert.equal(checksums.length,2);
  function checkVersion(version) {
    const tag = 'v'+version, base = root+'download/'+tag+'/';
    const setup = 'CoreCut-'+version+'-Windows-x64-Setup.exe';
    assert.equal(s.href('setup'),base+setup);
    assert.equal(s.href('portable'),base+'CoreCut-'+version+'-Windows-x64-Portable.zip');
    assert.equal(s.ids['setup-name'].textContent,setup);
    assert.equal(s.href('windowsNotes'),root+'tag/'+tag);
    for (const link of checksums) assert.equal(link.href,base+'SHA256SUMS.txt');
    for (const label of s.labels.filter(l=>l.dataset.version==='windows')) assert.equal(label.textContent,version);
    for (const key of ['desktopGuide','sharingGuide','credits']) assert.ok(s.href(key).includes('/blob/'+tag+'/'));
    assert.equal(s.href('apk'),mobile);
  }
  checkVersion('0.2.21');
  assert.match(html,/Install manually\./);
  assert.match(s.ids.signing.textContent,/unsigned.*Unknown publisher/);
  const next = release('0.2.22');
  for (const missing of next.assets) {
    const partial = {...next, assets:next.assets.filter(asset => asset !== missing)};
    await s.refresh([release('0.2.19'),{...next,draft:true},{...next,prerelease:true},partial]);
    checkVersion('0.2.21');
    assert.match(s.ids.signing.textContent,/unsigned.*Unknown publisher/);
  }
  await s.refresh([next]);
  checkVersion('0.2.22');
  assert.match(s.ids.signing.textContent,/release notes/);
});

test('the sitemap keeps historical Windows articles and guides link to the current release', () => {
  const sitemap = read('sitemap.xml');
  assert.equal([...sitemap.matchAll(/<loc>/g)].length,71);
  assert.ok(sitemap.includes('<loc>https://corecut.org/credits/</loc>'));
  assert.ok(read('blog/touch-0-1-10/index.html').includes(root+'tag/touch-v0.1.10'));
  for (const version of ['0.2.15','0.2.17','0.2.18','0.2.19']) {
    const route = 'blog/windows-'+version.replaceAll('.','-')+'/';
    assert.ok(sitemap.includes('<loc>https://corecut.org/'+route+'</loc>'));
    assert.ok(read(route+'index.html').includes(root+'tag/v'+version+'"'));
  }
  const article = read('blog/windows-0-2-18/index.html');
  assert.ok(article.includes(root+'download/v0.2.18/SHA256SUMS.txt'));
  assert.match(article,/\/blob\/v0\.2\.18\/README\.md#edit-from-the-timeline-toolbar/);
  const previous = read('blog/windows-0-2-19/index.html');
  assert.ok(previous.includes(root+'download/v0.2.19/SHA256SUMS.txt'));
  assert.match(previous,/\/blob\/v0\.2\.19\/README\.md#what-carries-over/);
  assert.match(previous,/Automatic installation requires matching trusted publishers/);
  for (const route of ['install','update']) {
    const guide = read('guides/'+route+'/index.html');
    assert.match(guide,/Windows 0\.2\.21 is unsigned/);
    assert.ok(guide.includes(root+'download/v0.2.21/SHA256SUMS.txt'));
    assert.ok(guide.includes(root+'tag/v0.2.21"'));
  }
  assert.ok(read('guides/update/index.html').includes('blog/windows-0-2-19/'));
});

test('the current CoreCut Mobile fallback is usable without an API and accepts the next complete preview',async()=>{
  const s=await page([release('0.1.3',true,'Touch')]);
  assert.equal(s.href('web'),root+'download/touch-v0.1.18/CoreCut-Mobile-0.1.18-Web.zip');
  assert.equal(s.href('apk'),root+'download/touch-v0.1.18/CoreCut-Mobile-0.1.18-Android.apk');
  assert.equal(s.href('touchChecksums'),root+'download/touch-v0.1.18/SHA256SUMS.txt');
  assert.match(s.ids['android-build'].textContent,/signed preview/);
  const preview=release('0.1.19',true);
  await s.refresh([{...preview,assets:preview.assets.slice(0,2)}]);
  assert.equal(s.href('touchNotes'),root+'tag/touch-v0.1.18');
  const desktop=s.href('setup');
  const compatible = release('0.1.19', true, 'Touch');
  preview.assets.push(...compatible.assets.slice(0, 2));
  await s.refresh([preview]);
  assert.equal(s.href('touchNotes'),root+'tag/touch-v0.1.19');
  assert.equal(s.href('touchChecksums'),root+'download/touch-v0.1.19/SHA256SUMS.txt');
  assert.equal(s.href('apk'),root+'download/touch-v0.1.19/CoreCut-Mobile-0.1.19-Android.apk');
  assert.equal(s.href('web'),root+'download/touch-v0.1.19/CoreCut-Mobile-0.1.19-Web.zip');
  assert.equal(s.href('setup'),desktop);
});

test('previous static pages keep legacy assets, then switch both links on a complete renamed release', async () => {
  const oldPage = html.replaceAll('0.1.18','0.1.4').replaceAll('CoreCut-Mobile-','CoreCut-Touch-');
  const cache = new Map();
  const legacy = release('0.1.5',true,'Touch');
  const s = await page([legacy],cache,undefined,oldPage);
  assert.equal(s.href('apk'),root+'download/touch-v0.1.5/CoreCut-Touch-0.1.5-Android.apk');
  assert.equal(s.href('web'),root+'download/touch-v0.1.5/CoreCut-Touch-0.1.5-Web.zip');
  const mixed = release('0.1.8',true);
  mixed.assets[0] = release('0.1.8',true,'Touch').assets[0];
  await s.refresh([mixed,release('0.1.9',true,'Touch')]);
  assert.equal(s.href('touchNotes'),root+'tag/touch-v0.1.5');
  const offline = await page(403,cache,s.now,oldPage);
  assert.equal(offline.href('web'),s.href('web'));
  await s.refresh([release('0.1.8',true),legacy]);
  assert.equal(s.href('apk'),root+'download/touch-v0.1.8/CoreCut-Mobile-0.1.8-Android.apk');
  assert.equal(s.href('web'),root+'download/touch-v0.1.8/CoreCut-Mobile-0.1.8-Web.zip');
  const recovered = await page(403,cache,s.now,oldPage);
  assert.equal(recovered.href('apk'),s.href('apk'));
  assert.equal(recovered.href('web'),s.href('web'));
});

test('opening a local file leaves its offline links alone without contacting GitHub', () => {
  let calls = 0;
  const file = {location: {protocol: 'file:'}};
  source.runInNewContext({window: file, fetch() { calls++; }});
  assert.equal(calls, 0);
});

function counted(version, mobile, one, two, brand) {
  const data = release(version, mobile, brand);
  data.assets[0].download_count = one;
  data.assets[1].download_count = two;
  data.assets[2].download_count = 9000; // checksums are never applications
  return data;
}

test('counts package downloads across releases, keeping a single shared web total', async () => {
  const desktop = counted('0.2.21',false,90,3);
  const mobile = counted('0.1.18',true,1250,5);
  const old = counted('0.1.4',true,7,9,'Touch');
  const alias = counted('0.1.18',true,12,11,'Touch');
  mobile.assets.push(...alias.assets.slice(0,2));
  const bad = counted('0.3.0',false,6000,69);
  bad.assets.pop();
  const broken = counted('4.0.0',true,7889,400);
  broken.assets[0].browser_download_url='https://unrelated.invalid/app.apk';
  const view = await page([desktop, mobile, old, mobile, bad, broken, { ...desktop, draft:true },
    { ...counted('0.2.22',false,10000,10000), prerelease:true }, counted('0.2.19',false,10,1)]);
  assert.equal(view.rows.length,3);
  assert.ok(view.rows.every(row=>!row.hidden));
  assert.deepEqual(view.numbers(),{windows:'104', setup:'100', portable:'4', web:'25', apk:'1,269'});
  assert.match(view.ids['download-status'].textContent,/^Checked /);
  assert.equal(view.requests.length,1);
  assert.equal(view.requests[0].options.priority,'low');
});

test('counts use a separate cache, expire, retain zero, and cannot change executable links', async () => {
  const cache = new Map();
  const data=[counted('0.2.21',false,10,0),counted('0.1.18',true,2,0)];
  const first=await page(data,cache);
  assert.equal(first.numbers().web,'0');
  const hit=await page(403,cache,first.now+1);
  assert.equal(hit.requests.length,0);
  assert.equal(hit.numbers().setup,'10');
  await hit.refresh(403);
  assert.match(hit.ids['download-status'].textContent,/Last available/);
  for (const n of [-1, 2.5, null, '80', Number.MAX_SAFE_INTEGER+1, '<img>']) {
    await hit.refresh([counted('0.2.21',false,15,12),counted('0.1.18',true,7,n)]);
    assert.equal(hit.numbers().setup,'10');
  }
  await hit.refresh(403,86400000);
  assert.ok(hit.rows.every(row=>row.hidden));
  assert.match(hit.ids['download-status'].textContent,/unavailable/);
  assert.equal(hit.href('setup'),first.href('setup'));
  cache.set('corecut.packages.v1',JSON.stringify({at:hit.now,values:{setup:1,portable:2,apk:'6',web:7}}));
  assert.ok((await page(403,cache,hit.now)).rows.every(row=>row.hidden));
  const denied=await page(data,null);
  assert.equal(denied.numbers().windows,'10');
  await denied.refresh([counted('0.2.21',false,15,2),data[1]]);
  assert.equal(denied.numbers().windows,'17');
});

test('pagination stays on the fixed feed and never replaces totals with the first page alone',async()=>{
  const front = [counted('0.2.21',false,17,1),counted('0.1.18',true,1,5)];
  const back = [counted('0.2.18',false,50,2)];
  const feed=url=>url.endsWith('&page=2') ? {ok:true,json:async()=>back} :
    {ok:true,headers:{get:()=>'<https://wrong.invalid/>; rel="next"'},json:async()=>front};
  const view=await page(feed);
  assert.equal(view.requests[1].url,'https://api.github.com/repos/GilboyJohn/CoreCut/releases?per_page=100&page=2');
  assert.equal(view.numbers().windows,'70');
  await view.refresh(url=>url.endsWith('&page=2')?{ok:false}:feed(url));
  assert.equal(view.numbers().windows,'70');
  assert.match(view.ids['download-status'].textContent,/Last available/);
});

test('only a pending first count has empty placeholders and failed counts leave working links', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const view = await page(() => pending);
  const links = view.links.map(item => item.href);
  assert.ok(view.rows.length && view.rows.every(row => !row.hidden && row['aria-busy'] === 'true'));
  assert.ok(Object.values(view.numbers()).every(value => value === ''));
  assert.match(view.ids['download-status'].textContent, /Checking/);
  release({ok:false});
  await settle();
  assert.ok(view.rows.every(row => row.hidden && !row['aria-busy']));
  assert.match(view.ids['download-status'].textContent, /unavailable/);
  assert.deepEqual(view.links.map(item => item.href),links);
});
