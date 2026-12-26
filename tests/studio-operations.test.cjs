const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../studio-operations.js'),'utf8');
function setup(hash='',search=''){
  const ids={}, listeners={}, observer={};
  const names=['overview','business','school','finances','ash','personal','calendar'];
  function el(id){return ids[id]??=( {id,dataset:{},attrs:{},value:'',hidden:false,textContent:'',events:{},classList:{toggle(k,v){this[k]=v;}},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},addEventListener(k,fn){this.events[k]=fn;},querySelectorAll(){return [];},reset(){this.value='';}});}
  const w=el('workspace'), tabs=names.map(n=>{const e=el('tab-'+n);e.dataset.opsTab=n;return e;});
  const sections=['studioWeather','studioProjects','studioPortfolio','studioFiles','studioAvailability','studioPlanner','studioPlanningTools','studioAsh','studioPalette','studioBusiness'];
  for(const id of sections)el(id);
  el('studioAsh').dataset.opsShow='ash';el('studioPalette').dataset.opsShow='business';el('studioBusiness').dataset.opsShow='business';
  w.querySelector=()=>el('command-grid');w.querySelectorAll=q=>q==='[data-ops-tab]'?tabs:[...Object.values(ids)].filter(e=>e.dataset.opsShow);
  const location={hash,search};
  const submitted=[];
  el('planningTaskForm').requestSubmit=()=>submitted.push([el('planningTaskCategory').value,el('planningTask').value,el('planningDue').value]);
  vm.runInNewContext(code,{document:{getElementById:el},window:{addEventListener:(k,fn)=>listeners[k]=fn},location,history:{replaceState(_,__,v){const u=new URL(v,"https://test.invalid/admin");location.hash=u.hash;location.search=u.search;},pushState(_,__,v){const u=new URL(v,"https://test.invalid/admin");location.hash=u.hash;location.search=u.search;}},URLSearchParams,MutationObserver:class{constructor(f){observer.fn=f;}observe(){}},Intl,Date});
  return {el,w,tabs,location,listeners,observer,submitted};
}
test('overview displays weather and hides business workspace',()=>{const c=setup();assert.equal(c.w.dataset.opsSection,'overview');assert.equal(c.el('studioWeather').classList['ops-inactive'],false);assert.equal(c.el('studioProjects').classList['ops-inactive'],true);});
test('direct palette link opens business and preserves project tools',()=>{const c=setup('#studioPalette');assert.equal(c.w.dataset.opsSection,'business');assert.equal(c.el('studioPalette').classList['ops-inactive'],false);assert.equal(c.el('studioProjects').classList['ops-inactive'],false);});
test('calendar links reveal original planner and availability',()=>{const c=setup('#studioAvailability');assert.equal(c.w.dataset.opsSection,'calendar');assert.equal(c.el('studioPlanner').classList['ops-inactive'],false);assert.equal(c.el('studioAvailability').classList['ops-inactive'],false);});
test('ash schedule selects Monday or Wednesday, creates two categorized tasks',()=>{const c=setup('#studioAsh');c.el('opsAshMonth').value='2027-01';c.el('opsAshForm').events.submit({preventDefault(){}});assert.deepEqual(c.submitted,[['Ash','Deep clean litter box','2027-01-04'],['Ash','Check / change water fountain filter','2027-01-04']]);});
test('signed out ash schedule cannot create tasks',()=>{const c=setup('#studioAsh');c.w.hidden=true;c.el('opsAshMonth').value='2027-01';c.el('opsAshForm').events.submit({preventDefault(){}});assert.equal(c.submitted.length,0);c.observer.fn();assert.equal(c.w.dataset.opsSection,'overview');});
test('changing hash switches selected section and navigation current state',()=>{const c=setup();c.location.hash='#studioSchool';c.listeners.hashchange();assert.equal(c.w.dataset.opsSection,'school');assert.equal(c.tabs[2].attrs['aria-current'],'page');assert.equal(c.tabs[0].attrs['aria-current'],undefined);});

test('direct section URL loads financial page without hash',()=>{const c=setup('','?section=finances');assert.equal(c.w.dataset.opsSection,'finances');});
test('business project and estimate links select distinct subpages',()=>{const c=setup('#studioProjects');assert.equal(c.w.dataset.opsBusinessView,'projects');c.location.hash='#studioEstimates';c.listeners.hashchange();assert.equal(c.w.dataset.opsBusinessView,'estimates');});
