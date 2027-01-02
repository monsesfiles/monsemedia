(() => {
  'use strict';
  const $=id=>document.getElementById(id),w=$('workspace'),core=window.MonseOwnerCore;
  if(!w||!core||!$('planningTasks'))return;
  const list=$('planningTasks'),form=$('planningTaskForm'),status=$('ownerPlanStatus'),save=$('ownerPlanSave');
  let state=null,db=null,owner=null,stamp=null,epoch=0,dirty=false,saving=false,basePlan={},projectNotice=null;
  const shotCore=window.MonseProjectShotLists,milestones=window.MonseMilestones,catCore=window.MonseStudioCatCare;
  const shiftCore=window.MonseWorkSchedule,SHIFT_PATCH=Symbol("private-work-schedule");
  const CAT_PATCH=Symbol("private-cat-care"),TASK_PATCH=Symbol("private-task-completion");
  let completedOpen=false,taskSaving=false;
  const normalizeMilestones=rows=>{
    const used=new Set();
    return (Array.isArray(rows)?rows:[]).flatMap(row=>{
      if(!shotCore?.projectId(row?.projectId)||used.has(row.projectId)||used.size>=100)return [];
      const items=milestones.normalize(row.items);
      if(!items.length)return [];
      used.add(row.projectId);return [{projectId:row.projectId,items}];
    });
  };
  const sections={
    shotLists:shotCore&&{name:'Shot list',normalize:shotCore.lists,replace:shotCore.replace},
    projectMilestones:milestones&&shotCore&&{name:'Milestones',normalize:normalizeMilestones,replace(rows,id,items){
      const list=normalizeMilestones(rows),i=list.findIndex(r=>r.projectId===id),next=milestones.normalize(items);
      if(i<0&&next.length&&list.length>=100)throw Error('Maximum 100 project milestone plans. Clear an unused plan first.');
      if(i>=0)list.splice(i,1,...(next.length?[{projectId:id,items:next}]:[]));
      else if(next.length)list.push({projectId:id,items:next});
      return list;
    }}
  };
  const blank=()=>({tasks:[],courses:[],goals:[],care:[],projects:[],shotLists:[],locations:[],projectMilestones:[]});
  const workspacePlan=p=>{const b=blank();const clean=Object.fromEntries(Object.keys(b).map(k=>[k,sections[k]?sections[k].normalize(p[k]):Array.isArray(p[k])?JSON.parse(JSON.stringify(p[k])):b[k]]));
    if(catCore)clean.catCare=catCore.normalize(p.catCare);
    if(shiftCore)clean.workSchedule=shiftCore.normalize(p.workSchedule);
    return clean;
  };
  const selectedProject=()=>{const id=window.MonseStudioRecords?.selectedProjectId?.();return shotCore?.projectId(id)?id:null;};
  const listFor=(key,plan,id)=>sections[key].normalize(plan[key]).find(x=>x.projectId===id)?.items||[];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  function notifyShotSave(){window.dispatchEvent(new Event('monse-shot-save-state'));}

  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  const E=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;};
  function message(t){status.textContent=t;document.querySelectorAll('[data-owner-status]').forEach(x=>x.textContent=t);notifyShotSave();}
  function edit(){dirty=true;message('Unsaved changes · Save private workspace.');summary();notifyDesktop();}
  function button(t,fn){const b=E('button','admin-button-outline',t);b.type='button';b.addEventListener('click',fn);return b;}
  function field(label,value,type,fn,options){
    const l=E('label','',label),i=E(options?'select':'input');
    if(options){options.forEach(v=>{const o=E('option','',v[1]);o.value=v[0];i.append(o);});}
    else {i.type=type;if(type==='number'){i.min='0';i.step='.01';i.max='9999999';}else if(type==='text')i.maxLength=150;}
    i.value=value??(options?options[0][0]:'');i.addEventListener('change',()=>{fn(type==='number'?(i.value===''?null:Number(i.value)):i.value);edit();});l.append(i);return l;
  }
  const academics=window.MonseAcademics?.mount({getPlan:()=>w.hidden?null:state,addTask, today,taskBusy:()=>saving||taskSaving,toggleTask:id=>{if(!state||w.hidden)return;const task=state.tasks.find(item=>item.id===id);if(task)toggleTask(task,true);}});
  const locations=window.MonseStudioLocations?.mount({getPlan:()=>w.hidden?null:state,onEdit:edit,workspace:w,today});
  const cat=window.MonseStudioCatCareUI?.mount({get:()=>!w.hidden&&state?state.catCare:null,getLegacy:()=>!w.hidden&&state?state.care:[],today,saving:()=>saving,save:async next=>await persist(CAT_PATCH,next)});
  const shifts=window.MonseWorkScheduleUI?.mount({get:()=>!w.hidden&&state?(db?{legacy:true}:{periods:state.workSchedule}):null,save:async next=>await persist(SHIFT_PATCH,next)});
  function summary(){
    if(!state)return;
    const s=core.taskStats(state.tasks,today());$('planningBriefingSummary').textContent=s.open+' unfinished private tasks · '+s.today+' due today · '+s.week+' due in the next 7 days · '+s.month+' due this month · '+s.overdue+' overdue.';
    $('ownerTaskSummary').textContent=$('planningBriefingSummary').textContent;
    academics?.render();locations?.render();
    const g=core.gpa(state.courses.filter(x=>!$('ownerSemester').value||x.term===$('ownerSemester').value));$('ownerGPA').textContent=g.value===null?'Enter credit hours and grade points.':'Estimated GPA '+g.value.toFixed(2)+' · '+g.credits+' credits'+(g.excluded?' · '+g.excluded+' incomplete course(s) excluded':'');
  }
  async function toggleTask(t,done){
    if(!state||w.hidden||saving||taskSaving||t.done===done)return false;
    const run=epoch;
    const intent={id:t.id,done,nextId:crypto.randomUUID(),
      newTask:basePlan.tasks?.some(x=>x?.id===t.id)?null:{...t}};
    taskSaving=true;
    const result=persist(TASK_PATCH,intent);
    renderTasks();academics?.render();
    try{return await result;}
    finally{
      if(run===epoch&&!w.hidden){
        taskSaving=false;
        renderTasks();academics?.render();
      }
    }
  }
  function notifyDesktop(){window.dispatchEvent(new Event('monse-owner-workspace-change'));}
  function renderTasks(){
    list.replaceChildren();if(!state)return;
    const pageCategory={school:'School',ash:'Ash',personal:'Personal'}[w.dataset.opsSection];const filter=pageCategory||$('ownerTaskFilter').value;$('ownerTaskFilter').disabled=Boolean(pageCategory);
    const items=state.tasks.filter(t=>!filter||t.category===filter).slice().sort((a,b)=>a.due.localeCompare(b.due));
    const open=items.filter(t=>!t.done),completed=items.filter(t=>t.done);
    if(!open.length)list.append(E('p','admin-muted',completed.length?'No open tasks in this list.':'No matching saved tasks.'));
    function appendTask(host,t){
      const wrapper=E('div','owner-task-row'),label=E('label'),check=E('input'),s=E('span','',t.category+' · '+t.title+' — '+t.due+(t.repeat!=='none'?' · '+t.repeat:''));
      label.dataset.category=t.category;label.dataset.task=t.title;label.dataset.due=t.due;
      check.type='checkbox';check.checked=t.done;check.disabled=saving||taskSaving;
      s.style.textDecoration=t.done?'line-through':'';if(!t.done&&t.due<today())s.textContent+=' · Overdue';
      check.addEventListener('change',()=>{const done=check.checked;check.checked=t.done;void toggleTask(t,done);});
      const remove=button('Remove',()=>{if(saving||taskSaving||!confirm('Remove this saved task?'))return;state.tasks=state.tasks.filter(x=>x.id!==t.id);renderTasks();edit();});
      remove.disabled=saving||taskSaving;
      label.append(check,s);wrapper.append(label,remove);host.append(wrapper);
    }
    open.forEach(t=>appendTask(list,t));
    if(completed.length){
      const history=E('details','owner-task-history');
      history.open=completedOpen;
      history.append(E('summary','','Completed ('+completed.length+')'));
      history.addEventListener('toggle',()=>{if(history.isConnected)completedOpen=history.open;});
      completed.forEach(t=>appendTask(history,t));list.append(history);
    }
    notifyDesktop();
  }
  const specs={
    courses:{host:'ownerCourses',empty:{name:'',term:'',credits:null,points:null,current:null,target:null},fields:[['name','Course','text'],['term','Semester','text'],['credits','Credit hours','number'],['points','Grade points per credit (0–4)','number'],['current','Current grade (%)','number'],['target','Goal grade (%)','number']]},
    goals:{host:'ownerGoals',empty:{name:'',category:'Personal',due:'',progress:0,note:'',targetAmount:null,savedAmount:null},fields:[['name','Goal / project','text'],['category','Category','text',[['Personal','Personal'],['Vehicle','Vehicle'],['Moving','Moving'],['Career','Career']]],['due','Target date','date'],['progress','Progress (%)','number'],['targetAmount','Savings target ($, optional)','number'],['savedAmount','Amount saved ($, optional)','number'],['note','Next step','text']]},
    care:{host:'ownerCare',empty:{name:'',last:'',next:'',note:'',repeat:'none',type:'General'},fields:[['name','Care / veterinary item','text'],['type','Care type','text',['General','Veterinary','Vaccination','Grooming','Supplies','Home care'].map(x=>[x,x])],['repeat','Repeat reminder','text',[['none','One time'],['weekly','Weekly'],['monthly','Monthly']]],['last','Last completed','date'],['next','Next due date','date'],['note','Note','text']]},
    projects:{host:'ownerProjectPlans',empty:{name:'',stage:'Inquiry',total:null,deposit:null,paid:null,due:'',permission:'Unknown'},fields:[['name','Project reference','text'],['stage','Production stage','text',['Inquiry','Quote','Deposit pending','Booked','Shooting','Editing','Ready','Delivered'].map(v=>[v,v])],['total','Agreed total ($)','number'],['deposit','Required deposit ($)','number'],['paid','Confirmed cumulative payment ($)','number'],['due','Delivery deadline','date'],['permission','Publication consent (record only)','text',['Unknown','Denied','Approved'].map(v=>[v,v])]]}
  };
  function renderGroup(kind){
    const spec=specs[kind],host=$(spec.host);host.replaceChildren();
    if(!state[kind].length)host.append(E('p','admin-muted','No private entries yet.'));
    state[kind].forEach((v,index)=>{
      const card=E('article','owner-private-card'),fields=E('div','owner-private-fields');
      for(const [key,label,type,options] of spec.fields)fields.append(field(label,v[key],type,x=>{v[key]=x;projectBalance();},options));
      const balance=E('p','admin-muted');function projectBalance(){if(kind==='goals'){const target=Number(v.targetAmount),saved=Number(v.savedAmount);balance.textContent=target>0&&v.savedAmount!=null&&saved>=0?'Savings progress: '+Math.min(100,Math.round(saved/target*100))+'% · '+new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Math.max(0,target-saved))+' remaining':'Optional: set a savings target and amount saved.';}if(kind==='projects'){const valid=v.total!==null&&v.total!==''&&Number.isFinite(Number(v.total))&&v.paid!==null&&v.paid!==''&&Number.isFinite(Number(v.paid));balance.textContent=valid?'Recorded remaining balance: '+new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Math.max(0,Math.round((Number(v.total)-Number(v.paid))*100)/100))+(Number(v.paid)>Number(v.total)?' · Review potential overpayment':''):'Enter total and manually confirmed payments.';}}projectBalance();
      card.append(fields);if(kind==='projects'||kind==='goals')card.append(balance);
      card.append(button('Remove',()=>{if(!confirm('Remove this private planning entry?'))return;state[kind].splice(index,1);renderGroup(kind);edit();}));
      if((kind==='care'||kind==='goals'||kind==='projects')&&(v.next||v.due))card.append(button('Add due date to task checklist',()=>{if(taskSaving)return message('Wait for the task save to finish.');const due=v.next||v.due,category=kind==='care'?'Ash':kind==='projects'?'Business':'Personal',title=(v.name||'Untitled')+' · '+(kind==='care'?'Care':kind==='projects'?'Deadline':'Goal');if(!state.tasks.some(t=>t.title===title&&t.due===due&&!t.done)){state.tasks.push({id:crypto.randomUUID(),title,category,due,repeat:kind==='care'&&['weekly','monthly'].includes(v.repeat)?v.repeat:'none',done:false});renderTasks();edit();}}));
      host.append(card);
    });
  }
  function render(){renderTasks();for(const kind of Object.keys(specs))renderGroup(kind);summary();cat?.render();shifts?.render();notifyDesktop();}
  function addTask({title,category,due,repeat,done=false}){
    if(!state||w.hidden)throw Error('Open your private workspace first.');
    if(taskSaving)throw Error('Wait for the task save to finish.');
    if(!title||!due||state.tasks.length>=500)throw Error('Enter a valid task; maximum 500 tasks.');
    if(state.tasks.some(t=>t.title===title&&t.category===category&&t.due===due&&!t.done))throw Error('This task already exists.');
    state.tasks.push({id:crypto.randomUUID(),title,category,due,repeat,done});renderTasks();edit();
  }
  form.addEventListener('submit',e=>{e.preventDefault();if(!state||w.hidden||!form.reportValidity())return;const category=$('planningTaskCategory').value;
    try{addTask({category,title:$('planningTask').value.trim(),due:$('planningDue').value,repeat:$('ownerTaskRepeat').value});form.reset();$('planningTaskCategory').value=category;}
    catch(error){message(error.message);}
  });
  $('ownerTaskFilter').addEventListener('change',renderTasks);$('ownerSemester').addEventListener('input',summary);
  document.querySelectorAll('[data-owner-add]').forEach(b=>b.addEventListener('click',()=>{if(!state||w.hidden)return;const k=b.dataset.ownerAdd;if(state[k].length>=100)return message('Maximum 100 entries per group.');state[k].push({...specs[k].empty});renderGroup(k);edit();}));
  async function load(){const run=++epoch;state=null;owner=null;stamp=null;dirty=false;saving=false;taskSaving=false;completedOpen=false;basePlan={};projectNotice=null;save.disabled=true;academics?.clear();locations?.clear();cat?.clear();shifts?.clear();message('Opening private workspace…');
    try{
      const restored=await window.MonseStudioPrivate.load('workspace');
      if(run!==epoch||w.hidden)return;
      if(restored){db=null;owner='studio';stamp=restored.revision;basePlan=restored.document||{};}
      else{
        const client=await window.MonseAPI.deliveryClient(),u=await client.auth.getUser();
        if(u.error||!u.data?.user?.email_confirmed_at)throw Error('Verified owner sign-in required.');
        const id=u.data.user.id,role=await client.from('studio_admins').select('user_id').eq('user_id',id).maybeSingle();
        if(role.error||!role.data)throw Error('Owner access required.');
        const row=await client.from('studio_owner_workspace').select('plan,updated_at').eq('owner_id',id).maybeSingle();
        if(row.error)throw Error('Could not load saved workspace.');
        if(run!==epoch||w.hidden)return;
        basePlan=row.data?.plan||{};owner=id;db=client;stamp=row.data?.updated_at||null;
      }
      state=workspacePlan(basePlan);render();save.disabled=false;message('Private workspace loaded.');
    }catch(e){if(run===epoch&&!w.hidden){message(e.message);shifts?.unavailable();}}
  }
  async function persist(only=null,key=null){
    if(!state||!owner||w.hidden||saving)return false;
    const catOnly=only===CAT_PATCH,shiftOnly=only===SHIFT_PATCH,taskOnly=only===TASK_PATCH;
    if(shiftOnly&&(db||!shiftCore))return false;
    if(catOnly&&!catCore)return false;
    if(typeof only!=='string')only=null;
    if(only&&(!sections[key]||selectedProject()!==only))return;
    const run=epoch,next=new Date().toISOString(),current=JSON.parse(JSON.stringify(state));
    if(only)projectNotice=null;
    try{
      const localTasks=taskOnly?core.taskCompletion(current.tasks,key):null;
      const plan=taskOnly?{...basePlan,tasks:core.taskCompletion(basePlan.tasks,key)}:shiftOnly?{...basePlan,workSchedule:shiftCore.normalize(key)}:catOnly?{...basePlan,catCare:catCore.normalize(key)}:only?{...basePlan,[key]:sections[key].replace(basePlan[key],only,listFor(key,current,only))}:{...basePlan,...current};
      // PostgreSQL JSON text adds whitespace; leave headroom below the existing 500,000-byte check.
      if(new TextEncoder().encode(JSON.stringify(plan)).byteLength>440000)throw Error('The private workspace is nearly full. Remove old entries before saving.');
      saving=true;save.disabled=true;message('Saving privately…');
      let savedStamp;
      if(!db){
        savedStamp=(await window.MonseStudioPrivate.save('workspace',plan,stamp)).revision;
      }else{
        const values={plan,updated_at:next};
        const query=stamp?db.from('studio_owner_workspace').update(values).eq('owner_id',owner).eq('updated_at',stamp):db.from('studio_owner_workspace').insert({...values,owner_id:owner});
        const result=await query.select('updated_at').maybeSingle();
        if(result.error||!result.data)throw Error('Save failed or another session changed the workspace. Reload before retrying.');
        savedStamp=result.data.updated_at;
      }
      if(run!==epoch||w.hidden)return;
      stamp=savedStamp;basePlan=plan;
      if(catOnly)state.catCare=plan.catCare;
      if(shiftOnly)state.workSchedule=plan.workSchedule;
      if(taskOnly){state.tasks=localTasks;summary();}
      dirty=!same(state,workspacePlan(basePlan));
      if(only)projectNotice={key,id:only,text:sections[key].name+' saved privately.'};
      message(taskOnly?(key.done?'Task completed and saved.':'Task reopened and saved.')+(dirty?' Other workspace edits are still unsaved.':''):dirty?'Previous edits saved; more edits remain.':'Saved privately.');
      return true;
    }catch(e){
      if(run===epoch){if(only)projectNotice={key,id:only,text:e.message};message(taskOnly?'Task change not saved. '+e.message:e.message);}
      if(catOnly||shiftOnly)throw e;
    }finally{if(run===epoch){saving=false;save.disabled=false;notifyShotSave();}}
  }
  const projectBridge=key=>Object.freeze({
    get(){
      const id=selectedProject();if(!id||w.hidden)return null;
      if(!state||!owner)return {projectId:id,ready:false,items:[],status:status.textContent};
      const items=listFor(key,state,id),changed=!same(items,listFor(key,basePlan,id));
      return {projectId:id,ready:true,items,changed,saving,status:saving?'Saving privately…':projectNotice?.id===id&&projectNotice.key===key?projectNotice.text:changed?'Unsaved changes.':''};
    },
    stage(id,items){
      if(!state||!owner||w.hidden||saving||selectedProject()!==id)throw Error('Select an authorized project and wait for its workspace.');
      state[key]=sections[key].replace(state[key],id,items);projectNotice=null;edit();
    },
    async save(id){if(selectedProject()===id)await persist(id,key);}
  });
  if(sections.shotLists)window.MonsePrivateProjectShots=projectBridge('shotLists');
  if(sections.projectMilestones)window.MonsePrivateProjectMilestones=projectBridge('projectMilestones');
  $('ownerCalendarExport')?.addEventListener('click',()=>{if(!state||w.hidden)return;const items=state.tasks.filter(t=>!t.done&&/^\d{4}-\d{2}-\d{2}$/.test(t.due));if(!items.length)return message('No unfinished dated tasks to export.');const escape=v=>String(v).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Monse Media//Private task export//EN','CALSCALE:GREGORIAN'];for(const t of items){const d=t.due.replaceAll('-',''),stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');lines.push('BEGIN:VEVENT','UID:'+t.id+'@monsemedia.local','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+d,'SUMMARY:'+escape(t.category+' · '+t.title),'DESCRIPTION:Private workspace task; verify calendar reminder settings.','END:VEVENT');}lines.push('END:VCALENDAR');const url=URL.createObjectURL(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'})),a=E('a');a.href=url;a.download='monse-private-tasks.ics';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Calendar export prepared. Import it into your calendar and choose notification settings.');});
  save.addEventListener('click',persist);document.querySelectorAll('[data-owner-save]').forEach(b=>b.addEventListener('click',persist));$('ownerPlanReload').addEventListener('click',()=>{if(!dirty||confirm('Discard unsaved workspace edits and reload?'))load();});
  const importForm=$('ownerInquiryImport'),importStatus=$('ownerInquiryStatus');
  importForm.addEventListener('submit',async e=>{e.preventDefault();if(w.hidden||!importForm.reportValidity()||!confirm('Create a private pending project from this previous inquiry? No email will be sent.'))return;const btn=importForm.querySelector('button[type=submit]');btn.disabled=true;importStatus.textContent='Importing…';try{const data=Object.fromEntries(new FormData(importForm));const r=await window.MonseAPI.request('/api/admin/inquiries/import','POST',data);if(w.hidden)return;importStatus.textContent=r.existing?'This inquiry is already in Studio.':'Imported into pending Studio inquiries.';importForm.reset();$('refreshProjects').click();}catch(e){if(!w.hidden)importStatus.textContent=e.message;}finally{btn.disabled=false;}});
  window.MonseDesktopWorkspace=Object.freeze({snapshot(){return !w.hidden&&state?{taskSaving:saving||taskSaving,tasks:state.tasks.map(t=>({...t})),goals:state.goals.map(g=>({...g})),care:state.care.map(g=>({next:g.next}))}:null;},toggle(id,done){if(!state||w.hidden)return;const t=state.tasks.find(x=>x.id===id);if(t)toggleTask(t,Boolean(done));}});
  function sync(){if(w.hidden){epoch++;state=null;owner=null;stamp=null;db=null;dirty=false;saving=false;taskSaving=false;completedOpen=false;basePlan={};projectNotice=null;save.disabled=true;list.replaceChildren();for(const spec of Object.values(specs))$(spec.host).replaceChildren();for(const id of ['ownerTaskSummary','ownerGPA','planningBriefingSummary'])$(id).textContent='';$('ownerSemester').value='';form.reset();academics?.clear();locations?.clear();cat?.clear();shifts?.clear();importForm.reset();importStatus.textContent='';message('Sign in to view your private workspace.');notifyDesktop();}else load();}
  new MutationObserver(sync).observe(w,{attributes:true,attributeFilter:['hidden']});new MutationObserver(()=>{if(state)renderTasks();}).observe(w,{attributes:true,attributeFilter:['data-ops-section']});sync();
})();
