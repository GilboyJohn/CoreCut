// SPDX-License-Identifier: AGPL-3.0-or-later
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const player = readFileSync(join(__dirname, '../website/player.js'), 'utf8');
const motion = readFileSync(join(__dirname, '../website/motion.js'), 'utf8');

test('visible clocks loop, ignore hidden time and wait for a finished scrub', () => {
  const window = new EventTarget(), preference = Object.assign(new EventTarget(), {matches:true});
  const reduce = Object.assign(new EventTarget(), {parentElement:{}});
  const connection = new EventTarget(), frames = new Map(), timers = new Map();
  const document = Object.assign(new EventTarget(), {
    getElementById: () => reduce, querySelectorAll: () => []
  });
  let observe, id = 0;
  window.IntersectionObserver = class {
    constructor(callback) { observe = callback; }
    observe() {}
  };
  const api = runInNewContext(motion+'\npreviewMotion', {
    window, document, navigator:{connection}, matchMedia: () => preference,
    IntersectionObserver:window.IntersectionObserver,
    requestAnimationFrame: fn => (frames.set(++id, fn), id),
    cancelAnimationFrame: key => frames.delete(key),
    setTimeout: fn => (timers.set(++id, fn), id), clearTimeout: key => timers.delete(key)
  });
  const input = new EventTarget(), scene = {}, painted = [];
  const show = ratio => observe([{target:scene,isIntersecting:ratio>0,intersectionRatio:ratio}]);
  const step = now => {
    assert.equal(frames.size, 1);
    const [fn] = frames.values();
    frames.clear();
    fn(now);
  };
  api.loop(scene, 4, value => painted.push(value)).scrub(input);
  show(.05);
  assert.equal(frames.size, 0);
  show(1);
  step(0); step(10); step(4250);
  assert.deepEqual(painted, [.25]);
  for (const change of [
    hidden => {document.hidden=hidden;document.dispatchEvent(new Event('visibilitychange'));},
    hidden => window.dispatchEvent(new Event(hidden?'pagehide':'pageshow')),
    hidden => {connection.saveData=hidden;connection.dispatchEvent(new Event('change'));},
    hidden => show(hidden ? 0 : 1)
  ]) {
    change(true);
    assert.equal(frames.size, 0);
    change(false);
    step(10000);
    assert.deepEqual(painted,[.25]);
  }
  input.dispatchEvent(new Event('pointerdown'));
  input.valueAsNumber = 2;
  input.dispatchEvent(new Event('input'));
  assert.equal(frames.size, 0);
  assert.equal(timers.size, 0);
  window.dispatchEvent(new Event('pointercancel'));
  assert.equal(timers.size, 1);
  timers.values().next().value();
  step(20000); step(20500);
  assert.deepEqual(painted,[.25,2,2.5]);
});

function preview(hash, clipboard) {
  const elements = new Map();
  function find(key) {
    if (!elements.has(key)) {
      elements.set(key, Object.assign(new EventTarget(), {
        querySelector: find, classList: {add(){}, contains(){return false;}, toggle(){}},
        previousElementSibling: {}, style: {setProperty(){}},
        select(){ this.selected = true; }, focus(){ this.focused = true; },
        scrollIntoView(){}, setAttribute(name, value){this[name] = value;}
      }));
    }
    return elements.get(key);
  }
  const window = new EventTarget();
  const location = {hash, search: '?private=must-never-be-copied'};
  const sliders = [8,12,10,0].map((v,i) => Object.assign(find('level'+i), {value:String(v)}));
  const shots = Array.from({length:6}, (_,i) => find('shot'+i));
  const document = Object.assign(new EventTarget(), {
    getElementById: find, querySelector: find, documentElement: find('root'),
    querySelectorAll(q){return q === '.shot' ? shots : q === '.slider input' ? sliders : [];}
  });
  Object.assign(find('video'), {
    paused:false, readyState:0, preload:'none',
    pause(){this.paused = true;}, load(){this.loads = (this.loads || 0) + 1;}
  });
  find('seek').max = '24';
  find('manual-link').hidden = true;
  find('reduce-motion').parentElement = {};
  runInNewContext(motion + '\n' + player, {
    window, document, location, navigator: {clipboard}, matchMedia: () => new EventTarget(),
    setTimeout(){}, clearTimeout(){}, cancelAnimationFrame(){}
  });
  return {find, document, async copy(){
    find('copy-look').dispatchEvent(new Event('click'));
    await new Promise(resolve => setImmediate(resolve));
  }};
}

test('share a sample frame and four adjustments without the referring URL', async () => {
  const writes = [];
  const {find, copy} = preview('#look=199,4,-18,14,23', {writeText: text => writes.push(text)});
  assert.equal(find('seek').value, '19.9');
  assert.equal(find('shot5')['aria-pressed'], 'true');
  assert.equal(find('level1').value, '-18');
  await copy();
  assert.deepEqual(writes, ['https://corecut.org/#look=199,4,-18,14,23']);
  assert.equal(find('manual-link').hidden, true);
});

test('reject malformed and out-of-range settings as one unit', () => {
  for (const hash of ['#look=241,1,2,3,4','#look=50,4,2,-51,0','#look=50,1,2,3',
                      '#look=0,1,2,3,4?private','#look=0,NaN,2,3,4','#downloads']) {
    const {find} = preview(hash);
    assert.equal(find('seek').value, '0');
    assert.equal(find('level0').value, '8');
  }
});

test('denied clipboard leaves a selectable link and Escape returns focus', async () => {
  const {find, document, copy} = preview('#look=240,-50,50,0,0', {async writeText(){throw Error('denied');}});
  await copy();
  const manual = find('manual-link');
  assert.equal(manual.value, 'https://corecut.org/#look=240,-50,50,0,0');
  assert.equal(manual.hidden, false);
  assert.ok(manual.selected);
  document.dispatchEvent(Object.assign(new Event('keydown'), {key:'Escape'}));
  assert.equal(manual.hidden, true);
  assert.ok(find('copy-look').focused);
});

test('a slow clipboard response cannot put an outdated link back on screen', async () => {
  let reject;
  const {find, copy} = preview('', {writeText: () => new Promise((_,r) => {reject = r;})});
  const pending = copy();
  find('demo-editor').dispatchEvent(new Event('input'));
  reject(Error('denied'));
  await pending;
  assert.equal(find('manual-link').hidden, true);
  assert.equal(find('copy-status').textContent, '');
});

test('a deep link waits for metadata, seeks once and keeps the last frame in range', () => {
  const {find} = preview('#look=240,0,0,0,0', {});
  const clip = find('video');
  assert.equal(clip.paused, true);
  assert.equal(clip.loads, 1);
  assert.equal(clip.hidden, true);
  clip.readyState = 1;
  clip.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(clip.currentTime, 24-1/24);
  clip.readyState = 2;
  clip.dispatchEvent(new Event('seeked'));
  assert.equal(clip.hidden, false);
  clip.error = {code:4};
  clip.dispatchEvent(new Event('error'));
  assert.equal(clip.hidden, true);
  find('shot2').dispatchEvent(new Event('click'));
  assert.equal(find('seek').value, '8');
  assert.equal(find('shot2')['aria-pressed'], 'true');
  assert.match(find('media-state').textContent, /unavailable/);
});
