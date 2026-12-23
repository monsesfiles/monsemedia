/* ACE voice — opt-in browser speech recognition and British English speech synthesis. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),dialog=$('aceDialog'),workspace=$('workspace');
  if(!dialog||!workspace)return;
  const mic=$('aceMic'),micLabel=$('aceMicLabel'),toggle=$('aceSpeakReplies'),voiceSelect=$('aceVoiceSelect'),
    test=$('aceVoiceTest'),replay=$('aceReplay'),stop=$('aceStopSpeech'),availability=$('aceVoiceAvailability'),
    status=$('aceVoiceStatus'),prompt=$('acePrompt'),form=$('aceForm'),send=$('aceGenerate');
  if(!mic||!micLabel||!toggle||!voiceSelect||!test||!replay||!stop||!availability||!status||!prompt||!form||!send)return;
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const synth=window.speechSynthesis,Utterance=window.SpeechSynthesisUtterance,supportSpeak=!!synth&&typeof Utterance==='function';
  let voices=[],selected='',recognition=null,reply='',speaking=null,busy=false,briefingState=null;
  const pref='monse-ace-british-voice-v1',speakPref='monse-ace-speak-replies-v1';
  function get(key){try{return localStorage.getItem(key)||'';}catch{return '';}}
  function set(key,val){try{localStorage.setItem(key,val);}catch{}}
  function inform(message,error=false){status.textContent=message;status.dataset.error=String(error);}
  const isBritish=v=>/^en[-_]GB$/i.test(v?.lang||'');
  // Web Speech does not expose a gender property. Prefer recognisable feminine UK voices.
  const isKnownFeminine=v=>/female|sonia|libby|serena|kate|martha|hazel|susan|fiona|sarah|sophie|mia|maisie|lucy|emily|abigail|poppy|lily|samantha|stephanie/i.test(v?.name||'');
  const voiceId=v=>v.voiceURI||v.name;
  const score=v=>(isKnownFeminine(v)?10:0)+(v.localService?1:0);
  function loadVoices(){
    if(!supportSpeak){availability.textContent='Speech playback is unavailable in this browser.';test.disabled=true;voiceSelect.disabled=true;toggle.disabled=true;return;}
    const all=synth.getVoices();voices=all.filter(isBritish).sort((a,b)=>score(b)-score(a));
    const wanted=get(pref)||selected;selected=voices.some(v=>voiceId(v)===wanted)?wanted:'';
    voiceSelect.replaceChildren();const automatic=document.createElement('option');automatic.value='';automatic.textContent='Automatic British English (prefer feminine)';voiceSelect.append(automatic);
    for(const voice of voices){const option=document.createElement('option');option.value=voiceId(voice);option.textContent=voice.name+(isKnownFeminine(voice)?' · preferred':'');voiceSelect.append(option);}
    voiceSelect.value=selected;
    availability.textContent=voices.length?(
      voices.some(isKnownFeminine)?'A British English voice with a recognisable feminine name is available. Preview or change it below.':'British English voices are available. Use the voice preview to choose a voice you like; the browser does not report their gender.'
    ):'No British English voices are listed yet. ACE will request en-GB, but your device may use its default voice. British voice availability depends on device settings.';
  }
  function updateControls(){
    mic.disabled=!Recognition||busy;
    mic.setAttribute('aria-pressed',String(!!recognition));micLabel.textContent=recognition?'Stop listening':'Speak to ACE';
    replay.disabled=!supportSpeak||!reply;stop.disabled=!supportSpeak||!speaking;
  }
  function cancelSpeech(){
    if(speaking){speaking=null;const report=briefingState;briefingState=null;try{synth.cancel();}catch{}report?.('stopped');}
    updateControls();
  }
  function stopListening(abort=false){
    const current=recognition;
    if(!current)return;
    if(abort){recognition=null;try{current.abort();}catch{}updateControls();}
    else {try{current.stop();}catch{recognition=null;updateControls();}}
  }
  function speak(text,briefing=null){
    if(!supportSpeak||(!dialog.open&&!briefing)||workspace.hidden||!String(text).trim()){briefing?.('unavailable');return false;}
    if(briefing&&dialog.open){briefing('blocked');return false;}
    stopListening(true);cancelSpeech();
    // Only speak ACE replies, never access tokens or source code.
    const utterance=new Utterance(String(text).trim().slice(0,2400));
    utterance.lang='en-GB';const voice=voices.find(v=>voiceId(v)===selected)||voices[0];
    if(voice)utterance.voice=voice;
    utterance.rate=.94;utterance.pitch=1.04;utterance.volume=1;
    speaking=utterance;briefingState=briefing;updateControls();
    utterance.onstart=()=>{if(speaking===utterance)briefing?.('playing');};
    utterance.onend=()=>{if(speaking===utterance){speaking=null;briefingState=null;updateControls();briefing?.('complete');}};
    utterance.onerror=()=>{if(speaking===utterance){speaking=null;briefingState=null;updateControls();if(briefing)briefing('blocked');else inform('Voice playback was interrupted. Tap Replay reply or Hear ACE’s voice to try again.',true);}};
    try{synth.speak(utterance);return true;}catch{speaking=null;briefingState=null;updateControls();if(briefing)briefing('blocked');else inform('Voice playback is unavailable. You can still read ACE’s replies.',true);return false;}
  }
  document.addEventListener('ace:briefing-read',event=>{
    if(typeof event.detail?.text!=='string'||typeof event.detail?.report!=='function')return;
    speak(event.detail.text,event.detail.report);
  });
  document.addEventListener('ace:briefing-stop',()=>{if(briefingState)cancelSpeech();});
  if(supportSpeak){
    toggle.checked=get(speakPref)==='on';
    loadVoices();
    synth.addEventListener?.('voiceschanged',loadVoices);
    voiceSelect.addEventListener('change',()=>{selected=voiceSelect.value;set(pref,selected);});
    dialog.addEventListener('ace:reply',event=>{
      if(typeof event.detail?.text!=='string'||!dialog.open||workspace.hidden)return;
      reply=event.detail.text;updateControls();
      if(toggle.checked)speak(reply);
    });
  }
  toggle.addEventListener('change',()=>{set(speakPref,toggle.checked?'on':'off');if(!toggle.checked)cancelSpeech();});
  test.addEventListener('click',()=>speak('Hello Monsé. I’m Ace, your Monse Media studio assistant. How can I help you today?'));
  replay.addEventListener('click',()=>speak(reply));stop.addEventListener('click',cancelSpeech);
  mic.addEventListener('click',()=>{
    if(workspace.hidden||!dialog.open||busy||!Recognition)return;
    if(recognition){stopListening();return;}
    cancelSpeech();let instance;
    try{instance=new Recognition();}catch{inform('Microphone recognition is unavailable. Use the keyboard’s dictation microphone instead.',true);return;}
    recognition=instance;
    let finalText='',interim='',failed=false;
    instance.lang='en-US';instance.continuous=false;instance.interimResults=true;instance.maxAlternatives=1;
    // When the user chooses voice input, enable spoken answers if playback is supported.
    if(supportSpeak){toggle.checked=true;set(speakPref,'on');}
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
      const messages={'not-allowed':'Microphone permission was not granted. Use your keyboard’s dictation or allow the microphone in browser settings.','service-not-allowed':'Speech recognition is unavailable in this browser. Try keyboard dictation.','audio-capture':'No microphone is available. Check your device settings.','no-speech':'I didn’t hear anything. Tap Speak to ACE to try again.'};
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
      else{inform('Speech recognised. ACE is not connected yet or needs more information. Your transcript is ready to send.',true);}
    };
    try{instance.start();}catch{recognition=null;updateControls();inform('Could not start the microphone. Try again or use keyboard dictation.',true);}
  });
  if(!Recognition)inform('This browser does not support in-page speech recognition. Tap your keyboard’s dictation microphone to enter a request, then send it.',true);
  dialog.addEventListener('ace:busy',event=>{busy=event.detail?.busy===true;if(busy){stopListening(true);if(briefingState)cancelSpeech();}updateControls();});
  dialog.addEventListener('close',()=>{stopListening(true);cancelSpeech();});
  dialog.addEventListener('ace:signout',()=>{stopListening(true);cancelSpeech();reply='';updateControls();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopListening(true);cancelSpeech();}});
  updateControls();
})();
