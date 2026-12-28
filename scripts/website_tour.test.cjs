// SPDX-License-Identifier: AGPL-3.0-or-later
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const script = readFileSync(join(__dirname, '../website/tour.js'), 'utf8');

function tour({motion = true, saveData = false} = {}) {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {hidden: false});
  const preference = Object.assign(new EventTarget(), {matches: motion});
  const writes = [];
  const image = Object.assign(new EventTarget(), {dataset: {gif: 'editor.gif'}, src: 'editor.jpg'});
  image.getAttribute = key => image[key];
  let src = image.src;
  Object.defineProperty(image, 'src', {
    get: () => src,
    set: value => { writes.push(value); src = value; }
  });
  const button = Object.assign(new EventTarget(), {
    dataset: {}, closest: () => true, getAttribute: () => 'editor-demo'
  });
  document.querySelectorAll = () => [button];
  document.getElementById = id => id === 'editor-demo' ? image : {};
  document.querySelector = () => ({querySelectorAll: () => []});
  let intersect;
  window.IntersectionObserver = class {
    constructor(callback) { intersect = isIntersecting => callback([{isIntersecting}]); }
    observe() {}
  };
  runInNewContext(script, {document, window, IntersectionObserver: window.IntersectionObserver,
    navigator: {connection: {saveData}}, matchMedia: () => preference});
  intersect(true);
  return {
    button, image, writes, intersect,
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

test('a departing page never requests the still while the animated tour is visible', () => {
  for (const persisted of [false, true]) {
    const t = tour();
    assert.equal(t.button.textContent, 'Stop demo');
    t.hide(persisted);
    t.intersect(false);
    t.intersect(true);
    assert.deepEqual(t.writes, ['editor.gif']);
    if (persisted) {
      t.show();
      assert.equal(t.button.textContent, 'Stop demo');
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
  assert.equal(t.button.textContent, 'Play demo');
});

test('ordinary backgrounding pauses playback and an explicit stop survives navigation', () => {
  const t = tour();
  t.visible(false);
  assert.equal(t.image.src, 'editor.jpg');
  t.visible(true);
  assert.equal(t.image.src, 'editor.gif');
  t.button.dispatchEvent(new Event('click'));
  t.hide(true);
  t.show();
  assert.equal(t.image.src, 'editor.jpg');
  assert.equal(t.button.textContent, 'Play demo');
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
