/* Read-only paycheck view of an existing manual budget month. All output amounts are cents. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseFinancePaycheckSummary=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const cents=value=>{
  if(typeof value!=='number'&&(typeof value!=='string'||!value.trim()))return null;
  const number=Number(value),rounded=Math.round(number*100);
  return Number.isFinite(number)&&number>=0&&Number.isSafeInteger(rounded)?rounded:null;
 };
 const dateOK=value=>{
  if(typeof value!=='string'||!/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(value))return false;
  const date=new Date(value+'T00:00:00Z');return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;
 };
 const assignName={'1':'first paycheck','2':'second paycheck'};
 function summarize(period,{today='',check=''}={}){
  const id=check===1||check==='1'?'1':check===2||check==='2'?'2':'';
  const month=typeof period?.month==='string'&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(period.month)?period.month:null;
  const result={available:false,month,check:id||null,plannedIncome:null,recordedIncome:null,plannedPayments:null,
   plannedRemaining:null,recordedPayments:null,expectedLeft:null,projectedLeft:null,recordedLeft:null,upcoming:[],needsReview:[]};
  if(!id||!month||!Array.isArray(period.lines))return result;
  result.available=true;
  // Imported rows are editable and have no stable paycheck IDs. Never infer by position.
  const incomes=Array.isArray(period.income)?period.income.filter(row=>row?.scope!=='Business'&&typeof row?.name==='string'&&row.name.trim().toLowerCase()===assignName[id]):[];
  if(incomes.length===1){result.plannedIncome=cents(incomes[0].planned);result.recordedIncome=cents(incomes[0].actual);}
  let plannedTotal=0,actualTotal=0,pendingTotal=0,unknownPlan=false,unknownActual=false,unknownPending=false;
  const validToday=dateOK(today)?today:'';
  period.lines.forEach((row,index)=>{
   if(!row||row.scope==='Business'||!(row.check===id||row.check===Number(id)))return;
   const name=typeof row.name==='string'&&row.name.trim()?row.name.trim().slice(0,160):'Unnamed expense';
   const planned=cents(row.planned),actual=cents(row.actual),complete=row.paid===true,due=dateOK(row.due)?row.due:null;
   const actualEntered=row.actual!==undefined&&row.actual!==null&&row.actual!=='';
   const actualUnknown=actual===null&&(complete||actualEntered);
   const pending=complete?0:planned===null||actualUnknown?null:Math.max(0,planned-(actual??0));
   const review=kind=>result.needsReview.push({index,name,kind});
   if(planned===null)unknownPlan=true;else plannedTotal+=planned;
   if(actualUnknown)unknownActual=true;else actualTotal+=actual??0;
   if(pending===null)unknownPending=true;else pendingTotal+=pending;
   if(planned===null||actualUnknown)review('unknown-amount');
   if(!complete&&pending!==0&&!due)review('missing-due');
   if(planned!==null&&actual!==null&&actual>planned)review('over-budget');
   if(!complete&&pending!==0&&due)result.upcoming.push({index,name,due,remaining:pending,overdue:!!validToday&&due<validToday});
  });
  result.upcoming.sort((a,b)=>a.due.localeCompare(b.due)||a.index-b.index);
  result.plannedPayments=unknownPlan||!Number.isSafeInteger(plannedTotal)?null:plannedTotal;
  result.recordedPayments=unknownActual||!Number.isSafeInteger(actualTotal)?null:actualTotal;
  result.plannedRemaining=unknownPending||!Number.isSafeInteger(pendingTotal)?null:pendingTotal;
  const net=(income,...expenses)=>{
   if(income===null||expenses.some(value=>value===null))return null;
   const left=income-expenses.reduce((sum,value)=>sum+value,0);
   return Number.isSafeInteger(left)?left:null;
  };
  // Assigned items only: no carry, reserve, extras or other paycheck cash.
  result.expectedLeft=net(result.plannedIncome,result.plannedPayments);
  result.recordedLeft=net(result.recordedIncome,result.recordedPayments);
  result.projectedLeft=net(result.recordedIncome??result.plannedIncome,result.recordedPayments,result.plannedRemaining);
  return result;
 }
 return Object.freeze({summarize});
});
