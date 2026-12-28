// SPDX-License-Identifier: AGPL-3.0-or-later
export function dimensions(w, h, width) {
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const unit = gcd(w, h);
  const height = width * h / w;
  return { ratio: (w / unit) + ':' + (h / unit), height, even: Math.max(2, 2 * Math.round(height / 2)) };
}

export function timecode(input, fps) {
  const fields = input.trim().split(':');
  if (![1, 4].includes(fields.length) || fields.some(n => !/^\d{1,10}$/.test(n))) {
    throw Error('Use a frame count or HH:MM:SS:FF with four whole numbers.');
  }
  const [hours, minutes, seconds, frames] = fields.map(Number);
  if (minutes >= 60 || seconds >= 60 || frames >= fps) {
    throw Error('Minutes and seconds must be below 60. The frame field must be below ' + fps + '.');
  }
  const count = fields.length === 1 ? hours : ((hours * 60 + minutes) * 60 + seconds) * fps + frames;
  if (!Number.isSafeInteger(count) || count > 9999999999) throw Error('Choose a shorter time range.');
  const pad = n => String(Math.floor(n)).padStart(2, '0');
  return {count, label: [count / fps / 3600, count / fps / 60 % 60, count / fps % 60, count % fps].map(pad).join(':')};
}

export function subtitles(raw, format) {
  const source = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  const cues = source.replace(/^WEBVTT(?:[ \t].*)?\n+/, '').split(/\n[ \t]*\n+/);
  const stamp = /^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/;
  const vtt = format === 'vtt';
  return (vtt ? 'WEBVTT\n\n' : '') + cues.map((block, i) => {
    const lines = block.split('\n');
    if (!lines[0].includes('-->') && /^\d+$/.test(lines[0])) lines.shift();
    const times = lines.shift().trim().split(/[ \t]+-->[ \t]+/);
    const problem = () => Error('Check cue ' + (i + 1) + '. Use plain text and HH:MM:SS,mmm --> HH:MM:SS,mmm with increasing times.');
    if (times.length !== 2 || !lines.length || lines.some(t => t.includes('-->'))) throw problem();
    const stamps = times.map(t => {
      const match = t.match(stamp);
      if (!match) throw problem();
      const [, h, m, s, ms] = match.map(Number);
      return ((h * 60 + m) * 60 + s) * 1000 + ms;
    });
    if (stamps[1] <= stamps[0] || !Number.isSafeInteger(stamps[1])) throw problem();
    return (vtt ? '' : (i + 1) + '\n') + times.map(t => t.replace(/[,.]/, vtt ? '.' : ',')).join(' --> ') + '\n' + lines.join('\n');
  }).join('\n\n') + '\n';
}

export function wave(buffer) {
  const count = Math.min(buffer.numberOfChannels, 2);
  const channels = Array.from({length:count}, (_, n) => buffer.getChannelData(n));
  const size = buffer.length * count * 2;
  const view = new DataView(new ArrayBuffer(44 + size));
  const text = (offset, word) => [...word].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  const u32 = (offset, n) => view.setUint32(offset, n, true);
  const u16 = (offset, n) => view.setUint16(offset, n, true);
  text(0, 'RIFF'); u32(4, 36 + size); text(8, 'WAVEfmt '); u32(16, 16);
  u16(20, 1); u16(22, count); u32(24, buffer.sampleRate);
  u32(28, buffer.sampleRate * count * 2); u16(32, count * 2); u16(34, 16);
  text(36, 'data'); u32(40, size);
  let pos = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (const ch of channels) {
      view.setInt16(pos, Math.max(-32768, Math.min(32767, Math.round(ch[i] * 32768))), true);
      pos += 2;
    }
  }
  return new Blob([view], {type:'audio/wav'});
}

// Streaming GIF89a with a 3:3:2 palette. Start a new 9-bit LZW block
// before the code width changes. The frame and duration limits bound memory.
export function gif(w, h) {
  const blocks = [];
  const pair = n => [n & 255, n >> 8];
  const bytes = (...values) => blocks.push(Uint8Array.from(values));
  bytes(71,73,70,56,57,97,...pair(w),...pair(h),247,0,0);
  const palette = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    palette.set([Math.round((i >> 5) * 255 / 7), Math.round((i >> 2 & 7) * 255 / 7), (i & 3) * 85], i * 3);
  }
  blocks.push(palette);
  bytes(33,255,11,...new TextEncoder().encode('NETSCAPE2.0'),3,1,0,0,0);
  return {
    add(rgba, frame) {
      bytes(33,249,4,4,12 + frame % 2,0,0,0,44,0,0,0,0,...pair(w),...pair(h),0,8);
      const scratch = new Uint8Array(Math.ceil(w*h*1.2) + 16);
      let bits = 0, n = 0, size = 0;
      function emit(code) {
        bits |= code << n;
        n += 9;
        while (n >= 8) {
          scratch[size++] = bits & 255;
          n -= 8;
          bits >>>= 8;
        }
      }
      for (let i = 0; i < w*h; i++) {
        if (i % 250 === 0) emit(256);
        const j = i * 4;
        emit((rgba[j] & 224) | ((rgba[j + 1] & 224) >> 3) | (rgba[j + 2] >> 6));
      }
      emit(257);
      if (n) scratch[size++] = bits;
      for (let i = 0; i < size; i += 255) {
        bytes(Math.min(255, size - i));
        blocks.push(scratch.subarray(i, Math.min(size, i + 255)));
      }
      bytes(0);
    },
    finish() { bytes(59); return new Blob(blocks, {type:'image/gif'}); },
  };
}
