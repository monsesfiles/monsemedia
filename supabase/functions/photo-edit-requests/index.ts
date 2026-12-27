import { createClient } from "npm:@supabase/supabase-js@2.89.0";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const origins = new Set(["https://monsemedia.pages.dev", "https://monsesfiles.github.io", "https://monsemedia.com", "https://www.monsemedia.com"]);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const categories = new Set(["retouch","background","color","crop","other"]);
const columns = "id,gallery_id,file_id,category,note,status,studio_reply,created_at,updated_at";
function take(r:any) { if (r.error) throw new Error("Database request failed"); return r.data; }
async function hash(token:string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))), x => x.toString(16).padStart(2,"0")).join("");
}
async function collect(galleryIds:string[]) {
  if(!galleryIds.length) return [];
  // Gallery ids came exclusively from server-side authorization, never from an untrusted list.
  const result:any[] = [];
  for(let i=0;i<galleryIds.length;i+=100) {
    for(let offset=0;;offset+=500) {
      const rows=take(await db.from("photo_edit_requests").select(columns).in("gallery_id",galleryIds.slice(i,i+100)).order("created_at",{ascending:false}).order("id").range(offset,offset+499));
      result.push(...rows);
      if(rows.length<500) break;
    }
  }
  return result.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
}
Deno.serve(async req => {
  const origin=req.headers.get("origin");
  const headers:Record<string,string>={"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
  if(origin&&origins.has(origin)) headers["Access-Control-Allow-Origin"]=origin;
  const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
  if(origin&&!origins.has(origin)) return reply({error:"Request not allowed."},403);
  if(req.method==="OPTIONS") return new Response(null,{headers});
  if(req.method!=="POST") return reply({error:"Request not allowed."},405);
  try {
    const raw=await req.text();
    if(raw.length>10000) return reply({error:"Request too large."},413);
    let b:any;
    try { b=JSON.parse(raw); } catch { return reply({error:"Invalid request."},400); }
    if(!b||!["list","submit"].includes(b.action)) return reply({error:"Invalid request."},400);
    const galleryRequested=typeof b.gallery==="string"&&uuid.test(b.gallery);
    if(b.gallery&&!galleryRequested) return reply({error:"Gallery unavailable."},404);
    let galleries:any[]=[];
    if(b.token!==undefined) {
      if(typeof b.token!=="string"||!/^[a-f0-9]{64}$/.test(b.token)) return reply({error:"Invalid gallery link."},401);
      const g=take(await db.from("delivery_galleries").select("id,title,payment_project_id").eq("token_hash",await hash(b.token)).eq("published",true).gt("invite_expires_at",new Date().toISOString()).maybeSingle());
      if(!g||(galleryRequested&&g.id!==b.gallery)) return reply({error:"This gallery link has expired or was revoked."},404);
      galleries=[g];
    } else {
      const jwt=req.headers.get("authorization")?.replace(/^Bearer /i,"");
      if(!jwt) return reply({error:"Please sign in."},401);
      const {data,error}=await db.auth.getUser(jwt);const u=data?.user;
      if(error||!u?.email_confirmed_at||!u.email||u.is_anonymous) return reply({error:"Please sign in to your verified account."},401);
      // Same claim rule as the existing private gallery: only an unclaimed record with verified email.
      take(await db.from("delivery_clients").update({account_id:u.id}).eq("email",u.email.trim().toLowerCase()).is("account_id",null));
      const clientIds=take(await db.from("delivery_clients").select("id").eq("account_id",u.id)).map((c:any)=>c.id);
      if(clientIds.length) {
        let q=db.from("delivery_galleries").select("id,title,payment_project_id").in("client_id",clientIds).eq("published",true);
        if(galleryRequested) q=q.eq("id",b.gallery);
        galleries=take(await q);
      }
      if(galleryRequested&&!galleries.length) return reply({error:"Gallery unavailable."},404);
    }
    const allowed=[];
    for(const g of galleries){
      if(!g.payment_project_id||take(await db.rpc("delivery_release_allowed",{p_gallery:g.id}))===true)allowed.push({id:g.id,title:g.title});
    }
    if(galleryRequested&&galleries.length&&!allowed.length)return reply({error:"Gallery pending full confirmed payment."},403);
    galleries=allowed;
    if(b.action==="list") return reply({requests:await collect(galleries.map(g=>g.id)),galleries});
    if(!galleryRequested||galleries.length!==1||galleries[0].id!==b.gallery) return reply({error:"Gallery unavailable."},404);
    if(typeof b.file!=="string"||!uuid.test(b.file)||!categories.has(b.category)||typeof b.note!=="string"||b.note.trim().length<1||b.note.trim().length>1200) return reply({error:"Choose an edit type and describe the change (1–1200 characters)."},400);
    const file=take(await db.from("delivery_files").select("id,mime,filename").eq("gallery_id",b.gallery).eq("id",b.file).maybeSingle());
    if(!file||!/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$/i.test(file.mime)||String(file.filename).startsWith(".")) return reply({error:"Photo unavailable."},404);
    const inserted=await db.from("photo_edit_requests").insert({gallery_id:b.gallery,file_id:b.file,category:b.category,note:b.note.trim()}).select(columns).single();
    if(inserted.error?.code==="23505") return reply({error:"An edit request for this photo is already open. Please wait for the studio to review it."},409);
    return reply({request:take(inserted)},201);
  } catch { return reply({error:"Edit request service temporarily unavailable. Please try again."},500); }
});
