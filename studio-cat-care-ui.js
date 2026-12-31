/* Private owner UI. Existing Studio save is the only persistence route. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const core=window.MonseStudioCatCare;
 if(!core)return;
 const routine={litter:'Litter-box deep clean',filter:'Fountain-filter check'};
 const names={vet:'Vet visit',vaccine:'Vaccine record',weight:'Weight',food:'Food note'};
 const stock={litter:'Litter',food:'Food',treats:'Treats'};
 const dateFmt=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric',year:'numeric'});
 const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
 const stamp=date=>core.validDate(date)?dateFmt.format(new Date(date+'T12:00:00Z')):'Date not set';
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
 const makeButton=(text,fn)=>{const e=el('button',text,'admin-button-outline');e.type='button';e.addEventListener('click',fn);return e;};
 const opt=(value,text)=>{const o=el('option',text);o.value=value;return o;};
 const pair=(title,detail)=>{const v=el('div',null,'cat-care-text');v.append(el('strong',title));if(detail)v.append(el('small',detail));return v;};
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 window.MonseStudioCatCareUI=Object.freeze({
 mount({get,getLegacy,today,saving,save}){
  const root=$('studioCatCare');if(!root)return null;
  const next=$('catCareNext'),history=$('catCareHistory'),supplies=$('catCareSupplies'),purchaseRows=$('catCarePurchaseHistory');
  const dialog=$('catCareDialog'),form=$('catCareForm'),fields=$('catCareFields'),error=$('catCareError'),status=$('catCareStatus');
  let busy=false,epoch=0,limit=6,active=null,undo=null;
  // Views only. Keep the same mounted controls and the existing private save path.
  const tabs=[...root.querySelectorAll('[data-cat-care-view]')];
  const tablist=root.querySelector('.cat-care-tablist');
  let careView='today';
  function showView(view,focus=false){
   if(!tabs.some(t=>t.dataset.catCareView===view))return;
   careView=view;
   for(const tab of tabs){
    const on=tab.dataset.catCareView===view;
    tab.tabIndex=on?0:-1;
    tab.setAttribute('aria-selected',String(on));
    const panel=$(tab.getAttribute('aria-controls'));
    if(panel)panel.hidden=!on;
    if(on&&focus)tab.focus({preventScroll:true});
   }
  }
  if(tablist&&tabs.length){
   for(const tab of tabs)tab.addEventListener('click',()=>showView(tab.dataset.catCareView));
   tablist.addEventListener('keydown',event=>{
    const index=tabs.findIndex(tab=>tab===event.target);
    if(index<0)return;
    const last=tabs.length-1;
    const map={ArrowRight:index===last?0:index+1,ArrowLeft:index===0?last:index-1,Home:0,End:last};
    if(!Object.hasOwn(map,event.key))return;
    event.preventDefault();
    showView(tabs[map[event.key]].dataset.catCareView,true);
   });
   tablist.hidden=false;showView(careView);
  }
  const say=(text,fail=false)=>{status.textContent=text;status.dataset.error=String(fail);};
  const disabled=()=>busy||saving();
  function close(){if(dialog.open)dialog.close();active=null;fields.replaceChildren();error.textContent='';}
  function date(label,name,value,{min,max,optional=false}={}){
   const input=el('input');input.type='date';input.name=name;input.value=value||'';input.required=!optional;if(min)input.min=min;if(max)input.max=max;
   const wrap=el('label',label);wrap.append(input);return wrap;
  }
  function select(label,name,choices){const input=el('select');input.name=name;for(const [k,v] of Object.entries(choices))input.append(opt(k,v));const wrap=el('label',label);wrap.append(input);return wrap;}
  function field(label,name,{type='text',required=false,maxLength=240}={}){
   const input=el(type==='textarea'?'textarea':'input');
   if(type!=='textarea')input.type=type;
   input.name=name;input.required=required;input.maxLength=maxLength;
   const wrap=el('label',label);wrap.append(input);return {wrap,input};
  }
  function start(kind,ref=null){
   if(!get()||disabled())return;
   close();say('');const p=core.normalize(get()),now=today();
   active={kind,ref};
   if(kind==='move'){
    $('catCareDialogTitle').textContent='Move '+routine[ref].toLowerCase();
    const due=core.next(p,now)[ref].date;
    fields.append(date('New date','date',due>=now?due:now,{min:now}));
   }else if(kind==='vet'){
    $('catCareDialogTitle').textContent='Set next vet visit';
    fields.append(date('Appointment date','date',core.nextVet(p,now)||'',{min:now,optional:true}),el('small','Leave blank and save to clear a date added here.'));
   }else if(kind==='note'){
    $('catCareDialogTitle').textContent='Add care record';
    const type=select('Record type','type',names),note=field('Notes','note',{type:'textarea',maxLength:240});
    const weight=field('Weight (lb)','weight',{type:'number'}),d=date('Date recorded','date',now,{max:now});
    weight.input.min='0.1';weight.input.step='.1';weight.input.max='200';weight.input.inputMode='decimal';
    const showWeight=()=>{const on=type.querySelector('select').value==='weight';weight.wrap.hidden=!on;weight.input.required=on;};
    type.addEventListener('change',showWeight);fields.append(type,d,weight.wrap,note.wrap);showWeight();
   }else if(kind==='purchase'){
    $('catCareDialogTitle').textContent='Log purchase';
    const amount=field('Amount actually paid ($)','amount',{type:'number',required:true});amount.input.min='.01';amount.input.max='10000';amount.input.step='.01';amount.input.inputMode='decimal';
    fields.append(select('Purchase type','label',{'Litter':'Litter','Food':'Food','Treats':'Treats','Vet / care':'Vet / care','Other cat supplies':'Other cat supplies'}),amount.wrap,date('Purchase date','date',now,{max:now}));
   }
   dialog.showModal();
  }
  async function commit(make,label,{canUndo=true,fromDialog=false}={}){
   if(!get()||disabled())return;
   const previous=core.normalize(get()),run=epoch;let changed;
   try{changed=make(previous);}catch(e){if(fromDialog)error.textContent=e.message;else say(e.message,true);return;}
   if(equal(previous,changed)){if(fromDialog)close();say('No changes to save.');return;}
   busy=true;say('Saving privately…');form.querySelector('button[type=submit]').disabled=true;
   try{
    if(!await save(changed))throw Error('Care was not saved. Reopen My Cat and try again.');
    if(epoch!==run||!get())return;
    undo=canUndo?{before:previous,after:core.normalize(get())}:null;
    if(fromDialog)close();
    say(label);
   }catch(e){
    if(epoch===run){if(fromDialog)error.textContent=e.message;say(e.message||'Care was not saved.',true);}
   }finally{
    if(epoch===run){busy=false;form.querySelector('button[type=submit]').disabled=false;render();}
   }
  }
  function render(){
   const raw=get();
   if(!raw){clear();return;}
   root.hidden=false;
   const p=core.normalize(raw),now=today(),slots=core.next(p,now);
   next.replaceChildren();history.replaceChildren();supplies.replaceChildren();purchaseRows.replaceChildren();
   for(const [key,title] of Object.entries(routine)){
    const v=slots[key],didToday=v.lastCompleted===now;
    const info=stamp(v.date)+(v.date<now?' · Overdue':'')+' · '+(v.lastCompleted?'Last done '+stamp(v.lastCompleted):'No completion recorded yet');
    const li=el('li'),buttons=el('div',null,'cat-care-actions');
    const done=makeButton(didToday?'Done today':'Done',()=>void commit(s=>core.complete(s,key,today()),title+' marked done.'));
    done.disabled=didToday||disabled();done.setAttribute('aria-label',(didToday?'Done today: ':'Mark done: ')+title);
    const move=makeButton('Move date',()=>start('move',key));move.disabled=disabled();move.setAttribute('aria-label','Move date: '+title);
    buttons.append(done,move);li.append(pair(title,info),buttons);next.append(li);
   }
   const nextVet=core.nextVet(p,now);
   const existing=(getLegacy()||[]).filter(x=>x?.type==='Veterinary'&&core.validDate(x.next)&&x.next>=now).sort((a,b)=>a.next.localeCompare(b.next))[0];
   const currentVet=nextVet||existing?.next;
   $('catCareVetDate').textContent=currentVet?stamp(currentVet)+(nextVet?'':' · existing checklist'):p.nextVetDate?'Last scheduled date has passed.':'No upcoming visit recorded.';
   $('catCareSetVet').textContent=p.nextVetDate?'Change vet date':'Set vet date';
   for(const [key,name] of Object.entries(stock)){
    const low=Boolean(p.low[key]);const b=makeButton(low?'Running low: yes':'Running low',()=>void commit(s=>core.setLow(s,key,!low),name+(low?' marked stocked.':' marked running low.')));
    b.setAttribute('aria-pressed',String(low));b.setAttribute('aria-label',name+' running low');b.disabled=disabled();
    const li=el('li');li.dataset.stock=low?'low':'normal';li.append(pair(name,low?'Running low':'Not marked low'),b);supplies.append(li);
   }
   const total=core.spending(p,now.slice(0,7));
   $('catCareSpending').textContent=total.count?money.format(total.cents/100)+' recorded this month':'No spending logged this month.';
   const purchases=p.supplies.slice().reverse().sort((a,b)=>b.date.localeCompare(a.date));
   for(const x of purchases.slice(0,12)){const li=el('li');li.append(pair(x.label,stamp(x.date)+' · '+money.format(x.cents/100)));purchaseRows.append(li);}
   if(!purchases.length)purchaseRows.append(el('li','No purchases recorded yet.'));
   else if(purchases.length>12)purchaseRows.append(el('li','Showing the 12 most recent purchases.'));
   const items=[
     ...p.history.map(x=>({date:x.completed,title:routine[x.kind],detail:'Completed'})),
     ...p.notes.map(x=>({date:x.date,title:names[x.kind],detail:[x.kind==='weight'&&x.weight!=null?x.weight+' lb':'',x.note].filter(Boolean).join(' · ')})),
   ].reverse().sort((a,b)=>b.date.localeCompare(a.date));
   for(const x of items.slice(0,limit)){const li=el('li');li.append(pair(x.title,stamp(x.date)+(x.detail?' · '+x.detail:'')));history.append(li);}
   if(!items.length)history.append(el('li','No care history logged yet.'));
   $('catCareMore').hidden=items.length<=limit;
   $('catCareUndo').hidden=!undo||!equal(undo.after,p);
   for(const id of ['catCareSetVet','catCareNote','catCarePurchase','catCareUndo'])$(id).disabled=disabled();
  }
  function clear(){
   epoch++;busy=false;limit=6;undo=null;close();form.querySelector('button[type=submit]').disabled=false;
   root.hidden=true;showView('today');say('');for(const n of [next,history,supplies,purchaseRows])n.replaceChildren();
   $('catCareVetDate').textContent='';$('catCareSpending').textContent='';$('catCarePurchases').open=false;
  }
  $('catCareSetVet').addEventListener('click',()=>start('vet'));
  $('catCareNote').addEventListener('click',()=>start('note'));
  $('catCarePurchase').addEventListener('click',()=>start('purchase'));
  $('catCareMore').addEventListener('click',()=>{limit+=12;render();});
  $('catCareUndo').addEventListener('click',()=>{const last=undo;if(last&&equal(last.after,core.normalize(get())))void commit(()=>last.before,'Last change undone.',{canUndo:false});});
  $('catCareCancel').addEventListener('click',()=>{if(!busy)close();});
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();else close();});
  form.addEventListener('submit',e=>{
   e.preventDefault();if(!active||busy||!get())return;
   const {kind,ref}=active,d=Object.fromEntries(new FormData(form)),options={fromDialog:true};
   if(kind==='move')void commit(s=>core.move(s,ref,d.date,today()),'Care date moved.',options);
   else if(kind==='vet')void commit(s=>core.setVet(s,d.date,today()),d.date?'Vet date saved.':'Vet date cleared.',options);
   else if(kind==='note')void commit(s=>core.addCareNote(s,{kind:d.type,date:d.date,note:d.note,weight:d.type==='weight'?d.weight:null},today()),'Care record saved.',options);
   else if(kind==='purchase')void commit(s=>core.addSupply(s,{date:d.date,label:d.label,amount:d.amount},today()),'Purchase saved.',options);
  });
  return {render,clear};
 }
 });
})();
