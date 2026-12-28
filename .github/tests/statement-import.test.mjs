import test from 'node:test';
import assert from 'node:assert/strict';
import I from '../../studio-statement-import.js';
test('quoted CSV, exact cents, dates, and month filtering',()=>{
 const r=I.parse('Date,Description,Amount\r\n12/03/2026,"Store, Inc.","-1,005.23"\r\n2026-12-04,Paycheck,1200.15\n2026-11-30,Other,-12.00\n2026-02-30,Invalid,5\n2026-12-20,Bad,1.234','2026-12');
 assert.deepEqual(r.items,[{date:'2026-12-03',name:'Store, Inc.',cents:100523,kind:'expense'},{date:'2026-12-04',name:'Paycheck',cents:120015,kind:'income'}]);
 assert.equal(r.invalid,2);assert.equal(r.otherMonth,1);
 assert.equal(I.parse('Date,Description,Amount\n2026-12-10,Receipt,20','2026-12','positive').items[0].kind,'expense');
});
test('rejects unsupported structure, invalid dates and malformed quoted CSV',()=>{
 assert.throws(()=>I.parse('Date,Account,Amount\n2026-12-10,x,5','2026-12'));
 assert.throws(()=>I.parse('Date,Description,Amount\n2026-12-10,"unclosed','2026-12'));
 assert.equal(I.date('2/29/2025'),null);assert.equal(I.amount('1e9'),null);
 assert.equal(I.amount('($12.45)'),-1245);
});

test('maps custom tab-separated receipt headers without guessing duplicate columns',()=>{
 const file='Posted Date\tMerchant\tTransaction Amount\tMemo\n2026-12-05\tPrinter\t-12.45\tphoto prints';
 const d=I.inspect(file);
 assert.deepEqual(d.headers,['Posted Date','Merchant','Transaction Amount','Memo']);
 assert.equal(d.suggestions.description,-1);
 const r=I.parse(file,'2026-12','negative',{columns:{date:0,description:1,amount:2}});
 assert.deepEqual(r.items,[{date:'2026-12-05',name:'Printer',cents:1245,kind:'expense'}]);
 assert.throws(()=>I.parse(file,'2026-12','negative',{columns:{date:0,description:1,amount:1}}),/different/);
});

test('explicit day-first and split debit/credit classification handle blanks and zero without inventing values',()=>{
 const file='Fecha;Descripción;Cargo;Abono\n03/12/2026;"Vendor; supplies";-25.05;0.00\n04/12/2026;Client;0;100.50\n05/12/2026;Both;1;2\n06/12/2026;Bad field;nope;2\n07/12/2026;Empty;;\n30/11/2026;Other month;5;\n31/02/2026;Impossible;5;';
 const d=I.inspect(file);
 assert.deepEqual(d.suggestions,{date:0,description:1,amount:-1,debit:2,credit:3});
 const r=I.parse(file,'2026-12','positive',{mode:'split',dateOrder:'dmy',columns:d.suggestions});
 assert.deepEqual(r.items,[{date:'2026-12-03',name:'Vendor; supplies',cents:2505,kind:'expense'},{date:'2026-12-04',name:'Client',cents:10050,kind:'income'}]);
 assert.equal(r.invalid,4);
 assert.equal(r.otherMonth,1);
 assert.equal(I.date('03/12/2026','mdy'),'2026-03-12');
});

test('accepts only mapped distinct indices, supported layouts, and reasonable file sizes',()=>{
 assert.throws(()=>I.parse('a,b,c\n1,2,3','2026-13'),/month/);
 assert.throws(()=>I.inspect('x'.repeat(500001)),/500 KB/);
 assert.throws(()=>I.inspect(Array.from({length:101},()=> 'x').join(',')),/100 columns/);
 assert.throws(()=>I.parse('a,b,c\n1,2,3','2026-12','negative',{mode:'unsupported'}),/layout/);
 assert.throws(()=>I.parse('a,b,c\n1,2,3','2026-12','negative',{columns:{date:8,description:1,amount:2}}),/column/);
});
