import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import core from '../../studio-desktop-core.js';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('desktop preferences normalize invalid values without losing new widgets',()=>{
 const p=core.normalize({theme:'unknown',order:['music','music','bad','ace'],widths:{music:8,ace:99},hidden:['ash','folders','bad','ash'],focus:true,privateValue:'do not store'});
 assert.equal(p.theme,'ivory');assert.deepEqual(p.order.slice(0,2),['music','ace']);assert.equal(new Set(p.order).size,core.keys.length);assert.equal(p.widths.music,8);assert.equal(p.widths.ace,5);assert.deepEqual(p.hidden,['ash']);assert.equal(p.focus,true);assert.equal('privateValue' in p,false);
});
test('widget ordering is stable and recoverable',()=>{
 const p=core.normalize(null);const moved=core.move(p.order,'music','folders',true);assert.equal(moved[0],'music');assert.equal(moved.length,p.order.length);assert.deepEqual(core.shift(moved,'music',-1),moved);assert.equal(core.shift(moved,'music',1)[1],'music');assert.equal(core.normalize({order:[]}).order.length,12);
});
test('new widgets, walking companion and old authenticated controls remain unique',()=>{
 const html=read('admin.html'),start=html.indexOf('id="workspace"');
 assert.match(html.slice(start,start+110),/hidden/);
 for(const id of ['studioDesktop','studioAshWalker','studioAshMotion','desktopAshImage','aceBriefing','adminEntranceAudio','adminMusicToggle','studioWeather','ownerPlanSave','plannerDays','desktopTaskStatus','studioInquiryCount','studioUpcomingCount','studioActiveCount','studioGalleryCount']){
   assert.equal(html.split('id="'+id+'"').length,2,id);assert.ok(html.indexOf('id="'+id+'"')>start,id);
 }
 assert.equal((html.match(/<section\b[^>]*data-desktop-widget=/g)||[]).length,12);assert.doesNotMatch(html,/AAEB28E4|data:image\/(?:webp|gif);base64/);
});
test('new private asset access checks owner and studio-admin membership and does not persist image bytes',()=>{
 const js=read('studio-desktop.js'),schema=read('database/studio-desktop-images.sql');
 assert.match(schema,/enable row level security/);assert.match(schema,/owner_id=\(select auth.uid\(\)\)/);assert.match(schema,/revoke all.*anon,authenticated/);
 assert.match(js,/studio_admins/);assert.match(js,/fetch\('\/api\/studio-desktop-images'/);assert.doesNotMatch(js,/from\('studio_desktop_images'\)/);
 const edge=read('cloudflare/studio-desktop-images.js');assert.match(edge,/await authorize\(e,r\)/);assert.match(edge,/SHA-256/);assert.match(edge,/no-store, private/);
 assert.match(js,/URL.revokeObjectURL/);assert.match(js,/localStorage.setItem\(key,JSON.stringify\(prefs\)\)/);
});
test('photorealistic petal texture is used with motion accessibility',()=>{
 const page=read('index.html');assert.match(page,/images\/realistic-rose-petal.webp/);assert.match(page,/hero-petal-fall/);assert.match(page,/hero-petal-tumble/);assert.match(page,/prefers-reduced-motion:reduce/);
 const css=read('studio-desktop.css');assert.match(css,/ash-walk-steps 1.2s steps\(12,end\)/);assert.match(css,/animation-play-state:paused/);assert.match(css,/prefers-reduced-motion:reduce/);
});

test('Ash crosses the viewport outside the studio card without blocking navigation',()=>{
 const html=read('admin.html'),css=read('studio-desktop.css'),js=read('studio-desktop.js');
 assert.equal(html.split('id="studioAshOverlay"').length,2);
 assert.match(html,/<\/main>\s*<!--[^>]*-->\s*<div id="studioAshOverlay" aria-hidden="true" hidden><div id="studioAshMotion">/);
 assert.doesNotMatch(html,/studio-ash-walk-track/);
 assert.match(css,/#studioAshOverlay\{[^}]*position:fixed;[^}]*pointer-events:none/);
 assert.match(css,/#studioAshOverlay\[hidden\][^}]*display:none!important/);
 assert.match(css,/translateX\(calc\(100vw \+ 20px\)\)/);
 assert.match(css,/#studioAshOverlay\[data-paused=true\][^}]*animation-play-state:paused/);
 assert.match(js,/overlay.hidden=w.hidden\|\|w.dataset.opsSection!=='ash'\|\|walk.hidden/);
 assert.match(js,/footer\?\.getBoundingClientRect\(\)\.height/);
});

