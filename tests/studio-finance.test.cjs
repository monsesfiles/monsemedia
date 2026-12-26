const {test}=require('node:test'),a=require('node:assert/strict'),f=require('../studio-finance-core.js');
const example={income:[500,600],bills:[{name:'Example rent',amount:301.01,check:'split'},{name:'Example utility',amount:80,check:'2'}],debts:[{name:'Example account',balance:350}],goals:[{name:'Example goal',target:1000,monthly:50}],extraDebt:45,extraDebtCheck:'2'};
test('split odd cents conserves exact monthly total',()=>{let s=f.summarize(example);a.deepEqual(s.checks,[15050,23051]);a.equal(s.monthly,38101);});
test('extra debt and savings allocations come from selected paycheck',()=>{let s=f.summarize(example);a.deepEqual(s.allocations,[15050,32551]);a.deepEqual(s.remaining,[34950,27449]);});
test('unknown income stays unknown rather than zero',()=>{a.equal(f.summarize({...example,income:[null,600]}).remaining[0],null);});
test('deficit and missing income are explicitly identified',()=>{let r=f.recommendations({...example,income:[50,null]}).join(' ');a.match(r,/short by/);a.match(r,/expected net amount/);});
test('debt answer derives from saved figures and labels them reported',()=>{const t=f.answer(example,'How much debt do I owe?');a.match(t,/350\.00/);a.match(t,/not live bank balances/);});
test('finance intent matches common questions without AI',()=>{a.equal(f.matches('How much do I owe?'),true);a.equal(f.matches('Make this header smaller'),false);});
test('signed-out or unloaded plan never returns private detail',()=>{a.match(f.answer(null,'my debt'),/cannot read/);});
