/* Private project board; never publishes references. */
(()=>{'use strict';
const E=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
const tr=(en,es)=>document.documentElement.lang.startsWith('es')?es:en;
const categories={inspiration:['Inspiration','Inspiración'],outfit:['Outfit','Vestuario'],pose:['Pose','Poses'],palette:['Color palette','Paleta'],location:['Location','Lugar'],notes:['Notes','Notas']};
const states={pending:['Awaiting review','Pendiente'],approved:['Approved','Aprobado'],revision:['Needs revision','Requiere cambios']};
const label=a=>tr(...a);
const take=r=>{if(r.error)throw Error('Board unavailable');return r.data;};
function mount(host,s,id,admin=false){
 const root=E('details');root.className='creative-direction-board';root.append(E('summary',tr('Creative direction board','Tablero creativo')));
 const status=E('p');status.setAttribute('role','status');const list=E('div'),form=E('form');form.hidden=true;
 const category=E('select');for(const [k,v] of Object.entries(categories)){const o=E('option',label(v));o.value=k;category.append(o);}
 const title=E('input');title.required=true;title.maxLength=120;
 const notes=E('textarea');notes.maxLength=3000;notes.rows=3;
 const url=E('input');url.type='url';url.maxLength=2000;url.placeholder='https://…';
 const field=(name,input)=>{const l=E('label',name);l.append(input);return l;};
 const submit=E('button',tr('Add reference','Agregar referencia'));submit.type='submit';submit.className='production-button';
 form.append(field(tr('Category','Categoría'),category),field(tr('Title','Título'),title),field(tr('Creative notes','Notas creativas'),notes),field(tr('Reference link (optional)','Enlace de referencia (opcional)'),url),submit);
 root.append(E('p',tr('Private to the linked client and studio. Links are not published.','Privado para el cliente vinculado y el estudio. Los enlaces no se publican.')),status,list,form);host.append(root);
 let busy=false;
 async function refresh(){list.replaceChildren();form.hidden=true;status.textContent=tr('Loading…','Cargando…');try{
 const rows=take(await s.from('creative_direction_items').select('id,category,title,notes,reference_url,status').eq('project_id',id).order('created_at',{ascending:false}).limit(200));
 if(!root.isConnected)return;
 for(const row of rows){const card=E('article');card.append(E('strong',row.title),E('p',label(categories[row.category])+' · '+label(states[row.status])),E('p',row.notes));
 if(row.reference_url){try{const u=new URL(row.reference_url);if(u.protocol==='https:'){const a=E('a',tr('Open reference','Abrir referencia'));a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';card.append(a);}}catch{}}
 if(admin){const select=E('select');select.setAttribute('aria-label',tr('Review status','Estado de revisión'));for(const [k,v] of Object.entries(states)){const o=E('option',label(v));o.value=k;select.append(o);}select.value=row.status;select.onchange=async()=>{select.disabled=true;try{take(await s.from('creative_direction_items').update({status:select.value}).eq('id',row.id).eq('project_id',id).select('id').single());await refresh();}catch{select.value=row.status;status.textContent=tr('Review could not be saved.','No se pudo guardar.');}finally{select.disabled=false;}};card.append(select);}
 list.append(card);}
 status.textContent=rows.length?'':tr('No references yet.','Sin referencias todavía.');form.hidden=false;
 }catch{status.textContent=tr('Board temporarily unavailable.','Tablero temporalmente no disponible.');}}
 root.addEventListener('toggle',()=>{if(root.open&&!busy)void refresh();});
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;submit.disabled=true;try{const link=url.value.trim();if(link&&new URL(link).protocol!=='https:')throw Error();take(await s.from('creative_direction_items').insert({project_id:id,category:category.value,title:title.value.trim(),notes:notes.value.trim(),reference_url:link||null}));form.reset();await refresh();}catch{status.textContent=tr('Reference could not be saved. Use an HTTPS link.','No se pudo guardar. Usa un enlace HTTPS.');}finally{busy=false;submit.disabled=false;}};
 return root;
}
window.MonseDirection=Object.freeze({mount});
})();
