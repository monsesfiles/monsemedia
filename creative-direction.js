(()=>{'use strict';
const C=window.MonseCreative;if(!C)return;const {e,tr,take,field,button,input,select,status,imageCopy}=C;
const cats=()=>({inspiration:tr('Inspiration','Inspiración'),outfit:tr('Outfit','Vestuario'),pose:tr('Pose','Poses'),palette:tr('Color palette','Paleta'),location:tr('Location','Lugar'),notes:tr('Notes','Notas')});
const states=()=>({pending:tr('Awaiting studio review','Pendiente de revisión'),approved:tr('Approved','Aprobado'),revision:tr('Needs revision','Requiere cambios')});
const decisions=()=>({comment:tr('Comment','Comentario'),approved:tr('Approve this idea','Aprobar esta idea'),revision:tr('Suggest a change','Sugerir un cambio')});
function mount(host,s,id,admin=false,userId=null,title=null){
 const root=e('details',null,'mm-creative');root.append(e('summary',title||tr('Creative direction board','Tablero creativo')));
 const message=status(),list=e('div',null,'mm-list'),form=e('form'),grid=e('div',null,'mm-fields'),category=select(cats()),name=input(),notes=e('textarea'),url=input('url',2000),image=input('file'),save=e('button',tr('Add reference','Agregar referencia'));name.required=true;name.maxLength=120;notes.maxLength=3000;notes.rows=3;image.accept='image/jpeg,image/png,image/webp';save.type='submit';form.hidden=true;
 grid.append(field(tr('Category','Categoría'),category),field(tr('Title','Título'),name),field(tr('Creative notes','Notas creativas'),notes),field(tr('Reference link (optional)','Enlace de referencia (opcional)'),url),field(tr('Inspiration photograph (optional)','Foto de inspiración (opcional)'),image));form.append(grid,save);
 root.append(e('p',tr('Only the studio and the linked client can view these references. They are never added to the public portfolio.','Solo el estudio y el cliente vinculado pueden ver las referencias. No se publican.')),message,list,form);host.append(root);
 let busy=false,version=0;
 function comments(item,container){
  const details=e('details'),log=e('div'),feedback=e('form'),kind=select(decisions()),body=e('textarea'),feedbackMessage=status(),add=e('button',tr('Send feedback','Enviar comentarios'));body.maxLength=2000;body.rows=2;add.type='submit';
  feedback.append(field(tr('Decision','Decisión'),kind),field(tr('Message','Mensaje'),body),add,feedbackMessage);details.append(e('summary',tr('Feedback & approvals','Comentarios y aprobaciones')),log,feedback);container.append(details);
  async function load(){try{const data=take(await s.from('creative_direction_comments').select('id,author_id,decision,body,created_at').eq('item_id',item.id).order('created_at').limit(200));if(!root.isConnected)return;log.replaceChildren();for(const c of data){const text=e('p');text.append(e('strong',(c.author_id===userId?tr('You','Tú'):tr('Project participant','Participante'))+' · '+decisions()[c.decision]),e('span',c.body?' — '+c.body:''));log.append(text);}if(!data.length)log.append(e('p',tr('No feedback yet.','Sin comentarios todavía.')));}catch{feedbackMessage.textContent=tr('Feedback could not load.','No se pudo cargar.');}}
  details.ontoggle=()=>{if(details.open)void load();};
  feedback.onsubmit=async ev=>{ev.preventDefault();if(add.disabled)return;if(kind.value==='comment'&&!body.value.trim()){feedbackMessage.textContent=tr('Enter a comment.','Escribe un comentario.');return;}add.disabled=true;try{take(await s.from('creative_direction_comments').insert({item_id:item.id,decision:kind.value,body:body.value.trim()}));feedback.reset();feedbackMessage.textContent=tr('Feedback saved.','Comentario guardado.');await load();}catch{feedbackMessage.textContent=tr('Could not save feedback.','No se pudo guardar.');}finally{add.disabled=false;}};
 }
 async function refresh(){
  const v=++version;form.hidden=true;message.textContent=tr('Loading…','Cargando…');
  try{const data=take(await s.from('creative_direction_items').select('id,category,title,notes,reference_url,attachment_path,status').eq('project_id',id).order('created_at',{ascending:false}).limit(200));if(v!==version||!root.isConnected)return;
   const cards=[];for(const r of data){const card=e('article',null,'mm-item');card.append(e('h3',r.title),e('p',cats()[r.category]+' · '+states()[r.status]),e('p',r.notes));
    if(r.reference_url){try{const u=new URL(r.reference_url);if(u.protocol==='https:'&&!u.username&&!u.password){const link=e('a',tr('Open reference','Abrir referencia'));link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';card.append(link);}}catch{}}
    if(r.attachment_path){const signed=await s.storage.from('creative-board-media').createSignedUrl(r.attachment_path,180);if(signed.data?.signedUrl){const img=e('img');img.alt=tr('Creative reference','Referencia creativa');img.src=signed.data.signedUrl;img.referrerPolicy='no-referrer';card.append(img);}}
    if(admin){const review=select(states());review.value=r.status;card.append(field(tr('Studio review','Revisión del estudio'),review));review.onchange=async()=>{review.disabled=true;try{take(await s.from('creative_direction_items').update({status:review.value}).eq('id',r.id).eq('project_id',id).select('id').single());await refresh();}catch{review.value=r.status;message.textContent=tr('Review could not be saved.','No se pudo guardar.');}finally{review.disabled=false;}};}
    comments(r,card);cards.push(card);
   }if(v!==version||!root.isConnected)return;list.replaceChildren(...cards);message.textContent=data.length?'':tr('No references yet.','Sin referencias todavía.');form.hidden=false;
  }catch{if(v===version)message.textContent=tr('Board temporarily unavailable. Existing project controls are unaffected.','Tablero temporalmente no disponible.');}
 }
 root.ontoggle=()=>{if(root.open&&!busy)void refresh();};
 form.onsubmit=async ev=>{ev.preventDefault();if(busy||!form.reportValidity())return;busy=true;save.disabled=true;let path=null;const bucket=s.storage.from('creative-board-media');
  try{const link=url.value.trim();if(link){const u=new URL(link);if(u.protocol!=='https:'||u.username||u.password)throw Error('Use an HTTPS reference link.');}if(!name.value.trim())throw Error('Enter a title.');
   if(image.files[0]){const copy=await imageCopy(image.files[0]);path=id+'/'+crypto.randomUUID()+'.jpg';take(await bucket.upload(path,copy.blob,{contentType:'image/jpeg',upsert:false}));}
   take(await s.from('creative_direction_items').insert({project_id:id,category:category.value,title:name.value.trim(),notes:notes.value.trim(),reference_url:link||null,attachment_path:path}));form.reset();await refresh();
  }catch(err){if(path){const check=await s.from('creative_direction_items').select('id').eq('attachment_path',path).maybeSingle();if(!check.error&&!check.data)await bucket.remove([path]);}message.textContent=tr('Reference could not be saved. Check the file and HTTPS link.','No se pudo guardar. Revisa el archivo y el enlace HTTPS.');}finally{busy=false;save.disabled=false;}
 };
 return root;
}
let clientGeneration=0;
function resetClient(){clientGeneration++;document.getElementById('creativeDirectionClientList')?.replaceChildren();}
async function mountClient(data){resetClient();const host=document.getElementById('creativeDirectionClientList'),v=clientGeneration;if(!host)return;try{const s=await window.MonseAPI.deliveryClient(),u=take(await s.auth.getUser()).user;if(!u||u.id!==data.profile.id||v!==clientGeneration)return;const projects=new Map([...data.upcoming,...data.requests,...data.past].map(p=>[p.id,p]));for(const [id,p] of projects)mount(host,s,id,false,u.id,(p.event_type||p.service||tr('Project','Proyecto'))+(p.event_date?' · '+p.event_date:''));if(!projects.size)host.append(e('p',tr('Your project boards will appear here when you start a booking.','Los tableros aparecerán al iniciar una reserva.')));}catch{if(v===clientGeneration)host.textContent=tr('Creative boards unavailable.','Tableros no disponibles.');}}
window.MonseDirection=Object.freeze({mount,mountClient,resetClient});
})();
