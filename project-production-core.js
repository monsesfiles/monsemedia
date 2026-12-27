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
  function paymentLink(method,input){
    const v=String(input??'').trim();
    if(!v)return null;
    if(v.length>500)throw Error('Payment link is too long.');
    if(method==='cash_app'&&/^https:\/\/cash[.]app\/[$][A-Za-z0-9_]+\/?$/.test(v))return v;
    if(method==='paypal'&&/^https:\/\/(paypal[.]me|www[.]paypal[.]com|paypal[.]com)\/[A-Za-z0-9/_-]+\/?$/.test(v))return v;
    throw Error('Use an official Cash App or PayPal link for that selected method. For other methods, use verified arrangements in the instructions.');
  }
  const draftInvoice=(project,plan,records)=>{
    if(!plan||plan.total_cents==null)throw Error('Save the agreed project total before preparing an invoice.');
    const values=summarize(plan,records);
    return ['MONSE MEDIA • DRAFT INVOICE / BALANCE STATEMENT','Not a payment receipt or tax invoice; review before sending.',
      'Project reference: '+project.id,'Client: '+(project.name||project.email||'Client'),'Agreed quote: '+money(plan.total_cents),
      'Required deposit: '+money(plan.deposit_cents),'Net confirmed payments: '+money(values.paid),'Balance remaining: '+money(values.remaining),
      'Delivery estimate: '+(plan.delivery_due||'Not set'),'Payment method: '+(methods[plan.payment_method]||'Arrange with Monse Media'),
      plan.payment_url?'Payment link: '+paymentLink(plan.payment_method,plan.payment_url):'',plan.payment_note?'Instructions: '+plan.payment_note:'',
      'Prepared for studio review.'].filter(Boolean).join('\n\n');
  };
  return Object.freeze({stages,methods,parseCents,money,dollars,summarize,paymentLink,draftInvoice});
});
