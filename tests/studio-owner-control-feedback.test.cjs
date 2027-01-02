const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {join}=require('node:path');

function dom(values={}){
 const nodes=new Map(),document={activeElement:null,events:{}};
 const make=(tag='div')=>({
  tag,style:{},dataset:{},hidden:false,disabled:false,value:'',children:[],events:{},
  classList:{toggle(){},add(){}},
  append(...children){this.children.push(...children);for(const c of children)c.parent=this;},
  replaceChildren(...children){this.children=[];this.append(...children);},
  setAttribute(){},closest(sel){for(let n=this;n;n=n.parent)if(sel==='.'+n.className)return n;return null;},
  querySelector(sel){return this.querySelectorAll(sel)[0];},
  querySelectorAll(sel){function walk(e){return e.children.flatMap(c=>[(sel==='input[type=checkbox]'?c.type==='checkbox':sel==='select'?c.tag==='select':sel==='.'+c.className)?[c]:[],walk(c)].flat());}return walk(this);},
  addEventListener(name,f){this.events[name]=f;},focus(){document.activeElement=this;},select(){this.focus();},
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
 });
 document.createElement=make;
 document.body=make('body');
 document.getElementById=id=>{if(!nodes.has(id))nodes.set(id,Object.assign(make(),values[id]||{}));return nodes.get(id);};
 document.addEventListener=(name,f)=>{document.events[name]=f;};
 return document;
}
const script=name=>readFileSync(join(__dirname,'..',name),'utf8');

for(const failReadback of [true,false])test('Portfolio Save '+(failReadback?'stays honest and prevents retry when its readback fails':'confirms verified changes and re-enables picker'),async()=>{
 const document=dom({portfolioPermission:{checked:false}});
 const gallery={id:'g1',title:'Sample',published:true,portfolio_category:'photography',portfolio_permission:'approved'};
 const mocked={
  delivery_galleries:[gallery],projects:[],portfolio_photo_sources:[{id:'p1',file_id:'f1',slot:0,source_type:'delivery',gallery_id:'g1'}],
  portfolio_photos:[{id:'p1',category:'photography',position:1}],portfolio_category_slots:[{category:'photography',capacity:30}],
  delivery_files:[{id:'f1',filename:'Sample.jpg',mime:'image/jpeg',path:'g1/sample.jpg',bytes:1,part_count:1}],
  studio_admins:{user_id:'owner'}
 };
 let removed=0,readbacks=0;
 const ok=data=>({data,error:null});
 const s={
  auth:{getUser:async()=>ok({user:{id:'owner',email_confirmed_at:'yes'}})},
  storage:{from:()=>({list:async()=>ok([]),createSignedUrls:async()=>ok([]),remove:async()=>{removed++;return ok([]);}})},
  from(table){let deleting=false,byGallery=false;const q={
   select(){return q;},order(){return q;},range(){return q;},in(){return q;},eq(key){if(key==='gallery_id')byGallery=true;return q;},
   delete(){deleting=true;return q;},single:async()=>ok({id:'p1'}),maybeSingle:async()=>ok(mocked[table]),
   then(resolve){if(removed&&!deleting&&byGallery&&table==='portfolio_photo_sources'){readbacks++;return resolve(failReadback?{data:null,error:{message:'Fixture read failure'}}:ok([]));}return resolve(ok(removed&&table==='portfolio_photo_sources'?[]:mocked[table]));}
  };return q;}
 };
 runInNewContext(script('portfolio-admin.js'),{document,window:{MonseAPI:{deliveryClient:async()=>s}},location:{search:'?gallery=g1'},URLSearchParams,confirm:()=>true});
 await document.events.DOMContentLoaded();
 const [$,save,picker]=[document.getElementById,document.getElementById('portfolioSave'),document.getElementById('portfolioGallery')];
 const checkbox=$('portfolioPicker').querySelector('input[type=checkbox]');
 assert.equal(checkbox.checked,true);
 checkbox.checked=false;checkbox.events.change();
 assert.equal(save.disabled,false);
 await save.events.click();
 assert.equal(readbacks,1);
 if(!failReadback){
  assert.match($('portfolioSaveStatus').textContent,/Portfolio published successfully: 0 added, 1 removed/);
  assert.equal(picker.disabled,false);
  assert.equal($('portfolioEditor').hidden,false);
  assert.equal(save.disabled,true);
  return;
 }
 assert.match($('portfolioSaveStatus').textContent,/Couldn’t verify the portfolio after Save.*1 removed.*Reload this page/);
 assert.doesNotMatch($('portfolioSaveStatus').textContent,/published successfully/);
 assert.equal(picker.disabled,true);
 assert.equal(save.disabled,true);
 assert.equal($('portfolioEditor').hidden,true);
 await save.events.click();
 assert.equal(removed,1);
});

test('Palette Copy cleans up and restores focus when both clipboard APIs fail',async()=>{
 const document=dom();
 document.execCommand=()=>{throw Error('clipboard blocked');};
 runInNewContext(script('studio-palette.js'),{document,navigator:{clipboard:{writeText:async()=>{throw Error('denied');}}}});
 const copy=document.getElementById('copyAll');copy.focus();
 await copy.events.click();
 assert.equal(document.activeElement,copy);
 assert.equal(document.body.children.length,0);
 assert.match(document.getElementById('paletteStatus').textContent,/Copy unavailable\. HEX codes: #21131B/);
 document.execCommand=()=>true;
 await copy.events.click();
 assert.equal(document.getElementById('paletteStatus').textContent,'Palette copied.');
 assert.equal(document.activeElement,copy);
 assert.equal(document.body.children.length,0);
});
