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
