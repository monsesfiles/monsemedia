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
