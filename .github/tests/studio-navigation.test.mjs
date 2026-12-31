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
 assert.equal(tools.length,45);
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
 assert.equal(found('').length,45);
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
function fixture({signedIn=true,query='',withAsh=false,storage=new Map(),denyWrite=false}={}){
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
  dispatchEvent(e){this.emit(e.type,e)}
  requestSubmit(){this.emit('submit',{preventDefault(){}})}
  setAttribute(k,v){this.attrs[k]=v}
  removeAttribute(k){delete this.attrs[k]}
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
 if(withAsh){
  for(const id of page.matchAll(/\bid="(ace[^"]+)"/g))elements[id[1]]??=new Node();
  elements.aceMode.value='ask';
  elements.aceDialog.open=signedIn;
 }
 const ashChip=new Node('button');ashChip.dataset.aceLocal='Show me Studio tools';
 const w=elements.workspace,dialog=elements.studioToolsDialog,search=elements.studioToolsSearch,results=elements.studioToolsResults;
 w.hidden=!signedIn;const launcher=new Node('button'),mobile=new Node(),debtTab=new Node('button');debtTab.dataset.studioFinanceTab='debt';
 const document={body:new Node('body'),documentElement:{lang:'en'},activeElement:launcher,getElementById:id=>elements[id],createElement:tag=>new Node(tag),createDocumentFragment:()=>new Node('fragment'),querySelectorAll:s=>s==='[data-studio-tools-open]'?[launcher]:s==='[data-ace-local]'?[ashChip]:[],querySelector:s=>s==='dialog[open]'&&dialog.open?dialog:null,addEventListener:(k,fn)=>{events[k]=fn}};
 const location=new URL('https://example.test/admin'+query);
 const history={pushState:(_,__,url)=>{hrefs.push(url);location.href=new URL(url,location).href},replaceState:(_,__,url)=>{location.href=new URL(url,location).href}};
 const window={document,location,history,localStorage:{getItem:k=>storage.get(k)??null,setItem(k,v){if(denyWrite)throw Error('unavailable');storage.set(k,v)},removeItem:k=>storage.delete(k)},dispatchEvent(){},requestAnimationFrame:fn=>fn(),scrollTo(){}};
 let requests=0;
 const context=vm.createContext({window,document,URL,URLSearchParams,Event:class{constructor(type){this.type=type}},CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail}},MutationObserver:class{constructor(cb){observers.push(cb)}observe(){}},fetch(){requests++;throw Error('A tool question must not use fetch');}});
 vm.runInContext(source,context);
 if(withAsh)vm.runInContext(readFileSync(new URL('../../ace.js',import.meta.url),'utf8'),context);
 const clickResult=id=>{const link=results.all().find(n=>n.dataset.studioTool===id);assert.ok(link,id);let prevented=false;results.emit('click',{target:link,button:0,preventDefault(){prevented=true}});return prevented};
 const notify=()=>observers.forEach(cb=>cb());
 return {w,dialog,search,results,launcher,events,location,hrefs,debtTab,elements,clickResult,notify,ashChip,requestCount:()=>requests,storage,nav:window.MonseStudioNavigation};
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


test('Ash matches task wording in both languages and links only to existing tools',()=>{
 const asks=[
  ['What grade do I need to pass?','grades'],
  ['Ash, where do I send a gallery?','galleries'],
  ['Where can I check a client balance?','workflow'],
  ['Where can I turn on Touch ID?','settings'],
  ['¿Dónde envío una galería?','galleries'],
  ['¿Qué calificación necesito?','grades'],
 ];
 for(const [q,id] of asks){
  const item=directory.byId(id);
  assert.equal(directory.toolAnswer(q)?.actions[0]?.href,directory.url(item),q);
 }
 assert.match(directory.toolAnswer('¿Qué calificación necesito?').text,/Abre/);
 assert.equal(directory.toolAnswer('What’s in Studio?').actions.at(-1).href,'admin.html?tools=1');
 assert.equal(directory.toolAnswer('Where do I find the sparkles engine?').actions[0].toolId,'directory');
 assert.equal(directory.toolAnswer('Find project named River'),null);
 assert.equal(directory.toolAnswer('Draft a reply about the balance'),null);
 assert.equal(directory.toolAnswer('How much do I owe?'),null);
});

test('Ash finder chip and typed requests work without Groq, and direct links route locally',()=>{
 const f=fixture({withAsh:true}); const {aceConversation:log,acePrompt:prompt,aceForm:form,aceDialog:ash,aceMode:mode}=f.elements;
 function ask(q){prompt.value=q;prompt.emit('input');form.requestSubmit();}
 f.ashChip.click();
 assert.match(log.children.at(-1).children[1].textContent,/Studio has tools/);
 ask('What grade do I need?');
 const result=log.children.at(-1).all().find(el=>el.tagName==='A');
 assert.equal(result.href,'admin.html?section=school#studioAcademicRecovery');
 result.click();assert.equal(ash.open,false);assert.match(f.hrefs.at(-1),/section=school#studioAcademicRecovery/);
 assert.equal(f.requestCount(),0);
 f.w.hidden=true;f.notify();assert.equal(f.nav.openTool('grades'),false);
});

test('directory navigation rejects arbitrary targets and goes to settings from Ash',()=>{
 const f=fixture({withAsh:true});const {acePrompt,aceForm,aceConversation,studioSettingsOpen,aceDialog}=f.elements;
 assert.equal(f.nav.openTool('https://example.test/unrelated'),false);
 acePrompt.value='Where do I set up Face ID?';acePrompt.emit('input');aceForm.requestSubmit();
 aceConversation.children.at(-1).all().find(el=>el.tagName==='A').click();
 assert.equal(studioSettingsOpen.clicked,true);assert.equal(aceDialog.open,false);
 assert.equal(f.requestCount(),0);
});


test('recent tools are deduplicated, bounded, device-local and never retain private payloads',()=>{
 const f=fixture();
 for(const id of ['overview','calendar','grades','budget','debt','weather','grades'])assert(f.nav.openTool(id));
 assert.equal(f.nav.rememberExternal('galleries'),true);
 assert.equal(f.nav.rememberExternal('unknown'),false);
 assert.equal(f.nav.openTool('directory'),true);
 assert.equal(f.storage.size,1);
 assert.deepEqual(JSON.parse([...f.storage.values()][0]),['galleries','grades','weather','debt','budget']);
 const next=fixture({storage:f.storage});
 const answer=next.nav.toolAnswer('Pick up where I left off');
 assert.deepEqual([...answer.actions].map(x=>x.href),['admin-deliveries.html','admin.html?section=school#studioAcademicRecovery','admin.html?section=overview#studioWeather','admin.html?section=finances&finance=debt#studioFinances','admin.html?section=finances&finance=monthly#studioFinances']);
 const key=[...f.storage.keys()][0];f.storage.set(key,JSON.stringify(['https://example.test/client-link','ask','grades','grades',null]));
 assert.equal(next.nav.toolAnswer('Recent tools').actions.length,1);
 next.w.hidden=true;next.notify();
 assert.equal(next.nav.toolAnswer('Recent tools'),null);
 assert.equal(next.nav.rememberExternal('galleries'),false);
});

test('Ash shows previously opened tools and clears only its list, without an AI call',()=>{
 const f=fixture({withAsh:true}); const {aceConversation:log,acePrompt:prompt,aceForm:form}=f.elements;
 function ask(q){prompt.value=q;prompt.emit('input');form.requestSubmit();}
 ask('Pick up where I left off');assert.match(log.children.at(-1).children[1].textContent,/No recent tools/);
 ask('Where do I send a gallery?');
 log.children.at(-1).all().find(el=>el.tagName==='A').click();
 ask('Recent tools');assert.equal(log.children.at(-1).all().find(el=>el.tagName==='A').href,'admin-deliveries.html');
 f.storage.set('unrelated-data','unchanged');
 ask('Clear recent tools');assert.match(log.children.at(-1).children[1].textContent,/cleared the recent tools list/);
 assert.deepEqual([...f.storage],[['unrelated-data','unchanged']]);
 assert.equal(f.requestCount(),0);
});

test('recent tools still work for this tab when browser storage is full or blocked',()=>{
 const f=fixture({denyWrite:true});
 assert.equal(f.nav.openTool('grades'),true);
 assert.equal(f.nav.toolAnswer('Retoma donde me quedé').actions[0].toolId,'grades');
 assert.equal(f.storage.size,0);
});

test('My Cat labels pet care, preserves existing route and leaves the Ash assistant intact',()=>{
 assert.match(page,/id="studioAsh" data-ops-show="ash">[\s\S]{0,280}<h2>My Cat<\/h2>/);
 assert.match(page,/data-ops-tab="ash"[\s\S]{1,450}<span>My Cat<\/span>/);
 assert.match(page,/id="aceTitle">Ash<\/h2>/);
 assert.match(page,/<option value="Ash">My Cat<\/option>/);
 assert.doesNotMatch(page,/Operation: Ash|<span>Ash care/);
 const expected='admin.html?section=ash#studioAsh';
 for(const q of ['Where is My Cat?','Where is Ash care?'])assert.equal(directory.toolAnswer(q).actions[0].href,expected);
 assert.equal(directory.byId('ash-care').label,'My Cat');
 assert.equal(directory.byId('ask').label,'Ask Ash');
});
