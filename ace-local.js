/* Shared, browser-local ACE allowance state and read-only studio commands. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),zone='America/Chicago';
  // Reuse the original voice quota key so existing devices retain a known reset.
  const key='monse-ace-natural-voice-reset-v1';
  const nextReset=(now=new Date())=>Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1);
  let memory=0,timer=0;
  function resetAt(){
    let saved=0;try{saved=Number(localStorage.getItem(key));}catch{}
    const value=Math.max(memory,Number.isFinite(saved)?saved:0);
    return value>Date.now()&&value<=nextReset()?value:0;
  }
  function message(){
    const reset=resetAt();if(!reset)return '';
    const time=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(reset));
    return 'ACE’s free AI allowance has been used up. It resets at '+time+'. Local studio commands and compatible device voice remain available.';
  }
  function sync(){
    clearTimeout(timer);const reset=resetAt();
    for(const id of ['aceCloudStatus','aceBriefingCloudStatus']){
      const el=$(id);if(el){el.textContent=message();el.hidden=!reset;}
    }
    document.dispatchEvent(new Event('ace:quota-change'));
    if(reset)timer=setTimeout(sync,Math.max(1,reset-Date.now()+50));
  }
  function remember(serverReset){
    const candidate=Number(serverReset),reset=nextReset();
    memory=Number.isFinite(candidate)&&candidate>Date.now()&&candidate<=reset?candidate:reset;
    try{localStorage.setItem(key,String(memory));}catch{}
    sync();return message();
  }
  const isDailyLimit=data=>['ai_daily_limit','voice_daily_limit'].includes(data?.code);
  window.MonseAceQuota={resetAt,message,remember,isDailyLimit};
  window.addEventListener('storage',event=>{if(event.key===key||event.key===null)sync();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
  const normalized=text=>String(text||'').toLowerCase().replace(/[’']/g,'').replace(/[.!?]+$/,'').trim().replace(/^(?:hey )?ace[, ]+|^please /,'');
  function command(text){
    const q=normalized(text);
    if(/^(?:briefing|studio briefing|daily briefing|(?:give me|read|show me) (?:my |the )?(?:daily |studio )?briefing|what(?:s| is) (?:my |the )?studio update)$/.test(q))return 'briefing';
    if(/^(?:reminders|tasks|(?:my |todays )?(?:tasks|reminders|to do list)|(?:show|read|list|tell me about) (?:my |the )?(?:tasks|reminders)|what (?:tasks|reminders) do i have)$/.test(q))return 'tasks';
    if(/^(?:inquiries|(?:new|pending|my) inquiries|(?:show|check|list) (?:my |the )?(?:new |pending )?inquiries|how many (?:new |pending )?inquiries(?: do i have)?)$/.test(q))return 'inquiries';
    if(/^(?:next session|upcoming sessions|(?:what|when)(?:s| is) my next (?:session|shoot|booking)|(?:show|check) (?:my )?(?:next session|upcoming sessions|schedule))$/.test(q))return 'sessions';
    if(/^(?:active projects|(?:show|check) (?:my )?(?:active )?projects|how many active projects(?: do i have)?)$/.test(q))return 'projects';
    if(/^(?:help|local commands|what can you do(?: locally)?)$/.test(q))return 'help';
    return '';
  }
  const textOf=id=>$(id)?.textContent?.trim()||'';
  const count=(id,label,plural=label+'s')=>{const raw=textOf(id);return /^\d+$/.test(raw)?Number(raw)+' '+(Number(raw)===1?label:plural)+'.':'The '+label+' count is not confirmed yet. Check the dashboard.';};
  function answer(text){
    if($('workspace')?.hidden!==false)return '';
    switch(command(text)){
      case 'briefing': return [textOf('aceBriefingTitle'),textOf('aceBriefingText')].filter(Boolean).join(' ')||'The studio briefing is still loading.';
      case 'tasks': {
        const summary=textOf('planningBriefingSummary'),planner=$('plannerTasks'),fields=$('plannerFields'),state=textOf('plannerStatus');
        const ready=planner?.children.length&&(!fields?.disabled||/Saving|Unsaved|Planner saved/i.test(state));
        const pending=ready?[...planner.querySelectorAll('.studio-planner-task')].filter(row=>row.dataset.complete!=='true').map(row=>row.querySelector('input[type="text"]')?.value.trim()).filter(Boolean):null;
        return [summary,pending===null?'Studio planner tasks are not confirmed yet.':pending.length?'Studio planner: '+pending.slice(0,8).join('; ')+(pending.length>8?'; and '+(pending.length-8)+' more.':'.'):'No unfinished studio planner tasks.', 'Open All dated tasks or Studio Planner to manage reminders.'].filter(Boolean).join(' ');
      }
      case 'inquiries':return count('studioInquiryCount','pending inquiry','pending inquiries');
      case 'sessions':return [count('studioUpcomingCount','upcoming confirmed session'),$('plannerNextSession')?.querySelector('small')?.textContent?.trim()||''].filter(Boolean).join(' ');
      case 'projects':return count('studioActiveCount','active project');
      case 'help':return 'I can read your studio briefing, reminders, inquiries, upcoming sessions and active projects without cloud AI. Open the planner to add or update tasks. For financial reviews, use your private finance tools. Advanced chat, photo analysis, drafts and website edits need cloud AI.';
      default:return '';
    }
  }
  window.MonseAceLocal={matches:text=>!!command(text),answer};
  sync();
})();
