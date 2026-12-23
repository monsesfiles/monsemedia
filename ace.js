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
  let proposal=null, signature=null, available=[],manualFiles=false,ready=false,chatReady=false,busy=false,epoch=0,history=[];
  const asking=()=>mode.value==='ask';
  function inform(message,error=false){status.textContent=message;status.dataset.error=String(error);}
  function voiceReply(message){
    if(dialog.open&&!workspace.hidden)dialog.dispatchEvent(new CustomEvent('ace:reply',{detail:{text:String(message)}}));
  }
  function buttons(){
    generate.disabled=busy||!prompt.value.trim()||(asking()?!chatReady:!ready||!selected().length);
    review.disabled=busy||!proposal;
    mode.disabled=busy;
    dialog.dispatchEvent(new CustomEvent('ace:busy',{detail:{busy}}));
  }
  function selected(){return [...fileArea.querySelectorAll('input:checked')].map(input=>input.value);}
  function clearProposal(){proposal=null;signature=null;proposalArea.hidden=true;diff.replaceChildren();result.hidden=true;link.removeAttribute('href');buttons();}
  function renderTurn(role,message){
    const turn=document.createElement('div'),name=document.createElement('strong'),copy=document.createElement('p');
    turn.className='ace-turn ace-turn-'+role;name.textContent=role==='user'?'You':'ACE';copy.textContent=message;
    turn.append(name,copy);conversation.append(turn);
    while(conversation.children.length>14)conversation.firstElementChild.remove();
    conversation.scrollTop=conversation.scrollHeight;
  }
  function syncMode(){
    const chat=asking();conversation.hidden=!chat;editOptions.hidden=chat;
    $('acePromptLabel').textContent=chat?'What is on your mind?':'What would you like to change?';
    prompt.placeholder=chat?'Ask ACE a question…':'Make the homepage heading smaller on mobile…';
    generate.textContent=chat?'Send to ACE':'Generate preview';
    modeNote.textContent=chat?'Ask questions or brainstorm changes. Talk mode cannot publish or edit your website.':'A preview does not modify your website. The free AI allowance may be limited.';
    clearProposal();buttons();
  }
  async function api(body){
    const client=await window.MonseAPI.deliveryClient();
    const {data,error}=await client.auth.getSession();
    if(error||!data?.session?.access_token)throw new Error('Please sign in to your studio again.');
    const response=await fetch('/api/ace',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Authorization':'Bearer '+data.session.access_token},body:JSON.stringify(body)});
    let payload;
    try{payload=await response.json();}catch{throw new Error('ACE’s server connection is not active yet. Check the Pages Functions deployment.');}
    if(!response.ok)throw new Error(payload.error||'ACE could not complete this request.');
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
    epoch++;busy=false;ready=false;chatReady=false;manualFiles=false;available=[];history=[];prompt.value='';fileArea.replaceChildren();conversation.replaceChildren();mode.value='edit';syncMode();
    dialog.dispatchEvent(new Event('ace:signout'));if(dialog.open)dialog.close();
  }
  launch.addEventListener('click',async()=>{
    if(workspace.hidden)return;
    if(!dialog.open)dialog.showModal();
    if(busy)return;
    const run=++epoch;
    inform('Checking ACE connections…');setBusy(true);ready=false;chatReady=false;setup.hidden=true;
    try{
      const data=await api({action:'status'});
      if(run!==epoch||workspace.hidden)return;
      available=data.files||[];renderFiles();chatReady=!!data.configured?.ai;ready=chatReady&&!!data.configured?.github;
      if(ready)inform('Connected. Ask a question or describe a website change.');
      else {inform('Setup required: '+[!data.configured?.ai?'Cloudflare AI':null,!data.configured?.github?'GitHub repository credential':null].filter(Boolean).join(' and ')+'.'+(chatReady?' Talk mode is available.':''),true);setup.hidden=false;}
    }catch(error){if(run===epoch){inform(error.message,true);setup.hidden=false;}}
    finally{if(run===epoch)setBusy(false);}
  });
  $('aceClose').addEventListener('click',()=>dialog.close());
  mode.addEventListener('change',()=>{syncMode();suggest();prompt.focus();});
  prompt.addEventListener('input',()=>{clearProposal();suggest();buttons();});
  $('aceAutoFiles').addEventListener('click',()=>{manualFiles=false;clearProposal();suggest();});
  document.querySelectorAll('[data-ace-example]').forEach(button=>button.addEventListener('click',()=>{if(busy)return;prompt.value=button.dataset.aceExample;manualFiles=false;clearProposal();suggest();prompt.focus();}));
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(generate.disabled||workspace.hidden)return;
    const question=prompt.value.trim(),isChat=asking();
    clearProposal();setBusy(true);const run=epoch;
    inform(isChat?'ACE is thinking…':'Reviewing the selected files and preparing a proposed edit…');
    try{
      if(isChat){
        // Conversation is kept in memory during this studio session only.
        const messages=[...history.slice(-6),{role:'user',content:question}];
        const data=await api({action:'ask',messages});
        if(run!==epoch||workspace.hidden)return;
        if(typeof data.answer!=='string'||!data.answer.trim())throw new Error('ACE returned an empty answer. Please try again.');
        const answer=data.answer.trim();
        renderTurn('user',question);renderTurn('assistant',answer);
        history=[...messages,{role:'assistant',content:answer}].slice(-6);
        prompt.value='';inform('Ready for your next question.');voiceReply(answer);return;
      }
      const data=await api({action:'plan',prompt:question,paths:selected()});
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
    }catch(error){if(run===epoch){inform(error.message,true);voiceReply(error.message);}}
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
    }catch(error){if(run===epoch){inform(error.message,true);voiceReply(error.message);}}
    finally{if(run===epoch)setBusy(false);}
  });
  new MutationObserver(()=>{if(workspace.hidden)clearSession();}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  syncMode();buttons();
})();
