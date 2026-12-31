/* Personal quick-entry tools reuse the private monthly ledger and its existing Save. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const reportLabel={'unassigned':'Assign to a paycheck','missing-due':'Missing due date','unknown-amount':'Amount not entered','over-budget':'Over budget'};
 const paycheckName=check=>check==='1'?'First paycheck':'Second paycheck';
 const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 const option=(value,label)=>{const e=node('option',label);e.value=value;return e;};
 function parseAmount(raw){
  if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw))return null;
  const [d,c='']=raw.split('.');return Number(d)*100+Number(c.padEnd(2,'0'));
 }
 function matches(period,check){
  return (period.income||[]).filter(r=>r.scope!=='Business'&&String(r.name||'').trim().toLowerCase()===paycheckName(check).toLowerCase());
 }
 function monthLabel(value){return /^\d{4}-\d{2}$/.test(value)?new Intl.DateTimeFormat('en-US',{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(value+'-01T12:00:00Z')):value;}
 function dueLabel(value){return validDate(value)?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')):value;}
 window.MonseFinancePaycheckUI=Object.freeze({
 mount({getPeriod,getMonths,setMonth,today,showMonthly,openCurrent,onChange}){
  const root=$('financePaycheckQuick'),core=window.MonseFinanceCore,summary=window.MonseFinancePaycheckSummary;
  if(!root||!core||!summary)return null;
  const check=$('financeQuickCheck'),month=$('financeQuickMonth'),current=$('financeQuickCurrent'),metrics=$('financeQuickMetrics'),context=$('financeQuickContext');
  const bills=$('financeQuickBills'),review=$('financeQuickReview'),fields=$('financeQuickEntry'),status=$('financeQuickStatus'),actions=[...root.querySelectorAll('[data-finance-quick]')];
  const activity=$('financeReserveActivity'),activityRows=$('financeReserveActivityRows'),checkCards=$('financeReserveChecks'),heroHost=$('financeReserveHero');
  let last=null,opener=null;
  const amount=n=>n===null||n===undefined?'Not entered':core.money(n);
  function say(msg,error=false){status.textContent=msg;status.dataset.error=String(error);}
  function close(shouldFocus=false){fields.hidden=true;fields.replaceChildren();if(shouldFocus)opener?.focus();opener=null;}
  const choices=period=>period.lines.map((bill,index)=>({bill,index})).filter(({bill})=>!bill.paid&&bill.scope!=='Business');
  function clearActivity(){if(activity)activity.hidden=true;activityRows?.replaceChildren();if(checkCards){checkCards.hidden=true;checkCards.replaceChildren();}}
  function renderActivity(p,todayDate){
   if(!activity||!activityRows)return;
   const entries=[];
   const add=(rows,key,type,kind)=>{
    for(const row of rows){
     if(!row||row.scope==='Business'||!validDate(row.date||'')||row.date.slice(0,7)!==p.month||row.date>todayDate||!core.known(row[key]))continue;
     entries.push({name:String(row.name||type).trim().slice(0,120)||type,date:row.date,amount:core.cents(row[key]),type,kind});
    }
   };
   add(p.income,'actual','Income received','credit');
   add(p.lines,'actual','Bill paid to date','debit');
   add(p.extras,'amount','Unplanned spending','debit');
   entries.sort((a,b)=>b.date.localeCompare(a.date));
   for(const entry of entries.slice(0,4)){
    const row=node('li'),detail=node('div'),value=node('strong',(entry.kind==='credit'?'+':'−')+amount(entry.amount));
    detail.append(node('strong',entry.name),node('small',dueLabel(entry.date)+' · '+entry.type));value.dataset.mark=entry.kind;
    row.append(detail,value);activityRows.append(row);
   }
   if(!entries.length)activityRows.append(node('li','No dated personal entries this month.'));
   activity.hidden=false;
  }
  function metric(kind,title,value,detail){
   const card=node('div');card.className='finance-ledger-metric';card.dataset.reserveMetric=kind;
   card.append(node('span',title),node('strong',amount(value)),node('small',detail));
   return card;
  }
  function render(){
   const p=getPeriod(),date=today();
   if(p!==last){
    close();say('');last=p;
    const received=p?['1','2'].flatMap(id=>{
     const set=matches(p,id);
     return set.length===1&&core.known(set[0].actual)&&validDate(set[0].date||'')&&set[0].date<=date
       ?[{id,date:set[0].date}]:[];
    }).sort((a,b)=>b.date.localeCompare(a.date)):[];
    check.value=received[0]?.id||'1';
   }
   const months=getMonths().slice().sort((a,b)=>b.month.localeCompare(a.month));
   if(month.dataset.key!==months.map(x=>x.month).join('|')){
     const label=option('','Select a saved month');label.disabled=true;
     month.replaceChildren(label,...months.map(x=>option(x.month,monthLabel(x.month))));
     month.dataset.key=months.map(x=>x.month).join('|');
   }
   month.value=p?.month||'';month.disabled=!months.length;
   current.hidden=p?.month===date.slice(0,7);check.disabled=!p;
   for(const a of actions)a.disabled=!p||a.dataset.financeQuick==='bill'&&!choices(p).length;
   metrics.replaceChildren();heroHost?.replaceChildren();bills.replaceChildren();review.replaceChildren();context.textContent='';clearActivity();
   if(!p){
    (heroHost||metrics).append(metric('spendable','Free to spend',null,'Open the current month to see what may be free to spend.'));
    context.textContent='Open the current month to start from your saved plan. Nothing is recorded or saved automatically.';
    return;
   }
   const s=summary.summarize(p,{today:date,check:check.value});
   const monthTotals=core.budgetStats(p,date);
   const mixed=[...p.income,...p.lines,...p.extras].some(x=>x.scope==='Business');
   const hero=metric('spendable','Free to spend',mixed?null:monthTotals.spendable,mixed?'Mixed business and personal month · review full budget':'Monthly estimate · after bills and your reserve');
   const how=node('details'),title=node('summary','See how it’s calculated');
   how.append(title,node('p','Uses the lower of recorded or projected money after remaining bills and your reserve. This is based on your manual entries, not a bank balance.'));
   hero.append(how);
   (heroHost||metrics).append(hero);
   metrics.append(
    metric('income','Paycheck received',s.recordedIncome,s.plannedIncome==null?'No expected amount entered':'Expected '+amount(s.plannedIncome)),
    metric('bills','Assigned bills left',s.plannedRemaining,'For this paycheck only'),
    metric('unplanned','Unplanned spending',mixed?null:monthTotals.unexpected,mixed?'Mixed business and personal month · review full budget':'Recorded for the whole month')
   );
   renderActivity(p,date);
   if(checkCards){
    checkCards.replaceChildren(...['1','2'].map(id=>{
     const assigned=p.lines.some(row=>row.scope!=='Business'&&String(row.check)===id);
     const planned=assigned?summary.summarize(p,{today:date,check:id}).plannedPayments:null;
     return metric('check',paycheckName(id),planned,assigned?'Assigned personal expenses':'No personal expenses assigned');
    }));
    checkCards.hidden=false;
   }
   context.textContent=monthLabel(p.month)+' · Paycheck totals use assigned items only. Free to spend is the saved month’s estimate, not a bank balance.';
   for(const row of s.upcoming.slice(0,6)){
    const li=node('li',row.name+' · '+dueLabel(row.due)+(row.overdue?' (overdue)':'')+' · '+amount(row.remaining));
    if(row.overdue)li.className='is-overdue';bills.append(li);
   }
   if(!s.upcoming.length)bills.append(node('li','No dated unpaid bills assigned to this paycheck.'));
   if(s.upcoming.length>6)bills.append(node('li','See the full monthly budget for '+(s.upcoming.length-6)+' more.'));
   const reviewRows=s.needsReview.concat(p.lines.flatMap((line,index)=>line.scope!=='Business'&&!line.paid&&!['1','2'].includes(String(line.check))?
     [{index,name:line.name||'Unnamed expense',kind:'unassigned'}]:[]));
   for(const row of reviewRows.slice(0,6)){
    const li=node('li'),link=node('button',row.name+' · '+(reportLabel[row.kind]||'Review this entry'));
    link.type='button';link.className='finance-action';link.onclick=()=>showMonthly(row.index,'lines',row.kind);li.append(link);review.append(li);
   }
   if(!reviewRows.length)review.append(node('li','No missing or over-budget items to review for this view.'));
   const remainingReviews=reviewRows.length-6;
   if(remainingReviews>0)review.append(node('li','See the monthly budget for '+remainingReviews+' more '+(remainingReviews===1?'check.':'checks.')));
  }
  function label(text,control){const l=node('label',text);l.append(control);return l;}
  function start(kind,button){
   const p=getPeriod();if(!p)return;
   close();opener=button;fields.hidden=false;say('');
   const selected=check.value;
   const txDate=node('input');txDate.type='date';txDate.max=today();txDate.value=today().startsWith(p.month)?today():'';
   const money=node('input');money.type='text';money.inputMode='decimal';money.maxLength=10;money.placeholder='0.00';
   const description=node('input');description.type='text';description.maxLength=120;
   const billPick=node('select');
   let prepared;
   if(kind==='income'){
    const rows=matches(p,selected);
    if(rows.length!==1){close();say('This paycheck is missing or has more than one matching entry. Review Income received in the monthly budget first.',true);showMonthly(null,'income');return;}
    prepared=rows[0];
    if(core.known(prepared.actual))money.value=Number(prepared.actual).toFixed(2);
    if(validDate(prepared.date||''))txDate.value=prepared.date;
   }else if(kind==='bill'){
    billPick.append(option('','Select an unpaid bill'));
    const visible=choices(p).sort((a,b)=>Number(b.bill.check===selected)-Number(a.bill.check===selected));
    for(const {bill,index} of visible)billPick.append(option(String(index),(bill.name||'Unnamed bill')+(bill.check&&bill.check!==selected?' · Other paycheck':'')));
    if(visible.length===1)billPick.value=String(visible[0].index);
    fields.append(label('Bill',billPick));
    fields.append(node('small','Enter the total paid for this bill so far, including any partial amounts already logged.'));
   }else fields.append(label('What was it?',description));
   fields.append(label(kind==='income'?'Take-home amount received ($)':kind==='bill'?'Total actually paid ($)':'Amount spent ($)',money),label(kind==='income'?'Received date':'Payment date',txDate));
   function apply(){
    if(getPeriod()!==p||check.value!==selected){close();say('The selected month or paycheck changed. Open the action again.',true);return;}
    const cents=parseAmount(money.value.trim()),d=txDate.value;
    if(cents===null||cents>999999900||cents===0&&kind!=='income'){say('Enter a valid '+(kind==='income'?'nonnegative':'positive')+' dollar amount.',true);money.focus();return;}
    if(!validDate(d)||d.slice(0,7)!==p.month||d>today()){say('Enter an actual date in '+monthLabel(p.month)+' that is not in the future.',true);txDate.focus();return;}
    if(kind==='income'){
     const rows=matches(p,selected);
     if(rows.length!==1||rows[0]!==prepared){say('This paycheck entry changed. Reopen it from the monthly budget.',true);return;}
     if(core.known(prepared.actual)&&!window.confirm('Replace the previously recorded paycheck amount and date?'))return;
     prepared.actual=cents/100;prepared.date=d;
    }else if(kind==='bill'){
     const index=billPick.value===''?-1:Number(billPick.value),item=p.lines[index];
     if(!item||item.paid||item.scope==='Business'){say('Select an unpaid personal bill.',true);billPick.focus();return;}
     if(core.known(item.actual)&&cents<core.cents(item.actual)){say('This total is less than you already recorded. Correct the earlier entry in the monthly budget.',true);return;}
     if(!window.confirm('Mark '+(item.name||'this bill')+' paid in full at '+amount(cents)+'? This only updates your private plan.'))return;
     item.actual=cents/100;item.paid=true;item.date=d;
    }else{
     const name=description.value.trim();
     if(!name){say('Enter a short description.',true);description.focus();return;}
     if(p.extras.length>=80){say('This month already has 80 unplanned entries.',true);return;}
     if(p.extras.some(x=>x.scope!=='Business'&&x.name===name&&x.date===d&&core.cents(x.amount)===cents)&&!window.confirm('This looks like an expense already entered. Add it again?'))return;
     p.extras.push({name,amount:cents/100,date:d,category:'Other',scope:'Personal'});
    }
    close(true);onChange();say('Added to your private plan. Use Save private plan to keep the change.');
   }
   const add=node('button',kind==='bill'?'Confirm paid':kind==='income'?'Record received':'Add expense');add.type='button';add.className='finance-action finance-primary';add.onclick=apply;
   const cancel=node('button','Cancel');cancel.type='button';cancel.className='finance-action';cancel.onclick=()=>{close(true);say('');};
   fields.append(add,cancel);
   say('Apply this entry, then use Save private plan.');
   const active=kind==='bill'&&billPick.value===''?billPick:kind==='spend'?description:money;active.focus();
  }
  fields.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('input,select'))event.preventDefault();if(event.key==='Escape'){event.preventDefault();close(true);say('');}});
  check.addEventListener('change',()=>{close();say('');render();});
  month.addEventListener('change',()=>setMonth(month.value));
  current.addEventListener('click',()=>{openCurrent();if(getPeriod()?.month===today().slice(0,7))check.focus();});
  for(const a of actions)a.addEventListener('click',()=>start(a.dataset.financeQuick,a));
  return {render,clear(){close();say('');last=null;clearActivity();heroHost?.replaceChildren();metrics.replaceChildren();bills.replaceChildren();review.replaceChildren();context.textContent='';month.replaceChildren();month.dataset.key='';check.value='1';}};
 }
 });
})();
