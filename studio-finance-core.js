/* Local arithmetic only. No network requests, payment actions or financial data defaults. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseFinanceCore=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const known=n=>n!==undefined&&n!==null&&n!==''&&Number.isFinite(Number(n))&&Number(n)>=0;
  const cents=n=>known(n)?Math.round(Number(n)*100):0;
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
  const isPaid=d=>known(d.balance)&&cents(d.balance)===0;
  const activeDebts=p=>(p.debts||[]).filter(d=>!isPaid(d));
  const events=d=>Array.isArray(d.history)?d.history:[];
  function debtStats(p){
    const debts=p.debts||[],active=activeDebts(p),closed=debts.filter(isPaid);
    const history=debts.flatMap(d=>events(d).map(e=>({...e,account:d.name||'Unnamed account'}))).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    return {total:active.reduce((sum,d)=>sum+cents(d.balance),0),unknown:active.filter(d=>!known(d.balance)).length,active:active.length,closed:closed.length,history,payments:history.reduce((sum,e)=>sum+(e.type==='payment'?cents(e.amount):0),0)};
  }
  function validDate(value){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'));}
  function addEvent(debt,event){
    if(events(debt).length>=200)throw Error('This account has reached its history limit. Existing history has been preserved.');
    return {...debt,history:[...events(debt),event]};
  }
  function recordPayment(debt,{amount,balance,date,note=''}){
    if(!known(amount)||cents(amount)<=0||!known(balance)||!validDate(date))throw Error('Enter a positive payment, the confirmed new balance, and a valid date.');
    const updated=addEvent(debt,{type:'payment',amount:cents(amount)/100,balance:cents(balance)/100,date,note:String(note).slice(0,120),previousBalance:known(debt.balance)?cents(debt.balance)/100:null});
    updated.balance=cents(balance)/100;
    if(updated.balance===0){updated.paidOffAt=date;updated.pastDue=0;}
    else delete updated.paidOffAt;
    return updated;
  }
  function closeDebt(debt,date){
    if(!validDate(date)||isPaid(debt))throw Error('Account is already paid off or date is invalid.');
    return {...addEvent(debt,{type:'closed',amount:null,balance:0,date,previousBalance:known(debt.balance)?cents(debt.balance)/100:null}),balance:0,pastDue:0,paidOffAt:date};
  }
  function reopenDebt(debt,balance,date){
    if(!known(balance)||cents(balance)<=0||!validDate(date))throw Error('Enter a positive new balance to reopen the account.');
    const updated={...addEvent(debt,{type:'reopened',amount:null,balance:cents(balance)/100,date}),balance:cents(balance)/100};
    delete updated.paidOffAt;return updated;
  }
  function payoffEstimate(p,monthly){
    const s=debtStats(p);
    if(s.unknown||!known(monthly)||cents(monthly)<=0)return null;
    return Math.ceil(s.total/cents(monthly));
  }
  function summarize(p){
    const checks=[0,0],unknownBills=(p.bills||[]).filter(b=>!known(b.amount)).length;
    for(const b of p.bills||[]){
      const c=cents(b.amount);
      if(b.check==='split'){const first=Math.floor(c/2);checks[0]+=first;checks[1]+=c-first;}
      else checks[b.check==='2'?1:0]+=c;
    }
    const extra=cents(p.extraDebt),extraCheck=p.extraDebtCheck==='1'?0:1;
    const allocations=checks.slice();allocations[extraCheck]+=extra;
    // Savings are monthly targets, not actual transfers. Assign to second check only.
    const monthlySavings=(p.goals||[]).reduce((sum,g)=>sum+cents(g.monthly),0);
    allocations[1]+=monthlySavings;
    const debt=(p.debts||[]).reduce((sum,d)=>sum+cents(d.balance),0);
    const unknownDebt=(p.debts||[]).filter(d=>!known(d.balance)).length;
    const remaining=allocations.map((a,i)=>known(p.income?.[i])?cents(p.income[i])-a:null);
    return {checks,allocations,extra,extraCheck,monthlySavings,debt,unknownDebt,unknownBills,remaining,monthly:checks[0]+checks[1]};
  }
  function recommendations(p){
    const s=summarize(p), notes=[];
    if(s.unknownBills)notes.push('Fill in unknown bill amounts before treating the allocation as complete.');
    if(s.remaining.some(x=>x===null))notes.push('Enter the expected net amount of each paycheck. Do not count advances as recurring income.');
    s.remaining.forEach((r,i)=>{if(r!==null&&r<0)notes.push('Check '+(i+1)+' is short by '+money(-r)+' based on the current allocations. Review timing and optional allocations.');});
    if(s.remaining.every(r=>r!==null&&r>=0))notes.push('Both checks cover the entered allocations. Unallocated money is not a guaranteed surplus: confirm all required debt minimums and irregular costs first.');
    if(s.debt>0)notes.push('Verify each debt balance, minimum payment, due date and interest rate before choosing a repayment order.');
    if(s.monthlySavings===0)notes.push('Set emergency and car savings amounts only after entering income and verifying required payments.');
    notes.push('Do not treat possible vehicle-sale proceeds, loans or discounts as available cash until confirmed.');
    return notes;
  }
  function matches(q){return /\b(financ\w*|budget\w*|debt\w*|paycheck\w*|rent|bills?|savings?|credit score|owe|cash advance|one\s?pay|afterpay|pay\s?pal|cash app|best buy|guitar center|car fund|bank loan|gastos|deudas?|ahorros?|presupuesto|sueldo|cheque|renta)\b/i.test(q);}
  function answer(p,q){
    if(!p)return 'I cannot read your private finance plan yet. Open Financial Intelligence and check that your plan is loaded.';
    const s=summarize(p);
    if(/credit score/i.test(q))return 'Your self-reported credit score is '+(known(p.creditScore)?String(p.creditScore)+(p.creditDate?' (checked '+p.creditDate+')':''):'not entered')+'. I do not pull credit reports or predict score changes. '+recommendations(p).join(' ');
    if(/\b(debt\w*|deudas?|owe|balance\w*)\b/i.test(q))return 'Your reported debt total is '+money(s.debt)+(s.unknownDebt?' plus unknown balances':'')+'.\n'+activeDebts(p).map(d=>d.name+': '+(known(d.balance)?money(cents(d.balance)):'Not entered')).join('\n')+'\nThese are recorded amounts, not live bank balances. '+recommendations(p).join(' ');
    if(/\b(savings?|ahorros?|goals?|car fund)\b/i.test(q))return 'Your entered savings allocations total '+money(s.monthlySavings)+' per month.\n'+p.goals.map(g=>g.name+': '+(known(g.target)?money(cents(g.target)):'Target not set')).join('\n')+'\n'+recommendations(p).join(' ');
    return 'Your recorded monthly bills and planned spending total '+money(s.monthly)+'.\nFirst paycheck: '+money(s.allocations[0])+' allocated. Second paycheck: '+money(s.allocations[1])+' allocated.\n'+s.remaining.map((r,i)=>'Check '+(i+1)+': '+(r===null?'Enter expected net pay':money(r)+' unallocated')).join('\n')+'\nReported debt: '+money(s.debt)+'.\n'+recommendations(p).join(' ');
  }
  return Object.freeze({known,cents,money,isPaid,activeDebts,debtStats,recordPayment,closeDebt,reopenDebt,payoffEstimate,summarize,recommendations,matches,answer});
});
