/* Owner-only manual records in the existing private finance plan. No credit or payment API. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseCreditTracker=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const sources=Object.freeze({unspecified:'Not specified',equifax:'Equifax',experian:'Experian',transunion:'TransUnion'});
  const models=Object.freeze({unspecified:'Not specified',fico8:'FICO Score 8',fico9:'FICO Score 9',vantage3:'VantageScore 3.0',vantage4:'VantageScore 4.0'});
  const kinds=Object.freeze({credit:'Credit',debt:'Debt'});
  const trim=value=>String(value??'').trim();
  const own=(object,key)=>Object.hasOwn(object,key);
  function validDate(value){
    if(typeof value!=='string'||!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))return false;
    const time=new Date(value+'T00:00:00Z');
    return !Number.isNaN(+time)&&time.toISOString().slice(0,10)===value;
  }
  function score(value){
    if((typeof value!=='number'&&typeof value!=='string')||!/^\d{3}$/.test(trim(value)))return null;
    const n=Number(value);return Number.isInteger(n)&&n>=300&&n<=850?n:null;
  }
  const key=x=>[x.date,x.source,x.model].join('|');
  function snapshots(plan){
    if(!plan||typeof plan!=='object')return [];
    if(!Array.isArray(plan.creditSnapshots)){
      const n=score(plan.creditScore);
      return n===null?[]:[{score:n,date:validDate(plan.creditDate)?plan.creditDate:'',source:'unspecified',model:'unspecified'}];
    }
    const unique=new Map();
    for(const item of plan.creditSnapshots){
      const n=score(item?.score),date=item?.date;
      if(n===null||(!validDate(date)&&date!=='')||!own(sources,item?.source)||!own(models,item?.model))continue;
      if(!date&&(item.source!=='unspecified'||item.model!=='unspecified'))continue;
      unique.set(key(item),{score:n,date,source:item.source,model:item.model});
    }
    return [...unique.values()].sort((a,b)=>b.date.localeCompare(a.date)||key(a).localeCompare(key(b))).slice(0,120);
  }
  function writeSnapshots(plan,items){
    const clean=snapshots({creditSnapshots:items}),latest=clean[0];
    plan.creditSnapshots=clean;
    // Keep the previous single-score schema readable for any older Studio tab.
    plan.creditScore=latest?.score??null;
    plan.creditDate=latest?.date??'';
    return clean;
  }
  function putSnapshot(plan,input,today,replaceKey){
    const n=score(input?.score),date=input?.date;
    if(n===null||!validDate(today)||!validDate(date)||date>today||!own(sources,input?.source)||!own(models,input?.model))throw Error('Enter a whole score from 300–850 and a date that is not in the future.');
    const row={score:n,date,source:input.source,model:input.model},items=snapshots(plan),previous=items.filter(item=>key(item)!==key(row)&&key(item)!==replaceKey);
    if(previous.length>=120)throw Error('120 snapshots are saved. Remove an old snapshot before adding another.');
    return writeSnapshots(plan,[row,...previous]);
  }
  function trend(item,items){
    if(!item?.date||item.source==='unspecified'||item.model==='unspecified')return null;
    const older=items.find(x=>x.source===item.source&&x.model===item.model&&x.date&&x.date<item.date);
    return older?{change:item.score-older.score,previousDate:older.date}:null;
  }
  const goodID=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(id);
  function actions(plan){
    const unique=new Map();
    for(const item of Array.isArray(plan?.creditActions)?plan.creditActions:[]){
      const title=trim(item?.title);
      if(!title||title.length>100||!goodID(item?.id)||!own(kinds,item?.kind)||(!validDate(item.due)&&item.due!==''))continue;
      unique.set(item.id,{id:item.id,title,kind:item.kind,due:item.due,done:typeof item.done==='string'&&validDate(item.done)?item.done:''});
    }
    return [...unique.values()].sort((a,b)=>Number(Boolean(a.done))-Number(Boolean(b.done))||
      (a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title)).slice(0,150);
  }
  function putAction(plan,input,id){
    const title=trim(input?.title),due=input?.due;
    if(!title||title.length>100||!goodID(id)||!own(kinds,input?.kind)||(!validDate(due)&&due!==''))throw Error('Enter a short action title and, optionally, a valid due date.');
    if(/(?:\d[ -]?){7}/.test(title))throw Error('Keep account or reference numbers out of the action title.');
    const items=actions(plan),current=items.find(item=>item.id===id);
    if(!current&&items.length>=150)throw Error('150 actions are saved. Remove an old action before adding another.');
    if(items.some(item=>item.id!==id&&!item.done&&item.kind===input.kind&&item.title.toLowerCase()===title.toLowerCase()&&item.due===due))throw Error('That action is already open.');
    plan.creditActions=actions({creditActions:[{id,title,kind:input.kind,due,done:current?.done||''},...items.filter(item=>item.id!==id)]});
  }
  const actionQuery=q=>/\b(?:credit actions?|debt actions?|credit checklist|debt checklist|acciones de cr[eé]dito|acciones de deuda)\b/i.test(q);
  const isQuery=q=>actionQuery(q)||/\b(?:credit score|credit history|credit trend|credit snapshots?|puntaje de cr[eé]dito|historial de cr[eé]dito)\b/i.test(q);
  function answer(plan,q,today){
    const es=/\b(?:puntaje|historial|acciones de)\b/i.test(q),copy=(en,sp)=>es?sp:en;
    if(!plan)return copy('Open Financial Intelligence and load your private plan first.','Primero abre Finanzas y carga tu plan privado.');
    if(actionQuery(q)){
      const all=actions(plan),open=all.filter(x=>!x.done),late=open.filter(x=>x.due&&x.due<today).length;
      return copy('Open credit and debt actions: ','Acciones abiertas de crédito y deudas: ')+open.length+
        copy('. Overdue: ','. Vencidas: ')+late+copy('. Completed: ','. Completadas: ')+(all.length-open.length)+
        copy('. These are your manually tracked actions, not payments.','. Son acciones anotadas manualmente, no pagos.');
    }
    const list=snapshots(plan),item=list[0];
    if(!item)return copy('No manual credit scores are recorded. Add a snapshot in Financial Intelligence.','No hay puntajes de crédito anotados. Añade un registro en Finanzas.');
    const change=trend(item,list);
    return copy('Latest recorded score: ','Último puntaje registrado: ')+item.score+
      (item.date?copy(' on ',' el ')+item.date:copy(' (no date entered)',' (sin fecha)'))+
      (change?copy('. Change from the same bureau and model: ','. Cambio con el mismo buró y modelo: ')+(change.change>0?'+':'')+change.change:
        copy('. No earlier comparable score for this entry.','. No hay un puntaje anterior comparable con este registro.'))+
      copy('. This is self-reported, not a live credit check.','. Es un dato manual, no una consulta de crédito.');
  }
  function mount({getPlan,onEdit,today}){
    const $=id=>document.getElementById(id),ids=['Score','Date','Source','Model','Add','History','Trend','ActionTitle','ActionDate','ActionKind','ActionAdd','Actions','Notice'];
    const nodes=Object.fromEntries(ids.map(key=>[key,$('financeCredit'+key)]));
    if(ids.some(key=>!nodes[key]))return null;
    const E=(tag,text,cls)=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;};
    const button=(text,action)=>{const b=E('button',text,'finance-action');b.type='button';b.addEventListener('click',action);return b;};
    const toggle=(items,selected)=>items.forEach(control=>{control.disabled=Boolean(selected);});
    let editing='',editingSnapshot='';
    function options(node,values){
      for(const [value,text] of Object.entries(values)){const o=E('option',text);o.value=value;node.append(o);}
    }
    options(nodes.Source,sources);options(nodes.Model,models);options(nodes.ActionKind,kinds);
    const snapshotFields=[nodes.Score,nodes.Date,nodes.Source,nodes.Model];
    const actionFields=[nodes.ActionTitle,nodes.ActionDate,nodes.ActionKind];
    function cleanSnapshot(){
      editingSnapshot='';nodes.Add.textContent='Record snapshot';nodes.Score.value='';nodes.Date.value=today();nodes.Date.max=today();nodes.Source.value='unspecified';nodes.Model.value='unspecified';
    }
    function cleanAction(){
      editing='';nodes.ActionTitle.value='';nodes.ActionDate.value='';nodes.ActionKind.value='credit';nodes.ActionAdd.textContent='Add action';
    }
    function modify(mutator,note){
      const plan=getPlan();if(!plan)return;
      try{mutator(plan);onEdit();nodes.Notice.textContent=note+' Save private plan to keep the change.';}
      catch(error){nodes.Notice.textContent=error.message;}
    }
    function addSnapshot(){
      const plan=getPlan();if(!plan)return;
      const row={score:nodes.Score.value,date:nodes.Date.value,source:nodes.Source.value,model:nodes.Model.value};
      if(snapshots(plan).some(x=>key(x)===key(row))&&!window.confirm('Replace the score for this date, bureau, and model?'))return;
      modify(plan=>{putSnapshot(plan,row,today(),editingSnapshot);cleanSnapshot();},'Snapshot recorded.');
    }
    function addAction(){
      if(!getPlan())return;
      const id=editing||crypto.randomUUID(),input={title:nodes.ActionTitle.value,kind:nodes.ActionKind.value,due:nodes.ActionDate.value};
      modify(plan=>{putAction(plan,input,id);cleanAction();},editing?'Action updated.':'Action added.');
    }
    nodes.Add.addEventListener('click',addSnapshot);nodes.ActionAdd.addEventListener('click',addAction);
    for(const [group,handler] of [[snapshotFields,addSnapshot],[actionFields,addAction]])for(const control of group)control.addEventListener('keydown',event=>{
      if(event.key==='Enter'&&control.tagName==='INPUT'){event.preventDefault();handler();}
    });
    function render(){
      const plan=getPlan();nodes.History.replaceChildren();nodes.Actions.replaceChildren();nodes.Trend.textContent='';
      toggle([...snapshotFields,...actionFields,nodes.Add,nodes.ActionAdd],!plan);
      if(!plan)return;
      const list=snapshots(plan),latest=list[0],t=trend(latest,list);
      nodes.Trend.textContent=latest?'Latest recorded score: '+latest.score+(t?' · '+(t.change>0?'+':'')+t.change+' points since '+t.previousDate+' for the same bureau and model.':' · No earlier comparable score for this entry.'):'No credit snapshots recorded.';
      for(const item of list){
        const row=E('div',null,'finance-history-row'),info=E('div'),change=trend(item,list);
        info.append(E('strong',String(item.score)+' · '+(item.date||'Date not entered')),E('p',sources[item.source]+' / '+models[item.model]+
          (change?' · '+(change.change>0?'+':'')+change.change+' points since '+change.previousDate:''),'finance-history-meta'));
        const controls=E('div',null,'finance-debt-actions');
        controls.append(button('Edit',()=>{if(!getPlan())return;editingSnapshot=key(item);nodes.Add.textContent='Update snapshot';nodes.Score.value=String(item.score);nodes.Date.value=item.date||today();nodes.Source.value=item.source;nodes.Model.value=item.model;nodes.Score.focus();}),
          button('Remove',()=>{if(!window.confirm('Remove this credit snapshot?'))return;modify(plan=>{writeSnapshots(plan,snapshots(plan).filter(x=>key(x)!==key(item)));if(editingSnapshot===key(item))cleanSnapshot();},'Snapshot removed.');}));
        row.append(info,controls);nodes.History.append(row);
      }
      const reminders=actions(plan),date=today();
      if(!reminders.length)nodes.Actions.append(E('p','No credit or debt actions recorded.','finance-empty'));
      for(const item of reminders){
        const row=E('div',null,'finance-history-row'),info=E('div');
        info.append(E('strong',item.title),E('p',[kinds[item.kind],item.due?'Due '+item.due:'',item.done?'Completed '+item.done:
          item.due&&item.due<date?'Overdue':item.due===date?'Due today':'Open'].filter(Boolean).join(' · '),'finance-history-meta'));
        const controls=E('div',null,'finance-debt-actions');
        controls.append(button(item.done?'Reopen':'Mark done',()=>modify(plan=>{
          plan.creditActions=actions({creditActions:actions(plan).map(x=>x.id===item.id?{...x,done:item.done?'':today()}:x)});
        },item.done?'Action reopened.':'Action completed.')),button('Edit',()=>{
          if(!getPlan())return;editing=item.id;nodes.ActionTitle.value=item.title;nodes.ActionDate.value=item.due;nodes.ActionKind.value=item.kind;
          nodes.ActionAdd.textContent='Update action';nodes.ActionTitle.focus();
        }),button('Remove',()=>{
          if(!window.confirm('Remove this private action?'))return;
          modify(plan=>{plan.creditActions=actions(plan).filter(x=>x.id!==item.id);if(editing===item.id)cleanAction();},'Action removed.');
        }));
        row.append(info,controls);nodes.Actions.append(row);
      }
    }
    function clear(){cleanSnapshot();cleanAction();nodes.History.replaceChildren();nodes.Actions.replaceChildren();nodes.Trend.textContent='';nodes.Notice.textContent='';}
    clear();return Object.freeze({render,clear,answer:q=>answer(getPlan(),q,today())});
  }
  return Object.freeze({validDate,score,snapshots,writeSnapshots,putSnapshot,trend,actions,putAction,isQuery,answer,mount});
});
