/* Owner-only finance planning. Personal values live in Supabase, never localStorage or GitHub. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), workspace=$('workspace'),core=window.MonseFinanceCore;
  if(!workspace||!core||!$('financePlan'))return;
  const form=$('financePlan'),status=$('financeStatus'),content=$('financeContent');
  let state=null,client=null,owner=null,stamp=null,epoch=0,saving=false,dirty=false;
  const blank=()=>({asOf:'',income:[null,null],bills:[],debts:[],goals:[],extraDebt:null,extraDebtCheck:'2',creditScore:null,creditDate:'',notes:''});
  const message=t=>{status.textContent=t;};
  function safePlan(p){const b=blank(),v=p&&typeof p==='object'?p:{};return {...b,...v,income:Array.isArray(v.income)?[v.income[0]??null,v.income[1]??null]:b.income,bills:Array.isArray(v.bills)?v.bills:[],debts:Array.isArray(v.debts)?v.debts:[],goals:Array.isArray(v.goals)?v.goals:[]};}
  function number(input){return input.value===''?null:Math.max(0,Number(input.value));}
  function notify(){window.dispatchEvent(new Event('monse:finance-updated'));}
  function edit(){dirty=true;message('Unsaved changes · Save plan to keep them.');renderSummary();}
  function field(label,value,type,update,options){
    const box=document.createElement('label');box.textContent=label;
    const input=document.createElement(options?'select':'input');
    if(options){for(const [key,title] of options){const o=document.createElement('option');o.value=key;o.textContent=title;input.append(o);}}
    else {input.type=type;if(type==='number'){input.min='0';input.max='9999999';input.step='.01';input.placeholder='Not entered';}else input.maxLength=120;}
    input.value=value??'';input.addEventListener('input',()=>{update(type==='number'?number(input):input.value);edit();});box.append(input);return box;
  }
  const groups={bills:{fields:[['name','Expense','text'],['amount','Monthly amount ($)','number'],['check','Paycheck','text',[['1','First'],['2','Second'],['split','Split equally']]]],empty:{name:'',amount:null,check:'1'}},debts:{fields:[['name','Account','text'],['balance','Reported balance ($)','number'],['minimum','Required monthly payment ($)','number'],['apr','Interest rate (%)','number'],['due','Due date','date']],empty:{name:'',balance:null}},goals:{fields:[['name','Goal','text'],['target','Target ($)','number'],['saved','Saved ($)','number'],['monthly','Monthly contribution ($)','number']],empty:{name:'',target:null,saved:null,monthly:null}}};
  function renderRows(kind){
    const root=$(kind==='bills'?'financeBills':kind==='debts'?'financeDebts':'financeGoals');root.replaceChildren();
    for(const item of state[kind]){
      const row=document.createElement('div');row.className='finance-entry';
      for(const [key,label,type,options] of groups[kind].fields)row.append(field(label,item[key],type,v=>item[key]=v,options));
      const note=field('Note',item.note,'text',v=>item.note=v);note.className='finance-entry-note';row.append(note);
      const remove=document.createElement('button');remove.type='button';remove.className='admin-button-outline finance-remove';remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+(item.name||kind+' entry'));remove.addEventListener('click',()=>{state[kind]=state[kind].filter(x=>x!==item);renderRows(kind);edit();});row.append(remove);root.append(row);
    }
  }
  function renderSummary(){
    if(!state)return;
    const s=core.summarize(state),m=core.money;
    $('financeMonthly').textContent=m(s.monthly);$('financeDebtTotal').textContent=m(s.debt)+(s.unknownDebt?' + unknown':'');
    $('financeSavingsTotal').textContent=m(s.monthlySavings);
    for(let i=0;i<2;i++){
      $('financeAllocation'+i).textContent=m(s.allocations[i]);
      const target=$('financeRemainder'+i);target.textContent=s.remaining[i]===null?'Enter take-home pay':m(s.remaining[i])+' unallocated';
      target.dataset.deficit=String(s.remaining[i]!==null&&s.remaining[i]<0);
    }
    const notes=$('financeRecommendations');notes.replaceChildren();
    for(const t of core.recommendations(state)){const li=document.createElement('li');li.textContent=t;notes.append(li);}
    $('financeBriefingSummary').textContent='Your private financial plan is loaded. Review the Financial Intelligence page for current paycheck allocations and debt goals.';
    notify();
  }
  function render(){
    $('financeAsOf').value=state.asOf||'';$('financeIncome0').value=state.income[0]??'';$('financeIncome1').value=state.income[1]??'';
    $('financeExtraDebt').value=state.extraDebt??'';$('financeExtraCheck').value=state.extraDebtCheck||'2';$('financeNotes').value=state.notes||'';$('financeCreditScore').value=state.creditScore??'';$('financeCreditDate').value=state.creditDate||'';
    for(const kind of Object.keys(groups))renderRows(kind);
    renderSummary();content.hidden=false;
  }
  async function load(){
    if(workspace.hidden)return;
    const run=++epoch;content.hidden=true;state=null;owner=null;stamp=null;dirty=false;saving=false;$('financeSave').disabled=false;message('Opening your private financial plan…');
    try{
      const db=await window.MonseAPI.deliveryClient(),u=await db.auth.getUser();
      if(u.error||!u.data?.user?.email_confirmed_at)throw Error('Sign in to your verified studio account.');
      const id=u.data.user.id,role=await db.from('studio_admins').select('user_id').eq('user_id',id).maybeSingle();
      if(role.error||!role.data)throw Error('Owner access required.');
      const result=await db.from('studio_financial_plans').select('plan,updated_at').eq('owner_id',id).maybeSingle();
      if(result.error)throw Error('Could not load your financial plan. Try again.');
      if(run!==epoch||workspace.hidden)return;
      client=db;owner=id;stamp=result.data?.updated_at||null;state=safePlan(result.data?.plan);render();
      message(stamp?'Private plan loaded. Confirm the reported amounts before using them.':'Start your private plan and save it.');
    }catch(e){if(run===epoch&&!workspace.hidden)message(e.message);}
  }
  const bind=(id,fn)=>$(id).addEventListener('input',()=>{if(state){fn($(id));edit();}});
  bind('financeAsOf',el=>state.asOf=el.value);bind('financeIncome0',el=>state.income[0]=number(el));bind('financeIncome1',el=>state.income[1]=number(el));
  bind('financeCreditScore',el=>state.creditScore=number(el));bind('financeCreditDate',el=>state.creditDate=el.value);bind('financeExtraDebt',el=>state.extraDebt=number(el));bind('financeExtraCheck',el=>state.extraDebtCheck=el.value);bind('financeNotes',el=>state.notes=el.value);
  for(const b of document.querySelectorAll('[data-finance-add]'))b.addEventListener('click',()=>{if(!state||workspace.hidden)return;const kind=b.dataset.financeAdd;if(state[kind].length>=60){message('Maximum 60 entries per group.');return;}state[kind].push({...groups[kind].empty});renderRows(kind);edit();});
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!state||!owner||workspace.hidden||saving||!form.reportValidity())return;
    const run=epoch;saving=true;$('financeSave').disabled=true;const snapshot=JSON.stringify(state),next=new Date().toISOString();
    try{
      const values={plan:JSON.parse(snapshot),updated_at:next};
      const query=stamp?client.from('studio_financial_plans').update(values).eq('owner_id',owner).eq('updated_at',stamp):client.from('studio_financial_plans').insert({...values,owner_id:owner});
      const r=await query.select('updated_at').maybeSingle();
      if(run!==epoch||workspace.hidden)return;
      if(r.error||!r.data)throw Error('Save failed or another session changed the plan. Reload before retrying.');
      stamp=r.data.updated_at;dirty=JSON.stringify(state)!==snapshot;message(dirty?'Previous changes saved; additional edits are unsaved.':'Saved privately.');renderSummary();
    }catch(e){if(run===epoch)message(e.message);}
    finally{if(run===epoch){saving=false;$('financeSave').disabled=false;}}
  });
  $('financeReload').addEventListener('click',()=>{if(!dirty||window.confirm('Discard unsaved financial edits and reload the saved plan?'))load();});
  $('financeAsk').addEventListener('submit',e=>{e.preventDefault();if(!workspace.hidden)$('financeAnswer').textContent=core.answer(state,$('financeQuestion').value);});
  window.MonseFinanceLocal=Object.freeze({matches:core.matches,answer:q=>core.answer(workspace.hidden?null:state,q)});
  function sync(){
    if(workspace.hidden){epoch++;state=null;client=null;owner=null;stamp=null;dirty=false;saving=false;content.hidden=true;form.reset();$('financeAnswer').textContent='';$('financeQuestion').value='';for(const k of ['financeBills','financeDebts','financeGoals','financeRecommendations'])$(k).replaceChildren();for(const k of ['financeMonthly','financeDebtTotal','financeSavingsTotal','financeAllocation0','financeAllocation1','financeRemainder0','financeRemainder1','financeBriefingSummary'])$(k).textContent='';message('Sign in to view your financial plan.');notify();}
    else load();
  }
  new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['hidden']});sync();
})();
