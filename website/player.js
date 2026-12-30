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
  const needle = studio.querySelector('.needle');
  const video=still.querySelector('video');
  const status=$('media-state');
  all('.strip .still').forEach((cell,i)=>cell.style.setProperty('--cell',i*100/23+'%'));
  const shots = all('.shot');
  const sliders = all('.slider input');
  const start = [0,5,8,12,15,19];
  const desc = ['A hiker at sunset on a granite ridge','Orange poppies above the valley','Cyclists on a woodland path','A bear investigating a fallen log','A rainbow in waterfall spray','Two walkers among autumn trees'];
  const seek = $('seek');
  const duration = Number(seek.max);
  const demo = $('demo');
  const big = $('expand');
  let time = 0, index = -1, lastSecond = -1;
  let unavailable=false, waiting=null;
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
    }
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
  sliders.forEach(input => input.addEventListener('input', () => { color(); reel.hold(2000); }));
  $('reset').addEventListener('click',()=>{sliders.forEach(s=>s.value='0');color();reel.hold(2000);});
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
    // Alternate pushes and pullbacks without moving the controls or the bin.
    const progress = n % 2 ? 1 - elapsed : elapsed;
    still.style.transform = unavailable && previewMotion.allowed() ? 'scale('+(1+progress*.085)+')' : 'none';
    const sec=Math.trunc(time);
    if (sec!==lastSecond) {
      lastSecond=sec;
      $('clock').textContent = '00:'+String(sec).padStart(2,'0');
      seek.setAttribute('aria-valuetext',sec+' of 24 seconds, '+desc[n]);
    }
    needle.style.transform = 'translateX('+100*time/duration+'%)';
    seek.value = String(time);
  }
  function fallback() {
    unavailable=true;
    video.pause();
    video.hidden=true;
    status.textContent='Video unavailable. Select a shot to see its frame.';
  }
  function reveal() {
    if(!unavailable&&video.readyState>=2&&!video.seeking) video.hidden=false;
  }
  video.addEventListener('loadeddata',reveal);
  video.addEventListener('seeked',reveal);
  video.addEventListener('loadedmetadata',()=>{
    if(waiting!==null){video.currentTime=waiting;waiting=null;}
  });
  video.addEventListener('error',fallback);
  // A decoded video is the clock. If the browser cannot play it, the
  // same visibility-aware loop still advances the six local poster frames.
  const playback = {
    time: () => unavailable ? null : video.currentTime,
    run(active) {
      if (!active) { video.pause(); return; }
      if (unavailable) return;
      video.loop=true;
      video.play().catch(error=>{if(error.name!=='AbortError')fallback()});
    },
    seek(t) {
      video.hidden=true;
      if (unavailable) return;
      const target=Math.min(t,duration-1/24);
      if (!video.readyState) {
        waiting=target;
        if(video.preload==='none'){video.preload='metadata';video.load();}
      } else {
        video.currentTime=target;
        reveal();
      }
    }
  };
  const reel = previewMotion.loop(scene, duration, paint, undefined, playback);
  const selectClip = n => reel.jump(start[n], 1800);
  $('prev').addEventListener('click',()=>selectClip((index+shots.length-1)%shots.length));
  $('next').addEventListener('click',()=>selectClip((index+1)%shots.length));
  shots.forEach((btn,n)=>btn.addEventListener('click',()=>selectClip(n)));
  reel.scrub(seek);
  paint(0);
  color();
  demo.hidden=false;
  studio.querySelector('.interactive').hidden=false;
  document.querySelector('.demofoot').hidden=false;

  // The fragment describes only the built-in reel. Never include the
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
    // Preserve the shared frame until the visitor changes the preview.
    reel.jump(position / 10, Infinity);
    studio.scrollIntoView({block:'center', behavior:'instant'});
  }

  copy.addEventListener('click', async () => {
    const id = ++ticket;
    clearTimeout(clear);
    reel.hold(3500);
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
