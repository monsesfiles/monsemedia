/* Monse Media — Supabase browser adapter. No privileged keys. */
"use strict";
(() => {
 const URL_BASE="https://shbecujbizdpikbdgqgb.supabase.co";
 const PUBLIC_KEY="sb_publishable_DJkpEFKlgkv30y6YHZep2A_5xSxiTmc";
 let clientPromise;
 class ApiError extends Error { constructor(message,status=0){super(message);this.status=status;this.name="ApiError";} }
 const isConfigured=()=>location.protocol==="https:"||["localhost","127.0.0.1"].includes(location.hostname);
 function db(){
  if(!isConfigured()) return Promise.reject(new ApiError("Open this website over HTTPS."));
  if(!clientPromise) clientPromise=new Promise((resolve,reject)=>{
   const script=document.createElement("script");
   script.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/dist/umd/supabase.js";
   script.onload=()=>{try{resolve(window.supabase.createClient(URL_BASE,PUBLIC_KEY,{auth:{flowType:"pkce",detectSessionInUrl:true}}));}catch(e){reject(e);}};
   script.onerror=()=>reject(new ApiError("Unable to load secure account services."));
   document.head.append(script);
  });
  return clientPromise;
 }
 function take(result){if(result.error)throw new ApiError(result.error.message||"Request failed.",result.error.status||0);return result.data;}
 async function current(s){const u=take(await s.auth.getUser()).user;if(!u||!u.email_confirmed_at)throw new ApiError("Please sign in to your verified account.",401);return u;}
 async function profile(s,u){
  let row=take(await s.from("client_profiles").select("*").eq("account_id",u.id).maybeSingle());
  if(!row){const m=u.user_metadata||{};row=take(await s.from("client_profiles").upsert({account_id:u.id,first_name:String(m.first_name||"").slice(0,80),last_name:String(m.last_name||"").slice(0,80)},{onConflict:"account_id",ignoreDuplicates:true}).select().maybeSingle())||take(await s.from("client_profiles").select("*").eq("account_id",u.id).single());}
  return {...row,id:u.id,email:u.email,emailVerified:true};
 }
 async function prefs(s,u){return take(await s.from("email_preferences").select("week_before,day_before,morning_of").eq("account_id",u.id).maybeSingle())||{week_before:false,day_before:false,morning_of:false};}
 async function checkHealth(){const s=await db();if(take(await s.rpc("studio_health"))!==true)throw new ApiError("Database unavailable.");return {connected:true,database:"postgresql",clientAccounts:true,emailConfigured:false};}
 async function account(path,method="GET",data={}){
  const s=await db();
  if(method==="POST"&&path==="/register"){take(await s.auth.signUp({email:data.email,password:data.password,options:{emailRedirectTo:new URL("client.html",location.href).href,data:{first_name:data.first_name||"",last_name:data.last_name||""}}}));return {ok:true};}
  if(method==="POST"&&path==="/login"){take(await s.auth.signInWithPassword({email:data.email,password:data.password}));try{await current(s);}catch(e){await s.auth.signOut();throw e;}return {ok:true};}
  if(method==="POST"&&path==="/logout"){take(await s.auth.signOut());return {ok:true};}
  if(method==="POST"&&path==="/password/recovery/request"){take(await s.auth.resetPasswordForEmail(data.email,{redirectTo:new URL("reset-password.html",location.href).href}));return {ok:true};}
  if(method==="GET"&&path==="/session"){const u=await current(s);return {ok:true,authenticated:true,profile:await profile(s,u)};}
  const u=await current(s);
  if(method==="GET"&&path==="/dashboard"){
   const p=await profile(s,u), rows=take(await s.from("projects").select("*,appointments(*)").eq("account_id",u.id).order("created_at",{ascending:false}));
   const upcoming=[],past=[],requests=[];
   for(const row of rows){const a=Array.isArray(row.appointments)?row.appointments[0]:row.appointments;const item={...row,appointment:a||null};if(a?.status==="confirmed"&&Date.parse(a.starts_at)>Date.now())upcoming.push(item);else if(a?.status==="completed"||row.status==="delivered")past.push(item);else requests.push(item);}
   return {ok:true,authenticated:true,profile:p,upcoming,past,requests,email_preferences:await prefs(s,u),capabilities:{emailReminders:false}};
  }
  if(method==="POST"&&path==="/inquiries"){
   if(data.booking_acknowledgment!==true)throw new ApiError("Please acknowledge this booking request.");
   const p=await profile(s,u);
   const row={account_id:u.id,name:[p.first_name,p.last_name].filter(Boolean).join(" ")||u.email,email:u.email,service:data.service,event_type:data.event_type||"Custom project",event_date:data.event_date||null,event_time:data.event_time||null,event_location:data.event_location||null,timezone:data.timezone||"America/Chicago",message:data.message};
   const saved=take(await s.from("projects").insert(row).select("id").single());
   let emailPreferencesSaved=false;
   if(data.email_preferences){const v=data.email_preferences;const result=await s.from("email_preferences").upsert({account_id:u.id,week_before:v.week_before===true,day_before:v.day_before===true,morning_of:v.morning_of===true,updated_at:new Date().toISOString()});emailPreferencesSaved=!result.error;}
   return {ok:true,id:saved.id,emailPreferencesSaved};
  }
  throw new ApiError("This feature is not yet migrated.",501);
 }
 async function request(path,method="GET",data,options){if(path==="/api/health")return checkHealth();const root="/api/client/account";if(path.startsWith(root+"/"))return account(path.slice(root.length),method,data,options);throw new ApiError("This feature is not yet migrated.",501);}
 function privateURL(){throw new ApiError("Private downloads are not yet migrated.",501);}
 window.MonseAPI=Object.freeze({isConfigured,checkHealth,request,account,privateURL,ApiError});
})();
