// SPDX-License-Identifier: AGPL-3.0-or-later
import {dimensions, timecode, subtitles, gif, wave} from './tool-math.js';

const root = document.querySelector('[data-tool]');
const tool = root.dataset.tool;
const controls = [];
const make = (tag, value = '') => {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
};
const status = make('output');
status.setAttribute('aria-live', 'polite');
const result = make('div');
const action = make('button');
action.type = 'button';
action.className = 'button primary';
let busy = false;
let resultURL;
function reset() {
  if (resultURL) URL.revokeObjectURL(resultURL);
  resultURL = null;
  result.replaceChildren();
  result.hidden = true;
  status.textContent = '';
  status.removeAttribute('data-error');
}
function fail(error) {
  status.dataset.error = '';
  status.textContent = error.message || 'Unable to process this file. Choose a shorter local sample.';
}
function field(label, element) {
  const node = make('label', label);
  node.htmlFor = element.id = 'input-' + controls.length;
  node.append(element);
  root.append(node);
  controls.push(element);
  element.addEventListener('input', reset);
  return element;
}
function num(label, initial, min, max, step = 1) {
  const input = Object.assign(make('input'), {type:'number', value:initial, min, max, step, required:true});
  return field(label, input);
}
function list(label, choices) {
  const select = field(label, make('select'));
  for (const [value, name] of choices) select.add(new Option(name, value));
  return select;
}
function run(label, execute, live = false) {
  action.textContent = label;
  if (!live) root.append(action);
  root.append(status, result);
  reset();
  const go = async () => {
    if (busy) return;
    reset();
    if (!controls.every(el => el.checkValidity())) {
      if (live) fail(Error('Check the values above. Use a number within the allowed range.'));
      else controls.find(el => !el.checkValidity()).reportValidity();
      return;
    }
    busy = true;
    if (!live) {
      status.textContent = 'Preparing result…';
      result.hidden = false;
      result.setAttribute('aria-busy', 'true');
      result.setAttribute('data-preparing', '');
      action.disabled = true;
      for (const el of controls) el.disabled = true;
    }
    try { status.textContent = await execute(); }
    catch (e) { fail(e); }
    finally {
      busy = false;
      if (!live) {
        result.removeAttribute('aria-busy');
        result.removeAttribute('data-preparing');
        result.hidden = !result.childElementCount;
        action.disabled = false;
        for (const el of controls) el.disabled = false;
      }
    }
  };
  if (live) {
    for (const control of controls) control.addEventListener('input', go);
    go();
  } else action.onclick = go;
}
const fmt = n => n.toLocaleString('en', {maximumFractionDigits:3});
function save(blob, filename) {
  if (!blob.size) throw Error('No output was produced. Try a different source.');
  resultURL = URL.createObjectURL(blob);
  const link = make('a', 'Download ' + filename);
  link.href = resultURL;
  link.download = filename;
  if (/^(audio|video)\//.test(blob.type)) {
    const preview = make(blob.type.startsWith('video') ? 'video' : 'audio');
    preview.controls = preview.playsInline = true;
    preview.src = resultURL;
    preview.setAttribute('aria-label', 'Preview exported file');
    result.append(preview);
  }
  result.append(link);
  result.hidden = false;
}

if (tool === 'aspect-ratio-calculator') {
  const w = num('Source width (px)', 1920, 1, 65536);
  const h = num('Source height (px)', 1080, 1, 65536);
  const target = num('Target width (px)', 1280, 2, 65536, 2);
  run('', () => {
    const d = dimensions(+w.value, +h.value, +target.value);
    return d.ratio + ' · ' + target.value + ' × ' + d.even + ' px' +
      (d.height !== d.even ? '\nExact height ' + fmt(d.height) + ' px, rounded to an even number.' : '');
  }, true);
} else if (tool === 'video-file-size-calculator') {
  const seconds = num('Duration (seconds)', 60, .01, 864000, 'any');
  const video = num('Video bitrate (Mbps)', 8, .001, 1000000, 'any');
  const audio = num('Audio bitrate (kbps)', 128, 0, 1000000, 'any');
  run('', () => {
    const mb = (+video.value + audio.value / 1000) * seconds.value / 8;
    return (mb < .001 ? 'Under 0.001' : fmt(mb)) + ' MB' + (mb >= 1000 ? ' · ' + fmt(mb / 1000) + ' GB' : '') + ' estimated';
  }, true);
} else if (tool === 'timecode-calculator') {
  const tc = field('Frame number or HH:MM:SS:FF', Object.assign(make('input'), {value:'1800', maxLength:20}));
  const rate = list('Frames per second', [24,25,30,48,50,60,120].map(n => [n,n]));
  rate.value = 30;
  run('Calculate timecode', () => {
    const t = timecode(tc.value, +rate.value);
    return t.label + ' · frame ' + t.count + ' · ' + fmt(t.count / rate.value) + ' seconds';
  });
} else if (tool === 'script-length-counter') {
  const input = field('Script', Object.assign(make('textarea'), {rows:6, maxLength:200000}));
  const pace = num('Words per minute', 150, 1, 1000);
  run('', () => {
    const count = input.value.match(/\S+/gu)?.length ?? 0;
    const seconds = Math.ceil(count * 60 / pace.value);
    return count + (count === 1 ? ' word' : ' words') + ' · ' + Math.floor(seconds / 60) + ' min ' + seconds % 60 + ' sec';
  }, true);
} else if (tool === 'subtitle-converter') {
  const input = field('Subtitle text', Object.assign(make('textarea'), {rows:6, maxLength:1000000, required:true}));
  const format = list('Output', [['vtt','WebVTT (.vtt)'], ['srt','SubRip (.srt)']]);
  run('Convert subtitles', () => {
    const text = subtitles(input.value, format.value);
    const out = make('textarea');
    out.readOnly = true;
    out.value = text;
    out.rows = 4;
    out.setAttribute('aria-label', 'Converted subtitles');
    result.append(out);
    save(new Blob([text], {type:'text/plain;charset=utf-8'}), 'captions.' + format.value);
    return 'Converted ' + (text.match(/ --> /g) || []).length + ' cues';
  });
} else {
  setupMedia();
}

function waitFor(media, event, trigger, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(error, timeout);
    function done() {
      clearTimeout(timer);
      media.removeEventListener(event, done);
      media.removeEventListener('error', error);
      resolve();
    }
    function error() {
      reject(Error('Could not read this media. Try a local MP4 or WebM that plays in this browser.'));
      done();
    }
    media.addEventListener(event, done);
    media.addEventListener('error', error);
    try { trigger(); } catch { error(); }
  });
}
function scaled(video, edge) {
  const canvas = make('canvas');
  const factor = Math.min(1, edge / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = 2 * Math.max(1, Math.round(video.videoWidth * factor / 2));
  canvas.height = 2 * Math.max(1, Math.round(video.videoHeight * factor / 2));
  return canvas;
}
function setupMedia() {
  const info = tool === 'video-info', audio = tool === 'extract-audio', loop = tool === 'video-to-gif';
  const trim = tool === 'trim-video', compress = tool === 'compress-video';
  const formats = [
    ['video/mp4;codecs=avc1.42001f,mp4a.40.2','MP4 (H.264 and AAC)'],
    ['video/webm;codecs=vp8,opus','WebM (VP8 and Opus)'],
    ['video/mp4','MP4 (browser default)'], ['video/webm','WebM (browser default)']
  ].filter(([mime]) => window.MediaRecorder?.isTypeSupported?.(mime));
  if (audio && !window.OfflineAudioContext) {
    root.textContent = 'This browser cannot decode a WAV here. Try another browser or use the local command below.';
    return;
  }
  if (!info && !audio && !loop && (!formats.length || !HTMLCanvasElement.prototype.captureStream || !window.AudioContext)) {
    root.textContent = 'This browser cannot record video here. Try a current desktop browser or use CoreCut for Windows.';
    return;
  }
  const limit = audio ? 32 : 150;
  root.append(make('p', 'On this device only. Up to ' + limit + ' MB per file.' +
    (audio || (!info && !loop && !trim) ? ' Up to 60 seconds.' : trim ? ' Extract up to 60 seconds.' : '')));
  const file = field(audio ? 'Video or audio file' : 'Video file', Object.assign(make('input'),
    {type:'file', accept:audio ? 'video/*,audio/*' : 'video/*', required:true}));
  const original = make('video');
  original.controls = original.playsInline = true;
  original.setAttribute('aria-label', 'Source preview');
  original.hidden = true;
  root.append(original);
  const start = trim || loop ? num('Start (seconds)', 0, 0, 86400, 'any') : null;
  const end = trim ? num('End (seconds)', 10, .01, 86400, 'any') : null;
  const span = loop ? num('Length (seconds, 1–5)', 2, 1, 5) : null;
  const edge = compress ? list('Maximum long edge', [1280,960,720,480].map(n => [n,n + ' px'])) : null;
  const bitrate = compress ? num('Video bitrate (Mbps)', 1.5, .1, 30, 'any') : null;
  const format = !info && !loop && !audio ? list('Output format', formats) : null;
  let sourceURL;
  file.addEventListener('change', () => {
    original.pause();
    original.removeAttribute('src');
    original.hidden = true;
    original.removeAttribute('aria-busy');
    if (sourceURL) URL.revokeObjectURL(sourceURL);
    const selected = file.files[0];
    if (!selected) return;
    if (selected.size > limit * 1e6 || !selected.size) {
      file.value = '';
      fail(Error('Choose a nonempty file no larger than ' + limit + ' MB.'));
      return;
    }
    sourceURL = URL.createObjectURL(selected);
    original.preload = 'auto';
    original.setAttribute('aria-busy', 'true');
    original.onloadeddata = original.onerror = () => original.removeAttribute('aria-busy');
    original.src = sourceURL;
    original.hidden = false;
    original.onloadedmetadata = () => {
      if (trim && !busy && Number.isFinite(original.duration)) end.value = Math.min(original.duration, 10);
    };
  });
  const labels = {'compress-video':'Compress video','convert-video':'Convert video','trim-video':'Trim video',
    'video-to-gif':'Make GIF','video-info':'Read video details','extract-audio':'Extract WAV'};
  run(labels[tool], async () => {
    const selected = file.files[0];
    original.pause();
    const local = make('video');
    local.playsInline = true;
    local.muted = true;
    const audioContext = format ? new AudioContext() : null;
    if (format) {
      original.hidden = true;
      local.setAttribute('aria-label', 'Recording preview');
      original.after(local);
    }
    try {
      // Establish the recording audio clock before reading or seeking the
      // source. Switching audio backends after seeking can delay playback.
      let outputAudio;
      if (audioContext) {
        await audioContext.resume();
        outputAudio = audioContext.createMediaStreamDestination();
        audioContext.createMediaElementSource(local).connect(outputAudio);
        local.muted = false;
      }
      local.preload = 'auto';
      await waitFor(local, info || audio ? 'loadedmetadata' : 'loadeddata', () => {
        local.src = sourceURL;
        local.load();
      });
      const {videoWidth:w, videoHeight:h, duration} = local;
      if (!Number.isFinite(duration) || duration <= 0 || (!audio && (!w || !h))) {
        throw Error('No usable duration or picture found. Try another file.');
      }
      const from = start ? +start.value : 0;
      const to = trim ? +end.value : loop ? from + Number(span.value) : duration;
      if (info) return w + ' × ' + h + ' · ' + dimensions(w,h,w).ratio + ' · ' + fmt(duration) +
        ' seconds\n' + fmt(selected.size / 1e6) + ' MB · ' + fmt(selected.size * 8 / duration / 1000) +
        ' kbps total average\n' + (selected.type || 'Unknown file type');
      if (from >= to || to > duration + .001 || to - from > 60) {
        throw Error('Use a range inside the ' + fmt(duration) + '-second file, up to 60 seconds long.');
      }
      status.textContent = 'Keep this tab open and visible while processing.';
      let blob, ext;
      if (audio) {
        const decoder = new OfflineAudioContext(2, 1, 44100);
        let decoded;
        try { decoded = await decoder.decodeAudioData(await selected.arrayBuffer()); }
        catch { throw Error('No decodable sound track found. Try a short clip with AAC or a WAV file.'); }
        if (decoded.duration > 61) throw Error('Choose up to 60 seconds of audio.');
        blob = wave(decoded);
        ext = 'wav';
      } else if (loop) {
        const canvas = scaled(local,360);
        const encoder = gif(canvas.width,canvas.height);
        const ctx = canvas.getContext('2d', {willReadFrequently:true});
        for (let i = 0; i < (to - from) * 8; i++) {
          const target = from + i / 8;
          if (local.currentTime !== target) await waitFor(local,'seeked', () => {local.currentTime = target;});
          ctx.drawImage(local,0,0,canvas.width,canvas.height);
          encoder.add(ctx.getImageData(0,0,canvas.width,canvas.height).data,i);
        }
        blob = encoder.finish();
        ext = 'gif';
      } else {
        if (from) await waitFor(local,'seeked', () => {local.currentTime = from;});
        const canvas = scaled(local, edge ? Number(edge.value) : 1920);
        blob = await record(local,canvas,outputAudio,to,format.value,(bitrate ? +bitrate.value : 5)*1e6);
        ext = format.value.split(';')[0].split('/')[1];
        // A browser can deliver a nonempty audio-only blob when the video
        // encoder stalls. Do not offer it as a successful video download.
        const probe = make('video');
        probe.muted = probe.playsInline = true;
        const testURL = URL.createObjectURL(blob);
        try {
          await waitFor(probe, 'loadeddata', () => {probe.src = testURL;});
          if (!probe.videoWidth || !probe.videoHeight) {
            throw Error('The encoder produced no picture. Try a different output format or browser.');
          }
          if (Number.isFinite(probe.duration) && Math.abs(probe.duration - (to - from)) > .2) {
            throw Error('Recording drifted from the selected duration. Try again or use the local command below.');
          }
        } finally {
          probe.removeAttribute('src');
          probe.load();
          URL.revokeObjectURL(testURL);
        }
      }
      save(blob, 'corecut.' + ext);
      return 'Ready · ' + fmt(blob.size / 1e6) + ' MB from ' + fmt(selected.size / 1e6) + ' MB. Check the result before sharing.';
    } finally {
      local.pause();
      local.remove();
      original.hidden = false;
      local.removeAttribute('src');
      local.load();
      if (audioContext) await audioContext.close();
    }
  });
}

async function record(video, canvas, audio, end, mimeType, videoBitsPerSecond) {
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  stream.addTrack(audio.stream.getAudioTracks()[0]);
  let recorder;
  try {
    recorder = new MediaRecorder(stream, {mimeType,videoBitsPerSecond});
    const chunks = [];
    return await new Promise((resolve,reject) => {
      let clock, deadline, finished = false;
      const videoTrack = stream.getVideoTracks()[0];
      let failure = '';
      function stop() {
        if (finished) return;
        finished = true;
        if (!failure && (video.currentTime + .1 < end || document.hidden)) failure = 'Recording interrupted. Keep this tab visible and try again.';
        clearTimeout(deadline);
        clearInterval(clock);
        document.removeEventListener('visibilitychange', stop);
        video.pause();
        if (recorder.state !== 'inactive') recorder.stop();
        else reject(Error(failure || 'The clip was too short for this encoder. Try a longer range.'));
      }
      function draw() {
        ctx.drawImage(video,0,0,canvas.width,canvas.height);
        videoTrack.requestFrame?.();
        if (video.currentTime >= end || video.ended) stop();
      }
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => failure ? reject(Error(failure)) : resolve(new Blob(chunks, {type:mimeType}));
      recorder.onerror = () => { failure = 'Encoding failed. Try a different output format.'; stop(); };
      video.onended = stop;
      video.onerror = stop;
      document.addEventListener('visibilitychange', stop);
      deadline = setTimeout(stop, (end - video.currentTime + 10) * 1000);
      // Seeking may finish well before the decoder is ready to play.
      // Wait for playback so the recorder cannot insert a frozen lead-in.
      video.play().then(() => {
        if (finished) return;
        recorder.start();
        draw();
        if (!finished) clock = setInterval(draw, 1000 / 30);
      }).catch(() => {
        failure = 'Playback or recording could not start. Try another format.';
        stop();
      });
    });
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    for (const track of stream.getTracks()) track.stop();
  }
}
