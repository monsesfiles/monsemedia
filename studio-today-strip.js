/* Read-only summary of ACE's existing loaded priority counts. No requests,
   additional polling of the network, mutations, client details, or persistence. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),w=$('workspace'),strip=$('studioTodayStrip'),status=$('studioTodayStatus');
  if(!w||!strip||!status)return;
  const items=[...strip.querySelectorAll('[data-today-count]')];
  const keys=items.map(a=>a.dataset.todayCount);
  const active=()=>!w.hidden&&!w.classList.contains('hidden')&&w.dataset.opsSection==='overview';
  const known=n=>Number.isSafeInteger(n)&&n>=0;
  function clear(){
    strip.hidden=true;status.textContent='';
    for(const item of items){item.hidden=true;item.querySelector('[data-today-value]').textContent='';}
  }
  function refresh(){
    if(!active()){clear();return;}
    let counts;
    try{counts=window.MonseAceExecutive?.priority?.().counts;}catch{counts=null;}
    let positive=0,unavailable=0;
    for(const item of items){
      const value=counts?.[item.dataset.todayCount],visible=known(value)&&value>0;
      if(!known(value))unavailable++;
      if(visible)positive++;
      const node=item.querySelector('[data-today-value]');
      const label=visible?String(value):'';
      if(node.textContent!==label)node.textContent=label;
      item.hidden=!visible;
    }
    const message=unavailable===keys.length?'Studio counts not yet available.':
      unavailable?'Some counts are unavailable.':
      positive?'Review items that need attention.':'You’re caught up.';
    if(status.textContent!==message)status.textContent=message;
    strip.hidden=false;
  }
  new MutationObserver(refresh).observe(w,{attributes:true,attributeFilter:['hidden','class','data-ops-section']});
  const inquiries=$('studioInquiryCount');
  if(inquiries)new MutationObserver(refresh).observe(inquiries,{childList:true,subtree:true,characterData:true});
  for(const event of ['monse-workflow-updated','monse-notifications-updated','monse-owner-workspace-change','focus'])window.addEventListener(event,refresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  // Existing producers may reset a loaded count on failure without dispatching
  // an event. Re-read the in-memory snapshot, never a service, while visible.
  setInterval(()=>{if(!document.hidden&&active())refresh();},15000);
  refresh();
})();
