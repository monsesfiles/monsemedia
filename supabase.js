/* Monse Media — Supabase browser adapter. No privileged keys. */
"use strict";
(() => {
 const URL_BASE="https://shbecujbizdpikbdgqgb.supabase.co";
 const PUBLIC_KEY="sb_publishable_DJkpEFKlgkv30y6YHZep2A_5xSxiTmc";
 let clientPromise;
 let recoveryUserId=null;
 class ApiError extends Error { constructor(message,status=0){super(message);this.status=status;this.name="ApiError";} }
 const isConfigured=()=>location.protocol==="https:"||["localhost","127.0.0.1"].includes(location.hostname);
 function db(){
  if(!isConfigured()) return Promise.reject(new ApiError("Open this website over HTTPS."));
  if(!clientPromise) clientPromise=new Promise((resolve,reject)=>{
   const script=document.createElement("script");
   script.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/dist/umd/supabase.js";
   script.onload=()=>{try{
    const ownerPage=/^\/(admin(?:-clients|-deliveries)?|portfolio-admin|portfolio-editor|palettes)(?:\.html)?\/?$/.test(location.pathname);
    const client=window.supabase.createClient(URL_BASE,PUBLIC_KEY,{auth:{flowType:"pkce",detectSessionInUrl:!ownerPage,...(ownerPage?{storageKey:"monse-studio-data-auth-v1"}:{})}});
    client.auth.onAuthStateChange((event,session)=>{
      if(event==="PASSWORD_RECOVERY") recoveryUserId=session?.user?.id||null;
      else if(event==="SIGNED_OUT" || (session?.user?.id && recoveryUserId && session.user.id!==recoveryUserId)) recoveryUserId=null;
    });
    resolve(client);
   }catch(e){reject(e);}};
   script.onerror=()=>reject(new ApiError("Unable to load secure account services."));
   document.head.append(script);
  });
  return clientPromise;
 }
 // Client-facing pages use the verified Cloudflare service, not Supabase.
 const cloudflareClient=location.origin==="https://monsemedia.pages.dev"&&/^\/(client|dashboard|client-gallery|client-settings|booking|reset-password)(?:\.html)?\/?$/.test(location.pathname);
 async function cfHealth(options={}){
  const r=await fetch("/api/client-records",{credentials:"same-origin",cache:"no-store",signal:options.signal,redirect:"error"});
  const x=await r.json().catch(()=>null);
  if(!r.ok||x?.mode!=="cloudflare"||x.ready!==true)throw new ApiError(x?.error||"Client account services are temporarily unavailable.",r.status);
  return x;
 }
 async function cfAccount(path,method="GET",data={},options={}){
  if(path==="/register"||path.startsWith("/password/recovery/"))throw new ApiError("Request an activation code from Monse to set up or recover your account.",400);
  const r=await fetch("/api/client-records",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},signal:options.signal,body:JSON.stringify({action:"account",path,method,data,project:options.project})});
  const x=await r.json().catch(()=>null);if(!r.ok||!x)throw new ApiError(x?.error||"Client service unavailable.",r.status);return x;
 }
 function take(result){if(result.error)throw new ApiError(result.error.message||"Request failed.",result.error.status||0);return result.data;}
 async function current(s){
  const result=await s.auth.getUser();
  // Supabase's missing-session error is an expected signed-out state, not a technical failure.
  if(result.error&&(result.error.name==="AuthSessionMissingError"||result.error.code==="session_not_found"||result.error.message==="Auth session missing!"))throw new ApiError("Please sign in to your verified account.",401);
  const u=take(result)?.user;
  if(!u||!u.email_confirmed_at)throw new ApiError("Please sign in to your verified account.",401);
  return u;
 }
 async function profile(s,u){
  let row=take(await s.from("client_profiles").select("*").eq("account_id",u.id).maybeSingle());
  if(!row){const m=u.user_metadata||{};row=take(await s.from("client_profiles").upsert({account_id:u.id,first_name:String(m.first_name||"").slice(0,80),last_name:String(m.last_name||"").slice(0,80)},{onConflict:"account_id",ignoreDuplicates:true}).select().maybeSingle())||take(await s.from("client_profiles").select("*").eq("account_id",u.id).single());}
  return {...row,id:u.id,email:u.email,emailVerified:true,emailChangePending:!!u.new_email};
 }
 async function prefs(s,u){return take(await s.from("email_preferences").select("week_before,day_before,morning_of").eq("account_id",u.id).maybeSingle())||{week_before:false,day_before:false,morning_of:false};}
 async function checkHealth(options={}){if(cloudflareClient)return cfHealth(options);const s=await db();if(take(await s.rpc("studio_health"))!==true)throw new ApiError("Database unavailable.");return {connected:true,database:"postgresql",clientAccounts:true,emailConfigured:true};}
 async function account(path,method="GET",data={},options={}){
  if(cloudflareClient)return cfAccount(path,method,data,options);
  const s=await db();
  if(method==="POST"&&path==="/register"){take(await s.auth.signUp({email:data.email,password:data.password,options:{emailRedirectTo:new URL("client.html",location.href).href,data:{first_name:data.first_name||"",last_name:data.last_name||""}}}));return {ok:true};}
  if(method==="POST"&&path==="/login"){take(await s.auth.signInWithPassword({email:data.email,password:data.password}));try{await current(s);}catch(e){await s.auth.signOut();throw e;}return {ok:true};}
  if(method==="POST"&&path==="/logout"){take(await s.auth.signOut());return {ok:true};}
  if(method==="POST"&&path==="/password/recovery/request"){take(await s.auth.resetPasswordForEmail(data.email,{redirectTo:new URL("reset-password.html",location.href).href}));return {ok:true};}
  if(method==="POST"&&path==="/password/recovery/verify"){
   const u=await current(s);
   if(!recoveryUserId||recoveryUserId!==u.id)throw new ApiError("Invalid or expired recovery link.",403);
   return {ok:true,recoveryAuthorized:true};
  }
  if(method==="POST"&&path==="/password/recovery/complete"){
   const u=await current(s);
   if(!recoveryUserId||recoveryUserId!==u.id)throw new ApiError("Invalid or expired recovery link.",403);
   if(typeof data.new_password!=="string"||data.new_password.length<12)throw new ApiError("Use at least 12 characters.",400);
   take(await s.auth.updateUser({password:data.new_password}));
   recoveryUserId=null;
   await s.auth.signOut({scope:"global"});
   return {ok:true};
  }
  if(method==="GET"&&path==="/session"){const u=await current(s);return {ok:true,authenticated:true,profile:await profile(s,u)};}
  const u=await current(s);
  if(method==="GET"&&path==="/settings"){
   const pending=take(await s.from("account_deletion_requests").select("requested_at").eq("account_id",u.id).maybeSingle());
   return {authenticated:true,profile:await profile(s,u),email_preferences:await prefs(s,u),deletionPending:!!pending,capabilities:{profile:true,email:true,password:true,notifications:true,deletion:true,emailReminders:true}};
  }
  if(method==="POST"&&path==="/profile"){
   const first=String(data.first_name||"").trim(),last=String(data.last_name||"").trim();
   if(!first||!last||first.length>80||last.length>80||!["en","es"].includes(data.preferred_language))throw new ApiError("Invalid profile details.");
   await profile(s,u);take(await s.from("client_profiles").update({first_name:first,last_name:last,preferred_language:data.preferred_language}).eq("account_id",u.id).select().single());return {ok:true};
  }
  if(method==="POST"&&path==="/notifications"){
   const v=data.email_preferences||{};if(!["week_before","day_before","morning_of"].every(k=>typeof v[k]==="boolean"))throw new ApiError("Invalid reminder preferences.");
   take(await s.from("email_preferences").upsert({account_id:u.id,week_before:v.week_before,day_before:v.day_before,morning_of:v.morning_of,updated_at:new Date().toISOString()}));return {ok:true};
  }
  if(method==="POST"&&["/password","/email"].includes(path)){
   if(typeof data.current_password!=="string"||!data.current_password)throw new ApiError("Current password required.");
   take(await s.auth.signInWithPassword({email:u.email,password:data.current_password}));
   if(path==="/password"){if(typeof data.new_password!=="string"||data.new_password.length<12)throw new ApiError("Use at least 12 characters.");take(await s.auth.updateUser({password:data.new_password}));}
   else{take(await s.auth.updateUser({email:String(data.new_email||"").trim()},{emailRedirectTo:new URL("client.html",location.href).href}));}
   return {ok:true};
  }
  if(method==="POST"&&path==="/deletion-request"){
   if(data.acknowledge!==true||typeof data.current_password!=="string"||!data.current_password)throw new ApiError("Confirm your request and enter your current password.");
   take(await s.auth.signInWithPassword({email:u.email,password:data.current_password}));
   const existing=take(await s.from("account_deletion_requests").select("account_id").eq("account_id",u.id).maybeSingle());
   if(!existing)take(await s.from("account_deletion_requests").insert({account_id:u.id}));
   return {ok:true};
  }
  if(method==="GET"&&path==="/galleries"){const rows=take(await s.from("projects").select("*,appointments(*)").eq("account_id",u.id).eq("published",true).not("signed_at","is",null));return {authenticated:true,profile:await profile(s,u),collections:await Promise.all(rows.map(async p=>{const files=await galleryFiles(s,p.id);return {...p,appointment:Array.isArray(p.appointments)?p.appointments[0]:p.appointments,fileCount:files.length,coverUrl:files.find(f=>f.previewUrl)?.previewUrl};}))};}
  const galleryMatch=/^\/projects\/([0-9a-f-]{36})\/(gallery|download-link)$/.exec(path);
  if(galleryMatch){const p=await ownedProject(s,u,galleryMatch[1]);if(!p.published||!p.signed_at)throw new ApiError("Gallery unavailable.",403);if(galleryMatch[2]==="download-link"&&method==="POST")return galleryDownload(s,p,data.fileId);if(method==="GET"&&galleryMatch[2]==="gallery")return {project:p,files:await galleryFiles(s,p.id)};}
  if(method==="GET"&&path==="/dashboard"){
   const p=await profile(s,u), rows=take(await s.from("projects").select("*,appointments(*)").eq("account_id",u.id).order("created_at",{ascending:false}));
   const upcoming=[],past=[],requests=[];
   for(const row of rows){const a=Array.isArray(row.appointments)?row.appointments[0]:row.appointments;const item={...row,appointment:a||null};if(a?.status==="confirmed"&&Date.parse(a.starts_at)>Date.now())upcoming.push(item);else if(a?.status==="completed"||row.status==="delivered"){if(row.published&&row.signed_at){const files=await galleryFiles(s,row.id);item.fileCount=files.length;item.coverUrl=files.find(f=>f.mime?.startsWith("image/")&&f.previewUrl)?.previewUrl||null;}past.push(item);}else requests.push(item);}
   const draft=await s.from("client_booking_drafts").select("updated_at").eq("account_id",u.id).maybeSingle();
   return {ok:true,authenticated:true,profile:p,upcoming,past,requests,bookingDraft:draft.error?null:draft.data,email_preferences:await prefs(s,u),capabilities:{emailReminders:true,sessionDetails:true}};
  }
  if(method==="POST"&&path==="/inquiries"){
   if(data.booking_acknowledgment!==true)throw new ApiError("Please acknowledge this booking request.");
   const p=await profile(s,u);
   const row={account_id:u.id,name:[p.first_name,p.last_name].filter(Boolean).join(" ")||u.email,email:u.email,service:data.service,event_type:data.event_type||"Custom project",event_date:data.event_date||null,event_date_end:data.event_date_end||null,event_time:data.event_time||null,event_location:data.event_location||null,event_address:data.event_address||null,pinterest:data.pinterest||null,timezone:data.timezone||"America/Chicago",message:data.message};
   const references=Array.isArray(data.reference_files)?data.reference_files:[];
   const extensionTypes={jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",heic:"image/heic",heif:"image/heif"};
   const extensions={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/heic":"heic","image/heif":"heif"};
   const typeFor=f=>f.type||extensionTypes[String(f.name).split(".").pop().toLowerCase()];
   if(references.length>10||references.some(f=>!(f instanceof File)||!extensions[typeFor(f)]||f.size<=0||f.size>10485760))throw new ApiError("Choose up to 10 supported inspiration images, each up to 10 MB.");
   if(row.pinterest){let link;try{link=new URL(row.pinterest);}catch{throw new ApiError("Invalid Pinterest link.");}if(link.protocol!=="https:"||link.username||link.password||row.pinterest.length>2048||!(link.hostname==="pin.it"||link.hostname==="pinterest.com"||link.hostname.endsWith(".pinterest.com")||link.hostname==="pinterest.co.uk"||link.hostname.endsWith(".pinterest.co.uk")))throw new ApiError("Invalid Pinterest link.");}
   const saved=take(await s.from("projects").insert(row).select("id").single());
   let uploaded=0,failed=0;
   for(const file of references){
     const mime=typeFor(file),path=saved.id+"/"+crypto.randomUUID()+"."+extensions[mime],bucket=s.storage.from("booking-references");
     try{
       take(await bucket.upload(path,file,{contentType:mime,upsert:false}));
       const entry=await s.from("files").insert({project_id:saved.id,kind:"reference",stored:"booking-references/"+path,filename:file.name.slice(0,200),mime,bytes:file.size});
       if(entry.error){await bucket.remove([path]);take(entry);}
       uploaded++;
     }catch(error){failed++;console.warn("One inspiration upload could not be completed.");}
   }
   let emailPreferencesSaved=false;
   if(data.email_preferences){const v=data.email_preferences;const result=await s.from("email_preferences").upsert({account_id:u.id,week_before:v.week_before===true,day_before:v.day_before===true,morning_of:v.morning_of===true,updated_at:new Date().toISOString()});emailPreferencesSaved=!result.error;}
   return {ok:true,id:saved.id,emailPreferencesSaved,referenceUploads:{uploaded,failed}};
  }
  throw new ApiError("This feature is not yet migrated.",501);
 }
 async function signedFile(s,file,download=false){const ref=file.kind==="reference"&&file.stored.startsWith("booking-references/");return take(await s.storage.from(ref?"booking-references":"client-files").createSignedUrl(ref?file.stored.slice("booking-references/".length):file.stored,300,download?{download:file.filename}:{})).signedUrl;}
 async function galleryFiles(s,id){const rows=take(await s.from("files").select("*").eq("project_id",id).eq("kind","gallery"));return Promise.all(rows.map(async f=>({...f,mimeType:f.mime,previewUrl:/^(image|video)\//.test(f.mime||"")?await signedFile(s,f):null})));}
 async function ownedProject(s,u,id){return take(await s.from("projects").select("*").eq("id",id).eq("account_id",u.id).single());}
 async function galleryDownload(s,project,fileId){if(!project.published||!project.signed_at)throw new ApiError("Gallery unavailable.",403);if(fileId==="all")throw new ApiError("Please download individual files; ZIP downloads are not yet migrated.",501);const file=take(await s.from("files").select("*").eq("project_id",project.id).eq("id",fileId).eq("kind","gallery").single());return {url:await signedFile(s,file,true)};}
 async function clientProject(path,method,data,options={}){
 if(cloudflareClient)return cfAccount(path.slice("/api/client".length),method,data,options);
 const s=await db(),u=await current(s),p=await ownedProject(s,u,options.project);
 if(path==="/api/client/project"&&method==="GET")return {project:p,files:p.published&&p.signed_at?await galleryFiles(s,p.id):[]};
 if(path==="/api/client/sign"&&method==="POST"){take(await s.rpc("studio_sign_contract",{p_project:p.id,p_name:data.signedName,p_agree:data.agree,p_contract:data.contractText}));return {ok:true};}
 if(path==="/api/client/download-link"&&method==="POST")return galleryDownload(s,p,data.fileId);
 throw new ApiError("This project feature is not yet migrated.",501);
 }
 async function requireAdmin(s){const u=await current(s);const row=take(await s.from("studio_admins").select("user_id").eq("user_id",u.id).maybeSingle());if(!row)throw new ApiError("Administrator access denied.",403);return u;}
 async function admin(path,method,data={}){
  if(method==='POST'&&/^\/api\/admin\/projects\/[0-9a-f-]{36}\/appointment(?:\/cancel)?$/.test(path)){
   if(!window.MonseStudioBookings)throw new ApiError('Studio booking authority could not be verified. No changes were made.',503);
   const mode=await window.MonseStudioBookings.mode();
   if(mode!=='legacy')throw new ApiError(mode==='native'?'Use Studio Sessions to change this booking.':'Booking changes are paused. No changes were made.',409);
  }
  const s=await db();
  if(path==="/api/admin/login"&&method==="POST"){take(await s.auth.signInWithPassword({email:data.email,password:data.password}));try{await requireAdmin(s);}catch(e){await s.auth.signOut();throw e;}return {ok:true};}
  if(path==="/api/admin/logout"&&method==="POST"){take(await s.auth.signOut());return {ok:true};}
  await requireAdmin(s);
  if(path==="/api/admin/inquiries/import"&&method==="POST"){
   const clean=k=>String(data?.[k]??"").trim(),name=clean("name"),email=clean("email").toLowerCase(),service=clean("service"),event_type=clean("event_type")||"Custom project",event_date=clean("event_date")||null,event_location=clean("event_location")||null,message=clean("message");
   if(!name||name.length>120||!email||email.length>254||!/^([^\s@,;<>]+)@([^\s@,;<>]+)\.[^\s@,;<>]+$/.test(email)||!service||service.length>80||event_type.length>100||event_location?.length>200||!message||message.length>5000||(event_date&&!/^\d{4}-\d{2}-\d{2}$/.test(event_date)))throw new ApiError("Check inquiry details.",400);
   const same=take(await s.from("projects").select("id").eq("email",email).eq("name",name).eq("message",message).eq("service",service).limit(1));
   if(same.length)return {ok:true,existing:true,id:same[0].id};
   const saved=take(await s.from("projects").insert({account_id:null,name,email,service,event_type,event_date,event_location,message,status:"pending",published:false}).select("id").single());
   return {ok:true,id:saved.id,existing:false};
  }
  if(path==="/api/admin/projects"&&method==="GET")return take(await s.from("projects").select("*").order("created_at",{ascending:false}));
  const match=/^\/api\/admin\/projects\/([0-9a-f-]{36})(?:\/(.*))?$/.exec(path);
  if(!match)throw new ApiError("Unknown administrator endpoint.",404);
  const [,id,action]=match;
  const project=take(await s.from("projects").select("*").eq("id",id).single());
  if(!action&&method==="GET"){
   const appointment=take(await s.from("appointments").select("*").eq("project_id",id).maybeSingle());
   const files=take(await s.from("files").select("*").eq("project_id",id));
   const preferences=project.account_id?take(await s.from("email_preferences").select("week_before,day_before,morning_of").eq("account_id",project.account_id).maybeSingle()):null;
   const attempts=appointment?take(await s.from("email_reminders").select("kind,status,due_at,sent_at").eq("appointment_id",appointment.id).eq("appointment_revision",appointment.revision)):[];
   const clientHistory=project.account_id?take(await s.from("projects").select("service,event_date,status").eq("account_id",project.account_id).neq("id",id).order("created_at",{ascending:false}).limit(100)):[];
   return {project,appointment,files,email_preferences:preferences,email_reminders:Object.fromEntries(attempts.map(r=>[r.kind,r])),reminder_email:project.email,clientHistory,capabilities:{appointments:true,emailReminders:true}};
  }
  if(action==="decision"&&method==="POST"){
   if(project.signed_at||project.status==="cancelled"||!["approved","more_info","declined"].includes(data.decision))throw new ApiError("Invalid project decision.",400);
   const update={status:data.decision};
   if(data.decision==="approved"){
    const fields=["quote","duration","deliverables","turnaround","cancellation","usage_rights"];
    for(const key of fields){if(typeof data[key]!=="string"||!data[key].trim()||data[key].length>2000)throw new ApiError("Complete all contract terms.");update[key]=data[key].trim();}
    update.contract_text=["MONSE MEDIA — PROJECT AGREEMENT",...fields.map(key=>key.replaceAll("_"," ").toUpperCase()+": "+update[key])].join("\n\n");
   }
   return {ok:true,project:take(await s.from("projects").update(update).eq("id",id).is("signed_at",null).select().single())};
  }
  if(action==="appointment"&&method==="POST"){take(await s.rpc("studio_schedule_appointment",{p_project:id,p_date:data.date,p_time:data.time,p_timezone:data.timezone,p_location:data.location}));return {ok:true};}
  if(action==="appointment/cancel"&&method==="POST"){const mode=data?.mode;if(!["inquiry","session"].includes(mode))throw new ApiError("Refresh the page and choose a cancellation action.",400);const result=take(await s.rpc("studio_cancel_booking",{p_project:id,p_mode:mode}));if(result!==mode+"_cancelled")throw new ApiError("Cancellation could not be confirmed.");return {ok:true,result};}
  if(action==="files"&&method==="POST"){
   if(project.published)throw new ApiError("Gallery already published.");
   const files=data.getAll("files");if(!files.length)throw new ApiError("Select files.");
   let count=0;
   for(const file of files){if(!file.size||file.size>50*1024*1024||!(/^(image\/(jpeg|png|webp|gif)|video\/(mp4|quicktime)|application\/pdf)$/).test(file.type))throw new ApiError("Unsupported file type or file exceeds 50 MB.");
    const stored=id+"/"+crypto.randomUUID();
    take(await s.storage.from("client-files").upload(stored,file,{contentType:file.type,upsert:false}));
    const inserted=await s.from("files").insert({project_id:id,kind:"gallery",stored,filename:file.name,mime:file.type,bytes:file.size});if(inserted.error){await s.storage.from("client-files").remove([stored]);take(inserted);}count++;
   }return {ok:true,count};
  }
  if(action==="publish"&&method==="POST"){if(!project.signed_at)throw new ApiError("A signed contract is required.");const files=take(await s.from("files").select("id").eq("project_id",id).eq("kind","gallery").limit(1));if(!files.length)throw new ApiError("Upload gallery files first.");const category=data.portfolio_category;const update={published:true,status:"delivered"};if(category!==undefined){if(!["photography","videography","graphic-design","web-design"].includes(category))throw new ApiError("Choose a valid project category.");update.portfolio_category=category;}take(await s.from("projects").update(update).eq("id",id).select().single());return {ok:true};}
  if(action==="download-link"&&method==="POST"){const file=take(await s.from("files").select("*").eq("project_id",id).eq("id",data.fileId).single());return {url:await signedFile(s,file,true)};}
  throw new ApiError("This administrator feature is not yet migrated.",501);
 }
 async function request(path,method="GET",data,options){if(path.startsWith("/api/admin/"))return admin(path,method,data);if(path==="/api/health")return checkHealth();const root="/api/client/account";if(path.startsWith(root+"/"))return account(path.slice(root.length),method,data,options);if(path.startsWith("/api/client/"))return clientProject(path,method,data,options);throw new ApiError("This feature is not yet migrated.",501);}
 // Write-only anonymous intake facade. It cannot read projects or modify existing records.
 async function publicInquiry(data,signal){
   if(!isConfigured()||!data||data.website)throw new ApiError("Public inquiry unavailable.");
   const body={submission_id:data.submission_id,name:data.name,email:data.email,service:data.service,event_type:data.event_type,event_date:data.event_date||null,event_location:data.event_location||null,message:data.message};
   const abort=new AbortController(),cancel=()=>abort.abort(),timer=setTimeout(cancel,12000);
   if(signal?.aborted)cancel();else signal?.addEventListener("abort",cancel,{once:true});
   try{
     const r=await fetch(URL_BASE+"/rest/v1/studio_contact_intake",{method:"POST",headers:{apikey:PUBLIC_KEY,"Content-Type":"application/json",Prefer:"return=minimal"},credentials:"omit",redirect:"error",signal:abort.signal,body:JSON.stringify(body)});
     if(!r.ok)throw new ApiError("Studio intake could not be confirmed.",r.status);
     return {ok:true};
   }finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel);}
 }
 function privateURL(address){const u=new URL(address);if(u.origin!==URL_BASE||!["/storage/v1/object/sign/client-files/","/storage/v1/object/sign/booking-references/"].some(prefix=>u.pathname.startsWith(prefix))||!u.searchParams.has("token")||u.username||u.password||u.hash)throw new ApiError("Invalid private file address.");return u.href;}
 async function guestService(token){
  if(!isConfigured()||typeof token!=="string"||!/^[0-9a-f]{64}$/.test(token))throw new ApiError("Invalid invitation.");
  const r=await fetch(URL_BASE+"/rest/v1/rpc/studio_guest_service",{method:"POST",headers:{apikey:PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({p_token:token}),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
  if(!r.ok)throw new ApiError("Invitation unavailable.",r.status);
  return r.json();
 }
 async function guestRequest(token,id,payload){
  if(!isConfigured()||!/^[0-9a-f]{64}$/.test(token))throw new ApiError("Invalid invitation.");
  const r=await fetch(URL_BASE+"/rest/v1/rpc/studio_submit_service_request",{method:"POST",headers:{apikey:PUBLIC_KEY,"Content-Type":"application/json"},body:JSON.stringify({p_project:null,p_token:token,p_request:id,p_payload:payload}),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
  if(!r.ok){const e=await r.json().catch(()=>null);throw new ApiError(e?.message||"Request unavailable.",r.status);}
  return r.json();
 }
 window.MonseAPI=Object.freeze({isConfigured,cloudflareClient,checkHealth,request,account,publicInquiry,guestService,guestRequest,privateURL,ApiError,deliveryClient:db});
})();


