/* Optional Studio Apple Music controls. Never loads a song outside Apple's own MusicKit player. */
(function(root){
  'use strict';
  const commands = Object.freeze({
    'next':'next','next song':'next','skip song':'next','skip this song':'next','next track':'next','skip track':'next','apple music next':'next','siguiente cancion':'next','salta esta cancion':'next',
    'previous':'previous','previous song':'previous','previous track':'previous','last song':'previous','apple music previous':'previous','cancion anterior':'previous','pista anterior':'previous',
    'pause':'pause','pause song':'pause','pause music':'pause','pause apple music':'pause','apple music pause':'pause','pausa la musica':'pause','pausa la cancion':'pause'
  });
  const words = raw => String(raw).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[.!?]+$/,'').trim().replace(/\s+/g,' ').replace(/^(?:ash[, ]+|please )/,'').replace(/ please$/,'');
  const parse = raw => Object.hasOwn(commands,words(raw)) ? commands[words(raw)] : null;
  const sdkURL = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
  const tokenShape = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
  const libraryId = /^p\.[A-Za-z0-9_-]{1,120}$/;
  const libraryURL = 'v1/me/library/playlists';
  const messages = {
    disabled:'Apple Music isn’t set up yet. Open Apple Music in Studio to check the connection.',
    connect:'Connect Apple Music in Studio first.',
    empty:'Choose an authorized Apple Music playlist and start it in Studio first.',
    paused:'Apple Music is paused.', already:'Apple Music was already paused.',
    next:'Skipped to the next Apple Music track.', previous:'Went to the previous Apple Music track.',
    noNext:'There’s no next track in this Apple Music queue.', noPrevious:'There’s no previous track in this Apple Music queue.',
    failed:'Apple Music couldn’t do that here. Try the player controls directly.'
  };
  function controller({active=()=>false,player=()=>null}={}) {
    const current = () => { const p=player(); return active()&&p?.isAuthorized===true?p:null; };
    async function run(command) {
      if(!['next','previous','pause'].includes(command)||!active())return messages.connect;
      const music=current();if(!music)return messages.connect;
      if(command==='pause'&&!music.isPlaying)return messages.already;
      if(command!=='pause'){
        if(!music.isPlaying)return messages.empty;
        if(command==='next'&&!music.queue?.nextPlayableItem)return messages.noNext;
        if(command==='previous'&&!music.queue?.previousPlayableItem)return messages.noPrevious;
      }
      try {
        const method={pause:'pause',next:'skipToNextItem',previous:'skipToPreviousItem'}[command];
        await music[method]();
        return messages[command==='pause'?'paused':command];
      } catch {return messages.failed;}
    }
    async function list(offset=0) {
      const p=current();if(!p)throw Error(messages.connect);
      if(!Number.isInteger(offset)||offset<0||offset>1000)throw Error('Invalid playlist page.');
      const {data}=await p.api.music(libraryURL,{limit:25,offset});
      const rows=(Array.isArray(data?.data)?data.data:[]).filter(x=>x?.type==='library-playlists'&&libraryId.test(x.id)&&typeof x.attributes?.name==='string');
      return {items:rows.map(x=>({id:x.id,name:x.attributes.name.slice(0,140)})),more:!!data?.next&&offset<1000};
    }
    async function queue(id,choices) {
      const p=current();if(!p)throw Error(messages.connect);
      if(!libraryId.test(id)||!choices.some(x=>x.id===id))throw Error('Choose one of the authorized playlists.');
      const {data}=await p.api.music(libraryURL+'/'+id+'/tracks',{limit:100});
      if(current()!==p)return false;
      const items=(Array.isArray(data?.data)?data.data:[]).filter(x=>x?.type==='library-songs');
      if(!items.length)return false;
      const result=await p.setQueue({items,startPlaying:false});
      if(current()!==p){try{await p.pause();}catch{}return false;}
      return !!result?.items?.length;
    }
    return Object.freeze({run,list,queue});
  }
  function mount({active,workspace,dialog,api}) {
    const host=dialog.querySelector('[data-studio-apple-music]');
    if(!host||typeof api!=='function')return null;
    const q=selector=>host.querySelector(selector), setup=q('[data-am-setup]'), authorize=q('[data-am-authorize]'),
      select=q('[data-am-playlists]'), browse=q('[data-am-browse]'), more=q('[data-am-more]'), label=q('[data-am-status]'),
      queueButton=q('[data-am-queue]'),play=q('[data-am-play]'),pause=q('[data-am-pause]'),disconnect=q('[data-am-disconnect]');
    let sdk=null,music=null,epoch=0,enabled=null,busy=false,offset=0,choices=[],queueReady=false,stopping=false,starting=false;
    const local=controller({active,player:()=>music});
    function loadSDK(){
      if(root.MusicKit?.configure)return Promise.resolve(root.MusicKit);
      if(!sdk)sdk=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=sdkURL;script.async=true;
        let timer;
        const cleanup=()=>{clearTimeout(timer);document.removeEventListener('musickitloaded',loaded);script.onerror=null;};
        const loaded=()=>{if(root.MusicKit?.configure){cleanup();resolve(root.MusicKit);}};
        const failed=()=>{cleanup();script.remove();sdk=null;reject(Error('Couldn’t load Apple’s player.'));};
        document.addEventListener('musickitloaded',loaded);script.onerror=failed;
        timer=setTimeout(failed,10000);document.head.append(script);
      });
      return sdk;
    }
    function sync(){
      const allowed=active()&&music?.isAuthorized===true;
      setup.hidden=!!music;authorize.hidden=!music||allowed;
      browse.hidden=!allowed;more.hidden=!allowed||more.dataset.more!=='true';
      select.hidden=!allowed||!choices.length;queueButton.hidden=select.hidden;
      play.hidden=!allowed||!queueReady;pause.hidden=play.hidden;
      disconnect.hidden=!music;
      for(const b of [setup,authorize,select,browse,more,queueButton,play,pause,disconnect])b.disabled=busy;
    }
    async function action(task){
      if(busy||!active())return;
      const generation=epoch;busy=true;sync();
      try {await task(()=>generation===epoch&&active());}
      catch {if(generation===epoch&&active())label.textContent='Apple Music couldn’t complete that action. Try again or check Apple authorization.';}
      finally {if(generation===epoch){busy=false;sync();}}
    }
    function stop(p=music){return Promise.resolve().then(()=>p?.pause?.()).catch(()=>{});}
    function clear({revoke=false}={}){
      const prior=music;++epoch;busy=false;music=null;enabled=null;choices=[];offset=0;queueReady=false;
      more.dataset.more='false';select.replaceChildren();setup.textContent='Set up Apple Music';label.textContent='Apple Music only controls its player in this Studio tab.';sync();
      return stop(prior).then(()=>revoke&&prior?.isAuthorized?prior.unauthorize?.():null).catch(()=>{});
    }
    setup.addEventListener('click',()=>void action(async live=>{
      const config=await api({action:'apple_music_config'});
      if(!live())return;
      if(config?.enabled!==true||!tokenShape.test(config.developerToken||'')){
        enabled=false;
        label.textContent='Setup needed: Studio needs a MusicKit developer token before it can connect to your Apple Music account. Your Apple Music subscription alone doesn’t set this up. ';
        const help=document.createElement('a');
        help.href='https://developer.apple.com/help/account/capabilities/create-a-media-identifier-and-private-key';
        help.target='_blank';help.rel='noopener noreferrer';help.textContent='Apple’s MusicKit setup guide';
        label.append(help);
        setup.textContent='Check Apple Music setup';
        return;
      }
      enabled=true;setup.textContent='Set up Apple Music';
      const kit=await loadSDK();
      if(!live())return;
      const p=await kit.configure({developerToken:config.developerToken,app:{name:'Monse Media Studio',build:'1'}});
      if(!live()){void stop(p);return;}
      music=p||kit.getInstance();
      label.textContent=music.isAuthorized?'Connected. Choose “Show my playlists” to continue.':'Tap “Authorize Apple Music” to continue on Apple’s sign-in screen.';
    }));
    // This second click preserves user activation for Apple’s sign-in popup.
    authorize.addEventListener('click',()=>void action(async live=>{
      const p=music;
      await p.authorize();
      if(!live()){void stop(p);return;}
      label.textContent=p.isAuthorized?'Connected. Choose “Show my playlists” to continue.':'Apple Music wasn’t authorized.';
    }));
    function showPlaylists(append){return action(async live=>{
      const position=append?offset+25:0, page=await local.list(position);if(!live())return;
      offset=position;choices=append?choices.concat(page.items.filter(x=>!choices.some(o=>o.id===x.id))):page.items;more.dataset.more=String(page.more);
      const old=select.value;select.replaceChildren();
      for(const item of choices){const node=document.createElement('option');node.value=item.id;node.textContent=item.name;select.append(node);}
      if(choices.some(o=>o.id===old))select.value=old;
      label.textContent=choices.length?'Choose a saved playlist and load its queue. Audio won’t start until you tap Play.':'No saved playlists were found on this page.';
    });}
    browse.addEventListener('click',()=>void showPlaylists(false));more.addEventListener('click',()=>void showPlaylists(true));
    queueButton.addEventListener('click',()=>void action(async live=>{
      const p=music;queueReady=false;await stop(p);if(!live())return;
      const ok=await local.queue(select.value,choices);if(!live())return;
      queueReady=ok;label.textContent=ok?'Queue loaded. Tap Play to start Apple Music.':'No playable library songs were loaded from that playlist.';
    }));
    play.addEventListener('click',()=>void action(async live=>{
      const p=music;if(!queueReady||p?.isAuthorized!==true)return;
      starting=true;
      root.MonseAdminSound?.pauseForExternalPlayer?.();
      try {await p.play();}catch{if(live())label.textContent='Apple Music could not play. Check subscription, browser playback, and Apple sign-in.';return;}
      finally{starting=false;}
      if(!live()){void stop(p);return;}
      label.textContent=p.isPlaying?'Playing Apple Music in this Studio tab.':'Apple Music playback hasn’t started.';
    }));
    pause.addEventListener('click',()=>void action(async live=>{const reply=await local.run('pause');if(live())label.textContent=reply;}));
    disconnect.addEventListener('click',()=>{if(active())void clear({revoke:true});});
    dialog.addEventListener('ace:signout',()=>void clear());
    root.addEventListener('pagehide',()=>void clear());
    const watch=new MutationObserver(()=>{if(!active()&&music)void clear();});watch.observe(workspace,{attributes:true,attributeFilter:['hidden']});
    sync();
    return Object.freeze({
      run:async raw=>enabled===false?messages.disabled:local.run(parse(raw)),
      isPlaying:()=>active()&&music?.isAuthorized===true&&(starting||music.isPlaying===true),
      pauseForSoundtrack:()=>{
        if(stopping||starting)return Promise.resolve(false);
        const p=music;stopping=true;
        return stop(p).then(()=>!p?.isPlaying).finally(()=>{stopping=false;});
      }
    });
  }
  const exported=Object.freeze({parse,controller,mount});
  if(typeof module==='object'&&module.exports)module.exports=exported;
  else root.MonseStudioMusicAdapter=exported;
})(typeof globalThis==='object'?globalThis:this);
