/* Owner-only locally encrypted document vault (no plaintext or passphrase persisted). */
(() => {
"use strict";
const host=document.getElementById("ownerVault"),space=document.getElementById("workspace");if(!host||!space)return;
const E=(tag,text,c)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(c)x.className=c;return x;},take=r=>{if(r.error)throw Error(r.error.message||"Vault request failed.");return r.data;},enc=new TextEncoder(),dec=new TextDecoder(),magic=enc.encode("MMV1"),max=20*1024*1024,types=new Set(["application/pdf","image/jpeg","image/png","image/webp","text/csv","application/octet-stream"]);
let generation=0;
function msg(x){notice.textContent=x;}
function button(t,fn){const b=E("button",t,"workflow-button");b.type="button";b.onclick=fn;return b;}
function field(t,i){const l=E("label",t);l.append(i);return l;}
const pass=E("input");pass.type="password";pass.autocomplete="off";pass.minLength=12;pass.placeholder="At least 12 characters";const picker=E("input");picker.type="file";picker.accept=".pdf,.jpeg,.jpg,.png,.webp,.csv";const notice=E("p","","workflow-muted");notice.setAttribute("role","status");const list=E("div");
host.append(E("h3","Encrypted document vault"),E("p","Store receipts, statements and tax documents only after encrypting them locally. The server receives encrypted bytes and an opaque file ID, not document contents or filenames. Keep your passphrase somewhere safe: it cannot be recovered by Monse Media or ACE.","workflow-muted"),field("Vault passphrase",pass),field("Choose PDF, image or CSV (up to 20 MB)",picker),button("Encrypt & upload",upload),button("Refresh stored documents",load),button("Lock vault",()=>{pass.value="";picker.value="";list.replaceChildren();msg("Vault locked.");generation++;}),notice,list);
async function owner(){const s=await window.MonseAPI.deliveryClient(),u=take(await s.auth.getUser()).user;if(!u?.email_confirmed_at||!take(await s.from("studio_admins").select("user_id").eq("user_id",u.id).maybeSingle()))throw Error("Verified studio owner sign-in required.");return {s,u,b:s.storage.from("owner-encrypted-vault")};}
function secret(){if(pass.value.length<12)throw Error("Enter a passphrase of at least 12 characters. Use a strong, unique phrase.");return pass.value;}
async function key(p,salt){const seed=await crypto.subtle.importKey("raw",enc.encode(p),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},seed,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
async function encrypt(file,phrase){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),metadata=enc.encode(JSON.stringify({name:file.name.slice(0,255),type:types.has(file.type)?file.type:"application/octet-stream"}));const bytes=new Uint8Array(await file.arrayBuffer()),body=new Uint8Array(4+metadata.length+bytes.length);new DataView(body.buffer).setUint32(0,metadata.length,false);body.set(metadata,4);body.set(bytes,4+metadata.length);const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:magic},await key(phrase,salt),body));const out=new Uint8Array(32+ciphertext.length);out.set(magic,0);out.set(salt,4);out.set(iv,20);out.set(ciphertext,32);return new Blob([out],{type:"application/octet-stream"});}
async function decrypt(blob,phrase){const data=new Uint8Array(await blob.arrayBuffer());if(data.length<52||!magic.every((x,i)=>data[i]===x))throw Error("Unknown vault file format.");let plain;try{plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(20,32),additionalData:magic},await key(phrase,data.slice(4,20)),data.slice(32)));}catch{throw Error("Incorrect passphrase or damaged encrypted file.");}const n=new DataView(plain.buffer).getUint32(0,false);if(n<1||n>4096||4+n>plain.length)throw Error("Invalid document metadata.");const meta=JSON.parse(dec.decode(plain.slice(4,4+n)));return {name:String(meta.name||"document").replace(/[\\\/\x00-\x1f]/g,"_").slice(0,255),blob:new Blob([plain.slice(4+n)],{type:types.has(meta.type)?meta.type:"application/octet-stream"})};}
// Location references reuse the existing MMV1 codec and bucket. Never create a public/signed URL.
const photoID=id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
function assertPhotoAccess(phrase,active){if(space.hidden||typeof active!=="function"||!active())throw Error("Private photo operation was locked.");if(typeof phrase!=="string"||phrase.length<12)throw Error("Enter your vault passphrase.");}
window.MonseLocationPhotoVault=Object.freeze({
  async put(photo,phrase,active){
    assertPhotoAccess(phrase,active);
    if(!(photo instanceof Blob)||photo.type!=="image/jpeg"||photo.size<3||photo.size>2000000)throw Error("Invalid prepared JPG reference.");
    const header=new Uint8Array(await photo.slice(0,3).arrayBuffer());
    if(header[0]!==255||header[1]!==216||header[2]!==255)throw Error("Invalid prepared JPG reference.");
    const {u,b}=await owner();assertPhotoAccess(phrase,active);
    const id=crypto.randomUUID(),file=new File([photo],"location-reference.jpg",{type:"image/jpeg"}),encrypted=await encrypt(file,phrase);
    assertPhotoAccess(phrase,active);
    take(await b.upload(u.id+"/"+id+".vault",encrypted,{contentType:"application/octet-stream",upsert:false}));
    return id;
  },
  async read(id,phrase,active){
    assertPhotoAccess(phrase,active);
    if(!photoID(id))throw Error("Invalid private photo ID.");
    const {u,b}=await owner();assertPhotoAccess(phrase,active);
    const encrypted=take(await b.download(u.id+"/"+id+".vault"));
    assertPhotoAccess(phrase,active);
    if(!encrypted||encrypted.size>2005000)throw Error("Private reference is unavailable.");
    const {name,blob}=await decrypt(encrypted,phrase);
    assertPhotoAccess(phrase,active);
    if(name!=="location-reference.jpg"||blob.type!=="image/jpeg"||blob.size>2000000)throw Error("This encrypted file is not a location reference.");
    return blob;
  }
});
function save(blob,name){const url=URL.createObjectURL(blob),a=E("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function load(){const token=++generation;try{const {u,b}=await owner(),rows=take(await b.list(u.id,{limit:100,sortBy:{column:"created_at",order:"desc"}}));if(token!==generation||space.hidden)return;list.replaceChildren();if(!rows.length)list.append(E("p","No encrypted documents yet.","workflow-muted"));for(const r of rows.filter(x=>/^[0-9a-f-]{36}[.]vault$/.test(x.name))){const row=E("div",null,"workflow-record workflow-row"),path=u.id+"/"+r.name;row.append(E("span","Encrypted document · "+String(r.created_at||"").slice(0,10)),button("Decrypt & download",async()=>{const epoch=generation;try{const phrase=secret();msg("Decrypting locally…");const {b}=await owner(),result=await decrypt(take(await b.download(path)),phrase);if(epoch!==generation||space.hidden)return;save(result.blob,result.name);msg("Decrypted download prepared. Nothing was uploaded in plaintext.");}catch(e){if(epoch===generation)msg(e.message);}}),button("Export encrypted backup",async()=>{try{const {b}=await owner();save(take(await b.download(path)),r.name);}catch(e){msg(e.message);}}),button("Delete",async()=>{if(!confirm("Permanently delete this encrypted document? Keep an encrypted backup if needed."))return;try{const {b}=await owner();take(await b.remove([path]));await load();}catch(e){msg(e.message);}}));list.append(row);}msg("Showing up to 100 encrypted documents. Enter the correct passphrase before decrypting.");}catch(e){if(token===generation)msg(e.message);}}
async function upload(){const token=generation;try{const file=picker.files[0],phrase=secret();if(!file||file.size===0||file.size>max)throw Error("Select a PDF, image or CSV up to 20 MB.");if(!/\.(pdf|jpg|jpeg|png|webp|csv)$/i.test(file.name))throw Error("Unsupported file type.");const {u,b}=await owner();msg("Encrypting in this browser…");const blob=await encrypt(file,phrase);if(token!==generation||space.hidden)return;take(await b.upload(u.id+"/"+crypto.randomUUID()+".vault",blob,{contentType:"application/octet-stream",upsert:false}));picker.value="";pass.value="";await load();msg("Encrypted document saved. Keep your passphrase safely and confirm you can decrypt it.");}catch(e){if(token===generation)msg(e.message);}}
new MutationObserver(()=>{if(space.hidden){generation++;pass.value="";picker.value="";list.replaceChildren();notice.textContent="";}}).observe(space,{attributes:true,attributeFilter:["hidden","class","style"]});
window.addEventListener("pagehide",()=>{generation++;pass.value="";picker.value="";list.replaceChildren();});
})();
