/* Planning estimate only. Local arithmetic: no network requests, no stored identity numbers. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseTaxCore=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  // 2026 federal figures (IRS Rev. Proc. 2025-32; SS wage base per IRS). Update yearly.
  const params={year:2026,ssWageBase:184500,ssRate:.124,medRate:.029,addlMedRate:.009,seFactor:.9235,
    std:{single:16100,mfj:32200,hoh:24150},
    addlThreshold:{single:200000,mfj:250000,hoh:200000},
    brackets:{
      single:[[12400,.10],[50400,.12],[105700,.22],[201775,.24],[256225,.32],[640600,.35],[Infinity,.37]],
      mfj:[[24800,.10],[100800,.12],[211400,.22],[403550,.24],[512450,.32],[768700,.35],[Infinity,.37]],
      hoh:[[17700,.10],[67450,.12],[105700,.22],[201750,.24],[256200,.32],[640600,.35],[Infinity,.37]]}};
  const num=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:0;};
  const r2=x=>Math.round((x+Number.EPSILON)*100)/100;
  const statusOf=s=>params.brackets[s]?s:'single';
  function bracketTax(taxable,status){
    let prev=0,tax=0;
    for(const [top,rate] of params.brackets[statusOf(status)]){
      if(taxable>prev)tax+=(Math.min(taxable,top)-prev)*rate;
      prev=top;if(taxable<=top)break;
    }
    return tax;
  }
  function compute({status,businessNet=0,w2=[],stdOverride=null}){
    status=statusOf(status);
    const wages=w2.reduce((s,x)=>s+num(x.wages),0),withheld=w2.reduce((s,x)=>s+num(x.withheld),0);
    const net=Number.isFinite(Number(businessNet))?Number(businessNet):0;
    const seBase=Math.max(0,net)*params.seFactor;
    const countsForSE=seBase>=400;
    const ss=countsForSE?params.ssRate*Math.max(0,Math.min(seBase,params.ssWageBase-wages)):0;
    const med=countsForSE?params.medRate*seBase:0;
    const seTax=ss+med;
    const addl=params.addlMedRate*Math.max(0,wages+(countsForSE?seBase:0)-params.addlThreshold[status]);
    const halfSE=seTax/2;
    const agi=wages+net-halfSE;
    const std=stdOverride!==null&&stdOverride!==undefined&&stdOverride!==''&&Number.isFinite(Number(stdOverride))&&Number(stdOverride)>=0?Number(stdOverride):params.std[status];
    const taxable=Math.max(0,agi-std);
    const incomeTax=bracketTax(taxable,status);
    const total=incomeTax+seTax+addl;
    return {status,wages,withheld,businessNet:net,seTax,addlMedicare:addl,halfSE,agi,std,taxable,incomeTax,total};
  }
  function estimate(input){
    const full=compute(input),wagesOnly=compute({...input,businessNet:0});
    const net=full.businessNet,added=full.total-wagesOnly.total;
    const out={...full,addedByBusiness:added,setAsidePct:net>0?added/net:0,balance:full.total-full.withheld};
    for(const k of Object.keys(out))if(typeof out[k]==='number')out[k]=r2(out[k]);
    out.setAsidePct=net>0?Math.round(added/net*1000)/1000:0;
    return out;
  }
  // Record dates, not the envelope's budget month, determine cash-basis YTD.
  function validDay(s){
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
  }
  function businessYtd(plan,year,asOf){
    const key=String(year),start=key+'-01-01',end=key+'-12-31';
    if(!validDay(asOf)||!validDay(start))throw new Error('Invalid tax year or cutoff');
    const through=asOf<end?asOf:end,months=new Set();
    let receipts=0,spending=0,undated=0,future=0,excluded=0,entries=0;
    for(const p of Array.isArray(plan?.budgetMonths)?plan.budgetMonths:[]){
      const collections=[['income','actual'],['lines','actual'],['extras','amount']];
      for(const [kind,field] of collections)for(const r of Array.isArray(p?.[kind])?p[kind]:[]){
        if(r?.scope!=='Business')continue;
        const value=r[field],n=Math.round(Number(value)*100);
        if(!((typeof value==='number'||typeof value==='string'&&value.trim()!=='')&&Number.isSafeInteger(n)&&n>=0))continue;
        if(!validDay(r.date)){if(String(p.month).startsWith(key+'-'))undated++;continue;}
        if(r.date<start||r.date>end)continue;
        if(r.date>through){future++;continue;}
        if(kind!=='income'&&/^(savings|debt|transfer|tax(?:es)?)$/i.test(String(r.category||'').trim())){excluded++;continue;}
        if(kind==='income')receipts+=n;else spending+=n;
        entries++;months.add(r.date.slice(0,7));
      }
    }
    return {income:receipts/100,expenses:spending/100,value:(receipts-spending)/100,
      months:months.size,entries,undated,future,excluded,through};
  }
  const annualize=(ytd,months)=>months>0&&months<12?ytd/months*12:ytd;
  function shiftWeekend(y,m,d){
    const dt=new Date(Date.UTC(y,m-1,d)),w=dt.getUTCDay();
    if(w===6)dt.setUTCDate(dt.getUTCDate()+2);else if(w===0)dt.setUTCDate(dt.getUTCDate()+1);
    return dt.toISOString().slice(0,10);
  }
  function deadlines(year){
    const y=Number(year);
    return [['Q1 (Jan–Mar)',y,4,15],['Q2 (Apr–May)',y,6,15],['Q3 (Jun–Aug)',y,9,15],['Q4 (Sep–Dec)',y+1,1,15]].map(([label,yy,m,d])=>({label,date:shiftWeekend(yy,m,d)}));
  }
  // Weekend shift only; federal holidays are not modeled.
  return Object.freeze({params,estimate,businessYtd,annualize,deadlines,bracketTax:(t,s)=>r2(bracketTax(t,s))});
});
