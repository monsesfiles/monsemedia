/* Private Studio Gmail panel. No email headers, drafts or account IDs enter Ash cloud chat. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const panel=$('studioGmail'),workspace=$('workspace'),dialog=$('aceDialog');
if(!panel||!workspace||!dialog)return;
const status=$('studioGmailStatus'),accounts=$('studioGmailAccounts'),refresh=$('studioGmailRefresh');
const key='monse.studio.gmail.oauth.v1', slots={personal:'Personal',school:'School'};
let epoch=0, unlocked=false, busy=false, ready=false, canUpgrade=false, known=[], done=false;
const node=(tag,value)=>{const el=document.createElement(tag);if(value!=null)el.textContent=value;return el;};
function button(label,fn){const el=node('button',label);el.type='button';el.className='ace-secondary';el.addEventListener('click',fn);return el;}
const locationState=new URLSearchParams(location.hash.slice(1));
const redirectResult=locationState.has('gmail_state')?{
  state:locationState.get('gmail_state'),code:locationState.get('gmail_code'),cancelled:locationState.get('gmail_status')==='cancelled'
}:null;
if(redirectResult)history.replaceState(history.state,'',location.pathname+location.search);
function matchState(){
  if(!redirectResult)return false;
  try{
    const expected=sessionStorage.getItem(key);sessionStorage.removeItem(key);
    return typeof expected==='string'&&expected===redirectResult.state;
  }catch{return false;}
}
const validReturn=matchState();
async function api(body){
  const client=await window.MonseAPI.deliveryClient(),{data}=await client.auth.getSession();
  if(!data?.session?.access_token)throw new Error('Sign in to Studio again.');
  const response=await fetch('/api/studio-gmail',{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  let value;
  try{value=await response.json();}catch{throw new Error('Studio Gmail is not deployed yet.');}
  if(!response.ok)throw new Error(value.error||'Gmail is temporarily unavailable.');
  return value;
}
async function perform(fn,options={}){
  if(busy||workspace.hidden)return;
  busy=true;const run=epoch;
  status.textContent=options.loading||'Working…';refresh.disabled=true;
  try{await fn(()=>!workspace.hidden&&epoch===run);}
  catch(error){if(!workspace.hidden&&epoch===run)status.textContent=error.message;}
  finally{if(epoch===run){busy=false;refresh.disabled=false;}}
}
function headerRecipient(from){
  const candidates=String(from||'').match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig);
  return candidates?.[candidates.length-1]||'';
}
function showComposer(container,item){
  container.replaceChildren();
  const title=node('h4',item.isNew?'New local email draft':'Local reply draft');
  const note=node('p','Edit before copying. This draft is not sent, uploaded, or saved to Gmail. Verify the recipient in Gmail. No Groq processing.');
  note.className='ace-note';
  const field=(name,value,tag='input')=>{
    const label=node('label',name),input=node(tag);
    label.className='ace-label';input.value=value;input.autocomplete='off';input.maxLength=tag==='textarea'?5000:255;
    if(tag==='input'){input.className='ace-mode';if(name==='Recipient')input.type='email';}
    label.append(input);container.append(label);return input;
  };
  container.append(title,note);
  const recipient=field('Recipient',headerRecipient(item.from));
  const subject=field('Subject',item.isNew?'':/^re\s*:/i.test(item.subject)?item.subject:'Re: '+(item.subject||'(No subject)'));
  const body=field('Draft message',item.isNew?'Hi,\n\n\n\nBest,\nMonsé':'Hi,\n\nThank you for reaching out.\n\nBest,\nMonsé','textarea');
  const outcome=node('p');outcome.setAttribute('role','status');
  container.append(button('Copy draft',async()=>{
    const data=['To: '+recipient.value,'Subject: '+subject.value,'',body.value].join('\n');
    try{await navigator.clipboard.writeText(data);outcome.textContent='Draft copied. Paste and review it in Gmail.';}
    catch{outcome.textContent='Clipboard unavailable. Select the fields and copy them manually.';}
  }),button('Discard local draft',()=>container.replaceChildren()),outcome);
  body.focus();
}
function renderInbox(section,account,data){
  const {slot,email}=account;
  section.replaceChildren();
  const help=node('p',data.unread===null?'Unread count unavailable.':data.unread+' unread in this inbox.');
  help.className='ace-note';section.append(help);
  const forGmail=node('a','Open Gmail inbox ↗');
  forGmail.href='https://mail.google.com/mail/u/?authuser='+encodeURIComponent(email)+'#inbox';forGmail.target='_blank';forGmail.rel='noopener noreferrer';forGmail.className='ace-link';
  section.append(forGmail);
  const draft=node('div'),selected=new Map();
  const groups={attention:'Needs attention',review:'Possible cleanup · review first',inbox:'Other unread mail'};
  for(const [name,label] of Object.entries(groups)){
    const set=data.items.filter(item=>item.group===name);
    if(!set.length)continue;
    section.append(node('h4',label));
    const list=node('ul');
    for(const item of set){
      const li=node('li');li.append(node('strong',item.subject||'(No subject)'));
      const date=item.time?new Intl.DateTimeFormat(undefined,{dateStyle:'short'}).format(item.time):'';
      const meta=node('p',[item.from,date].filter(Boolean).join(' · '));meta.className='ace-note';li.append(meta);
      li.append(button('Draft reply',()=>showComposer(draft,item)));
      if(name==='review'&&typeof item.selection==='string'){
        const label=node('label',' Select '+(item.subject||'(No subject)')+' for archive review');
        const box=node('input');box.type='checkbox';
        label.prepend(box);li.append(label);
        box.addEventListener('change',()=>{if(box.checked)selected.set(item.selection,item.subject);else selected.delete(item.selection);});
      }
      list.append(li);
    }
    section.append(list);
  }
  if(data.items.some(item=>typeof item.selection==='string')){
    section.append(button('Archive selected (removes from inbox only)',()=>{
      if(!selected.size){status.textContent='Select one or more cleanup suggestions first.';return;}
      const items=[...selected.entries()];
      const names=items.map(([,subject])=>'• '+(subject||'(No subject)')).join('\n');
      if(!window.confirm('Archive these '+items.length+' selected emails in '+email+'? They will leave the inbox but will not be deleted.\n\n'+names))return;
      perform(async alive=>{
        const result=await api({action:'archive',slot,selections:items.map(([token])=>token),confirmed:true});
        if(alive()){
          section.replaceChildren(node('p','Archived '+result.archived+' selected emails. View unread mail again to refresh.'));
          status.textContent='Only the selected emails were archived.';
        }
      });
    }));
  }
  if(!data.items.length)section.append(node('p','No recent unread messages were found.'));
  section.append(draft);
}
function render(){
  accounts.replaceChildren();
  if(!ready)return;
  for(const [slot,name] of Object.entries(slots)){
    const row=node('section'),title=node('h4',name+' Gmail'),connected=known.find(a=>a.slot===slot),inbox=node('div'),draft=node('div');
    row.append(title);
    if(connected){
      row.append(node('p',connected.email),button('New '+name.toLowerCase()+' email draft',()=>showComposer(draft,{isNew:true,from:'',subject:''})));
      row.append(button('View unread '+name.toLowerCase()+' mail',()=>perform(async alive=>{
        const result=await api({action:'inbox',slot});if(alive()){renderInbox(inbox,connected,result);status.textContent='Showing up to 12 recent unread headers. Review before acting.';}
      })),button('Disconnect '+name.toLowerCase()+' Gmail',()=>{
        if(!window.confirm('Disconnect '+connected.email+' and revoke Studio Gmail access?'))return;
        perform(async alive=>{await api({action:'disconnect',slot});if(alive())await load(alive);status.textContent=alive()?'Mailbox disconnected.':status.textContent;});
      }));
    }
    const connect=upgrade=>perform(async alive=>{
      const data=await api({action:'begin',slot,archive:upgrade});if(!alive())return;
      const url=new URL(data.url);
      if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw new Error('Unexpected Google consent link.');
      sessionStorage.setItem(key,data.state);location.assign(url.href);
    });
    row.append(button((connected?'Reconnect ':'Connect ')+name.toLowerCase()+' Gmail',()=>connect(false)));
    if(canUpgrade&&connected&&connected.access_mode!=='archive'){
      row.append(button('Allow manual archive for '+name.toLowerCase()+' Gmail',()=>{
        if(window.confirm('Google requires broader Gmail modify access. Studio will use it only to archive cleanup suggestions you select and confirm. It will never send, delete, or automatically archive mail. Continue to Google?'))connect(true);
      }));
    }
    row.append(draft,inbox);accounts.append(row);
  }
}
async function load(alive){
  const data=await api({action:'status'});
  if(!alive())return;
  ready=data.configured===true;canUpgrade=data.archiveEnabled===true;known=Array.isArray(data.accounts)?data.accounts:[];
  render();
  status.textContent=ready?'Connect each Google account separately.':'Gmail setup isn’t configured on this Studio site yet.';
}
function clear(){epoch++;busy=false;ready=false;canUpgrade=false;known=[];accounts.replaceChildren();status.textContent='';refresh.disabled=false;}
function sync(){
  if(workspace.hidden){if(unlocked)clear();unlocked=false;return;}
  if(unlocked)return;unlocked=true;
  if(redirectResult&&!done){
    done=true;
    if(!dialog.open)dialog.showModal();
    panel.open=true;
    perform(async alive=>{
      await load(alive);if(!alive())return;
      if(!validReturn){status.textContent='This Gmail setup did not start in this tab. Start again in Studio.';return;}
      if(redirectResult.cancelled){status.textContent='Google consent was cancelled or blocked. No account was connected.';return;}
      const result=await api({action:'complete',state:redirectResult.state,code:redirectResult.code});
      if(alive()){await load(alive);if(alive())status.textContent='Connected '+result.email+'.';}
    });
  }
}
refresh.addEventListener('click',()=>perform(load));
panel.addEventListener('toggle',()=>{if(panel.open&&!ready)perform(load);});
dialog.addEventListener('close',()=>{clear();panel.open=false;});
new MutationObserver(sync).observe(workspace,{attributeFilter:['hidden']});
sync();
})();
