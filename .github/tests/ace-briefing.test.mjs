import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const script=await readFile(new URL('../../ace-briefing.js',import.meta.url),'utf8');
class E {
 constructor(text=''){this.textContent=text;this.children=[];this.dataset={};this.handlers={};this.disabled=false;this.hidden=false;this.checked=false;this.attrs={};}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}
 dispatchEvent(event){for(const fn of this.handlers[event.type]||[])fn(event);}
 querySelector(selector){return this.map?.[selector]||null;}
 querySelectorAll(selector){return this.map?.[selector]||[];}
}
function fixture({hour=15,hidden=false,missing=false,previous=null,periods=false}={}){
 const ids=['workspace','aceBriefing','aceBriefingTitle','aceBriefingToggle','aceBriefingDetails','aceBriefingText','aceHearBriefing','aceStopBriefing','aceAutoBriefing','aceBriefingAudio','studioInquiryCount','studioUpcomingCount','studioActiveCount','studioGalleryCount','plannerTasks','plannerNextSession','plannerFields','plannerStatus'];
 if(periods)ids.push('aceBriefingPeriod','aceBriefingPeriodLabel');
 const els=Object.fromEntries(ids.map(id=>[id,new E()]));
 els.workspace.hidden=hidden;
 els.studioInquiryCount.textContent=missing?'—':'02';els.studioUpcomingCount.textContent='01';els.studioActiveCount.textContent='03';els.studioGalleryCount.textContent='04';
 const task=new E();task.dataset.complete='false';task.map={'input[type="text"]':{value:'Edit wedding photos'}};
 els.plannerTasks.children=[task];els.plannerTasks.map={'.studio-planner-task':[task]};els.plannerNextSession.map={small:{textContent:'Dec 24, 10 AM CT'}};
 const store=new Map(previous?[['monse-ace-briefing-counts-v1',JSON.stringify(previous)]]:[]);
 const doc=new E();doc.getElementById=id=>els[id];const speech=[];doc.addEventListener('ace:briefing-read',e=>speech.push(e.detail));
 const observers=[];let now=Date.UTC(2026,11,23,hour+6);
 class Time extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 let seq=0;const timers=new Map();const context={document:doc,window:{addEventListener(){},speechSynthesis:{},SpeechSynthesisUtterance:function(){},...(periods?{MonseDesktopWorkspace:{snapshot:()=>({tasks:[{category:'School',due:'2026-12-23'},{category:'Ash',due:'2026-12-27'},{category:'Business',due:'2026-12-31'},{category:'Personal',due:'2026-12-21'}],care:[],goals:[]})},MonseFinanceLocal:{briefing:()=>({completed:2,total:4,due:1,overdue:1})}}:{})},Date:Time,Intl,
 localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
 MutationObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(){}},
 Event:class{constructor(type){this.type=type;}},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},
 setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq;},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(script,context);
 return {els,store,speech,observers,advance:()=>{now+=9000;for(const [id,t] of [...timers]){timers.delete(id);if(t.ms===8100)t.fn();}}};
}
test('greets using Amarillo time and reads genuine counts and pending tasks once',()=>{
 const f=fixture({previous:{inquiries:1,sessions:1,active:3,galleries:4,tasks:1}});
 assert.equal(f.els.aceBriefingTitle.textContent,'Good afternoon, ma’am.');
 assert.equal(f.speech.length,1);assert.match(f.speech[0].text,/2 new pending inquiries/);
 assert.match(f.speech[0].text,/Edit wedding photos/);assert.match(f.speech[0].text,/pending inquiries up 1/);
 assert.doesNotMatch(f.store.get('monse-ace-briefing-counts-v1'),/wedding/);
 f.els.aceHearBriefing.dispatchEvent({type:'click'});assert.equal(f.speech.length,2);
});
test('does not speak signed-out data or invent counts when dashboard is unavailable',()=>{
 const hidden=fixture({hidden:true});assert.equal(hidden.speech.length,0);
 const partial=fixture({hour:23,missing:true});assert.equal(partial.speech.length,0);partial.advance();
 assert.equal(partial.speech.length,1);assert.match(partial.speech[0].text,/Good night, ma’am/);
 assert.match(partial.speech[0].text,/could not be confirmed/);assert.doesNotMatch(partial.speech[0].text,/no new pending inquiries/);
});
test('morning greeting is based on local Central time',()=>{const f=fixture({hour:8});assert.match(f.speech[0].text,/Good morning, ma’am/);});

test('briefing opens collapsed by default and toggling does not affect audible briefing',()=>{
 const f=fixture();
 assert.equal(f.els.aceBriefingDetails.hidden,true);assert.equal(f.els.aceBriefingToggle.attrs['aria-expanded'],'false');
 assert.equal(f.speech.length,1);
 f.els.aceBriefingToggle.dispatchEvent({type:'click'});
 assert.equal(f.els.aceBriefingDetails.hidden,false);assert.equal(f.els.aceBriefingToggle.attrs['aria-expanded'],'true');assert.equal(f.speech.length,1);
 f.els.aceBriefingToggle.dispatchEvent({type:'click'});assert.equal(f.els.aceBriefingDetails.hidden,true);
 assert.equal(f.store.get('monse-ace-briefing-expanded-v1'),'off');
});

test('scope updates date-filtered private counts and finance ledger without transmitting amounts',()=>{
 const f=fixture({periods:true});
 assert.match(f.els.aceBriefingText.textContent,/1 task due today; 1 task overdue/);
 f.els.aceBriefingPeriod.value='weekly';f.els.aceBriefingPeriod.dispatchEvent({type:'change'});
 assert.match(f.els.aceBriefingText.textContent,/2 tasks due in the next seven days/);
 assert.match(f.els.aceBriefingText.textContent,/School: 1, Ash: 1/);
 f.els.aceBriefingPeriod.value='monthly';f.els.aceBriefingPeriod.dispatchEvent({type:'change'});
 assert.match(f.els.aceBriefingText.textContent,/3 tasks due by month end/);
 assert.match(f.els.aceBriefingText.textContent,/2 of 4 planned payments marked complete/);
 assert.equal(f.els.aceBriefingPeriodLabel.textContent,'MONTHLY BRIEFING');
 assert.equal(f.speech.length,1);
});
