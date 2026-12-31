/* Private Studio only. Bank result is in memory, not in the ledger, localStorage, telemetry or AI. */
(()=>{
 const box=document.getElementById('studioBankSpending'),workspace=document.getElementById('workspace');
 if(!box||!workspace)return;
 const status=box.querySelector('[data-bank-status]'),list=box.querySelector('[data-bank-accounts]'),output=box.querySelector('[data-bank-output]'),
 start=box.querySelector('[data-bank-start]'),end=box.querySelector('[data-bank-end]'),actions=box.querySelector('[data-bank-actions]');
 const signedIn=()=>!workspace.hidden&&!workspace.classList.contains('hidden');
 const dateAt=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
 const el=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};
 const text=(value)=>status.textContent=value;
 const money=cents=>currency.format(cents/100);
 let busy=false,checked=false,configured=false,epoch=0;
 const relevant=()=>signedIn()&&workspace.dataset.opsSection==='finances';
 function clear(){
  epoch++;busy=false;checked=false;configured=false;
  list.replaceChildren();output.replaceChildren();actions.hidden=true;box.removeAttribute('aria-busy');text('');
 }
 async function api(action,body={}){
  const resp=await fetch('/api/studio-banks',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...body})});
  let doc;try{doc=await resp.json();}catch{throw Error('Bank connection setup is not available.');}
  if(!resp.ok)throw Error(doc.error||'Could not complete this request.');
  return doc;
 }
 function renderAccounts(accounts){
  list.replaceChildren();
  for(const a of accounts){
   const line=el('li','');
   line.append(el('span',a.label+(a.last_read_at?' · Last read '+new Date(a.last_read_at).toLocaleString():' · Not read yet')));
   const control=el('button','Disconnect');control.type='button';control.dataset.bankAction='disconnect';control.dataset.bankId=a.id;
   control.setAttribute('aria-label','Disconnect '+a.label);
   line.append(control);list.append(line);
  }
  if(!accounts.length)list.append(el('li','No banks connected.'));
 }
 async function getStatus(){
  const version=epoch,d=await api('status');if(version!==epoch||!relevant())return;
  configured=d.configured===true;
  actions.hidden=!configured;
  text(d.mode==='sandbox'?'Test mode. Only use Plaid’s sample institutions.':'Read-only. Studio can’t move money or make payments.');
  renderAccounts(d.accounts);
 }
 async function run(action,button){
  if(!relevant()||busy)return;
  if(action!=='status'&&!configured)return;
  let id=epoch;
  busy=true;box.setAttribute('aria-busy','true');if(button)button.disabled=true;
  try{
   if(action==='status'){await getStatus();return;}
   if(action==='begin'){
    const d=await api('begin',{confirm:true});
    if(id!==epoch||!relevant())return;
    const url=new URL(d.url);if(url.origin!=='https://secure.plaid.com'||!url.pathname.startsWith('/hl/'))throw Error('Unexpected bank connection link.');
    window.location.assign(url.href);return;
   }
   if(action==='complete'){
    const d=await api('complete');if(id!==epoch||!relevant())return;
    if(d.connected){await getStatus();if(id===epoch&&relevant())text(d.alreadyConnected?'That bank is already connected.':'Bank connected. Choose dates to read spending.');}
    else text(d.pending?'Plaid hasn’t reported a completed connection yet. If you finished linking, try this button again.':'No active bank connection to finish.');
    return;
   }
   if(action==='disconnect'){
    if(!window.confirm('Disconnect this bank from Studio? This does not close your actual bank account.'))return;
    await api('disconnect',{id:button.dataset.bankId,confirm:true});
    if(id!==epoch||!relevant())return;
    output.replaceChildren();await getStatus();return;
   }
   if(action==='summary'){
    if(!start.value||!end.value){text('Select a start and end date.');return;}
    output.replaceChildren();
    const d=await api('summary',{start:start.value,end:end.value});if(id!==epoch||!relevant())return;
    if(d.summary){
     const title=d.partial?'Partial total · some banks unavailable':'Posted spending';
     output.append(el('h4',title+' · '+money(d.summary.spendingCents)));
     const categories=el('ul','');for(const cat of d.summary.categories)categories.append(el('li',cat.label+' · '+money(cat.cents)));output.append(categories);
     const c=d.summary.counts;
     output.append(el('p','Not counted: '+c.transfers+' transfers or card payments, '+c.pending+' pending, '+c.inflows+' credits or inflows, and '+(c.otherCurrency+c.review)+' other or unclassified.'));
     output.append(el('p','This summary is separate from your saved budget and doesn’t include cash purchases.'));
    }
    for(const f of d.failures||[])output.append(el('p',f.label+': '+f.message));
    text(d.summary?'Spending refreshed for '+d.start+' through '+d.end+'.':'No spending available. Check your connections.');
    if(d.summary){
     const refreshed=new Map(d.accounts.map(a=>[a.id,a.lastReadAt]));
     const current=await api('status');if(id===epoch&&relevant())renderAccounts(current.accounts.map(a=>({...a,last_read_at:refreshed.get(a.id)||a.last_read_at})));
    }
   }
  }catch(error){if(id===epoch&&relevant())text(error.message||'Bank connections are temporarily unavailable.');}
  finally{if(id===epoch){busy=false;box.removeAttribute('aria-busy');}if(button)button.disabled=false;}
 }
 function visibility(){
  if(!signedIn()){clear();return;}
  if(!relevant()||checked)return;
  checked=true;
  const today=dateAt();end.value=today;start.value=today.slice(0,8)+'01';start.max=today;end.max=today;
  const u=new URL(window.location.href);
  if(u.searchParams.get('bank')==='return'){u.searchParams.delete('bank');history.replaceState(null,'',u.pathname+u.search+u.hash);}
  void run('status');
 }
 box.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.matches('input[type=date]')){
   e.preventDefault();
   void run('summary',box.querySelector('[data-bank-action=summary]'));
  }
 });
 box.addEventListener('click',e=>{
  const button=e.target.closest('button[data-bank-action]');
  if(button&&box.contains(button))void run(button.dataset.bankAction,button);
 });
 window.addEventListener('pagehide',clear);
 window.addEventListener('pageshow',visibility);
 new MutationObserver(visibility).observe(workspace,{attributes:true,attributeFilter:['hidden','class','data-ops-section']});
 visibility();
})();
