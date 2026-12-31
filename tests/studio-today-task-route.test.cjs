const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
function fixture(){
  const ids=new Map(), events={}, shown={}, writes=[];
  class El{
    constructor(){this.hidden=false;this.children=[];this.dataset={};this.handlers={};this.copy='';this.classList={toggle:(k,v)=>{this[k]=v;},contains:k=>Boolean(this[k])};}
    querySelector(key){if(key==='ul')return this.list||(this.list=new El());return el(key);}
    querySelectorAll(key){return key==='[data-ops-show]'?Object.values(shown):[];}
    addEventListener(key,fn){this.handlers[key]=fn;}
    append(it){this.children.push(it);}
    replaceChildren(...items){this.children=items;}
    get textContent(){return this.copy;}
    set textContent(value){if(this===status)writes.push(value);this.copy=value;}
  }
  function el(id){if(!ids.has(id))ids.set(id,new El());return ids.get(id);}
  const status=el('[data-attention-status]');
  shown.tasks=el('studioPlanningTools');
  const location={search:'?section=overview',hash:''};
  const history={replaceState(_s,_r,url){[location.search,location.hash]=[url.split('#')[0],'#'+url.split('#')[1]];}};
  const document={getElementById:el,createElement:()=>new El(),addEventListener:(name,fn)=>{events[name]=fn;}};
  const root={document,location,history,URLSearchParams,MutationObserver:class{observe(){}},addEventListener:(name,fn)=>{events[name]=fn;}};
  root.window=root;
  const sources={tasks:[],booking:{asOf:today,confirmedToday:0,pending:0,due:0}};
  root.MonseDesktopWorkspace={snapshot:()=>({tasks:sources.tasks})};
  root.MonseWorkflow={briefing:()=>sources.booking};
  el('studioInquiryCount').textContent=el('desktopEditCount').textContent='0';
  for(const file of ['studio-operations.js','studio-attention.js'])vm.runInNewContext(read(file),root);
  return {el,events,writes,sources,location,status};
}
test('Today opens the dated task list in Calendar without leaving the Studio document',()=>{
 const f=fixture();
 f.sources.tasks=[{done:false,due:today},{done:false,due:'2000-01-01'}];f.events.focus();
 for(const group of ['today','attention']){
  const link=f.el('[data-attention-group="'+group+'"]').querySelector('ul').children[0].children[0];
  assert.equal(link.href,'#studioDatedTasks');
 }
 const target={closest:s=>s.startsWith('a[')?{hash:'#studioDatedTasks'}:null};
 f.el('workspace').handlers.click({target});
 assert.equal(f.el('workspace').dataset.opsSection,'calendar');
 assert.equal(f.el('studioPlanningTools')['ops-inactive'],false);
 f.location.hash='#studioDatedTasks';f.events.hashchange();
 assert.equal(f.location.search,'?section=calendar');
});
test('Today announces a changed state just once and avoids claiming unavailable items are clear',()=>{
 const f=fixture();
 assert.match(f.status.textContent,/Nothing due/);
 f.events.focus();f.events.pageshow();assert.equal(f.writes.length,1);
 f.sources.booking=null;f.events.focus();
 assert.match(f.status.textContent,/Couldn’t check bookings and payments/);
 f.events.focus();assert.equal(f.writes.length,2);
 f.sources.tasks=[{done:false,due:today}];f.events.focus();
 assert.match(f.status.textContent,/what I could confirm/);
 f.el('workspace').hidden=true;f.events.focus();
 assert.equal(f.el('studioAttention').hidden,true);
});
