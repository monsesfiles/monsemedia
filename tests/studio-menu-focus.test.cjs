'use strict';
const test=require('node:test');
const {readFileSync}=require('node:fs');
const path=require('node:path');


function suite(source,Query=URLSearchParams){
 const checks=[];
 function assert(b,s){if(!b)throw Error(s);checks.push(s)}
 const nodes=[];
 function node(tag='div',id=''){
   const x={tagName:tag.toUpperCase(), id, hidden:false, open:false, isConnected:true, dataset:{}, value:'', children:[], attributes:{}, listeners:{}, rects:[{}],
    classList:{contains:()=>false}, setAttribute(k,v){this.attributes[k]=v}, getAttribute(k){return this.attributes[k]},
    hasAttribute(k){return k in this.attributes}, append(...children){this.children.push(...children)},
    replaceChildren(...children){this.children=[...children]},
    addEventListener(k,f){(this.listeners[k]??=[]).push(f)},
    fire(type,event={}){const e={target:this,button:0,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...event};for(const f of this.listeners[type]||[])f(e);return e},
    showModal(){this.open=true},close(){this.open=false;this.fire('close')},focus(){doc.activeElement=this},
    getClientRects(){return this.hidden?[]:this.rects},closest(sel){if(sel==='[hidden],[inert]')return this.hidden?this:null;if(sel==='a[data-studio-tool]')return this.dataset.studioTool?this:null;return null},
    contains(el){return el===this||this.children.some(c=>c?.contains?.(el))},
    querySelector(sel){if(sel==='summary')return this.children.find(v=>v.tagName==='SUMMARY');if(sel==='.studio-mobile-heading')return this.children.find(v=>v.id==='mobile-heading');return null}
   };nodes.push(x);return x
 }
 const ids=['workspace','studioToolsDialog','studioToolsSearch','studioToolsResults','studioToolsStatus','studioMoreActions','studioMobileMenu','studioMobilePrimary','studioMobilePinned','studioMobileSections','studioMobileRecents','studioMobileRecentsEmpty','studioMobileActions','studioMobileMenuClose','studioToolsClose'];
 const db=Object.fromEntries(ids.map(id=>[id,node(id.includes('Dialog')||id==='studioMobileMenu'?'dialog':'div',id)]));
 const [ws,searchDialog,input,,status,more,drawer]=ids.map(id=>db[id]);
 const summary=node('summary');more.append(summary);const desktop=node('button','desktop'), mobile=node('button','mobile');mobile.setAttribute('data-studio-mobile-menu','');ws.dataset.opsSection='finances';
 let observe, resized;
 const viewport={matches:true,addEventListener(type,f){resized=f}};
 const doc=node('document');Object.assign(doc,{body:node('body'),activeElement:mobile,getElementById:id=>db[id]??null,
  querySelector(sel){if(sel==='dialog[open]')return nodes.find(n=>n.tagName==='DIALOG'&&n.open)||null;return null},querySelectorAll(){return [mobile,desktop]},
  createDocumentFragment:()=>node('div'),createElement:t=>node(t),createElementNS:(_,t)=>node(t)});
 const memory={};const root={document:doc,location:{search:'',href:'https://studio-test.invalid/admin',hash:''},history:{},matchMedia:()=>viewport,requestAnimationFrame:f=>f(),localStorage:{getItem:k=>memory[k]??null,setItem:(k,v)=>memory[k]=v},dispatchEvent(){}};
 new Function('window','MutationObserver','module','URLSearchParams',source)(root,class{constructor(f){observe=f}observe(){}},undefined,Query);
 mobile.fire('click');
 assert(drawer.open,'mobile menu opens');
 const finance=db.studioMobilePrimary.children.find(x=>x.dataset.studioTool==='finances');
 assert(finance?.href==='admin.html?section=finances'&&finance.getAttribute('aria-current')==='page','mobile Finances links directly and marks current');
 mobile.rects=[];viewport.matches=false;resized();
 assert(!drawer.open&&doc.activeElement===desktop,'rotation restores visible equivalent launcher');
 viewport.matches=true;mobile.rects=[{}];mobile.fire('click');db.studioMobileMenuClose.fire('click');
 assert(!drawer.open&&doc.activeElement===mobile,'normal drawer close restores original trigger');
 more.open=true;const settings=node('dialog','settings');settings.open=true;doc.activeElement=settings;
 let e=doc.fire('keydown',{key:'Escape'});
 assert(more.open&&!e.defaultPrevented&&doc.activeElement===settings,'Escape with another modal does not steal focus to More actions');
 settings.open=false;e=doc.fire('keydown',{key:'Escape'});
 assert(!more.open&&e.defaultPrevented&&doc.activeElement===summary,'Escape closes More actions when no modal is open');
 desktop.fire('click');assert(searchDialog.open&&doc.activeElement===input,'desktop search launch focuses input');
 desktop.rects=[];searchDialog.close();
 assert(doc.activeElement===mobile,'search close uses visible fallback if launcher disappears');
 ws.hidden=true;observe();mobile.fire('click');
 assert(!drawer.open,'signed-out state blocks menu');
 return checks;
}


test('mobile Studio menu exposes Finances and restores focus without interfering with other dialogs',()=>{
  suite(readFileSync(path.join(__dirname,'..','studio-navigation.js'),'utf8'));
});
