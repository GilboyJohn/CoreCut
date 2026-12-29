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

  function apply(channel, version) {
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

  // Cache just a validated version and timestamp per channel. Never cache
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
    apply(channel, good[channel]?.version ?? pinned[channel]);
  }

  function promote(channel, releases) {
    const prefix = channel === 'windows' ? 'v' : 'touch-v';
    let next;
    for (const release of releases) {
      const tag = release?.tag_name;
      if (typeof tag !== 'string' || !tag.startsWith(prefix)) continue;
      const version = tag.slice(prefix.length);
      if (!pattern.test(version) || newer(next || current[channel], version)) continue;
      if (complete(release, channel, version)) next = version;
    }
    // An older/incomplete first page must neither regress nor extend the cache.
    if (!next) return;
    good[channel] = { version: next, at: Date.now() };
    try {
      localStorage.setItem('corecut.downloads.v1.' + channel, JSON.stringify(good[channel]));
    } catch { /* The current tab can still use the verified release. */ }
    apply(channel, next);
  }

  let checking = false, retryAt = 0;
  async function refresh() {
    if (document.hidden || checking || Date.now() < retryAt) return;
    checking = true;
    let timer;
    try {
      for (const channel of channels) restore(channel);
      const now = Date.now();
      retryAt = now + interval;
      if (channels.every(channel => good[channel] && now - good[channel].at < interval)) {
        retryAt = Math.min(...channels.map(channel => good[channel].at + interval));
        return;
      }
      const controller = new AbortController();
      if (!AbortSignal.timeout) timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(feed, {
        credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
        signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : controller.signal
      });
      if (!response.ok) return;
      const releases = await response.json();
      if (!Array.isArray(releases)) return;
      for (const channel of channels) promote(channel, releases);
    } catch { /* Keep the last complete pair or the embedded offline links. */ }
    finally {
      checking = false;
      clearTimeout(timer);
    }
  }

  for (const channel of channels) {
    const label = document.querySelector('[data-version="' + channel + '"]');
    pinned[channel] = current[channel] = label.textContent;
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  setInterval(refresh, interval);
  refresh();
})();
