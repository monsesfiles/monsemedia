/* Private, temporary what-if arithmetic. No storage, account reads, or payment actions. */
(function(root){
  'use strict';
  const costs=Object.freeze(['vendor','materials','travelCost','otherCost']);
  const hours=Object.freeze(['shoot','edit','travelTime','admin']);
  function cents(value,cap,required=false){
    const text=String(value??'').trim();
    if(!text)return required?null:0;
    if(!/^(?:\d{1,8}(?:\.\d{1,2})?|\.\d{1,2})$/.test(text))return null;
    const [whole,fraction='']=text.split('.');
    const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    return amount<=cap?amount:null;
  }
  function estimate(input={}){
    const quote=cents(input.quote,100000000,true);
    if(quote===null)return null;
    const costsEach=costs.map(k=>cents(input[k],100000000));
    const timeEach=hours.map(k=>cents(input[k],1000000));
    if([...costsEach,...timeEach].some(x=>x===null))return null;
    const spending=costsEach.reduce((a,b)=>a+b,0), time=timeEach.reduce((a,b)=>a+b,0), contribution=quote-spending;
    return {
      quote,spending,contribution,hours:time/100,
      margin:quote===0?null:(contribution/quote)*100,
      effectiveHourly:time===0?null:Math.sign(contribution)*Math.round(Math.abs(contribution)*100/time)
    };
  }
  function mount(doc){
    const workspace=doc.getElementById('workspace'), panel=doc.getElementById('studioProjectMargin');
    if(!workspace||!panel)return;
    const form=panel.querySelector('form'), status=panel.querySelector('[data-margin-status]'), result=panel.querySelector('[data-margin-result]');
    const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
    const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
    const n=(cents)=>money.format(cents/100);
    function clear(close=false){
      form.reset();status.textContent='';result.hidden=true;result.querySelectorAll('dd').forEach(node=>node.textContent='');
      if(close)panel.open=false;
    }
    form.addEventListener('submit',event=>{
      event.preventDefault();if(workspace.hidden)return;
      const data=estimate(Object.fromEntries(new FormData(form)));
      if(!data){
        result.hidden=true;result.querySelectorAll('dd').forEach(node=>node.textContent='');
        status.textContent='Enter a quote and use positive amounts or zero, with up to two decimal places.';return;
      }
      const fields={
        quote:n(data.quote), costs:n(data.spending), net:n(data.contribution), time:number.format(data.hours)+' h',
        margin:data.margin===null?'Not applicable at a $0 quote':number.format(data.margin)+'%',
        hourly:data.effectiveHourly===null?'Enter time to see this figure':n(data.effectiveHourly)+'/hr'
      };
      for(const [key,value] of Object.entries(fields))result.querySelector('[data-margin-'+key+']').textContent=value;
      result.hidden=false;
      status.textContent=data.contribution<0?'With these inputs, direct costs exceed the quoted revenue.':'Estimate updated.';
    });
    form.addEventListener('input',()=>{if(!result.hidden)status.textContent='Inputs changed. Recalculate to update the estimate.';});
    panel.querySelector('[data-margin-clear]').addEventListener('click',()=>clear());
    new MutationObserver(()=>{if(workspace.hidden)clear(true);}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
    root.addEventListener('pagehide',()=>clear(true));
  }
  if(typeof module==='object'&&module.exports)module.exports=Object.freeze({estimate});
  else mount(root.document);
})(globalThis);
