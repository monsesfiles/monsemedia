/* Owner-entered move and vehicle scenarios. Stored only in the active page. */
(function(root){
  'use strict';
  const cap=9999999;
  const cents=value=>{
    if(typeof value!=='string'||!/^\d{1,7}(?:\.\d{1,2})?$/.test(value.trim()))return null;
    const [whole,fraction='']=value.trim().split('.');
    return Number(whole)>cap?null:Number(whole)*100+Number(fraction.padEnd(2,'0'));
  };
  const all=values=>values.every(x=>x!==null);
  const sum=values=>all(values)?values.reduce((a,b)=>a+b,0):null;
  const gap=(total,saved)=>total===null||saved===null?null:Math.max(0,total-saved);
  function move(x={}){
    const months=typeof x.months==='string'&&/^(?:[1-9]|1[0-2])$/.test(x.months)?Number(x.months):null;
    const rent=cents(x.rent), utilities=cents(x.utilities);
    const housing=all([months,rent,utilities])?months*(rent+utilities):null;
    const upfront=sum([x.movers,x.deposit,x.setup,x.essentials,x.buffer].map(cents));
    const target=sum([housing,upfront]),saved=cents(x.saved);
    return {housing,upfront,target,saved,remaining:gap(target,saved)};
  }
  function vehicle(x={}){
    const prep=sum([x.repairs,x.detail,x.prepOther].map(cents)),sellCosts=sum([prep,cents(x.saleCosts),cents(x.payoff)]);
    const replacement=sum([x.replacement,x.replacementFees,x.replacementBuffer].map(cents)),saved=cents(x.saved);
    const sale=price=>{
      const expected=cents(price),net=all([expected,sellCosts])?expected-sellCosts:null;
      const target=all([net,replacement])?Math.max(0,replacement-net):null;
      return {expected,net,target,remaining:gap(target,saved)};
    };
    const beforeSale=sum([prep,replacement]);
    return {prep,replacement,prepRemaining:gap(prep,saved),beforeSale,preSaleRemaining:gap(beforeSale,saved),
      atAsk:sale(x.ask),atExpected:sale(x.expected)};
  }
  const api=Object.freeze({move,vehicle});
  if(typeof module==='object'&&module.exports){module.exports=api;return;}
  const doc=root.document, workspace=doc.getElementById('workspace'),panel=doc.getElementById('studioPersonalScenarios');
  if(!workspace||!panel)return;
  const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const kinds={move,vehicle};
  function render(form){
    if(workspace.hidden)return;
    const data=kinds[form.dataset.scenario](Object.fromEntries(new FormData(form)));
    const display=form.querySelector('[data-scenario-result]');
    for(const output of display.querySelectorAll('[data-result]')){
      const value=output.dataset.result.split('.').reduce((part,key)=>part?.[key],data);
      output.textContent=value==null?'Not enough inputs':currency.format(value/100);
    }
  }
  for(const form of panel.querySelectorAll('[data-scenario]')){
    form.addEventListener('submit',event=>{event.preventDefault();render(form);});
    form.addEventListener('input',()=>render(form));
    form.addEventListener('reset',()=>queueMicrotask(()=>render(form)));
  }
  function clear(){
    panel.open=false;
    for(const form of panel.querySelectorAll('form')){
      form.reset();
      for(const output of form.querySelectorAll('[data-result]'))output.textContent='Not enough inputs';
    }
  }
  new MutationObserver(()=>{if(workspace.hidden)clear();}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  root.addEventListener('pagehide',clear);
})(globalThis);
