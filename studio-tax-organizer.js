/* Tax preparation metadata only. No tax forms or identity numbers stored. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),core=window.MonseFinanceCore;
  const items=[['employment','Employment documents (W-2, if applicable)'],['income','Business income records and payment statements'],['expenses','Business expense receipts and statements'],['education','Education-related records, if applicable'],['mileage','Business travel / mileage records, if applicable'],['prior','Prior-year return and relevant correspondence'],['review','Review classifications and records with your tax preparer']];
  const statuses=[['pending','To review'],['ready','Document located'],['na','Not applicable']];
  const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
  const nowYear=()=>Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric'}).format(new Date()));
  const csv=v=>'"'+String(v??'').replace(/^[\s]*[=+@\-]/,m=>"'"+m).replace(/"/g,'""')+'"';
  window.MonseTaxOrganizer=Object.freeze({mount({getPlan,onEdit}){
    const year=$('financeTaxYear'),list=$('financeTaxChecklist'),notice=$('financeTaxStatus'),exportButton=$('financeTaxExport');if(!year||!list||!notice||!exportButton||!core)return null;
    function render(){
      const plan=getPlan();list.replaceChildren();notice.textContent='';if(!plan)return;
      const value=year.value,record=plan.taxPrep?.[value]||{};
      for(const [key,label] of items){
        const row=el('label',label),select=el('select');for(const [v,t] of statuses){const o=el('option',t);o.value=v;select.append(o);}
        select.value=statuses.some(([v])=>v===record[key])?record[key]:'pending';
        select.addEventListener('change',()=>{if(getPlan()!==plan||year.value!==value)return;plan.taxPrep=plan.taxPrep&&typeof plan.taxPrep==='object'?plan.taxPrep:{};plan.taxPrep[value]={...(plan.taxPrep[value]||{}),[key]:select.value};onEdit();summary();});
        row.append(select);list.append(row);
      }
      summary();
    }
    function summary(){const record=getPlan()?.taxPrep?.[year.value]||{};const done=items.filter(([k])=>['ready','na'].includes(record[k])).length;notice.textContent=done+' of '+items.length+' items reviewed. Document readiness is self-reported; it does not determine tax eligibility.';}
    function load(){const saved=year.value,now=nowYear();year.replaceChildren();for(let y=now;y>=now-6;y--){const o=el('option',String(y));o.value=String(y);year.append(o);}if([...year.options].some(o=>o.value===saved))year.value=saved;render();}
    function clear(){list.replaceChildren();year.replaceChildren();notice.textContent='';}
    function report(){
      const plan=getPlan();if(!plan)return;const y=year.value,rows=[['Ledger month','Type','Date','Description','Category','Recorded amount USD','Notes']];
      for(const p of plan.budgetMonths||[]){if(!p.month.startsWith(y+'-'))continue;
        for(const r of p.income||[])if(r.scope==='Business'&&core.known(r.actual))rows.push([p.month,'Income',r.date,r.name,'Income',r.actual,'Owner-recorded; review']);
        for(const r of p.lines||[])if(r.scope==='Business'&&core.known(r.actual))rows.push([p.month,'Planned payment',r.date,r.name,r.category,r.actual,'Owner-recorded; review']);
        for(const r of p.extras||[])if(r.scope==='Business'&&core.known(r.amount))rows.push([p.month,'Other spending',r.date,r.name,r.category,r.amount,'Owner-recorded; review']);
      }
      if(rows.length===1){notice.textContent='No recorded business entries exist for this year. Use your monthly ledger to add and classify transactions.';return;}
      const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),link=el('a');link.href=url;link.download='monse-business-review-'+y+'.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notice.textContent='Export prepared. Review duplicates, transaction dates, business purpose and classifications with your preparer; this is not a tax return.';
    }
    year.addEventListener('change',render);exportButton.addEventListener('click',report);return {load,clear};
  }});
})();
