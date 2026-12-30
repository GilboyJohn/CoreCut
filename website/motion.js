// SPDX-License-Identifier: AGPL-3.0-or-later
// The homepage has two interactive clocks and several silent illustrations.
// Each gets time only while its own picture is on screen.
const previewMotion = (() => {
  'use strict';
  const preference = matchMedia('(prefers-reduced-motion: no-preference)');
  const reduce = document.getElementById('reduce-motion');
  const scenes = new Map();
  let suspended = false;
  const allowed = () => !!observer && preference.matches && !navigator.connection?.saveData && !reduce.checked;
  function sync(scene) {
    const active = scene.visible && !suspended && !document.hidden && allowed();
    if (active !== scene.active) {
      scene.active = active;
      scene.change(active);
    }
  }
  function refresh() {
    reduce.parentElement.hidden = !observer || !preference.matches || !!navigator.connection?.saveData;
    scenes.forEach(sync);
  }
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      const scene = scenes.get(entry.target);
      scene.visible = entry.isIntersecting && entry.intersectionRatio >= .1;
      sync(scene);
    }
  }, {threshold: .1}) : null;
  function watch(element, change) {
    scenes.set(element, {visible: false, active: false, change});
    observer?.observe(element);
  }
  for (const art of document.querySelectorAll('[data-preview-art]')) {
    const clips = art.querySelectorAll('.feature-film video');
    watch(art, active => {
      art.toggleAttribute('data-animating', active);
      for (const clip of clips) {
        if (!active) { clip.pause(); continue; }
        if (!clip.src) clip.src = clip.dataset.src;
        clip.loop = true;
        clip.play().catch(() => {}); // Keep the poster on unsupported browsers.
      }
    });
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pagehide', () => { suspended = true; refresh(); });
  window.addEventListener('pageshow', () => { suspended = false; refresh(); });
  preference.addEventListener('change', refresh);
  navigator.connection?.addEventListener?.('change', refresh);
  reduce.addEventListener('change', refresh);
  refresh();

  function loop(element, duration, paint, poster, playback) {
    let time = poster ?? 0, active = false, held = false, last, frame, timer;
    // Use elapsed time (not frame count). Limit the canvas and slider writes
    // to 30 fps even on high-refresh phones.
    function tick(now) {
      if (last == null) last = now;
      const delta = now - last;
      if (delta >= 1000 / 30 - .5) {
        last = now;
        time = playback?.time() ?? (time + delta / 1000) % duration;
        paint(time);
      }
      frame = requestAnimationFrame(tick);
    }
    function syncClock() {
      cancelAnimationFrame(frame);
      last = null;
      playback?.run(active && !held);
      if (active && !held) frame = requestAnimationFrame(tick);
    }
    function hold(delay = Infinity) {
      clearTimeout(timer);
      held = delay > 0;
      syncClock();
      if (held && Number.isFinite(delay)) {
        timer = setTimeout(() => { held = false; syncClock(); }, delay);
      }
    }
    function jump(to, delay = 0) {
      time = to;
      playback?.seek(to);
      paint(time);
      hold(delay);
    }
    function scrub(input) {
      let dragging = false;
      input.addEventListener('pointerdown', () => { dragging = true; hold(); });
      const release = () => {
        if (!dragging) return;
        dragging = false;
        hold(1800);
      };
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', release);
      input.addEventListener('input', () => jump(input.valueAsNumber, dragging ? Infinity : 1800));
    }
    watch(element, visible => {
      active = visible;
      if (poster != null && !active && !held) jump(poster);
      else syncClock();
    });
    return {jump, hold, scrub};
  }
  return {loop, allowed};
})();
