/* Studio Today / Needs attention. Reads only already-loaded dashboard summaries. */
(function(root){
  'use strict';
  const count=x=>Number.isSafeInteger(x)&&x>0?x:0;
  const metric=x=>typeof x==='string'&&/^\d+$/.test(x.trim())?count(Number(x)):0;
  function actions(input={}){
    const rows=[];
    const add=(group,n,one,many,href,filter)=>{if(count(n))rows.push({group,n,label:n===1?one:many,href,filter});};
    const today=input.today, dateOk=typeof today==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(today);
    const tasks=dateOk&&Array.isArray(input.tasks)?input.tasks.filter(t=>t?.done===false&&typeof t.due==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t.due)):[];
    const booking=dateOk&&input.booking?.asOf===today?input.booking:null;
    add('today',booking?.confirmedToday,'confirmed session','confirmed sessions','#studioPlanner');
    add('today',tasks.filter(t=>t.due===today).length,'task due','tasks due','#studioPlanningTools');
    add('attention',tasks.filter(t=>t.due<today).length,'overdue task','overdue tasks','#studioPlanningTools');
    add('attention',metric(input.inquiries),'open inquiry','open inquiries','#studioProjects','inquiry');
    add('attention',booking?.pending,'pending booking change','pending booking changes','#workflowStudio');
    add('attention',booking?.due,'client payment due or overdue','client payments due or overdue','#workflowStudio');
    add('attention',metric(input.edits),'open photo edit','open photo edits','admin-deliveries.html#studioEditRequests');
    return rows;
  }
  if(typeof module==='object'&&module.exports){module.exports={actions};return;}
  const doc=root.document, ws=doc.getElementById('workspace'), host=doc.getElementById('studioAttention');
  if(!ws||!host)return;
  const groups={today:host.querySelector('[data-attention-group="today"]'),attention:host.querySelector('[data-attention-group="attention"]')};
  let last='';
  const text=id=>doc.getElementById(id)?.textContent;
  function render(){
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
    const rows=ws.hidden?[]:actions({today,tasks:root.MonseDesktopWorkspace?.snapshot()?.tasks,
      booking:root.MonseWorkflow?.briefing?.(),inquiries:text('studioInquiryCount'),edits:text('desktopEditCount')});
    host.hidden=!rows.length;
    const key=JSON.stringify(rows);if(key===last)return;
    last=key;
    for(const [name,group] of Object.entries(groups)){
      const list=group.querySelector('ul'), items=rows.filter(row=>row.group===name);
      group.hidden=!items.length;
      list.replaceChildren(...items.map(row=>{
        const li=doc.createElement('li'),link=doc.createElement('a');
        link.href=row.href;link.textContent=row.n+' '+row.label+' ↗';
        if(row.filter)link.addEventListener('click',()=>ws.querySelector('[data-command-filter="'+row.filter+'"]')?.click());
        li.append(link);return li;
      }));
    }
  }
  const observer=new MutationObserver(render);
  observer.observe(ws,{attributes:true,attributeFilter:['hidden']});
  for(const id of ['studioInquiryCount','desktopEditCount']){
    const el=doc.getElementById(id);if(el)observer.observe(el,{childList:true,characterData:true,subtree:true});
  }
  for(const event of ['monse-owner-workspace-change','monse-workflow-updated','focus','pageshow'])root.addEventListener(event,render);
  doc.addEventListener('visibilitychange',render);
  render();
})(globalThis);
