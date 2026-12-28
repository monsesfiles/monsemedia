import test from 'node:test';
import assert from 'node:assert/strict';
import C from '../../studio-captions.js';
test('normalizes times and preserves text while converting SRT and WebVTT',()=>{
 const cues=C.parse('1\r\n00:00:01,250 --> 00:00:03,000\r\nMonse Media\r\n\r\n2\r\n00:00:03,000 --> 00:00:05,040\r\nNext line');
 assert.deepEqual(cues,[{start:1250,end:3000,copy:'Monse Media'},{start:3000,end:5040,copy:'Next line'}]);
 const vtt=C.exportCaptions(cues,'vtt');
 assert.match(vtt,/^WEBVTT\n\n00:00:01\.250/);
 assert.deepEqual(C.parse(vtt),cues);
 assert.match(C.exportCaptions(cues,'srt'),/^1\n00:00:01,250/);
});
test('rejects invalid, overlapping, markup or untimed rows explicitly',()=>{
 assert.throws(()=>C.parse('00:99.000 --> 00:03.000\nInvalid'),/time/);
 assert.throws(()=>C.parse('00:00.000 --> 00:03.000\nA\n\n00:02.000 --> 00:05.000\nB'),/overlaps/);
 assert.throws(()=>C.parse('00:00.000 --> 00:03.000\n<script>'),/plain text/);
 assert.throws(()=>C.parse('Just a transcript'),/times/);
});
