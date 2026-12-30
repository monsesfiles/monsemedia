/* Owner-only finance planning. Financial records use private Studio storage, never localStorage or GitHub. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), workspace=$('workspace'),core=window.MonseFinanceCore;
  if(!workspace||!core||!$('financePlan'))return;
  const form=$('financePlan'),status=$('financeStatus'),content=$('financeContent');
  let state=null,client=null,owner=null,stamp=null,epoch=0,saving=false,dirty=false,paymentTarget=null;
  const blank=()=>({asOf:'',income:[null,null],bills:[],debts:[],goals:[],extraDebt:null,extraDebtCheck:'2',creditScore:null,creditDate:'',notes:''});
  const message=t=>{status.textContent=t;$('financeDebtNotice').textContent=t;const dock=$('financeSaveState');if(dock)dock.textContent=saving?'Saving…':dirty?'Unsaved changes':t==='Saved privately.'?'Saved privately':'Saved figures stay in Studio';};
  function safePlan(p){const b=blank(),v=p&&typeof p==='object'?p:{};return {...b,...v,income:Array.isArray(v.income)?[v.income[0]??null,v.income[1]??null]:b.income,bills:Array.isArray(v.bills)?v.bills:[],debts:Array.isArray(v.debts)?v.debts:[],goals:Array.isArray(v.goals)?v.goals:[]};}
  function number(input){return input.value===''?null:Math.max(0,Number(input.value));}
  function notify(){window.dispatchEvent(new Event('monse:finance-updated'));}
  function edit(){window.dispatchEvent(new Event('monse-finance-briefing-change'));dirty=true;message('Unsaved changes · Save plan to keep them.');renderSummary();}
  function field(label,value,type,update,options){
    const box=document.createElement('label');box.textContent=label;
    const input=document.createElement(options?'select':'input');
    if(options){for(const [key,title] of options){const o=document.createElement('option');o.value=key;o.textContent=title;input.append(o);}}
    else {input.type=type;if(type==='number'){input.min='0';input.max='9999999';input.step='.01';input.placeholder='Not entered';}else input.maxLength=120;}
    input.value=value??(options?options[0][0]:'');input.addEventListener('input',()=>{update(type==='number'?number(input):input.value);edit();});box.append(input);return box;
  }
  const groups={bills:{fields:[['name','Expense','text'],['amount','Monthly amount ($)','number'],['check','Paycheck','text',[['1','First'],['2','Second'],['split','Split equally']]],['dueDay','Due day of month','number'],['category','Category','text',[['Bills','Bills'],['Rent','Rent'],['Utilities','Utilities'],['Subscriptions','Subscriptions'],['Food','Food'],['Transport','Transport'],['Insurance','Insurance'],['Debt','Debt'],['Business','Business'],['Other','Other']]],['scope','Personal / business','text',[['Personal','Personal'],['Business','Business']]]],empty:{name:'',amount:null,check:'1',category:'Bills',scope:'Personal'}},debts:{fields:[['name','Account','text'],['balance','Reported balance ($)','number'],['minimum','Required monthly payment ($)','number'],['apr','Interest rate (%)','number'],['due','Due date','date'],['pastDue','Past due ($, included in balance)','number']],empty:{name:'',balance:null,minimum:null,apr:null,history:[]}},goals:{fields:[['name','Goal','text'],['target','Target ($)','number'],['saved','Saved ($)','number'],['monthly','Monthly contribution ($)','number']],empty:{name:'',target:null,saved:null,monthly:null}}};
  function renderRows(kind){
    if(kind==='debts'){renderDebts();return;}
    const root=$(kind==='bills'?'financeBills':kind==='debts'?'financeDebts':'financeGoals');root.replaceChildren();
    for(const item of state[kind]){
      const row=document.createElement('div');row.className='finance-entry';
      for(const [key,label,type,options] of groups[kind].fields)row.append(field(label,item[key],type,v=>item[key]=v,options));
      const note=field('Note',item.note,'text',v=>item.note=v);note.className='finance-entry-note';row.append(note);
      const remove=document.createElement('button');remove.type='button';remove.className='admin-button-outline finance-remove';remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+(item.name||kind+' entry'));remove.addEventListener('click',()=>{state[kind]=state[kind].filter(x=>x!==item);renderRows(kind);edit();});row.append(remove);root.append(row);
    }
  }
  const ledger=window.MonseBudgetUI?.mount({getPlan:()=>state,onEdit:edit});
  const tax=window.MonseTaxOrganizer?.mount({getPlan:()=>workspace.hidden?null:state,onEdit:edit});
  const outlook=window.MonseFinanceOutlook?.mount({getPlan:()=>workspace.hidden?null:state,onEdit:edit});
  const outlookMatch=q=>!!outlook&&window.MonseFinanceOutlook.isQuery(q);
  const credit=window.MonseCreditTracker?.mount({getPlan:()=>workspace.hidden?null:state,onEdit:edit,today:()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'})});
  const creditMatch=q=>!!credit&&window.MonseCreditTracker.isQuery(q);
  // Private questions stay local even when the enhancement fails to load.
  const creditIntent=q=>/credit (?:score|history|trend|snapshot|action|checklist)|debt (?:action|checklist)|puntaje de cr[eé]dito|historial de cr[eé]dito|acciones de (?:cr[eé]dito|deuda)/i.test(q);
  const ask=q=>creditMatch(q)?credit.answer(q):outlookMatch(q)?outlook.answer(q):
    creditIntent(q)&&!core.matches(q)?'Open your private Financial Intelligence panel to see these records.':core.answer(workspace.hidden?null:state,q);
  const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
  function button(title,handler,primary=false){
    const b=document.createElement('button');b.type='button';b.className='finance-action'+(primary?' finance-primary':'');b.textContent=title;b.addEventListener('click',handler);return b;
  }
  function para(text,cls=''){const p=document.createElement('p');p.className=cls;p.textContent=text;return p;}
  function debtMoney(n){return core.known(n)?core.money(core.cents(n)):'Not entered';}
  function updateDebt(item,next,notice){
    const index=state.debts.indexOf(item);if(index<0)return;
    state.debts[index]=next;renderDebts();edit();if(notice)message(notice+' · Save private plan to keep the change.');
  }
  function payment(item){
    if(!state||workspace.hidden||!$('financePaymentDialog'))return;
    paymentTarget=item;$('financePaymentForm').reset();$('financePaymentError').textContent='';
    $('financePaymentAccount').textContent=(item.name||'Unnamed account')+' · Current balance '+debtMoney(item.balance);
    $('financePaymentDate').value=today();$('financePaymentDialog').showModal();
  }
  function closePayment(){const d=$('financePaymentDialog');if(d.open)d.close();paymentTarget=null;$('financePaymentForm').reset();$('financePaymentAccount').textContent='';$('financePaymentError').textContent='';}
  $('financePaymentCancel').addEventListener('click',closePayment);
  $('financePaymentDialog').addEventListener('cancel',()=>{paymentTarget=null;$('financePaymentForm').reset();$('financePaymentAccount').textContent='';$('financePaymentError').textContent='';});
  $('financePaymentForm').addEventListener('submit',e=>{
    e.preventDefault();if(!state||!paymentTarget||workspace.hidden)return;
    try{
      const item=paymentTarget,next=core.recordPayment(item,{amount:number($('financePaymentAmount')),balance:number($('financePaymentBalance')),date:$('financePaymentDate').value,note:$('financePaymentNote').value});
      closePayment();updateDebt(item,next,core.isPaid(next)?'Account paid off! Payment recorded':'Payment recorded');
    }catch(error){$('financePaymentError').textContent=error.message;}
  });
  function renderDebts(){
    const root=$('financeDebts'),paid=$('financePaidDebts'),history=$('financePaymentHistory');
    root.replaceChildren();paid.replaceChildren();history.replaceChildren();
    const active=core.activeDebts(state),closed=state.debts.filter(core.isPaid);
    if(!active.length)root.append(para('No active debts entered.','finance-empty'));
    for(const item of active){
      const card=document.createElement('article');card.className='finance-debt-card';
      const header=document.createElement('div');header.className='finance-debt-cardhead';
      const identity=document.createElement('div');const title=document.createElement('strong'),meta=document.createElement('small');identity.append(title,meta);
      const balance=document.createElement('strong');balance.className='finance-debt-balance';header.append(identity,balance);
      const bar=document.createElement('div');bar.className='finance-debt-bar';const fill=document.createElement('span');bar.append(fill);
      const refresh=()=>{
        title.textContent=item.name||'New debt';
        balance.textContent=debtMoney(item.balance);
        const bits=[];
        if(core.known(item.apr))bits.push(item.apr+'% APR');
        if(core.known(item.minimum))bits.push(debtMoney(item.minimum)+'/mo');
        if(core.known(item.pastDue)&&core.cents(item.pastDue)>0)bits.push(debtMoney(item.pastDue)+' past due');
        if(item.due)bits.push('Due '+item.due);
        meta.textContent=bits.join(' · ')||'Add the account details';
        card.dataset.overdue=String(core.known(item.pastDue)&&core.cents(item.pastDue)>0);
        const max=Math.max(1,...core.activeDebts(state).map(d=>core.cents(d.balance)));
        fill.style.width=Math.min(100,core.cents(item.balance)/max*100)+'%';
      };
      const actions=document.createElement('div');actions.className='finance-debt-actions';
      actions.append(button('Log payment',()=>payment(item),true),button('Mark paid off',()=>{
        if(!state||workspace.hidden)return;
        if(!window.confirm('Confirm '+(item.name||'this account')+' has a zero remaining balance. This records a payoff, not a payment.'))return;
        try{updateDebt(item,core.closeDebt(item,today()),'Account paid off! Moved to history');}catch(e){message(e.message);}
      }));
      const details=document.createElement('details');details.className='finance-debt-fields';const summary=document.createElement('summary');summary.textContent='Edit account details';details.append(summary);
      const fields=document.createElement('div');fields.className='finance-entry';
      for(const [key,label,type,options] of groups.debts.fields){
        fields.append(field(label,item[key],type,v=>{item[key]=v;refresh();},options));
      }
      const note=field('Note / verification',item.note,'text',v=>item.note=v);note.className='finance-entry-note';fields.append(note);
      if(!item.history?.length)fields.append(button('Remove entry',()=>{
        if(!state||workspace.hidden||!window.confirm('Remove this incorrect or duplicate account entry?'))return;
        state.debts=state.debts.filter(x=>x!==item);renderDebts();edit();
      }));
      details.append(fields);details.open=!item.name||!core.known(item.balance);
      refresh();card.append(header,bar,actions,details);root.append(card);
    }
    if(!closed.length)paid.append(para('No paid-off accounts recorded yet.','finance-empty'));
    for(const item of closed){
      const row=document.createElement('div');row.className='finance-history-row';
      const identity=document.createElement('div');const strong=document.createElement('strong');strong.textContent=item.name||'Unnamed account';identity.append(strong,para(item.paidOffAt?'Paid off '+item.paidOffAt:'Zero balance recorded','finance-history-meta'));
      const badge=document.createElement('span');badge.className='finance-paid-badge';badge.textContent='PAID OFF';
      const reopen=button('Reopen',()=>{
        if(!state||workspace.hidden)return;
        const answer=window.prompt('Enter the confirmed current balance to reopen '+(item.name||'this account')+'.');
        if(answer===null)return;
        try{updateDebt(item,core.reopenDebt(item,answer,today()),'Account reopened');}catch(e){message(e.message);}
      });
      row.append(identity,badge,reopen);paid.append(row);
    }
    const stats=core.debtStats(state);
    if(stats.history.length){
      const title=document.createElement('h4');title.textContent='Recorded activity';history.append(title);
      for(const event of stats.history){
        const row=document.createElement('div');row.className='finance-history-row';
        const identity=document.createElement('div'),label=document.createElement('strong');label.textContent=event.account;
        identity.append(label,para([event.date,event.type==='payment'?'Payment':event.type==='closed'?'Payoff confirmed':'Account reopened',event.note].filter(Boolean).join(' · '),'finance-history-meta'));
        const info=para((event.type==='payment'?debtMoney(event.amount)+' paid · ':'')+debtMoney(event.balance)+' remaining','finance-history-value');row.append(identity,info);history.append(row);
      }
    }
  }
  function renderDebtSummary(){
    const stats=core.debtStats(state),budget=number($('financeSimulatorBudget')),months=core.payoffEstimate(state,budget);
    $('financeCommandTotal').textContent=core.money(stats.total)+(stats.unknown?' + unknown':'');
    $('financeCommandUnknown').textContent=stats.active+' active account'+(stats.active===1?'':'s')+(stats.unknown?' · '+stats.unknown+' balance(s) unknown':'');
    $('financePaymentsTotal').textContent=core.money(stats.payments);$('financeClosedTotal').textContent=String(stats.closed);
    const colors=['#d5bd90','#8b7654','#b5ac9d','#77787d','#e4d7bd','#4d4d54'];
    let start=0;const pieces=core.activeDebts(state).filter(d=>core.cents(d.balance)>0).map((d,i)=>{const end=start+core.cents(d.balance)/stats.total*100,segment=colors[i%colors.length]+' '+start+'% '+end+'%';start=end;return segment;});
    $('financeDebtRing').style.background=pieces.length?'conic-gradient('+pieces.join(',')+')':'#303035';
    $('financeSimulatorMonths').textContent=months===null?'—':months===0?'No balance':months+' month'+(months===1?'':'s');
    const date=new Date();if(months!==null&&months>0&&months<=1200){date.setDate(1);date.setMonth(date.getMonth()+months);$('financeSimulatorDate').textContent='Principal-only estimate: '+date.toLocaleDateString('en-US',{month:'short',year:'numeric'});}
    else $('financeSimulatorDate').textContent=months===0?'All entered balances are zero.':months===null?(stats.unknown?'Enter missing balances first.':'Enter a monthly amount.'):'Timeline exceeds 100 years.';
    const segments=months===null||months===0?[]:Array.from({length:Math.min(12,months)+1},(_,i)=>Math.max(0,stats.total-core.cents(budget)*Math.round(i*months/Math.min(12,months))));
    const chart=$('financeSimulatorChart');chart.replaceChildren();
    segments.forEach((v,i)=>{const bar=document.createElement('span');bar.style.height=Math.max(2,v/stats.total*100)+'%';bar.title=core.money(v);bar.style.setProperty('--sim-index',i);chart.append(bar);});
  }
  $('financeSimulatorBudget').addEventListener('input',()=>{if(!state)return;const v=number($('financeSimulatorBudget'));if(v!==null)$('financeSimulatorRange').value=String(Math.max(150,Math.min(1500,v)));renderDebtSummary();});
  $('financeSimulatorRange').addEventListener('input',()=>{if(!state)return;$('financeSimulatorBudget').value=$('financeSimulatorRange').value;renderDebtSummary();});
  function renderSummary(){
    if(!state)return;
    const s=core.summarize(state),m=core.money;renderDebtSummary();outlook?.render();credit?.render();
    $('financeMonthly').textContent=m(s.monthly);$('financeDebtTotal').textContent=m(s.debt)+(s.unknownDebt?' + unknown':'');
    $('financeSavingsTotal').textContent=m(s.monthlySavings);
    for(let i=0;i<2;i++){
      $('financeAllocation'+i).textContent=m(s.allocations[i]);
      const target=$('financeRemainder'+i);target.textContent=s.remaining[i]===null?'Enter take-home pay':m(s.remaining[i])+' unallocated';
      target.dataset.deficit=String(s.remaining[i]!==null&&s.remaining[i]<0);
    }
    const notes=$('financeRecommendations');notes.replaceChildren();
    for(const t of core.recommendations(state)){const li=document.createElement('li');li.textContent=t;notes.append(li);}
    $('financeBriefingSummary').textContent='Your private financial plan is loaded. Open Financial Intelligence for your monthly ledger and private Ash review.';
    notify();
  }
  function render(){
    $('financeAsOf').value=state.asOf||'';$('financeIncome0').value=state.income[0]??'';$('financeIncome1').value=state.income[1]??'';
    $('financeExtraDebt').value=state.extraDebt??'';$('financeExtraCheck').value=state.extraDebtCheck||'2';$('financeNotes').value=state.notes||'';
    for(const kind of Object.keys(groups))renderRows(kind);
    ledger?.load();tax?.load();renderSummary();content.hidden=false;
  }
  async function load(){
    if(workspace.hidden)return;
    const run=++epoch;closePayment();tax?.clear();outlook?.clear();credit?.clear();content.hidden=true;state=null;owner=null;stamp=null;dirty=false;saving=false;$('financeSave').disabled=false;message('Opening your private financial plan…');
    try{
      const restored=await window.MonseStudioPrivate.load('finance');
      if(run!==epoch||workspace.hidden)return;
      if(restored){
        client=null;owner='studio';stamp=restored.revision;state=safePlan(restored.document);
      }else{
        const db=await window.MonseAPI.deliveryClient(),u=await db.auth.getUser();
        if(u.error||!u.data?.user?.email_confirmed_at)throw Error('Sign in to your verified studio account.');
        const id=u.data.user.id,role=await db.from('studio_admins').select('user_id').eq('user_id',id).maybeSingle();
        if(role.error||!role.data)throw Error('Owner access required.');
        const result=await db.from('studio_financial_plans').select('plan,updated_at').eq('owner_id',id).maybeSingle();
        if(result.error)throw Error('Could not load your financial plan. Try again.');
        if(run!==epoch||workspace.hidden)return;
        client=db;owner=id;stamp=result.data?.updated_at||null;state=safePlan(result.data?.plan);
      }
      render();
      message(stamp?'Private plan loaded. Confirm the reported amounts before using them.':'Start your private plan and save it.');
    }catch(e){if(run===epoch&&!workspace.hidden)message(e.message);}
  }
  const bind=(id,fn)=>$(id).addEventListener('input',()=>{if(state){fn($(id));edit();}});
  bind('financeAsOf',el=>state.asOf=el.value);bind('financeIncome0',el=>state.income[0]=number(el));bind('financeIncome1',el=>state.income[1]=number(el));
  bind('financeExtraDebt',el=>state.extraDebt=number(el));bind('financeExtraCheck',el=>state.extraDebtCheck=el.value);bind('financeNotes',el=>state.notes=el.value);
  for(const b of document.querySelectorAll('[data-finance-add]'))b.addEventListener('click',()=>{if(!state||workspace.hidden)return;const kind=b.dataset.financeAdd;if(state[kind].length>=60){message('Maximum 60 entries per group.');return;}state[kind].push({...groups[kind].empty});renderRows(kind);edit();if(kind==='debts'){const card=$('financeDebts').lastElementChild;card?.scrollIntoView({block:'nearest'});card?.querySelector('input')?.focus({preventScroll:true});}});
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!state||!owner||workspace.hidden||saving||!form.reportValidity())return;
    const planBytes=new TextEncoder().encode(JSON.stringify(state)).length;if(planBytes>850000){message('Private plan is near its storage limit. Export or archive older entries before saving. No saved data were changed.');return;}
    const run=epoch;saving=true;$('financeSave').disabled=true;const snapshot=JSON.stringify(state),next=new Date().toISOString();
    try{
      let savedStamp;
      if(!client){
        savedStamp=(await window.MonseStudioPrivate.save('finance',JSON.parse(snapshot),stamp)).revision;
      }else{
        const values={plan:JSON.parse(snapshot),updated_at:next};
        const query=stamp?client.from('studio_financial_plans').update(values).eq('owner_id',owner).eq('updated_at',stamp):client.from('studio_financial_plans').insert({...values,owner_id:owner});
        const r=await query.select('updated_at').maybeSingle();
        if(r.error||!r.data)throw Error('Save failed or another session changed the plan. Reload before retrying.');
        savedStamp=r.data.updated_at;
      }
      if(run!==epoch||workspace.hidden)return;
      stamp=savedStamp;dirty=JSON.stringify(state)!==snapshot;message(dirty?'Previous changes saved; additional edits are unsaved.':'Saved privately.');if(!dirty)renderDebts();renderSummary();
    }catch(e){if(run===epoch)message(e.message);}
    finally{if(run===epoch){saving=false;$('financeSave').disabled=false;}}
  });
  $('financeReload').addEventListener('click',()=>{if(!dirty||window.confirm('Discard unsaved financial edits and reload the saved plan?'))load();});
  $('financeAsk').addEventListener('submit',e=>{e.preventDefault();if(!workspace.hidden)$('financeAnswer').textContent=ask($('financeQuestion').value);});
  window.MonseFinanceLocal=Object.freeze({matches:q=>creditMatch(q)||creditIntent(q)||outlookMatch(q)||core.matches(q),answer:ask,briefing:(today,end)=>{if(workspace.hidden||!state)return null;const month=state.budgetMonths?.find(x=>x.month===today.slice(0,7));if(!month)return null;const s=core.budgetStats(month,today);return {completed:s.completed,total:s.total,due:month.lines.filter(x=>!x.paid&&x.due&&x.due>=today&&x.due<=end).length,overdue:s.overdue.length};}});
  function sync(){
    if(workspace.hidden){epoch++;ledger?.clear();tax?.clear();closePayment();state=null;client=null;owner=null;stamp=null;dirty=false;saving=false;content.hidden=true;form.reset();outlook?.clear();credit?.clear();$('financeAnswer').textContent='';$('financeQuestion').value='';for(const k of ['financeBills','financeDebts','financeGoals','financeRecommendations','financePaidDebts','financePaymentHistory','financeSimulatorChart'])$(k).replaceChildren();for(const k of ['financeMonthly','financeDebtTotal','financeSavingsTotal','financeAllocation0','financeAllocation1','financeRemainder0','financeRemainder1','financeBriefingSummary','financeCommandTotal','financeCommandUnknown','financePaymentsTotal','financeClosedTotal','financeSimulatorMonths','financeSimulatorDate'])$(k).textContent='';$('financeDebtRing').style.background='';message('Sign in to view your financial plan.');notify();}
    else load();
  }
  new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['hidden']});sync();
})();
