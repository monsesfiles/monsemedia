/* Monse Media — Ash studio assistant, loaded only on the admin page. */
(() => {
  'use strict';
  const workspace=document.getElementById('workspace');
  const launch=document.getElementById('aceLaunch');
  const dialog=document.getElementById('aceDialog');
  if(!workspace||!launch||!dialog)return;
  const $=id=>document.getElementById(id);
  const prompt=$('acePrompt'),status=$('aceStatus'),fileArea=$('aceFiles'),form=$('aceForm'),
    generate=$('aceGenerate'),review=$('aceReview'),proposalArea=$('aceProposal'),diff=$('aceDiff'),
    result=$('aceResult'),summary=$('aceSummary'),link=$('aceReviewLink'),setup=$('aceSetup'),
    mode=$('aceMode'),modeNote=$('aceModeNote'),conversation=$('aceConversation'),editOptions=$('aceEditOptions');
  const photoInput=$('acePhotos'),previews=$('acePhotoPreviews'),photoStatus=$('acePhotoStatus'),tone=$('aceTone'),clearPhotos=$('aceClearPhotos'),newChat=$('aceNewChat');
  const studioMusic=window.MonseStudioMusicAdapter?.mount({active:()=>!workspace.hidden,workspace,dialog,api});
  if(studioMusic)window.MonseStudioMusic=studioMusic;
  function musicCommand(){return asking()&&!drafting()&&!!window.MonseStudioMusicAdapter?.parse(prompt.value);}
  const providerStatus=$('aceProviderStatus'),testGroqButton=$('aceTestGroq'),testVisionButton=$('aceTestVision');
  let groqReady=false,diagnosticsReady=false,lastProviderCheck='AI connection has not been checked.';
  let proposal=null, signature=null, available=[],manualFiles=false,ready=false,chatReady=false,busy=false,checking=false,epoch=0,history=[],photos=[],processing=false,photoGeneration=0;
  const asking=()=>mode.value!=='edit';
  const drafting=()=>mode.value==='draft';
  function inform(message,error=false){status.textContent=message;status.dataset.error=String(error);}
  function voiceReply(message,local=false){
    if(dialog.open&&!workspace.hidden)dialog.dispatchEvent(new CustomEvent('ace:reply',{detail:{text:String(message),local}}));
  }
  function localFinance(){return asking()&&!drafting()&&!!window.MonseFinanceLocal?.matches(prompt.value);}
  const cloudBlocked=()=>!groqReady;
  const issueLabels={missing_secret:'GROQ_API_KEY is missing in this deployment.',authorization:'Groq rejected the API key or model access.',rate_limit:'Groq is temporarily rate limited.',model_or_request:'Groq rejected the model or request.',unavailable:'Groq could not be reached.',invalid_response:'Groq returned an unusable response.'};
  function providerInfo(message,state='pending'){if(!message.startsWith('Local mode'))lastProviderCheck=message;if(providerStatus){providerStatus.textContent=message;providerStatus.dataset.state=state;}}
  function showProvider(data,hasPhotos=false){
    if(data.provider==='groq')providerInfo('Groq active · '+(hasPhotos?'photo analysis':'confirmed response')+(data.model?' · '+data.model:''),'online');
    else providerInfo('Provider not reported · deployment may be outdated','warning');
  }
  function localProtocol(){return asking()&&!drafting()&&!!window.MonseAceProtocols?.matches(prompt.value);}
  function localCommand(){return asking()&&!drafting()&&!!window.MonseAceLocal?.matches(prompt.value);}
  function finderCommand(){
    if(window.MonseStudioFinder)return !!window.MonseStudioFinder.parse(prompt.value);
    // If the local helper is missing, still keep explicit record requests out of cloud AI.
    const q=prompt.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    return /^(?:(?:hey|hi|oye|hola)\s+)?(?:(?:ash|ace)[:,]?\s+)?(?:(?:please|por favor)\s+)?(?:find|look up|search(?: for)?|busca|buscar|encuentra|encontrar)\s+(?:(?:the|a|my|mis|mi|la|el|un|una)\s+)?(?:studio\s+)?(?:projects?|inquir(?:y|ies)|galler(?:y|ies)|sessions?|proyectos?|consultas?|galerias?|sesion(?:es)?)\b/i.test(q.trim());
  }
  function toolCommand(){
    if(!asking()||drafting())return false;
    const nav=window.MonseStudioNavigation;
    return nav?!!nav.toolRequest(prompt.value):prompt.value.trim().toLowerCase()==='show me studio tools';
  }
  function nextCommand(){
    if(!asking()||drafting())return false;
    const attention=window.MonseStudioAttention;
    return attention?attention.matches(prompt.value):/^what should i do next[? ]*$/i.test(prompt.value.trim());
  }
  function buttons(){
    const local=finderCommand()||toolCommand()||nextCommand()||musicCommand()||localProtocol()||localFinance()||localCommand();
    generate.disabled=busy||processing||!prompt.value.trim()||(!local&&(cloudBlocked()||(asking()?!chatReady:!ready||!selected().length)));
    generate.textContent=local?'Run locally':cloudBlocked()?'Groq unavailable':drafting()?'Write response':asking()?'Send to Ash':'Generate preview';
    review.disabled=busy||!proposal;
    if(testGroqButton)testGroqButton.disabled=busy||checking||!diagnosticsReady;
    if(testVisionButton)testVisionButton.disabled=busy||checking||!diagnosticsReady;
    mode.disabled=busy;
    tone.disabled=busy;photoInput.disabled=busy||processing||photos.length>=3;clearPhotos.disabled=busy;newChat.disabled=busy||processing;
    previews.querySelectorAll('button').forEach(b=>b.disabled=busy||processing);
    dialog.dispatchEvent(new CustomEvent('ace:busy',{detail:{busy}}));
  }
  function selected(){return [...fileArea.querySelectorAll('input:checked')].map(input=>input.value);}
  function clearProposal(){proposal=null;signature=null;proposalArea.hidden=true;diff.replaceChildren();result.hidden=true;link.removeAttribute('href');buttons();}
  function photoInfo(message,error=false){photoStatus.textContent=message;photoStatus.dataset.error=String(error);}
  function renderPhotos(){
    previews.replaceChildren();$('acePhotoCount').textContent=photos.length+' / 3';clearPhotos.hidden=!photos.length;
    photos.forEach((photo,i)=>{
      const card=document.createElement('div'),img=document.createElement('img'),name=document.createElement('span'),remove=document.createElement('button');
      card.className='ace-photo-card';img.src=photo.url;img.alt='Reference '+(i+1);name.textContent=photo.name;
      remove.type='button';remove.className='ace-secondary';remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+photo.name);
      remove.addEventListener('click',()=>{photos.splice(i,1);renderPhotos();clearProposal();});
      card.append(img,name,remove);previews.append(card);
    });buttons();
  }
  function resetPhotos(){photoGeneration++;processing=false;photos=[];photoInput.value='';photoInfo('');renderPhotos();}
  async function resizePhoto(file){
    if(!file.type.startsWith('image/')&&!/\.(heic|heif|jpg|jpeg|png|webp)$/i.test(file.name))throw Error('Choose a photo or screenshot.');
    if(file.size>20*1024*1024)throw Error('Choose a photo smaller than 20 MB.');
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('This photo could not be opened. Try a JPEG, PNG or WebP screenshot.'));img.src=url;});
      if(!img.naturalWidth||!img.naturalHeight)throw Error('This image is not readable.');
      const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image resizing is unavailable in this browser.');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      let result=canvas.toDataURL('image/jpeg',.86);
      for(const q of [.75,.62,.48,.36]){if(result.length<=700000)break;result=canvas.toDataURL('image/jpeg',q);}
      if(!result.startsWith('data:image/jpeg;base64,')||result.length>700000)throw Error('This photo is too large after resizing. Try a smaller screenshot.');
      return {name:file.name.slice(0,100)||'Photo',url:result};
    }finally{URL.revokeObjectURL(url);}
  }
  photoInput.addEventListener('change',async()=>{
    if(busy||processing||workspace.hidden)return;
    const list=[...photoInput.files],room=3-photos.length,run=++photoGeneration;photoInput.value='';processing=true;buttons();
    const errors=[];if(list.length>room)errors.push('Only three photos can be attached.');
    photoInfo('Preparing photos…');
    for(const file of list.slice(0,room)){
      try{const photo=await resizePhoto(file);if(run!==photoGeneration||workspace.hidden)return;photos.push(photo);}
      catch(error){errors.push(file.name.slice(0,80)+': '+error.message);}
    }
    if(run!==photoGeneration)return;processing=false;renderPhotos();clearProposal();photoInfo(errors.join(' ')||'Photos ready to send.',!!errors.length);
  });
  clearPhotos.addEventListener('click',()=>{resetPhotos();clearProposal();});
  newChat.addEventListener('click',()=>{history=[];conversation.replaceChildren();prompt.value='';resetPhotos();clearProposal();inform('New conversation.');prompt.focus();});
  async function copyReply(text,button){
    try{await navigator.clipboard.writeText(text);button.textContent='Copied!';}
    catch{const selection=window.getSelection();const range=document.createRange();range.selectNodeContents(button.previousElementSibling);selection.removeAllRanges();selection.addRange(range);button.textContent='Text selected — copy it';}
  }
  function renderTurn(role,message,meta='',actions=[]){
    const turn=document.createElement('div'),name=document.createElement('strong'),copy=document.createElement('p');
    turn.className='ace-turn ace-turn-'+role;name.textContent=role==='user'?'You':'Ash';copy.textContent=message;
    turn.append(name,copy);
    if(meta){const info=document.createElement('span');info.className='ace-turn-meta';info.textContent=meta;turn.append(info);}
    if(role==='assistant'){const button=document.createElement('button');button.className='ace-secondary ace-copy';button.type='button';button.textContent='Copy response';button.addEventListener('click',()=>copyReply(message,button));turn.append(button);}
    if(role==='assistant'&&actions.length){const links=document.createElement('div');links.className='ace-protocol-links';for(const action of actions){const a=document.createElement('a');a.className='ace-link';a.href=action.href;a.textContent=action.label;
      if(action.toolId||action.externalToolId)a.addEventListener('click',e=>{
        if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        if(workspace.hidden||workspace.classList.contains('hidden')){e.preventDefault();return;}
        if(action.externalToolId)window.MonseStudioNavigation?.rememberExternal(action.externalToolId);
        else if(window.MonseStudioNavigation?.openTool(action.toolId,()=>dialog.close()))e.preventDefault();
      });
      links.append(a);}turn.append(links);}
    conversation.append(turn);
    while(conversation.children.length>14)conversation.firstElementChild.remove();
    conversation.scrollTop=conversation.scrollHeight;
  }
  function syncMode(){
    const chat=asking(),draft=drafting();conversation.hidden=!chat;editOptions.hidden=chat;$('aceChatTools').hidden=!chat;$('aceToneWrap').hidden=!draft;
    $('acePromptLabel').textContent=draft?'What should Ash write?':chat?'What is on your mind?':'What would you like to change?';
    prompt.placeholder=draft?'Explain the situation, paste a message or attach a screenshot. Tell Ash what you want to say…':chat?'Ask Ash a question, or try “What’s in Studio?”…':'Describe the change or attach a design reference…';
    generate.textContent=draft?'Write response':chat?'Send to Ash':'Generate preview';
    modeNote.textContent=draft?'Ash drafts a reply for you to review and copy. He never sends it to anyone.':chat?'Ask Ash questions, draft replies or run private local protocols. Text, photos and website previews use Groq only. Switch to Edit website to create a reviewable proposal.':'Ash prepares a preview for your approval. Nothing is published automatically.';
    clearProposal();buttons();
  }
  async function api(body){
    const auth=await window.MonseStudioAuth.headers();
    const response=await fetch('/api/ace',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...auth},body:JSON.stringify(body)});
    let payload;
    try{payload=await response.json();}catch{throw new Error('Ash’s server connection is not active yet. Check the Pages Functions deployment.');}
    if(!response.ok){
      const message=payload.error||'Ash could not complete this request.';
      const error=new Error(message);error.groqIssue=payload.groqIssue;throw error;
    }
    return payload;
  }
  function recommendations(){
    const q=prompt.value.toLowerCase();
    let paths;
    if(/header|navigation|nav bar|menu|mobile header/.test(q))paths=['monse-header.css','mobile-brand.css','index.html'];
    else if(/admin|studio dashboard/.test(q))paths=['admin.css','cinematic-noir.css'];
    else if(/client|gallery|galleries/.test(q))paths=['client-gallery.css','client.css','dashboard.css'];
    else if(/contact|firework/.test(q))paths=['contact.html','contact.css','contact-fireworks-mobile.js'];
    else if(/portfolio/.test(q))paths=['portfolio.html','portfolio.css'];
    else if(/about|bio/.test(q))paths=['about.html','about.css'];
    else if(/booking|reservation|session price|pricing/.test(q))paths=['booking.html','booking.css','contact.html'];
    else if(/footer/.test(q))paths=['footer-video.css','footer-video.js','index.html'];
    else paths=['index.html','style.css','mobile-brand.css'];
    return paths.filter(p=>available.includes(p));
  }
  function suggest(){if(manualFiles)return;const choice=new Set(recommendations());fileArea.querySelectorAll('input').forEach(i=>i.checked=choice.has(i.value));buttons();}
  function renderFiles(){
    fileArea.replaceChildren();
    for(const name of available){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=name;
      input.addEventListener('change',()=>{manualFiles=true;if(selected().length>3){input.checked=false;inform('Choose no more than three files.',true);}clearProposal();buttons();});
      label.append(input,document.createTextNode(name));fileArea.append(label);
    }
    suggest();
  }
  function setBusy(value){busy=value;prompt.disabled=value;fileArea.querySelectorAll('input').forEach(i=>i.disabled=value);buttons();}
  function clearSession(){
    epoch++;busy=false;checking=false;ready=false;chatReady=false;groqReady=false;diagnosticsReady=false;providerInfo('Not checked');manualFiles=false;available=[];history=[];prompt.value='';fileArea.replaceChildren();conversation.replaceChildren();mode.value='ask';resetPhotos();syncMode();
    dialog.dispatchEvent(new Event('ace:signout'));if(dialog.open)dialog.close();
  }
  async function open(voiceSettings=false){
    if(workspace.hidden)return;
    if(!dialog.open)dialog.showModal();
    if(voiceSettings){$('aceVoiceSettings').open=true;const natural=$('aceNaturalVoice');(natural&&!natural.disabled?natural:$('aceVoiceTest'))?.focus();}
    if(busy||checking)return;
    const run=++epoch;
    checking=true;ready=false;chatReady=false;groqReady=false;diagnosticsReady=false;setup.hidden=true;providerInfo('Checking AI configuration…');buttons();
    inform('Checking cloud connection. Local studio commands and voice settings are available now.');
    try{
      const data=await api({action:'status'});
      if(run!==epoch||workspace.hidden)return;
      available=data.files||[];renderFiles();diagnosticsReady=data.apiVersion==='groq-only-v3'&&data.primaryProvider==='groq';
      dialog.dispatchEvent(new CustomEvent('ace:speech-config',{detail:{enabled:diagnosticsReady&&data.speechEnabled===true}}));
      groqReady=diagnosticsReady&&!!data.configured?.groq;chatReady=groqReady;ready=chatReady&&!!data.configured?.github;
      if(!diagnosticsReady)providerInfo('Ash backend update pending · deploy the latest main commit','warning');
      else if(groqReady)providerInfo('Groq key configured · select Test Groq to verify');
      else providerInfo(issueLabels.missing_secret,'warning');
      if(chatReady)inform('Groq is configured for chat, photos and website previews. Local commands and device voice remain available.');
      else {inform(diagnosticsReady?'Setup required: add the encrypted Groq secret.':'Refresh after the Groq-only backend is deployed. Private local commands remain available.',true);setup.hidden=false;}
      if(!data.configured?.github)setup.hidden=false;
    }catch(error){if(run===epoch){dialog.dispatchEvent(new CustomEvent('ace:speech-config',{detail:{enabled:false}}));inform(error.message,true);setup.hidden=false;}}
    finally{if(run===epoch){checking=false;buttons();}}
  }
  testGroqButton?.addEventListener('click',async()=>{
    if(busy||checking||!diagnosticsReady||workspace.hidden)return;
    const run=epoch;setBusy(true);providerInfo('Testing Groq directly…');
    try{
      const data=await api({action:'test_groq'});
      if(run!==epoch||workspace.hidden)return;
      if(data.connected===true&&data.provider==='groq')providerInfo('Groq active · '+data.model+' · live test passed','online');
      else providerInfo('Groq test failed · '+(issueLabels[data.issue]||'Unknown provider error.'),'warning');
    }catch(error){if(run===epoch)providerInfo('Groq test failed · '+error.message,'warning');}
    finally{if(run===epoch)setBusy(false);}
  });
  testVisionButton?.addEventListener('click',async()=>{
    if(busy||checking||!diagnosticsReady||workspace.hidden)return;
    const run=epoch;setBusy(true);providerInfo('Testing Groq photo analysis with a synthetic image…');
    try{
      const data=await api({action:'test_groq_vision'});
      if(run!==epoch||workspace.hidden)return;
      if(data.connected===true&&data.provider==='groq')providerInfo('Groq photo analysis · '+data.model+' · live test passed','online');
      else providerInfo('Groq photo test failed · '+(issueLabels[data.issue]||'Unknown provider error.'),'warning');
    }catch(error){if(run===epoch)providerInfo('Groq photo test failed · '+error.message,'warning');}
    finally{if(run===epoch)setBusy(false);}
  });
  launch.addEventListener('click',()=>open());
  $('aceBriefingVoiceSettings')?.addEventListener('click',()=>open(true));
  $('aceClose').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{epoch++;busy=false;checking=false;prompt.disabled=false;history=[];conversation.replaceChildren();prompt.value='';resetPhotos();clearProposal();});
  mode.addEventListener('change',()=>{syncMode();suggest();prompt.focus();});
  prompt.addEventListener('input',()=>{clearProposal();suggest();buttons();});
  $('aceAutoFiles').addEventListener('click',()=>{manualFiles=false;clearProposal();suggest();});
  document.querySelectorAll('[data-ace-example]').forEach(button=>button.addEventListener('click',()=>{if(busy)return;prompt.value=button.dataset.aceExample;manualFiles=false;clearProposal();suggest();prompt.focus();}));
  document.querySelectorAll('[data-ace-local]').forEach(button=>button.addEventListener('click',()=>{
    if(busy||processing||workspace.hidden)return;
    mode.value='ask';syncMode();prompt.value=button.dataset.aceLocal;buttons();form.requestSubmit();
  }));
  document.querySelectorAll('[data-ace-protocol]').forEach(button=>button.addEventListener('click',()=>{
    if(busy||processing||workspace.hidden)return;
    const phrase=button.dataset.aceProtocol;
    if(!window.MonseAceProtocols?.matches(phrase)){inform('Local protocols are not loaded. Refresh the dashboard.',true);return;}
    mode.value='ask';syncMode();prompt.value=phrase;buttons();form.requestSubmit();
  }));
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(generate.disabled||workspace.hidden)return;
    const question=prompt.value.trim(),isChat=asking(),isDraft=drafting(),images=photos.map(p=>p.url);
    if(finderCommand()){
      const answer=window.MonseStudioFinder?.answer(question,{active:!workspace.hidden,snapshot:window.MonseStudioRecords?.snapshot()})||
        {text:'Local Studio lookup did not load. Refresh Studio; this request was not sent to cloud AI.',actions:[]};
      renderTurn('user',question,'Private Studio lookup');
      renderTurn('assistant',answer.text+(images.length?'\nAttached photos were not processed.':''),'Local · read only',answer.actions);
      prompt.value='';resetPhotos();providerInfo('Local mode · private Studio lookup','alternate');inform('Private lookup complete · no cloud AI request.');buttons();return;
    }
    if(toolCommand()){
      const answer=window.MonseStudioNavigation?.toolAnswer(question,document.documentElement.lang)||
        {text:'The Studio tool directory did not load. Refresh Studio and try again.',actions:[]};
      renderTurn('user',question,'Find a Studio tool');
      renderTurn('assistant',answer.text+(images.length?'\nAttached photos were not processed.':''),'Local · no records accessed',answer.actions);
      prompt.value='';resetPhotos();inform('Studio tool lookup · no cloud AI request.');voiceReply(answer.text,true);buttons();return;
    }
    if(nextCommand()){
      const answer=window.MonseStudioAttention?.answer(question,document.documentElement.lang)||
        {text:'I couldn’t verify your Studio priorities. Refresh Studio and try again.',actions:[]};
      renderTurn('user',question,'Studio priorities');
      renderTurn('assistant',answer.text+(images.length?'\nAttached photos were not processed.':''),'Local · read only',answer.actions);
      prompt.value='';resetPhotos();inform('Studio priorities · no cloud AI request.');buttons();return;
    }
    if(musicCommand()){
      const generation=epoch;setBusy(true);
      renderTurn('user',question,'Apple Music · local control');
      try{
        const answer=await studioMusic?.run(question)||'Apple Music is unavailable on this page.';
        if(generation!==epoch||workspace.hidden)return;
        renderTurn('assistant',answer+(images.length?'\nAttached photos were not processed.':''),'Apple Music');
        prompt.value='';resetPhotos();inform('Local music command · no cloud AI request.');
      }finally{if(generation===epoch)setBusy(false);}
      return;
    }
    if(localProtocol()){
      const answer=window.MonseAceProtocols.answer(question,{provider:lastProviderCheck});
      if(!answer)return;
      renderTurn('user',question,'Private local protocol');
      renderTurn('assistant',answer.text+(images.length?'\nAttached photos were not processed.':''),'Local · read only',answer.actions);
      prompt.value='';resetPhotos();inform('Protocol complete · no cloud AI request.');voiceReply(answer.text,true);buttons();return;
    }
    if(localFinance()){
      // Keep both the question and answer out of the cloud history and voice API.
      const answer=window.MonseFinanceLocal.answer(question);
      renderTurn('user',question,'Private financial review');
      renderTurn('assistant',answer+(images.length?'\nImages are not processed in private financial mode.':''));
      prompt.value='';resetPhotos();providerInfo('Local mode · private financial review','alternate');inform('Private financial review · no cloud AI request.');buttons();return;
    }
    if(localCommand()){
      const answer=window.MonseAceLocal.answer(question);
      if(!answer)return;
      renderTurn('user',question,'Local studio command');
      renderTurn('assistant',answer+(images.length?'\nAttached photos were not processed locally.':''));
      prompt.value='';resetPhotos();providerInfo('Local mode · studio command','alternate');inform('Local command complete · no cloud AI request.');voiceReply(answer,true);buttons();return;
    }
    if(cloudBlocked()){inform('Groq is not available for this request. Check the connection; local protocols still work.',true);buttons();return;}
    clearProposal();setBusy(true);const run=epoch;
    inform(isChat?'Ash is thinking…':'Reviewing the selected files and preparing a proposed edit…');
    try{
      if(isChat){
        // Conversation is kept in memory during this studio session only.
        const messages=[...history.slice(-6),{role:'user',content:question}];
        const data=await api({action:'ask',messages,intent:isDraft?'draft':'chat',tone:tone.value,images});
        if(run!==epoch||workspace.hidden)return;
        if(typeof data.answer!=='string'||!data.answer.trim())throw new Error('Ash returned an empty answer. Please try again.');
        const answer=data.answer.trim();
        renderTurn('user',question,[isDraft?tone.options[tone.selectedIndex].text:'',images.length?images.length+' reference photo'+(images.length===1?'':'s'):''].filter(Boolean).join(' · '));showProvider(data,images.length>0);renderTurn('assistant',answer,data.provider==='groq'?'Groq':'');
        history=[...messages,{role:'assistant',content:answer}].slice(-6);
        prompt.value='';inform(isDraft?'Draft ready. Copy it or ask Ash to revise it.':'Ready for your next message.');voiceReply(answer);return;
      }
      const data=await api({action:'plan',prompt:question,paths:selected(),images});
      if(run!==epoch||workspace.hidden)return;
      showProvider(data,images.length>0);
      if(!data.proposal){const message=data.summary||'Ash needs more information.';inform(message,true);voiceReply(message);return;}
      proposal=data.proposal;signature=data.signature;summary.textContent=proposal.summary;
      for(const edit of proposal.edits){
        const section=document.createElement('section'),heading=document.createElement('h4'),before=document.createElement('pre'),after=document.createElement('pre');
        heading.textContent=edit.path;before.className='ace-before';before.textContent='− Before\n'+edit.before;
        after.className='ace-after';after.textContent='+ Proposed\n'+edit.after;section.append(heading,before,after);diff.append(section);
      }
      proposalArea.hidden=false;inform('Preview ready. Inspect the proposed changes before creating a review branch.');proposalArea.scrollIntoView({block:'nearest'});
      voiceReply(proposal.summary+' Your preview is ready to review. Nothing has been published.');
    }catch(error){if(run===epoch){if(error.groqIssue)providerInfo('Groq unavailable · '+(issueLabels[error.groqIssue]||'Unknown provider error.'),'warning');inform(error.message,true);voiceReply(error.message,true);}}
    finally{if(run===epoch)setBusy(false);}
  });
  review.addEventListener('click',async()=>{
    if(!proposal||busy||workspace.hidden)return;
    setBusy(true);const run=epoch;inform('Creating an isolated GitHub review…');
    try{
      const data=await api({action:'review',proposal,signature});
      if(run!==epoch||workspace.hidden)return;
      const expected='https://github.com/monsesfiles/monsemedia/pull/';
      if(typeof data.url!=='string'||!data.url.startsWith(expected))throw new Error('Review created; find it in the repository’s pull requests.');
      link.href=data.url;link.textContent='Open review #'+data.number+' ↗';result.hidden=false;
      proposal=null;signature=null;
      const message='Review created. Nothing was published. Open GitHub to inspect and merge the changes when ready.';
      inform(message);voiceReply(message);
    }catch(error){if(run===epoch){inform(error.message,true);voiceReply(error.message,true);}}
    finally{if(run===epoch)setBusy(false);}
  });
  new MutationObserver(()=>{if(workspace.hidden)clearSession();}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  syncMode();buttons();
})();



