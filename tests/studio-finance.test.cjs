const {test}=require('node:test'),a=require('node:assert/strict'),f=require('../studio-finance-core.js');
const example={income:[500,600],bills:[{name:'Example rent',amount:301.01,check:'split'},{name:'Example utility',amount:80,check:'2'}],debts:[{name:'Example account',balance:350}],goals:[{name:'Example goal',target:1000,monthly:50}],extraDebt:45,extraDebtCheck:'2'};
test('split odd cents conserves exact monthly total',()=>{let s=f.summarize(example);a.deepEqual(s.checks,[15050,23051]);a.equal(s.monthly,38101);});
test('extra debt and savings allocations come from selected paycheck',()=>{let s=f.summarize(example);a.deepEqual(s.allocations,[15050,32551]);a.deepEqual(s.remaining,[34950,27449]);});
test('unknown income stays unknown rather than zero',()=>{a.equal(f.summarize({...example,income:[null,600]}).remaining[0],null);});
test('deficit and missing income are explicitly identified',()=>{let r=f.recommendations({...example,income:[50,null]}).join(' ');a.match(r,/short by/);a.match(r,/expected net amount/);});
test('debt answer derives from saved figures and labels them reported',()=>{const t=f.answer(example,'How much debt do I owe?');a.match(t,/350\.00/);a.match(t,/not live bank balances/);});
test('finance intent matches common questions without AI',()=>{a.equal(f.matches('How much do I owe?'),true);a.equal(f.matches('Make this header smaller'),false);});
test('signed-out or unloaded plan never returns private detail',()=>{a.match(f.answer(null,'my debt'),/cannot read/);});
test('logging a payment uses the confirmed balance rather than assuming all cash reduced principal',()=>{
  const d={name:'Example',balance:100,apr:20,minimum:12};
  const next=f.recordPayment(d,{amount:25,balance:80,date:'2026-12-26'});
  a.equal(d.balance,100);a.equal(next.balance,80);a.equal(next.history[0].amount,25);
  a.equal(next.apr,20);a.equal(f.debtStats({debts:[next]}).payments,2500);
});
test('zero after payment archives the debt and retains payment history',()=>{
  const d=f.recordPayment({name:'Example',balance:25},{amount:27,balance:0,date:'2026-12-26'});
  a.equal(f.isPaid(d),true);a.equal(d.paidOffAt,'2026-12-26');a.equal(f.debtStats({debts:[d]}).closed,1);
  a.equal(f.debtStats({debts:[d]}).payments,2700);a.equal(f.activeDebts({debts:[d]}).length,0);
});
test('manual payoff preserves history without falsely logging cash',()=>{
  const d=f.closeDebt({name:'Example',balance:45,history:[]},'2026-12-26');
  a.equal(d.balance,0);a.equal(d.history[0].type,'closed');a.equal(f.debtStats({debts:[d]}).payments,0);
  const reopened=f.reopenDebt(d,60,'2026-12-27');
  a.equal(reopened.balance,60);a.equal(f.isPaid(reopened),false);a.equal(reopened.history.length,2);
});
test('unknown balances suppress payoff timeline and new entries update totals',()=>{
  a.equal(f.payoffEstimate({debts:[{balance:100},{balance:null}]},50),null);
  a.equal(f.payoffEstimate({debts:[{balance:100},{balance:20}]},50),3);
  a.equal(f.payoffEstimate({debts:[{balance:0}]},50),0);
});
test('invalid payment fields and zero reopened balance fail',()=>{
  a.throws(()=>f.recordPayment({balance:80},{amount:0,balance:40,date:'2026-12-26'}));
  a.throws(()=>f.recordPayment({balance:80},{amount:40,balance:null,date:'2026-12-26'}));
  a.throws(()=>f.reopenDebt({balance:0},0,'2026-12-26'));
});
test('monthly ledger snapshots split cents and recurring plan without mutating templates',()=>{
 const m=f.createBudgetMonth(example,'2027-02');a.equal(m.lines.length,5);a.equal(m.lines[0].planned,150.5);a.equal(m.lines[1].planned,150.51);m.lines[0].paid=true;a.equal(example.bills[0].paid,undefined);a.equal(f.createBudgetMonth(example,'2027-03').lines[0].paid,false);
});
test('monthly actual balance and projected balance account for partial and unexpected payments once',()=>{
 const m=f.createBudgetMonth(example,'2027-01');m.carry=100;m.reserve=50;m.income[0].actual=480;m.lines[0].actual=100;m.extras.push({amount:20,scope:'Personal',category:'Other'});
 const s=f.budgetStats(m);a.equal(s.recorded,46000);a.equal(s.expected,72399);a.equal(s.projected,68399);a.equal(s.pending,37601);a.equal(s.spendable,3399);
});
test('actual overpayment, waived amount and unknown costs are handled without silently inventing balances',()=>{
 const m={carry:0,reserve:10,income:[{planned:100,actual:100}],lines:[{planned:60,actual:65,paid:true},{planned:20,actual:0,paid:true},{planned:null,actual:null,paid:false}],extras:[]};const s=f.budgetStats(m);a.equal(s.recorded,3500);a.equal(s.projected,null);a.equal(s.expected,null);a.equal(s.overspent.length,1);a.equal(s.spendable,null);m.lines[2].actual=5;m.lines[2].paid=true;a.equal(f.budgetStats(m).projected,3000);
});
test('due dates clamp to last day of month, overdue only when unpaid',()=>{
 a.equal(f.monthDue('2027-02',31),'2027-02-28');a.equal(f.monthDue('2028-02',31),'2028-02-29');a.equal(f.monthDue('2028-02',0),'');
 const m={carry:0,income:[],lines:[{planned:1,due:'2027-01-01',paid:false},{planned:1,actual:1,due:'2027-01-01',paid:true}],extras:[]};a.equal(f.budgetStats(m,'2027-01-02').overdue.length,1);
});
