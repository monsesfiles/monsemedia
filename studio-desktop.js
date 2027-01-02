/* Private Monse OS overview. Existing editor, planner, Ash and audio stay authoritative. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id),w=$('workspace'),grid=$('studioDesktop'),core=window.MonseDesktopCore;
 if(!w||!grid||!core)return;
 const widgets=new Map([...grid.querySelectorAll(':scope > [data-desktop-widget]')].map(n=>[n.dataset.desktopWidget,n]));
 const names={folders:'Folders',ace:'Ash briefing',ash:'Ash portrait',calendar:'Calendar',tasks:'Priorities',music:'Soundtrack',vision:'Vision board',inquiries:'Studio inbox',upcoming:'Upcoming sessions',projects:'Active projects',galleries:'Delivered galleries',weather:'Weather'};
 const key='monse-os-desktop-v1';
 let prefs=core.normalize(null),editing=false,dragged=null,epoch=0,portraitURL=null,walkURL=null,ownerClient=null,ownerId=null;
 try{prefs=core.normalize(JSON.parse(localStorage.getItem(key)||'null'));}catch{}
 const E=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
 const B=(text,fn,label)=>{const b=E('button',text);b.type='button';if(label)b.setAttribute('aria-label',label);b.addEventListener('click',fn);return b;};
 function save(){try{localStorage.setItem(key,JSON.stringify(prefs));$('desktopSaveStatus').textContent='Saved on this device.';}catch{$('desktopSaveStatus').textContent='Layout updated for this visit; storage unavailable.';}}
 function apply(persist=true){
  prefs=core.normalize(prefs);document.body.dataset.desktopTheme=prefs.theme;$('desktopTheme').value=prefs.theme;$('desktopFocus').setAttribute('aria-pressed',String(prefs.focus));grid.dataset.focus=String(prefs.focus);
  for(const id of prefs.order){const node=widgets.get(id);if(!node)continue;node.style.setProperty('--desktop-cols',String(prefs.widths[id]));node.hidden=prefs.hidden.includes(id)||(!editing&&prefs.focus&&node.hasAttribute('data-desktop-decorative'));grid.append(node);}
  grid.dataset.editing=String(editing);w.dataset.desktopMusic=String(!widgets.get('music').hidden);w.dataset.desktopReady='true';
  for(const box of $('desktopWidgetPicker').querySelectorAll('input[data-widget]'))box.checked=!prefs.hidden.includes(box.dataset.widget);
  for(const node of grid.querySelectorAll('select[data-size]'))node.value=String(prefs.widths[node.dataset.size]);if(persist)save();
 }
 function setEditing(value){editing=value;$('desktopSettings').hidden=!editing;$('desktopCustomize').setAttribute('aria-expanded',String(editing));$('desktopCustomize').textContent=editing?'Done':'Customize';apply(false);}
 for(const [id,node] of widgets){
  const line=E('label',undefined,'desktop-picker-option'),check=E('input');check.type='checkbox';check.dataset.widget=id;check.disabled=id==='folders';check.addEventListener('change',()=>{prefs.hidden=check.checked?prefs.hidden.filter(k=>k!==id):[...prefs.hidden,id];apply();});line.append(check,E('span',names[id]||id));$('desktopWidgetPicker').append(line);
  const controls=E('div',undefined,'desktop-widget-edit');
  const handle=B('⠿',()=>{},'Drag '+names[id]);handle.className='desktop-drag';handle.draggable=true;handle.addEventListener('dragstart',e=>{if(!editing)return;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);dragged=id;node.dataset.dragging='true';});handle.addEventListener('dragend',()=>{dragged=null;delete node.dataset.dragging;grid.querySelectorAll('[data-drop]').forEach(n=>delete n.dataset.drop);});
  const up=B('↑',()=>{prefs.order=core.shift(prefs.order,id,-1);apply();up.focus();},'Move '+names[id]+' earlier'),down=B('↓',()=>{prefs.order=core.shift(prefs.order,id,1);apply();down.focus();},'Move '+names[id]+' later');
  const size=E('select');size.dataset.size=id;size.setAttribute('aria-label','Resize '+names[id]);for(const n of core.sizes){const o=E('option',({3:'Small',4:'Medium',5:'Medium +',6:'Half',8:'Wide',9:'Wide +',12:'Full'})[n]);o.value=String(n);size.append(o);}size.addEventListener('change',()=>{prefs.widths[id]=Number(size.value);apply();size.focus();});controls.append(handle,up,down,size);node.prepend(controls);
  node.addEventListener('dragover',e=>{if(!editing||!dragged||id===dragged)return;e.preventDefault();e.dataTransfer.dropEffect='move';node.dataset.drop='true';});
  node.addEventListener('dragleave',()=>delete node.dataset.drop);
  node.addEventListener('drop',e=>{if(!editing||!dragged)return;e.preventDefault();delete node.dataset.drop;const rect=node.getBoundingClientRect();prefs.order=core.move(prefs.order,dragged,id,e.clientY<rect.top+rect.height/2);apply();});
 }
 $('desktopTheme').addEventListener('change',()=>{prefs.theme=$('desktopTheme').value;apply();});
 $('desktopFocus').addEventListener('click',()=>{prefs.focus=!prefs.focus;apply();});
 $('desktopCustomize').addEventListener('click',()=>setEditing(!editing));
 $('desktopReset').addEventListener('click',()=>{prefs=core.normalize({theme:prefs.theme});apply();});
 apply(false);
 const folderRoutes={
  business:{title:'Monse Media',links:[['Studio home','#studioBusiness'],['Projects & inquiries','#studioProjects'],['Gallery delivery','admin-deliveries.html'],['Client photo edits','admin-deliveries.html#studioEditRequests'],['Portfolio tools','#studioPortfolio'],['Estimates & agreements','#studioEstimates'],['Color palette studio','palettes.html']]},
  school:{title:'Academics',links:[['Courses & GPA','#studioSchool'],['Assignments & reminders','#studioPlanningTools']]},
  finances:{title:'Finances',links:[['Budgets, debt & paycheck planning','#studioFinances']]},
  ash:{title:'My Cat',links:[['Cat care planner','#studioAsh']]},
  personal:{title:'Personal goals',links:[['Goals, vehicle & moving plans','#studioPersonal']]},
  calendar:{title:'Calendar',links:[['Studio planner','#studioPlanner'],['Availability','#studioAvailability'],['Dated tasks','#studioPlanningTools']]}
 };
 const dialog=$('desktopFolderDialog'),fLinks=$('desktopFolderLinks');let folderTrigger=null;
 for(const button of grid.querySelectorAll('[data-desktop-folder]'))button.addEventListener('click',()=>{if(w.hidden)return;const f=folderRoutes[button.dataset.desktopFolder];if(!f)return;folderTrigger=button;$('desktopFolderTitle').textContent=f.title;fLinks.replaceChildren();for(const [label,url] of f.links){const a=E('a',label);a.href=url;a.append(E('span','↗'));a.addEventListener('click',()=>dialog.close());fLinks.append(a);}dialog.showModal();});
 $('desktopFolderClose').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{if(folderTrigger?.isConnected&&!w.hidden)folderTrigger.focus({preventScroll:true});folderTrigger=null;});
 // Mirror real planner calendar so navigation and confirmed bookings remain synchronized.
 const dateSource=$('plannerDays'),calDays=$('desktopCalendarDays');
 function calendar(){
  if(w.hidden)return;
  $('desktopCalendarMonth').textContent=$('plannerMonth').textContent||'—';
  $('desktopCalendarSelected').textContent=$('plannerSelectedDate').textContent||'Loading calendar…';
  $('desktopCalendarAppointments').replaceChildren(...[...$('plannerDayAppointments').children].map(n=>E('p',n.textContent)));
  const children=[...dateSource.children];calDays.replaceChildren(...children.map(n=>{if(n.tagName!=='BUTTON')return E('span');const b=B(n.textContent,()=>{const value=n.textContent;n.click();requestAnimationFrame(()=>[...calDays.querySelectorAll('button')].find(x=>x.textContent===value)?.focus());});b.dataset.booked=n.dataset.booked||'false';for(const a of ['aria-pressed','aria-current'])if(n.hasAttribute(a))b.setAttribute(a,n.getAttribute(a));if(n.dataset.booked==='true')b.setAttribute('aria-label',n.textContent+', confirmed session');return b;}));
  $('desktopCalendarPrev').disabled=!children.length;$('desktopCalendarNext').disabled=!children.length;
 }
 $('desktopCalendarPrev').addEventListener('click',()=>$('plannerPrev').click());$('desktopCalendarNext').addEventListener('click',()=>$('plannerNext').click());
 const calObserver=new MutationObserver(calendar);for(const id of ['plannerDays','plannerMonth','plannerSelectedDate','plannerDayAppointments'])calObserver.observe($(id),{childList:true,subtree:true,attributes:true,characterData:true});
 // Read the current authenticated workspace through its in-memory bridge.
 function taskStatus(){if(w.hidden)return;$('desktopTaskStatus').textContent=$('ownerPlanStatus').textContent;$('desktopSaveTasks').disabled=$('ownerPlanSave').disabled;}
 function taskRender(){
  if(w.hidden)return;const data=window.MonseDesktopWorkspace?.snapshot();const target=$('desktopTasks'),goals=$('desktopGoals');target.replaceChildren();goals.replaceChildren();
  if(!data){target.append(E('p','Waiting for your private checklist…'));goals.append(E('p','Waiting for your saved goals…'));taskStatus();return;}
  const open=data.tasks.filter(t=>!t.done).sort((a,b)=>String(a.due).localeCompare(String(b.due))).slice(0,5);
  for(const t of open){const label=E('label',undefined,'desktop-task');const checkbox=E('input');checkbox.type='checkbox';checkbox.checked=false;checkbox.disabled=data.taskSaving===true;checkbox.addEventListener('change',()=>{const done=checkbox.checked;checkbox.checked=false;window.MonseDesktopWorkspace?.toggle(t.id,done);});const copy=E('span');copy.append(E('strong',t.title),E('small',t.category+' · '+t.due));label.append(checkbox,copy);target.append(label);}
  if(!open.length)target.append(E('p','No open tasks. Add one in your planner.'));
  for(const g of data.goals.filter(g=>g.name).slice(0,2)){const row=E('div',undefined,'desktop-goal');row.append(E('strong',g.name));if(g.note)row.append(E('small',g.note));if(g.progress!==null&&g.progress!==''&&Number.isFinite(Number(g.progress))){const progress=E('progress');progress.max=100;progress.value=Math.max(0,Math.min(100,Number(g.progress)));progress.setAttribute('aria-label',g.name+' progress');row.append(progress,E('small',progress.value+'% recorded'));}goals.append(row);}
  if(!goals.children.length)goals.append(E('p','Save a goal in Personal goals to see it here.'));taskStatus();
 }
 window.addEventListener('monse-owner-workspace-change',taskRender);const statusObserver=new MutationObserver(taskStatus);statusObserver.observe($('ownerPlanStatus'),{childList:true,subtree:true,characterData:true});statusObserver.observe($('ownerPlanSave'),{attributes:true,attributeFilter:['disabled']});$('desktopSaveTasks').addEventListener('click',()=>$('ownerPlanSave').click());
 // Reuse existing authorized audio and play/pause state, including Ash volume ducking.
 function music(){const playing=$('adminMusicToggle').getAttribute('aria-pressed')==='true';$('desktopPlay').setAttribute('aria-pressed',String(playing));$('desktopPlay').setAttribute('aria-label',playing?'Pause admin soundtrack':'Play admin soundtrack');$('desktopPlay').textContent=playing?'Ⅱ':'▶';$('desktopMusicStatus').textContent=$('adminMusicStatus').textContent;$('desktopVolume').value=$('adminMusicVolume').value;widgets.get('music').dataset.playing=String(playing);}
 $('desktopPlay').addEventListener('click',()=>{if(window.MonseAdminSound?.togglePlayback)window.MonseAdminSound.togglePlayback();else $('adminMusicToggle').click();});$('desktopVolume').addEventListener('input',()=>{$('adminMusicVolume').value=$('desktopVolume').value;$('adminMusicVolume').dispatchEvent(new Event('input',{bubbles:true}));});$('adminMusicVolume').addEventListener('input',music);const musicObserver=new MutationObserver(music);musicObserver.observe($('adminMusicToggle'),{attributes:true,attributeFilter:['aria-pressed','aria-label']});musicObserver.observe($('adminMusicStatus'),{childList:true,subtree:true,characterData:true});music();
 // Both portraits and generated walk cycles are retrieved only for the verified owner.
 const ash=$('desktopAshImage'),ashStatus=$('desktopAshStatus'),walk=$('studioAshWalker'),overlay=$('studioAshOverlay'),toggle=$('studioAshWalkToggle'),walkStatus=$('studioAshWalkStatus');
 const footer=w.querySelector('.ops-mobile-footer');
 function sizeAshOverlay(){if(!overlay)return;const navHeight=footer?.getBoundingClientRect().height||0;overlay.style.setProperty('--ash-nav-height',navHeight+'px');const width=document.documentElement.clientWidth;const size=Math.min(210,Math.max(120,width*.19));overlay.style.setProperty('--ash-patrol-duration',(2*(width+size*1.1+20)/72).toFixed(1)+'s');}
 function syncAshVisibility(){if(!overlay||!walk)return;overlay.hidden=w.hidden||w.dataset.opsSection!=='ash'||walk.hidden;if(!overlay.hidden)sizeAshOverlay();}
 function clearImages(){for(const url of [portraitURL,walkURL])if(url)URL.revokeObjectURL(url);portraitURL=null;walkURL=null;ash.hidden=true;ash.removeAttribute('src');ashStatus.hidden=false;ashStatus.textContent='Loading Ash’s private portrait…';if(walk){walk.hidden=true;walk.removeAttribute('src');toggle.disabled=true;walkStatus.textContent='Loading Ash…';syncAshVisibility();}}
 function makeBlob(row){if(!['image/webp','image/jpeg','image/png','image/gif'].includes(row.mime)||typeof row.image_base64!=='string'||row.image_base64.length>1500000)throw Error('Invalid image');const raw=atob(row.image_base64),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));return URL.createObjectURL(new Blob([bytes],{type:row.mime}));}
 async function editCount(token=epoch){if(!ownerClient||w.hidden)return;try{const r=await ownerClient.from('photo_edit_requests').select('id',{count:'exact',head:true}).in('status',['submitted','in_progress']);if(token===epoch&&!w.hidden)$('desktopEditCount').textContent=r.error?'—':String(r.count??0);}catch{if(token===epoch&&!w.hidden)$('desktopEditCount').textContent='—';}}
 // The legacy edit-request counter is separate from owner-only D1 imagery.
 // Failure to reconnect that still-unmigrated data must never hide Ash.
 async function connectEditCount(token){
  try{const client=await window.MonseAPI.deliveryClient(),u=await client.auth.getUser();if(u.error||!u.data?.user?.email_confirmed_at)return;const id=u.data.user.id;const role=await client.from('studio_admins').select('user_id').eq('user_id',id).maybeSingle();if(role.error||!role.data||w.hidden||token!==epoch)return;ownerClient=client;ownerId=id;void editCount(token);}catch{}
 }
 async function open(){
  const token=++epoch;clearImages();ownerClient=null;ownerId=null;void connectEditCount(token);
  try{const response=await fetch('/api/studio-desktop-images',{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error('Private imagery unavailable.');const result=await response.json();if(w.hidden||token!==epoch)return;
   if(!Array.isArray(result.images))throw Error('Private imagery unavailable.');
   const portrait=result.images.find(x=>x.slot==='ash'),motion=result.images.find(x=>x.slot==='ash_walk');
   if(portrait){portraitURL=makeBlob(portrait);ash.src=portraitURL;ash.hidden=false;ashStatus.hidden=true;}else ashStatus.textContent='No portrait saved.';
   if(motion&&walk){walkURL=makeBlob(motion);walk.src=walkURL;walk.hidden=false;walkStatus.textContent='';toggle.disabled=false;syncAshVisibility();}else if(walk){$('studioAshWalkStatus').textContent='Walking animation unavailable.';}
  }catch{if(!w.hidden&&token===epoch){ashStatus.textContent='Private portrait unavailable. Refresh to try again.';if(walk)$('studioAshWalkStatus').textContent='Walking animation unavailable.';}}
 }
 $('refreshProjects').addEventListener('click',()=>{if(!portraitURL)open();else editCount();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!w.hidden)editCount();});
 if(walk&&overlay){if(footer&&typeof ResizeObserver==='function')new ResizeObserver(sizeAshOverlay).observe(footer);window.addEventListener('resize',sizeAshOverlay);toggle.disabled=true;toggle.addEventListener('click',()=>{const paused=overlay.dataset.paused!=='true';overlay.dataset.paused=String(paused);toggle.setAttribute('aria-pressed',String(paused));toggle.textContent=paused?'Resume Ash':'Pause Ash';});}
 function sync(){if(w.hidden){epoch++;ownerClient=null;ownerId=null;clearImages();if(dialog.open)dialog.close();setEditing(false);$('desktopEditCount').textContent='—';calDays.replaceChildren();$('desktopCalendarAppointments').replaceChildren();$('desktopCalendarSelected').textContent='';$('desktopCalendarMonth').textContent='—';$('desktopTasks').replaceChildren();$('desktopGoals').replaceChildren();$('desktopTaskStatus').textContent='';}else{open();taskRender();calendar();}}
 new MutationObserver(sync).observe(w,{attributes:true,attributeFilter:['hidden']});new MutationObserver(()=>{syncAshVisibility();if(w.dataset.opsSection!=='overview'&&editing)setEditing(false);if(dialog.open&&w.dataset.opsSection!=='overview')dialog.close();if(w.dataset.opsSection==='overview'){taskRender();calendar();editCount();}}).observe(w,{attributes:true,attributeFilter:['data-ops-section']});sync();
})();

