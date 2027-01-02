import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
const html = readFileSync(new URL('../../contact.html', import.meta.url),'utf8');
const calculator = html.slice(html.indexOf('    const serviceCatalog ='),html.indexOf('    function init() {',html.indexOf('    const serviceCatalog =')));
const {startingEstimate, priceAddons, quoteText} = runInNewContext(calculator+'\n({startingEstimate,priceAddons,quoteText})');
const inquiry = {service:'photography',category:'Graduation',hours:'2',people:'3',extras:['Additional locations','USB delivery','Printed photos'],locations:{total:3},usb:{capacity:'64',type:'dual'},prints:{'4x6':10},delivery:'standard',privateProject:false};
test('Three stages are explicit, with submit hidden until review', () => {
  for (const step of ['one','two','three']) assert.match(html,new RegExp('id="mq-step-'+step+'"'));
  assert.doesNotMatch(html,/id="mq-step-four"/);
  assert.match(html,/submit\.hidden = quote && !review/);
  assert.match(html,/if \(stage < 3\) \{\s*event\.preventDefault\(\);\s*event\.stopImmediatePropagation\(\)/);
  assert.match(html,/if \(stage === 2\) \{[\s\S]{0,300}!validatePrintRows\(\)/);
});
test('Existing pricing and all selected extras remain in total', () => {
  assert.equal(startingEstimate('photography','2','Graduation'),200);
  assert.equal(startingEstimate('photography','2','Commercial / Business'),300);
  assert.equal(startingEstimate('videography','2','Wedding'),300);
  assert.equal(startingEstimate('web-design','1','Portfolio'),500);
  assert.equal(priceAddons(inquiry).price,101.8);
  assert.match(quoteText(inquiry),/Estimated starting price: \$301\.80\+/);
});
test('Month-only preference is explicitly approximate, not a fake booking date', () => {
  const text=quoteText({...inquiry,dateMode:'month',preferredMonth:'2027-03',date:''});
  assert.match(text,/Preferred month: 2027-03 \(approximate; date to be confirmed\)/);
  assert.doesNotMatch(text,/Preferred date:/);
  assert.match(quoteText({...inquiry,dateMode:'exact',date:'2027-03-20'}),/Preferred date: 2027-03-20/);
  assert.match(quoteText({...inquiry,dateMode:'flexible'}),/Flexible \/ not yet decided/);
  assert.match(html,/id\("mq-date"\)\.disabled = !quote \|\| dateMode !== "exact"/);
});
test('The same Formspree submission and booking script remain', () => {
  assert.match(html,/action="https:\/\/formspree\.io\/f\//);
  assert.match(html,/src="booking\.js\?/);
  assert.match(html,/id="mq-message-payload" name="message"/);
});

test('Hero routes to one form, and optional extras and price dock stay separate from submission', () => {
  assert.match(html,/href="#contact" data-contact-mode="quote"/);
  assert.match(html,/href="#contact" data-contact-mode="message"/);
  assert.equal((html.match(/id="inquiry-form"/g)||[]).length,1);
  assert.match(html,/<details id="mq-extras-toggle" class="mq-extras-toggle">/);
  assert.match(html,/<button type="button" class="mq-dock-next"/);
  assert.match(html,/images\/Monse_montes6\.jpg/);
  assert.doesNotMatch(html,/id="contact-story-track"|src="contact-carousel\.js/);
  assert.ok(html.indexOf('id="contact-story-process"')>html.indexOf('id="inquiry-form"'));
});
