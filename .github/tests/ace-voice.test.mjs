import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const localScript=await readFile(new URL('../../ace-local.js',import.meta.url),'utf8');
const sharedVoice=await readFile(new URL('../../ash-device-voice.js',import.meta.url),'utf8');
const script=await readFile(new URL('../../ace-voice.js',import.meta.url),'utf8');
class Element {
 constructor(){this.handlers={};this.dataset={};this.attrs={};this.children=[];this.disabled=false;this.value='';this.checked=false;this.open=true;this.hidden=false;this.submits=0;}
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
 dispatchEvent(event){for(const fn of this.handlers[event.type]||[])fn(event);}
 setAttribute(k,v){this.attrs[k]=v;}
 replaceChildren(...children){this.children=children;}
 append(el){this.children.push(el);}
 requestSubmit(){this.submits++;}
}
function fixture({deviceVoices=null,natural=false,cloud=false,cloudFailure=false,cloudErrorCode=null,legacy=false,requestDelay=0,blockFirstPlay=false,webAudio=false,stored=null,serverEnabled=cloud,cloudErrorStatus=503,paused=false,studioOnly=false}={}){
 const ids=['aceDialog','workspace','aceMic','aceMicLabel','aceSpeakReplies','aceVoiceSelect','aceVoiceTest','aceReplay','aceStopSpeech','aceVoiceAvailability','aceVoiceStatus','acePrompt','aceForm','aceGenerate','aceNaturalVoice','aceBriefingNatural','aceBriefingVoiceAvailability','aceGroqVoice','aceVoiceRefresh','aceDeviceVoiceLabel','aceVoiceSettings'];
 const el=Object.fromEntries(ids.filter(id=>!studioOnly||!['aceNaturalVoice','aceBriefingNatural','aceGroqVoice'].includes(id)).map(id=>[id,new Element()]));
 const store=stored||new Map(natural?[['monse-ace-groq-voice-consent-v1','on']]:legacy?[['monse-ace-natural-voice-v1','on'],['monse-ace-natural-voice-reset-v1','9999999999999']]:[]);const spoken=[],audio=[],requests=[],sources=[],contexts=[];let plays=0;
 const voices=deviceVoices||[{name:'Serena',lang:'en-GB',voiceURI:'serena',localService:true},{name:'Daniel',lang:'en-GB',voiceURI:'daniel',localService:true},{name:'Samantha',lang:'en-US',voiceURI:'sam'}];
 let current;let cancelled=0;
 class Recognition{constructor(){current=this;}start(){this.started=true;}stop(){this.onend?.();}abort(){this.aborted=true;this.onend?.();}}
 class Utterance{constructor(text){this.text=text;}}
 const voiceEvents={}; const synth={paused,resume(){this.paused=false;},getVoices:()=>voices,speak:u=>spoken.push(u),cancel:()=>cancelled++,addEventListener(type,fn){voiceEvents[type]=fn;}};
 const doc=new Element();doc.getElementById=id=>el[id];doc.createElement=()=>new Element();
 class Audio {constructor(){audio.push(this);}async play(){if(blockFirstPlay&&++plays===1)throw Error('NotAllowedError');this.onplaying?.();}pause(){this.paused=true;}}
 class AudioContext {constructor(){contexts.push(this);this.state='suspended';this.destination={};}resume(){this.state='running';this.resumed=true;return Promise.resolve();}async decodeAudioData(){return {duration:1};}createBufferSource(){const node={connect(){},disconnect(){},start(){this.started=true;},stop(){this.stopped=true;}};sources.push(node);return node;}}
 const cloudAPI=cloud?{MonseStudioAuth:{headers:async()=>({Authorization:'Bearer mock-token'})},Audio,...(webAudio?{AudioContext}:{}),AbortController,URL:{createObjectURL:()=> 'blob:mock',revokeObjectURL(){}},MonseAPI:{deliveryClient:async()=>({auth:{getSession:async()=>({data:{session:{access_token:'test.session'}}})}})}}:{};
 const timers=new Map();let timerSeq=0;
 const windowEvents={}; const context={Date,Intl,setTimeout:(fn,ms)=>{timers.set(++timerSeq,{fn,ms});return timerSeq;},clearTimeout:id=>timers.delete(id),window:{addEventListener(type,fn){windowEvents[type]=fn;},SpeechRecognition:Recognition,speechSynthesis:synth,SpeechSynthesisUtterance:Utterance,...cloudAPI},fetch:async(url,opt)=>{requests.push({url,body:JSON.parse(opt.body),signal:opt.signal});if(requestDelay)await new Promise(r=>setTimeout(r,requestDelay));return cloudErrorCode?new Response(JSON.stringify({code:cloudErrorCode}),{status:cloudErrorStatus,headers:{'Content-Type':'application/json'}}):new Response(new Uint8Array([1,2,3]),{status:cloudFailure?503:200,headers:{'Content-Type':'audio/wav'}});},document:doc,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},Event:class Event{constructor(type){this.type=type;}}};
 vm.runInNewContext(localScript,context);
 vm.runInNewContext(sharedVoice,context);
 vm.runInNewContext(script,context);
 el.aceDialog.dispatchEvent({type:'ace:speech-config',detail:{enabled:serverEnabled}});
 return {el,store,document:doc,spoken,audio,requests,sources,contexts,timers,voices,synth,voiceEvents,windowEvents,current:()=>current,cancelled:()=>cancelled};
}
test('preview prefers a recognised British male device voice',()=>{
 const f=fixture();f.el.aceVoiceTest.dispatchEvent({type:'click'});
 assert.equal(f.spoken.length,1);assert.equal(f.spoken[0].lang,'en-GB');assert.equal(f.spoken[0].voice.name,'Daniel');
});
test('microphone sends final transcript, speaks reply, and stops on logout',()=>{
 const f=fixture();f.el.aceMic.dispatchEvent({type:'click'});assert.equal(f.current().started,true);
 const result=[{transcript:'Make the hero smaller'}];result.isFinal=true;
 f.current().onresult({results:[result]});f.current().onend();
 assert.equal(f.el.acePrompt.value,'Make the hero smaller');assert.equal(f.el.aceForm.submits,1);
 f.el.aceDialog.dispatchEvent({type:'ace:reply',detail:{text:'Your preview is ready.'}});
 assert.equal(f.spoken[0].text,'Your preview is ready.');
 f.el.aceDialog.dispatchEvent({type:'ace:signout'});assert.equal(f.cancelled(),1);assert.equal(f.el.aceReplay.disabled,true);
});
test('stops microphone without sending partial text when the dialog closes',()=>{
 const f=fixture();f.el.aceMic.dispatchEvent({type:'click'});
 const result=[{transcript:'Unfinished request'}];result.isFinal=false;
 f.current().onresult({results:[result]});
 f.el.aceDialog.open=false;f.el.aceDialog.dispatchEvent({type:'close'});
 assert.equal(f.current().aborted,true);assert.equal(f.el.aceForm.submits,0);
});

test('private spoken briefing works while ACE chat is closed and stops on demand',()=>{
 const f=fixture();f.el.aceDialog.open=false;const states=[];
 f.document.dispatchEvent({type:'ace:briefing-read',detail:{text:'Good afternoon, ma’am. You have two new inquiries.',report:s=>states.push(s)}});
 assert.equal(f.spoken.length,1);assert.equal(f.spoken[0].voice.name,'Daniel');assert.match(f.spoken[0].text,/Good afternoon/);
 f.spoken[0].onstart();assert.deepEqual(states,['playing']);
 f.document.dispatchEvent({type:'ace:briefing-stop'});assert.deepEqual(states,['playing','stopped']);assert.equal(f.cancelled(),1);
 f.el.workspace.hidden=true;f.document.dispatchEvent({type:'ace:briefing-read',detail:{text:'Private information',report:s=>states.push(s)}});assert.equal(f.spoken.length,1);
});

test('never substitutes a female or unknown British voice automatically',()=>{
 const f=fixture({deviceVoices:[{name:'Serena',lang:'en-GB',voiceURI:'serena',localService:true}]});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(f.spoken.length,0);
 assert.match(f.el.aceVoiceAvailability.textContent,/No recognised British male/);
});
test('prefers enhanced male voice above compact male voice',()=>{
 const f=fixture({deviceVoices:[{name:'Daniel',lang:'en-GB',voiceURI:'daniel',localService:true},{name:'Oliver (Enhanced)',lang:'en-GB',voiceURI:'oliver',localService:true}]});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(f.spoken[0].voice.name,'Oliver (Enhanced)');
 assert.equal(f.spoken[0].pitch,1);
});
test('opt-in natural speech requests audio and replays cached audio without a second request',async()=>{
 const f=fixture({natural:true,cloud:true});f.el.aceVoiceTest.dispatchEvent({type:'click'});
 await new Promise(r=>setTimeout(r,20));
 assert.equal(f.requests.length,1);assert.equal(f.requests[0].body.action,'speak_groq');assert.equal(f.requests[0].body.consent,true);assert.equal(f.requests[0].body.voice,'hannah');assert.equal(f.spoken.length,0);assert.equal(f.audio.length,1);
 f.audio[0].onended();f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,10));assert.equal(f.requests.length,1);
});
test('natural speech failure uses only recognised British male device voice',async()=>{
 const f=fixture({natural:true,cloud:true,cloudFailure:true});f.el.aceVoiceTest.dispatchEvent({type:'click'});
 await new Promise(r=>setTimeout(r,20));assert.equal(f.requests.length,1);assert.equal(f.spoken[0].voice.name,'Daniel');
});

test('briefing distinguishes a provider failure from a missing binding without using a female fallback',async()=>{
 const f=fixture({natural:true,cloud:true,cloudErrorCode:'voice_provider_unavailable',deviceVoices:[{name:'Serena',lang:'en-GB',voiceURI:'serena',localService:true}]});
 f.el.aceDialog.open=false;const states=[];
 f.document.dispatchEvent({type:'ace:briefing-read',detail:{text:'Good afternoon, ma’am.',report:(state,reason)=>states.push({state,reason})}});
 await new Promise(r=>setTimeout(r,20));
 assert.equal(f.spoken.length,0);assert.equal(states[0].state,'cloud_unavailable');assert.match(states[0].reason,/Groq voice could not complete/);
});

test('repeated manual tap while automatic briefing prepares does not cancel or duplicate a voice request',async()=>{
 const f=fixture({natural:true,cloud:true,requestDelay:30});f.el.aceDialog.open=false;
 const statuses=[];const detail={text:'Good afternoon, ma’am.',report:s=>statuses.push(s)};
 f.document.dispatchEvent({type:'ace:briefing-read',detail:{...detail,automatic:true}});
 await new Promise(r=>setTimeout(r,5));
 f.document.dispatchEvent({type:'ace:briefing-read',detail:{...detail,automatic:false}});
 await new Promise(r=>setTimeout(r,50));
 assert.equal(f.requests.length,1);assert.equal(f.requests[0].signal.aborted,false);assert.ok(statuses.includes('playing'));
});
test('Safari-style autoplay rejection retains audio for the next manual tap',async()=>{
 const f=fixture({natural:true,cloud:true,blockFirstPlay:true});f.el.aceDialog.open=false;
 const states=[];const detail={text:'Good afternoon, ma’am.',report:s=>states.push(s)};
 f.document.dispatchEvent({type:'ace:briefing-read',detail:{...detail,automatic:true}});
 await new Promise(r=>setTimeout(r,20));assert.ok(states.includes('ready'));
 f.document.dispatchEvent({type:'ace:briefing-read',detail:{...detail,automatic:false}});
 await new Promise(r=>setTimeout(r,20));assert.equal(f.requests.length,1);assert.ok(states.includes('playing'));
});
test('manual tap immediately resumes an AudioContext, then plays returned audio buffer',async()=>{
 const f=fixture({natural:true,cloud:true,webAudio:true,requestDelay:15});f.el.aceDialog.open=false;
 const states=[];f.document.dispatchEvent({type:'ace:briefing-read',detail:{text:'Good afternoon, ma’am.',report:s=>states.push(s),automatic:false}});
 assert.equal(f.contexts.length,1);assert.equal(f.contexts[0].resumed,true);
 await new Promise(r=>setTimeout(r,30));assert.equal(f.sources[0].started,true);assert.ok(states.includes('playing'));assert.equal(f.audio.length,0);
 f.document.dispatchEvent({type:'ace:briefing-stop'});assert.equal(f.sources[0].stopped,true);
});
test('stalled audio request resolves to retryable message and aborts once',async()=>{
 const f=fixture({natural:true,cloud:true,requestDelay:30});f.el.aceDialog.open=false;const states=[];
 f.document.dispatchEvent({type:'ace:briefing-read',detail:{text:'Good afternoon.',report:(state,reason)=>states.push({state,reason}),automatic:false}});
 await new Promise(r=>setTimeout(r,5));
 const timeout=[...f.timers.values()].find(t=>t.ms===24000);timeout.fn();assert.equal(f.requests[0].signal.aborted,true);
 assert.equal(states.at(-1).state,'cloud_unavailable');assert.match(states.at(-1).reason,/timed out/);
 await new Promise(r=>setTimeout(r,40));assert.equal(f.audio.length,0);
});


test('voice model usage limits fall back locally without globally disabling Groq',async()=>{
 const f=fixture({natural:true,cloud:true,cloudErrorCode:'voice_rate_limit'});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));
 assert.equal(f.requests.length,1);assert.equal(f.spoken[0].voice.name,'Daniel');assert.match(f.el.aceVoiceStatus.textContent,/reached a limit/);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));assert.equal(f.requests.length,2);
});
test('old natural voice consent and Cloudflare reset do not enable Groq speech',()=>{
 const f=fixture({legacy:true,cloud:true});assert.equal(f.el.aceNaturalVoice.checked,false);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(f.requests.length,0);assert.equal(f.spoken[0].voice.name,'Daniel');assert.equal(f.store.has('monse-ace-natural-voice-reset-v1'),false);
});
test('Groq female voice selector is explicit and resets cached speech when changed',async()=>{
 const f=fixture({natural:true,cloud:true});f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));
 assert.equal(f.requests[0].body.voice,'hannah');f.el.aceGroqVoice.value='diana';f.el.aceGroqVoice.dispatchEvent({type:'change'});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));assert.equal(f.requests.length,2);assert.equal(f.requests[1].body.voice,'diana');
});
test('long spoken replies use device voice and are never sent to Groq speech',()=>{
 const f=fixture({natural:true,cloud:true});f.el.aceSpeakReplies.checked=true;
 const text='Long response. '.repeat(50).trim();f.el.aceDialog.dispatchEvent({type:'ace:reply',detail:{text,local:false}});
 assert.equal(f.requests.length,0);assert.equal(f.spoken[0].text,text);assert.equal(f.spoken[0].voice.name,'Daniel');
});
test('local studio replies and their replays never request natural cloud audio',()=>{
 const f=fixture({natural:true,cloud:true});
 f.el.aceSpeakReplies.checked=true;
 f.el.aceDialog.dispatchEvent({type:'ace:reply',detail:{text:'You have 2 pending inquiries.',local:true}});
 f.el.aceReplay.dispatchEvent({type:'click'});
 assert.equal(f.requests.length,0);assert.equal(f.spoken.length,2);
});
test('no network-backed device voice is selected for private local speech',()=>{
 const f=fixture({deviceVoices:[{name:'Serena',lang:'en-GB',localService:false}]});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});
 assert.equal(f.spoken.length,0);
});


test('rejected Groq speech disables only speech, synchronizes both toggles, and persists until explicit opt-in',async()=>{
 const f=fixture({natural:true,cloud:true,cloudErrorCode:'voice_model_access'});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));
 assert.equal(f.requests.length,1);assert.equal(f.spoken[0].voice.name,'Daniel');
 assert.equal(f.el.aceNaturalVoice.checked,false);assert.equal(f.el.aceBriefingNatural.checked,false);
 assert.equal(f.el.aceGroqVoice.disabled,true);assert.equal(f.store.get('monse-ace-groq-voice-consent-v1'),'off');
 assert.match(f.el.aceVoiceAvailability.textContent,/Text and photo AI are unaffected/);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,10));assert.equal(f.requests.length,1);
 const reloaded=fixture({cloud:true,stored:f.store,cloudErrorCode:'voice_model_access'});
 assert.equal(reloaded.el.aceNaturalVoice.checked,false);assert.match(reloaded.el.aceVoiceAvailability.textContent,/switched off/);
 reloaded.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(reloaded.requests.length,0);assert.equal(reloaded.spoken[0].voice.name,'Daniel');
 reloaded.el.aceNaturalVoice.checked=true;reloaded.el.aceNaturalVoice.dispatchEvent({type:'change',target:reloaded.el.aceNaturalVoice});
 assert.equal(reloaded.el.aceBriefingNatural.checked,true);
 reloaded.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));
 assert.equal(reloaded.requests.length,1);assert.equal(reloaded.el.aceNaturalVoice.checked,false);
});
test('rejected voice with no installed British male voice explains both Mac and iPhone setup; no female fallback',async()=>{
 const f=fixture({natural:true,cloud:true,cloudErrorCode:'voice_model_rejected',deviceVoices:[{name:'Serena',lang:'en-GB',localService:true}]});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));
 assert.equal(f.spoken.length,0);assert.equal(f.el.aceNaturalVoice.checked,false);
 assert.match(f.el.aceVoiceAvailability.textContent,/On Mac:/);assert.match(f.el.aceVoiceAvailability.textContent,/On iPhone:/);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(f.requests.length,1);
});
test('a temporary rate limit leaves the optional speech consent enabled',async()=>{
 const f=fixture({natural:true,cloud:true,cloudErrorCode:'voice_rate_limit'});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));
 assert.equal(f.el.aceNaturalVoice.checked,true);assert.equal(f.el.aceBriefingNatural.checked,true);
 assert.equal(f.store.has('monse-ace-groq-voice-rejected-v1'),false);
});

test('paused server speech ignores prior opt-in, disables both controls, and previews only device voice',()=>{
 const f=fixture({natural:true,cloud:true,serverEnabled:false});
 assert.equal(f.el.aceNaturalVoice.disabled,true);assert.equal(f.el.aceBriefingNatural.disabled,true);
 assert.equal(f.el.aceNaturalVoice.checked,false);assert.match(f.el.aceVoiceAvailability.textContent,/speech is paused/);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(f.requests.length,0);assert.equal(f.spoken[0].voice.name,'Daniel');
 f.el.aceVoiceRefresh.dispatchEvent({type:'click'});assert.match(f.el.aceVoiceStatus.textContent,/refreshed/);
 f.el.aceDialog.dispatchEvent({type:'ace:speech-config',detail:{enabled:true}});
 assert.equal(f.el.aceNaturalVoice.checked,false);
});
test('unknown HTTP 422 voice response turns off cloud speech and uses device voice',async()=>{
 const f=fixture({natural:true,cloud:true,cloudErrorCode:'future_unknown_code',cloudErrorStatus:422});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});await new Promise(r=>setTimeout(r,20));
 assert.equal(f.el.aceNaturalVoice.checked,false);assert.equal(f.spoken[0].voice.name,'Daniel');
 assert.doesNotMatch(f.el.aceVoiceStatus.textContent,/endpoint returned an error/);
});

test('current Studio does not expose a disabled empty selector, and leaves preview and refresh usable',()=>{
 const f=fixture({studioOnly:true,deviceVoices:[]});
 assert.equal(f.el.aceVoiceSelect.hidden,true);assert.equal(f.el.aceDeviceVoiceLabel.hidden,true);
 assert.equal(f.el.aceVoiceTest.disabled,false);assert.equal(f.el.aceVoiceRefresh.disabled,false);
 assert.match(f.el.aceVoiceAvailability.textContent,/Device speech needs setup/);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.match(f.el.aceVoiceStatus.textContent,/No British male voice/);
 assert.equal(f.requests.length,0);
 f.voices.push({name:'Daniel',lang:'en-GB',voiceURI:'daniel',localService:true});
 f.windowEvents.focus();assert.equal(f.el.aceVoiceSelect.hidden,false);assert.equal(f.el.aceVoiceSelect.disabled,false);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(f.spoken.length,1);assert.equal(f.requests.length,0);
 f.spoken[0].onstart();assert.match(f.el.aceVoiceStatus.textContent,/Ash is speaking with Daniel/);
});
test('manual preview resumes a paused device engine and a silent failure recovers without cloud',()=>{
 const f=fixture({studioOnly:true,paused:true});f.el.aceVoiceTest.dispatchEvent({type:'click'});
 assert.equal(f.synth.paused,false);assert.equal(f.el.aceStopSpeech.disabled,false);
 const t=[...f.timers.values()].find(t=>t.ms===8000);assert.ok(t);t.fn();
 assert.equal(f.el.aceStopSpeech.disabled,true);assert.match(f.el.aceVoiceStatus.textContent,/did not start/);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});assert.equal(f.spoken.length,2);assert.equal(f.requests.length,0);
 f.spoken[1].onerror({error:'voice-unavailable'});assert.match(f.el.aceVoiceStatus.textContent,/Refresh device voices/);
});
test('voice settings opening and voiceschanged detect newly installed UK male speech',()=>{
 const f=fixture({studioOnly:true,deviceVoices:[]});assert.equal(f.el.aceVoiceSelect.hidden,true);
 f.voices.push({name:'Oliver (Enhanced)',lang:'en-GB',voiceURI:'oliver',localService:true});
 f.voiceEvents.voiceschanged();assert.equal(f.el.aceVoiceSelect.hidden,false);
 f.voices.length=0;f.el.aceVoiceSettings.dispatchEvent({type:'toggle'});assert.equal(f.el.aceVoiceSelect.hidden,true);
});


const elevenConsent='monse-ash-elevenlabs-voice-consent-v1';
const elevenRejected='monse-ash-elevenlabs-voice-rejected-v1';
const settle=()=>new Promise(resolve=>setTimeout(resolve,20));
test('Nathaniel preview sends only the approved sample and never plays the device fallback',async()=>{
 const f=fixture({cloud:true,stored:new Map([[elevenConsent,'on']])});
 assert.equal(f.el.aceVoiceTest.textContent,'Preview Nathaniel');
 assert.match(f.el.aceVoiceAvailability.textContent,/Nathaniel selected.*Device fallback: Daniel/);
 f.el.aceVoiceTest.dispatchEvent({type:'click'});
 await settle();
 assert.equal(f.requests.length,1);
 assert.deepEqual([f.requests[0].body.action,f.requests[0].body.voice,f.requests[0].body.consent],['speak_elevenlabs','nathaniel',true]);
 assert.match(f.requests[0].body.text,/Ash, at your service/);
 assert.equal(f.spoken.length,0);
 assert.equal(f.audio.length,1);
});
test('Nathaniel preview reports rejected voice permissions without playing Daniel',async()=>{
 const f=fixture({cloud:true,cloudErrorCode:'voice_key_rejected',stored:new Map([[elevenConsent,'on']])});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});
 await settle();
 assert.equal(f.spoken.length,0);
 assert.equal(f.audio.length,0);
 assert.equal(f.store.get(elevenConsent),'off');
 assert.equal(f.store.get(elevenRejected),'voice_key_rejected');
 assert.match(f.el.aceVoiceStatus.textContent,/Nathaniel could not play.*API key or its speech permissions/);
});
test('Nathaniel opt-in survives a temporarily unavailable configuration without sending speech',async()=>{
 const f=fixture({cloud:true,serverEnabled:false,stored:new Map([[elevenConsent,'on']])});
 assert.equal(f.store.get(elevenConsent),'on');
 assert.equal(f.el.aceVoiceTest.textContent,'Preview device fallback');
 f.el.aceVoiceTest.dispatchEvent({type:'click'});
 await settle();
 assert.equal(f.requests.length,0);
 assert.equal(f.spoken[0].voice.name,'Daniel');
 f.el.aceDialog.dispatchEvent({type:'ace:speech-config',detail:{enabled:true}});
 assert.equal(f.el.aceVoiceTest.textContent,'Preview Nathaniel');
 f.el.aceVoiceTest.dispatchEvent({type:'click'});
 await settle();
 assert.equal(f.requests.length,1);
});
test('Nathaniel connection errors do not erase an existing opt-in or play Daniel in preview',async()=>{
 const f=fixture({cloud:true,cloudErrorCode:'voice_provider_unavailable',stored:new Map([[elevenConsent,'on']])});
 f.el.aceVoiceTest.dispatchEvent({type:'click'});
 await settle();
 assert.equal(f.store.get(elevenConsent),'on');
 assert.equal(f.el.aceVoiceTest.textContent,'Preview Nathaniel');
 assert.equal(f.spoken.length,0);
 assert.match(f.el.aceVoiceStatus.textContent,/Nathaniel could not play/);
});
