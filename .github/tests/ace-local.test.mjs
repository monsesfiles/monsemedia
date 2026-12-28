import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const script=await readFile(new URL('../../ace-local.js',import.meta.url),'utf8');
function fixture({saved=0,now=Date.UTC(2026,11,27,18),hidden=false}={}){
 const store=new Map([['monse-ace-natural-voice-reset-v1',String(saved)]]),events=[],timers=new Map();let n=0;
 const els={workspace:{hidden},aceCloudStatus:{},aceBriefingCloudStatus:{},aceBriefingTitle:{textContent:'Good afternoon, ma’am.'},aceBriefingText:{textContent:'You have 2 pending inquiries.'},studioInquiryCount:{textContent:'02'},studioActiveCount:{textContent:'—'},studioUpcomingCount:{textContent:'01'},planningBriefingSummary:{textContent:'One saved dated task.'},plannerTasks:{children:[1],querySelectorAll:()=>[{dataset:{complete:'false'},querySelector:()=>({value:'Charge camera batteries'})},{dataset:{complete:'true'},querySelector:()=>({value:'Done'})}]},plannerFields:{disabled:false},plannerNextSession:{querySelector:()=>({textContent:'Dec 28, 10 AM CT'})}};
 class Time extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const context={window:{addEventListener(){}},document:{getElementById:id=>els[id],addEventListener(){},dispatchEvent:e=>events.push(e.type)},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},Date:Time,Intl,Event:class{constructor(type){this.type=type;}},setTimeout:(fn,ms)=>{timers.set(++n,{fn,ms});return n;},clearTimeout:id=>timers.delete(id)};
 vm.runInNewContext(script,context);
 return {els,store,events,timers,quota:context.window.MonseAceQuota,local:context.window.MonseAceLocal,advance:ms=>{now+=ms;for(const [id,t] of [...timers])if(t.ms<=ms){timers.delete(id);t.fn();}}};
}
test('existing voice quota is shared by chat, resets at midnight UTC and clears automatically',()=>{
 const f=fixture({saved:Date.UTC(2026,11,28)});
 assert.match(f.quota.message(),/6:00 PM CST/);assert.equal(f.els.aceCloudStatus.hidden,false);
 f.advance(6*3600000+100);assert.equal(f.quota.resetAt(),0);assert.equal(f.els.aceCloudStatus.hidden,true);
 assert.equal(f.events.at(-1),'ace:quota-change');
});
test('quota uses daylight saving time and does not treat transient errors as daily limits',()=>{
 const f=fixture({now:Date.UTC(2026,6,1,18)});assert.equal(f.quota.isDailyLimit({code:'voice_rate_limit'}),false);
 assert.equal(f.quota.isDailyLimit({code:'ai_daily_limit'}),true);f.quota.remember();
 assert.match(f.quota.message(),/7:00 PM CDT/);
});
test('commands read current studio data without cloud AI, including pending tasks',()=>{
 const f=fixture();f.quota.remember();
 assert.equal(f.local.answer('ACE, how many pending inquiries do I have?'),'2 pending inquiries.');
 assert.match(f.local.answer('Studio briefing'),/Good afternoon/);
 assert.match(f.local.answer('Reminders'),/Charge camera batteries/);assert.doesNotMatch(f.local.answer('Reminders'),/Done/);
 assert.match(f.local.answer('Next session'),/Dec 28/);
 assert.match(f.local.answer('Active projects'),/not confirmed/);
 assert.equal(f.local.matches('Write a professional email about my inquiries'),false);
 f.els.workspace.hidden=true;assert.equal(f.local.answer('Reminders'),'');
});

const chatScript=await readFile(new URL('../../ace.js',import.meta.url),'utf8');
class Element {
 constructor(){this.children=[];this.handlers={};this.dataset={};this.hidden=false;this.open=false;this.value='';this.disabled=false;this.textContent='';}
 addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}
 dispatchEvent(e){return Promise.all((this.handlers[e.type]||[]).map(fn=>fn(e)));}
 querySelectorAll(){return [];}
 replaceChildren(...v){this.children=v;}
 append(...v){this.children.push(...v);}
 removeAttribute(){}
 focus(){this.focused=true;}
 showModal(){this.open=true;}
 close(){this.open=false;this.dispatchEvent({type:'close'});}
 requestSubmit(){return this.dispatchEvent({type:'submit',preventDefault(){}});}
}
function chatFixture({limited=true,groq=false,protocols=false}={}){
 const ids=['workspace','aceLaunch','aceDialog','acePrompt','aceStatus','aceFiles','aceForm','aceGenerate','aceReview','aceProposal','aceDiff','aceResult','aceSummary','aceReviewLink','aceSetup','aceMode','aceModeNote','aceConversation','aceEditOptions','acePhotos','acePhotoPreviews','acePhotoStatus','aceTone','aceClearPhotos','aceNewChat','acePhotoCount','aceChatTools','aceToneWrap','acePromptLabel','aceClose','aceAutoFiles','aceVoiceSettings','aceVoiceSelect','aceBriefingVoiceSettings','aceProviderStatus','aceTestGroq'];
 const el=Object.fromEntries(ids.map(id=>[id,new Element()]));el.aceMode.value='ask';
 const doc=new Element();doc.getElementById=id=>el[id];doc.createElement=()=>new Element();const command=new Element();command.dataset.aceLocal='Reminders';const protocol=new Element();protocol.dataset.aceProtocol='Morning protocol';doc.querySelectorAll=sel=>sel==='[data-ace-local]'?[command]:sel==='[data-ace-protocol]'?[protocol]:[];
 let reset=limited?1:0;const calls=[],replies=[];el.aceDialog.addEventListener('ace:reply',e=>replies.push(e.detail));
 const context={document:doc,window:{MonseAceQuota:{resetAt:()=>reset,message:()=> 'Quota paused',isDailyLimit:d=>d?.code==='ai_daily_limit',remember:()=>{reset=1;doc.dispatchEvent({type:'ace:quota-change'});return 'Quota paused';}},MonseAceLocal:{matches:q=>q==='Reminders',answer:()=> 'Charge the camera.'},MonseAPI:{deliveryClient:async()=>({auth:{getSession:async()=>({data:{session:{access_token:'test'}}})}})}},fetch:async(_url,opt)=>{const body=JSON.parse(opt.body);calls.push(body);return body.action==='status'?new Response(JSON.stringify({configured:{ai:true,github:true,groq,cloudflare:true},apiVersion:'groq-diagnostics-v2',files:[]})):body.action==='test_groq'?new Response(JSON.stringify({connected:true,provider:'groq',model:'openai/gpt-oss-120b'})):groq?new Response(JSON.stringify({answer:'Groq response',provider:'groq'})):new Response(JSON.stringify({code:'ai_daily_limit'}),{status:429});},MutationObserver:class{observe(){}},Event:class{constructor(type){this.type=type;}},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}}};
 if(protocols){context.window.MonseAceProtocols={matches:q=>q==='Morning protocol',answer:(_q,info)=>({text:'Private daily overview. '+info.provider,actions:[{label:'Calendar',href:'admin.html?section=calendar'}]})};context.window.MonseFinanceLocal={matches:q=>q==='Morning protocol',answer:()=>{throw Error('Local protocol must have priority');}};}
 vm.runInNewContext(chatScript,context);
 return {el,calls,replies,doc,command,protocol,reset:()=>{reset=0;doc.dispatchEvent({type:'ace:quota-change'});}};
}
test('dialog opens voice settings at quota, local commands submit immediately, and chat re-enables after reset',async()=>{
 const f=chatFixture();
 await f.el.aceBriefingVoiceSettings.dispatchEvent({type:'click'});
 assert.equal(f.el.aceVoiceSettings.open,true);assert.equal(f.el.aceVoiceSelect.focused,true);
 assert.equal(f.el.aceGenerate.disabled,true);
 await f.command.dispatchEvent({type:'click'});
 assert.deepEqual(f.calls.map(x=>x.action),['status']);
 assert.equal(f.replies[0].text,'Charge the camera.');assert.equal(f.replies[0].local,true);
 f.el.acePrompt.value='Tell me a story';await f.el.acePrompt.dispatchEvent({type:'input'});
 assert.equal(f.el.aceGenerate.disabled,true);f.reset();assert.equal(f.el.aceGenerate.disabled,false);
 await f.el.aceForm.requestSubmit();
 assert.deepEqual(f.calls.map(x=>x.action),['status','ask']);
 assert.equal(f.el.aceGenerate.disabled,true);assert.equal(f.el.acePrompt.value,'Tell me a story');
});

test('saved Cloudflare quota does not block Groq text chat and live provider is shown',async()=>{
 const f=chatFixture({groq:true});
 await f.el.aceLaunch.dispatchEvent({type:'click'});
 assert.match(f.el.aceProviderStatus.textContent,/configured/);
 assert.equal(f.el.aceTestGroq.disabled,false);
 await f.el.aceTestGroq.dispatchEvent({type:'click'});
 assert.match(f.el.aceProviderStatus.textContent,/live test passed/);
 f.el.acePrompt.value='Tell me a story';await f.el.acePrompt.dispatchEvent({type:'input'});
 assert.equal(f.el.aceGenerate.disabled,false);
 await f.el.aceForm.requestSubmit();
 assert.deepEqual(f.calls.map(x=>x.action),['status','test_groq','ask']);
 assert.match(f.el.aceProviderStatus.textContent,/confirmed response/);
 assert.equal(f.replies.at(-1).text,'Groq response');
});

test('protocol buttons use private local handling even during quota pause, and do not enter cloud history',async()=>{
 const f=chatFixture({groq:true,protocols:true});
 await f.el.aceLaunch.dispatchEvent({type:'click'});
 await f.el.aceTestGroq.dispatchEvent({type:'click'});
 await f.protocol.dispatchEvent({type:'click'});
 assert.deepEqual(f.calls.map(x=>x.action),['status','test_groq']);
 assert.equal(f.replies.at(-1).local,true);
 assert.match(f.replies.at(-1).text,/Private daily overview.*live test passed/);
 assert.match(f.el.aceStatus.textContent,/no cloud AI request/);
 const links=f.el.aceConversation.children.at(-1).children.at(-1);
 assert.equal(links.children[0].href,'admin.html?section=calendar');
 f.el.acePrompt.value='Tell me a story';await f.el.acePrompt.dispatchEvent({type:'input'});
 await f.el.aceForm.requestSubmit();
 assert.equal(f.calls.at(-1).action,'ask');
 assert.deepEqual(f.calls.at(-1).messages,[{role:'user',content:'Tell me a story'}]);
 f.el.workspace.hidden=true;
 await f.protocol.dispatchEvent({type:'click'});
 assert.equal(f.calls.length,3);
});
test('protocol button fails closed if its local module did not load',async()=>{
 const f=chatFixture({groq:true});
 await f.el.aceLaunch.dispatchEvent({type:'click'});
 await f.protocol.dispatchEvent({type:'click'});
 assert.equal(f.calls.length,1);
 assert.match(f.el.aceStatus.textContent,/Local protocols are not loaded/);
});
