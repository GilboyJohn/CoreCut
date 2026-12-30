// SPDX-License-Identifier: AGPL-3.0-or-later
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const script = readFileSync(join(__dirname, '../website/tour.js'), 'utf8');

function tour({motion = true, saveData = false, complete = true} = {}) {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {hidden: false});
  const preference = Object.assign(new EventTarget(), {matches: motion});
  const connection = Object.assign(new EventTarget(), {saveData});
  const writes = [];
  const image = Object.assign(new EventTarget(), {dataset: {gif: 'editor.gif'}, src: 'editor.jpg', complete});
  image.getAttribute = key => image[key];
  let src = image.src;
  Object.defineProperty(image, 'src', {
    get: () => src,
    set: value => { writes.push(value); src = value; }
  });
  let finish;
  image.id = 'editor-demo';
  document.querySelectorAll = () => [image];
  const reduce = new EventTarget();
  document.querySelector = q => q === '#reduce-motion' ? reduce : {querySelectorAll: () => []};
  let intersect;
  window.IntersectionObserver = class {
    constructor(callback) { intersect = isIntersecting => callback([{isIntersecting}]); }
    observe() {}
  };
  runInNewContext(script, {document, window, IntersectionObserver: window.IntersectionObserver,
    setTimeout(fn, ms) { assert.ok(ms < 5000); finish = fn; }, clearTimeout() { finish = null; },
    navigator: {connection}, matchMedia: () => preference});
  intersect(true);
  return {
    image, writes, intersect, finish: () => finish(),
    dataSaver(value) {
      connection.saveData = value;
      connection.dispatchEvent(new Event('change'));
    },
    reducePage(value) {
      reduce.checked = value;
      reduce.dispatchEvent(new Event('change'));
    },
    hide(persisted) {
      window.dispatchEvent(Object.assign(new Event('pagehide'), {persisted}));
      this.visible(false);
    },
    show() {
      this.visible(true);
      window.dispatchEvent(Object.assign(new Event('pageshow'), {persisted: true}));
    },
    visible(value) {
      document.hidden = !value;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    reduce() {
      preference.matches = false;
      preference.dispatchEvent(new Event('change'));
    }
  };
}

test('the page motion setting also stops and restores visible walkthroughs', () => {
  const t = tour();
  t.reducePage(true);
  assert.equal(t.image.src, 'editor.jpg');
  t.reducePage(false);
  assert.equal(t.image.src, 'editor.gif');
});

test('changes to data saver pause or restore only eligible walkthroughs', () => {
  const t = tour();
  t.dataSaver(true);
  assert.equal(t.image.src, 'editor.jpg');
  t.dataSaver(false);
  assert.equal(t.image.src, 'editor.gif');
  t.finish();
  t.dataSaver(false);
  assert.equal(t.image.src, 'editor.jpg');
  t.dataSaver(true);
  t.reducePage(true);
  t.dataSaver(false);
  assert.deepEqual(t.writes, ['editor.gif', 'editor.jpg', 'editor.gif', 'editor.jpg']);
});

test('a departing page never requests the still while the animated tour is visible', () => {
  for (const persisted of [false, true]) {
    const t = tour();
    assert.equal(t.image.src, 'editor.gif');
    t.hide(persisted);
    t.intersect(false);
    t.intersect(true);
    assert.deepEqual(t.writes, ['editor.gif']);
    if (persisted) {
      t.show();
      assert.equal(t.image.src, 'editor.gif');
      assert.deepEqual(t.writes, ['editor.gif']);
    }
  }
});

test('restoring a cached page uses current motion and viewport state', () => {
  const t = tour();
  t.hide(true);
  t.intersect(false);
  assert.equal(t.image.src, 'editor.gif');
  t.show();
  assert.equal(t.image.src, 'editor.jpg');
  t.intersect(true);
  assert.equal(t.image.src, 'editor.gif');
  t.hide(true);
  t.reduce();
  assert.equal(t.image.src, 'editor.gif');
  t.show();
  assert.equal(t.image.src, 'editor.jpg');
  assert.equal(t.image.src, 'editor.jpg');
});

test('ordinary backgrounding pauses playback and the timed preview restores the still', () => {
  const t = tour();
  t.visible(false);
  assert.equal(t.image.src, 'editor.jpg');
  t.visible(true);
  assert.equal(t.image.src, 'editor.gif');
  t.finish();
  assert.equal(t.image.src, 'editor.jpg');
  assert.equal(t.image.src, 'editor.jpg');
});

test('reduced motion and data saving keep the original still on restore', () => {
  for (const options of [{motion: false}, {saveData: true}]) {
    const t = tour(options);
    t.hide(true);
    t.show();
    assert.deepEqual(t.writes, []);
    assert.equal(t.image.src, 'editor.jpg');
  }
});

test('a slow still is available before animation and never autoplays after scrolling away', () => {
  const t = tour({complete: false});
  assert.deepEqual(t.writes, []);
  t.intersect(false);
  t.image.complete = true;
  t.image.dispatchEvent(new Event('load'));
  assert.deepEqual(t.writes, []);
  t.intersect(true);
  assert.deepEqual(t.writes, ['editor.gif']);
  t.image.dispatchEvent(new Event('load'));
  t.finish();
  assert.equal(t.image.src, 'editor.jpg');
  t.image.dispatchEvent(new Event('load'));
  assert.deepEqual(t.writes, ['editor.gif', 'editor.jpg']);
});

test('visible tours wait for the poster, including when motion is turned off mid-load', () => {
  for (const stop of [true, false]) {
    const t = tour({complete: false});
    if (stop) t.reduce();
    assert.deepEqual(t.writes, []);
    t.image.complete = true;
    t.image.dispatchEvent(new Event('load'));
    assert.deepEqual(t.writes, stop ? [] : ['editor.gif']);
  }
});
