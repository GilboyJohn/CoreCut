// Run with Node.js 24 or later. Only synthetic inputs are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {dimensions, timecode, subtitles, gif, wave} from '../website/tool-math.js';

test('aspect ratio preserves the portrait axis and rounds to even pixels', () => {
  assert.deepEqual(dimensions(1920,1080,1280), {ratio:'16:9',height:720,even:720});
  assert.equal(dimensions(1080,1920,720).even,1280);
  assert.equal(dimensions(3,2,100).even,66);
});

test('integer timecodes round trip across second and minute boundaries', () => {
  for (const fps of [24,25,30,48,50,60,120]) {
    for (const count of [0,1,fps-1,fps*60,fps*3600-1,99999999]) {
      const display = timecode(String(count),fps).label;
      assert.equal(timecode(display,fps).count,count);
    }
  }
  for (const value of ['-1','1.5','00:60:00:00','00:00:00:30','foo','']) {
    assert.throws(()=>timecode(value,30));
  }
});

test('plain timed text with multiple lines keeps Unicode and commas', () => {
  const source='1\n00:00:00,005 --> 00:00:02,205\nOne, two\n你好\n\n2\n00:00:03,005 --> 00:00:04,000\nThree\n';
  const converted=subtitles('\uFEFF'+source.replaceAll('\n','\r\n'),'vtt');
  assert.ok(converted.startsWith('WEBVTT\n\n00:00:00.005 --> 00:00:02.205'));
  assert.equal(subtitles(converted,'srt'),source);
  for (const raw of ['','WEBVTT','00:00:02.000 --> 00:00:01.000\nOops','1\n00:00:00,500 --> 00:00:02,000']) {
    assert.throws(()=>subtitles(raw,'vtt'));
  }
});

test('WAV encodes signed interleaved samples with hard clipping', async () => {
  const blob=wave({numberOfChannels:2,length:2,sampleRate:44100,getChannelData:i=>i?[1,0]:[-1,0.5]});
  const view=new DataView(await blob.arrayBuffer());
  assert.equal(view.byteLength,52);
  assert.deepEqual([44,46,48,50].map(k=>view.getInt16(k,true)),[-32768,32767,16384,0]);
});

test('GIF includes a header, loop descriptor and a trailer', async () => {
  const animation=gif(20,20);
  animation.add(new Uint8Array(20*20*4),0);
  const bytes=Buffer.from(await animation.finish().arrayBuffer());
  assert.equal(bytes.toString('ascii',0,6),'GIF89a');
  assert.ok(bytes.includes('NETSCAPE2.0'));
  assert.equal(bytes.at(-1),59);
});
