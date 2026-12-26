/* Monse Media command center. The core reflects existing ACE controls;
   it makes no additional AI calls and never stores studio information. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const workspace=$('workspace'), panel=$('aceBriefing'), dialog=$('aceDialog');
  if(!workspace||!panel||!dialog)return;
  const state=$('commandAceState'), mic=$('aceMic'), stop=$('aceStopSpeech'), audio=$('aceBriefingAudio');
  $('commandAceLaunch')?.addEventListener('click',()=>{if(!workspace.hidden)$('aceLaunch')?.click();});
  let busy=false;
  function sync(){
    const briefing=audio?.textContent||'';
    const mode=workspace.hidden?'standby':mic?.getAttribute('aria-pressed')==='true'?'listening':
      /ACE is speaking/i.test(briefing)?'speaking':stop&&!stop.disabled?'voice':
      busy||/Preparing|Downloading/i.test(briefing)?'processing':'standby';
    panel.dataset.aceState=mode;
    if(state){const label={standby:'Standby',listening:'Listening',speaking:'Speaking',voice:'Voice active',processing:'Processing'}[mode];if(state.textContent!==label)state.textContent=label;}
  }
  const observer=new MutationObserver(sync);
  observer.observe(workspace,{attributes:true,attributeFilter:['hidden']});
  if(mic)observer.observe(mic,{attributes:true,attributeFilter:['aria-pressed']});
  if(stop)observer.observe(stop,{attributes:true,attributeFilter:['disabled']});
  if(audio)observer.observe(audio,{childList:true,characterData:true,subtree:true});
  dialog.addEventListener('ace:busy',event=>{busy=event.detail?.busy===true;sync();});
  dialog.addEventListener('close',()=>{busy=false;sync();});
  dialog.addEventListener('ace:signout',()=>{busy=false;sync();});
  sync();
})();
