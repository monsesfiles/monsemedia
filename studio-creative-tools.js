(()=>{'use strict';
const C=window.MonseCreative;if(!C)return;const {e,take,field,button,input,select,status,imageCopy,comparison}=C;
const $=id=>document.getElementById(id);
const cats={portrait:'Portrait',wedding:'Wedding',graduation:'Graduation',event:'Event',commercial:'Commercial',creative:'Creative',other:'Other'};
const jpg=path=>({contentType:'image/jpeg',cacheControl:'60',upsert:false});
async function rows(s,table,cols,decorate=q=>q){const result=[];for(let from=0;;from+=500){const page=take(await decorate(s.from(table).select(cols)).range(from,from+499));result.push(...page);if(page.length<500)return result;}}
function fileInput(){const f=input('file');f.accept='image/jpeg,image/png,image/webp';return f;}
async function comparisons(s,host){
 const message=status(),list=e('div',null,'mm-list'),form=e('form'),fields=e('div',null,'mm-fields'),preview=e('div'),gallery=select({'':'Choose an approved gallery'}),photo=select({'':'Choose the finished photograph'}),original=fileInput(),title=input(),category=select(cats),order=input('number'),consent=input('checkbox'),prepare=button('Preview comparison'),save=button('Publish comparison'),reload=button('Refresh',null,true);
 title.required=true;order.min='0';order.max='10000';order.step='1';order.required=true;order.value='0';original.required=true;gallery.required=photo.required=true;
 const check=field('I have separate written permission to publicly show BOTH the original and edited photograph.',consent);check.className='mm-check';
 fields.append(field('Approved gallery',gallery),field('Finished photograph',photo),field('Upload original photograph',original),field('Public caption (no client-identifying information)',title),field('Category',category),field('Display order (lower first)',order));
 const actions=e('div',null,'mm-actions');actions.append(prepare,save,reload);save.disabled=true;
 form.append(fields,check,actions,preview);form.addEventListener('submit',ev=>ev.preventDefault());
 host.append(e('h2','Before & after'),e('p','Use only galleries with explicit promotional approval. The public sees separate resized copies, never the private gallery or original file.'),form,message,list);
 const bucket=s.storage.from('studio-comparison-media');let sources=new Map(),files=new Map(),prepared=null,objectUrls=[],generation=0,galleryGeneration=0,busy=false;
 function clearPreview(){for(const u of objectUrls)URL.revokeObjectURL(u);objectUrls=[];preview.replaceChildren();prepared=null;save.disabled=true;generation++;}
 function sync(){save.disabled=busy||!prepared||!consent.checked;prepare.disabled=busy;reload.disabled=busy;for(const field of fields.querySelectorAll('input,select'))field.disabled=busy;consent.disabled=busy;}
 function fail(err){message.textContent=err.message||'This action could not be completed.';}
 async function guarded(fn){if(busy)return;busy=true;sync();try{await fn();}catch(err){fail(err);}finally{busy=false;sync();}}
 function invalidate(){clearPreview();sync();}
 original.onchange=invalidate;consent.onchange=sync;
 async function loadSources(){
  const [projects,direct]=await Promise.all([
   rows(s,'projects','id,name,event_type,event_date,published,signed_at,portfolio_permission,status',q=>q.eq('portfolio_permission','approved')),
   rows(s,'delivery_galleries','id,title,session_date,published,portfolio_permission,payment_project_id',q=>q.eq('published',true).eq('portfolio_permission','approved'))]);
  sources.clear();gallery.replaceChildren(new Option('Choose an approved gallery',''));
  const eligible=projects.filter(p=>!['cancelled','declined'].includes(p.status));const approved=new Set(eligible.map(p=>p.id));
  for(const p of eligible.filter(p=>p.published&&p.signed_at)){const key='project:'+p.id;sources.set(key,{type:'project',...p});gallery.add(new Option((p.event_date||'Undated')+' · '+p.name+' · '+(p.event_type||'Project'),key));}
  for(const g of direct.filter(g=>!g.payment_project_id||approved.has(g.payment_project_id))){const key='delivery:'+g.id;sources.set(key,{type:'delivery',...g});gallery.add(new Option((g.session_date||'Undated')+' · '+g.title,key));}
 }
 gallery.onchange=async()=>{invalidate();files.clear();photo.replaceChildren(new Option('Choose the finished photograph',''));const src=sources.get(gallery.value),g=++galleryGeneration;if(!src)return;
 try{const items=src.type==='delivery'?await rows(s,'delivery_files','id,path,filename,mime,bytes,part_count',q=>q.eq('gallery_id',src.id)):await rows(s,'files','id,stored,filename,mime,bytes',q=>q.eq('project_id',src.id).eq('kind','gallery'));if(g!==galleryGeneration)return;
 for(const f of items.filter(x=>/^image\/(jpeg|png|webp|gif|avif)$/i.test(x.mime||''))){files.set(f.id,f);photo.add(new Option(f.filename,f.id));}if(!files.size)message.textContent='No supported photographs in this gallery.';
 }catch(err){fail(err);}};
 photo.onchange=invalidate;
 async function editedBlob(src,f){
  const storage=s.storage.from(src.type==='delivery'?'private-deliveries':'client-files');
  if(src.type==='delivery'){const p=await storage.download(f.path+'.preview.jpg');if(!p.error&&p.data?.size)return p.data;}
  if(Number(f.bytes)>150*1024*1024)throw Error('This file is too large for a browser preview. Choose a gallery photograph with a generated preview.');
  const paths=src.type==='delivery'&&Number(f.part_count)>1?Array.from({length:Number(f.part_count)},(_,i)=>f.path+'.part-'+(i+1)):[src.type==='delivery'?f.path:f.stored];const parts=[];
  for(const path of paths)parts.push(take(await storage.download(path)));const blob=new Blob(parts,{type:f.mime});if(blob.size!==Number(f.bytes))throw Error('Photo size could not be verified.');return blob;
 }
 prepare.onclick=()=>guarded(async()=>{
  if(!gallery.value||!photo.value||!original.files[0]||!title.value.trim())throw Error('Choose a gallery, a finished photograph, an original and a caption.');
  clearPreview();const src=sources.get(gallery.value),f=files.get(photo.value);if(!src||!f)throw Error('Choose a photograph.');
  message.textContent='Preparing metadata-free comparisons…';const [before,after]=await Promise.all([imageCopy(original.files[0]),imageCopy(await editedBlob(src,f))]);
  const a=before.width/before.height,b=after.width/after.height;if(Math.abs(a/b-1)>.025)throw Error('The two images have different crops. Match their aspect ratios before using the slider.');
  prepared={before,after,src,f};objectUrls=[URL.createObjectURL(before.blob),URL.createObjectURL(after.blob)];preview.append(comparison(...objectUrls,title.value.trim()));message.textContent='Review the alignment and confirm permission before publishing.';
 });
 save.onclick=()=>{
  if(busy||!prepared||!consent.checked||!form.reportValidity())return;
  if(!title.value.trim()){message.textContent='Enter a public caption before publishing.';return;}
  return guarded(async()=>{
  if(!confirm('Publish BOTH versions publicly on Monse Media? Visitors can save published copies.'))return;
  const id=crypto.randomUUID(),{before,after,src,f}=prepared;
  let created=false;try{
   take(await s.from('studio_comparisons').insert({id,title:title.value.trim(),category:category.value,position:Number(order.value),published:false}));created=true;
   take(await s.from('studio_comparison_sources').insert({comparison_id:id,project_id:src.type==='project'?src.id:null,gallery_id:src.type==='delivery'?src.id:null,file_id:f.id}));
   take(await bucket.upload(id+'/before.jpg',before.blob,jpg()));take(await bucket.upload(id+'/after.jpg',after.blob,jpg()));
   take(await s.from('studio_comparisons').update({published:true}).eq('id',id).select('id').single());
  }catch(err){if(created){const check=await s.from('studio_comparisons').select('published').eq('id',id).maybeSingle();if(!check.error&&check.data&&!check.data.published){await s.from('studio_comparisons').delete().eq('id',id);await bucket.remove([id+'/before.jpg',id+'/after.jpg']);}}throw err;}
  form.reset();files.clear();photo.replaceChildren(new Option('Choose the finished photograph',''));clearPreview();await render();message.textContent='Comparison published.';
 });};
 async function render(){
  list.replaceChildren();const records=await rows(s,'studio_comparisons','id,title,category,position,published',q=>q.order('position').order('created_at'));if(!records.length){list.append(e('p','No comparisons yet.'));return;}
  for(const row of records){const article=e('article',null,'mm-item'),label=e('p',row.published?'Marked published — still subject to source permission':'Unpublished'),t=input(),cat=select(cats),pos=input('number');t.value=row.title;t.required=true;cat.value=row.category;pos.value=row.position;pos.min='0';pos.max='10000';pos.step='1';pos.required=true;
   const a=e('div',null,'mm-fields');a.append(field('Caption',t),field('Category',cat),field('Order',pos));const actions=e('div',null,'mm-actions');
   const edit=button('Save details',()=>guarded(async()=>{if(!t.reportValidity()||!pos.reportValidity())return;take(await s.from('studio_comparisons').update({title:t.value.trim(),category:cat.value,position:Number(pos.value)}).eq('id',row.id).select('id').single());await render();message.textContent='Comparison details saved.';}));
   const toggle=button(row.published?'Unpublish':'Publish',()=>guarded(async()=>{if(!row.published&&!confirm('Confirm current written permission for BOTH versions before republishing.'))return;take(await s.from('studio_comparisons').update({published:!row.published}).eq('id',row.id).select('id').single());await render();message.textContent=row.published?'Unpublished. Previously issued URLs can remain usable briefly.':'Published.';}),true);
   const remove=button('Remove comparison',()=>guarded(async()=>{if(!confirm('Remove this comparison? Private gallery files stay intact.'))return;take(await s.from('studio_comparisons').update({published:false}).eq('id',row.id).select('id').single());take(await bucket.remove([row.id+'/before.jpg',row.id+'/after.jpg']));take(await s.from('studio_comparisons').delete().eq('id',row.id).select('id').single());await render();message.textContent='Comparison removed.';}),true);
   const imgs=await bucket.createSignedUrls([row.id+'/before.jpg',row.id+'/after.jpg'],180);const map=new Map((imgs.data||[]).map(x=>[x.path,x.signedUrl]));if(map.get(row.id+'/before.jpg')&&map.get(row.id+'/after.jpg'))article.append(comparison(map.get(row.id+'/before.jpg'),map.get(row.id+'/after.jpg'),row.title));
   actions.append(edit,toggle,remove);article.append(label,a,actions);list.append(article);
  }
 }
 reload.onclick=()=>guarded(async()=>{galleryGeneration++;invalidate();photo.replaceChildren(new Option('Choose the finished photograph',''));await loadSources();await render();message.textContent='Updated.';});
 await guarded(async()=>{await loadSources();await render();});
}
async function scout(s,host){
 const info=status(),list=e('div',null,'mm-list'),form=e('form'),grid=e('div',null,'mm-fields'),inputs={},sample=fileInput(),search=input('search');
 const names={name:'Location name',address:'Address',parking:'Parking & access',permit:'Permit / permission notes',lighting:'Lighting / golden hour notes',weather:'Weather observations',notes:'Other notes'};
 for(const [key,label] of Object.entries(names)){const n=key==='name'||key==='address'?input('text',key==='name'?160:500):e('textarea');n.maxLength=key==='notes'?3000:key==='name'?160:key==='address'?500:1000;n.rows=3;n.required=key==='name';inputs[key]=n;grid.append(field(label,n));}
 const save=e('button','Save location');save.type='submit';const cancel=button('Cancel edit',()=>reset(),true);cancel.hidden=true;const actions=e('div',null,'mm-actions');actions.append(save,cancel);
 form.append(grid,field('Sample photograph (optional)',sample),actions);host.append(e('h2','Location scout'),e('p','Private location notebook. Record access, permits, light and weather observations. Verify conditions before every shoot.'),form,info,field('Search locations',search),list);
 const bucket=s.storage.from('studio-scout-media');let editing=null,data=[],busy=false,renderVersion=0;
 const reset=()=>{editing=null;form.reset();cancel.hidden=true;save.textContent='Save location';};
 async function refresh(){data=await rows(s,'studio_scout_locations','*',q=>q.order('name'));await render();}
 async function render(){
  const v=++renderVersion,cards=[];const query=search.value.toLowerCase().trim();for(const rec of data.filter(x=>[x.name,x.address,x.notes].join(' ').toLowerCase().includes(query))){
   const item=e('article',null,'mm-item');item.append(e('h3',rec.name),e('p',rec.address));
   if(rec.has_photo){const r=await bucket.createSignedUrl(rec.id+'.jpg',180);if(r.data?.signedUrl){const img=e('img');img.alt='Location sample';img.src=r.data.signedUrl;img.referrerPolicy='no-referrer';item.append(img);}}
   for(const k of ['parking','permit','lighting','weather','notes'])if(rec[k])item.append(e('p',names[k]+': '+rec[k]));
   const a=e('div',null,'mm-actions');if(rec.address){const maps=e('a','Open in maps');maps.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(rec.address);maps.target='_blank';maps.rel='noopener noreferrer';a.append(maps);}
   a.append(button('Edit',()=>{editing=rec;for(const k in inputs)inputs[k].value=rec[k]||'';sample.value='';cancel.hidden=false;save.textContent='Save changes';form.scrollIntoView({block:'start'});},true),button('Remove',async()=>{if(busy||!confirm('Remove this saved location?'))return;busy=true;try{if(rec.has_photo)take(await bucket.remove([rec.id+'.jpg']));take(await s.from('studio_scout_locations').delete().eq('id',rec.id).select('id').single());if(editing?.id===rec.id)reset();await refresh();info.textContent='Location removed.';}catch(err){info.textContent=err.message;}finally{busy=false;}},true));item.append(a);cards.push(item);
  }if(v!==renderVersion)return;list.replaceChildren(...cards);if(!cards.length)list.append(e('p','No matching saved locations.'));
 }
 search.oninput=()=>void render();form.onsubmit=async ev=>{ev.preventDefault();if(busy||!form.reportValidity())return;busy=true;save.disabled=true;const id=editing?.id||crypto.randomUUID(),values={};for(const k in inputs)values[k]=inputs[k].value.trim();
 try{const image=sample.files[0]?await imageCopy(sample.files[0]):null;if(editing)take(await s.from('studio_scout_locations').update(values).eq('id',id).select('id').single());else take(await s.from('studio_scout_locations').insert({id,...values}));
 if(image){take(await bucket.upload(id+'.jpg',image.blob,{...jpg(),upsert:!!editing?.has_photo}));take(await s.from('studio_scout_locations').update({has_photo:true}).eq('id',id).select('id').single());}
 reset();await refresh();info.textContent='Location saved.';}catch(err){info.textContent='Location may have been saved without its photo. Refresh to check before retrying. '+err.message;await refresh().catch(()=>{});}finally{busy=false;save.disabled=false;}};
 try{await refresh();}catch(err){info.textContent='Location scout unavailable. '+err.message;}
}
async function init(){const access=$('creativeAccess'),workspace=$('creativeWorkspace');if(!access)return;
 try{const s=await C.adminDb();workspace.hidden=false;access.textContent='';s.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){workspace.replaceChildren();workspace.hidden=true;access.textContent='Sign in again.';$('creativeSignIn').hidden=false;}});await Promise.all([comparisons(s,$('studioCompare')),scout(s,$('studioScout'))]);}
 catch(err){access.textContent=err.message;$('creativeSignIn').hidden=false;}}
document.addEventListener('DOMContentLoaded',init);
})();
