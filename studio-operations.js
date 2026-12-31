/* Navigation only; authentication and project mutations remain in the original modules. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), w=$('workspace');
  if(!w)return;
  const tabs=[...w.querySelectorAll('[data-ops-tab]')];
  const names={overview:'Overview',notifications:'Notifications',business:'Business studio',school:'Academics',finances:'Finances',ash:'My Cat',personal:'Personal goals',calendar:'Calendar'};
  const routes={studioOverview:'overview',studioNotificationInbox:'notifications',studioAttention:'overview',workflowStudio:'business',studioDesktop:'overview',desktopToolbar:'overview',aceBriefing:'overview',studioWeather:'overview',studioBusiness:'business',studioCreativeTools:'business',studioLocations:'business',studioProjectMargin:'business',studioCaptions:'business',studioCreativePlanner:'business',studioCreativeDesk:'business',studioPrivateProjectPlans:'business',studioProjects:'business',studioFiles:'business',studioProjectReview:'business',studioPortfolio:'business',studioPalette:'business',studioEstimates:'business',studioCalendarPreview:'calendar',studioAvailability:'calendar',studioPlanner:'calendar',studioDatedTasks:'calendar',studioPlanningTools:'calendar',studioSchool:'school',studioFinances:'finances',studioAsh:'ash',studioPersonal:'personal',studioHealth:'overview',studioDepositEstimate:'business',studioAgreementDraft:'business',studioAcademicAssignments:'school',studioAcademicRecovery:'school',studioQuickGrade:'school',studioMoveScenario:'personal',studioVehicleScenario:'personal',opsAshForm:'ash',ownerCare:'ash',studioWeeklyCapacity:'calendar'};
  const show=(id,sections)=>{const el=$(id);if(el)el.dataset.opsShow=sections;};
  show('studioNotificationInbox','notifications');show('studioWeather','overview');show('studioProjects','business');show('workflowStudio','business');show('studioPortfolio','business');show('studioFiles','business');show('studioAvailability','calendar');show('studioPlanner','calendar');show('studioPlanningTools','business school finances ash personal calendar');
  w.querySelector('.command-grid').dataset.opsShow='overview';
  const businessViews={workflowStudio:'projects',studioProjects:'projects',studioFiles:'projects',studioProjectReview:'projects',studioPortfolio:'portfolio',studioEstimates:'estimates',studioCreativeTools:'creative',studioLocations:'creative',studioProjectMargin:'creative',studioCaptions:'creative',studioCreativePlanner:'creative',studioCreativeDesk:'creative',studioPrivateProjectPlans:'creative',studioDepositEstimate:'estimates',studioAgreementDraft:'estimates'};
  function select(key,target=''){
    if(!Object.hasOwn(names,key))key='overview';
    if(businessViews[target]==='creative'&&$(target)?.tagName==='DETAILS')$(target).open=true;
    w.dataset.opsSection=key;
    w.dataset.opsBusinessView=key==='business'?(businessViews[target]||'hub'):'hub';
    for(const a of w.querySelectorAll('[data-business-view]')){if(key==='business'&&a.dataset.businessView===w.dataset.opsBusinessView)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
    for(const el of w.querySelectorAll('[data-ops-show]'))el.classList.toggle('ops-inactive',!el.dataset.opsShow.split(' ').includes(key));
    for(const a of tabs){if(a.dataset.opsTab===key)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
    $('workspaceHeading').textContent=names[key];
    $('opsPlanningHeading').textContent=({business:'Project estimates & agreements',school:'Grades & coursework',finances:'Paycheck planning',ash:'Care checklist',personal:'Goals & tasks',calendar:'All dated tasks'})[key]||'Planning workspace';
    const category={school:'School',ash:'Ash',personal:'Personal',business:'Business',finances:'Finances'}[key];
    if(category)$('planningTaskCategory').value=category;
  }
  function fromHash(){
    const id=location.hash.slice(1), query=new URLSearchParams(location.search||'').get('section');
    const key=routes[id]||(Object.hasOwn(names,query)?query:'overview');
    select(key,id);
    if(routes[id]&&query!==key){
      const params=new URLSearchParams(location.search||'');
      const canonical=new URLSearchParams({section:key});
      // Retain just the context that belongs to the resolved private screen.
      // Do not carry a project identifier into another Studio tool.
      const context={business:'project',finances:'finance'}[key];
      if(context&&params.has(context))canonical.set(context,params.get(context));
      history.replaceState(null,'','?'+canonical.toString()+location.hash);
    }
  }
  w.addEventListener('click',event=>{
    const tab=event.target.closest('[data-ops-tab]');
    if(tab&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&event.button===0){
      event.preventDefault();
      const key=tab.dataset.opsTab;
      if(!Object.hasOwn(names,key))return;
      if(location.search!=='?section='+key||location.hash)history.pushState(null,'','?section='+key);
      select(key);
      window.scrollTo({top:0,behavior:'instant'});
      return;
    }
    const a=event.target.closest('a[href^="#"]');
    if(a && routes[a.hash.slice(1)])select(routes[a.hash.slice(1)],a.hash.slice(1));
    if(event.target.closest('#commandInquiryRecords button,#commandActiveRecords button')){
      select('business','studioProjects');
      const route='?section=business#studioProjects';
      if(location.search+location.hash!==route)history.pushState(null,'',route);
    }
  },true);
  window.addEventListener('hashchange',fromHash);
  window.addEventListener('popstate',fromHash);
  new MutationObserver(()=>{if(w.hidden){select('overview');$('opsAshResult').textContent='';$('opsAshForm').reset();}else fromHash();}).observe(w,{attributes:true,attributeFilter:['hidden']});
  $('opsAshForm').addEventListener('submit',event=>{
    event.preventDefault();if(w.hidden)return;
    const val=$('opsAshMonth').value;
    if(!/^\d{4}-\d{2}$/.test(val))return;
    const d=new Date(val+'-01T12:00:00Z');
    if(!Number.isFinite(d.valueOf()))return;
    while(![1,3].includes(d.getUTCDay()))d.setUTCDate(d.getUTCDate()+1);
    const date=d.toISOString().slice(0,10);
    $('opsAshResult').textContent='Suggested care day: '+new Intl.DateTimeFormat('en-US',{dateStyle:'full',timeZone:'UTC'}).format(d)+'.';
    for(const task of ['Deep clean litter box','Check / change water fountain filter']){
      if([...$('planningTasks').querySelectorAll('label')].some(el=>el.dataset.category==='Ash'&&el.dataset.task===task&&el.dataset.due===date))continue;
      $('planningTaskCategory').value='Ash';$('planningTask').value=task;$('planningDue').value=date;$('planningTaskForm').requestSubmit();
    }
  });
  fromHash();
})();
