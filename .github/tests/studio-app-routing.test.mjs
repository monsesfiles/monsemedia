import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
function el(dataset={}){return {dataset,hidden:false,children:[],classList:{toggle(){}},querySelector(){return null},querySelectorAll(){return[]},setAttribute(k,v){this[k]=v},removeAttribute(){},addEventListener(name,fn){this[name]=fn},replaceChildren(){},contains(){return false}}}
function harness(href,ids={}){
 const event={}, mutations=[], nav=[];
 let location=new URL(href);const stack=[location];
 const context={URL,URLSearchParams,history:{replaceState(...a){nav.push('replace');location=new URL(a[2],location);stack[stack.length-1]=location},pushState(...a){nav.push('push');location=new URL(a[2],location);stack.push(location)}},
 get location(){return location},MutationObserver:class{constructor(fn){this.fn=fn}observe(){mutations.push(this.fn)}},
 addEventListener(name,fn){event[name]=fn}, scrollTo(){}};
 context.window=context;context.document={getElementById:id=>ids[id]??null,querySelectorAll(){return[]}};
 return {context,event,mutations,nav,go(url){location=new URL(url,location);event.popstate()},back(){if(stack.length>1){stack.pop();location=stack.at(-1);event.popstate();}},get url(){return location}};
}
const opsSource=readFileSync(new URL('../../studio-operations.js',import.meta.url),'utf8');
const uxSource=readFileSync(new URL('../../studio-workspace-ux.js',import.meta.url),'utf8');
{
 const workspace=el(),command=el();
 workspace.querySelector=s=>s==='.command-grid'?command:null;
 const ids={workspace,workspaceHeading:el(),opsPlanningHeading:el(),planningTaskCategory:el(),opsAshForm:el()};
 const h=harness('https://example.test/admin.html?project=mock%2Fspace&tools=1#studioProjectReview',ids);
 vm.runInNewContext(opsSource,h.context);
 assert.equal(workspace.dataset.opsSection,'business');
 assert.equal(workspace.dataset.opsBusinessView,'projects');
 assert.equal(h.url.search,'?section=business&project=mock%2Fspace');
 assert.deepEqual(h.nav,['replace']);
 h.go('?project=mock&finance=monthly#studioFinances');
 assert.equal(h.url.search,'?section=finances&finance=monthly');
 h.go('?project=mock#studioOverview');
 assert.equal(h.url.search,'?section=overview');
}
{
 const workspace=el({opsSection:'finances'}), ids={workspace,studioSectionJumps:el(),financeLedger:el(),financeLedgerHeading:el(),financeMonthlyDetails:el()};
 const h=harness('https://example.test/admin.html?section=finances',ids);
 const tabs=['budget','monthly','debt'].map(t=>el({studioFinanceTab:t}));
 const panels=['budget','debt'].map(t=>el({studioFinancePanel:t}));
 panels.forEach(p=>p.classList.toggle=(name,on)=>p.inactive=on);
 h.context.document.querySelectorAll=s=>s.includes('-tab')?tabs:panels;
 vm.runInNewContext(uxSource,h.context);
 const select=tab=>workspace.click({preventDefault(){},target:{closest:s=>s.includes('finance-tab')?tab:null}});
 assert.equal(workspace.dataset.studioFinanceView,'budget');
 select(tabs[1]); assert.equal(h.url.search,'?section=finances&finance=monthly');
 assert.equal(ids.financeMonthlyDetails.open,true); assert.equal(ids.financeLedgerHeading.textContent,'Budget');
 select(tabs[1]); assert.deepEqual(h.nav,['push']);
 select(tabs[2]); assert.equal(workspace.dataset.studioFinanceView,'debt');
 assert.equal(panels[0].inactive,true);assert.equal(panels[1].inactive,false);
 h.go('?section=finances&finance=monthly');assert.equal(workspace.dataset.studioFinanceView,'monthly');
 h.go('?section=finances&finance=invalid');assert.equal(workspace.dataset.studioFinanceView,'budget');
 h.go('?section=finances');assert.equal(workspace.dataset.studioFinanceView,'budget');
 h.context.history.pushState(null,'','?section=finances&finance=debt');select(tabs[2]);
 assert.deepEqual(h.nav,['push','push','push']);
}
{
 const workspace=el(),command=el();
 workspace.querySelector=s=>s==='.command-grid'?command:null;
 const ids={workspace,workspaceHeading:el(),opsPlanningHeading:el(),planningTaskCategory:el(),opsAshForm:el()};
 const h=harness('https://example.test/admin.html?section=overview#studioAttention',ids);
 vm.runInNewContext(opsSource,h.context);
 const click=()=>workspace.click({target:{closest:sel=>sel.startsWith('#commandInquiryRecords')?{}:null}});
 click();
 assert.equal(h.url.search+h.url.hash,'?section=business#studioProjects');
 assert.equal(workspace.dataset.opsSection,'business');
 click();assert.deepEqual(h.nav,['push']);
 h.back();
 assert.equal(h.url.hash,'#studioAttention');
 assert.equal(workspace.dataset.opsSection,'overview');
}
console.log('Studio canonical owner routes and finance history: pass');
