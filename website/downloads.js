// SPDX-License-Identifier: AGPL-3.0-or-later
// The HTML ships working direct links. Only promote a complete release,
// and construct every target here rather than navigating to API-supplied URLs.
(() => {
  'use strict';

  // A saved preview should not contact GitHub until the visitor follows a link.
  if (window.location?.protocol === 'file:') return;

  const repo = 'https://github.com/GilboyJohn/CoreCut';
  const feed = 'https://api.github.com/repos/GilboyJohn/CoreCut/releases?per_page=100';
  const interval = 5 * 60 * 1000;
  const maxAge = 24 * 60 * 60 * 1000;
  const pattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
  const channels = ['windows', 'touch'];

  function newer(a, b) {
    const lhs = a.split('.').map(Number), rhs = b.split('.').map(Number);
    return (lhs[0] - rhs[0] || lhs[1] - rhs[1] || lhs[2] - rhs[2]) > 0;
  }

  function targets(channel, version) {
    const windows = channel === 'windows';
    const tag = (windows ? 'v' : 'touch-v') + version;
    const base = repo + '/releases/download/' + tag + '/';
    const notes = repo + '/releases/tag/' + tag;
    const tree = repo + '/blob/' + tag + '/';
    // The tag and cache keys are stable. Only the Android and web asset
    // names changed in 0.1.6. Use the same rule for cached and live links.
    const prefix = newer('0.1.6', version) ? 'CoreCut-Touch-' : 'CoreCut-Mobile-';
    const files = windows ? {
      setup: 'CoreCut-' + version + '-Windows-x64-Setup.exe',
      portable: 'CoreCut-' + version + '-Windows-x64-Portable.zip',
      windowsChecksums: 'SHA256SUMS.txt'
    } : {
      apk: prefix + version + '-Android.apk',
      web: prefix + version + '-Web.zip',
      touchChecksums: 'SHA256SUMS.txt'
    };
    const urls = windows ? {
      windowsNotes: notes, desktopGuide: tree + 'README.md#first-edit',
      sharingGuide: tree + 'src/crates/corecut-sync/README.md', credits: tree + 'README.md#license'
    } : {
      touchNotes: notes, touchGuide: tree + 'mobile/README.md',
      serverGuide: tree + 'mobile/README.md#run-locally'
    };
    for (const [key, name] of Object.entries(files)) urls[key] = base + name;
    return { files, urls };
  }

  function complete(release, channel, version) {
    if (release.draft !== false || typeof release.prerelease !== 'boolean' ||
        (channel === 'windows' && release.prerelease) ||
        typeof release.published_at !== 'string' || !Number.isFinite(Date.parse(release.published_at)) ||
        !Array.isArray(release.assets)) return false;
    const { files, urls } = targets(channel, version);
    return Object.entries(files).every(([key, name]) => {
      const matches = release.assets.filter(asset => asset?.name === name);
      const asset = matches[0];
      return matches.length === 1 && asset.browser_download_url === urls[key] &&
        asset.state === 'uploaded' && Number.isSafeInteger(asset.size) && asset.size > 0 &&
        typeof asset.digest === 'string' && /^sha256:[0-9a-f]{64}$/.test(asset.digest);
    });
  }

  const signing = document.getElementById('signing');
  const android = document.getElementById('android-build');
  const originalSigning = signing.textContent, originalAndroid = android.textContent;
  const pinned = {}, current = {}, good = {};
  const dates = Array.from(document.querySelectorAll('[data-published]'),
    element => ({ element, fallback: element.dateTime }));
  const dayFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

  function apply(channel) {
    const { version, published } = good[channel] ?? { version: pinned[channel] };
    // An older cache may have a version but no publication date. Keep its
    // links and fill in the date when the same version is verified again.
    const stamp = typeof published === 'string' ? Date.parse(published) : NaN;
    const utcDay = Number.isFinite(stamp) ? new Date(stamp).toISOString().split('T')[0] : null;
    for (const { element, fallback } of dates) {
      if (element.dataset.published !== channel) continue;
      const day = utcDay ?? (version === pinned[channel] ? fallback : null);
      element.hidden = !day;
      if (day && day !== element.dateTime) {
        element.dateTime = day;
        element.textContent = 'Updated ' + dayFormat.format(Date.parse(day));
      }
    }
    if (current[channel] === version) return;
    const { files, urls } = targets(channel, version);
    for (const link of document.querySelectorAll('[data-release]')) {
      const key = link.dataset.release;
      if (Object.hasOwn(urls, key)) link.href = urls[key];
    }
    for (const label of document.querySelectorAll('[data-version]')) {
      if (label.dataset.version === channel) label.textContent = version;
    }
    if (channel === 'windows') {
      document.getElementById('setup-name').textContent = files.setup;
      signing.textContent = version === pinned.windows ? originalSigning :
        'Check the Windows release notes for publisher and signing details before running Setup.';
    } else {
      android.textContent = version === pinned.touch ? originalAndroid : 'is available';
    }
    current[channel] = version;
  }

  // Cache the version, publication time and check time together. Never cache
  // download URLs, executable data or release descriptions in local storage.
  function restore(channel) {
    const key = 'corecut.downloads.v1.' + channel;
    const now = Date.now();
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (typeof data?.version === 'string' && pattern.test(data.version) &&
          !newer(pinned[channel], data.version) && Number.isSafeInteger(data.at) &&
          data.at <= now && now - data.at < maxAge) {
        if (!good[channel] || newer(data.version, good[channel].version) ||
            (data.version === good[channel].version && data.at > good[channel].at)) {
          good[channel] = data;
        }
      } else if (data !== null) localStorage.removeItem(key);
    } catch { /* Storage is optional, including on private browsing tabs. */ }
    if (good[channel] && (good[channel].at > now || now - good[channel].at >= maxAge)) {
      delete good[channel];
    }
    apply(channel);
  }

  function promote(channel, releases) {
    const prefix = channel === 'windows' ? 'v' : 'touch-v';
    let next;
    for (const release of releases) {
      const tag = release?.tag_name;
      if (typeof tag !== 'string' || !tag.startsWith(prefix)) continue;
      const version = tag.slice(prefix.length);
      if (!pattern.test(version) || newer(next?.version ?? current[channel], version)) continue;
      if (complete(release, channel, version)) next = { version, published: release.published_at };
    }
    // An older/incomplete first page must neither regress nor extend the cache.
    if (!next) return;
    good[channel] = { ...next, at: Date.now() };
    try {
      localStorage.setItem('corecut.downloads.v1.' + channel, JSON.stringify(good[channel]));
    } catch { /* The current tab can still use the verified release. */ }
    apply(channel);
    return next.version;
  }

  // Installed versions stay in the fragment. Never send them to GitHub,
  // include them in saved release data or use them to build a download URL.
  const panel = document.getElementById('update-check');
  const title = document.getElementById('update-title');
  const result = document.getElementById('update-result');
  const file = document.getElementById('update-file');
  const retry = document.getElementById('update-retry');
  let request;
  function showRequest() {
    const match = /^#check-(android|web)-([.0-9]+)$/.exec(window.location.hash);
    request = match && pattern.test(match[2]) ? {android:match[1] === 'android', installed:match[2]} : null;
    panel.hidden = !request;
    if (!request) return;
    const label = request.android ? 'CoreCut for Android' : 'CoreCut offline ZIP';
    title.textContent = label + ' ' + request.installed;
    file.hidden = retry.hidden = true;
    result.textContent = 'Checking for updates…';
    title.focus({preventScroll:true});
    panel.scrollIntoView({behavior:'instant',block:'start'});
    retryAt = 0;
    refresh();
  }

  function reportUpdate(version, incomplete) {
    const {android, installed} = request;
    const focused = document.activeElement;
    const available = version && newer(version, installed);
    file.hidden = !available;
    retry.hidden = Boolean(version && (available || !incomplete));
    if (!version) {
      const fallback = good.touch ? 'Last saved release' : 'Release listed on this page';
      result.textContent = 'Couldn’t verify the latest release. ' + fallback + ' is ' + current.touch + '.';
    } else if (available) {
      result.textContent = 'Version ' + version + ' is available. Back up your drafts ' +
        (android ? 'and install the APK over your existing app.' : 'before replacing the web files.');
      file.textContent = android ? 'Download APK' : 'Download web ZIP';
      file.href = targets('touch', version).urls[android ? 'apk' : 'web'];
    } else if (incomplete) {
      result.textContent = 'A newer release is missing files. Check again later.';
    } else {
      result.textContent = version === installed ? 'You’re up to date.' :
        'Your version is newer than the latest published release (' + version + ').';
    }
    if ((focused === retry && retry.hidden) || (focused === file && file.hidden)) {
      title.focus({preventScroll:true});
    }
  }

  // Count public package downloads, not accounts, installs or visits.
  // The browser edition has one ZIP for all operating systems. Legacy
  // Touch aliases are separate GitHub assets with their own download counts.
  const countKey = 'corecut.packages.v1';
  const kinds = ['setup', 'portable', 'apk', 'web'];
  const status = document.getElementById('download-status');
  const totals = document.getElementById('download-stats');
  let savedCounts;
  function validCounts(values) {
    return values && kinds.every(k => Number.isSafeInteger(values[k]) && values[k] >= 0) &&
      Number.isSafeInteger(values.setup + values.portable);
  }

  function countPackages(releases) {
    const counts = {}, seen = new Set();
    for (const release of releases) {
      const tag = release?.tag_name;
      if (typeof tag !== 'string') continue;
      const touch = tag.startsWith('touch-v');
      const version = tag.slice(touch ? 7 : 1);
      if ((!touch && !tag.startsWith('v')) || !pattern.test(version) ||
          !complete(release, touch ? 'touch' : 'windows', version)) continue;
      const names = new Map();
      if (touch) {
        for (const label of ['Mobile', 'Touch']) {
          const prefix = 'CoreCut-' + label + '-' + version;
          names.set(prefix + '-Android.apk', 'apk');
          names.set(prefix + '-Web.zip', 'web');
        }
      } else {
        const { files } = targets('windows', version);
        names.set(files.setup, 'setup');
        names.set(files.portable, 'portable');
      }
      for (const asset of release.assets) {
        const kind = names.get(asset?.name);
        if (!kind || asset.state !== 'uploaded' || asset.browser_download_url !==
            repo + '/releases/download/' + tag + '/' + asset.name) continue;
        if (seen.has(asset.browser_download_url)) continue;
        seen.add(asset.browser_download_url);
        if (!Number.isSafeInteger(asset.download_count) || asset.download_count < 0) return null;
        counts[kind] = (counts[kind] ?? 0) + asset.download_count;
      }
    }
    return validCounts(counts) ? counts : null;
  }

  function displayCounts() {
    if (!status || !totals) return;
    const age = Date.now() - savedCounts?.at;
    const usable = age >= 0 && age < maxAge;
    totals.hidden = false;
    for (const row of document.querySelectorAll('[data-downloads]')) {
      row.removeAttribute('aria-busy');
      row.hidden = !usable;
    }
    if (!usable) {
      status.textContent = 'Download counts unavailable. The download links still work.';
      return;
    }
    const values = savedCounts.values;
    const formatter = new Intl.NumberFormat('en');
    const numbers = { ...values, windows: values.setup + values.portable };
    for (const element of document.querySelectorAll('[data-count]')) {
      const n = numbers[element.dataset.count];
      if (Number.isSafeInteger(n)) element.textContent = formatter.format(n);
    }
    const stamp = new Intl.DateTimeFormat('en', {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    }).format(savedCounts.at);
    status.textContent = (age >= interval ? 'Last available counts from ' : 'Checked ') + stamp + '.';
  }

  function restoreCounts() {
    try {
      const saved = JSON.parse(localStorage.getItem(countKey));
      if (Number.isSafeInteger(saved?.at) && saved.at <= Date.now() &&
          Date.now() - saved.at < maxAge && validCounts(saved.values) &&
          (!savedCounts || saved.at > savedCounts.at)) savedCounts = saved;
    } catch { /* Private browsing and denied storage still support live counts. */ }
    if (savedCounts) displayCounts();
  }

  async function updateCounts(firstPage, response, options) {
    if (!status) return;
    const releases = firstPage.slice();
    // Follow GitHub pagination on the same hard-coded feed only. A truncated
    // response must never turn an all-release total into a partial one.
    let page = 1;
    while ((response.headers?.get('link') || '').includes('rel="next"')) {
      if (++page > 10) return;
      response = await fetch(feed + '&page=' + page, options);
      if (!response.ok) return;
      const batch = await response.json();
      if (!Array.isArray(batch) || !batch.length || batch.length > 100) return;
      releases.push(...batch);
    }
    const values = countPackages(releases);
    if (!values) return;
    savedCounts = { values, at: Date.now() };
    try { localStorage.setItem(countKey, JSON.stringify(savedCounts)); } catch { /* Optional */ }
  }


  let checking = false, retryAt = 0;
  async function refresh() {
    if (document.hidden || checking || Date.now() < retryAt) return;
    checking = true;
    let timer, mobile, incomplete;
    try {
      for (const channel of channels) restore(channel);
      restoreCounts();
      if (status && totals && !savedCounts) {
        totals.hidden = false;
        status.textContent = 'Checking download counts…';
        for (const row of document.querySelectorAll('[data-downloads]')) {
          row.setAttribute('aria-busy', 'true');
          row.hidden = false;
        }
      }
      const now = Date.now();
      retryAt = now + interval;
      if (!request && (!status || (savedCounts && now - savedCounts.at < interval)) &&
          channels.every(channel => good[channel] && now - good[channel].at < interval)) {
        retryAt = Math.min(...channels.map(channel => good[channel].at + interval));
        return;
      }
      const controller = new AbortController();
      if (!AbortSignal.timeout) timer = setTimeout(() => controller.abort(), 8000);
      const options = {
        priority: 'low',
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : controller.signal
      };
      const response = await fetch(feed, options);
      if (!response.ok) return;
      const releases = await response.json();
      if (!Array.isArray(releases)) return;
      promote('windows', releases);
      mobile = promote('touch', releases);
      if (request && mobile) {
        incomplete = releases.some(item => item?.draft === false && typeof item.tag_name === 'string' &&
          item.tag_name.startsWith('touch-v') && pattern.test(item.tag_name.slice(7)) &&
          newer(item.tag_name.slice(7), mobile));
      }
      await updateCounts(releases, response, options);
    } catch { /* Keep the last complete pair or the embedded offline links. */ }
    finally {
      checking = false;
      clearTimeout(timer);
      displayCounts();
      if (request) reportUpdate(mobile, incomplete);
    }
  }

  for (const channel of channels) {
    const label = document.querySelector('[data-version="' + channel + '"]');
    pinned[channel] = current[channel] = label.textContent;
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  if (panel) {
    window.addEventListener('hashchange', showRequest);
    // The preview above Downloads can expand after the first scroll. WebKit
    // may not anchor it. Only realign if focus is still on the check.
    window.addEventListener('load', async () => {
      await document.fonts?.ready;
      if (request && document.activeElement === title) {
        panel.scrollIntoView({behavior:'instant',block:'start'});
      }
    }, {once:true});
    retry.onclick = () => {
      if (!request || checking) return;
      result.textContent = 'Checking for updates…';
      retryAt = 0;
      refresh();
    };
    showRequest();
  }
  setInterval(refresh, interval);
  refresh();
})();
