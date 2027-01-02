"use strict";
(()=>{
 const $=id=>document.getElementById(id), val=id=>$(id).value.trim(), money=c=>(Number(c)/100).toLocaleString("en-US",{style:"currency",currency:"USD"}), cents=id=>Math.round(Number(val(id))*100);
 const services={
  Photography:["Wedding","Graduation","Birthday","Quinceañera","Sweet Sixteen","Baby Shower","Gender Reveal","Anniversary","Private Party","Religious Celebration","Corporate Event","Community Event","Grand Opening","Individual Portrait","Couples & Engagement","Family","Maternity","Commercial & Business","Product","Fashion & Editorial","Concert & Live Entertainment","Creative & Conceptual","Real Estate","Automotive","Restaurant & Food"],
  Videography:["Wedding","Event","Commercial & Promotional","Music Video","Social Media Content","Automotive","Creative & Cinematic"],
  "Graphic Design":["Logo Design","Brand Identity & Branding","Print & Marketing Materials","Digital & Social Media Design","Custom Graphic Design"],
  Website:["Custom Website Design & Development","Website Redesign","Website Maintenance & Management","E-commerce Website Development"]
 };
 const label=(service,category)=>[service,category].filter(Boolean).join(" · ");
 const origin=p=>p?.inquiry_origin==="studio"?"Started by you":p?.inquiry_origin==="customer"?"Started by customer":"Origin not recorded";
 let s,projects=[],contacts=new Map(),selected=null,inflight=false,createId=null,activeLink="";
 const take=r=>{if(r.error)throw Error(r.error.message||"Request failed");return r.data;};
 const status=(id,message,error=false)=>{$(id).textContent=message;$(id).classList.toggle("sc-status-error",error);};
 const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 function options(el,items){el.replaceChildren(...items.map(t=>{let o=document.createElement("option");o.value=t;o.textContent=t;return o;}));}
 function defaults(){const service=val("scService"),category=val("scCategory");$("scRate").value=service==="Photography"?(["Quinceañera","Sweet Sixteen","Commercial & Business"].includes(category)?150:category==="Birthday"?120:100):service==="Videography"?150:service==="Website"?500:0;recalculate();}
 function categoryChoices(){options($("scCategory"),services[val("scService")]);defaults();}
 function quote(){const estimate=Math.round(Number(val("scRate"))*Number(val("scHours"))*100)+cents("scExtras"),total=val("scOverride")===""?estimate:cents("scOverride"),deposit=val("scDeposit")===""?Math.round(total*.25):cents("scDeposit"),paid=cents("scPaid");return {estimate,total,deposit,paid};}
 function recalculate(){const q=quote();$("scEstimate").textContent=money(q.estimate);$("scTotal").textContent=money(q.total);$("scDepositPreview").textContent=money(q.deposit);$("scBalance").textContent=money(Math.max(0,q.total-q.paid));}
 function phone(v){const x=v.replace(/[^0-9+]/g,"");const out=x.startsWith("+")?x:x.length===10?"+1"+x:x.length===11&&x.startsWith("1")?"+"+x:"";if(!/^\+[1-9][0-9]{7,14}$/.test(out))throw Error("Enter a US phone number or international number with country code.");return out;}
 function expiryActive(c){return Boolean(c?.expires_at&&Date.parse(c.expires_at)>Date.now());}
 function resetLink(){activeLink="";$("scLink").value="";$("scSMS").removeAttribute("href");$("scLinkBox").hidden=true;}
 async function requireOwner(){const user=take(await s.auth.getUser()).user;if(!user?.email_confirmed_at)throw Error("Sign in using your verified owner account.");if(!take(await s.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle()))throw Error("Studio owner access required.");}
 async function fetchAll(table,cols){const rows=[];for(let i=0;i<20000;i+=500){const page=take(await s.from(table).select(cols).order(table==="projects"?"id":"project_id").range(i,i+499));rows.push(...page);if(page.length<500)return rows;}throw Error("Too many projects to load safely.");}
 async function load(){await requireOwner();const [p,c]=await Promise.all([fetchAll("projects","id,name,email,service,event_type,event_date,status,created_at,inquiry_origin"),fetchAll("studio_service_contacts","project_id,phone,expires_at")]);projects=p.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));contacts=new Map(c.map(x=>[x.project_id,x]));paintList();}
 function paintList(){const search=val("scSearch").toLowerCase(),filter=val("scFilter"),visible=projects.filter(p=>{const c=contacts.get(p.id),complete=["delivered","declined","cancelled"].includes(p.status);if(filter==="invited"&&!expiryActive(c)||filter==="active"&&complete||filter==="completed"&&!complete)return false;return [p.name,p.email,p.event_type,p.service,c?.phone,origin(p)].join(" ").toLowerCase().includes(search);});$("scList").replaceChildren();if(!visible.length){$("scList").textContent="No matching client services.";return;}for(const p of visible){const b=document.createElement("button"),name=document.createElement("strong"),sub=document.createElement("small");b.type="button";b.className="sc-row";name.textContent=p.name;sub.textContent=label(p.service,p.event_type)+" · "+p.status.replaceAll("_"," ")+" · "+origin(p)+(expiryActive(contacts.get(p.id))?" · Invitation active":"");b.append(name,sub);b.addEventListener("click",()=>choose(p));$("scList").append(b);}}
 const invitePending=new Set();
 function syncInviteActions(){
  const c=selected&&contacts.get(selected.id),busy=selected&&invitePending.has(selected.id);
  $("scGenerate").disabled=!c||selected.status==="cancelled"||!!busy;
  $("scRevoke").disabled=!expiryActive(c)||!!busy;
 }
 function choose(p){selected=p;resetLink();const c=contacts.get(p.id);$("scProfile").hidden=false;$("scProfileTitle").textContent=p.name;$("scProfileDetails").textContent=[label(p.service,p.event_type),p.event_date,c?.phone,p.email,origin(p)].filter(Boolean).join(" · ");$("scInviteStatus").textContent=expiryActive(c)?"Invitation active until "+new Date(c.expires_at).toLocaleString("en-US",{timeZone:"America/Chicago"}):"No active service invitation.";syncInviteActions();$("scReview").href="admin.html?section=business&project="+encodeURIComponent(p.id)+"#studioProjects";status("scInviteFeedback",c?"":"This existing project has no invitation phone record. Start a new service to reuse the client, or add a phone below to enable invitations.");if(!c){const field=document.createElement("input");field.type="tel";field.placeholder="Client phone number";field.setAttribute("aria-label","Client invitation phone");const add=document.createElement("button");add.type="button";add.className="sc-secondary";add.textContent="Add phone to existing project";add.onclick=async()=>{try{await requireOwner();take(await s.from("studio_service_contacts").insert({project_id:p.id,phone:phone(field.value)}).select("project_id").single());await load();choose(p);}catch(e){status("scInviteFeedback",e.message,true);}};$("scInviteFeedback").append(document.createElement("br"),field,add);}$("scProfile").scrollIntoView({block:"nearest"});}
 function newForm(p){$("scForm").reset();createId=null;options($("scService"),Object.keys(services));categoryChoices();$("scReceived").value=today();if(p){$("scName").value=p.name||"";$("scEmail").value=p.email||"";$("scPhone").value=contacts.get(p.id)?.phone||"";if(services[p.service]){$("scService").value=p.service;categoryChoices();if(services[p.service].includes(p.event_type)){$("scCategory").value=p.event_type;defaults();}}}$("scEditorTitle").textContent=p?"Start another service for "+p.name:"Start a new service";status("scFormStatus","");recalculate();$("scEditor").scrollIntoView({block:"start"});$("scName").focus();}
 async function create(e){e.preventDefault();if(inflight)return;try{inflight=true;$("scCreate").disabled=true;await requireOwner();const q=quote(),p=phone(val("scPhone"));if(!Number.isSafeInteger(q.total)||q.total<0||q.total>100000000||q.deposit<0||q.deposit>q.total||q.paid<0||q.paid>q.total)throw Error("Check quote, deposit, and payment amounts.");if(q.paid>0&&(!$("scConfirmPaid").checked||!val("scReceived")))throw Error("Verify the payment and enter its received date.");createId??=crypto.randomUUID();const id=createId;status("scFormStatus","Saving private service…");const existing=take(await s.from("studio_service_contacts").select("project_id").eq("project_id",id).maybeSingle());if(!existing)take(await s.rpc("studio_start_service",{p_id:id,p_name:val("scName"),p_phone:p,p_email:val("scEmail"),p_service:val("scService"),p_category:val("scCategory"),p_date:val("scDate")||null,p_scope:val("scScope"),p_total:q.total,p_deposit:q.deposit,p_note:val("scNote"),p_paid:q.paid,p_method:val("scMethod"),p_received:q.paid?val("scReceived"):null}));await load();const saved=projects.find(x=>x.id===id);if(!saved)throw Error("Saved service could not be confirmed. Retry without duplicating it.");newForm();status("scFormStatus","Service created. Generate an invitation when ready.");choose(saved);}catch(err){status("scFormStatus",err.message,true);}finally{inflight=false;$("scCreate").disabled=false;}}
 const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
 const inviteText=()=> "Hello "+selected.name+"! Your Monse Media "+selected.event_type+" service is ready for review. Open your private service summary: "+activeLink+". Please contact me if you have any questions.";
 async function generate(){
  const p=selected,id=p?.id;
  if(!id||p.status==="cancelled"||!contacts.has(id)||invitePending.has(id))return;
  invitePending.add(id);syncInviteActions();
  const current=()=>selected?.id===id&&!$("scWorkspace").hidden;
  try{
   await requireOwner();
   if(!current())return;
   const token=hex(crypto.getRandomValues(new Uint8Array(32)));
   const hash=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
   if(!current())return;
   const expires=new Date(Date.now()+7*86400000).toISOString();
   const saved=take(await s.from("studio_service_contacts").update({token_hash:hash,expires_at:expires}).eq("project_id",id).select("project_id,expires_at,phone").single());
   contacts.set(id,saved);
   paintList();
   if(!current())return;
   activeLink=new URL("service.html#token="+token,location.href).href;
   $("scLink").value=activeLink;
   $("scSMS").href="sms:"+saved.phone+"?body="+encodeURIComponent(inviteText());
   $("scLinkBox").hidden=false;
   $("scInviteStatus").textContent="Invitation active for 7 days.";
   status("scInviteFeedback","Invitation generated. Open Messages or copy the link; no text was sent automatically.");
  }catch(e){if(current())status("scInviteFeedback",e.message,true);}
  finally{invitePending.delete(id);syncInviteActions();}
 }
 async function revoke(){
  const id=selected?.id;
  if(!id||!expiryActive(contacts.get(id))||invitePending.has(id))return;
  invitePending.add(id);syncInviteActions();
  const current=()=>selected?.id===id&&!$("scWorkspace").hidden;
  try{
   await requireOwner();
   if(!current())return;
   take(await s.from("studio_service_contacts").update({token_hash:null,expires_at:null}).eq("project_id",id).select("project_id").single());
   contacts.set(id,{...contacts.get(id),expires_at:null});
   paintList();
   if(current()){choose(selected);status("scInviteFeedback","Invitation revoked.");}
  }catch(e){if(current())status("scInviteFeedback",e.message,true);}
  finally{invitePending.delete(id);syncInviteActions();}
 }
 async function copy(text){try{await navigator.clipboard.writeText(text);status("scInviteFeedback","Copied.");}catch{status("scInviteFeedback","Select and copy the link manually.",true);}}
 async function main(){try{s=await window.MonseAPI.deliveryClient();await load();$("scLoading").hidden=true;$("scWorkspace").hidden=false;options($("scService"),Object.keys(services));categoryChoices();$("scReceived").value=today();$("scService").onchange=categoryChoices;$("scCategory").onchange=defaults;for(const id of ["scRate","scHours","scExtras","scOverride","scDeposit","scPaid"])$(id).addEventListener("input",recalculate);$("scSearch").oninput=paintList;$("scFilter").onchange=paintList;$("scNew").onclick=()=>newForm();$("scReuse").onclick=()=>newForm(selected);$("scForm").onsubmit=create;$("scGenerate").onclick=generate;$("scRevoke").onclick=revoke;$("scCopy").onclick=()=>copy(activeLink);$("scCopyText").onclick=()=>copy(inviteText());if(new URLSearchParams(location.search).has("new"))newForm();s.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT")location.replace("admin.html");});}catch(e){$("scLoading").hidden=true;$("scDenied").hidden=false;$("scDeniedMessage").textContent=e.message;}}
 addEventListener("pagehide",()=>{resetLink();$("scWorkspace").hidden=true;});addEventListener("pageshow",e=>{if(e.persisted)location.reload();});void main();
})();
