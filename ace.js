/* Monse Media — ACE studio assistant, loaded only on the admin page. */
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
  let proposal=null, signature=null, available=[],manualFiles=false,ready=false,chatReady=false,busy=false,checking=false,epoch=0,history=[],photos=[],processing=false,photoGeneration=0;
  const asking=()=>mode.value!=='edit';
  const drafting=()=>mode.value==='draft';
  function inform(message,error=false){status.textContent=message;status.dataset.error=String(error);}
  function voiceReply(message,local=false){
    if(dialog.open&&!workspace.hidden)dialog.dispatchEvent(new CustomEvent('ace:reply',{detail:{text:String(message),local}}));
  }
  function localExecutive(){return asking()&&!drafting()&&!!window.MonseAceExecutive?.matches(prompt.value);}
  function localFinance(){return asking()&&!drafting()&&!!window.MonseFinanceLocal?.matches(prompt.value);}
  const quota=()=>window.MonseAceQuota?.resetAt()||0;
  function localCommand(){return asking()&&!drafting()&&!!window.MonseAceLocal?.matches(prompt.value);}
  function buttons(){
    const local=localExecutive()||localFinance()||localCommand();
    generate.disabled=busy||processing||!prompt.value.trim()||(!local&&(!!quota()||(asking()?!chatReady:!ready||!selected().length)));
    generate.textContent=local?'Run locally':quota()?'Cloud AI paused':drafting()?'Write response':asking()?'Send to ACE':'Generate preview';
    review.disabled=busy||!proposal;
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
  function renderTurn(role,message,meta=''){
    const turn=document.createElement('div'),name=document.createElement('strong'),copy=document.createElement('p');
    turn.className='ace-turn ace-turn-'+role;name.textContent=role==='user'?'You':'ACE';copy.textContent=message;
    turn.append(name,copy);
    if(meta){const info=document.createElement('span');info.className='ace-turn-meta';info.textContent=meta;turn.append(info);}
    if(role==='assistant'){const button=document.createElement('button');button.className='ace-secondary ace-copy';button.type='button';button.textContent='Copy response';button.addEventListener('click',()=>copyReply(message,button));turn.append(button);}
    conversation.append(turn);
    while(conversation.children.length>14)conversation.firstElementChild.remove();
    conversation.scrollTop=conversation.scrollHeight;return turn;
  }
  function executiveActions(turn,actions=[]){
    for(const action of actions){
      if(action.href){
        const url=new URL(action.href,location.href);
        if(url.origin!==location.origin||!['http:','https:'].includes(url.protocol))continue;
        const a=document.createElement('a');a.className='ace-link';a.textContent=action.label;a.href=url.href;
        if(action.newTab){a.target='_blank';a.rel='noopener noreferrer';}
        const line=document.createElement('p');line.append(a);turn.append(line);
      }else if(action.run){
        const btn=document.createElement('button'),message=document.createElement('p');
        btn.type='button';btn.className='ace-secondary';btn.textContent=action.label;message.setAttribute('role','status');
        btn.addEventListener('click',async()=>{
          if(workspace.hidden||!dialog.open||!turn.isConnected||btn.disabled)return;
          btn.disabled=true;const run=epoch;
          try{const text=await action.run();if(run===epoch&&!workspace.hidden&&turn.isConnected)message.textContent=text;}
          catch{if(run===epoch&&!workspace.hidden&&turn.isConnected){message.textContent='Could not complete this private action. Check your Studio connection and try again.';btn.disabled=false;}}
        });
        turn.append(btn,message);
      }
    }
    conversation.scrollTop=conversation.scrollHeight;
  }
  function syncMode(){
    const chat=asking(),draft=drafting();conversation.hidden=!chat;editOptions.hidden=chat;$('aceChatTools').hidden=!chat;$('aceToneWrap').hidden=!draft;
    $('acePromptLabel').textContent=draft?'What should ACE write?':chat?'What is on your mind?':'What would you like to change?';
    prompt.placeholder=draft?'Explain the situation, paste a message or attach a screenshot. Tell ACE what you want to say…':chat?'Ask ACE a question…':'Describe the change or attach a design reference…';
    generate.textContent=draft?'Write response':chat?'Send to ACE':'Generate preview';
    modeNote.textContent=draft?'ACE drafts a reply for you to review and copy. She never sends it to anyone.':chat?'Ask questions or share photos with Cloud AI, or run a local studio command. Chat cannot modify your website.':'A preview does not modify your website. The free AI allowance may be limited.';
    clearProposal();buttons();
  }
  async function api(body){
    const client=await window.MonseAPI.deliveryClient();
    const {data,error}=await client.auth.getSession();
    if(error||!data?.session?.access_token)throw new Error('Please sign in to your studio again.');
    const response=await fetch('/api/ace',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Authorization':'Bearer '+data.session.access_token},body:JSON.stringify(body)});
    let payload;
    try{payload=await response.json();}catch{throw new Error('ACE’s server connection is not active yet. Check the Pages Functions deployment.');}
    if(!response.ok){
      if(window.MonseAceQuota?.isDailyLimit(payload))throw new Error(window.MonseAceQuota.remember(payload.resetAt));
      throw new Error(payload.error||'ACE could not complete this request.');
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
    epoch++;busy=false;checking=false;ready=false;chatReady=false;manualFiles=false;available=[];history=[];prompt.value='';fileArea.replaceChildren();conversation.replaceChildren();mode.value='ask';resetPhotos();syncMode();
    dialog.dispatchEvent(new Event('ace:signout'));if(dialog.open)dialog.close();
  }
  async function open(voiceSettings=false){
    if(workspace.hidden)return;
    if(!dialog.open)dialog.showModal();
    if(voiceSettings){$('aceVoiceSettings').open=true;$('aceVoiceSelect').focus();}
    if(busy||checking)return;
    const run=++epoch;
    checking=true;ready=false;chatReady=false;setup.hidden=true;buttons();
    inform('Checking cloud connection. Local studio commands and voice settings are available now.');
    try{
      const data=await api({action:'status'});
      if(run!==epoch||workspace.hidden)return;
      available=data.files||[];renderFiles();chatReady=!!data.configured?.ai;ready=chatReady&&!!data.configured?.github;
      if(ready)inform(quota()?'Local mode. Voice settings and studio commands are available.':'Cloud AI configured. Local studio commands also available.');
      else {inform('Setup required: '+[!data.configured?.ai?'Cloudflare AI':null,!data.configured?.github?'GitHub repository credential':null].filter(Boolean).join(' and ')+'.'+(chatReady?' Chat and response writing require available cloud allowance.':''),true);setup.hidden=false;}
    }catch(error){if(run===epoch){inform(error.message,true);setup.hidden=false;}}
    finally{if(run===epoch){checking=false;buttons();}}
  }
  launch.addEventListener('click',()=>open());
  $('aceBriefingVoiceSettings')?.addEventListener('click',()=>open(true));
  document.addEventListener('ace:quota-change',()=>{
    if(!quota()&&/free AI allowance has been used up|Cloud AI is paused until/i.test(status.textContent))inform('The quota reset time has passed. You can retry cloud AI.');
    buttons();
  });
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
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(generate.disabled||workspace.hidden)return;
    const question=prompt.value.trim(),isChat=asking(),isDraft=drafting(),images=photos.map(p=>p.url);
    if(localExecutive()){
      clearProposal();setBusy(true);const run=epoch;
      renderTurn('user',question,'Private Studio command');
      try{
        const answer=await window.MonseAceExecutive.answer(question);
        if(run!==epoch||workspace.hidden)return;
        const turn=renderTurn('assistant',answer.text+(images.length?'\nAttached photos were not processed.':''),'Private · no cloud AI');
        executiveActions(turn,answer.actions);
        if(answer.speak===true)voiceReply(answer.text,true);
        prompt.value='';resetPhotos();inform('Private Studio command complete · no cloud AI request.');
      }catch{if(run===epoch&&!workspace.hidden){renderTurn('assistant','Could not complete this private command. Check your Studio connection.');inform('Private command unavailable.',true);}}
      finally{if(run===epoch)setBusy(false);}
      return;
    }
    if(localFinance()){
      // Keep both the question and answer out of the cloud history and voice API.
      const answer=window.MonseFinanceLocal.answer(question);
      renderTurn('user',question,'Private financial review');
      renderTurn('assistant',answer+(images.length?'\nImages are not processed in private financial mode.':''));
      prompt.value='';resetPhotos();inform('Private financial review · no cloud AI request.');buttons();return;
    }
    if(localCommand()){
      const answer=window.MonseAceLocal.answer(question);
      if(!answer)return;
      renderTurn('user',question,'Local studio command');
      renderTurn('assistant',answer+(images.length?'\nAttached photos were not processed locally.':''));
      prompt.value='';resetPhotos();inform('Local command complete · no cloud AI request.');voiceReply(answer,true);buttons();return;
    }
    if(quota()){inform(window.MonseAceQuota.message(),true);buttons();return;}
    clearProposal();setBusy(true);const run=epoch;
    inform(isChat?'ACE is thinking…':'Reviewing the selected files and preparing a proposed edit…');
    try{
      if(isChat){
        // Conversation is kept in memory during this studio session only.
        const messages=[...history.slice(-6),{role:'user',content:question}];
        const data=await api({action:'ask',messages,intent:isDraft?'draft':'chat',tone:tone.value,images});
        if(run!==epoch||workspace.hidden)return;
        if(typeof data.answer!=='string'||!data.answer.trim())throw new Error('ACE returned an empty answer. Please try again.');
        const answer=data.answer.trim();
        renderTurn('user',question,[isDraft?tone.options[tone.selectedIndex].text:'',images.length?images.length+' reference photo'+(images.length===1?'':'s'):''].filter(Boolean).join(' · '));renderTurn('assistant',answer);
        history=[...messages,{role:'assistant',content:answer}].slice(-6);
        prompt.value='';inform(isDraft?'Draft ready. Copy it or ask ACE to revise it.':'Ready for your next message.');voiceReply(answer);return;
      }
      const data=await api({action:'plan',prompt:question,paths:selected(),images});
      if(run!==epoch||workspace.hidden)return;
      if(!data.proposal){const message=data.summary||'ACE needs more information.';inform(message,true);voiceReply(message);return;}
      proposal=data.proposal;signature=data.signature;summary.textContent=proposal.summary;
      for(const edit of proposal.edits){
        const section=document.createElement('section'),heading=document.createElement('h4'),before=document.createElement('pre'),after=document.createElement('pre');
        heading.textContent=edit.path;before.className='ace-before';before.textContent='− Before\n'+edit.before;
        after.className='ace-after';after.textContent='+ Proposed\n'+edit.after;section.append(heading,before,after);diff.append(section);
      }
      proposalArea.hidden=false;inform('Preview ready. Inspect the proposed changes before creating a review branch.');proposalArea.scrollIntoView({block:'nearest'});
      voiceReply(proposal.summary+' Your preview is ready to review. Nothing has been published.');
    }catch(error){if(run===epoch){inform(error.message,true);voiceReply(error.message,true);}}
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



