import { createClient } from "npm:@supabase/supabase-js@2.89.0";
const origins=new Set(["https://monsesfiles.github.io","https://monsemedia.pages.dev"]);
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const raster=(m:string)=>/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$/i.test(m||"");
const paths=(f:any)=>Number(f.part_count)>1?Array.from({length:Number(f.part_count)},(_,i)=>f.path+".part-"+(i+1)):[f.path];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function take(r:any){if(r.error)throw new Error("Database request failed");return r.data;}
async function hash(t:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t))),x=>x.toString(16).padStart(2,"0")).join("");}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 const headers:Record<string,string>={"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
 if(origin&&origins.has(origin))headers["Access-Control-Allow-Origin"]=origin;
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!origins.has(origin))return reply({error:"Request not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return reply({error:"Request not allowed"},405);
 try{
  const b=await req.json(); const action=b.action;
  if(!["list","view","download","favorite"].includes(action))return reply({error:"Unknown action"},400);
  let g:any=null;
  if(typeof b.token==="string" && /^[a-f0-9]{64}$/.test(b.token) && action!=="list"){
   g=take(await db.from("delivery_galleries").select("id,title,session_date,cover_file_id").eq("token_hash",await hash(b.token)).eq("published",true).gt("invite_expires_at",new Date().toISOString()).maybeSingle());
  }else{
   const jwt=req.headers.get("authorization")?.replace(/^Bearer /i,"");
   if(!jwt)return reply({error:"Sign in to your verified account."},401);
   const {data,error}=await db.auth.getUser(jwt);const u=data?.user;
   if(error||!u?.email_confirmed_at||!u.email||u.is_anonymous)return reply({error:"Sign in to your verified account."},401);
   // Claim only an unclaimed record using the currently verified Auth email.
   take(await db.from("delivery_clients").update({account_id:u.id}).eq("email",u.email.trim().toLowerCase()).is("account_id",null));
   const clients=take(await db.from("delivery_clients").select("id").eq("account_id",u.id));
   const ids=clients.map((c:any)=>c.id);
   if(action==="list"){
    if(!ids.length)return reply({galleries:[]});
    const rows=take(await db.from("delivery_galleries").select("id,title,session_date,cover_file_id,created_at").in("client_id",ids).eq("published",true).order("created_at",{ascending:false}));
    const result=await Promise.all(rows.map(async (row:any)=>{
      let cover=null;
      if(row.cover_file_id){const f=take(await db.from("delivery_files").select("path,mime,part_count").eq("gallery_id",row.id).eq("id",row.cover_file_id).maybeSingle());if(f&&raster(f.mime)&&Number(f.part_count)===1){const signed=await db.storage.from("private-deliveries").createSignedUrl(f.path,300);cover=signed.data?.signedUrl||null;}}
      return {...row,cover};
    }));
    return reply({galleries:result});
   }
   if(!ids.length||typeof b.gallery!=="string"||!uuid.test(b.gallery))return reply({error:"Gallery unavailable."},404);
   g=take(await db.from("delivery_galleries").select("id,title,session_date,cover_file_id").eq("id",b.gallery).in("client_id",ids).eq("published",true).maybeSingle());
  }
  if(!g)return reply({error:"This gallery link is invalid, expired or has been revoked."},404);
  if(action==="favorite"){
   if(typeof b.file!=="string"||!uuid.test(b.file)||typeof b.favorite!=="boolean")return reply({error:"Invalid favorite request."},400);
   const f=take(await db.from("delivery_files").update({favorite:b.favorite}).eq("gallery_id",g.id).eq("id",b.file).select("id,favorite").maybeSingle());
   if(!f)return reply({error:"File unavailable."},404);return reply({favorite:f.favorite});
  }
  if(action==="download"){
   if(typeof b.file!=="string"||!uuid.test(b.file))return reply({error:"File unavailable."},404);
   const f=take(await db.from("delivery_files").select("path,filename,part_count").eq("gallery_id",g.id).eq("id",b.file).maybeSingle());
   if(!f)return reply({error:"File unavailable."},404);
   if(Number(f.part_count)>1){
    const keys=paths(f),urls:string[]=[];
    for(let i=0;i<keys.length;i+=100){const batch=keys.slice(i,i+100);const result=take(await db.storage.from("private-deliveries").createSignedUrls(batch,900));const byPath=new Map(result.map((x:any)=>[x.path,x.signedUrl]));for(const key of batch){const url=byPath.get(key);if(typeof url!=="string")throw Error("File part unavailable");urls.push(url);}}
    await db.rpc("delivery_record_activity",{p_gallery:g.id,p_kind:"download"});return reply({urls});
   }
   const d=take(await db.storage.from("private-deliveries").createSignedUrl(f.path,120,{download:f.filename}));await db.rpc("delivery_record_activity",{p_gallery:g.id,p_kind:"download"});return reply({url:d.signedUrl});
  }
  await db.rpc("delivery_record_activity",{p_gallery:g.id,p_kind:"view"});
  const files=take(await db.from("delivery_files").select("id,path,filename,mime,bytes,favorite,part_count").eq("gallery_id",g.id).order("created_at"));
  if(!files.length)return reply({gallery:g,files:[]});
  const previewPaths=files.filter((f:any)=>raster(f.mime)&&Number(f.part_count)===1).map((f:any)=>f.path);const signed=previewPaths.length?take(await db.storage.from("private-deliveries").createSignedUrls(previewPaths,300)):[];
  const byPath=new Map(signed.map((s:any)=>[s.path,s.signedUrl]));
  return reply({gallery:g,files:files.map((f:any)=>({id:f.id,filename:f.filename,mime:f.mime,bytes:f.bytes,favorite:f.favorite,part_count:f.part_count,preview:byPath.get(f.path)||null}))});
 }catch{ return reply({error:"Gallery service temporarily unavailable."},500); }
});