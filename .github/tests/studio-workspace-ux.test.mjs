import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const html=read('admin.html'), css=read('studio-workspace-ux.css'), script=read('studio-workspace-ux.js');
const ids=s=>[...s.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const pages=['admin.html','admin-clients.html','admin-deliveries.html','portfolio-admin.html','portfolio-editor.html','palettes.html'];
test('all six owner pages load the workspace readability layer and retain unique auth roots',()=>{
 for(const [i,p] of pages.entries()){
  const s=read(p);
  assert.ok(s.includes('studio-workspace-ux.css?v=2'),p);
  const root=['workspace','scWorkspace','deliveryWorkspace','portfolioWorkspace','editorWorkspace','paletteWorkspace'][i];
  const match=s.match(new RegExp('<[^>]+id="'+root+'"[^>]*>'));
  assert.ok(match&&/\bhidden\b/.test(match[0]),root);
  assert.equal(new Set(ids(s)).size,ids(s).length,p);
  assert.match(s,/<meta[^>]+name="robots"[^>]+noindex/i,p);
 }
});
test('calendar and project navigation expose relevant existing sections without copying forms',()=>{
 const ops=read('studio-operations.js');
 assert.match(ops,/show\('workflowStudio','business'\)/);
 assert.match(ops,/studioCreativeTools:'creative'/);
 assert.match(ops,/studioLocations:'creative'/);
 assert.match(css,/not\(\[data-ops-business-view="projects"\]\) #workflowStudio/);
 assert.ok(html.indexOf('id="studioPlanner"')<html.indexOf('id="studioPlanningTools"'));
 assert.ok(html.indexOf('id="studioCalendarPreview"')<html.indexOf('id="studioPlanningTools"'));
 assert.ok(html.indexOf('data-business-view="creative"')>=0);
 for(const id of ['studioCreativePlanner','studioCreativeDesk','studioLocations','studioCaptions','studioProjectMargin','studioPrivateProjectPlans','studioAvailability','studioDatedTasks']){
   assert.equal(ids(html).filter(x=>x===id).length,1,id);
 }
});
test('finance remains one saved plan form with all supported navigation views and unmodified save control',()=>{
 const plan=html.match(/<form id="financePlan">([\s\S]*?)<\/form>/)[1];
 assert.deepEqual([...html.matchAll(/data-studio-finance-tab="([^"]+)"/g)].map(match=>match[1]),['budget','monthly','debt','paychecks','savings','tax','shifts','vehicle']);
 for(const id of ['financeLedger','financeDebtRing','financeIncome0','financeGoals','financeTaxOrganizer','ownerVault','financeSave'])assert.ok(plan.includes('id="'+id+'"'),id);
 assert.match(plan,/id="financeSave" type="submit"/);
 assert.match(css,/data-studio-finance-view="paychecks"/);
});
test('gallery and portfolio ordering put existing records and photo choices first while preserving permission controls',()=>{
 const gallery=read('admin-deliveries.html');
 assert.ok(gallery.indexOf('id="studioGalleryHistory"')<gallery.indexOf('id="galleryEditor"'));
 assert.ok(gallery.indexOf('id="galleryEditor"')<gallery.indexOf('id="studioNewGallery"'));
 for(const id of ['galleryReleaseForm','galleryPaymentProject','galleryPortfolioPermission','publishInvite','deleteDelivery','galleryPrintFind'])assert.equal(ids(gallery).filter(x=>x===id).length,1,id);
 const selection=read('portfolio-admin.html');
 assert.ok(selection.indexOf('id="portfolioPicker"')<selection.indexOf('id="slotGrid"'));
 assert.equal(ids(selection).filter(x=>x==='portfolioSave').length,1);
 const clients=read('admin-clients.html');assert.ok(clients.indexOf('id="scDirectory"')<clients.indexOf('id="scProfile"'));assert.ok(clients.indexOf('id="scProfile"')<clients.indexOf('id="scEditor"'));
});
class Element {
 constructor(id='',tag='DIV'){this.id=id;this.tagName=tag;this.hidden=false;this.dataset={};this.attrs={};this.children=[];this.parentElement=null;this.handlers={};this.classes=new Set();this.classList={contains:key=>this.classes.has(key),toggle:(key,on)=>{if(on)this.classes.add(key);else this.classes.delete(key);}};this.open=false;}
 append(...children){for(const el of children){el.parentElement=this;this.children.push(el);}}
 insertBefore(el,before){const i=this.children.indexOf(before);el.parentElement=this;this.children.splice(i<0?this.children.length:i,0,el);}
 replaceChildren(...children){this.children=[];this.append(...children);}
 matches(selector){if(selector==='h1,h2,h3,summary')return ['H1','H2','H3','SUMMARY'].includes(this.tagName);return false;}
 closest(selector){for(let el=this;el;el=el.parentElement){if(selector==='[hidden],.ops-inactive,.studio-ux-inactive'&&(el.hidden||el.classes.has('ops-inactive')||el.classes.has('studio-ux-inactive')))return el;if(selector==='button[data-studio-jump]'&&el.tagName==='BUTTON'&&el.dataset.studioJump)return el;if(selector==='button[data-studio-finance-tab]'&&el.tagName==='BUTTON'&&el.dataset.studioFinanceTab)return el;if(selector==='button[data-studio-notice-filter]'&&el.tagName==='BUTTON'&&el.dataset.studioNoticeFilter)return el;}return null;}
 querySelectorAll(selector){const a=[];const walk=e=>{for(const child of e.children){if((selector==='[data-studio-jump]'&&child.dataset.studioJump)||(selector==='[data-studio-notice-filter]'&&child.dataset.studioNoticeFilter)||(selector==='.notice-list'&&child.classes.has('notice-list'))||(selector==='.notice-item'&&child.classes.has('notice-item'))||(selector==='[data-studio-notice-controls]'&&'studioNoticeControls' in child.dataset)||(selector==='[data-studio-notice-empty]'&&'studioNoticeEmpty' in child.dataset))a.push(child);walk(child);}};walk(this);return a;}
 querySelector(selector){if(selector==='[data-studio-jump]:not([hidden])')return this.querySelectorAll('[data-studio-jump]').find(e=>!e.hidden)||null;return this.querySelectorAll(selector)[0]||null;}
 addEventListener(type,cb){this.handlers[type]=cb;}
 setAttribute(k,v){this.attrs[k]=v;}
 hasAttribute(k){return Object.hasOwn(this.attrs,k);}
 scrollIntoView(){this.scrolled=true;}
 focus(){this.focused=true;}
 contains(el){for(let n=el;n;n=n.parentElement)if(n===this)return true;return false;}
}
function fixture({signedIn=true,section='finances',business='hub',connected=false,notifications=false}={}){
 const root=new Element(connected?'deliveryWorkspace':'workspace'),elements=new Map([[root.id,root]]),observers=[];
 root.hidden=!signedIn;root.dataset.opsSection=section;root.dataset.opsBusinessView=business;
 const make=(id,tag='DIV',parent=root)=>{const el=new Element(id,tag);elements.set(id,el);parent.append(el);return el;};
 const jumps=make('studioSectionJumps','NAV');
 const tabs=[],panels=[];
 if(!connected)for(const key of ['budget','paychecks','debt','savings','tax']){const tab=make('tab-'+key,'BUTTON');tab.dataset.studioFinanceTab=key;const panel=make('panel-'+key);panel.dataset.studioFinancePanel=key;tabs.push(tab);panels.push(panel);}
 const targets=['studioSchool','studioAcademicAssignments','studioAcademicRecovery','studioQuickGrade','studioDatedTasks','studioPersonal','studioMoveScenario','studioVehicleScenario','opsAshForm','ownerCare','studioAshCompanion','studioPlanner','studioCalendarPreview','studioAvailability','studioWeeklyCapacity','studioProjects','workflowStudio','studioFiles','studioProjectReview','studioDepositEstimate','studioAgreementDraft','studioLocations','studioCreativePlanner','studioCreativeDesk','studioCaptions','studioProjectMargin','studioPrivateProjectPlans'];
 for(const id of targets)make(id,/Recovery|Assignments|Scenario|CreativeDesk|Locations/.test(id)?'DETAILS':'SECTION');
 if(notifications){const notice=make('studioNotificationInbox','SECTION');const list=make('notice-list','DIV',notice);list.classes.add('notice-list');const unread=make('notice-unread','ARTICLE',list),read=make('notice-read','ARTICLE',list);unread.classes.add('notice-item');unread.classes.add('notice-unread');read.classes.add('notice-item');}
 if(connected){const editor=make('galleryEditor','SECTION');editor.hidden=true;const b=make('jump-editor','BUTTON',jumps);b.dataset.studioJump='galleryEditor';}
 const context={document:{getElementById:id=>elements.get(id),querySelectorAll:s=>s.includes('finance-tab')?tabs:panels,createElement:tag=>new Element('',tag.toUpperCase())},MutationObserver:class{constructor(cb){this.cb=cb;}observe(el){observers.push([el,this.cb]);}}};
 if(connected)elements.delete('studioSectionJumps');
 vm.runInNewContext(script,context);
 const notify=el=>observers.filter(([n])=>n===el).forEach(([,cb])=>cb());
 const click=el=>root.handlers.click({target:el,preventDefault(){}});
 return {root,elements,jumps,tabs,panels,notify,click};
}
test('finance navigation changes only presentation, keeps existing inputs, and resets on sign-out',()=>{
 const f=fixture();assert.equal(f.root.dataset.studioFinanceView,'budget');assert.equal(f.panels[0].classes.has('studio-ux-inactive'),false);assert.equal(f.panels[2].classes.has('studio-ux-inactive'),true);
 f.panels[1].value='synthetic draft';f.click(f.tabs[1]);assert.equal(f.root.dataset.studioFinanceView,'paychecks');assert.equal(f.tabs[1].attrs['aria-pressed'],'true');assert.equal(f.panels[1].classes.has('studio-ux-inactive'),false);
 f.click(f.tabs[2]);f.click(f.tabs[1]);assert.equal(f.panels[1].value,'synthetic draft');
 f.root.hidden=true;f.notify(f.root);assert.equal(f.root.dataset.studioFinanceView,'budget');assert.equal(f.jumps.hidden,true);
});
test('contextual navigation does not expose tools until signed in and opens the right disclosure',()=>{
 const f=fixture({signedIn:false,section:'school'});assert.equal(f.jumps.hidden,true);f.root.hidden=false;f.notify(f.root);
 assert.deepEqual(f.jumps.children.map(b=>b.dataset.studioJump),['studioSchool','studioAcademicAssignments','studioAcademicRecovery','studioQuickGrade','studioDatedTasks']);
 f.click(f.jumps.children[2]);const recovery=f.elements.get('studioAcademicRecovery');assert.equal(recovery.open,true);assert.equal(recovery.scrolled,true);
 f.root.dataset.opsSection='business';f.root.dataset.opsBusinessView='creative';f.notify(f.root);
 assert.ok(f.jumps.children.some(b=>b.dataset.studioJump==='studioCreativeDesk'));assert.ok(!f.jumps.children.some(b=>b.dataset.studioJump==='studioAcademicRecovery'));
});
test('selected gallery jump appears only when the existing gallery editor is revealed',()=>{
 const f=fixture({connected:true});const b=f.elements.get('jump-editor'),editor=f.elements.get('galleryEditor');
 assert.equal(b.hidden,true);editor.hidden=false;f.notify(editor);assert.equal(b.hidden,false);f.click(b);assert.equal(editor.scrolled,true);
});

test('owner notification filter changes only visibility of existing rows, never read status',()=>{
 const f=fixture({section:'notifications',notifications:true});
 const notice=f.elements.get('studioNotificationInbox'),rail=notice.querySelector('[data-studio-notice-controls]');
 assert.ok(rail);const [all,unread]=rail.querySelectorAll('[data-studio-notice-filter]');
 f.click(unread);assert.equal(f.elements.get('notice-read').classes.has('studio-ux-inactive'),true);
 assert.equal(f.elements.get('notice-unread').classes.has('studio-ux-inactive'),false);
 assert.equal(f.elements.get('notice-unread').classes.has('notice-unread'),true);
 f.click(all);assert.equal(f.elements.get('notice-read').classes.has('studio-ux-inactive'),false);
});
