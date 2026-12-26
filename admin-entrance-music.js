/* Private admin entrance theme. Web Audio unlocks in the login gesture so
   music can start AFTER authentication even on gesture-restricted browsers.
   The existing ACE controls drive a nonzero music gain, not a pause. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const workspace=$('workspace'),audio=$('adminEntranceAudio'),toggle=$('adminMusicToggle'),status=$('adminMusicStatus'),slider=$('adminMusicVolume');
  if(!workspace||!audio||!toggle||!status||!slider)return;
  const voiceStop=$('aceStopSpeech'),briefingStop=$('aceStopBriefing'),mic=$('aceMic'),briefingAudio=$('aceBriefingAudio');
  let context=null,gain=null,buffer=null,bufferLoad=null,source=null,resume=null,offset=0,startedAt=0;
  let active=false,userPaused=false,blocked=false,pending=false,attempt=0,volume=.55;
  try{const saved=localStorage.getItem('monse-admin-music-volume');if(saved!==null&&Number.isFinite(Number(saved)))volume=Math.max(0,Math.min(1,Number(saved)));}catch{}
  slider.value=String(Math.round(volume*100));
  function ducking(){
    return (!!voiceStop&&!voiceStop.disabled)||(!!briefingStop&&!briefingStop.disabled)
      ||mic?.getAttribute('aria-pressed')==='true'||/ACE is speaking|Preparing ACE|Downloading ACE/i.test(briefingAudio?.textContent||'');
  }
  function targetVolume(){return volume*(ducking()?0.18:1);}
  function isPlaying(){return !!source||!audio.paused;}
  function mix(){
    const level=targetVolume();
    if(gain&&context){
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setTargetAtTime(level,context.currentTime,.12);
    }
    audio.volume=level;refresh();
  }
  function refresh(){
    const playing=active&&isPlaying();
    toggle.setAttribute('aria-pressed',String(playing));
    toggle.setAttribute('aria-label',playing?'Pause admin soundtrack':'Play admin soundtrack');
    const label=playing?(ducking()?'Soundtrack · under ACE':'Soundtrack playing'):blocked?'Tap to play soundtrack':pending?'Starting soundtrack…':userPaused?'Soundtrack paused':'Admin soundtrack';
    if(status.textContent!==label)status.textContent=label;
  }
  function unlock(){
    try{
      const AC=window.AudioContext||window.webkitAudioContext;
      if(AC&&!context){
        context=new AC();gain=context.createGain();
        gain.gain.value=targetVolume();gain.connect(context.destination);
      }
      if(context?.state==='suspended'||context?.state==='interrupted'){
        // Invoke resume directly inside the gesture; cap the wait for browsers
        // that leave the request pending instead of rejecting.
        resume=Promise.race([context.resume().catch(()=>{}),new Promise(r=>setTimeout(r,400))]);
      }
    }catch{/* Fall back to HTML audio. */}
  }
  function loadBuffer(){
    if(buffer)return Promise.resolve(buffer);
    if(!bufferLoad){bufferLoad=fetch(audio.src,{credentials:'same-origin'}).then(r=>{
      if(!r.ok)throw Error('Soundtrack unavailable');
      return r.arrayBuffer();
    }).then(bytes=>context.decodeAudioData(bytes)).then(decoded=>{buffer=decoded;return decoded;}).catch(e=>{bufferLoad=null;throw e;});}
    return bufferLoad;
  }
  async function start(){
    if(!active||workspace.hidden||userPaused||pending||isPlaying())return;
    blocked=false;pending=true;const token=++attempt;mix();
    const live=()=>token===attempt&&active&&!workspace.hidden&&!userPaused;
    try{
      if(resume)await resume;
      if(!live())return;
      if(context?.state==='running'&&gain){
        try{
          const decoded=await loadBuffer();
          if(!live())return;
          if(context.state!=='running')throw Error('Audio context suspended');
          const node=context.createBufferSource();node.buffer=decoded;node.loop=true;node.connect(gain);
          offset=offset%decoded.duration;node.start(0,offset);source=node;startedAt=context.currentTime;
          pending=false;blocked=false;mix();return;
        }catch{/* Fallback, preserving the user's actual playback request. */}
      }
      if(!live())return;
      if(offset>0){try{audio.currentTime=offset;}catch{}}
      await audio.play();
      if(!live()){if(!active||workspace.hidden||userPaused)audio.pause();return;}
      pending=false;blocked=false;refresh();
    }catch{
      if(!live())return;
      pending=false;blocked=true;refresh();
    }
  }
  function pause(reset=false){
    attempt++;pending=false;blocked=false;
    if(source){
      if(!reset&&buffer)offset=(offset+Math.max(0,context.currentTime-startedAt))%buffer.duration;
      try{source.stop();source.disconnect();}catch{}
      source=null;
    }else if(!reset&&!audio.paused)offset=audio.currentTime;
    audio.pause();
    if(reset){offset=0;try{audio.currentTime=0;}catch{}}
    refresh();
  }
  function syncWorkspace(){
    if(workspace.hidden){active=false;userPaused=false;pause(true);return;}
    if(!active){active=true;userPaused=false;void start();}
  }
  // Unlock the context in the original login gesture, but don't actually
  // start music unless the existing authenticated workspace becomes visible.
  $('loginForm')?.addEventListener('submit',unlock,true);
  toggle.addEventListener('click',()=>{
    if(!active||workspace.hidden)return;
    if(isPlaying()||pending){userPaused=true;pause();return;}
    userPaused=false;unlock();void start();
  });
  // Cached sessions may not have a fresh activation. Retry on a real click
  // only when blocked; deliberate pauses remain respected.
  workspace.addEventListener('pointerdown',event=>{
    if(!active||userPaused||toggle.contains(event.target))return;
    if(blocked){unlock();void start();}
  });
  slider.addEventListener('input',()=>{
    volume=Math.max(0,Math.min(1,Number(slider.value)/100));
    try{localStorage.setItem('monse-admin-music-volume',String(volume));}catch{}
    mix();
  });
  audio.addEventListener('playing',refresh);audio.addEventListener('pause',refresh);
  audio.addEventListener('error',()=>{if(!source){pending=false;blocked=true;refresh();}});
  new MutationObserver(syncWorkspace).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  const observer=new MutationObserver(mix);
  if(voiceStop)observer.observe(voiceStop,{attributes:true,attributeFilter:['disabled']});
  if(briefingStop)observer.observe(briefingStop,{attributes:true,attributeFilter:['disabled']});
  if(mic)observer.observe(mic,{attributes:true,attributeFilter:['aria-pressed']});
  if(briefingAudio)observer.observe(briefingAudio,{childList:true,characterData:true,subtree:true});
  window.addEventListener('pagehide',()=>{active=false;pause(true);});
  mix();syncWorkspace();
})();
