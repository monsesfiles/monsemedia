/* Session-only planning utilities. No billing, contracts, storage or automated communications. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MonsePlanning=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const cents=n=>Math.round(Number(n)*100);
  function quote(price,rate,fixed,privacy,paid=0){
    const base=cents(price),received=cents(paid);
    if(!Number.isSafeInteger(base)||base<0||!Number.isSafeInteger(received)||received<0)throw Error('Enter valid non-negative amounts.');
    const total=base+(privacy?2000:0);
    const deposit=fixed===''?Math.round(total*Number(rate)/100):cents(fixed);
    if(!Number.isSafeInteger(deposit)||deposit<0||deposit>total||received>total)throw Error('Deposit and payments must be between zero and the total.');
    return {total:total/100,deposit:deposit/100,balance:(total-received)/100,afterDeposit:(total-deposit)/100};
  }
  function grade(current,weight,target){
    const values=[current,weight,target].map(Number);
    if(values.some(v=>!Number.isFinite(v)||v<0||v>100)||values[1]===0)throw Error('Enter percentages from 0–100; assignment weight must be positive.');
    const [g,w,t]=values;return (t-g*(1-w/100))/(w/100);
  }
  function budget(income,bills,savings,debts){
    const amounts=[income,bills,savings,debts].map(cents);
    if(amounts.some(v=>!Number.isSafeInteger(v)||v<0))throw Error('Enter valid non-negative amounts.');
    return (amounts[0]-amounts.slice(1).reduce((a,b)=>a+b,0))/100;
  }
  function clothing(high,low,wind, sweater=60,jacket=45){
    const temps=[high,low].filter(v=>typeof v==='number'&&Number.isFinite(v));
    if(!temps.length)return 'Temperature unavailable; check the forecast before leaving.';
    const cold=Math.min(...temps),speed=Math.max(0,...(String(wind||'').match(/\d+/g)||[]).map(Number));
    if(cold<jacket||cold<50&&speed>=20)return 'Jacket recommended; temperatures or wind may feel cold.';
    if(cold<sweater||speed>=20&&cold<65)return 'Sweater or light layer recommended.';
    return 'A sweater is optional based on the available forecast.';
  }
  return Object.freeze({quote,grade,budget,clothing});
});
