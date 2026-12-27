/* Amounts are integer cents, never floating-point ledger arithmetic. */
((root,factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseProductionCore=api;})(globalThis,()=>{
  'use strict';
  const stages=Object.freeze({inquiry:'Inquiry',quoted:'Quote prepared',deposit_pending:'Deposit pending',booked:'Booked',captured:'Session complete',editing:'Editing',review:'Client review',ready:'Ready for delivery',delivered:'Delivered',cancelled:'Cancelled'});
  const methods=Object.freeze({cash:'Cash',check:'Check',cash_app:'Cash App',paypal:'PayPal',zelle:'Zelle',chime:'Chime',onepay:'OnePay',card:'Card',other:'Other'});
  const parseCents=(input,optional=false)=>{
    const s=String(input??'').trim();
    if(optional&&!s)return null;
    if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(s))throw Error('Enter a valid dollar amount with up to two decimal places.');
    const [d,c='']=s.split('.');
    const n=Number(d)*100+Number(c.padEnd(2,'0'));
    if(!Number.isSafeInteger(n)||n>100000000)throw Error('Amount must be $1,000,000 or less.');
    return n;
  };
  const money=c=>c===null||c===undefined?'Not set':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
  const dollars=c=>c===null||c===undefined?'':(c/100).toFixed(2);
  const summarize=(plan,records)=>{
    const paid=records.filter(r=>!r.voided_at).reduce((net,r)=>net+(r.kind==='refund'?-1:1)*r.amount_cents,0);
    const remaining=plan.total_cents==null?null:Math.max(0,plan.total_cents-paid);
    const depositRemaining=plan.deposit_cents==null?null:Math.max(0,plan.deposit_cents-paid);
    const credit=plan.total_cents==null?0:Math.max(0,paid-plan.total_cents);
    return {paid,remaining,depositRemaining,credit};
  };
  return Object.freeze({stages,methods,parseCents,money,dollars,summarize});
});
