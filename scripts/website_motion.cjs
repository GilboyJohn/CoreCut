// SPDX-License-Identifier: AGPL-3.0-or-later
// Run with the same playwright-core, CHROME and TOUCH_WEBKIT as website_loading.cjs.
const {chromium, webkit} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const site = path.resolve(process.env.CORECUT_SITE_DIR || path.join(__dirname, '../website'));
const mobile = path.resolve(__dirname, '../mobile/www');
const host = 'https://corecut.test';

async function verify(browser, width) {
  const page = await browser.newPage({viewport:{width, height:860}, serviceWorkers:'block',
    reducedMotion:'no-preference', colorScheme:width < 700 ? 'dark' : 'light'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/, async route => {
    const url = new URL(route.request().url());
    if (url.origin !== host) return route.abort();
    const dir = url.pathname.startsWith('/touch/') ? mobile : site;
    const name = dir === mobile ? url.pathname.slice(7) : url.pathname.slice(1);
    const local = path.resolve(dir, name || 'index.html');
    if (!local.startsWith(dir+path.sep) || !fs.existsSync(local)) return route.abort();
    await route.fulfill({path:local});
  });
  const show = css => page.locator(css).evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
  const moving = css => page.waitForFunction(selector => {
    const el = document.querySelector(selector);
    return el.hasAttribute('data-animating') && el.getAnimations({subtree:true})
      .some(animation => animation.playState === 'running' && animation.currentTime > 40);
  }, css);
  const advances = async css => {
    const first = await page.locator(css).inputValue();
    await page.waitForFunction(([selector, value]) => document.querySelector(selector).value !== value, [css, first]);
  };
  try {
    await page.goto(host + '/', {waitUntil:'domcontentloaded'});
    await page.waitForSelector('#looks:not([aria-busy]):visible');
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('#play, .transport button, button[aria-label*="play preview" i], button[aria-label*="pause preview" i]').count(), 0);
    const art = ['.crop','.caption-shot','.soundcard','.compare','.aspects','.mobile-art',
      '.idea.a','.idea.b','.idea.c','.idea.d'];
    assert.equal(await page.locator('[data-preview-art]').count(), art.length);
    await show('#scene');
    await advances('#seek');
    // Choosing the next clip depends on the current shot. Set a known
    // starting frame even if slow CI has already played through a cut.
    await page.locator('#reduce-motion').check();
    await page.locator('#seek').press('Home');
    await page.locator('#next').click();
    assert.equal(await page.locator('#seek').inputValue(), '5');
    await page.locator('#seek').press('ArrowRight');
    assert.equal(await page.locator('#seek').inputValue(), '5.1');
    await page.locator('#reduce-motion').uncheck();
    await show('#scene');
    await advances('#seek');
    for (const css of art) {
      await show(css);
      await moving(css);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), css);
    }
    await show('#looks canvas');
    await advances('.transport input');
    assert.equal(await page.locator('.crop[data-animating]').count(), 0);
    await page.locator('#presets button[value="Doors"]').click();
    assert.match(await page.locator('#open-look').getAttribute('href'), /transition=Doors/);
    await show('#looks canvas');
    await advances('.transport input');
    await page.locator('#reduce-motion').check();
    await show('#scene');
    const stopped = await page.locator('#seek').inputValue();
    await show('.compare');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator('[data-animating]').count(), 0);
    assert.equal(await page.locator('#seek').inputValue(), stopped);
    await page.locator('#reduce-motion').uncheck();
    await show('.compare');
    await moving('.compare');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForSelector('[data-animating]', {state:'detached'});
    await page.locator('#presets button[value="Reveal"]').click();
    assert.equal(await page.locator('.transport input').inputValue(), '1.6');
    await page.goto(host + '/#look=199,4,-18,14,23');
    await page.waitForFunction(() => document.querySelector('#seek').value === '19.9');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await show('#scene');
    await page.locator('#expand').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#seek').inputValue(), '19.9');
    if (width === 1280) {
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
        return document.fonts.ready;
      });
      for (const textWidth of [320, 375, 768, 1280]) {
        await page.setViewportSize({width:textWidth, height:860});
        const fits = await page.evaluate(() => {
          const box = css => document.querySelector(css).getBoundingClientRect();
          const title = box('.appbar > span');
          return document.documentElement.scrollWidth <= innerWidth + 1
            && box('.counter').right <= box('#prev').left
            && box('.appbar a').bottom <= box('#scene').top
            && (!title.width || title.right <= box('.appbar a').left)
            && box('#level2').right <= box('.studio').right;
        });
        assert.ok(fits, '200% text at ' + textWidth);
      }
    }
    assert.deepEqual(errors, []);
    console.log(width, 'autoplay, ten illustrations, scrubbing, presets, reduced motion and shared frame passed');
  } finally {
    if (errors.length) console.error(errors);
    await page.close();
  }
}
(async () => {
  const browser = await (process.env.TOUCH_WEBKIT ? webkit : chromium).launch(process.env.TOUCH_WEBKIT
    ? {} : {executablePath:process.env.CHROME, args:['--disable-background-networking','--mute-audio']});
  try {
    for (const width of [375,1280]) await verify(browser, width);
  } finally {
    await browser.close();
  }
})().catch(e => {console.error(e); process.exitCode = 1;});
