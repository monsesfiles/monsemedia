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
  const monthOK=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  const previousMonth=m=>{const [y,n]=m.split('-').map(Number);return n===1?(y-1)+'-12':y+'-'+String(n-1).padStart(2,'0');};
  function monthDue(month,day){
    if(!monthOK(month)||!known(day)||Number(day)<1||Number(day)>31)return '';
    const [y,m]=month.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();
    return month+'-'+String(Math.min(Math.floor(Number(day)),last)).padStart(2,'0');
  }
  const budgetLine=(name,amount,check,category='Bills',scope='Personal',due='')=>({name,planned:known(amount)?cents(amount)/100:null,actual:null,paid:false,check,category,scope,due,date:''});
  function createBudgetMonth(p,month){
    if(!monthOK(month))throw Error('Choose a valid month.');
    const lines=[];
    for(const b of p.bills||[]){
      const name=b.name||'Unnamed expense',category=b.category||'Bills',scope=b.scope||'Personal',due=monthDue(month,b.dueDay);
      if(b.check==='split'){
        const total=known(b.amount)?cents(b.amount):null,first=total===null?null:Math.floor(total/2);
        lines.push(budgetLine(name+' (first half)',first===null?null:first/100,'1',category,scope,due),budgetLine(name+' (second half)',total===null?null:(total-first)/100,'2',category,scope,due));
      }else lines.push(budgetLine(name,b.amount,b.check==='2'?'2':'1',category,scope,due));
    }
    if(cents(p.extraDebt)>0)lines.push(budgetLine('Extra debt payment',p.extraDebt,p.extraDebtCheck==='1'?'1':'2','Debt'));
    for(const g of p.goals||[])if(cents(g.monthly)>0)lines.push(budgetLine(g.name||'Savings goal',g.monthly,'2','Savings'));
    return {month,carry:0,reserve:0,income:[{name:'First paycheck',planned:p.income?.[0]??null,actual:null,date:'',scope:'Personal'},{name:'Second paycheck',planned:p.income?.[1]??null,actual:null,date:'',scope:'Personal'}],lines,extras:[]};
  }
  function budgetStats(period,today=''){
    const income=period.income||[],lines=period.lines||[],extras=period.extras||[],carry=cents(period.carry),reserve=cents(period.reserve);
    const sum=(items,key)=>items.reduce((s,x)=>s+cents(x[key]),0);
    const expectedIncome=sum(income,'planned'),actualIncome=sum(income,'actual');
    const planned=sum(lines,'planned'),paid=sum(lines,'actual'),unexpected=sum(extras,'amount');
    const unknownPlan=lines.some(x=>!known(x.planned)&&!x.paid)||income.some(x=>!known(x.planned))||!known(period.carry);
    const pending=lines.reduce((s,x)=>s+(x.paid?0:Math.max(0,cents(x.planned)-cents(x.actual))),0);
    const incompleteActual=lines.some(x=>x.paid&&!known(x.actual))||extras.some(x=>!known(x.amount));
    const forecastIncome=income.reduce((s,x)=>s+cents(known(x.actual)?x.actual:x.planned),0);
    const recorded=known(period.carry)&&!incompleteActual?carry+actualIncome-paid-unexpected:null;
    const expected=known(period.carry)&&income.every(x=>known(x.planned))&&lines.every(x=>known(x.planned))?carry+expectedIncome-planned:null;
    const projected=known(period.carry)&&!incompleteActual&&!lines.some(x=>!x.paid&&!known(x.planned))&&income.every(x=>known(x.actual)||known(x.planned))?carry+forecastIncome-paid-unexpected-pending:null;
    const buckets={};
    for(const x of [...lines.map(x=>({...x,amount:x.actual})),...extras]){
      const key=x.category||'Other';buckets[key]=(buckets[key]||0)+cents(x.amount);
    }
    const scopes={Personal:0,Business:0};for(const x of [...lines.map(x=>({...x,amount:x.actual})),...extras])scopes[x.scope==='Business'?'Business':'Personal']+=cents(x.amount);
    const overdue=lines.filter(x=>!x.paid&&x.due&&today&&x.due<today);
    const overspent=lines.filter(x=>known(x.planned)&&cents(x.actual)>cents(x.planned));
    const completed=lines.filter(x=>x.paid).length;
    const allReceived=income.every(x=>known(x.actual)),allPaid=completed===lines.length&&!incompleteActual;
    return {expectedIncome,actualIncome,planned,paid,unexpected,pending,recorded,expected,projected,reserve,spendable:projected===null||recorded===null?null:Math.max(0,Math.min(recorded-pending-reserve,projected-reserve)),unknownPlan,incompleteActual,completed,total:lines.length,overdue,overspent,buckets,scopes,allReceived,allPaid,carry};
  }
  function budgetReview(period,today){
    const s=budgetStats(period,today),fmt=x=>x===null?'not yet known':money(x);
    return period.month+' budget: '+s.completed+' of '+s.total+' planned payments marked complete. Recorded money left: '+fmt(s.recorded)+'. Expected leftover: '+fmt(s.expected)+'. Projected leftover after remaining expenses: '+fmt(s.projected)+'. Unplanned spending: '+money(s.unexpected)+'. '+s.overdue.length+' overdue item(s); '+s.overspent.length+' item(s) over budget. '+(s.projected!==null&&s.projected<s.reserve?'Projected balance is below the reserve target. ':'')+'Reported entries only, not bank balances.';
  }
  function matches(q){return /\b(financ\w*|budget\w*|debt\w*|paycheck\w*|rent|bills?|savings?|credit score|owe|cash advance|one\s?pay|afterpay|pay\s?pal|cash app|best buy|guitar center|car fund|bank loan|leftover|spendable|unplanned|overdue|cash flow|weekly review|monthly budget|expense tracker|remaining bills|gastos|deudas?|ahorros?|presupuesto|sueldo|cheque|renta)\b/i.test(q);}
  function answer(p,q){
    if(!p)return 'I cannot read your private finance plan yet. Open Financial Intelligence and check that your plan is loaded.';
    const s=summarize(p);
    if(/\b(leftover|spendable|unplanned|overdue|cash flow|weekly review|monthly budget|expense tracker|paid bills|bank balance|remaining bills)\b/i.test(q)&&p.budgetMonths?.length){const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});const period=p.budgetMonths.find(x=>x.month===today.slice(0,7))||p.budgetMonths.slice().sort((a,b)=>b.month.localeCompare(a.month))[0];return budgetReview(period,today);}
    if(/credit score/i.test(q))return 'Your self-reported credit score is '+(known(p.creditScore)?String(p.creditScore)+(p.creditDate?' (checked '+p.creditDate+')':''):'not entered')+'. I do not pull credit reports or predict score changes. '+recommendations(p).join(' ');
    if(/\b(debt\w*|deudas?|owe|balance\w*)\b/i.test(q))return 'Your reported debt total is '+money(s.debt)+(s.unknownDebt?' plus unknown balances':'')+'.\n'+activeDebts(p).map(d=>d.name+': '+(known(d.balance)?money(cents(d.balance)):'Not entered')).join('\n')+'\nThese are recorded amounts, not live bank balances. '+recommendations(p).join(' ');
    if(/\b(savings?|ahorros?|goals?|car fund)\b/i.test(q))return 'Your entered savings allocations total '+money(s.monthlySavings)+' per month.\n'+p.goals.map(g=>g.name+': '+(known(g.target)?money(cents(g.target)):'Target not set')).join('\n')+'\n'+recommendations(p).join(' ');
    return 'Your recorded monthly bills and planned spending total '+money(s.monthly)+'.\nFirst paycheck: '+money(s.allocations[0])+' allocated. Second paycheck: '+money(s.allocations[1])+' allocated.\n'+s.remaining.map((r,i)=>'Check '+(i+1)+': '+(r===null?'Enter expected net pay':money(r)+' unallocated')).join('\n')+'\nReported debt: '+money(s.debt)+'.\n'+recommendations(p).join(' ');
  }
  return Object.freeze({known,cents,money,isPaid,activeDebts,debtStats,recordPayment,closeDebt,reopenDebt,payoffEstimate,summarize,recommendations,monthOK,previousMonth,monthDue,budgetLine,createBudgetMonth,budgetStats,budgetReview,matches,answer});
});
