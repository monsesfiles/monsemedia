import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const html=read('admin.html');
test('overview starts with Today, preserves the calendar and tools, and moves health below the desktop',()=>{
 assert(html.indexOf('id="studioAttention"')<html.indexOf('id="studioDesktop"'));
 assert(html.indexOf('id="studioHealth"')>html.indexOf('id="studioDesktop"'));
 assert.match(html,/id="studioTodayAsk"/);
 assert.match(html,/aria-label="Studio calendar"/);
 assert.equal((html.match(/<section\b[^>]*data-desktop-widget=/g)||[]).length,12);
 assert.match(read('studio-ux-refinements.css'),/min-height:44px/);
});
test('unknown legacy records cannot be painted as an empty project list, and a next project action is shown',()=>{
 const code=read('admin.js');
 assert.match(code,/!box\|\|overviewStatus!=="ready"/);
 assert.match(code,/overviewStatus="unavailable"/);
 assert.match(code,/Check existing records connection/);
 assert.match(html,/id="studioCurrentProjectNext"/);
 assert.match(html,/data-studio-jump="studioProjects">Back to projects/);
});
test('gallery sharing is separated from destructive actions and recorded deadline is display-only',()=>{
 const gallery=read('admin-deliveries.html'),client=read('admin-clients.html'),delivery=read('delivery.js');
 const share=gallery.indexOf('id="publishInvite"'),danger=gallery.indexOf('<summary>Revoke, unpublish or delete</summary>');
 assert(share>=0&&danger>share&&gallery.indexOf('id="deleteDelivery"')>danger);
 assert.match(gallery,/id="studioGalleryDeadline"/);
 assert.match(delivery,/Date\.parse\(selected\.invite_expires_at\)/);
 assert.match(delivery,/Central time/);
 assert.match(gallery,/name="autoSend" checked/);
 assert.match(client,/href="client-records\.html">Client accounts &amp; records/);
});
test('private tool entry points change presentation without changing identifiers or taxonomy',()=>{
 assert(html.indexOf('id="ownerGPA"')<html.indexOf('id="academicDeadlineForm"'));
 assert.match(html,/What grade do I need\? \(estimate only\)/);
 assert.match(html,/Left after planned allocations<\/p><p id="financeRemainder0"/);
 assert.match(html,/id="studioAsh" data-ops-show="ash"/);
 assert.match(html,/<summary>Cat animation<\/summary><div class="studio-ash-walk"/);
 assert.match(read('portfolio-editor.html'),/Moves publish immediately/);
});
