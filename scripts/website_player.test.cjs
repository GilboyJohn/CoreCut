// SPDX-License-Identifier: AGPL-3.0-or-later
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const player = readFileSync(join(__dirname, '../website/player.js'), 'utf8');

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
  find('seek').max = '24';
  find('manual-link').hidden = true;
  runInNewContext(player, {
    window, document, location, navigator: {clipboard}, matchMedia: () => ({matches:true}),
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
