import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const script=await readFile(new URL('../../ace-protocols.js',import.meta.url),'utf8');
const html=await readFile(new URL('../../admin.html',import.meta.url),'utf8');
function fixture({loaded=true,hidden=false,zero=false,now=Date.UTC(2026,11,28,15)}={}){
 const display={workspace:{hidden},studioInquiryCount:{textContent:loaded?(zero?'0':'2'):'—'},studioUpcomingCount:{textContent:loaded?(zero?'0':'1'):'—'},studioActiveCount:{textContent:loaded?(zero?'0':'3'):'—'},plannerNextSession:{querySelector:()=>loaded&&!zero?{textContent:'Dec 30, 1 PM CT'}:null},studioWeatherDate:{textContent:'Today · December 28'},studioWeatherCondition:{textContent:'Sunny'},studioWeatherClothing:{textContent:'Bring a jacket'},studioWeatherStatus:{textContent:'Using last saved forecast'},adminMusicStatus:{textContent:'Soundtrack paused'}};
 const tasks=[{title:'Edit gallery',due:'2026-12-27',category:'Business',done:false},{title:'Class assignment',due:'2026-12-28',category:'School',done:false},{title:'Finished task',due:'2026-12-28',category:'Personal',done:true},{title:'Charge batteries',due:'2026-12-29',category:'Business',done:false},{title:'Ash care',due:'2027-01-02',category:'Ash',done:false},{title:'Outside range',due:'2027-01-04',category:'Personal',done:false}];
 const snapshot=zero?[]:tasks;
 class Time extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const window={MonseDesktopWorkspace:{snapshot:()=>loaded?{tasks:snapshot}:null},MonseFinanceLocal:{briefing:()=>loaded?{due:zero?0:1,overdue:zero?0:2}:null},MonseWorkflow:{briefing:()=>loaded?{pending:zero?0:1,due:zero?0:2}:null},MonseNotifications:{unread:()=>loaded?(zero?0:2):null},MonseAceQuota:{message:()=> 'Cloudflare paused; Groq text stays available.'}};
 const context={window,document:{getElementById:id=>display[id]},Date:Time,Intl,fetch(){throw Error('Network not allowed');},localStorage:{setItem(){throw Error('Writes not allowed');}}};
 vm.runInNewContext(script,context);
 return {display,window,api:window.MonseAceProtocols,snapshot};
}
test('precise protocol aliases accept voice-style phrases and never intercept a general or edit request',()=>{
 const {api}=fixture();
 for(const q of ['ACE, initiate morning protocol','Activate the Studio protocol','Week ahead','Plan my week','End of day protocol','Creative protocol','System diagnostics','ACE, inicia el protocolo de la mañana','protocolo semanal','daily debrief'])assert.equal(api.matches(q),true,q);
 for(const q of ['Write me a morning protocol','Can you change morning protocol?','What is a creative protocol?','Send client a reminder','Open finances','How do I activate my API?','morning'])assert.equal(api.matches(q),false,q);
});
test('morning combines trusted current data and local-only priority review without changing the snapshot',()=>{
 const f=fixture(),before=JSON.stringify(f.snapshot),r=f.api.answer('Morning protocol');
 assert.match(r.text,/2 pending inquiries/);
 assert.match(r.text,/1 overdue dated task/);
 assert.match(r.text,/School 1/);
 assert.match(r.text,/Edit gallery/);
 assert.match(r.text,/next: Dec 30/i);
 assert.match(r.text,/saved forecast/);
 assert.match(r.text,/1 unpaid payment due today/);
 assert.equal(JSON.stringify(f.snapshot),before);
 assert.ok(r.actions.some(a=>a.href.includes('section=calendar')));
});
test('studio protocol prioritizes business tasks without falsely including school or private ledger',()=>{
 const {api}=fixture(),r=api.answer('Studio protocol');
 assert.match(r.text,/1 overdue business task/);
 assert.match(r.text,/Charge batteries/);
 assert.doesNotMatch(r.text,/Class assignment|overdue planned payment|Ash care/);
 assert.match(r.text,/3 active projects/);
 assert.match(r.text,/pending inquiry or deposit alone is not a confirmed session/);
});
test('week plan crosses year boundary and does not imply availability',()=>{
 const {api}=fixture(),r=api.answer('Week ahead');
 assert.match(r.text,/2026-12-28 through 2027-01-03/);
 assert.match(r.text,/2027-01-02 — Ash 1/);
 assert.doesNotMatch(r.text,/Outside range/);
 assert.match(r.text,/not a free-time forecast/);
});
test('end of day reports current dated completion status not actual event history',()=>{
 const {api}=fixture(),r=api.answer('End of day protocol');
 assert.match(r.text,/1 of 2 tasks dated today are marked complete/);
 assert.match(r.text,/not a timestamped history/);
 assert.match(r.text,/Tomorrow: 1 open dated task/);
 assert.match(r.text,/Charge batteries/);
});
test('unloaded records are unknown; loaded zero is accurately distinguished',()=>{
 const r=fixture({loaded:false}).api.answer('Morning protocol');
 assert.match(r.text,/Not confirmed:.*inquiries/);
 assert.match(r.text,/Missing records are not treated as zero/);
 assert.doesNotMatch(r.text,/No upcoming confirmed sessions/);
 const z=fixture({zero:true}).api.answer('Morning protocol');
 assert.match(z.text,/No urgent items in the loaded records/);
 assert.match(z.text,/No upcoming confirmed sessions/);
 assert.doesNotMatch(z.text,/Not confirmed:/);
});
test('sign-out prevents all protocol data access, creative route is allowlisted, diagnostics are observational',()=>{
 const f=fixture(),diag=f.api.answer('System diagnostics',{provider:'Groq active · live test passed'});
 assert.match(diag.text,/Groq active · live test passed/);
 assert.match(diag.text,/Soundtrack paused/);
 assert.match(diag.text,/does not scan links/);
 const creative=f.api.answer('Creative protocol');
 assert.match(creative.text,/existing tools/);
 assert.ok(creative.actions.every(x=>/^admin(?:-deliveries)?\.html(?:[?#][a-zA-Z0-9=?#-]+)?$/.test(x.href)));
 f.display.workspace.hidden=true;
 f.window.MonseDesktopWorkspace.snapshot=()=>{throw Error('Must not read data on sign-out');};
 assert.equal(f.api.answer('Morning protocol'),null);
 assert.equal(f.api.answer('System diagnostics'),null);
});
test('controls and versioned scripts are present once and load protocol module before ACE dialog controller',()=>{
 for(const phrase of ['Morning protocol','Studio protocol','Week ahead','End of day protocol','Creative protocol','System diagnostics']){
   assert.equal(html.split('data-ace-protocol="'+phrase+'"').length,2);
 }
 assert.ok(html.indexOf('src="ace-protocols.js')<html.indexOf('src="ace.js'));
 assert.equal(html.split('id="aceProtocols"').length,2);
});
