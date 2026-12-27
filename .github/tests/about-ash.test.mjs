import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('About uses the original small studio shortcut with Ash’s walking sprite',()=>{
 const html=read('about.html'),css=read('about.css');
 assert.match(html,/<section class="monse-bear-strip monse-ash-strip"\s+aria-label="Studio access">/);
 assert.match(html,/<a class="monse-bear-mover monse-ash-mover" href="admin.html" aria-label="Open admin page">/);
 assert.match(html,/src="images\/ash-about-walk.webp"/);
 assert.doesNotMatch(html,/class="monse-bear-art"/);
 assert.match(css,/\.monse-bear-strip\s*\{[^}]*height: 32px/);
 assert.match(css,/\.monse-bear-mover\s*\{[^}]*width: 0\.25in/);
 assert.match(css,/monseAshCross 15s linear infinite/);
 assert.match(css,/monseAshSteps 1\.2s steps\(12, end\) infinite/);
 assert.match(css,/\.monse-bear-mover,\s*\.monse-ash-art\s*\{\s*animation: none !important/);
 assert.match(css,/\.monse-bear-mover:focus-visible \.monse-ash-art \{ animation-play-state: paused; \}/);
 const asset=readFileSync(new URL('../../images/ash-about-walk.webp',import.meta.url));
 assert.equal(asset.toString('ascii',0,4),'RIFF');assert.equal(asset.toString('ascii',8,12),'WEBP');
});
