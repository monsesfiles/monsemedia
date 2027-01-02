/* Code-only directory of existing owner tools. Does not read, persist, or mutate records. */
(function(root,factory){
  const directory=factory();
  if(typeof module==='object'&&module.exports){module.exports=directory;return;}
  const doc=root.document,workspace=doc.getElementById('workspace'),dialog=doc.getElementById('studioToolsDialog');
  if(!workspace||!dialog)return;
  const $=id=>doc.getElementById(id),search=$('studioToolsSearch'),results=$('studioToolsResults'),status=$('studioToolsStatus'),more=$('studioMoreActions');
  const launchers=[...doc.querySelectorAll('[data-studio-tools-open]')];
  if(!search||!results||!status)return;
  const requestedAtStart=new URLSearchParams(root.location.search).get('tools')==='1';
  let openRequested=requestedAtStart,returnFocus=null,drawerFocus=null;
  const drawer=$('studioMobileMenu'),mobileViewport=root.matchMedia?.('(max-width: 1023px)');
  const recentKey='monse:studio-recent-tools:v1';
  let tabRecents=[],tabOnly=false;
  function recentTools(){
    if(tabOnly)return tabRecents.slice();
    try{
      const raw=root.localStorage.getItem(recentKey);
      return directory.validRecents(raw&&raw.length<=512?JSON.parse(raw):[]);
    }catch{return tabRecents.slice();}
  }
  function remember(item){
    if(!isSignedIn()||!item||item.id==='ask')return;
    tabRecents=directory.validRecents([item.id,...recentTools()]);
    try{root.localStorage.setItem(recentKey,JSON.stringify(tabRecents));tabOnly=false;}catch{tabOnly=true;}
  }
  function clearRecents(){
    tabRecents=[];
    try{root.localStorage.removeItem(recentKey);tabOnly=false;return true;}catch{tabOnly=true;return false;}
  }
  function isSignedIn(){return !workspace.hidden&&!workspace.classList.contains('hidden');}
  function render(){
    const query=search.value.trim(),matches=directory.find(query);
    const fragment=doc.createDocumentFragment();
    for(const {group,items} of matches){
      const section=doc.createElement('section'),heading=doc.createElement('h3'),list=doc.createElement('ul');
      section.className='studio-tool-group';heading.textContent=group;section.append(heading,list);
      for(const item of items){
        const li=doc.createElement('li'),a=doc.createElement('a');
        a.textContent=item.label;a.href=directory.url(item);a.dataset.studioTool=item.id;li.append(a);list.append(li);
      }
      fragment.append(section);
    }
    results.replaceChildren(fragment);
    const count=matches.reduce((sum,g)=>sum+g.items.length,0);
    status.hidden=!query;
    status.textContent=count?count+' matching '+(count===1?'tool':'tools'):'No matching tools. Try a different phrase.';
  }
  function visibleLauncher(node){
    return node?.isConnected&&!node.disabled&&!node.closest('[hidden],[inert]')&&node.getClientRects().length;
  }
  // If a mobile opener disappears after a rotation, restore focus to the
  // equivalent desktop launcher (or vice versa), never behind another dialog.
  function restoreLauncher(prior){
    if(!prior||!isSignedIn()||doc.querySelector('dialog[open]'))return;
    const available=visibleLauncher(prior)?prior:launchers.find(visibleLauncher);
    available?.focus({preventScroll:true});
  }
  function open(trigger){
    if(!isSignedIn()||dialog.open||doc.querySelector('dialog[open]'))return;
    if(more)more.open=false;
    returnFocus=trigger?.isConnected?trigger:null;
    search.value='';render();dialog.showModal();search.focus({preventScroll:true});
  }
  // Studio's mobile menu reuses the same allow-listed directory and local tool IDs.
  const primary=[['overview','Overview','home'],['business','Business','folder'],['calendar','Calendar','calendar'],
    ['galleries','Galleries','gallery'],['finances','Finances','wallet'],['ask','Ask Ash','spark']];
  const pinned=[['projects','Projects & inquiries','pin'],['paychecks','Paychecks','pin'],['palettes','Color palettes','pin'],['ash-care','My Cat','pin']];
  const extraSections=[['notifications','Notifications','clock'],['school','Academics','calendar'],['goals','Personal goals','folder'],['work-schedule','Work Schedule','clock']];
  const menuIcons={
    home:'M3 10l9-7 9 7v10h-6v-6H9v6H3z',
    folder:'M3 7h6l2 3h10v10H3z',
    calendar:'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18',
    gallery:'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M16 8h.01',
    spark:'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z',
    pin:'M9 3h6l-1 6 3 3v2H7v-2l3-3z M12 14v7',
    wallet:'M3 5h18v14H3z M3 9h18 M15 14h3',
    clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 7v5l3 2',
    plus:'M12 5v14M5 12h14',
    search:'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M15 15l5 5',
    settings:'M12 3l2 2 3 .5.5 3 2 2-1 2v3l-3 1-2 2-2-.5-2 .5-2-2-3-1v-3l-1-2 2-2 .5-3L10 5z M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z'
  };
  function icon(name){
    const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),path=doc.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
    path.setAttribute('d',menuIcons[name]||menuIcons.clock);svg.append(path);return svg;
  }
  function menuEntry(id,label,art){
    const item=directory.byId(id);
    if(!item)return null;
    const a=doc.createElement('a'),text=doc.createElement('span');
    a.href=directory.url(item);a.dataset.studioTool=id;text.textContent=label||item.label;
    a.append(icon(art),text);return a;
  }
  function renderDrawer(){
    const current=workspace.dataset.opsSection;
    const links=primary.map(args=>menuEntry(...args)).filter(Boolean);
    for(const a of links)if(directory.byId(a.dataset.studioTool)?.section===current)a.setAttribute('aria-current','page');
    $('studioMobilePrimary')?.replaceChildren(...links);
    $('studioMobilePinned')?.replaceChildren(...pinned.map(args=>menuEntry(...args)).filter(Boolean));
    $('studioMobileSections')?.replaceChildren(...extraSections.map(args=>menuEntry(...args)).filter(Boolean));
    const recents=recentTools().map(id=>menuEntry(id,null,'clock')).filter(Boolean);
    $('studioMobileRecents')?.replaceChildren(...recents);
    $('studioMobileRecentsEmpty').hidden=Boolean(recents.length);
    const newEntry=menuEntry('new-service','New','plus');
    newEntry.setAttribute('aria-label','Start a new service');
    const settings=menuEntry('settings','Settings','settings');
    const find=doc.createElement('button'),label=doc.createElement('span');
    find.type='button';find.dataset.studioMenuSearch='';find.setAttribute('aria-haspopup','dialog');find.setAttribute('aria-controls','studioToolsDialog');
    label.textContent='Search';find.append(icon('search'),label);
    $('studioMobileActions')?.replaceChildren(newEntry,find,settings);
  }
  function openDrawer(trigger){
    if(!drawer?.showModal||!mobileViewport?.matches){open(trigger);return;}
    if(!isSignedIn()||doc.querySelector('dialog[open]'))return;
    if(more)more.open=false;
    drawerFocus=trigger?.isConnected?trigger:null;
    renderDrawer();
    drawer.showModal();
    $('studioMobileMenuClose')?.focus({preventScroll:true});
  }
  if(drawer){
    $('studioMobileMenuClose')?.addEventListener('click',()=>drawer.close());
    drawer.addEventListener('close',()=>{
      const prior=drawerFocus;
      drawerFocus=null;
      for(const id of ['studioMobilePrimary','studioMobilePinned','studioMobileSections','studioMobileRecents','studioMobileActions'])$(id)?.replaceChildren();
      restoreLauncher(prior);
    });
    drawer.addEventListener('click',e=>{
      if(e.target===drawer){drawer.close();return;}
      if(e.target.closest('[data-studio-menu-search]')){
        const opener=drawerFocus;drawerFocus=null;
        drawer.close();
        root.requestAnimationFrame(()=>open(opener));
        return;
      }
      const a=e.target.closest('a[data-studio-tool]');
      if(!a||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      const item=directory.byId(a.dataset.studioTool);
      if(!item||!isSignedIn())return;
      drawerFocus=null;
      drawer.close();
      visit(item,e);
    });
    mobileViewport?.addEventListener?.('change',()=>{if(!mobileViewport.matches&&drawer.open)drawer.close();});
  }
  function focusTarget(target){
    if(!target||!isSignedIn()||target.closest('[hidden],.ops-inactive,.studio-ux-inactive'))return;
    const details=[];
    for(let n=target;n&&n!==workspace;n=n.parentElement)if(n.tagName==='DETAILS')details.unshift(n);
    details.forEach(n=>n.open=true);
    const heading=target.matches('h1,h2,h3,summary')?target:target.querySelector(':scope > h1,:scope > h2,:scope > h3,:scope > summary');
    const focus=heading||target;
    if(!focus.hasAttribute('tabindex'))focus.tabIndex=-1;
    focus.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:'instant'});
  }
  function visit(item,event){
    if(!item||!isSignedIn())return;
    remember(item);
    if(item.external)return; // Leave ordinary connected-page links intact.
    event.preventDefault();
    // Existing operation route and finance-tab handlers stay authoritative.
    if(dialog.open)dialog.close();returnFocus=null;
    if(item.action==='settings'){$('studioSettingsOpen')?.click();return;}
    if(item.action==='ash'){$('aceLaunch')?.click();return;}
    if(item.action==='customize'){$('studioSettingsOpen')?.click();$('studioSettingsDesktop')?.click();return;}
    const route=directory.url(item).replace(/^admin\.html/,'');
    if(root.location.search+root.location.hash!==route)root.history.pushState(null,'',route);
    root.dispatchEvent(new Event('hashchange'));
    if(item.finance){
      const tab=[...workspace.querySelectorAll('[data-studio-finance-tab]')].find(el=>el.dataset.studioFinanceTab===item.finance);
      tab?.click();
    }
    root.requestAnimationFrame(()=>{
      if(!isSignedIn())return;
      const target=item.target&&$(item.target);
      if(target&&!target.closest('[hidden],.ops-inactive,.studio-ux-inactive'))focusTarget(target);
      else {
        // A record-backed panel may legitimately be unavailable; stay on its section.
        const title=$('workspaceHeading');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}
        root.scrollTo({top:0,behavior:'instant'});
      }
    });
  }
  root.MonseStudioNavigation=Object.freeze({
    toolRequest:directory.toolRequest,
    toolAnswer(prompt,lang){
      if(!isSignedIn())return null;
      const request=directory.toolRequest(prompt);
      const cleared=request?.recent==='clear'?clearRecents():null;
      return directory.toolAnswer(prompt,lang,recentTools(),cleared);
    },
    rememberExternal(id){
      if(!isSignedIn())return false;
      const item=directory.byId(id);
      if(!item?.external)return false;
      remember(item);return true;
    },
    openTool(id,closeChat){
      if(!isSignedIn())return false;
      const item=directory.byId(id);
      if(id!=='directory'&&(!item||item.external))return false;
      if(typeof closeChat==='function')closeChat();
      if(id==='directory')open($('aceLaunch'));
      else visit(item,{preventDefault(){}});
      return true;
    }
  });
  for(const launcher of launchers){
    launcher.hidden=false;launcher.addEventListener('click',()=>launcher.hasAttribute('data-studio-mobile-menu')?openDrawer(launcher):open(launcher));
  }
  const mobile=workspace.querySelector('.studio-mobile-heading');if(mobile)mobile.hidden=false;
  doc.body.dataset.studioToolsReady='true';
  $('studioToolsClose')?.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{search.value='';results.replaceChildren();status.hidden=true;const prior=returnFocus;returnFocus=null;restoreLauncher(prior);});
  search.addEventListener('input',render);
  search.addEventListener('keydown',e=>{if(e.key==='Enter'&&search.value.trim()){const first=results.querySelector('a');if(first){e.preventDefault();first.click();}}});
  results.addEventListener('click',e=>{
    const link=e.target.closest('a[data-studio-tool]');if(!link||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    visit(directory.byId(link.dataset.studioTool),e);
  });
  doc.addEventListener('keydown',e=>{
    if(e.defaultPrevented)return;
    if(e.key==='Escape'&&more?.open&&!doc.querySelector('dialog[open]')){e.preventDefault();more.open=false;more.querySelector('summary')?.focus();return;}
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'&&isSignedIn()){
      if(doc.querySelector('dialog[open]')&&!dialog.open)return;
      e.preventDefault();if(dialog.open)search.focus();else open(doc.activeElement);
    }
  });
  doc.addEventListener('click',e=>{if(more?.open&&!more.contains(e.target))more.open=false;});
  function onWorkspace(){
    if(!isSignedIn()){
      if(dialog.open)dialog.close();if(drawer?.open)drawer.close();if(more)more.open=false;return;
    }
    if(openRequested){
      openRequested=false;
      const url=new URL(root.location.href);url.searchParams.delete('tools');
      root.history.replaceState(null,'',url.pathname+url.search+url.hash);
      root.requestAnimationFrame(()=>open(launchers.find(el=>el.getClientRects().length)));
    }
  }
  new MutationObserver(onWorkspace).observe(workspace,{attributes:true,attributeFilter:['hidden','class']});
  onWorkspace();
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const groups=[
    ['Overview',[
      {id:'overview',label:'Overview',section:'overview',keywords:'home dashboard monse os desktop widgets'},
      {id:'notifications',label:'Notifications',section:'notifications',target:'studioNotificationInbox',keywords:'unread alerts updates'},
      {id:'ask',label:'Ask Ash',action:'ash',keywords:'assistant chat voice'},
      {id:'settings',label:'Studio settings',action:'settings',keywords:'face id fingerprint passkey sign in password'},
      {id:'layout',label:'Customize dashboard',action:'customize',keywords:'appearance theme layout widgets hide show'},
      {id:'health',label:'System health & backups',section:'overview',target:'studioHealth',keywords:'storage usage limits'},
      {id:'weather',label:'Weather forecast',section:'overview',target:'studioWeather',keywords:'temperature clothing rain weekly weather'}
    ]],
    ['Clients & projects',[
      {id:'business',label:'Business studio',section:'business',target:'studioBusiness',keywords:'monse media services'},
      {id:'clients',label:'Clients & services',external:'admin-clients.html',keywords:'customer directory client management'},
      {id:'new-service',label:'Start a new service',external:'admin-clients.html?new=1',keywords:'create customer booking'},
      {id:'projects',label:'Projects & inquiries',section:'business',target:'studioProjects',keywords:'inbox pending requests bookings'},
      {id:'workflow',label:'Bookings & payments',section:'business',target:'workflowStudio',keywords:'deposits balances contracts workflow'},
      {id:'estimates',label:'Estimates & deposit calculator',section:'business',target:'studioDepositEstimate',keywords:'quotes rates pricing'},
      {id:'agreements',label:'Agreement draft',section:'business',target:'studioAgreementDraft',keywords:'contract template signature'},
      {id:'galleries',label:'Gallery delivery',external:'admin-deliveries.html',keywords:'photos upload archive client gallery'},
      {id:'new-gallery',label:'New gallery',external:'admin-deliveries.html#newGallery',keywords:'create upload delivery'},
      {id:'photo-edits',label:'Client photo edits',external:'admin-deliveries.html#studioEditRequests',keywords:'retouch request revisions'}
    ]],
    ['Creative studio',[
      {id:'portfolio',label:'Portfolio tools',section:'business',target:'studioPortfolio',keywords:'public work portfolio'},
      {id:'portfolio-editor',label:'Portfolio editor',external:'portfolio-editor.html',keywords:'arrange images positions'},
      {id:'selections',label:'Portfolio selections',external:'portfolio-admin.html',keywords:'choose photographs slots'},
      {id:'palettes',label:'Color palettes',external:'palettes.html',keywords:'brand color design palette generator'},
      {id:'creative',label:'Creative tools',section:'business',target:'studioCreativeTools',keywords:'production planning'},
      {id:'shots',label:'Shot planning',section:'business',target:'studioCreativePlanner',keywords:'shot list preproduction'},
      {id:'ideas',label:'Ideas & content',section:'business',target:'studioCreativeDesk',keywords:'content calendar marketing creative ideas'},
      {id:'locations',label:'Location archive',section:'business',target:'studioLocations',keywords:'scout parking light permits'},
      {id:'margin',label:'Project profitability',section:'business',target:'studioProjectMargin',keywords:'costs effective hourly time'},
      {id:'captions',label:'Captions & subtitles',section:'business',target:'studioCaptions',keywords:'SRT VTT transcript timing'}
    ]],
    ['Calendar & planning',[
      {id:'calendar',label:'Calendar & sessions',section:'calendar',target:'studioPlanner',keywords:'appointments schedules bookings date'},
      {id:'availability',label:'Availability & studio hours',section:'calendar',target:'studioAvailability',keywords:'open hours override days'},
      {id:'capacity',label:'Weekly capacity',section:'calendar',target:'studioWeeklyCapacity',keywords:'work shifts workload'},
      {id:'tasks',label:'Dated tasks & reminders',section:'calendar',target:'studioDatedTasks',keywords:'checklist to do due date'}
    ]],
    ['Finances',[
      {id:'finances',label:'Finances',section:'finances',keywords:'reserve finance overview'},
      {id:'budget',label:'Monthly budget',section:'finances',target:'studioFinances',finance:'monthly',keywords:'expenses bills ledger receipts income'},
      {id:'paychecks',label:'Paychecks',section:'finances',target:'studioFinances',finance:'paychecks',keywords:'paycheck plan calculator income'},
      {id:'debt',label:'Debt & credit',section:'finances',target:'studioFinances',finance:'debt',keywords:'debt payoff credit score'},
      {id:'work-schedule',label:'Work Schedule',section:'finances',target:'studioWorkSchedule',finance:'shifts',keywords:'shift timeline worked hours scheduled gross payroll take home'},
      {id:'savings',label:'Savings & financial goals',section:'finances',target:'studioFinances',finance:'savings',keywords:'emergency fund targets'},
      {id:'vehicle',label:'Vehicle plan',section:'finances',target:'studioVehiclePlan',finance:'vehicle',keywords:'car Camry Toyota maintenance replacement'},
      {id:'tax',label:'Tax & private documents',section:'finances',target:'studioFinances',finance:'tax',keywords:'tax organizer vault W2'}
    ]],
    ['Academics & personal',[
      {id:'school',label:'Courses & GPA',section:'school',target:'studioSchool',keywords:'school college grades academic'},
      {id:'assignments',label:'Assignments',section:'school',target:'studioAcademicAssignments',keywords:'homework coursework deadlines'},
      {id:'grades',label:'Grade recovery',section:'school',target:'studioAcademicRecovery',keywords:'academic probation grades calculator'},
      {id:'goals',label:'Personal goals',section:'personal',target:'studioPersonal',keywords:'life lifestyle goals'},
      {id:'moving',label:'Moving plan',section:'personal',target:'studioMoveScenario',keywords:'apartment rent moving estimate'},
      {id:'ash-care',label:'My Cat',section:'ash',target:'studioAsh',keywords:'ash cat care vet reminders pet litter fountain appointments'},
      {id:'ash-monthly',label:'My Cat care checklist',section:'ash',target:'opsAshForm',keywords:'ash monthly clean litter change water filter'}
    ]]
  ].map(([group,items])=>Object.freeze({group,items:Object.freeze(items.map(Object.freeze))}));
  const normalized=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const byId=id=>groups.flatMap(g=>g.items).find(item=>item.id===id);
  const find=query=>{
    const terms=normalized(query).split(' ').filter(Boolean);
    return groups.map(({group,items})=>({group,items:items.filter(item=>{
      const haystack=normalized(group+' '+item.label+' '+item.keywords);
      return terms.every(term=>haystack.includes(term));
    })})).filter(g=>g.items.length);
  };
  const url=item=>item.external||('admin.html?section='+(item.section||'overview')+(item.finance?'&finance='+item.finance:'')+(item.target?'#'+item.target:''));
  // Match how the owner describes a task, then route exclusively through the existing tool directory.
  const aliases=[
    ['ash-care',/\b(?:my cat|cat care|ash care|cuidados de mi gato)\b/],
    ['grades',/\b(?:what grade(?:s)? (?:do|would|will) i need|grade recovery|grade calculator|target grade|raise my grade|que (?:nota|calificacion) necesito|calculadora de (?:notas|calificaciones))\b/],
    ['galleries',/\b(?:send|deliver|upload|share|find|manage)\s+(?:(?:my|the|a|an|client|private|photo)\s+)*(?:gallery|galleries)\b|\b(?:enviar|envio|entregar|entrego|subir|subo|compartir|comparto|buscar|busco)\s+(?:(?:mi|la|una)\s+)?galerias?\b/],
    ['workflow',/\b(?:check|track|see|look up|find)\s+(?:(?:a|the|my|client|remaining|unpaid)\s+)*(?:balance|payment|deposit)s?\b|\b(?:unpaid balance|payment history|client balance|saldo del cliente|ver (?:el )?saldo|revisar (?:el )?pago)\b/],
    ['settings',/\b(?:face id|touch id|fingerprint|passkeys?|huella digital|llaves? de acceso)\b/],
    ['paychecks',/\b(?:paycheck(?:s)?|cheque de pago)\b/],
    ['budget',/\b(?:monthly budget|track (?:my )?expenses|presupuesto(?: mensual)?|registrar (?:mis )?gastos)\b/],
    ['assignments',/\b(?:assignments?|homework|tareas escolares)\b/],
    ['school',/\b(?:gpa|promedio de notas)\b/],
    ['photo-edits',/\b(?:edit requests?|photo edits?|solicitudes? de edicion)\b/],
    ['locations',/\b(?:location archive|scout locations?|archivo de locaciones)\b/],
    ['health',/\b(?:storage limits?|storage usage|system health|espacio de almacenamiento)\b/]
  ];
  const overview=/^(?:(?:show|tell) me )?(?:what(?: s| is) (?:in|inside|on) (?:my |the )?(?:studio|admin(?: page)?)|what can i do (?:here|in (?:my |the )?studio)|(?:my |the )?studio tools|available tools|tool directory|what tools are in (?:my |the )?studio|que (?:hay|puedo hacer) en (?:mi |el )?estudio|herramientas (?:del|de mi) estudio)$/;
  const lead=/^(?:where (?:do|can|should) i(?: (?:go|look))?(?: to)?|where (?:is|are)|how (?:do|can) i|show me where to|take me to|take me where i can|donde(?: (?:puedo|debo|esta|estan|encuentro))?|como (?:puedo|hago para)|llevame a)\b\s*/;
  const filler=/\b(?:where|how|what|which|i|my|me|do|la|el|las|los|mis|mi|un|una|a|an|the|can|to|go|find|see|open|look|for|check|please|por|favor)\b/g;
  function toolRequest(prompt){
    const q=normalized(prompt).replace(/^(?:(?:hey|hi|oye|hola) )?(?:ash|ace)\b\s*/, '').replace(/^(?:please|por favor) /,'');
    if(!q||q.length>240)return null;
    if(overview.test(q))return {overview:true};
    if(/^(?:pick up where i left off|resume where i left off|(?:show (?:me )?)?(?:my )?recent(?:ly used)? (?:studio )?tools|what tools (?:did|have) i (?:open|opened|used)|retoma donde me quede|continua donde me quede|(?:muestra mis )?herramientas recientes)$/.test(q))return {recent:'show'};
    if(/^(?:(?:clear|forget|reset) (?:my )?recent(?: studio)? tools|(?:borra|olvida) (?:mis )?herramientas recientes)$/.test(q))return {recent:'clear'};
    const match=aliases.find(([,re])=>re.test(q));
    const explicit=lead.test(q);
    if(!explicit&&!/^(?:what grade|que (?:nota|calificacion) necesito)\b/.test(q))return null;
    return {id:match?.[0],query:q.replace(lead,'').replace(filler,' ').replace(/\s+/g,' ').trim()};
  }
  function validRecents(ids){
    if(!Array.isArray(ids))return [];
    const valid=[];
    for(const id of ids.slice(0,25)){
      if(typeof id==='string'&&id!=='ask'&&byId(id)&&!valid.includes(id))valid.push(id);
      if(valid.length===5)break;
    }
    return valid;
  }
  const actionFor=item=>({label:item.label,href:url(item),toolId:item.external?null:item.id,externalToolId:item.external?item.id:null});
  function toolAnswer(prompt,lang='en',recent=[],cleared=null){
    const req=toolRequest(prompt);
    if(!req)return null;
    const es=lang==='es'||/^(?:(?:hola|oye|ash)\s+)*(?:donde|como|que|llevame|herramientas|retoma|continua|muestra|borra|olvida)\b/.test(normalized(prompt));
    const directoryAction={label:es?'Ver todas las herramientas':'Browse all Studio tools',href:'admin.html?tools=1',toolId:'directory'};
    if(req.recent==='clear')return {
      text:cleared===true?(es?'Borré la lista de herramientas recientes de este navegador.':'I cleared the recent tools list on this browser.'):(es?'Vacié la lista de esta pestaña, pero no pude borrar el almacenamiento del navegador.':'I cleared this tab’s list, but couldn’t clear the browser storage.'),
      actions:[]
    };
    if(req.recent==='show'){
      const items=validRecents(recent).map(byId);
      return {
        text:items.length?(es?'Estas son las últimas herramientas que abriste desde Ash o el directorio.':'Here are the last tools you opened from Ash or the tool directory.'):
          (es?'Todavía no hay herramientas recientes. Abre una desde Ash o el directorio para que aparezca aquí.':'No recent tools yet. Open one from Ash or the tool directory and it’ll show up here.'),
        actions:items.length?items.map(actionFor):[directoryAction]
      };
    }
    if(req.overview)return {
      text:es?'Puedes gestionar clientes y galerías, planear sesiones y revisar tus finanzas y clases. Dime qué quieres hacer o di «herramientas recientes» para retomar.':'Studio has tools for clients and galleries, session planning, finances, and school. Tell me what you want to do, or say “Pick up where I left off.”',
      actions:['galleries','calendar','budget','grades'].map(id=>actionFor(byId(id))).concat(directoryAction)
    };
    const item=req.id&&byId(req.id);
    const matches=(item?[item]:req.query?find(req.query).flatMap(g=>g.items):[]).filter(x=>x.id!=='ask');
    if(!matches.length)return {
      text:es?'No encontré una herramienta con esa descripción. Prueba con algo como «¿Dónde reviso mi presupuesto?» o abre el directorio.':'I couldn’t match that to a Studio tool. Try a phrase like “Where do I check my budget?” or browse the directory.',
      actions:[directoryAction]
    };
    return {
      text:matches.length===1?(es?'Abre «'+matches[0].label+'» para empezar.':'Open '+matches[0].label+' to get started.'):(es?'Estas son las herramientas más cercanas.':'Here are the closest Studio tools.'),
      actions:matches.slice(0,3).map(actionFor)
    };
  }
  return Object.freeze({groups:Object.freeze(groups),byId,find,url,toolRequest,toolAnswer,validRecents});
});
