import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const script=await readFile(new URL('../../admin-entrance-music.js',import.meta.url),'utf8');
class E {
  constructor(){this.attrs={};this.events={};this.hidden=false;this.disabled=true;this.paused=true;this.playCalls=0;this.pauseCalls=0;this.currentTime=0;this.textContent='';this.value='55';this.volume=0;this.src='https://example.test/audio/admin-entrance.mp3';}
  setAttribute(k,v){this.attrs[k]=v;}getAttribute(k){return this.attrs[k];}contains(x){return x===this;}
  addEventListener(k,fn){(this.events[k]??=[]).push(fn);}emit(k,detail={}){for(const fn of this.events[k]||[])fn(detail);}
  play(){this.playCalls++;if(this.reject)return Promise.reject(Error('Autoplay blocked'));this.paused=false;this.emit('playing');return Promise.resolve();}
  pause(){this.pauseCalls++;this.paused=true;this.emit('pause');}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(webAudio=false,audioSession=false,userAgent=''){
  const ids=['workspace','adminEntranceAudio','adminMusicToggle','adminMusicStatus','adminMusicVolume','aceStopSpeech','aceStopBriefing','aceMic','aceBriefingAudio','loginForm'];
  const e=Object.fromEntries(ids.map(id=>[id,new E()]));e.workspace.hidden=true;
  const observers=[],store=new Map(),sources=[],gains=[],contexts=[];
  const session=audioSession?{type:'auto',state:'inactive',addEventListener(){}}:undefined;
  class AC{
    constructor(){this.state='suspended';this.currentTime=0;this.destination={};this.events={};contexts.push(this);}
    addEventListener(k,fn){this.events[k]=fn;}
    changeState(state){this.state=state;this.events.statechange?.();}
    resume(){this.state='running';return Promise.resolve();}
    createGain(){const g={gain:{value:0,cancelScheduledValues(){},setTargetAtTime(v){this.value=v;}},connect(){}};gains.push(g);return g;}
    decodeAudioData(){return Promise.resolve({duration:45});}
    createBufferSource(){const s={connect(){},disconnect(){},start(_,offset){this.started=true;this.offset=offset;},stop(){this.stopped=true;}};sources.push(s);return s;}
  }
  vm.runInNewContext(script,{
    document:{getElementById:id=>e[id]},window:{addEventListener(){},navigator:{audioSession:session,userAgent},...(webAudio?{AudioContext:AC}:{})},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
    MutationObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(){}},
    fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(10)}),setTimeout
  });
  return {e,sources,gains,contexts,session,sync:()=>observers.forEach(o=>o.fn())};
}
test('starts only after sign-in, ducks without pausing during briefing, restores volume, resets on logout',async()=>{
  const f=fixture(),e=f.e,a=e.adminEntranceAudio;assert.equal(a.playCalls,0);
  e.workspace.hidden=false;f.sync();await flush();assert.equal(a.playCalls,1);assert.equal(a.paused,false);assert.equal(a.volume,.55);
  e.aceStopBriefing.disabled=false;f.sync();assert.ok(Math.abs(a.volume-.099)<.00001);assert.equal(a.paused,false);
  e.aceStopBriefing.disabled=true;f.sync();assert.equal(a.volume,.55);assert.equal(a.playCalls,1);
  e.workspace.hidden=true;f.sync();assert.equal(a.paused,true);assert.equal(a.currentTime,0);
});
test('blocked autoplay allows manual retry, but deliberate pause does not restart on a click',async()=>{
  const f=fixture(),e=f.e,a=e.adminEntranceAudio;a.reject=true;e.workspace.hidden=false;f.sync();await flush();
  assert.match(e.adminMusicStatus.textContent,/Tap to resume/);
  a.reject=false;e.adminMusicToggle.emit('click');await flush();assert.equal(a.paused,false);
  e.adminMusicToggle.emit('click');assert.equal(a.paused,true);e.workspace.emit('click',{target:e.workspace});await flush();assert.equal(a.paused,true);
});
test('login gesture unlocks Web Audio, starts only after auth, and ducks buffer gain without restarting',async()=>{
  const f=fixture(true),e=f.e;e.loginForm.emit('submit');await flush();assert.equal(f.sources.length,0);
  e.workspace.hidden=false;f.sync();await flush();assert.equal(f.sources.length,1);assert.equal(f.sources[0].loop,true);assert.equal(f.sources[0].started,true);
  assert.equal(e.adminEntranceAudio.playCalls,0);
  e.aceStopBriefing.disabled=false;f.sync();assert.ok(Math.abs(f.gains[0].gain.value-.099)<.00001);assert.equal(f.sources[0].stopped,undefined);
  e.aceStopBriefing.disabled=true;f.sync();assert.equal(f.gains[0].gain.value,.55);
  e.workspace.hidden=true;f.sync();assert.equal(f.sources[0].stopped,true);
});


test('explicit playback audio session persists after ACE finishes and is restored on sign-out',async()=>{
  const f=fixture(true,true),e=f.e;
  e.loginForm.emit('submit');await flush();
  e.workspace.hidden=false;f.sync();await flush();
  assert.equal(f.session.type,'playback');
  e.aceStopBriefing.disabled=false;f.sync();
  e.aceStopBriefing.disabled=true;f.sync();await flush();
  assert.equal(f.session.type,'playback');assert.equal(f.sources.length,1);
  e.workspace.hidden=true;f.sync();assert.equal(f.session.type,'auto');
});
test('resumes an interrupted music context after ACE instead of restarting its loop',async()=>{
  const f=fixture(true,true),e=f.e;e.loginForm.emit('submit');await flush();e.workspace.hidden=false;f.sync();await flush();
  const context=f.contexts[0];context.changeState('interrupted');await flush();
  assert.equal(context.state,'running');assert.equal(f.sources.length,1);
  assert.equal(f.sources[0].stopped,undefined);assert.match(e.adminMusicStatus.textContent,/playing/);
});
test('native soundtrack automatically resumes when the browser unexpectedly pauses it',async()=>{
  const f=fixture(),e=f.e;e.workspace.hidden=false;f.sync();await flush();
  e.adminEntranceAudio.currentTime=12;e.adminEntranceAudio.pause();await flush();
  assert.equal(e.adminEntranceAudio.paused,false);assert.equal(e.adminEntranceAudio.currentTime,12);
  assert.equal(e.adminEntranceAudio.playCalls,2);
});
test('older iOS without playback session uses native audio rather than ambient Web Audio',async()=>{
  const f=fixture(true,false,'iPhone'),e=f.e;e.loginForm.emit('submit');await flush();e.workspace.hidden=false;f.sync();await flush();
  assert.equal(f.contexts.length,0);assert.equal(e.adminEntranceAudio.paused,false);
});
