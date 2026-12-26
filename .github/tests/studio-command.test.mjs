import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const root=new URL('../../',import.meta.url);
const script=await readFile(new URL('studio-command.js',root),'utf8');
const markup=await readFile(new URL('admin.html',root),'utf8');
class Element {
  constructor(){this.dataset={};this.attrs={};this.handlers={};this.textContent='';this.hidden=false;this.disabled=true;this.clicks=0;}
  getAttribute(name){return this.attrs[name]??null;}
  addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
  emit(name,detail){for(const fn of this.handlers[name]??[])fn({detail});}
  click(){this.clicks++;this.emit('click');}
}
function fixture(){
  const elements=Object.fromEntries(['workspace','aceBriefing','aceDialog','commandAceState','aceMic','aceStopSpeech','aceBriefingAudio','commandAceLaunch','aceLaunch'].map(id=>[id,new Element()]));
  const observers=[];
  vm.runInNewContext(script,{document:{getElementById:id=>elements[id]},MutationObserver:class{constructor(fn){observers.push(fn)}observe(){}}});
  return {elements,sync:()=>observers.forEach(fn=>fn())};
}
test('core opens the existing ACE dialog only in an authenticated workspace',()=>{
  const {elements:e}=fixture();e.commandAceLaunch.click();assert.equal(e.aceLaunch.clicks,1);
  e.workspace.hidden=true;e.commandAceLaunch.click();assert.equal(e.aceLaunch.clicks,1);
});
test('core reflects genuine existing voice and processing controls',()=>{
  const {elements:e,sync}=fixture();
  assert.equal(e.aceBriefing.dataset.aceState,'standby');
  e.aceMic.attrs['aria-pressed']='true';sync();assert.equal(e.aceBriefing.dataset.aceState,'listening');
  e.aceMic.attrs['aria-pressed']='false';e.aceBriefingAudio.textContent='ACE is speaking…';sync();assert.equal(e.aceBriefing.dataset.aceState,'speaking');
  e.aceBriefingAudio.textContent='';e.aceStopSpeech.disabled=false;sync();assert.equal(e.aceBriefing.dataset.aceState,'voice');
  e.aceStopSpeech.disabled=true;e.aceDialog.emit('ace:busy',{busy:true});assert.equal(e.aceBriefing.dataset.aceState,'processing');
  e.workspace.hidden=true;sync();assert.equal(e.aceBriefing.dataset.aceState,'standby');
});
test('briefing and metrics are unique and rendered in hidden private workspace',()=>{
  const ids=['aceBriefing','studioInquiryCount','studioUpcomingCount','studioActiveCount','studioGalleryCount','commandAceLaunch','commandInquiryRecords','commandUpcomingRecords','commandActiveRecords','commandGalleryRecords'];
  const start=markup.indexOf('id="workspace"');assert.match(markup.slice(start,start+110),/hidden/);
  for(const id of ids){assert.equal(markup.split('id="'+id+'"').length,2,id);assert.ok(markup.indexOf('id="'+id+'"')>start,id);}
});
