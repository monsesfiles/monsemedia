import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../ash-client-tools.js';

test('calendar converts valid US Central dates to UTC with DST', () => {
  assert.equal(tools.centralTime('2027-01-16','12:00'), Date.parse('2027-01-16T18:00:00Z'));
  assert.equal(tools.centralTime('2027-06-16','12:00'), Date.parse('2027-06-16T17:00:00Z'));
  for (const [day,time] of [['2027-02-29','12:00'],['2027-03-14','02:30'],['2027-11-07','01:30'],['2027-07-04','24:00'],['x','12:00']]) {
    assert.equal(tools.centralTime(day,time),null);
  }
});
test('calendar has bounded duration, generic title and proper timestamps', () => {
  const now=Date.parse('2026-12-28T13:27:00Z');
  const file=tools.calendar('2027-01-16','12:00',90,'es',now,'test-uid');
  assert.match(file,/DTSTAMP:20261228T132700Z\r\nDTSTART:20270116T180000Z\r\nDTEND:20270116T193000Z/);
  assert.match(file,/UID:test-uid@monsemedia\.pages\.dev/);
  assert.match(file,/SUMMARY:Sesión de Monse Media\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/);
  assert.doesNotMatch(file,/ATTENDEE|ORGANIZER|URL:/);
  assert.equal(tools.calendar('2027-01-16','12:00','', 'en',now),null);
  assert.equal(tools.calendar('2027-01-16','12:00',1441,'en',now),null);
});
test('downloadable shoot checklist preserves local selections in either language', () => {
  assert.match(tools.checklist('graduation',[0],'en'),/\[x\] Pack your cap/);
  assert.match(tools.checklist('graduation',[0],'es'),/\[x\] Lleva birrete/);
  assert.match(tools.checklist('graduation',[0],'es'),/\[ \] Lleva accesorios/);
  assert.equal(tools.checklist('constructor',[],'en'),null);
});

test('print crop calculates both orientations without pretending to resize an image', () => {
  const portrait=tools.crop(3000,4500,'4x6','portrait');
  assert.equal(portrait.percent,100);
  assert.equal(portrait.ppi,750);
  const print=tools.crop(4500,3000,'8x10','landscape');
  assert.equal(print.ppi,375);
  assert.ok(Math.abs(print.percent-83.3333333333)<0.00001);
  assert.equal(print.keptHeight,1);
  assert.equal(tools.crop(0,4500,'4x6','portrait'),null);
  assert.equal(tools.crop(3000,4500,'__proto__','portrait'),null);
});

test('USB estimates decimal capacities with headroom and no hardware or availability claims', () => {
  assert.deepEqual(tools.storage(10,'GB'),{need:12,capacity:16});
  assert.deepEqual(tools.storage(500,'MB'),{need:0.6,capacity:8});
  assert.deepEqual(tools.storage(3,'TB'),{need:3600,capacity:null});
  assert.equal(tools.storage(0,'GB'),null);
  assert.equal(tools.storage(-1,'GB'),null);
  assert.equal(tools.storage(14,'GiB'),null);
});

test('location comparison exports only deliberately entered labels and selected statuses', () => {
  const rows=[{name:'Park\nA',access:'yes',permissions:'no',shelter:'unknown',secret:'not exported'},
    {name:'',access:'yes'},{name:'Studio',shelter:'yes'},{name:'Over limit'}];
  const en=tools.locationNote(rows,'en');
  assert.match(en,/Park A\n- Parking & accessibility: Confirmed\n- Photography permission: Needs a plan\n- Weather backup: Not checked/);
  assert.match(tools.locationNote(rows,'es'),/Alternativa por clima: Confirmado/);
  assert.doesNotMatch(en,/secret|not exported|Over limit/);
  assert.equal(tools.locationNote([{name:'   '}],'es'),null);
});

test('shareable shoot notes use generic approved prep items and omit account data', () => {
  const note=tools.createDraft('prep',{category:'graduation',name:'Do not export',location:'111 Private St'},'en');
  assert.match(note,/Shareable shoot-prep note · Graduation/);
  assert.match(note,/Pack your cap, gown/);
  assert.doesNotMatch(note,/Do not export|111 Private St/);
  assert.equal(tools.createDraft('prep',{category:'__proto__'},'en'),null);
});
test('event run-of-show uses relative timestamps, bounded lengths, and localized labels',()=>{
  const note=tools.createDraft('event',{blocks:[20,70,20,10],date:'2027-03-15'},'es');
  assert.match(note,/\+00:00 – \+00:20  Preparación y registro/);
  assert.match(note,/\+00:20 – \+01:30  Cobertura principal/);
  assert.match(note,/\+01:50 – \+02:00  Cierre/);
  assert.doesNotMatch(note,/2027-03-15/);
  for(const blocks of [[0,60,15,5],[1,241,15,5],[1,60],[1,60,1.5,5],['',60,15,5]])assert.equal(tools.createDraft('event',{blocks},'en'),null);
});
test('creative brief exports blank generic prompts rather than personal form inputs',()=>{
  const brief=tools.createDraft('brief',{kind:'web',name:'Pat Sample'},'en');
  assert.match(brief,/Brand or website brief · Website design/);
  assert.match(brief,/Audience: \[/);
  assert.doesNotMatch(brief,/Pat Sample/);
  assert.equal(tools.createDraft('brief',{kind:'constructor'},'en'),null);
});
