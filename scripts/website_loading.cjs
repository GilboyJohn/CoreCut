// SPDX-License-Identifier: AGPL-3.0-or-later
// Run with node scripts/website_loading.cjs when playwright-core is available.
// Intercept all network calls, including GitHub, and serve only local fixtures.
const { chromium, webkit } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.CORECUT_SITE_DIR ? path.resolve(process.env.CORECUT_SITE_DIR) : path.resolve(__dirname, '..', 'website');
const app = path.resolve(__dirname, '../mobile/www');
const host = 'https://corecut.test';
const engine = process.env.TOUCH_WEBKIT ? webkit : chromium;
const out = process.argv[2];

async function verify(browser, width) {
  const page = await browser.newPage({viewport:{width,height:880}, serviceWorkers:'block',
    reducedMotion:width < 700 ? 'reduce' : 'no-preference'});
  const errors = [];
  const pending = new Map();
  function pause(pathname) {
    let resolve;
    const hold = new Promise(done => { resolve = done; });
    pending.set(pathname, {hold, resolve});
    return fail => { pending.delete(pathname); resolve(fail); };
  }
  const counts = pause('counts'), scene = pause('/assets/scenes.webp');
  const sample = pause('/touch/sample.jpg');
  const blog = pause('blog');
  const visible = selector => page.locator(selector).first().waitFor();
  const cleared = selector => page.locator(selector).first().waitFor({state:'detached'});
  const motion = node => node.evaluate(n => getComputedStyle(n).animationName);
  const expected = width < 700 ? 'none' : 'preview-sheen';
  const snap = async name => {
    if (out) await page.screenshot({path:path.join(out, name + '-' + width + '.png')});
  };
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://api.github.com') {
      await pending.get('counts')?.hold;
      return route.fulfill({status:503, headers:{'access-control-allow-origin':'*'}, body:''});
    }
    if (url.origin !== host) return route.abort();
    const rel = url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname;
    const folder = rel.startsWith('/touch/') ? app : root;
    const local = path.resolve(folder, '.' + (folder === app ? rel.slice(6) : rel));
    if (!local.startsWith(folder+path.sep) || !fs.existsSync(local)) {
      errors.push(rel);
      return route.abort();
    }
    const name = rel.startsWith('/assets/blog-') ? 'blog' : rel;
    if (await pending.get(name)?.hold) return route.fulfill({status:404,body:''});
    await route.fulfill({path:local});
  });
  try {
    await page.goto(host + '/', {waitUntil:'domcontentloaded'});
    await visible('#looks[aria-busy=true] .look-stage');
    await visible('[data-loading-scenes] .aspects .still');
    await visible('[data-downloads][aria-busy=true] [data-count]');
    assert.equal(await motion(page.locator('[data-count]').first()), expected);
    assert.equal(await page.locator('#looks').getAttribute('inert'),'');
    assert.ok(await page.locator('a[data-release]').count());
    console.log(width,'loading preview and counts');
    counts(true); scene(false); sample(width < 700);
    await cleared('#looks[aria-busy], [data-loading-scenes], [data-downloads][aria-busy]');
    assert.match(await page.locator('#download-status').textContent(), /unavailable/);
    assert.equal(await page.locator('[data-downloads]:visible').count(),0);
    assert.equal(await page.locator('#looks').isVisible(), width >= 700);
    if (width >= 700) assert.equal(await page.locator('#looks').getAttribute('inert'),null);
    await page.goto(host + '/blog/', {waitUntil:'domcontentloaded'});
    const first = page.locator('article img').first();
    await visible('article img[data-loading-image]');
    assert.equal(await motion(first), expected);
    const before = await first.boundingBox();
    await snap('blog');
    blog(width < 700);
    await page.waitForFunction(()=>!document.querySelector('article img').hasAttribute('data-loading-image'));
    const after = await first.boundingBox();
    assert.equal(after.width,before.width);
    assert.equal(after.height,before.height);
    assert.equal(await first.evaluate(n=>n.naturalWidth>0),width>=700);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    await page.goto(host + '/tools/video-info/', {waitUntil:'domcontentloaded'});
    await page.locator('input[type=file]').setInputFiles({
      name:'unreadable.mp4', mimeType:'video/mp4', buffer:Buffer.from('unreadable')
    });
    const button = page.getByRole('button',{name:'Read video details'});
    await button.evaluate(n => {
      n.click();
      const block = document.querySelector('.workbench [data-preparing]');
      if (!block || block.hidden || block.getAttribute('aria-busy')!=='true' ||
          getComputedStyle(block,'::before').content === 'none') throw Error('Missing results placeholder');
    });
    await visible('.workbench output[data-error]');
    await cleared('.workbench [aria-busy], .workbench [data-preparing]');
    assert.equal(await button.isEnabled(),true);
    assert.deepEqual(errors,[]);
    console.log('PASS',width,'preview, counts, blog geometry, motion and tool recovery');
  } catch (error) {
    console.error('Failed at',page.url(), errors,error.message);
    throw error;
  } finally {
    for (const gate of pending.values()) gate.resolve(false);
    await page.close();
  }
}
(async () => {
  const browser = await engine.launch(engine===webkit?{}:{executablePath:process.env.CHROME,
    args:['--disable-gpu','--disable-background-networking','--mute-audio','--renderer-process-limit=2']});
  try {
    for (const width of [375,1280]) await verify(browser, width);
  } finally {
    const guard = setTimeout(()=>{ console.error('Browser shutdown timed out');process.exit(1); },45000);
    guard.unref();
    await browser.close();
    clearTimeout(guard);
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
