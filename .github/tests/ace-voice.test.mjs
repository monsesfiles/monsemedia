import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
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
function fixture(){
 const ids=['aceDialog','workspace','aceMic','aceMicLabel','aceSpeakReplies','aceVoiceSelect','aceVoiceTest','aceReplay','aceStopSpeech','aceVoiceAvailability','aceVoiceStatus','acePrompt','aceForm','aceGenerate'];
 const el=Object.fromEntries(ids.map(id=>[id,new Element()]));
 const store=new Map();const spoken=[];
 const voices=[{name:'Daniel',lang:'en-GB',voiceURI:'daniel',localService:true},{name:'Serena',lang:'en-GB',voiceURI:'serena',localService:true},{name:'Samantha',lang:'en-US',voiceURI:'sam'}];
 let current;let cancelled=0;
 class Recognition{constructor(){current=this;}start(){this.started=true;}stop(){this.onend?.();}abort(){this.aborted=true;this.onend?.();}}
 class Utterance{constructor(text){this.text=text;}}
 const synth={getVoices:()=>voices,speak:u=>spoken.push(u),cancel:()=>cancelled++,addEventListener(){}};
 const doc=new Element();doc.getElementById=id=>el[id];doc.createElement=()=>new Element();
 const context={window:{SpeechRecognition:Recognition,speechSynthesis:synth,SpeechSynthesisUtterance:Utterance},document:doc,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},Event:class Event{constructor(type){this.type=type;}}};
 vm.runInNewContext(script,context);
 return {el,document:doc,spoken,current:()=>current,cancelled:()=>cancelled};
}
test('preview prefers a recognised feminine British device voice',()=>{
 const f=fixture();f.el.aceVoiceTest.dispatchEvent({type:'click'});
 assert.equal(f.spoken.length,1);assert.equal(f.spoken[0].lang,'en-GB');assert.equal(f.spoken[0].voice.name,'Serena');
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
 assert.equal(f.spoken.length,1);assert.equal(f.spoken[0].voice.name,'Serena');assert.match(f.spoken[0].text,/Good afternoon/);
 f.spoken[0].onstart();assert.deepEqual(states,['playing']);
 f.document.dispatchEvent({type:'ace:briefing-stop'});assert.deepEqual(states,['playing','stopped']);assert.equal(f.cancelled(),1);
 f.el.workspace.hidden=true;f.document.dispatchEvent({type:'ace:briefing-read',detail:{text:'Private information',report:s=>states.push(s)}});assert.equal(f.spoken.length,1);
});
