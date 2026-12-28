// The rest of the application retains the existing Supabase storage interface.
// Only paths explicitly marked r2- use the private Cloudflare bridge.
(function(){
 "use strict";
 const route="/api/delivery-storage", id="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", marker=new RegExp("^"+id+"/r2-"+id+"(?:[.]part-[1-9][0-9]*|[.]preview[.]jpg)?$","i");
 const isR2=key=>typeof key==="string"&&marker.test(key);
 let statusPromise;
 function status(){return statusPromise||=(fetch(route+"?status=1",{cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();const b=await r.json();return{ready:b.ready===true,writable:b.ready===true&&b.writable===true};}).catch(()=>({ready:false,writable:false})));}
 async function authenticated(s,options={}){
  const {data,error}=await s.auth.getSession(),token=data?.session?.access_token;
  if(error||!token)throw Error("Please sign in again.");
  const r=await fetch(route+(options.query||""),{method:options.method||"POST",headers:{Authorization:"Bearer "+token,...(options.blob?{"Content-Type":options.blob.type||"application/octet-stream"}:{"Content-Type":"application/json"})},...(options.blob?{body:options.blob}:options.body?{body:JSON.stringify(options.body)}:{}),cache:"no-store"});
  if(!r.ok){let message="Cloudflare storage request failed.";try{message=(await r.json()).error||message;}catch{}throw Error(message);}
  return options.binary?r.blob():r.json();
 }
 const result=async fn=>{try{return{data:await fn(),error:null};}catch(error){return{data:null,error};}};
 const take=r=>{if(r.error)throw r.error;return r.data;};
 const cache=new WeakMap();
 function privateBucket(s){
  if(cache.has(s))return cache.get(s);
  const legacy=s.storage.from("private-deliveries"),listCache=new Map();
  const invalidate=()=>listCache.clear();
  const listAll=async folder=>{
   const all=[];for(let offset=0;;offset+=100){const rows=take(await legacy.list(folder,{limit:100,offset,sortBy:{column:"name",order:"asc"}}))||[];all.push(...rows);if(rows.length<100)break;}
   const configured=await status();
   if(configured.ready){const r=await authenticated(s,{body:{action:"owner-list",gallery:folder}});all.push(...r.objects);}
   return all.sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  };
  const adapter={
   upload:(key,blob,options)=>isR2(key)?result(async()=>{invalidate();return authenticated(s,{method:"PUT",query:"?key="+encodeURIComponent(key),blob});}):legacy.upload(key,blob,options).then(r=>{invalidate();return r;}),
   download:key=>isR2(key)?result(()=>authenticated(s,{method:"GET",query:"?key="+encodeURIComponent(key),binary:true})):legacy.download(key),
   list:async(folder,options={})=>{
    if(!(await status()).ready)return legacy.list(folder,options);
    return result(async()=>{if(!listCache.has(folder)||!options.offset)listCache.set(folder,listAll(folder));try{return (await listCache.get(folder)).slice(options.offset||0,(options.offset||0)+(options.limit||100));}catch(e){listCache.delete(folder);throw e;}});
   },
   createSignedUrls:(keys,seconds)=>result(async()=>{
    const a=keys.filter(k=>!isR2(k)),b=keys.filter(isR2),rows=[];
    if(a.length)rows.push(...(take(await legacy.createSignedUrls(a,seconds))||[]));
    if(b.length)rows.push(...(await authenticated(s,{body:{action:"owner-sign",keys:b}})).urls);
    return rows;
   }),
   remove:keys=>result(async()=>{
    const a=keys.filter(k=>!isR2(k)),b=keys.filter(isR2),rows=[];
    // Refuse an unavailable R2 operation before removing any legacy objects.
    if(b.length){await authenticated(s,{body:{action:"owner-remove",keys:b}});}
    if(a.length)rows.push(...(take(await legacy.remove(a))||[]));invalidate();return rows;
   })
  };
  cache.set(s,adapter);return adapter;
 }
 window.MonseDeliveryStorage={status,isR2,privateBucket,releaseCheck:async(s,gallery)=>(await authenticated(s,{body:{action:"owner-release-check",gallery}})).allowed===true,clientEndpoint:async legacy=>(await status()).ready?route:legacy};
})();
