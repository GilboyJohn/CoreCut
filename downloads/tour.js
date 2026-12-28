'use strict';

const controls = document.querySelector('.views');
const screenshot = document.getElementById('stage');
const caption = document.getElementById('view-copy');
const notes = {
  full: caption.textContent,
  effects: 'Choose a look from the effects library. Each thumbnail previews the selected clip.',
  color: 'Use Adjust to change the temperature, saturation and exposure of the selected clip.',
  timeline: 'Two audio waveforms sit above the video. The vertical playhead marks the preview frame.'
};
const views = controls.querySelectorAll('button');
for (const view of views) {
  view.addEventListener('click', () => {
    const selected = view.dataset.view;
    for (const item of views) item.setAttribute('aria-pressed', String(item === view));
    screenshot.dataset.view = selected;
    caption.textContent = notes[selected];
  });
}
controls.hidden = false;
