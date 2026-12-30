/* Ash voice — opt-in browser speech recognition and British English speech synthesis. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),dialog=$('aceDialog'),workspace=$('workspace');
  if(!dialog||!workspace)return;
  const mic=$('aceMic'),micLabel=$('aceMicLabel'),toggle=$('aceSpeakReplies'),voiceSelect=$('aceVoiceSelect'),
    test=$('aceVoiceTest'),replay=$('aceReplay'),stop=$('aceStopSpeech'),availability=$('aceVoiceAvailability'),
    status=$('aceVoiceStatus'),prompt=$('acePrompt'),form=$('aceForm'),send=$('aceGenerate');
  if(!mic||!micLabel||!toggle||!voiceSelect||!test||!replay||!stop||!availability||!status||!prompt||!form||!send)return;
  const natural=$('aceNaturalVoice'),briefNatural=$('aceBriefingNatural'),briefAvailability=$('aceBriefingVoiceAvailability'),groqVoice=$('aceGroqVoice'),voiceLabel=$('aceDeviceVoiceLabel'),voiceSettings=$('aceVoiceSettings');
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const synth=window.speechSynthesis,Utterance=window.SpeechSynthesisUtterance,supportSpeak=!!synth&&typeof Utterance==='function';
  const supportCloud=!!(natural||briefNatural)&&typeof window.Audio==='function'&&typeof window.AbortController==='function';
  const supportAny=supportSpeak||supportCloud;
  let cloudEnabled=false,voices=[],selected='',recognition=null,reply='',replyLocal=false,speaking=null,busy=false,briefingState=null,cloudOp=null,player=null,cached=null,audioContext=null,sourceNode=null,deviceStartTimer=0;
  const naturalPref='monse-ash-elevenlabs-voice-consent-v1',groqVoicePref='monse-ash-elevenlabs-female-voice-v1',voiceRejectionPref='monse-ash-elevenlabs-voice-rejected-v1';
  const rejectionMessages={voice_no_credits:'The connected ElevenLabs account is out of speech credits.',voice_account_restricted:'ElevenLabs blocked speech on the connected account. Check the notice in ElevenLabs.',voice_key_rejected:'ElevenLabs rejected the Studio API key or its speech permissions.',voice_nathaniel_unavailable:'Nathaniel is not available to the connected ElevenLabs account.',voice_model_access:'ElevenLabs did not accept Nathaniel with the current speech settings.',voice_model_rejected:'ElevenLabs rejected its speech model or request.',voice_paid_required:'ElevenLabs speech requires paid access.'};
  const deviceHelp='On Mac: System Settings → Accessibility → Read & Speak (or Spoken Content) → System voice → Info. On iPhone: Settings → Accessibility → Read & Speak (or Spoken Content) → Voices. Download a male English (UK) voice, such as enhanced Daniel or Oliver if offered, then reopen Studio. If Chrome still lists no voice, try Safari and refresh device voices.';
  const groqVoices={nathaniel:'Nathaniel'};
  const getGroqVoice=()=>Object.hasOwn(groqVoices,get(groqVoicePref))?get(groqVoicePref):'nathaniel';
  const pref='monse-ash-british-male-voice-v1',speakPref='monse-ace-speak-replies-v1';
  function get(key){try{return localStorage.getItem(key)||'';}catch{return '';}}
  function set(key,val){try{localStorage.setItem(key,val);}catch{}}
  function inform(message,error=false){status.textContent=message;status.dataset.error=String(error);}
  const voiceId=v=>v.voiceURI||v.name;
  function useNatural(){return cloudEnabled&&supportCloud&&get(naturalPref)==='on'&&!Object.hasOwn(rejectionMessages,get(voiceRejectionPref));}
  function rejectionNote(){if(!natural&&!briefNatural)return '';if(!cloudEnabled)return 'Nathaniel is unavailable until Studio can verify the ElevenLabs connection. Your voice preference has not changed. ';const reason=rejectionMessages[get(voiceRejectionPref)];return reason?reason+' Nathaniel is off on this browser. Re-enable after the account issue is fixed. ':get(naturalPref)!=='on'?'Turn on Use Nathaniel to preview the selected voice. ':'';}
  function voiceAvailability(message){availability.textContent=message;if(briefAvailability)briefAvailability.textContent=message;}
  function syncNatural(){const on=useNatural();test.textContent=on?'Preview Nathaniel':'Preview device fallback';for(const input of [natural,briefNatural])if(input){input.checked=get(naturalPref)==='on'&&!Object.hasOwn(rejectionMessages,get(voiceRejectionPref));input.disabled=!cloudEnabled||!supportCloud;}if(groqVoice){groqVoice.value=getGroqVoice();groqVoice.disabled=!on;}loadVoices();}
  function changeNatural(e){if(!cloudEnabled){syncNatural();return;}if(e.target.checked)set(voiceRejectionPref,'');set(naturalPref,e.target.checked?'on':'off');cancelSpeech();clearCache();syncNatural();}
  for(const input of [natural,briefNatural])input?.addEventListener('change',changeNatural);
  // Only a verified server configuration can enable optional cloud speech.
  // An old saved opt-in cannot issue a request while the service is paused.
  dialog.addEventListener('ace:speech-config',e=>{const enabled=e.detail?.enabled===true;if(!enabled){if(cloudOp)cancelSpeech();clearCache();}cloudEnabled=enabled;syncNatural();});
  $('aceVoiceRefresh')?.addEventListener('click',()=>{loadVoices();inform(voices.length?'Device voices refreshed. Select a voice and tap Hear Ash’s voice.':'No compatible device voice found. '+deviceHelp,!voices.length);});
  groqVoice?.addEventListener('change',()=>{if(Object.hasOwn(groqVoices,groqVoice.value)){set(groqVoicePref,groqVoice.value);cancelSpeech();clearCache();syncNatural();}});
  function showDeviceSelector(available){
    // Avoid a dead-looking dropdown when the OS has no selectable voice.
    voiceSelect.hidden=!available;voiceSelect.disabled=!available;
    if(voiceLabel)voiceLabel.hidden=!available;
  }
  function loadVoices(){
    if(!supportSpeak){voiceAvailability(rejectionNote()+'No browser device voice is available. '+(useNatural()?'ElevenLabs '+groqVoices[getGroqVoice()]+' is selected for short English speech; British English.':'Try a browser with installed device speech support. '+deviceHelp));showDeviceSelector(false);test.disabled=false;toggle.disabled=!supportCloud;return;}
    // Never automatically select a female, unknown or network-backed voice.
    try{voices=globalThis.MonseAshVoice?.list(synth)||[];}catch{voices=[];}
    const wanted=get(pref)||selected;selected=voices.some(v=>voiceId(v)===wanted)?wanted:'';
    voiceSelect.replaceChildren();const automatic=document.createElement('option');automatic.value='';automatic.textContent='Automatic British male voice';voiceSelect.append(automatic);
    for(const voice of voices){const option=document.createElement('option');option.value=voiceId(voice);option.textContent=voice.name;voiceSelect.append(option);}
    voiceSelect.value=selected;showDeviceSelector(voices.length>0);
    const note=voices.length?'Device fallback: '+(voices.find(v=>voiceId(v)===selected)||voices[0]).name+'. Ash will never use an unverified voice fallback.':'No recognised British male voice is installed. '+deviceHelp;
    voiceAvailability(rejectionNote()+(useNatural()?'ElevenLabs '+groqVoices[getGroqVoice()]+' selected for short English speech (British voice). Long and private local replies use device voice. ':(voices.length?'British device voice selected. No cloud AI usage. ':'Device speech needs setup. No cloud AI usage. '))+note);
  }
  function clearCache(){if(cached){window.URL.revokeObjectURL(cached.url);cached=null;}}
  function unlockAudio(){
    // Must be called synchronously by a genuine Hear/Replay button press,
    // not after the AI request. iOS Safari requires this user interaction.
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return;
    try{audioContext??=window.MonseAdminSound?.unlockContext?.()||new Context();if(audioContext.state!=='running')void Promise.resolve(audioContext.resume()).catch(()=>{});}catch{}
  }
  function stopSource(){if(sourceNode){sourceNode.onended=null;try{sourceNode.stop();sourceNode.disconnect();}catch{}sourceNode=null;}}
  function cancelCloud(){
    if(cloudOp){clearTimeout(cloudOp.timer);cloudOp.controller?.abort();cloudOp=null;}
    stopSource();
    if(player){player.onended=null;player.onerror=null;player.onplaying=null;try{player.pause();}catch{}}
  }
  function updateControls(){
    mic.disabled=!Recognition||busy;
    mic.setAttribute('aria-pressed',String(!!recognition));micLabel.textContent=recognition?'Stop listening':'Speak to Ash';
    replay.disabled=!supportAny||!reply;stop.disabled=!supportAny||!speaking;
  }
  function cancelSpeech(){
    clearTimeout(deviceStartTimer);deviceStartTimer=0;
    if(speaking||cloudOp){speaking=null;const report=briefingState;briefingState=null;cancelCloud();try{synth?.cancel();}catch{}report?.('stopped');}
    updateControls();
  }
  function stopListening(abort=false){
    const current=recognition;
    if(!current)return;
    if(abort){recognition=null;try{current.abort();}catch{}updateControls();}
    else {try{current.stop();}catch{recognition=null;updateControls();}}
  }
  function speakDevice(text,briefing=null,cloudError='',manual=false){
    if(!supportSpeak){briefing?.(cloudError?'cloud_unavailable':'voice_missing',cloudError);inform(cloudError||'No British male device voice is available. '+deviceHelp,true);return false;}
    loadVoices();
    const voice=voices.find(v=>voiceId(v)===selected)||voices[0];
    if(!voice){briefing?.(cloudError?'cloud_unavailable':'voice_missing',cloudError);inform(cloudError||'No British male voice is installed. '+deviceHelp,true);return false;}
    const utterance=new Utterance(text);
    utterance.lang='en-GB';utterance.voice=voice;
    // Let the chosen voice retain its natural timbre. Calm pacing without a synthetic pitch shift.
    utterance.rate=.91;utterance.pitch=1;utterance.volume=1;
    speaking=utterance;briefingState=briefing;updateControls();
    const failed=(message)=>{
      if(speaking!==utterance)return;
      clearTimeout(deviceStartTimer);deviceStartTimer=0;speaking=null;briefingState=null;updateControls();
      briefing?.('blocked',message);inform(message,true);
    };
    utterance.onstart=()=>{if(speaking===utterance){clearTimeout(deviceStartTimer);deviceStartTimer=0;briefing?.('playing');inform('Ash is speaking with '+voice.name+' on this device.');}};
    utterance.onend=()=>{if(speaking===utterance){clearTimeout(deviceStartTimer);deviceStartTimer=0;speaking=null;briefingState=null;updateControls();briefing?.('complete');inform('Device voice playback complete.');}};
    utterance.onerror=event=>{const reason=event?.error;
      failed(['voice-unavailable','language-unavailable','synthesis-unavailable'].includes(reason)?'The selected device voice could not play. Refresh device voices, then try again. '+deviceHelp:reason==='not-allowed'?'Your browser blocked spoken audio. Tap Hear Ash’s voice or Replay reply again.':'Voice playback was interrupted. Tap Replay reply or Hear Ash’s voice to try again.');
    };
    inform((cloudError?cloudError+' ':'')+'Preparing '+voice.name+'…');
    deviceStartTimer=setTimeout(()=>{
      if(speaking!==utterance)return;
      failed('Device voice did not start. Refresh device voices, then tap Hear Ash’s voice again. If needed, try Safari.');
      try{synth.cancel();}catch{}
    },8000);
    try{
      // A deliberate preview/replay can wake a suspended browser speech engine.
      if(manual&&synth.paused)synth.resume?.();
      synth.speak(utterance);return true;
    }catch{failed('The browser could not start this device voice. Refresh device voices or try Safari.');return false;}
  }
  function finishCloud(op,state,reason=''){
    if(cloudOp!==op)return;
    clearTimeout(op.timer);
    if(state!=='complete'){stopSource();if(player){player.onplaying=null;player.onended=null;player.onerror=null;try{player.pause();}catch{}}}
    cloudOp=null;speaking=null;briefingState=null;updateControls();op.report?.(state,reason);
    if(!op.report){
      if(state==='ready'||state==='blocked')inform('Audio is ready. Tap Replay reply or Hear Ash’s voice to play it.',true);
      if(reason)inform(reason,true);
    }
  }
  function playing(op){
    if(cloudOp!==op)return;
    clearTimeout(op.timer);op.phase='playing';
    voiceAvailability('ElevenLabs '+groqVoices[getGroqVoice()]+' voice is connected. ');op.report?.('playing');
  }
  function playNative(op){
    if(cloudOp!==op||workspace.hidden)return;
    op.phase='native-starting';
    player??=new window.Audio();player.preload='auto';player.src=cached.url;
    player.onplaying=()=>playing(op);
    player.onended=()=>finishCloud(op,'complete');
    player.onerror=()=>finishCloud(op,'cloud_unavailable','Your browser could not decode Ash’s audio. Tap Hear briefing to retry.');
    // A delayed or disallowed autoplay never leaves the briefing waiting.
    op.timer=setTimeout(()=>finishCloud(op,'ready'),6500);
    try{Promise.resolve(player.play()).catch(()=>finishCloud(op,'ready'));}catch{finishCloud(op,'ready');}
  }
  async function playCloud(op){
    if(cloudOp!==op||workspace.hidden)return;
    clearTimeout(op.timer);op.phase='starting';
    // A resumed AudioContext can play decoded audio after the asynchronous
    // network response, avoiding Safari's media-element gesture restriction.
    audioContext??=window.MonseAdminSound?.getContext?.()||null;
    if(audioContext?.state==='running'&&cached?.blob){
      op.timer=setTimeout(()=>finishCloud(op,'ready'),6500);
      try{
        const current=cached;
        const decoded=current.decoded||await audioContext.decodeAudioData(await current.blob.arrayBuffer());
        if(cloudOp!==op||workspace.hidden||cached!==current)return;
        current.decoded=decoded;
        if(audioContext.state==='running'){
          const source=audioContext.createBufferSource();source.buffer=decoded;
          source.connect(audioContext.destination);sourceNode=source;
          source.onended=()=>{if(sourceNode===source){sourceNode=null;try{source.disconnect();}catch{}finishCloud(op,'complete');}};
          source.start();playing(op);return;
        }
      }catch{}
      if(cloudOp!==op)return;
      clearTimeout(op.timer);
    }
    // Try normal playback too; autoplay may succeed on desktop. A blocked
    // attempt is kept ready in memory for the next genuine tap.
    playNative(op);
  }
  function speakCloud(text,briefing,manual,preview){
    const op={controller:new window.AbortController(),report:briefing,text,manual,phase:'fetching',timer:0};cloudOp=op;speaking=op;briefingState=briefing;updateControls();
    // Repeating the same recent line uses the existing in-memory audio, not another AI request.
    if(cached?.text===text){void playCloud(op);return true;}
    clearCache();
    op.timer=setTimeout(()=>{if(cloudOp===op){op.controller.abort();finishCloud(op,'cloud_unavailable','Ash’s audio download timed out. Tap Hear briefing to try again.');}},24000);
    (async()=>{
      try{
        const auth=await window.MonseStudioAuth.headers();
        if(cloudOp!==op||workspace.hidden)return;
        const result=await fetch('/api/ace',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify({action:'speak_elevenlabs',text,voice:getGroqVoice(),consent:true}),signal:op.controller.signal});
        if(!result.ok){
          let data=null;try{data=await result.json();}catch{}
          const messages={
            voice_binding_missing:'ElevenLabs voice is not configured in this deployment.',
            voice_provider_unavailable:'Studio could not complete its connection to ElevenLabs.',
            voice_provider_timeout:'ElevenLabs did not respond before the request timed out.',
            voice_provider_redirect:'ElevenLabs redirected the request. Studio stopped rather than forwarding the API key.',
            voice_model_access:'ElevenLabs did not grant access to its speech model.',
            voice_model_rejected:'ElevenLabs rejected its speech model or request.',
            voice_text_too_long:'This reply is too long for ElevenLabs voice.',
            voice_refresh_required:'Refresh Ash to use ElevenLabs voice.',
            voice_rate_limit:'The voice service has reached a limit. Please try again later.',
            voice_invalid_response:'The voice service sent audio in an unsupported format.',
            auth_service_unavailable:'Ash could not reach the studio authentication service. Please retry in a moment.',
            ace_internal_error:'Ash encountered an internal server error. The administrator can check the server log.'
          };
          const rejectedCode=Object.hasOwn(rejectionMessages,data?.code)?data.code:(result.status===422&&!Object.hasOwn(messages,data?.code)?'voice_model_rejected':null);
          if(rejectedCode){
            // This model cannot be used with the current account/request. Stop sending
            // speech until an explicit new opt-in; chat and image settings are independent.
            set(voiceRejectionPref,rejectedCode);set(naturalPref,'off');clearCache();syncNatural();
            throw Error(rejectionMessages[rejectedCode]);
          }
          if(result.status===401)throw Error('Your studio session expired. Sign in again.');
          if(result.status===403)throw Error('Ash could not verify your administrator session. Sign in again.');
          const providerStatus=data?.code==='voice_provider_http'&&typeof data.error==='string'&&data.error.match(/\(HTTP ([45]\d{2})\)\.$/)?.[1];
          if(providerStatus)throw Error('ElevenLabs returned HTTP '+providerStatus+' while generating speech.');
          if(data?.code==='voice_provider_http')throw Error('Studio received an unusable response from ElevenLabs.');
          throw Error(messages[data?.code]||'Ash’s voice endpoint returned an error (HTTP '+result.status+'). Try again or contact your site administrator.');
        }
        if(!result.headers.get('content-type')?.startsWith('audio/'))throw Error('Ash’s voice endpoint did not return audio.');
        op.phase='downloading';op.report?.('downloading');
        const blob=await result.blob();
        if(cloudOp!==op||workspace.hidden)return;
        if(!blob.size||blob.size>6*1024*1024)throw Error('Voice response was invalid.');
        cached={text,blob,url:window.URL.createObjectURL(blob),decoded:null};
        await playCloud(op);
      }catch(error){
        if(cloudOp!==op)return;
        clearTimeout(op.timer);cloudOp=null;speaking=null;briefingState=null;updateControls();
        const reason=error instanceof Error&&error.name!=='TypeError'?error.message:'Unable to reach Ash’s voice service. Check your connection and try again.';
        if(preview){
          inform('Nathaniel could not play. '+reason,true);
          voiceAvailability(rejectionNote()||reason);
          return;
        }
        inform(reason+' Trying your device fallback.',true);
        speakDevice(text,briefing,reason);
        voiceAvailability((rejectionNote()||reason+' ')+(voices.length?'Using '+(voices.find(v=>voiceId(v)===selected)||voices[0]).name+' instead.':'No compatible device voice is available. '+deviceHelp));
      }
    })();
    return true;
  }
  function speak(text,briefing=null,manual=false,local=false,preview=false){
    if((!supportAny&&!manual)||(!dialog.open&&!briefing)||workspace.hidden||!String(text).trim()){briefing?.('unavailable');return false;}
    if(briefing&&dialog.open){briefing('blocked');return false;}
    const line=String(text).trim().slice(0,2400);
    const selectedCloud=useNatural()&&!local,cloud=selectedCloud&&line.length<=600;
    if(cloud&&manual)unlockAudio();
    if(cloud&&cloudOp&&['fetching','downloading','starting','native-starting'].includes(cloudOp.phase)&&(cloudOp.text===line||(briefing&&cloudOp.report))){
      // A second tap while the same briefing loads unlocks playback but does
      // not abort and regenerate audio. Preserve the latest status callback.
      cloudOp.manual=cloudOp.manual||manual;
      if(briefing){cloudOp.report=briefing;briefingState=briefing;briefing(cloudOp.phase==='downloading'?'downloading':'pending');}
      if(manual&&cloudOp.phase==='native-starting'&&player){
        const op=cloudOp;try{Promise.resolve(player.play()).catch(()=>finishCloud(op,'ready'));}catch{finishCloud(op,'ready');}
      }
      return true;
    }
    stopListening(true);cancelSpeech();
    // Never spend more than four ElevenLabs speech requests for a reply. Local
    // protocols always stay on-device; a long reply is not silently truncated.
    if(selectedCloud&&!cloud){const reason='This reply is longer than the ElevenLabs voice limit. Using your British device voice.';inform(reason);return speakDevice(line,briefing,reason,manual);}
    return cloud?speakCloud(line,briefing,manual,preview):speakDevice(line,briefing,'',manual);
  }
  document.addEventListener('ace:briefing-read',event=>{
    if(typeof event.detail?.text!=='string'||typeof event.detail?.report!=='function')return;
    speak(event.detail.text,event.detail.report,event.detail.automatic===false);
  });
  document.addEventListener('ace:briefing-stop',()=>{if(briefingState)cancelSpeech();});
  if(!supportAny)loadVoices();
  if(supportAny){
    toggle.checked=get(speakPref)==='on';
    loadVoices();syncNatural();
    synth?.addEventListener?.('voiceschanged',loadVoices);
    voiceSelect.addEventListener('change',()=>{selected=voiceSelect.value;set(pref,selected);loadVoices();});
    dialog.addEventListener('ace:reply',event=>{
      if(typeof event.detail?.text!=='string'||!dialog.open||workspace.hidden)return;
      reply=event.detail.text;replyLocal=event.detail.local===true;updateControls();
      if(toggle.checked)speak(reply,null,false,replyLocal);
    });
  }
  // Voice lists can populate after page load, or change while the owner installs a voice.
  voiceSettings?.addEventListener('toggle',()=>{if(voiceSettings.open)loadVoices();});
  window.addEventListener('focus',loadVoices);
  toggle.addEventListener('change',()=>{set(speakPref,toggle.checked?'on':'off');if(!toggle.checked)cancelSpeech();});
  test.addEventListener('click',()=>speak('Good afternoon, ma’am. Ash, at your service. Your studio is ready. What shall we work on today?',null,true,false,true));
  replay.addEventListener('click',()=>speak(reply,null,true,replyLocal));stop.addEventListener('click',cancelSpeech);
  mic.addEventListener('click',()=>{
    if(workspace.hidden||!dialog.open||busy||!Recognition)return;
    if(recognition){stopListening();return;}
    cancelSpeech();let instance;
    try{instance=new Recognition();}catch{inform('Microphone recognition is unavailable. Use the keyboard’s dictation microphone instead.',true);return;}
    recognition=instance;
    let finalText='',interim='',failed=false;
    instance.lang='en-US';instance.continuous=false;instance.interimResults=true;instance.maxAlternatives=1;
    // When the user chooses voice input, enable spoken answers if playback is supported.
    if(supportAny){toggle.checked=true;set(speakPref,'on');}
    updateControls();inform('Listening… speak your question or edit request.');
    instance.onresult=event=>{
      if(recognition!==instance||!dialog.open||workspace.hidden)return;
      finalText='';interim='';
      for(let i=0;i<event.results.length;i++){
        const phrase=event.results[i][0]?.transcript||'';
        if(event.results[i].isFinal)finalText+=phrase+' ';else interim+=phrase+' ';
      }
      prompt.value=(finalText+interim).trim().slice(0,1600);prompt.dispatchEvent(new Event('input',{bubbles:true}));
    };
    instance.onerror=event=>{
      if(recognition!==instance)return;failed=true;
      const messages={'not-allowed':'Microphone permission was not granted. Use your keyboard’s dictation or allow the microphone in browser settings.','service-not-allowed':'Speech recognition is unavailable in this browser. Try keyboard dictation.','audio-capture':'No microphone is available. Check your device settings.','no-speech':'I didn’t hear anything. Tap Speak to Ash to try again.'};
      inform(messages[event.error]||'Speech recognition could not complete. You can type or use keyboard dictation.',true);
    };
    instance.onend=()=>{
      if(recognition!==instance)return;
      recognition=null;updateControls();
      if(failed||workspace.hidden||!dialog.open)return;
      const text=finalText.trim().slice(0,1600);
      if(!text){
        inform('No final speech was recognised. You can edit the transcript or speak again.',true);return;
      }
      prompt.value=text;prompt.dispatchEvent(new Event('input',{bubbles:true}));
      if(!send.disabled){inform('Speech recognised. Sending your request…');form.requestSubmit();}
      else{inform('Speech recognised. Groq may be unavailable; try a local studio command or keep your transcript for later.',true);}
    };
    try{instance.start();}catch{recognition=null;updateControls();inform('Could not start the microphone. Try again or use keyboard dictation.',true);}
  });
  if(!Recognition)inform('This browser does not support in-page speech recognition. Tap your keyboard’s dictation microphone to enter a request, then send it.',true);
  dialog.addEventListener('ace:busy',event=>{busy=event.detail?.busy===true;if(busy){stopListening(true);if(briefingState)cancelSpeech();}updateControls();});
  dialog.addEventListener('close',()=>{stopListening(true);cancelSpeech();});
  dialog.addEventListener('ace:signout',()=>{stopListening(true);cancelSpeech();clearCache();cloudEnabled=false;syncNatural();reply='';replyLocal=false;updateControls();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopListening(true);cancelSpeech();}else loadVoices();});
  updateControls();
})();



