import {createClient} from "npm:@supabase/supabase-js@2.89.0";
const origins=new Set(["https://monsesfiles.github.io","https://monsemedia.pages.dev"]);
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 const headers:Record<string,string>={"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
 if(origin&&origins.has(origin))headers["Access-Control-Allow-Origin"]=origin;
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!origins.has(origin))return reply({error:"Request not allowed"},403);
 if(req.method==="OPTIONS")return new Response(null,{headers});
 if(req.method!=="POST")return reply({error:"Request not allowed"},405);
 try{
  const jwt=req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if(!jwt)return reply({error:"Administrator sign-in required."},401);
  const auth=await db.auth.getUser(jwt),user=auth.data?.user;
  if(auth.error||!user?.email_confirmed_at||user.is_anonymous)return reply({error:"Administrator sign-in required."},401);
  const admin=await db.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle();
  if(admin.error||!admin.data)return reply({error:"Administrator access required."},403);
  const body=await req.json(),token=Deno.env.get("MONSE_GITHUB_DISPATCH_TOKEN")?.trim();
  if(body.action==="status")return reply({configured:!!token});
  if(body.action!=="dispatch"||typeof body.email_id!=="string"||!idPattern.test(body.email_id))return reply({error:"Invalid delivery request."},400);
  const row=await db.from("delivery_emails").select("id,status,dispatch_requested_at").eq("id",body.email_id).maybeSingle();
  if(row.error||!row.data)return reply({error:"Invitation not found."},404);
  if(row.data.status!=="pending")return reply({configured:!!token,dispatched:false,state:row.data.status});
  if(!token)return reply({configured:false,dispatched:false,state:"pending",message:"Fast delivery is not configured. The scheduled worker will send this invitation."});
  const now=new Date(),cutoff=new Date(now.getTime()-60000).toISOString();
  const claimed=await db.from("delivery_emails").update({dispatch_requested_at:now.toISOString()}).eq("id",body.email_id).eq("status","pending").or("dispatch_requested_at.is.null,dispatch_requested_at.lt."+cutoff).select("id").maybeSingle();
  if(claimed.error)return reply({configured:true,dispatched:false,state:"pending",message:"Could not start fast delivery. Scheduled delivery remains enabled."},503);
  if(!claimed.data)return reply({configured:true,dispatched:false,state:"pending",message:"A delivery run was already requested recently."});
  const result=await fetch("https://api.github.com/repos/monsesfiles/monsemedia/actions/workflows/monse-reminders.yml/dispatches",{method:"POST",headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json","User-Agent":"Monse-Media-Delivery"},body:JSON.stringify({ref:"main",inputs:{mode:"gallery_queue"}}),signal:AbortSignal.timeout(12000)});
  if(!result.ok)return reply({configured:true,dispatched:false,state:"pending",message:"Fast email start did not succeed. Your invitation remains queued for the scheduled worker."});
  return reply({configured:true,dispatched:true,state:"pending",message:"Email worker started."});
 }catch{return reply({error:"Could not start fast delivery. Scheduled delivery remains available."},503);}
});