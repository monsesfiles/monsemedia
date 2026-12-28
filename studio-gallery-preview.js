/* Same gallery renderer, restricted to the verified owner. Never calls the client
   edge function; no share tokens, payment bypass for clients, or activity writes. */
(() => {
  'use strict';
  const params=new URLSearchParams(location.search);
  if(params.get('studio_preview')!=='1')return;
  const gallery=params.get('gallery')||'';
  const uuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
  const unavailable='Studio preview unavailable. Sign in to Studio and open the gallery from Gallery history.';
  const take=r=>{if(r.error)throw Error(unavailable);return r.data;};
  const raster=m=>/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$/i.test(m||'');
  let ownerId=null,locked=false,subscribed=false;
  function lock(){
    if(locked)return;locked=true;
    const main=document.querySelector('main');
    if(main){main.hidden=true;main.replaceChildren();}
    location.replace('admin.html?section=overview');
  }
  async function owner(){
    if(locked||!uuid(gallery)||location.hash)throw Error(unavailable);
    const s=await window.MonseAPI.deliveryClient();
    const user=take(await s.auth.getUser())?.user;
    if(!user?.email_confirmed_at||user.is_anonymous||!take(await s.from('studio_admins').select('user_id').eq('user_id',user.id).maybeSingle()))throw Error(unavailable);
    if(ownerId&&ownerId!==user.id){lock();throw Error(unavailable);}
    ownerId=user.id;
    if(!subscribed){subscribed=true;s.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||(session?.user?.id&&session.user.id!==ownerId))lock();});}
    if(locked)throw Error(unavailable);
    return s;
  }
  function validPath(path){return typeof path==='string'&&path.startsWith(gallery+'/')&&path.slice(gallery.length+1).length>0&&!path.split('/').some(x=>x==='..'||x==='.'||!x)&&!path.includes('\\');}
  async function previews(s,files){
    const storage=s.storage.from('private-deliveries'),existing=new Set();
    for(let offset=0;;offset+=100){
      const batch=take(await storage.list(gallery,{limit:100,offset,sortBy:{column:'name',order:'asc'}}));
      for(const o of batch)if(o.id&&o.name.endsWith('.preview.jpg'))existing.add(gallery+'/'+o.name);
      if(batch.length<100)break;
    }
    const wanted=new Map();
    for(const f of files){
      if(!validPath(f.path)||!raster(f.mime)||String(f.filename).startsWith('.'))continue;
      if(existing.has(f.path+'.preview.jpg'))wanted.set(f.id,f.path+'.preview.jpg');
      else if(Number(f.part_count||1)===1)wanted.set(f.id,f.path);
    }
    const paths=[...new Set(wanted.values())],urls=new Map();
    for(let i=0;i<paths.length;i+=100){
      const batch=take(await storage.createSignedUrls(paths.slice(i,i+100),900));
      for(const x of batch||[])if(x.signedUrl&&!x.error)urls.set(x.path,x.signedUrl);
    }
    return new Map([...wanted].map(([id,path])=>[id,urls.get(path)||null]));
  }
  async function call(action,body){
    if(body.gallery!==gallery||!['view','preview-original'].includes(action))throw Error('Studio preview is read-only.');
    const s=await owner();
    const g=take(await s.from('delivery_galleries').select('id,title,session_date,cover_file_id').eq('id',gallery).maybeSingle());
    if(!g)throw Error(unavailable);
    if(action==='preview-original'){
      if(!uuid(body.file))throw Error(unavailable);
      const f=take(await s.from('delivery_files').select('id,path,mime,part_count').eq('gallery_id',gallery).eq('id',body.file).maybeSingle());
      if(!f||!validPath(f.path)||!raster(f.mime))throw Error(unavailable);
      const storage=s.storage.from('private-deliveries'),parts=Number(f.part_count||1);
      if(!Number.isSafeInteger(parts)||parts<1)throw Error(unavailable);
      if(parts===1)return {url:take(await storage.createSignedUrl(f.path,120)).signedUrl};
      const urls=[];
      for(let i=1;i<=parts;i++)urls.push(take(await storage.createSignedUrl(f.path+'.part-'+i,120)).signedUrl);
      if(locked)throw Error(unavailable);
      return {urls};
    }
    const files=[];
    for(let offset=0;;offset+=500){
      const batch=take(await s.from('delivery_files').select('id,path,filename,mime,bytes,favorite,part_count').eq('gallery_id',gallery).order('created_at').order('id').range(offset,offset+499));
      files.push(...batch);if(batch.length<500)break;
    }
    const byId=await previews(s,files);
    if(locked)throw Error(unavailable);
    // Exact data shape of the client view, without returning storage paths or tokens.
    return {gallery:g,files:files.map(f=>({id:f.id,filename:f.filename,mime:f.mime,bytes:f.bytes,favorite:f.favorite,part_count:f.part_count,preview:byId.get(f.id)||null}))};
  }
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ownerId)owner().catch(lock);});
  window.MonseStudioGalleryPreview=Object.freeze({call});
})();
