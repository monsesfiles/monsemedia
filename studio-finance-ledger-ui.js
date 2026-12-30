/* Owner-only monthly ledger. All data are passed to the existing private plan save path. */
(() => {
  'use strict';
  const core=window.MonseFinanceCore;
  if(!core)return;
  const $=id=>document.getElementById(id);
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  const categories=['Bills','Rent','Utilities','Subscriptions','Food','Transport','Insurance','Debt','Savings','Weekly allowance','Business','Large purchase','Moving','Other'];
  const scopes=['Personal','Business'];
  const fmt=v=>v===null?'Not known':core.money(v);
  const safeMoney=v=>v===''?null:Math.max(0,Number(v));
  const csvCell=v=>'"'+String(v??'').replace(/^[\s]*[=+@\-]/,m=>"'"+m).replace(/"/g,'""')+'"';
  window.MonseBudgetUI=Object.freeze({
    mount({getPlan,onEdit}){
      let month='',period=null;
      const root=$('financeLedger'),body=$('financeLedgerBody'),select=$('financeLedgerMonth'),picker=$('financeLedgerPicker'),notice=$('financeLedgerNotice');
      if(!root)return null;
      const setNotice=t=>notice.textContent=t;
      const setMonth=value=>{
        const target=getPlan()?.budgetMonths?.find(x=>x.month===value);
        if(!target)return;
        month=value;period=target;renderSelect();render();
      };
      const showMonthly=(index,type,kind)=>{
        $('financeMonthlyDetails').open=true;
        const card=Number.isInteger(index)?body.querySelector('[data-budget-kind="'+(type||'lines')+'"][data-budget-index="'+index+'"]'):null;
        const control=kind==='missing-due'?'input[type="date"]':kind==='unknown-amount'?'input[type="number"]':kind==='unassigned'?'select[data-budget-paycheck]':'input:not([type="checkbox"])';
        const target=card?.querySelector(control)||body.querySelector('[data-budget-group="'+type+'"] button')||$('financeLedgerMonth');
        target.focus();target.scrollIntoView?.({block:'nearest'});
      };
      const quick=window.MonseFinancePaycheckUI?.mount({
        getPeriod:()=>period,getMonths:()=>getPlan()?.budgetMonths||[],setMonth,today,showMonthly,
        openCurrent:()=>{picker.value=today().slice(0,7);newMonth();},
        onChange:()=>{render();changed();},
      });
      function changed(){onEdit();summary();quick?.render();}
      if(!quick&&$('financeMonthlyDetails'))$('financeMonthlyDetails').open=true;
      function button(text,fn,primary=false){const b=el('button','finance-action'+(primary?' finance-primary':''),text);b.type='button';b.addEventListener('click',fn);return b;}
      function field(label,value,type,fn,options){
        const l=el('label','',label),input=el(options?'select':'input');
        if(options){for(const [key,title] of options){const o=el('option','',title);o.value=key;input.append(o);}}
        else {input.type=type;if(type==='number'){input.min='0';input.max='9999999';input.step='.01';input.placeholder='Not entered';}else if(type==='text'){input.maxLength=120;}}
        input.value=value??'';input.addEventListener('change',()=>{fn(type==='number'?safeMoney(input.value):input.value);changed();});l.append(input);return l;
      }
      function options(list){return list.map(x=>[x,x]);}
      function renderSelect(){
        const p=getPlan();select.replaceChildren();const def=el('option','','Choose saved month');def.value='';select.append(def);
        for(const v of (p?.budgetMonths||[]).slice().sort((a,b)=>b.month.localeCompare(a.month))){const o=el('option','',v.month);o.value=v.month;select.append(o);}
        select.value=month;picker.value=today().slice(0,7);
      }
      function load(){
        const p=getPlan();if(!p)return clear();
        p.budgetMonths=Array.isArray(p.budgetMonths)?p.budgetMonths:[];
        const now=today().slice(0,7);
        month=p.budgetMonths.some(v=>v.month===month)?month:p.budgetMonths.some(v=>v.month===now)?now:p.budgetMonths.slice().sort((a,b)=>b.month.localeCompare(a.month))[0]?.month||'';
        period=p.budgetMonths.find(x=>x.month===month)||null;renderSelect();render();
      }
      function newMonth(){
        const p=getPlan();if(!p)return;
        const value=picker.value;
        if(!core.monthOK(value)){setNotice('Choose a month.');return;}
        if(p.budgetMonths.some(x=>x.month===value)){month=value;period=p.budgetMonths.find(x=>x.month===month);renderSelect();render();return;}
        period=core.createBudgetMonth(p,value);p.budgetMonths.push(period);month=value;renderSelect();render();changed();setNotice('Month created from your current plan. Review and save privately.');
      }
      function previous(){
        const p=getPlan(),prior=p?.budgetMonths.find(x=>x.month===core.previousMonth(month));
        if(!prior)return setNotice('No previous month recorded.');
        const s=core.budgetStats(prior,today());
        if(!s.allPaid||!s.allReceived||s.recorded===null||s.recorded<0)return setNotice('Complete previous month income and payments before rolling over a nonnegative balance. Enter a confirmed starting amount manually if needed.');
        if(!window.confirm('Use the previous recorded balance of '+fmt(s.recorded)+' as this month’s starting money? Confirm this matches your actual cash.'))return;
        period.carry=s.recorded/100;render();changed();
      }
      function report(){
        if(!period)return;
        const rows=[['Month','Type','Name','Category','Scope','Paycheck','Planned ($)','Actual ($)','Due date','Payment date','Complete']];
        period.income.forEach(r=>rows.push([month,'Income',r.name,'Income',r.scope,'',r.planned,r.actual,'',r.date,core.known(r.actual)?'Recorded':'Pending']));
        period.lines.forEach(r=>rows.push([month,'Planned expense',r.name,r.category,r.scope,r.check,r.planned,r.actual,r.due,r.date,r.paid?'Yes':'No']));
        period.extras.forEach(r=>rows.push([month,'Unplanned expense',r.name,r.category,r.scope,'','',r.amount,'',r.date,'Recorded']));
        const s=core.budgetStats(period,today());rows.push([month,'Summary','Recorded balance','','','','',s.recorded===null?'':s.recorded/100],[month,'Summary','Projected leftover','','','','',s.projected===null?'':s.projected/100]);
        const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
        const a=el('a');a.href=url;a.download='private-budget-'+month+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      function remove(items,item){if(!window.confirm('Remove this entry from the selected month?'))return;items.splice(items.indexOf(item),1);render();changed();}
      function row(items,item,kind){
        const card=el('article','finance-ledger-row'),head=el('div','finance-ledger-row-head');card.dataset.budgetKind=kind;card.dataset.budgetIndex=String(items.indexOf(item));
        const title=el('strong','',item.name||'New entry');head.append(title);
        if(kind==='lines'){
          const l=el('label','finance-ledger-paid'),c=el('input');c.type='checkbox';c.checked=item.paid===true;
          c.addEventListener('change',()=>{if(c.checked&&!core.known(item.actual)){if(!core.known(item.planned)){c.checked=false;setNotice('Enter the amount actually paid before marking complete.');return;}item.actual=item.planned;}item.paid=c.checked;if(c.checked&&!item.date)item.date=today();render();changed();});
          l.append(c,document.createTextNode('Paid / complete'));head.append(l);
        }
        card.append(head);
        const fields=el('div','finance-ledger-fields');
        fields.append(field('Description',item.name,'text',v=>{item.name=v;title.textContent=v||'New entry';}));
        if(kind!=='income')fields.append(field('Category',item.category||'Other','text',v=>item.category=v,options(categories)));
        fields.append(field('Personal / business',item.scope||'Personal','text',v=>item.scope=v,options(scopes)));
        if(kind==='lines'){
          fields.append(field('Paycheck',item.check||'','text',v=>item.check=v,[['1','First'],['2','Second'],['','Other']]),field('Budgeted ($)',item.planned,'number',v=>item.planned=v),field('Actually paid ($)',item.actual,'number',v=>{item.actual=v;if(v===null)item.paid=false;const check=card.querySelector('input[type=checkbox]');if(check)check.checked=item.paid===true;}),field('Due date',item.due,'date',v=>item.due=v),field('Last payment date',item.date,'date',v=>item.date=v));
        }else if(kind==='income')fields.append(field('Expected ($)',item.planned,'number',v=>item.planned=v),field('Received ($)',item.actual,'number',v=>item.actual=v),field('Received date',item.date,'date',v=>item.date=v));
        else fields.append(field('Amount spent ($)',item.amount,'number',v=>item.amount=v),field('Date',item.date,'date',v=>item.date=v));
        if(kind==='lines'){const checkSelect=[...fields.querySelectorAll('label')].find(l=>l.firstChild?.textContent==='Paycheck')?.querySelector('select');if(checkSelect)checkSelect.dataset.budgetPaycheck='';}
        card.append(fields,button('Remove entry',()=>remove(items,item)));return card;
      }
      function section(title,kind,items,addFn){
        const sec=el('section','finance-ledger-group');sec.dataset.budgetGroup=kind;const header=el('div','finance-ledger-group-head');header.append(el('h4','',title),button('+ Add',()=>{if(items.length>=80)return setNotice('Maximum 80 entries here. Export older months if your plan grows too large.');items.push(addFn());render();changed();}));sec.append(header);
        if(!items.length)sec.append(el('p','finance-ledger-muted','No entries yet.'));
        items.forEach(item=>sec.append(row(items,item,kind)));return sec;
      }
      function summary(){
        if(!period||!$('financeLedgerMetrics'))return;
        const s=core.budgetStats(period,today()),metrics=$('financeLedgerMetrics');metrics.replaceChildren();
        for(const [label,value] of [['Recorded balance',s.recorded],['Expected leftover',s.expected],['Projected leftover',s.projected],['Free to spend after bills & reserve',s.spendable],['Remaining planned payments',s.pending],['Unplanned spending',s.unexpected],['Actual income received',s.actualIncome],['Actual planned expenses paid',s.paid]]){
          const d=el('div','finance-ledger-metric');d.append(el('span','',label),el('strong',value!==null&&value<0?'finance-ledger-negative':'',fmt(value)));metrics.append(d);
        }
        $('financeLedgerProgress').textContent=s.completed+' of '+s.total+' planned payments marked complete';
        $('financeLedgerProgressBar').max=Math.max(s.total,1);$('financeLedgerProgressBar').value=s.completed;
        const warnings=[];if(s.unknownPlan||s.incompleteActual)warnings.push('Unknown amounts remain. Totals may be incomplete.');if(s.projected!==null&&s.projected<s.reserve)warnings.push('Projected leftover is below your reserve target by '+fmt(s.reserve-s.projected)+'.');
        if(s.overdue.length)warnings.push('Overdue: '+s.overdue.map(x=>x.name||'Unnamed').join(', '));if(s.overspent.length)warnings.push('Over budget: '+s.overspent.map(x=>x.name||'Unnamed').join(', '));
        $('financeLedgerWarnings').textContent=warnings.join(' • ')||'No overdue or over-budget entries based on the reported dates and amounts.';
        const breakdown=$('financeLedgerBreakdown');breakdown.replaceChildren();
        const total=Object.values(s.buckets).reduce((a,b)=>a+b,0);
        for(const [name,amount] of Object.entries(s.buckets).sort((a,b)=>b[1]-a[1])){const d=el('div','finance-ledger-category');d.append(el('span','',name+' · '+fmt(amount)));const bar=el('progress');bar.max=Math.max(total,1);bar.value=amount;d.append(bar);breakdown.append(d);}
        $('financeLedgerScopes').textContent='Personal outflow '+fmt(s.scopes.Personal)+' · Business outflow '+fmt(s.scopes.Business);
        const businessIncome=period.income.filter(x=>x.scope==='Business'&&core.known(x.actual)).reduce((n,x)=>n+core.cents(x.actual),0),businessExpense=s.scopes.Business||0;
        $('financeLedgerBusiness').textContent='Business ledger: recorded income '+fmt(businessIncome)+' · recorded expenses '+fmt(businessExpense)+' · recorded net '+fmt(businessIncome-businessExpense)+'. Verify and categorize all transactions; this is not taxable profit or a bank balance.';
        $('financeLedgerReview').textContent=core.budgetReview(period,today());
        const recentStart=new Date(today()+'T12:00:00Z');recentStart.setUTCDate(recentStart.getUTCDate()-6);
        const start=recentStart.toISOString().slice(0,10),end=today();
        const weekly=[...period.lines.map(x=>({...x,amount:x.actual})),...period.extras].filter(x=>x.date>=start&&x.date<=end).reduce((a,x)=>a+core.cents(x.amount),0);
        $('financeLedgerWeek').textContent='Past 7 days: '+fmt(weekly)+' recorded outflow in this month (by last payment / expense date).';
      }
      function statementPanel(){
        const api=window.MonseStatementImport;if(!api)return el('p','','Statement import is unavailable.');
        const target=period,section=el('details','finance-ledger-group');
        section.append(el('summary','','Review statement or receipt export'));
        section.append(el('p','finance-ledger-muted','Choose a CSV or TSV and review the column mapping. A signed Amount column or separate Debit and Credit columns are supported, in USD. Files stay on this device; nothing is added automatically. PDFs and receipt photos are not supported here.'));
        const select=(label,choices)=>{
          const input=el('select');
          for(const [v,title] of choices){const opt=el('option','',title);opt.value=v;input.append(opt);}
          const wrapper=el('label','',label);wrapper.append(input);return {input,wrapper};
        };
        const scopeControl=select('Personal / business',scopes.map(name=>[name,name])),scope=scopeControl.input;
        const signControl=select('Signed amount convention',[['negative','Negative amounts are expenses'],['positive','Positive amounts are expenses']]),sign=signControl.input;
        const format=select('Statement layout',[['signed','One signed Amount column'],['split','Separate Debit and Credit columns']]);
        const delim=select('Field separator',[['','Detect separator'],[',','Comma'],['\t','Tab'],[';','Semicolon']]);
        const order=select('Date order for slashes',[['mdy','Month / day / year'],['dmy','Day / month / year']]);
        const file=el('input');file.type='file';file.accept='.csv,.tsv,text/csv,text/tab-separated-values';const fileLabel=el('label','','Statement export file');fileLabel.append(file);
        const settings=el('div','finance-ledger-fields');settings.append(fileLabel,delim.wrapper,format.wrapper,order.wrapper,signControl.wrapper,scopeControl.wrapper);section.append(settings);
        const roles={date:'Date column',description:'Description column',amount:'Amount column',debit:'Debits / money out column',credit:'Credits / money in column'};
        const mapping=el('div','finance-ledger-fields'), columns={};
        for(const [key,label] of Object.entries(roles)){columns[key]=select(label,[]);mapping.append(columns[key].wrapper);}
        mapping.hidden=true;section.append(mapping);
        function showLayout(){
          const split=format.input.value==='split';
          signControl.wrapper.hidden=split;
          columns.amount.wrapper.hidden=split;
          columns.debit.wrapper.hidden=!split;
          columns.credit.wrapper.hidden=!split;
        }
        const status=el('p','finance-ledger-muted');status.setAttribute('role','status');const list=el('div','finance-ledger-group');let selected=[],version=0;
        function clearPreview(){version++;selected=[];list.replaceChildren();status.textContent='';apply.disabled=true;}
        const apply=button('Add checked entries to this month',()=>{
          const plan=getPlan();if(!plan||period!==target||section.isConnected===false)return;
          const checked=selected.filter(x=>x.check.checked).map(x=>x.record);if(!checked.length)return;
          const income=checked.filter(x=>x.kind==='income'),expenses=checked.filter(x=>x.kind==='expense');
          if(target.income.length+income.length>80||target.extras.length+expenses.length>80){status.textContent='This would exceed the 80-entry limit in one ledger section. Select fewer rows.';return;}
          if(!window.confirm('Add '+checked.length+' reviewed transactions as actual income or unplanned spending? Existing planned payments are not changed.'))return;
          income.forEach(x=>target.income.push({name:x.name,planned:null,actual:x.cents/100,date:x.date,scope:scope.value}));
          expenses.forEach(x=>target.extras.push({name:x.name,amount:x.cents/100,date:x.date,scope:scope.value,category:'Other'}));
          clearPreview();render();changed();setNotice(checked.length+' reviewed entries added. Check classification and save your private plan.');
        },true);apply.disabled=true;
        function existing(){
          const set=new Set();
          for(const x of [...target.lines.map(r=>({...r,amount:r.actual})),...target.extras])if(core.known(x.amount)&&x.date)set.add(api.key({kind:'expense',date:x.date,name:x.name||'',cents:core.cents(x.amount)}));
          for(const x of target.income)if(core.known(x.actual)&&x.date)set.add(api.key({kind:'income',date:x.date,name:x.name||'',cents:core.cents(x.actual)}));
          return set;
        }
        function preview(){
          if(!statement)return;
          clearPreview();
          if(!getPlan()||period!==target||section.isConnected===false)return;
          try{
            const result=api.parse(statement,target.month,sign.value,{
              mode:format.input.value,delimiter:delim.input.value,dateOrder:order.input.value,
              columns:Object.fromEntries(Object.entries(columns).map(([k,c])=>[k,c.input.value===''?-1:Number(c.input.value)]))
            });
            const seen=existing();for(const record of result.items){
              const duplicate=seen.has(api.key(record));seen.add(api.key(record));
              const row=el('label','finance-ledger-paid'),check=el('input');check.type='checkbox';check.disabled=duplicate;check.checked=false;
              check.addEventListener('change',()=>apply.disabled=!selected.some(x=>x.check.checked));
              row.append(check,document.createTextNode(record.date+' · '+record.name+' · '+(record.kind==='expense'?'Expense ':'Income ')+fmt(record.cents)+(duplicate?' · Possible duplicate (skipped)':'')));list.append(row);selected.push({record,check});
            }
            status.textContent=result.items.length+' matching rows; '+result.otherMonth+' outside this month; '+result.invalid+' invalid rows. Check only entries you want to add; review transfers and duplicates.';
          }catch(error){status.textContent=error.message||'Statement could not be read.';}
        }
        let statement='';
        async function loadStatement(){
          clearPreview();statement='';mapping.hidden=true;const run=version,chosen=file.files?.[0];
          if(!chosen)return;if(chosen.size>500000){status.textContent='Use a statement under 500 KB.';return;}
          try{
            const raw=await chosen.text();
            if(run!==version||!getPlan()||period!==target||section.isConnected===false)return;
            const {headers,suggestions}=api.inspect(raw,delim.input.value);
            for(const [key,c] of Object.entries(columns)){
              const first=el('option','','Select a column');first.value='';c.input.replaceChildren(first);
              headers.forEach((h,i)=>{const opt=el('option','',(i+1)+'. '+(h||'(blank heading)'));opt.value=String(i);c.input.append(opt);});
              c.input.value=suggestions[key]>=0?String(suggestions[key]):'';
            }
            format.input.value=suggestions.amount<0&&suggestions.debit>=0&&suggestions.credit>=0?'split':'signed';
            showLayout();mapping.hidden=false;statement=raw;preview();
          }catch(error){if(run===version)status.textContent=error.message||'Statement could not be read.';}
        }
        file.addEventListener('change',loadStatement);delim.input.addEventListener('change',loadStatement);
        format.input.addEventListener('change',()=>{showLayout();preview();});
        for(const c of [sign,order.input,...Object.values(columns).map(x=>x.input)])c.addEventListener('change',preview);
        showLayout();section.append(status,list,apply);return section;
      }
      function render(){
        body.replaceChildren();quick?.render();
        if(!period){body.append(el('p','finance-ledger-muted','Start a month to copy your expected paychecks and recurring expenses, then record actual payments.'));return;}
        const top=el('div','finance-ledger-fields');top.append(field('Starting cash / rollover ($)',period.carry,'number',v=>period.carry=v),field('Minimum money to keep ($)',period.reserve,'number',v=>period.reserve=v),button('Use previous month balance',previous),button('Download private CSV report',report));body.append(top,statementPanel());
        const metrics=el('div','finance-ledger-metrics');metrics.id='financeLedgerMetrics';body.append(metrics);
        const status=el('p','finance-ledger-muted');status.id='financeLedgerProgress';const bar=el('progress');bar.id='financeLedgerProgressBar';bar.max=1;const warnings=el('p','finance-ledger-warnings');warnings.id='financeLedgerWarnings';body.append(status,bar,warnings);
        body.append(section('Income received','income',period.income,()=>({name:'',planned:null,actual:null,date:'',scope:'Personal'})));
        body.append(section('Payment checklist','lines',period.lines,()=>core.budgetLine('',null,'','Other')));
        const weekly=button('+ Add a weekly allowance',()=>{if(period.lines.length>=80)return setNotice('Maximum 80 planned entries.');const x=core.budgetLine('Weekly allowance',null,'','Weekly allowance');period.lines.push(x);render();changed();});body.append(weekly);
        body.append(section('Unplanned spending','extras',period.extras,()=>({name:'',amount:null,category:'Other',scope:'Personal',date:today()})));
        const review=el('section','finance-ledger-group');review.append(el('h4','','Spending breakdown & Ash review'));const scopes=el('p','finance-ledger-muted');scopes.id='financeLedgerScopes';const breakdown=el('div','finance-ledger-breakdown');breakdown.id='financeLedgerBreakdown';const text=el('p','');text.id='financeLedgerReview';const week=el('p','finance-ledger-muted');week.id='financeLedgerWeek';const business=el('p','finance-ledger-muted');business.id='financeLedgerBusiness';review.append(scopes,business,breakdown,text,week);body.append(review);summary();
      }
      function clear(){month='';period=null;quick?.clear();select.replaceChildren();picker.value='';body.replaceChildren();setNotice('');}
      select.addEventListener('change',()=>{month=select.value;period=getPlan()?.budgetMonths.find(x=>x.month===month)||null;render();});$('financeLedgerCreate').addEventListener('click',newMonth);
      return {load,clear,summary};
    }
  });
})();
