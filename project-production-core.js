/* Amounts are integer cents, never floating-point ledger arithmetic. */
((root,factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseProductionCore=api;})(globalThis,()=>{
  'use strict';
  const stages=Object.freeze({inquiry:'Inquiry',quoted:'Quote prepared',deposit_pending:'Deposit pending',booked:'Booked',captured:'Session complete',editing:'Editing',review:'Client review',ready:'Ready for delivery',delivered:'Delivered',cancelled:'Cancelled'});
  const methods=Object.freeze({cash:'Cash',check:'Check',cash_app:'Cash App',paypal:'PayPal',zelle:'Zelle',chime:'Chime',onepay:'OnePay',card:'Card',other:'Other'});
  const paymentMethods=Object.freeze(Object.fromEntries(Object.entries(methods).filter(([key])=>key!=='card')));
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
    if(method==='zelle'&&/^https:\/\/enroll[.]zellepay[.]com\/qr-codes\/?[?]data=[A-Za-z0-9%+_~.=-]+$/.test(v))return v;
    throw Error('Use an official Cash App, PayPal or bank-issued Zelle QR link for the selected method. Other methods use payment instructions.');
  }
  function normalizePaymentOptions(input,primary=null){
    if(!Array.isArray(input)||input.length>7)throw Error('Choose up to seven additional payment methods.');
    const used=new Set(primary?[primary]:[]);
    return input.map(item=>{
      const method=item?.method;
      if(!Object.hasOwn(paymentMethods,method)||used.has(method))throw Error('Choose a different payment method for each option.');
      used.add(method);
      const url=paymentLink(method,item.url),note=String(item.note??'').trim()||null;
      if(note&&note.length>500)throw Error('Keep each payment instruction under 500 characters.');
      if(!url&&!note)throw Error('Add a supported payment link or recipient instructions for '+paymentMethods[method]+'.');
      return {method,url,note};
    });
  }
  function paymentOptions(plan){
    const options=[],used=new Set();
    const add=(method,url,note)=>{
      if(!Object.hasOwn(paymentMethods,method)||used.has(method))return;
      used.add(method);
      let validated=null;try{validated=paymentLink(method,url);}catch{/* Do not render invalid legacy links. */}
      const instructions=typeof note==='string'&&note.trim()?note.trim():null;
      if(validated||instructions||method===plan.payment_method)options.push({method,url:validated,note:instructions});
    };
    if(plan.payment_method)add(plan.payment_method,plan.payment_url,plan.payment_note);
    for(const item of Array.isArray(plan.payment_options)?plan.payment_options:[])add(item?.method,item?.url,item?.note);
    return options;
  }
  function paymentAction(plan,records){
    const balance=summarize(plan,records).remaining;
    if(plan.stage==='cancelled')return {available:false,reason:'Project cancelled. Contact the studio about any remaining arrangements.'};
    if(balance===null)return {available:false,reason:'Payment options will be available once the studio sets your quote.'};
    if(balance===0)return {available:false,reason:'No remaining balance is recorded.'};
    return {available:true,reason:null};
  }
  const draftInvoice=(project,plan,records)=>{
    if(!plan||plan.total_cents==null)throw Error('Save the agreed project total before preparing an invoice.');
    const values=summarize(plan,records);
    return ['MONSE MEDIA • DRAFT INVOICE / BALANCE STATEMENT','Not a payment receipt or tax invoice; review before sending.',
      'Project reference: '+project.id,'Client: '+(project.name||project.email||'Client'),'Agreed quote: '+money(plan.total_cents),
      'Required deposit: '+money(plan.deposit_cents),'Net confirmed payments: '+money(values.paid),'Balance remaining: '+money(values.remaining),
      'Delivery estimate: '+(plan.delivery_due||'Not set'),
      ...paymentOptions(plan).map(p=>['Payment method: '+paymentMethods[p.method],p.url?'Payment link: '+p.url:'',p.note?'Instructions: '+p.note:''].filter(Boolean).join('\n')),
      !plan.payment_method&&plan.payment_note?'Payment instructions: '+plan.payment_note:'',
      'Prepared for studio review.'].filter(Boolean).join('\n\n');
  };
  return Object.freeze({stages,methods,paymentMethods,parseCents,money,dollars,summarize,paymentLink,normalizePaymentOptions,paymentOptions,paymentAction,draftInvoice});
});

