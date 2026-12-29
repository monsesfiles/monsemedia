(()=>{'use strict';
 const panel=document.getElementById('studioHealth'),workspace=document.getElementById('workspace');
 if(!panel||!workspace)return;
 const summary=panel.querySelector('[data-health-summary]'),body=panel.querySelector('[data-health-rows]'),status=panel.querySelector('[data-health-status]'),refresh=panel.querySelector('[data-health-refresh]');
 const captions={healthy:'Healthy',warning:'70% warning',high:'85% high',critical:'95% critical',full:'Capacity reached',unknown:'Usage not reported',unavailable:'Unavailable','not-bound':'Not connected','not-initialized':'Not initialized'};
 const fmt=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':(n/1e6).toFixed(2)+' MB';
 const testButtons=[...document.querySelectorAll('[data-b2-test]')],testResults=[...document.querySelectorAll('[data-b2-result]')];
 let testBusy=false,testLast=0,testSession=0;
 const testMessage=message=>testResults.forEach(el=>{el.textContent=message;});
 async function testStorage(){
  if(workspace.hidden||testBusy)return;
  if(Date.now()-testLast<30000){testMessage('Please wait 30 seconds between connection tests.');return;}
  testBusy=true;testLast=Date.now();const generation=testSession;testButtons.forEach(b=>b.disabled=true);testMessage('Checking private bucket and quota, then testing a tiny temporary file…');
  try{
   const headers=await window.MonseStudioAuth.headers();
   const r=await fetch('/api/studio-health',{method:'POST',credentials:'same-origin',headers,cache:'no-store',redirect:'error'});
   if(!r.ok)throw Error();const data=await r.json();
   if(workspace.hidden||generation!==testSession)return;
   testMessage(data.message+' | Gallery routing: '+(data.routing?'on':'off')+' · Gallery writes: '+(data.writesEnabled?'on':'off')+'.'+(!data.galleryConfigured?' Gallery backend setup is incomplete.':''));
   if(!workspace.hidden)void load(true);
  }catch{if(!workspace.hidden&&generation===testSession)testMessage('Connection test unavailable. Sign in again or check the deployed Pages functions.');}
  finally{testBusy=false;testButtons.forEach(b=>b.disabled=false);}
 }
 testButtons.forEach(b=>b.addEventListener('click',testStorage));
 let gen=0,loaded=false,last=0,aborter;
 function clear(){gen++;testSession++;testMessage('Run a private connection test. Existing galleries are unchanged.');aborter?.abort();loaded=false;last=0;body.replaceChildren();summary.textContent='Check storage & service health';status.textContent='';refresh.disabled=false;}
 function row(item){
  const li=document.createElement('li'),name=document.createElement('strong'),state=document.createElement('span');
  name.textContent=item.label;state.textContent=captions[item.state]||'Unknown';state.dataset.healthState=item.state;
  li.append(name,state);
  if(Number.isFinite(item.used)&&Number.isFinite(item.limit)&&item.limit>0){
   const amount=document.createElement('small'),bar=document.createElement('progress');amount.textContent=fmt(item.used)+' of '+fmt(item.limit)+' · '+item.percent+'%';
   bar.max=item.limit;bar.value=Math.min(item.limit,item.used);bar.setAttribute('aria-label',item.label+' used capacity');li.append(amount,bar);
  }
  if(item.label==='Backblaze delivery reservations'&&item.writesEnabled===false){const small=document.createElement('small');small.textContent='Pilot writes disabled. Existing media is preserved.';li.append(small);}
  return li;
 }
 async function load(force=false){
  if(workspace.hidden||refresh.disabled||(!force&&loaded)||Date.now()-last<15000)return;
  last=Date.now();const request=++gen;aborter=new AbortController();refresh.disabled=true;
  status.textContent='Checking connected services…';
  try{
   const headers=await window.MonseStudioAuth.headers();
   const r=await fetch('/api/studio-health',{credentials:'same-origin',headers,cache:'no-store',redirect:'error',signal:aborter.signal});
   if(!r.ok)throw Error('Service check unavailable');
   const data=await r.json();if(workspace.hidden||request!==gen)return;
   const items=[...data.databases,data.delivery];body.replaceChildren(...items.map(row));
   const warnings=items.filter(x=>['warning','high','critical','full'].includes(x.state)).length,unknown=items.filter(x=>!['healthy','warning','high','critical','full'].includes(x.state)).length;
   summary.textContent=warnings?warnings+' capacity warning'+(warnings===1?'':'s'):'No measured capacity warning'+(unknown?' · '+unknown+' not verified':'');
   status.textContent='Checked '+new Date(data.measuredAt).toLocaleTimeString()+' · account-wide daily usage is not measured here.';
   loaded=true;
  }catch{if(request!==gen||workspace.hidden)return;body.replaceChildren();summary.textContent='Health check unavailable';status.textContent='No usage was verified. Open the provider dashboard or try again in 15 seconds.';}
  finally{if(request===gen)refresh.disabled=false;}
 }
 panel.addEventListener('toggle',()=>{if(panel.open)void load();});
 refresh.addEventListener('click',()=>{if(Date.now()-last<15000){status.textContent='Please wait 15 seconds between checks.';return;}void load(true);});
 new MutationObserver(()=>{if(workspace.hidden){clear();}else void load();}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
 if(!workspace.hidden)void load();
})();
