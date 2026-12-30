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
const reduceMotion = document.querySelector('#reduce-motion');
const autoplay = () => fullMotion.matches && !reduceMotion.checked && !navigator.connection?.saveData && 'IntersectionObserver' in window;

// A short introduction, once per visible entry. The adjacent link opens
// the complete walkthrough on demand, including when motion is disabled.
function walkthrough(image) {
  const still = image.getAttribute('src');
  // Let the smaller still finish before the much larger GIF competes with it.
  // Check visibility and user preferences again if loading took a while.
  let ready = image.complete;
  let visible = false, suspended = false, overview = true, timer;
  if (!ready) image.addEventListener('load', () => {
    ready = true;
    sync();
  }, {once: true});
  function sync() {
    if (suspended || !ready) return;
    clearTimeout(timer);
    const play = visible && overview && !document.hidden && autoplay();
    const src = play ? image.dataset.gif : still;
    if (image.getAttribute('src') !== src) image.src = src;
    if (play) timer = setTimeout(() => {
      if (!suspended && image.getAttribute('src') !== still) image.src = still;
    }, 4600);
  }
  image.addEventListener('error', () => {
    if (!suspended && image.getAttribute('src') === image.dataset.gif) image.src = still;
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(image);
  }
  fullMotion.addEventListener('change', sync);
  reduceMotion.addEventListener('change', sync);
  let savingData = navigator.connection?.saveData;
  navigator.connection?.addEventListener?.('change', () => {
    // A change in estimated bandwidth alone shouldn't restart a finished tour.
    if (savingData === navigator.connection.saveData) return;
    savingData = navigator.connection.saveData;
    sync();
  });
  window.addEventListener('pagehide', () => { suspended = true; clearTimeout(timer); });
  window.addEventListener('pageshow', () => { suspended = false; sync(); });
  document.addEventListener('visibilitychange', sync);
  return active => { overview = active; sync(); };
}

let showOverview;
for (const image of document.querySelectorAll('img[data-gif]')) {
  const show = walkthrough(image);
  if (image.id === 'editor-demo') showOverview = show;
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
    if (fullMotion.matches && !reduceMotion.checked && caption.animate) {
      caption.getAnimations().forEach(animation => animation.cancel());
      caption.animate([{opacity: .36, transform: 'translateY(.3em)'}, {opacity: 1, transform: 'none'}],
        {duration: 210, easing: 'ease-out'});
    }
  });
}
controls.hidden = false;
