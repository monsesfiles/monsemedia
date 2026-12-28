/* Overview action queue using existing private records. Actions only navigate. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),w=$('workspace'),host=$('studioNeedsToday'),status=$('studioNeedsStatus'),core=window.MonseActionCore;
  if(!w||!host||!status||!core)return;
  let epoch=0,inFlight=false,loaded=null,timer=0;
  const active=()=>!w.hidden&&w.dataset.opsSection==='overview';
  const E=(tag,message,cls)=>{const n=document.createElement(tag);if(message!==undefined)n.textContent=message;if(cls)n.className=cls;return n;};
  const take=r=>{if(r.error)throw Error('Private data unavailable.');return r.data;};
  async function owner(){
    const s=await window.MonseAPI.deliveryClient(),u=take(await s.auth.getUser())?.user;
    if(!u?.email_confirmed_at||u.is_anonymous||!take(await s.from('studio_admins').select('user_id').eq('user_id',u.id).maybeSingle())||!active())throw Error('Studio sign-in required.');
    return s;
  }
  async function rows(s,table,cols,configure){
    const output=[];
    for(let offset=0;offset<2500;offset+=250){
      let q=s.from(table).select(cols);if(configure)q=configure(q);
      const page=take(await q.order(table==='project_production'?'project_id':'id').range(offset,offset+249));
      output.push(...page);if(page.length<250)return output;
    }
    throw Error('Too many records for the Overview.');
  }
  async function related(s,table,cols,ids){
    const out=[];for(let i=0;i<ids.length;i+=60)out.push(...await rows(s,table,cols,q=>q.in('project_id',ids.slice(i,i+60))));return out;
  }
  const safe=async fn=>{try{return await fn();}catch{return null;}};
  async function galleryDrafts(s){
    // Existing foreign-key relation returns only aggregate counts, never filenames, tokens or images.
    const data=await rows(s,'delivery_galleries','id,title,published,delivery_files(count)',q=>q.eq('published',false));
    return data.map(r=>{const count=Array.isArray(r.delivery_files)?r.delivery_files[0]?.count:r.delivery_files?.count;if(!Number.isInteger(count))throw Error('Draft gallery count missing.');return {...r,fileCount:count};});
  }
  function render(){
    if(!active()||!loaded)return;
    const task=window.MonseDesktopWorkspace?.snapshot?.();
    const result=core.needs({...loaded,tasks:task?.tasks||null,production:window.MonseProductionCore},core.today());
    host.replaceChildren();
    const groups=[['booking','Booking requests','admin.html?section=business#studioProjects'],['payment','Payments requiring review','admin.html?section=business#studioProjects'],['gallery','Gallery deliveries','admin-deliveries.html#galleryHistory'],['school','Assignments due','admin.html?section=calendar#studioPlanningTools']];
    let total=0;
    for(const [key,title,href] of groups){
      const list=result.rows[key];if(!list.length)continue;total+=list.length;
      const section=E('section',undefined,'needs-today-group'),heading=E('h3',title+' · '+list.length);section.append(heading);
      for(const item of list.slice(0,4)){
        const row=E('article',undefined,'needs-today-row'),info=E('div');info.append(E('strong',item.title),E('small',item.detail));
        const action=E('a',item.action,'needs-today-action');action.href=item.href;action.setAttribute('aria-label',item.action+': '+item.title);row.append(info,action);section.append(row);
      }
      if(list.length>4){const all=E('a','Review '+(list.length-4)+' more','needs-today-action');all.href=href;section.append(all);}
      host.append(section);
    }
    if(!total)host.append(E('p',result.missing.length?'No urgent items in the records that loaded.':'You’re caught up. Nothing currently requires your attention.'));
    status.textContent=result.missing.length?'Could not verify: '+[...new Set(result.missing)].join(', ')+'.':'Updated from Studio records. Review actions before sending or changing anything.';
  }
  async function refresh(){
    if(!active()||document.hidden||inFlight)return;
    inFlight=true;const run=++epoch;
    if(!loaded)status.textContent='Checking your Studio records…';
    try{
      const s=await owner();
      const [projects,changes,plans,directGalleries]=await Promise.all([
        safe(()=>rows(s,'projects','id,name,service,event_type,event_date,status,published')),
        safe(()=>rows(s,'studio_service_requests','id,project_id,status',q=>q.eq('status','pending'))),
        safe(()=>rows(s,'project_production','project_id,stage,total_cents,deposit_cents,deposit_due,balance_due,delivery_due')),
        safe(()=>galleryDrafts(s))
      ]);
      const today=core.today(),ids=(plans||[]).filter(p=>p.stage!=='cancelled'&&((p.deposit_due&&p.deposit_due<=today)||(p.balance_due&&p.balance_due<=today))).map(p=>p.project_id);
      const [payments,appointments]=await Promise.all([
        plans===null?null:safe(()=>related(s,'project_payment_records','id,project_id,kind,amount_cents,voided_at',ids)),
        plans===null?null:safe(()=>related(s,'appointments','id,project_id,status',ids))
      ]);
      if(run!==epoch||!active())return;loaded={projects,changes,plans,payments,appointments,directGalleries};render();
    }catch{if(run===epoch&&active()){loaded=null;host.replaceChildren();status.textContent='Studio attention list unavailable. Check your connection.';}}
    finally{if(run===epoch)inFlight=false;}
  }
  function schedule(){clearTimeout(timer);if(active())timer=setTimeout(refresh,300);}
  function sync(){if(!active()){epoch++;inFlight=false;loaded=null;host.replaceChildren();status.textContent='';clearTimeout(timer);}else schedule();}
  new MutationObserver(sync).observe(w,{attributes:true,attributeFilter:['hidden','data-ops-section']});
  window.addEventListener('monse-workflow-updated',schedule);window.addEventListener('monse-notifications-updated',schedule);
  window.addEventListener('monse-owner-workspace-change',render);
  window.addEventListener('focus',schedule);document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
  setInterval(()=>{if(active()&&!document.hidden)refresh();},120000);sync();
})();
