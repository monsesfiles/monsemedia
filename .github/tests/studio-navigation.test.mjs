import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import directory from '../../studio-navigation.js';
const page=readFileSync(new URL('../../admin.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../../studio-navigation.css',import.meta.url),'utf8');
const files=['admin-clients.html','admin-deliveries.html','portfolio-admin.html','portfolio-editor.html','palettes.html'];
const ids=[...page.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const tools=directory.groups.flatMap(g=>g.items);
test('directory has unique, valid existing destinations and uses code only',()=>{
 assert.equal(tools.length,44);
 assert.equal(new Set(tools.map(x=>x.id)).size,tools.length);
 for(const item of tools){
   assert.ok(item.label&&item.keywords,item.id);
   if(item.target)assert.ok(ids.includes(item.target),item.id);
   if(item.external)assert.ok(files.includes(item.external.split(/[?#]/)[0]),item.id);
   assert.equal(directory.byId(item.id),item);
   assert.match(directory.url(item),/^(admin(?:-clients|-deliveries)?|portfolio-(?:admin|editor)|palettes)\.html(?:[?#]|$)/,item.id);
 }
});
test('directory searches relevant tool names and synonyms without an external API',()=>{
 const found=q=>directory.find(q).flatMap(g=>g.items).map(x=>x.id);
 assert.deepEqual(found('face ID'),['settings']);
 assert.ok(found('paycheck').includes('paychecks'));
 assert.ok(found('GPA').includes('school'));
 assert.ok(found('client photo edit').includes('photo-edits'));
 assert.ok(found('calendar sessions').includes('calendar'));
 assert.deepEqual(found('unmatched xyz'),[]);
 assert.equal(found('').length,44);
 assert.match(directory.url(directory.byId('debt')),/section=finances&finance=debt#studioFinances/);
});
test('existing owner controls are unique and the full dashboard is still present',()=>{
 for(const id of ['aceLaunch','logoutButton','refreshProjects','studioPasskeyManage','studioSettingsOpen','studioToolsDialog','studioDesktop','ownerPlanSave','financeSave','studioAvailability','studioPlanner'])assert.equal(ids.filter(x=>x===id).length,1,id);
 assert.equal((page.match(/<section\b[^>]*data-desktop-widget=/g)||[]).length,12);
 assert.ok(page.includes('data-studio-tools-open'));
 assert.ok(page.includes('studioMoreActions'));
 assert.match(css,/\[data-studio-tools-ready=true\]/);
 for(const f of files){
   const h=readFileSync(new URL('../../'+f,import.meta.url),'utf8');
   assert.match(h,/href="admin\.html\?tools=1"[^>]*data-studio-directory-link/);
 }
});

import vm from 'node:vm';
const source=readFileSync(new URL('../../studio-navigation.js',import.meta.url),'utf8');
function fixture({signedIn=true,query=''}={}){
 const events={},observers=[],hrefs=[],elements={};
 class Node{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attrs={};this.listeners={};this.classList={contains:()=>false};this.hidden=false;this.open=false;this.value='';this.isConnected=true;}
  append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node)}}
  replaceChildren(...nodes){this.children=[];this.append(...nodes)}
  addEventListener(k,fn){(this.listeners[k]??=[]).push(fn)}
  emit(k,e={}){for(const fn of this.listeners[k]||[])fn(e)}
  click(){this.clicked=true;this.emit('click',{target:this,button:0,preventDefault(){}})}
  showModal(){this.open=true}
  close(){this.open=false;this.emit('close')}
  focus(){this.focused=true}
  getClientRects(){return this.hidden?[]:[{}]}
  querySelector(s){if(s==='.studio-mobile-heading')return mobile;if(s==='a')return this.all().find(n=>n.tagName==='A')||null;return null}
  querySelectorAll(s){return s==='[data-studio-finance-tab]'?[debtTab]:[]}
  all(){return this.children.flatMap(n=>[n,...n.all()])}
  contains(n){return n===this||this.all().includes(n)}
  matches(sel){return this.tagName==='H2'}
  closest(sel){if(sel==='a[data-studio-tool]')return this.dataset.studioTool?this:null;return this.hidden?this:null}
  hasAttribute(k){return k in this.attrs}
  scrollIntoView(){this.scrolled=true}
 }
 const ids=['workspace','studioToolsDialog','studioToolsClose','studioToolsSearch','studioToolsResults','studioToolsStatus','studioMoreActions','studioSettingsOpen','studioSettingsDesktop','aceLaunch','workspaceHeading','studioFinances','studioAcademicAssignments'];
 for(const id of ids)elements[id]=new Node(id==='studioAcademicAssignments'?'details':'div');
 const w=elements.workspace,dialog=elements.studioToolsDialog,search=elements.studioToolsSearch,results=elements.studioToolsResults;
 w.hidden=!signedIn;const launcher=new Node('button'),mobile=new Node(),debtTab=new Node('button');debtTab.dataset.studioFinanceTab='debt';
 const document={body:new Node('body'),activeElement:launcher,getElementById:id=>elements[id],createElement:tag=>new Node(tag),createDocumentFragment:()=>new Node('fragment'),querySelectorAll:s=>s==='[data-studio-tools-open]'?[launcher]:[],querySelector:s=>s==='dialog[open]'&&dialog.open?dialog:null,addEventListener:(k,fn)=>{events[k]=fn}};
 const location=new URL('https://example.test/admin'+query);
 const history={pushState:(_,__,url)=>{hrefs.push(url);location.href=new URL(url,location).href},replaceState:(_,__,url)=>{location.href=new URL(url,location).href}};
 const window={document,location,history,dispatchEvent(){},requestAnimationFrame:fn=>fn(),scrollTo(){}};
 vm.runInNewContext(source,{window,URL,URLSearchParams,Event:class{constructor(type){this.type=type}},MutationObserver:class{constructor(cb){observers.push(cb)}observe(){}}});
 const clickResult=id=>{const link=results.all().find(n=>n.dataset.studioTool===id);assert.ok(link,id);let prevented=false;results.emit('click',{target:link,button:0,preventDefault(){prevented=true}});return prevented};
 const notify=()=>observers.forEach(cb=>cb());
 return {w,dialog,search,results,launcher,events,location,hrefs,debtTab,elements,clickResult,notify};
}
test('directory dialog opens after authorization, filters, routes without reloading, and closes at sign-out',()=>{
 const f=fixture({signedIn:false});f.launcher.click();assert.equal(f.dialog.open,false);
 f.w.hidden=false;f.notify();f.launcher.click();assert.equal(f.dialog.open,true);
 f.search.value='debt';f.search.emit('input');assert.ok(f.results.all().some(n=>n.dataset.studioTool==='debt'));
 assert.equal(f.clickResult('debt'),true);assert.equal(f.dialog.open,false);assert.equal(f.debtTab.clicked,true);assert.match(f.hrefs.at(-1),/section=finances&finance=debt/);
 f.launcher.click();assert.equal(f.dialog.open,true);f.search.value='Face ID';f.search.emit('input');f.clickResult('settings');assert.equal(f.elements.studioSettingsOpen.clicked,true);
 f.launcher.click();f.w.hidden=true;f.notify();assert.equal(f.dialog.open,false);
});
test('connected-page directory link waits for sign-in and removes its one-shot flag',()=>{
 const f=fixture({signedIn:false,query:'?tools=1'});assert.equal(f.dialog.open,false);
 f.w.hidden=false;f.notify();assert.equal(f.dialog.open,true);assert.equal(f.location.searchParams.has('tools'),false);
});
