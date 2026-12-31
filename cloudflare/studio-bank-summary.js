/* Spending activity only. Never modifies the owner's budget or calculates spendable cash. */
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const categoryLabels={
 FOOD_AND_DRINK:'Food & drink',GENERAL_MERCHANDISE:'Shopping',TRANSPORTATION:'Transportation',
 RENT_AND_UTILITIES:'Rent & utilities',ENTERTAINMENT:'Entertainment',TRAVEL:'Travel',
 PERSONAL_CARE:'Personal care',MEDICAL:'Health',HOME_IMPROVEMENT:'Home',GENERAL_SERVICES:'Services',
 GOVERNMENT_AND_NON_PROFIT:'Government & donations',BANK_FEES:'Bank fees'
};
export function validateWindow(start,end,today){
 return [start,end,today].every(dateOK)&&start<=end&&end<=today&&Date.parse(end)-Date.parse(start)<=30*86400000&&Date.parse(today)-Date.parse(start)<=89*86400000;
}
export function spendingSummary(rows,start,end){
 const seen=new Set(),groups=new Map();
 const counts={posted:0,pending:0,transfers:0,inflows:0,otherCurrency:0,review:0,duplicates:0};
 let spendingCents=0;
 for(const row of rows){
  const t=row?.transaction;
  if(!t||!dateOK(t.date)||t.date<start||t.date>end)continue;
  if(typeof row.connection!=='string'||!row.connection||typeof t.transaction_id!=='string'||!t.transaction_id)throw Error('Missing transaction identity.');
  const key=JSON.stringify([row.connection,t.transaction_id]);
  if(seen.has(key)){counts.duplicates++;continue;}
  seen.add(key);
  if(t.pending===true){counts.pending++;continue;}
  if(t.pending!==false){counts.review++;continue;}
  if(t.iso_currency_code!=='USD'){counts.otherCurrency++;continue;}
  const amount=Math.round(t.amount*100);
  if(typeof t.amount!=='number'||!Number.isSafeInteger(amount)||Math.abs(amount)>100000000000){counts.review++;continue;}
  const cat=t.personal_finance_category?.primary,detail=t.personal_finance_category?.detailed;
  if(cat==='TRANSFER_IN'||cat==='TRANSFER_OUT'||detail==='LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'){counts.transfers++;continue;}
  if(amount<=0){counts.inflows++;continue;}
  if(cat==='LOAN_PAYMENTS'||cat==='INCOME'||!Object.hasOwn(categoryLabels,cat)){
   counts.review++;continue;
  }
  const label=detail==='FOOD_AND_DRINK_GROCERIES'?'Groceries':categoryLabels[cat];
  const group=groups.get(label)||{label,cents:0,count:0};
  group.cents+=amount;group.count++;groups.set(label,group);
  spendingCents+=amount;counts.posted++;
 }
 return {spendingCents,categories:[...groups.values()].sort((a,b)=>b.cents-a.cents||a.label.localeCompare(b.label)),counts};
}
