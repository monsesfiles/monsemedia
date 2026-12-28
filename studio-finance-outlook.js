/* Private Studio outlook. Calculations only; persistence uses the existing owner-only plan. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseFinanceOutlook=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const limit=9999999;
  function amount(value){
    if((typeof value!=='number'&&typeof value!=='string')||String(value).trim()==='')return null;
    const n=Number(value);
    return Number.isFinite(n)&&n>=0&&n<=limit?Math.round(n*100):null;
  }
  const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  const validMonth=m=>typeof m==='string'&&/^[2-9]\d{3}-(0[1-9]|1[0-2])$/.test(m);
  function plusMonths(month,count){
    if(!validMonth(month)||!Number.isInteger(count)||count<0)return null;
    const [year,num]=month.split('-').map(Number),total=year*12+num-1+count;
    const result=Math.floor(total/12);
    return result>9999?null:result+'-'+String(total%12+1).padStart(2,'0');
  }
  function forecast(goal,month){
    const target=amount(goal?.target),saved=amount(goal?.saved),monthly=amount(goal?.monthly);
    if(target===null||target<=0||saved===null)return {state:'incomplete',target,saved,monthly};
    const remaining=Math.max(0,target-saved);
    if(remaining===0)return {state:'reached',target,saved,monthly,remaining,months:0,month:null};
    if(!monthly)return {state:'no-pace',target,saved,monthly,remaining};
    const months=Math.ceil(remaining/monthly);
    return {state:'projected',target,saved,monthly,remaining,months,month:plusMonths(month,months),outlook:[3,6,12].map(n=>saved+n*monthly)};
  }
  function snapshots(entries){
    const byMonth=new Map();
    for(const row of Array.isArray(entries)?entries:[]){
      const assets=amount(row?.assets),liabilities=amount(row?.liabilities);
      if(validMonth(row?.month)&&assets!==null&&liabilities!==null)byMonth.set(row.month,{month:row.month,assets:assets/100,liabilities:liabilities/100,net:assets-liabilities});
    }
    return [...byMonth.values()].sort((a,b)=>b.month.localeCompare(a.month)).slice(0,120);
  }
  function upsert(entries,month,assets,liabilities){
    const a=amount(assets),l=amount(liabilities);
    if(!validMonth(month)||a===null||l===null)throw Error('Enter a valid month and both amounts. Enter zero explicitly if it applies.');
    const rows=snapshots(entries);
    if(rows.length>=120&&!rows.some(x=>x.month===month))throw Error('120 snapshots are saved. Keep the existing history or remove a snapshot first.');
    return snapshots([{month,assets:a/100,liabilities:l/100},...rows.filter(x=>x.month!==month)]).map(({month,assets,liabilities})=>({month,assets,liabilities}));
  }
  function describe(result,es=false){
    const copy=(en,sp)=>es?sp:en;
    if(result.state==='incomplete')return copy('Enter a positive target and the amount saved. Enter zero if you have not started.','Ingresa una meta mayor a cero y cuánto has ahorrado. Usa cero si no has empezado.');
    if(result.state==='reached')return copy('Target reached based on the amount you entered.','Meta alcanzada según el monto registrado.');
    if(result.state==='no-pace')return money(result.remaining)+copy(' to go. Enter a positive monthly contribution for an estimate.',' por ahorrar. Ingresa un aporte mensual mayor a cero para ver una estimación.');
    return money(result.remaining)+copy(' to go · ',' por ahorrar · ')+result.months+copy(result.months===1?' month':' months',result.months===1?' mes':' meses')+
      (result.month?copy(' · around ',' · aproximadamente ')+result.month:'')+'.';
  }
  const isQuery=q=>/\b(?:net worth|net assets|patrimonio neto|savings projection|saving projection|savings forecast|savings timeline|proyecci[oó]n de ahorros)\b/i.test(q);
  function answer(plan,q,month){
    const es=/patrimonio neto|proyecci[oó]n de ahorros/i.test(q),copy=(en,sp)=>es?sp:en;
    if(!plan)return copy('Open Financial Intelligence and load your private plan first.','Primero abre Finanzas y carga tu plan privado.');
    if(/net worth|net assets|patrimonio neto/i.test(q)){
      const [latest,previous]=snapshots(plan.netWorthSnapshots);
      return latest?copy('Your recorded net worth for ','Tu patrimonio neto registrado en ')+latest.month+copy(' was ',' fue de ')+money(latest.net)+
        (previous?' ('+money(latest.net-previous.net)+copy(' change since ',' de diferencia desde ')+previous.month+')':'')+
        copy('. This is a manual snapshot, not a live balance.','. Es un registro manual, no un saldo bancario en tiempo real.'):
        copy('No net-worth snapshots are saved. Enter total assets and total liabilities in Financial Intelligence.','No hay registros de patrimonio neto guardados. Ingresa los activos y pasivos totales en Finanzas.');
    }
    if(!plan.goals?.length)return copy('No savings goals are entered. Add a target, current savings and monthly contribution in Financial Intelligence.','No hay metas de ahorro registradas. Añade la meta, tus ahorros actuales y el aporte mensual en Finanzas.');
    const goals=plan.goals.slice(0,8).map(g=>(g.name||copy('Savings goal','Meta de ahorro'))+': '+describe(forecast(g,month),es));
    return goals.join('\n')+(plan.goals.length>8?copy('\nSee Financial Intelligence for the other goals.','\nConsulta Finanzas para ver las demás metas.'):'')+
      copy('\nEstimates assume the same contribution every month and no interest, fees, or withdrawals.','\nEl cálculo supone el mismo aporte cada mes, sin intereses, comisiones ni retiros.');
  }
  function mount({getPlan,onEdit}){
    const $=id=>document.getElementById(id);
    const goalList=$('financeOutlookGoals'),history=$('financeOutlookHistory'),notice=$('financeOutlookNotice'),
      month=$('financeOutlookMonth'),assets=$('financeOutlookAssets'),liabilities=$('financeOutlookLiabilities'),add=$('financeOutlookAdd');
    if(!goalList||!history||!notice||!month||!assets||!liabilities||!add)return null;
    const element=(tag,copy,cls)=>{const e=document.createElement(tag);if(copy)e.textContent=copy;if(cls)e.className=cls;return e;};
    const nowMonth=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago',year:'numeric',month:'2-digit'}).format(new Date());
    const inputClear=()=>{month.value=nowMonth();assets.value='';liabilities.value='';notice.textContent='';};
    const button=(title,action)=>{const b=element('button',title,'finance-action');b.type='button';b.addEventListener('click',action);return b;};
    function addSnapshot(){
      const plan=getPlan();if(!plan)return;
      try{
        if([month,assets,liabilities].some(input=>!input.checkValidity()))throw Error('Enter a valid month and both amounts. Enter zero explicitly if it applies.');
        if(snapshots(plan.netWorthSnapshots).some(r=>r.month===month.value)&&!window.confirm('Replace the existing snapshot for '+month.value+'?'))return;
        plan.netWorthSnapshots=upsert(plan.netWorthSnapshots,month.value,assets.value,liabilities.value);
        inputClear();onEdit();notice.textContent='Snapshot added. Save private plan to keep it.';
      }catch(e){notice.textContent=e.message;}
    }
    add.addEventListener('click',addSnapshot);
    for(const input of [month,assets,liabilities])input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();addSnapshot();}});
    function render(){
      goalList.replaceChildren();history.replaceChildren();
      const plan=getPlan();if(!plan)return;
      for(const goal of plan.goals||[]){
        const result=forecast(goal,nowMonth()),card=element('div',null,'finance-history-row'),
          content=element('div');
        content.append(element('strong',goal.name||'Savings goal'),element('p',describe(result),'finance-history-meta'));
        if(result.outlook)content.append(element('p',result.outlook.map((v,i)=>[3,6,12][i]+' months: '+money(v)).join(' · '),'finance-history-meta'));
        card.append(content);goalList.append(card);
      }
      if(!goalList.children.length)goalList.append(element('p','Add a goal below to see a projection here.','finance-empty'));
      const rows=snapshots(plan.netWorthSnapshots);
      for(let i=0;i<rows.length;i++){
        const row=rows[i],previous=rows[i+1],card=element('div',null,'finance-history-row'),info=element('div');
        info.append(element('strong',row.month+' · '+money(row.net)),element('p','Assets '+money(amount(row.assets))+' · Liabilities '+money(amount(row.liabilities)),'finance-history-meta'));
        if(previous)info.append(element('p','Change since '+previous.month+': '+money(row.net-previous.net),'finance-history-meta'));
        const controls=element('div',null,'finance-debt-actions');
        controls.append(button('Edit',()=>{if(!getPlan())return;month.value=row.month;assets.value=String(row.assets);liabilities.value=String(row.liabilities);assets.focus();}),button('Remove',()=>{
          const current=getPlan();if(!current||!window.confirm('Remove the '+row.month+' net-worth snapshot?'))return;
          current.netWorthSnapshots=snapshots(current.netWorthSnapshots).filter(x=>x.month!==row.month).map(({month,assets,liabilities})=>({month,assets,liabilities}));
          onEdit();notice.textContent='Snapshot removed. Save private plan to keep the change.';
        }));
        card.append(info,controls);history.append(card);
      }
      if(!rows.length)history.append(element('p','No monthly snapshots recorded.','finance-empty'));
    }
    function clear(){goalList.replaceChildren();history.replaceChildren();inputClear();}
    return Object.freeze({render,clear,answer:q=>answer(getPlan(),q,nowMonth())});
  }
  return Object.freeze({amount,plusMonths,forecast,snapshots,upsert,isQuery,answer,mount});
});
