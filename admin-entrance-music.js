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
  const session=window.navigator?.audioSession;
  const device=window.navigator;
  // On older iOS versions without the playback-session API, native media is
  // more dependable than an ambient Web Audio context when the device is muted.
  const nativePreferred=!session&&(/iPhone|iPad|iPod/i.test(device?.userAgent||'')||(/Macintosh/i.test(device?.userAgent||'')&&(device?.maxTouchPoints||0)>1));
  let configuredSession=false,priorSession='auto',recovering=false,recoveryId=0,wasDucking=false,forceNative=false;
  const pauseKey='monse-admin-music-paused';
  try{userPaused=sessionStorage.getItem(pauseKey)==='1';}catch{}
  function rememberPause(){try{sessionStorage.setItem(pauseKey,userPaused?'1':'0');}catch{}}
  function cancelRecovery(){recoveryId++;recovering=false;}
  function playbackSession(){
    if(!session||(!active&&workspace.hidden))return;
    try{
      if(!configuredSession){priorSession=session.type||'auto';configuredSession=true;}
      const kind=mic?.getAttribute('aria-pressed')==='true'?'play-and-record':'playback';
      if(session.type!==kind)session.type=kind;
    }catch{}
  }
  function restoreSession(){
    if(!configuredSession)return;
    try{session.type=priorSession;}catch{}
    configuredSession=false;
  }
  try{const saved=localStorage.getItem('monse-admin-music-volume');if(saved!==null&&Number.isFinite(Number(saved)))volume=Math.max(0,Math.min(1,Number(saved)));}catch{}
  slider.value=String(Math.round(volume*100));
  function ducking(){
    return (!!voiceStop&&!voiceStop.disabled)||(!!briefingStop&&!briefingStop.disabled)
      ||mic?.getAttribute('aria-pressed')==='true'||/ACE is speaking|Preparing ACE|Downloading ACE/i.test(briefingAudio?.textContent||'');
  }
  function targetVolume(){return !active||userPaused?0:volume*(ducking()?0.18:1);}
  function isPlaying(){return (!!source&&context?.state==='running')||!audio.paused;}
  function hasSource(){return !!source;}
  function mix(){
    playbackSession();
    const level=targetVolume();
    if(gain&&context){
      gain.gain.cancelScheduledValues(context.currentTime);
      if(!active||userPaused){
        if(typeof gain.gain.setValueAtTime==='function')gain.gain.setValueAtTime(0,context.currentTime);
        else gain.gain.value=0;
      }else gain.gain.setTargetAtTime(level,context.currentTime,.12);
    }
    audio.volume=level;audio.muted=!active||userPaused;refresh();
  }
  function refresh(){
    const playing=active&&!userPaused&&isPlaying();
    const requested=active&&!userPaused&&(playing||pending||recovering);
    toggle.setAttribute('aria-pressed',String(requested));
    toggle.setAttribute('aria-label',requested?'Pause admin soundtrack':'Play admin soundtrack');
    const label=userPaused&&active?'Soundtrack paused':playing?(ducking()?'Soundtrack · under ACE':'Soundtrack playing'):pending||recovering?'Starting soundtrack…':blocked||hasSource()?'Tap to resume soundtrack':'Admin soundtrack';
    if(status.textContent!==label)status.textContent=label;
  }
  function unlock(){
    playbackSession();
    if(nativePreferred||forceNative)return;
    try{
      const AC=window.AudioContext||window.webkitAudioContext;
      if(AC&&!context){
        context=new AC();gain=context.createGain();
        gain.gain.value=targetVolume();gain.connect(context.destination);
        context.addEventListener?.('statechange',()=>{
          refresh();
          if(context.state==='running'){blocked=false;refresh();}
          else if(hasSource()&&active&&!workspace.hidden&&!userPaused&&!document.hidden)void recover();
        });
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
    if(!active||workspace.hidden||userPaused||pending||isPlaying()||hasSource())return;
    blocked=false;pending=true;const token=++attempt;mix();
    const live=()=>token===attempt&&active&&!workspace.hidden&&!userPaused;
    try{
      if(resume)await resume;
      if(!live())return;
      if(!forceNative&&!nativePreferred&&context?.state==='running'&&gain){
        try{
          const decoded=await loadBuffer();
          if(!live())return;
          if(context.state!=='running')throw Error('Audio context suspended');
          const node=context.createBufferSource();node.buffer=decoded;node.loop=true;node.connect(gain);
          // A previous native play promise may resolve after cancellation. Never leave two players running.
          audio.pause();
          offset=offset%decoded.duration;node.start(0,offset);source=node;startedAt=context.currentTime;
          node.onended=()=>{if(source!==node)return;source=null;void recover();};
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
      const node=source;source=null;
      node.onended=null;
      try{node.stop();}catch{}
      try{node.disconnect();}catch{}
    }else if(!reset&&!audio.paused)offset=audio.currentTime;
    audio.pause();
    if(reset){offset=0;try{audio.currentTime=0;}catch{}}
    mix();
  }
  // Recover an interrupted context without starting a second copy of the song.
  // A failed automatic attempt leaves a clear manual-resume control.
  async function recover(gesture=false){
    if(!active||workspace.hidden||userPaused||document.hidden||session?.state==='interrupted'||recovering)return;
    playbackSession();recovering=true;const recovery=++recoveryId;
    const live=()=>recovery===recoveryId&&active&&!workspace.hidden&&!userPaused;
    refresh();
    try{
      if(gesture)unlock();
      if(source){
        if(context.state!=='running'){
          try{await Promise.race([Promise.resolve(context.resume()).catch(()=>{}),new Promise(r=>setTimeout(r,450))]);}catch{}
        }
        if(!live())return;
        if(context.state==='running'){blocked=false;mix();return;}
        if(session?.state==='interrupted')return;
        // If the music context cannot be resumed, continue from the same
        // position via the native media player instead of remaining silent.
        forceNative=true;pause();blocked=false;
      }
      if(live()&&!isPlaying()&&!pending)await start();
    }finally{if(recovery===recoveryId){recovering=false;refresh();}}
  }
  function syncWorkspace(){
    if(workspace.hidden){const wasActive=active;active=false;cancelRecovery();if(wasActive){userPaused=false;rememberPause();}pause(true);restoreSession();forceNative=false;return;}
    if(!active){active=true;playbackSession();mix();if(!userPaused)void start();}
  }
  // ACE uses this same context for its cloud voice where available. Voice
  // playback connects directly to the destination; music has its own gain.
  function togglePlayback(){
    if(!active||workspace.hidden)return;
    if (window.MonseStudioMusic?.isPlaying()) {
      void window.MonseStudioMusic.pauseForSoundtrack().then(paused=>{if(paused&&active&&!workspace.hidden)togglePlayback();});
      return;
    }
    if(!userPaused&&(isPlaying()||pending||recovering)){
      userPaused=true;rememberPause();cancelRecovery();
      // Mute synchronously before stopping either playback path. ACE voice uses a separate direct output.
      mix();pause();return;
    }
    userPaused=false;rememberPause();mix();void recover(true);
  }
  window.MonseAdminSound={
    getContext:()=>context,
    unlockContext:()=>{unlock();return context;},
    togglePlayback,
    pauseForExternalPlayer:()=>{
      if(!active||workspace.hidden)return;
      userPaused=true;rememberPause();cancelRecovery();mix();pause();
    }
  };
  // Unlock the context in the original login gesture, but don't actually
  // start music unless the existing authenticated workspace becomes visible.
  $('loginForm')?.addEventListener('submit',unlock,true);
  toggle.addEventListener('click',togglePlayback);
  // Cached sessions may not have a fresh activation. Retry on a real click
  // only when blocked; deliberate pauses remain respected.
  workspace.addEventListener('click',event=>{
    if(!active||userPaused||toggle.contains(event.target)||$('desktopPlay')?.contains(event.target))return;
    if(blocked||(hasSource()&&context?.state!=='running'))void recover(true);
  });
  slider.addEventListener('input',()=>{
    volume=Math.max(0,Math.min(1,Number(slider.value)/100));
    try{localStorage.setItem('monse-admin-music-volume',String(volume));}catch{}
    mix();
  });
  function guardNativePlayback(){
    if(!active||workspace.hidden||userPaused||hasSource()){
      if(!active||userPaused){audio.muted=true;audio.volume=0;}
      audio.pause();
    }
    refresh();
  }
  audio.addEventListener('play',guardNativePlayback);
  audio.addEventListener('playing',guardNativePlayback);
  audio.addEventListener('pause',()=>{refresh();if(active&&!workspace.hidden&&!userPaused&&!hasSource()&&!pending){offset=audio.currentTime;void recover();}});
  audio.addEventListener('ended',()=>{if(active&&!userPaused&&!hasSource())void recover();});
  audio.addEventListener('error',()=>{if(!source&&!userPaused&&active){pending=false;blocked=true;refresh();}});
  new MutationObserver(syncWorkspace).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  const observer=new MutationObserver(()=>{
    const duck=ducking();mix();
    if(wasDucking&&!duck&&!userPaused)void recover();
    wasDucking=duck;
  });
  if(voiceStop)observer.observe(voiceStop,{attributes:true,attributeFilter:['disabled']});
  if(briefingStop)observer.observe(briefingStop,{attributes:true,attributeFilter:['disabled']});
  if(mic)observer.observe(mic,{attributes:true,attributeFilter:['aria-pressed']});
  if(briefingAudio)observer.observe(briefingAudio,{childList:true,characterData:true,subtree:true});
  session?.addEventListener?.('statechange',()=>{if(session.state!=='interrupted')void recover();else refresh();});
  document.addEventListener?.('visibilitychange',()=>{if(!document.hidden&&!userPaused)void recover();});
  window.addEventListener('pageshow',()=>{if(!document.hidden){if(!active)syncWorkspace();else void recover();}});
  window.addEventListener('pagehide',()=>{active=false;cancelRecovery();pause(true);restoreSession();});
  mix();syncWorkspace();
})();

