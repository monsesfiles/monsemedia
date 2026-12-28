/* Local follow-up drafts for the verified Studio owner's selected project. */
((root)=>{
'use strict';
const value=(v,n)=>String(v??'').trim().slice(0,n);
const line=(v,n)=>value(v,n).replace(/[\r\n\u2028\u2029]+/g,' ');
const reviewStates=new Set(['pending','more_info']);
function choices(project){
 const state=project?.status;
 if(typeof state!=='string'||project?.id==null)return [];
 if(reviewStates.has(state)&&!project.signed_at&&!project.published)return ['review'];
 if(state==='delivered')return ['delivered'];
 return [];
}
function compose(project,{kind,name,note,language,verified}={}){
 if(verified!==true||!choices(project).includes(kind))return null;
 const es=language==='es';
 const greeting=line(name,100)||(es?'':'there');
 const line1=es?(greeting?'Hola, '+greeting+':':'Hola:'):'Hi '+greeting+',';
 const subject=kind==='review'?(es?'Tu consulta con Monse Media':'Your Monse Media inquiry'):(es?'Tu entrega de Monse Media':'Your Monse Media delivery');
 const paragraph=kind==='review'
  ?(es?'Quería retomar tu consulta. Si hay algún detalle que quieras agregar o actualizar, puedes responder aquí.':'I wanted to follow up on your inquiry. If there are any details you’d like to share or update, you can reply here.')
  :(es?'Quería saber cómo te fue con tu entrega de Monse Media. Si tienes problemas para acceder o alguna pregunta sobre los archivos, avísame.':'I wanted to check in about your Monse Media delivery. If you have any trouble opening it or questions about the files, let me know.');
 return {subject,body:[line1,paragraph,value(note,800),es?'Gracias,\nMonsé':'Thanks,\nMonsé'].filter(Boolean).join('\n\n')};
}
if(typeof module==='object'&&module.exports){module.exports={choices,compose};return;}
const host=root.document?.getElementById('studioFollowUp');
if(!host)return;
const $=key=>host.querySelector('[data-follow-'+key+']');
const name=$('name'),note=$('note'),language=$('language'),verify=$('verify'),label=$('condition');
const output=$('output'),status=$('status'),make=$('draft'),copy=$('copy');
let selected=null,epoch=0;
function clearDraft(){epoch++;output.value='';output.hidden=true;copy.disabled=true;status.textContent='';}
function reset(){
 selected=null;host.hidden=true;host.open=false;make.disabled=true;
 name.value='';note.value='';language.value='en';verify.checked=false;label.textContent='';clearDraft();
}
function setProject(project){
 reset();
 const [kind]=choices(project);
 if(!kind)return;
 selected={kind,project:{id:project.id,status:project.status,published:project.published,signed_at:project.signed_at}};
 name.value=line(project.name,100);
 label.textContent=kind==='review'
  ?'This project is pending review or marked More info. Studio can’t tell whether you’ve already contacted the client.'
  :'This project is marked Delivered. Studio can’t tell whether the client received or opened the delivery.';
 host.hidden=false;
}
for(const input of [name,note,language,verify])input.addEventListener('input',()=>{clearDraft();make.disabled=!verify.checked||!selected;});
make.addEventListener('click',()=>{
 const draft=selected&&compose(selected.project,{kind:selected.kind,name:name.value,note:note.value,language:language.value,verified:verify.checked});
 if(!draft)return;
 output.value=(language.value==='es'?'Asunto: ':'Subject: ')+draft.subject+'\n\n'+draft.body;output.hidden=false;copy.disabled=false;
 status.textContent='Draft ready. Edit and check the recipient before you use it.';
});
copy.addEventListener('click',async()=>{
 const at=epoch;
 if(!selected||!verify.checked||!output.value.trim())return;
 try{await root.navigator.clipboard.writeText(output.value);if(at===epoch)status.textContent='Copied. Nothing was sent or saved.';}
 catch{if(at===epoch){output.focus();output.select();status.textContent='Select and copy the draft manually.';}}
});
root.MonseFollowUp=Object.freeze({setProject,reset});
reset();
})(typeof window==='object'?window:globalThis);
