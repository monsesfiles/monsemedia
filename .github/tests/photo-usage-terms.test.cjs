const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const {runInNewContext}=require("node:vm");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const read=file=>readFileSync(join(__dirname,"../..",file),"utf8");
class Element {
 constructor(tag) {this.tag=tag;this.children=[];this.value="";this.events={};this.classList={toggle(){}};}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 addEventListener(name,fn){this.events[name]=fn;}
 querySelectorAll(){return [];}
 setAttribute(){}
 focus(){}
}
const get=(node,fn)=>node instanceof Element?(fn(node)?node:node.children.map(item=>get(item,fn)).find(Boolean)):undefined;
const rights=node=>get(node,e=>e.name==="usage_rights");
const script=(file,scope)=>runInNewContext(read(file),scope);
test("Studio only seeds fresh photography terms; previous and signed agreements are untouched",async()=>{
 const accounts=[{id:"one",preferred_language:"en",email:"test@example.test",active:true},{id:"two",preferred_language:"es",email:"oth@example.test",active:true}];
 const project=(id,service,extra={},editable=true,owner="one")=>({id,owner_id:owner,record:{service,status:"pending",...extra},contractEditable:editable});
 const projects=[
  project("one","Photography"),
  project("two","Photography",{},true,"two"),
  project("three","Graphic Design"),
  project("old","Photography",{contract_text:"Draft",usage_rights:"Prints only."}),
  project("signed","Photography",{signed_at:"2027-01-01",signed_name:"Example Client",signature_contract_text:"Original signed contract."},false)
 ];
 const nodes=Object.fromEntries(["recordsWorkspace","recordsStatus","accountCards","projectCards","galleryCards","recordCounts","addClient"].map(id=>[id,new Element("div")]));
 const calls=[];
 const scope={window:{addEventListener(){}},document:{getElementById:id=>nodes[id],createElement:t=>new Element(t),createTextNode:t=>t},fetch:async(_url,options)=>{calls.push(JSON.parse(options.body).action);return {ok:true,json:async()=>({ok:true,accounts,projects,galleries:[],counts:[]})}}};
 script("photo-usage-terms.js",scope);script("client-records-ui.js",scope);
 await new Promise(setImmediate);
 const [en,es,other,draft,signed]=nodes.projectCards.children;
 const terms=scope.window.MonsePhotoUsage;
 assert.equal(rights(en).value,terms.clause("en"));
 assert.equal(rights(es).value,terms.clause("es"));
 assert.equal(rights(other).value,"");
 assert.equal(rights(draft).value,"Prints only.");
 const add=get(draft,e=>e.tag==="button"&&e.textContent==="Add AI-editing clause");
 await add.onclick();await add.onclick();
 assert.equal(rights(draft).value,"Prints only.\n\n"+terms.clause("en"));
 assert.equal(rights(signed),undefined);
 assert.equal(get(signed,e=>e.tag==="pre").textContent,"Original signed contract.\n\nSigned by Example Client on 2027-01-01");
 assert.deepEqual(calls,["owner-list"]);
});
test("Bilingual draft builder adds only the photography clause and remains a draft",()=>{
 const nodes=new Map();
 const node=id=>{if(!nodes.has(id))nodes.set(id,new Element("div"));return nodes.get(id);};
 const scope={window:{MonsePlanning:{quote:()=>({total:0,deposit:0,afterDeposit:0})}},document:{getElementById:node,createElement:t=>new Element(t)},MutationObserver:class {observe(){}}};
 script("photo-usage-terms.js",scope);script("studio-planning-ui.js",scope);
 node("planningContractPermission").value="private";
 for(const language of ["en","es"]){
  node("planningContractLang").value=language;
  node("planningContractService").value="Photography";
  node("planningContract").events.submit({preventDefault(){}});
  assert.ok(node("planningContractResult").textContent.includes(scope.window.MonsePhotoUsage.clause(language)));
  assert.match(node("planningContractResult").textContent,/DO NOT SIGN|NO FIRMAR/);
  node("planningContractService").value="Videography";
  node("planningContract").events.submit({preventDefault(){}});
  assert.ok(!node("planningContractResult").textContent.includes(scope.window.MonsePhotoUsage.clause(language)));
 }
 for(const name of ["admin.html","client-records.html"]){
  const html=read(name);
  const file=name==="admin.html"?"studio-planning-ui":"client-records-ui";
  assert.ok(html.indexOf('src="photo-usage-terms.js')>=0&&html.indexOf('src="photo-usage-terms.js')<html.indexOf('src="'+file+'.js'));
 }
});
