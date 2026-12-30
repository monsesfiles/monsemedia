/* Tax preparation metadata and a planning estimate. No tax forms or identity numbers stored. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),core=window.MonseFinanceCore;
  const items=[['employment','Employment documents (W-2, if applicable)'],['income','Business income records and payment statements'],['expenses','Business expense receipts and statements'],['education','Education-related records, if applicable'],['mileage','Business travel / mileage records, if applicable'],['prior','Prior-year return and relevant correspondence'],['review','Review classifications and records with your tax preparer']];
  const statuses=[['pending','To review'],['ready','Document located'],['na','Not applicable']];
  const filing=[['single','Single'],['mfj','Married filing jointly'],['hoh','Head of household']];
  const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
  const usd=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
  const chicago=o=>Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',...o}).format(new Date()));
  const nowYear=()=>chicago({year:'numeric'});
  const todayIso=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  const csv=v=>'"'+String(v??'').replace(/^[\s]*[=+@\-]/,m=>"'"+m).replace(/"/g,'""')+'"';
  const amount=v=>v===''||v===null||v===undefined?null:Math.max(0,Number(v));
  let coreLoad=null;
  function loadTaxCore(){
    if(window.MonseTaxCore)return Promise.resolve(window.MonseTaxCore);
    coreLoad=coreLoad||new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='studio-tax-core.js?v=20261230-ytd';s.onload=()=>resolve(window.MonseTaxCore);s.onerror=()=>{coreLoad=null;reject(new Error('Tax estimate module could not load.'));};document.head.append(s);});
    return coreLoad;
  }
  window.MonseTaxOrganizer=Object.freeze({mount({getPlan,onEdit}){
    const year=$('financeTaxYear'),list=$('financeTaxChecklist'),notice=$('financeTaxStatus'),exportButton=$('financeTaxExport');if(!year||!list||!notice||!exportButton||!core)return null;
    const panel=el('section');panel.id='financeTaxEstimate';panel.className='finance-ledger-group';list.before(panel);
    let token=0, refreshAmounts=null;
    function render(){
      const plan=getPlan();list.replaceChildren();notice.textContent='';if(!plan)return;
      const value=year.value,record=plan.taxPrep?.[value]||{};
      for(const [key,label] of items){
        const row=el('label',label),select=el('select');for(const [v,t] of statuses){const o=el('option',t);o.value=v;select.append(o);}
        select.value=statuses.some(([v])=>v===record[key])?record[key]:'pending';
        select.addEventListener('change',()=>{if(getPlan()!==plan||year.value!==value)return;plan.taxPrep=plan.taxPrep&&typeof plan.taxPrep==='object'?plan.taxPrep:{};plan.taxPrep[value]={...(plan.taxPrep[value]||{}),[key]:select.value};onEdit();summary();});
        row.append(select);list.append(row);
      }
      summary();renderEstimate();
    }
    function summary(){const record=getPlan()?.taxPrep?.[year.value]||{};const done=items.filter(([k])=>['ready','na'].includes(record[k])).length;notice.textContent=done+' of '+items.length+' items reviewed. Document readiness is self-reported; it does not determine tax eligibility.';}
    function settings(plan){
      const t=plan.taxEstimate=plan.taxEstimate&&typeof plan.taxEstimate==='object'?plan.taxEstimate:{};
      t.status=filing.some(([v])=>v===t.status)?t.status:'single';
      for(const k of ['w2','paid','std','noWages'])t[k]=t[k]&&typeof t[k]==='object'&&!Array.isArray(t[k])?t[k]:{};
      return t;
    }
    function renderEstimate(){
      const plan=getPlan(),run=++token;refreshAmounts=null;panel.replaceChildren();if(!plan)return;
      const tax=window.MonseTaxCore;
      if(!tax){panel.append(el('p','Loading tax estimate\u2026'));loadTaxCore().then(()=>{if(run===token)renderEstimate();}).catch(e=>{if(run===token){panel.replaceChildren(el('p',e.message));}});return;}
      const y=Number(year.value),key=String(y),t=settings(plan);
      const headline=el('div');headline.className='finance-paycheck-metrics';headline.setAttribute('aria-live','polite');
      panel.append(el('h4','Business taxes so far'),headline);
      const field=(label,value,type,fn,options)=>{
        const l=el('label',label),i=el(options?'select':'input');
        if(options){for(const [v,text] of options){const o=el('option',text);o.value=v;i.append(o);}}
        else{i.type=type;if(type==='number'){i.min='0';i.max='99999999';i.step='.01';i.placeholder='0.00';}else i.maxLength=80;}
        i.value=value??'';i.addEventListener('change',()=>{if(getPlan()!==plan||year.value!==key)return;fn(i.value);onEdit();calc();});l.append(i);return l;
      };
      const intro=el('p','Federal planning estimate for sole-proprietor business income, not a bill or payment recommendation. It uses dated, actual ledger entries marked Business. Review deductions and any business activity not logged here.');intro.className='finance-ledger-muted';panel.append(intro);
      const reference=el('a','IRS: Check estimated tax requirements and dates');reference.href='https://www.irs.gov/forms-pubs/about-form-1040-es';panel.append(reference);
      if(y!==tax.params.year){
        const net=tax.businessYtd(plan,y,todayIso());
        headline.textContent='Recorded net: '+usd(net.value)+'. Tax rates for '+y+' aren’t loaded. This planner currently estimates '+tax.params.year+' only.';
        return;
      }
      const inputs=el('details');inputs.open=false;inputs.append(el('summary','Update filing assumptions, W-2 totals and payments'));panel.append(inputs);
      const top=el('div');top.className='finance-ledger-fields';
      top.append(field('Filing status',t.status,'text',v=>t.status=v,filing),field('Standard deduction override ($, optional)',t.std[key],'number',v=>{const n=amount(v);if(n===null)delete t.std[key];else t.std[key]=n;}),field('Estimated payments already made for '+y+' ($)',t.paid[key],'number',v=>{const n=amount(v);if(n===null)delete t.paid[key];else t.paid[key]=n;}));
      inputs.append(top);
      const w2=el('div');const head=el('h4','W-2 jobs for '+y);inputs.append(head);
      const rows=Array.isArray(t.w2[key])?t.w2[key]:(t.w2[key]=[]);
      for(const job of rows){
        const row=el('div');row.className='finance-ledger-fields';
        const rm=el('button','Remove');rm.type='button';rm.className='finance-action';rm.addEventListener('click',()=>{if(!window.confirm('Remove this W-2 entry?'))return;t.w2[key]=rows.filter(x=>x!==job);onEdit();renderEstimate();});
        row.append(field('Employer (label only)',job.employer,'text',v=>job.employer=v.slice(0,80)),field('W-2 wages, box 1 ($)',job.wages,'number',v=>job.wages=amount(v)),field('Federal tax withheld, box 2 ($)',job.withheld,'number',v=>job.withheld=amount(v)),rm);
        w2.append(row);
      }
      const add=el('button','+ Add W-2');add.type='button';add.className='finance-action';add.addEventListener('click',()=>{if(rows.length>=10){notice.textContent='Maximum 10 W-2 entries per year.';return;}rows.push({employer:'',wages:null,withheld:null});onEdit();renderEstimate();});
      const noWages=el('label','No W-2 wages for this tax year '),noWagesBox=el('input');
      noWagesBox.type='checkbox';noWagesBox.checked=t.noWages[key]===true;
      noWagesBox.addEventListener('change',()=>{if(getPlan()!==plan||year.value!==key)return;
        if(noWagesBox.checked)t.noWages[key]=true;else delete t.noWages[key];
        onEdit();calc();
      });
      noWages.append(noWagesBox);inputs.append(w2,add,noWages);
      const out=el('div');out.setAttribute('aria-live','polite');panel.append(out);
      function line(label,value,strong){const p=el('p');p.className='finance-ledger-muted';p.textContent=label+': '+value;if(strong)p.style.fontWeight='600';out.append(p);}
      function calc(){
        out.replaceChildren();headline.replaceChildren();
        const net=tax.businessYtd(plan,y,todayIso()),over=t.std[key],paid=Number(t.paid[key])||0;
        function metric(label,value,first=false){
          const card=el('div');card.className='finance-ledger-metric';card.append(el('span',label),el('strong',value));if(first)headline.prepend(card);else headline.append(card);
        }
        metric('Business income received',net.entries?usd(net.income):'—');
        metric('Recorded business expenses',net.entries?usd(net.expenses):'—');
        metric('Recorded net',net.entries?usd(net.value):'—');
        const base={status:t.status,w2:rows,stdOverride:over===undefined?null:over};
        const ytd=tax.estimate({...base,businessNet:net.value});
        const haveWages=rows.some(j=>j?.wages!==null&&j?.wages!==undefined&&j?.wages!=='');
        const hasIncomeAssumption=haveWages||t.noWages[key]===true;
        if(net.entries){
          if(net.value>0){
            metric(hasIncomeAssumption?'Est. federal tax from business':'Est. self-employment tax',usd(hasIncomeAssumption?Math.max(0,ytd.addedByBusiness):ytd.seTax),true);
            line('Self-employment tax estimate',usd(ytd.seTax));
            if(hasIncomeAssumption){
              line('Federal income tax added by business',usd(ytd.addedByBusiness-ytd.seTax-ytd.addlMedicare+tax.estimate(base).addlMedicare));
              line('Filing status used',filing.find(([k])=>k===t.status)?.[1]||'Single');
              line('Estimated federal balance on entered amounts, including wages',usd(Math.max(0,ytd.total-ytd.withheld-paid)));
            }else{
              line('Why only self-employment tax','Enter W-2 wages or confirm you had none. This estimate doesn’t include federal income tax from the business, and assumes no wages used the Social Security limit.');
            }
          }else{
            metric('Est. tax from positive business profit','No positive profit recorded',true);
          }
          line('Counted through',net.through+' · '+net.entries+' recorded business entr'+(net.entries===1?'y':'ies'));
        }else{
          metric('Estimated business tax','Not enough records',true);
          line('Start here','In This Paycheck → Full monthly budget, add actual income and expenses with a date and mark them Business. An empty ledger does not mean zero tax.');
        }
        if(net.undated)line('Needs a date',net.undated+' recorded business entr'+(net.undated===1?'y isn’t':'ies aren’t')+' included');
        if(net.future)line('Future dates',net.future+' business entr'+(net.future===1?'y isn’t':'ies aren’t')+' included yet');
        if(net.excluded)line('Excluded from spending',net.excluded+' entr'+(net.excluded===1?'y tagged':'ies tagged')+' savings, debt, transfer or tax');
        if(paid>0)line('Federal estimated payments you logged',usd(paid)+' (not deducted from the business-only estimate)');
        line('What this leaves out','Credits, qualified business income deduction, other income and any state or sales taxes. If payroll tax wages differ from W-2 box 1, the self-employment figure can differ.');
      }
      refreshAmounts=calc;calc();
    }
    function load(){const saved=year.value,now=nowYear();year.replaceChildren();for(let y=now;y>=now-6;y--){const o=el('option',String(y));o.value=String(y);year.append(o);}if([...year.options].some(o=>o.value===saved))year.value=saved;else year.value=String(Math.min(now,2026));render();}
    function clear(){token++;refreshAmounts=null;list.replaceChildren();panel.replaceChildren();year.replaceChildren();notice.textContent='';}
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
    window.addEventListener('monse-finance-briefing-change',()=>refreshAmounts?.());
    year.addEventListener('change',render);exportButton.addEventListener('click',report);return {load,clear};
  }});
})();
