'use strict';

const controls = document.querySelector('.views');
const stage = document.querySelector('#stage');
const caption = document.querySelector('#view-copy');
const notes = {
  full: caption.textContent,
  effects: 'Choose a look from the effects library. Each thumbnail previews the selected clip.',
  color: 'Use Adjust to change temperature, saturation and exposure.',
  timeline: 'Line up the two audio waveforms with the picture. The playhead marks the preview frame.'
};

const fullMotion = matchMedia('(prefers-reduced-motion: no-preference)');
const autoplay = () => fullMotion.matches && !navigator.connection?.saveData && 'IntersectionObserver' in window;

// A GIF has no native pause control. Stop restores the original still. Loading
// only visible walkthroughs also keeps closed questions out of the network.
function walkthrough(button) {
  const images = button.getAttribute('aria-controls').split(' ').map(id => document.getElementById(id));
  const frames = images.map(image => ({ image, still: image.getAttribute('src') }));
  const noun = images.length > 1 ? ' demos' : ' demo';
  let enabled = autoplay();
  let visible = !('IntersectionObserver' in window);
  let overview = true;
  let playing = false;
  let suspended = false;

  function sync() {
    // Swapping a GIF for its still during dismissal can initiate a
    // fetch after the document's image loader has already shut down.
    if (suspended) return;
    playing = enabled && overview && visible && !document.hidden;
    for (const {image, still} of frames) {
      const src = playing ? image.dataset.gif : still;
      if (image.getAttribute('src') !== src) image.src = src;
    }
    button.textContent = (playing ? 'Stop' : 'Play') + noun;
    button.dataset.action = playing ? 'stop' : 'play';
    button.hidden = !overview;
  }
  for (const {image} of frames) {
    image.addEventListener('error', () => {
      if (suspended || image.getAttribute('src') !== image.dataset.gif) return;
      enabled = false;
      sync();
      button.textContent = 'Retry' + noun;
    });
  }
  button.addEventListener('click', () => {
    enabled = !playing;
    sync();
  });
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(images[0]);
  }
  fullMotion.addEventListener('change', () => {
    if (!fullMotion.matches) enabled = false;
    sync();
  });
  window.addEventListener('pagehide', () => { suspended = true; });
  window.addEventListener('pageshow', () => {
    if (!suspended) return;
    suspended = false;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  sync();
  return active => { overview = active; sync(); };
}

let showOverview;
for (const button of document.querySelectorAll('.playback')) {
  const show = walkthrough(button);
  if (button.closest('.tour')) showOverview = show;
}
const views = controls.querySelectorAll('button');
for (const view of views) {
  view.addEventListener('click', () => {
    if (view.getAttribute('aria-pressed') === 'true') return;
    const selected = view.dataset.view;
    for (const item of views) item.setAttribute('aria-pressed', String(item === view));
    showOverview(selected === 'full');
    stage.dataset.view = selected;
    caption.textContent = notes[selected];
    if (fullMotion.matches && caption.animate) {
      caption.getAnimations().forEach(animation => animation.cancel());
      caption.animate([{opacity: .36, transform: 'translateY(.3em)'}, {opacity: 1, transform: 'none'}],
        {duration: 210, easing: 'ease-out'});
    }
  });
}
controls.hidden = false;
