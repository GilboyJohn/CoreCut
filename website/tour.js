'use strict';

const controls = document.querySelector('.views');
const screenshot = document.getElementById('stage');
const caption = document.getElementById('view-copy');
const notes = {
  full: caption.textContent,
  filters: 'Compare Fresh, Vivid and other filters on thumbnails of the selected clip.',
  color: 'Use Adjust to change the temperature, saturation and exposure of the selected clip.',
  timeline: 'Two audio tracks sit below the picture. The vertical playhead marks the frame in the player.'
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
