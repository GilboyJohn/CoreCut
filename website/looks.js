// SPDX-License-Identifier: AGPL-3.0-or-later
import {frame, looks, styleSample} from './touch/timeline.js';

// Keep launches from both public homepages on one origin for IndexedDB.
// Local previews and independently hosted builds stay on their own origin.
if (location.hostname === 'www.corecut.org') {
  for (const link of document.querySelectorAll('a[href="touch/"]')) {
    link.href = 'https://corecut.org/touch/';
  }
}

const section = document.getElementById('looks');
const picture = new Image();
const tryLink = document.querySelector('.try-link');
const editLink = document.getElementById('open-look');
const preview = section.querySelector('canvas');
const ctx = preview.getContext('2d', {alpha: false});
const seek = section.querySelector('input[type=range]');
const clip = {
  start: 0, end: 4, rate: 1, angle: 0, fit: 'Fill', x: 0, y: 0, zoom: 100,
  toX: 0, toY: 0, toZoom: 114, light: 100, contrast: 100, sat: 100
};
const title = {value: 'Golden hour', end: 4, color: '#ffffff', size: 9, y: 75, font: 'serif'};
const model = {clips: [clip], titles: [title]};
const choice = {effect: 'Light leak', transition: 'Diagonal', motion: 'Lift'};
const presets = document.getElementById('presets');
let reel;

function paint(time) {
  frame(ctx, picture, null, model, time);
  seek.value = time;
  seek.setAttribute('aria-valuetext', time.toFixed(1) + ' of 4 seconds');
}
function apply(key) {
  styleSample(clip, title, choice);
  for (const button of presets.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(choice[button.dataset.key] === button.value));
  }
  editLink.hash = 'sample?' + new URLSearchParams(choice);
  preview.setAttribute('aria-label', 'Golden hour portrait. Effect ' + choice.effect +
    ', transition ' + choice.transition + ', text entrance ' + choice.motion + '.');
  // A resting preview must show the picture and title, never a black entrance.
  const at = key === 'effect' ? 1.25 : key === 'motion' ? title.start : 0;
  reel.jump(key && previewMotion.allowed() ? at : 1.6);
}

const names = {effect: 'Effect', transition: 'Transition', motion: 'Text entrance'};
for (const [key, options] of Object.entries(looks)) {
  const group = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = names[key];
  const row = document.createElement('div');
  group.append(legend, row);
  for (const value of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = button.textContent = value;
    button.dataset.key = key;
    button.addEventListener('click', () => {
      choice[key] = value;
      apply(key);
    });
    row.append(button);
  }
  presets.append(group);
}
section.querySelector('.reset').addEventListener('click', () => {
  for (const [key, list] of Object.entries(looks)) choice[key] = list[0];
  apply();
});
if (ctx) {
  // Reserve the real stage and stop interaction only until the first paint.
  section.setAttribute('aria-busy', 'true');
  section.setAttribute('inert', '');
  section.hidden = false;
  function ready(failed) {
    section.hidden = failed;
    section.removeAttribute('aria-busy');
    section.removeAttribute('inert');
  }
  picture.addEventListener('error', () => ready(true), {once: true});
  picture.addEventListener('load', () => {
    try {
      reel = previewMotion.loop(preview, 4, paint, 1.6);
      reel.scrub(seek);
      apply();
    }
    catch { ready(true); return; }
    ready(false);
    tryLink.setAttribute('href', '#looks');
    if (location.hash === '#looks') section.scrollIntoView();
  }, {once: true});
  picture.fetchPriority = 'low';
  picture.src = 'touch/sample.jpg';
}
