/* Owner-only presentation/navigation. Does not fetch, persist, submit or mutate records. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const workspace=$('workspace'), sectionJumps=$('studioSectionJumps');
  const financeTabs=[...document.querySelectorAll('[data-studio-finance-tab]')];
  const financePanels=[...document.querySelectorAll('[data-studio-finance-panel]')];
  const jumpSets={
    school:[['studioSchool','Courses & GPA'],['studioAcademicAssignments','Assignments'],['studioAcademicRecovery','Grade recovery'],['studioQuickGrade','Quick estimate'],['studioDatedTasks','Dated tasks']],
    ash:[['opsAshForm','Monthly care'],['ownerCare','Care & vet reminders'],['studioDatedTasks','Care checklist'],['studioAshCompanion','Ash companion']],
    personal:[['studioPersonal','Goals'],['studioMoveScenario','Moving plan'],['studioVehicleScenario','Vehicle plan'],['studioDatedTasks','Dated tasks']],
    calendar:[['studioPlanner','Calendar & sessions'],['studioCalendarPreview','Weekly availability'],['studioAvailability','Manage hours'],['studioWeeklyCapacity','Capacity & shifts'],['studioDatedTasks','All dated tasks']],
    'business:projects':[['studioProjects','Projects & inquiries'],['workflowStudio','Booking & payments'],['studioFiles','Project archive'],['studioProjectReview','Project review']],
    'business:estimates':[['studioDepositEstimate','Deposit estimate'],['studioAgreementDraft','Agreement draft']],
    'business:creative':[['studioLocations','Locations'],['studioCreativePlanner','Shot planning'],['studioCreativeDesk','Ideas & content'],['studioCaptions','Captions'],['studioProjectMargin','Profitability'],['studioPrivateProjectPlans','Private planning']]
  };
  const ownerRoot=workspace||$('deliveryWorkspace')||$('scWorkspace')||$('portfolioWorkspace')||$('editorWorkspace')||$('paletteWorkspace');
  if(!ownerRoot)return;
  function unavailable(target){return !target||!!target.closest('[hidden],.ops-inactive,.studio-ux-inactive');}
  function refreshJumpVisibility(){
    for(const button of ownerRoot.querySelectorAll('[data-studio-jump]')){
      const target=$(button.dataset.studioJump);
      const hide=unavailable(target);
      if(button.hidden!==hide)button.hidden=hide;
    }
    if(sectionJumps&&!workspace.hidden)sectionJumps.hidden=!sectionJumps.querySelector('[data-studio-jump]:not([hidden])');
  }
  function jump(id){
    const target=$(id);
    if(ownerRoot.hidden||unavailable(target))return;
    // Open only the disclosures that contain the requested tool.
    const disclosures=[];
    for(let el=target;el&&el!==ownerRoot;el=el.parentElement)if(el.tagName==='DETAILS')disclosures.unshift(el);
    for(const detail of disclosures)detail.open=true;
    const focus=target.matches('h1,h2,h3,summary')?target:target.querySelector(':scope > h1,:scope > h2,:scope > h3,:scope > summary');
    if(focus){if(!focus.hasAttribute('tabindex'))focus.tabIndex=-1;focus.focus({preventScroll:true});}
    target.scrollIntoView({block:'start',behavior:'instant'});
  }
  function selectFinance(view){
    if(!financeTabs.some(b=>b.dataset.studioFinanceTab===view))return;
    if(workspace)workspace.dataset.studioFinanceView=view;
    for(const button of financeTabs)button.setAttribute('aria-pressed',String(button.dataset.studioFinanceTab===view));
    const panelView=view==='monthly'?'budget':view;
    for(const panel of financePanels)panel.classList.toggle('studio-ux-inactive',!panel.dataset.studioFinancePanel.split(' ').includes(panelView));
    if(panelView==='budget'){
      const ledger=$('financeLedger'),heading=$('financeLedgerHeading'),details=$('financeMonthlyDetails');
      if(ledger)ledger.dataset.reserveView=view;
      if(heading)heading.textContent=view==='monthly'?'Budget':'This Paycheck';
      if(view==='monthly'&&details)details.open=true;
    }
  }
  // The private inbox already renders the latest updates. Filter that existing
  // list in place, without fetching or marking anything read.
  const noticePanel=workspace&&$('studioNotificationInbox');
  let noticeFilter='all';
  function refreshNotices(){
    if(!noticePanel||workspace.hidden||noticePanel.hidden)return;
    const list=noticePanel.querySelector('.notice-list');
    if(!list)return;
    let rail=noticePanel.querySelector('[data-studio-notice-controls]');
    if(!rail){
      rail=document.createElement('div');rail.className='studio-page-jumps studio-notice-filter';rail.dataset.studioNoticeControls='';
      rail.setAttribute('role','group');rail.setAttribute('aria-label','Filter notifications');
      for(const [key,label] of [['all','All updates'],['unread','Unread only']]){
        const b=document.createElement('button');b.type='button';b.dataset.studioNoticeFilter=key;b.textContent=label;rail.append(b);
      }
      noticePanel.insertBefore(rail,list);
      const empty=document.createElement('p');empty.className='admin-muted';empty.dataset.studioNoticeEmpty='';empty.textContent='No unread updates in this list.';empty.hidden=true;noticePanel.insertBefore(empty,list);
    }
    let unread=0;
    for(const row of list.querySelectorAll('.notice-item')){
      const isUnread=row.classList.contains('notice-unread');if(isUnread)unread++;
      row.classList.toggle('studio-ux-inactive',noticeFilter==='unread'&&!isUnread);
    }
    for(const b of rail.querySelectorAll('[data-studio-notice-filter]'))b.setAttribute('aria-pressed',String(b.dataset.studioNoticeFilter===noticeFilter));
    const empty=noticePanel.querySelector('[data-studio-notice-empty]');if(empty)empty.hidden=noticeFilter!=='unread'||unread>0;
  }
  // Make the phone entry screen task-first using the real nodes, not a CSS
  // visual reorder or a duplicate set of controls. Preserve focus and restore
  // the original DOM order on desktop, on other routes, and before sign-in.
  const phone=workspace&&typeof window!=='undefined'&&window.matchMedia?.('(max-width: 760px)');
  const today=phone&&$('studioAttention');
  const moveBelowToday=today?['studioDataConnection','studioOverview','adminEntranceMusic'].map(id=>{
    const node=$(id);
    if(!node?.parentNode)return null;
    const original=document.createComment('Original Studio position');
    node.before(original);
    return {node,original};
  }).filter(Boolean):[];
  const connection=moveBelowToday.find(({node})=>node.id==='studioDataConnection')?.node;
  const connectionCard=connection&&document.createElement('details');
  let phoneHome=false;
  function revealConnection(){
    if(phoneHome&&connectionCard&&!connectionCard.hidden)connectionCard.open=true;
  }
  if(connectionCard){
    connectionCard.className='studio-phone-connection';
    connectionCard.hidden=true;
    const summary=document.createElement('summary');
    summary.textContent='Existing records connection';
    connectionCard.append(summary);
    new MutationObserver(()=>{if(phoneHome)connectionCard.hidden=connection.hidden;})
      .observe(connection,{attributes:true,attributeFilter:['hidden']});
    window.addEventListener('hashchange',()=>{if(location.hash==='#studioDataConnection')revealConnection();});
  }
  function arrangePhoneHome(){
    if(!phone||today?.parentNode!==workspace)return;
    const active=phone.matches&&!workspace.hidden&&(workspace.dataset.opsSection||'overview')==='overview';
    if(active===phoneHome)return;
    phoneHome=active;
    const focus=document.activeElement;
    const relocateFocus=moveBelowToday.some(({node})=>node.contains(focus));
    const summaryHadFocus=connectionCard?.firstElementChild===focus;
    workspace.toggleAttribute('data-studio-phone-home',active);
    if(active){
      today.after(...moveBelowToday.map(({node})=>node===connection?connectionCard:node));
      if(connectionCard){
        connectionCard.append(connection);
        connectionCard.hidden=connection.hidden;
        if(location.hash==='#studioDataConnection'||connection.contains(focus))revealConnection();
      }
    }else{
      for(const {node,original} of moveBelowToday)original.after(node);
      connectionCard?.remove();
      if(connectionCard)connectionCard.open=false;
    }
    if(relocateFocus&&!workspace.hidden&&focus.isConnected)focus.focus({preventScroll:true});
    else if(summaryHadFocus&&!active&&!workspace.hidden&&!connection.hidden)$('studioDataRetry')?.focus({preventScroll:true});
  }
  phone?.addEventListener?.('change',arrangePhoneHome);
  if(phone&&!phone.addEventListener)phone.addListener?.(arrangePhoneHome);

  function refreshSection(){
    if(!workspace||!sectionJumps)return;
    arrangePhoneHome();
    if(workspace.hidden){sectionJumps.hidden=true;sectionJumps.replaceChildren();noticeFilter='all';selectFinance('budget');return;}
    const section=workspace.dataset.opsSection||'overview';
    if(section==='finances')applyFinanceRoute();
    const key=section==='business'?'business:'+workspace.dataset.opsBusinessView:section;
    const items=jumpSets[key]||[];
    if(sectionJumps.dataset.jumpSet!==key||(!sectionJumps.children.length&&items.length)){
      sectionJumps.dataset.jumpSet=key;
      sectionJumps.replaceChildren(...items.map(([id,label])=>{const b=document.createElement('button');b.type='button';b.dataset.studioJump=id;b.textContent=label;return b;}));
    }
    sectionJumps.hidden=!items.length;refreshJumpVisibility();
    // The horizontal mobile sidebar must reveal the selected section, without scrolling the page.
    const active=workspace.querySelector('.noir-sidebar > .noir-sidebar-links [aria-current="page"]');
    const rail=active?.parentElement;
    if(rail&&rail.scrollWidth>rail.clientWidth){
      const a=active.getBoundingClientRect(),r=rail.getBoundingClientRect();
      if(a.left<r.left)rail.scrollLeft+=a.left-r.left;
      else if(a.right>r.right)rail.scrollLeft+=a.right-r.right;
    }
  }
  ownerRoot.addEventListener('click',event=>{
    if(ownerRoot.hidden)return;
    if(event.target.closest('a[href="#studioDataConnection"]'))revealConnection();
    const jumpButton=event.target.closest('button[data-studio-jump]');
    if(jumpButton){event.preventDefault();jump(jumpButton.dataset.studioJump);return;}
    const tab=event.target.closest('button[data-studio-finance-tab]');
    if(tab){
      event.preventDefault();selectFinance(tab.dataset.studioFinanceTab);
      if(workspace?.dataset.opsSection==='finances'&&typeof location!=='undefined'&&typeof history!=='undefined'){
        const url=new URL(location.href);url.searchParams.set('section','finances');url.searchParams.set('finance',tab.dataset.studioFinanceTab);
        // Directory navigation already pushes a URL before selecting its tab.
        // Only direct tab changes need their own Back/Forward history entry.
        if(url.href!==location.href)history.pushState(null,'',url.pathname+url.search+url.hash);
      }
      return;
    }
    const filter=event.target.closest('button[data-studio-notice-filter]');
    if(filter){event.preventDefault();noticeFilter=filter.dataset.studioNoticeFilter==='unread'?'unread':'all';refreshNotices();}
  });
  function financeRoute(){return typeof location==='undefined'?null:new URLSearchParams(location.search).get('finance');}
  function applyFinanceRoute(){
    if(!financeTabs.length)return;
    const requested=financeRoute();
    selectFinance(financeTabs.some(tab=>tab.dataset.studioFinanceTab===requested)?requested:'budget');
  }
  if(financeTabs.length){
    applyFinanceRoute();
    if(typeof window!=='undefined'){
      window.addEventListener('popstate',applyFinanceRoute);
      window.addEventListener('hashchange',applyFinanceRoute);
    }
  }
  if(noticePanel){new MutationObserver(refreshNotices).observe(noticePanel,{childList:true,subtree:true});refreshNotices();}
  if(workspace){
    // Routing only, after existing studio-operations.js changes its section state.
    new MutationObserver(refreshSection).observe(workspace,{attributes:true,attributeFilter:['hidden','data-ops-section','data-ops-business-view']});
    refreshSection();
  }
  // Observe only existing section visibility (such as a selected gallery or client profile).
  // No private content is examined or copied.
  const observed=new Set([ownerRoot]);
  for(const id of ['galleryEditor','scProfile','portfolioEditor','workflowStudio']){const n=$(id);if(n&&ownerRoot.contains(n))observed.add(n);}
  const visibility=new MutationObserver(refreshJumpVisibility);
  for(const n of observed)visibility.observe(n,{attributes:true,attributeFilter:['hidden']});
  refreshJumpVisibility();
})();
