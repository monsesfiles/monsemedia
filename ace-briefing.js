/* A local, factual briefing of the studio's existing authenticated dashboard. No AI or new data requests. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),workspace=$('workspace'),panel=$('aceBriefing');
  if(!workspace||!panel)return;
  const heading=$('aceBriefingTitle'),output=$('aceBriefingText'),fold=$('aceBriefingToggle'),details=$('aceBriefingDetails'),
    hear=$('aceHearBriefing'),stop=$('aceStopBriefing'),auto=$('aceAutoBriefing'),audio=$('aceBriefingAudio');
  const ids={inquiries:'studioInquiryCount',sessions:'studioUpcomingCount',active:'studioActiveCount',galleries:'studioGalleryCount'};
  const zone='America/Chicago',pref='monse-ace-auto-briefing-v1',snapshotKey='monse-ace-briefing-counts-v1',foldKey='monse-ace-briefing-expanded-v1';
  const period=$('aceBriefingPeriod'),periodLabel=$('aceBriefingPeriodLabel');
  let scope='daily';
  function range(){
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:zone}),start=new Date(today+'T12:00:00Z'),end=new Date(start);
    if(scope==='weekly')end.setUTCDate(end.getUTCDate()+6);
    if(scope==='monthly')end.setUTCMonth(end.getUTCMonth()+1,0);
    return {today,end:end.toISOString().slice(0,10)};
  }
  function workspaceNotes(){
    const {today,end}=range(),notes=[],s=window.MonseDesktopWorkspace?.snapshot();
    const inRange=d=>Boolean(d&&d>=today&&d<=end);
    if(s){
      const all=s.tasks.filter(t=>!t.done),due=all.filter(t=>inRange(t.due)),overdue=all.filter(t=>t.due&&t.due<today);
      const categories=['Business','School','Finances','Ash','Personal'];
      const taskParts=[];
      if(due.length)taskParts.push(plural(due.length,'task')+' due '+(scope==='daily'?'today':scope==='weekly'?'in the next seven days':'by month end'));
      if(overdue.length)taskParts.push(plural(overdue.length,'task')+' overdue');
      if(taskParts.length)notes.push('Private workspace: '+taskParts.join('; ')+'.');
      const split=categories.map(k=>[k,due.filter(t=>t.category===k).length]).filter(([,n])=>n).map(([k,n])=>k+': '+n);
      if(split.length)notes.push('Due by category: '+split.join(', ')+'.');
      const care=(s.care||[]).filter(t=>inRange(t.next)).length,goals=(s.goals||[]).filter(t=>Number(t.progress)<100&&inRange(t.due)).length;
      const extra=[];if(care)extra.push('Scheduled care entries: '+care+'.');if(goals)extra.push('Goal target dates: '+goals+'.');
      if(extra.length)notes.push(extra.join(' ')+' These may also be in your tasks.');
    }else if(period)notes.push('Your private workspace is not loaded yet.');
    const f=window.MonseFinanceLocal?.briefing?.(today,end);
    if(f){
      const ledger=[];
      if(f.completed)ledger.push(f.completed+' of '+f.total+' planned payments marked complete');
      if(f.due)ledger.push(f.due+' unpaid due in this period');
      if(f.overdue)ledger.push(f.overdue+' overdue');
      if(ledger.length)notes.push('Current monthly ledger: '+ledger.join(', ')+'.');
    }
    else if(period)notes.push('No current-month ledger is available for this briefing.');
    const b=window.MonseWorkflow?.briefing?.();
    if(b){
      if(b.pending)notes.push(b.pending+' booking change request(s) awaiting review.');
      if(b.due)notes.push(b.due+' unpaid deadline(s) due or overdue.');
    }
    const unread=window.MonseNotifications?.unread?.();if(Number.isInteger(unread)&&unread>0)notes.push(unread+' unread Studio notification(s).');
    return notes;
  }
  window.addEventListener('monse-workflow-updated',()=>refresh());
  window.addEventListener('monse-notifications-updated',()=>refresh());
  if(period)period.addEventListener('change',()=>{scope=['daily','weekly','monthly'].includes(period.value)?period.value:'daily';if(periodLabel)periodLabel.textContent=scope.toUpperCase()+' BRIEFING';document.dispatchEvent(new Event('ace:briefing-stop'));refresh();});
  let chosenName='ma’am', active=false,attempted=false,baseline=null,body='',greeting='',timer=0,deadline=0,loadingSince=0,voiceTimeout=0;
  const get=k=>{try{return localStorage.getItem(k);}catch{return null;}};
  const set=(k,v)=>{try{localStorage.setItem(k,v);}catch{}};
  const settingsAvailable=(!!window.speechSynthesis&&typeof window.SpeechSynthesisUtterance==='function')||typeof window.Audio==='function';
  const nameSelect=$('aceGreetingName'),names=['ma’am','Menace','Monse','Mindy','love'],nameKey='monse-ace-greeting-name-v1';
  function chooseName(){const v=get(nameKey);chosenName=v==='rotate'?names[Math.floor(Math.random()*names.length)]:names.includes(v)?v:'ma’am';}
  if(nameSelect){const v=get(nameKey);nameSelect.value=v==='rotate'||names.includes(v)?v:'ma’am';nameSelect.addEventListener('change',()=>{set(nameKey,nameSelect.value);chooseName();refresh();});}
  function expand(value){details.hidden=!value;fold.setAttribute('aria-expanded',String(value));}
  expand(get(foldKey)==='on');fold.addEventListener('click',()=>{const value=details.hidden;expand(value);set(foldKey,value?'on':'off');});
  auto.checked=get(pref)!=='off';auto.disabled=!settingsAvailable;stop.disabled=true;
  const plural=(n,singular,plural=singular+'s')=>n+' '+(n===1?singular:plural);
  function timeGreeting(now=new Date()){
    const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',hourCycle:'h23'}).format(now));
    return hour>=5&&hour<12?'Good morning':hour>=12&&hour<18?'Good afternoon':'Good night';
  }
  function count(id){const raw=$(id)?.textContent.trim();return /^\d+$/.test(raw||'')?Number(raw):null;}
  function readBaseline(){
    try{const b=JSON.parse(get(snapshotKey));return b&&typeof b==='object'?b:null;}catch{return null;}
  }
  function data(){
    const counts=Object.fromEntries(Object.entries(ids).map(([key,id])=>[key,count(id)]));
    const tasksEl=$('plannerTasks'),fields=$('plannerFields'),plannerStatus=$('plannerStatus');
    const rows=[...tasksEl.querySelectorAll('.studio-planner-task')];
    // An empty list while the planner is loading is not a verified zero.
    const tasksReady=!!tasksEl.children.length&&(!fields.disabled||/Saving|Unsaved|Planner saved/i.test(plannerStatus.textContent));
    const tasks=tasksReady?rows.filter(row=>row.dataset.complete!=='true').map(row=>row.querySelector('input[type="text"]')?.value.trim()).filter(Boolean):null;
    const next=$('plannerNextSession'),nextTime=next.querySelector('small')?.textContent.trim()||'';
    const nextReady=!!nextTime||/No upcoming sessions\./i.test(next.textContent);
    return {counts,tasks,nextTime,nextReady};
  }
  function refresh(){
    if(!active||workspace.hidden)return;
    const label=timeGreeting();greeting=label+', '+chosenName+'.';heading.textContent=greeting;
    const {counts:c,tasks,nextTime,nextReady}=data(),notes=[];
    if(c.inquiries)notes.push('You have '+plural(c.inquiries,'new pending inquiry','new pending inquiries')+' to review.');
    if(c.sessions)notes.push(c.sessions===1?'You have one confirmed session coming up.':'You have '+plural(c.sessions,'upcoming confirmed session')+'.');
    if(nextTime)notes.push('Your next session is '+nextTime.replace(/\s*CT$/i,' Central time')+'.');
    const projects=[];
    if(c.active)projects.push('You have '+plural(c.active,'active project')+'.');
    if(c.galleries)projects.push(c.galleries===1?'One gallery has been delivered.':plural(c.galleries,'gallery','galleries')+' have been delivered.');
    if(projects.length)notes.push(projects.join(' '));
    if(tasks!==null&&tasks.length)notes.push('Your planner has '+plural(tasks.length,'unfinished task')+'. '+(tasks.slice(0,3).map((task,i)=>(i+1)+'. '+task+'.').join(' '))+(tasks.length>3?' Visit your planner for the rest.':''));
    notes.push(...workspaceNotes());
    const current={...c,tasks:tasks===null?null:tasks.length};
    const labels={inquiries:'pending inquiries',sessions:'upcoming sessions',active:'active projects',galleries:'delivered galleries',tasks:'unfinished planner tasks'};
    if(baseline){
      const changes=Object.entries(current).filter(([k,v])=>Number.isInteger(v)&&Number.isInteger(baseline[k])&&v!==baseline[k]).map(([k,v])=>labels[k]+' '+(v>baseline[k]?'up':'down')+' '+Math.abs(v-baseline[k]));
      if(changes.length)notes.push('Compared with the previous briefing on this device: '+changes.join(', ')+'.');
    }
    const ready=Object.values(c).every(v=>v!==null)&&tasks!==null&&nextReady;
    const timedOut=Date.now()-loadingSince>=8000;
    if(!ready)notes.push(timedOut?'Some studio information could not be confirmed yet. Refresh the dashboard to check it.':'I’m still checking the remaining studio information.');
    if(ready&&!notes.length)notes.push('Nothing needs your attention right now.');
    const clothing=$('studioWeatherClothing')?.textContent?.trim();
    if(clothing&&/^Today/.test($('studioWeatherDate')?.textContent||'')){notes.push('Weather: '+clothing);if(/saved forecast/i.test($('studioWeatherStatus')?.textContent||''))notes.push('This is based on a saved forecast.');}
    body=notes.join(' ');
    if(output.textContent!==body)output.textContent=body;
    hear.disabled=!settingsAvailable||(!ready&&!timedOut);
    if(!settingsAvailable)audio.textContent='Audio is unavailable in this browser.';
    if(ready||timedOut){
      // Only numeric dashboard counts are retained for comparison, never client names or task text.
      const previous=readBaseline()||{};
      for(const [k,v] of Object.entries(current))if(Number.isInteger(v))previous[k]=v;
      if(Object.values(current).some(Number.isInteger))set(snapshotKey,JSON.stringify(previous));
      if(auto.checked&&!attempted&&settingsAvailable&&!document.hidden){attempted=true;play(true);}
    }
  }
  function report(state,reason=''){
    clearTimeout(voiceTimeout);stop.disabled=!['playing','pending','downloading'].includes(state);
    if(!active||workspace.hidden){audio.textContent='';return;}
    audio.textContent=({playing:'ACE is speaking…',complete:'Briefing complete.',stopped:'Briefing stopped.',blocked:'Tap Hear briefing to play audio.',ready:'Audio is ready. Tap Hear briefing to play.',downloading:'Downloading ACE’s voice…',unavailable:'No compatible voice is available.',voice_missing:'No feminine British voice is available. Open Voice settings & preview.',cloud_unavailable:(reason||'Natural voice could not play.')+' Open Voice settings & preview.',pending:'Preparing ACE’s voice…'})[state]||'';
  }
  function play(automatic=false){
    if(workspace.hidden||!active||!settingsAvailable)return;
    report('pending');
    // Some mobile browsers block unprompted audio. The button invokes speech directly in a user gesture.
    if(!$('aceBriefingNatural')?.checked||(greeting+' Here is your '+scope+' studio briefing. '+body).length>600)voiceTimeout=setTimeout(()=>{document.dispatchEvent(new Event('ace:briefing-stop'));report('blocked');},6000);
    document.dispatchEvent(new CustomEvent('ace:briefing-read',{detail:{text:greeting+' Here is your '+scope+' studio briefing. '+body,report,automatic}}));
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(refresh,60);}
  function sync(){
    if(workspace.hidden){
      active=false;attempted=false;clearTimeout(timer);clearTimeout(deadline);clearTimeout(voiceTimeout);
      document.dispatchEvent(new Event('ace:briefing-stop'));body='';output.textContent='Checking your studio activity…';audio.textContent='';hear.disabled=true;stop.disabled=true;return;
    }
    if(!active){chooseName();active=true;attempted=false;baseline=readBaseline();loadingSince=Date.now();deadline=setTimeout(refresh,8100);}
    refresh();
  }
  auto.addEventListener('change',()=>{set(pref,auto.checked?'on':'off');if(!auto.checked){document.dispatchEvent(new Event('ace:briefing-stop'));}else if(!hear.disabled&&!attempted){attempted=true;play();}});
  hear.addEventListener('click',()=>{attempted=true;refresh();play();});
  stop.addEventListener('click',()=>document.dispatchEvent(new Event('ace:briefing-stop')));
  new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  const observer=new MutationObserver(schedule);
  for(const id of [...Object.values(ids),'plannerTasks','plannerNextSession','plannerFields','plannerStatus','studioWeatherClothing','studioWeatherDate','studioWeatherStatus','financeBriefingSummary'])if($(id))observer.observe($(id),{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['disabled','data-complete']});
  $('plannerTasks').addEventListener('input',schedule);
  window.addEventListener?.('monse-owner-workspace-change',schedule);
  window.addEventListener?.('monse-finance-briefing-change',schedule);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&active)refresh();});
  sync();
})();


