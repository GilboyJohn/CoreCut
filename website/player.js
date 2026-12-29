// SPDX-License-Identifier: AGPL-3.0-or-later
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = query => Array.from(document.querySelectorAll(query));
  const menu = document.querySelector('.menu');
  const nav = $('nav');
  const resources = nav.querySelector('details');
  document.documentElement.classList.add('js');
  menu.hidden = false;
  function toggleNav(open) {
    nav.classList.toggle('visible',open);
    menu.setAttribute('aria-expanded',String(open));
    menu.setAttribute('aria-label',open ? 'Close navigation' : 'Open navigation');
    if (!open) resources.open = false;
  }
  menu.addEventListener('click', () => {
    const opening = !nav.classList.contains('visible');
    toggleNav(opening);
    if (opening) nav.querySelector('a').focus({preventScroll:true});
  });
  document.addEventListener('click',e => {
    if (!resources.contains(e.target)) resources.open = false;
    if (e.target.closest('a') || (!nav.contains(e.target) && !menu.contains(e.target))) toggleNav(false);
  });
  document.addEventListener('focusin', e => {
    if (!nav.contains(e.target) && !menu.contains(e.target)) toggleNav(false);
    if (!resources.contains(e.target)) resources.open = false;
  });
  const switches = all('[data-detail]');
  const panels = all('.choose .help,.choose .get');
  function selectInfo(btn) {
    switches.forEach(b => b.setAttribute('aria-pressed',String(b===btn)));
    panels.forEach(panel => panel.hidden = !panel.classList.contains(btn.dataset.detail));
  }
  switches.forEach(btn => btn.addEventListener('click',()=>selectInfo(btn)));
  selectInfo(switches[0]);
  document.querySelector('.switch').hidden = false;

  const studio = $('demo-editor');
  const scene = $('scene');
  const still = scene.querySelector('.still');
  const img = still.querySelector('img');
  const timeline = studio.querySelector('.timeline');
  const shots = all('.shot');
  const sliders = all('.slider input');
  const start = [0,5,8,12,15,19];
  const desc = ['A smiling musician on a city tram','A yellow taxi passing a sunlit crosswalk','A dancer beside a warm orange wall','A skateboarder jumping above palm trees','A surfer riding a turquoise wave','A lantern-lit street in the rain'];
  const seek = $('seek');
  const duration = Number(seek.max);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const demo = $('demo');
  const big = $('expand');
  let time = 0, index = -1, playing = false, frame = 0, origin = 0, lastSecond = -1;
  function enlarge(toggle) {
    studio.classList.toggle('large', toggle);
    big.setAttribute('aria-pressed',String(toggle));
    big.setAttribute('aria-label',toggle?'Restore preview size':'Enlarge preview');
    if (toggle) studio.scrollIntoView({block:'center'});
  }
  big.addEventListener('click',()=>enlarge(!studio.classList.contains('large')));
  document.addEventListener('keydown',e=>{
    if (e.key!=='Escape') return;
    if (!manual.hidden) {
      dismissCopy();
      copy.focus();
    } else if (resources.open) {
      resources.open=false;
      resources.querySelector('summary').focus();
    } else if (nav.classList.contains('visible')) {
      toggleNav(false);
      menu.focus();
    } else if (studio.classList.contains('large')) {
      enlarge(false);
      big.focus();
    } else if (playing) stop();
  });
  function color() {
    const [exp,contrast,sat,warm] = sliders.map(s=>{
      s.style.setProperty('--val', Number(s.value)+50+'%');
      s.previousElementSibling.value=s.value;
      return Number(s.value);
    });
    still.style.filter = 'brightness('+(1+exp/150)+') contrast('+(1+contrast/130)+') saturate('+(1+sat/80)+') sepia('+Math.max(warm,0)/70+')';
    scene.style.setProperty('--cool',Math.max(-warm,0)*.8+'%');
  }
  sliders.forEach(input => input.addEventListener('input',color));
  $('reset').addEventListener('click',()=>{sliders.forEach(s=>s.value='0');color()});
  function paint(t) {
    time = Math.min(duration,Math.max(0,t));
    const n = start.reduce((sel,v,i)=>time>=v?i:sel,0);
    if (n!==index) {
      index=n;
      shots.forEach((s,i)=>s.setAttribute('aria-pressed',String(i===index)));
      img.hidden = n!==0;
      still.className = 'still n'+n;
      scene.setAttribute('aria-label',desc[n]);
    }
    const elapsed = (time-start[n])/((start[n+1]||duration)-start[n]);
    still.style.transform = reduce.matches ? 'none' : 'scale('+(1+elapsed*.07)+')';
    const sec=Math.trunc(time);
    if (sec!==lastSecond) {
      lastSecond=sec;
      $('clock').textContent = '00:'+String(sec).padStart(2,'0');
      seek.setAttribute('aria-valuetext',sec+' of 24 seconds, '+desc[n]);
    }
    timeline.style.setProperty('--pos',100*time/duration+'%');
    seek.value = String(time);
  }
  function state(value) {
    playing=value;
    studio.classList.toggle('playing',playing);
    const txt = playing ? 'Pause preview' : (time>=duration ? 'Replay preview' : 'Play preview');
    $('play').setAttribute('aria-label',txt);
  }
  function stop() {
    cancelAnimationFrame(frame);
    state(false);
  }
  function render(now) {
    if (!playing) return;
    paint((now-origin)/1000);
    if (time>=duration) stop();
    else frame=requestAnimationFrame(render);
  }
  function togglePlay() {
    if (playing) return stop();
    if(time>=duration) paint(0);
    origin=performance.now()-time*1000;
    state(true);
    frame=requestAnimationFrame(render);
  }
  function jump(t) {
    stop();
    paint(t);
  }
  $('play').addEventListener('click',togglePlay);
  $('prev').addEventListener('click',()=>jump(start[(index+shots.length-1)%shots.length]));
  $('next').addEventListener('click',()=>jump(start[(index+1)%shots.length]));
  shots.forEach((btn,n)=>btn.addEventListener('click',()=>jump(start[n])));
  seek.addEventListener('input',()=>jump(Number(seek.value)));
  document.addEventListener('visibilitychange',()=>{if(document.hidden && playing) stop()});
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry])=>{if(!entry.isIntersecting && playing) stop()}).observe(studio);
  }
  paint(0);
  color();
  demo.hidden=false;
  studio.querySelector('.interactive').hidden=false;
  document.querySelector('.demofoot').hidden=false;

  // The fragment describes only the built-in slideshow. Never include the
  // referring address, query parameters, user media or project data.
  const copy = $('copy-look');
  const message = $('copy-status');
  const manual = $('manual-link');
  let ticket = 0, clear;
  function dismissCopy() {
    ++ticket;
    clearTimeout(clear);
    message.textContent = '';
    manual.hidden = true;
  }
  studio.addEventListener('input', dismissCopy);
  studio.addEventListener('click', dismissCopy);
  function restoreLook() {
    const match = /^#look=(\d{1,3}),(-?\d{1,2}),(-?\d{1,2}),(-?\d{1,2}),(-?\d{1,2})$/.exec(location.hash);
    if (!match) return;
    const [position, ...values] = match.slice(1).map(Number);
    if (position > duration * 10 || values.some(v => Math.abs(v) > 50)) return;
    dismissCopy();
    sliders.forEach((input, i) => { input.value = String(values[i]); });
    color();
    jump(position / 10);
    studio.scrollIntoView({block:'center', behavior:'instant'});
  }

  copy.addEventListener('click', async () => {
    const id = ++ticket;
    clearTimeout(clear);
    if (playing) stop();
    const look = [Math.floor(time * 10 + 1e-7), ...sliders.map(s => Number(s.value))];
    const url = 'https://corecut.org/#look=' + look.join(',');
    manual.hidden = true;
    message.textContent = '';
    try {
      await navigator.clipboard.writeText(url);
      if (id !== ticket) return;
      message.textContent = 'Demo link copied';
      clear = setTimeout(() => { message.textContent = ''; }, 3500);
    } catch {
      if (id !== ticket) return;
      manual.value = url;
      manual.hidden = false;
      message.textContent = 'Copy this link manually';
      manual.focus();
      manual.select();
    }
  });
  window.addEventListener('hashchange', restoreLook);
  restoreLook();
})();
