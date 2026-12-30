/* No authorization decisions here: this only recommends actions verified by existing data. */
((root,factory)=>{
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MonseProjectNext=api;
})(globalThis,()=>{
 'use strict';
 const copy={
  contract:['Your agreement is ready','Tu contrato está listo','Review and sign your approved agreement. Signing doesn’t reserve a date or send payment.','Revisa y firma tu contrato aprobado. Firmarlo no reserva una fecha ni envía un pago.','Review and sign','Revisar y firmar','#contractSection'],
  payment:['Payment is your next step','El pago es tu siguiente paso','Monsé shared payment instructions. Verify the recipient and amount before sending.','Monsé compartió las instrucciones. Verifica el destinatario y el monto antes de pagar.','View payment instructions','Ver instrucciones de pago','#projectPayment'],
  gallery:['Your files are ready','Tus archivos están listos','Your balance is verified and your released files are available.','Tu saldo está verificado y tus archivos están disponibles.','Open gallery','Abrir galería','#gallerySection'],
  review:['Waiting on Monsé','En espera de Monsé','Monsé is reviewing your request. No action is needed right now.','Monsé está revisando tu solicitud. No necesitas hacer nada por ahora.'],
  details:['Monsé needs a few more details','Monsé necesita algunos detalles más','Send the requested information so she can continue reviewing your project.','Envía la información solicitada para que pueda seguir revisando tu proyecto.','Contact Monsé','Contactar a Monsé','contact.html#contact'],
  closed:['This project is closed','Este proyecto está cerrado','Contact Monsé if you have a question about this project.','Contacta a Monsé si tienes una pregunta sobre este proyecto.','Contact Monsé','Contactar a Monsé','contact.html#contact'],
  recovery:['Downloads aren’t available here yet','Las descargas aún no están disponibles aquí','Your project record is available, but its gallery files can’t be downloaded here.','Puedes consultar tu proyecto, pero no descargar sus archivos aquí.','Contact Monsé','Contactar a Monsé','contact.html#contact'],
  instructions:['Waiting for payment instructions','En espera de las instrucciones de pago','A balance is recorded, but instructions haven’t been shared. Check with Monsé before sending anything.','Hay un saldo registrado, pero faltan las instrucciones. Consulta con Monsé antes de pagar.','Contact Monsé','Contactar a Monsé','contact.html#contact'],
  release:['Waiting for gallery access','En espera del acceso a la galería','This project is marked delivered, but downloadable files aren’t confirmed here.','El proyecto figura como entregado, pero no hay archivos descargables confirmados aquí.','Contact Monsé','Contactar a Monsé','contact.html#contact'],
  loading:['Checking project details','Consultando los detalles del proyecto','Payment and download options appear once verified.','Las opciones de pago y descarga aparecen cuando están verificadas.'],
  unavailable:['Couldn’t check payment details','No se pudieron consultar los pagos','Your project is still available. Check with Monsé before making a payment.','Tu proyecto sigue disponible. Consulta con Monsé antes de hacer un pago.','Contact Monsé','Contactar a Monsé','contact.html#contact'],
  progress:['Waiting on Monsé','En espera de Monsé','There’s nothing confirmed for you to do right now. Check back here for your next step.','No tienes ninguna acción confirmada por ahora. Vuelve aquí para consultar tu siguiente paso.']
 };
 const nonempty=s=>typeof s==='string'&&s.trim().length>0;
 function describe(project,files,payment,paymentState,storageRecovery){
  if(!project)return null;
  if(['cancelled','declined'].includes(project.status)||payment?.plan?.stage==='cancelled'||project.appointment?.status==='cancelled')return 'closed';
  if(project.status==='approved'&&nonempty(project.contract_text)&&!project.signed_at)return 'contract';
  if(project.status==='more_info')return 'details';
  if(project.status==='pending')return 'review';
  const state=payment?.state;
  if(state?.action?.available===true&&Number.isSafeInteger(state.amount)&&state.amount>0){
   if(payment.hasInstructions&&(state.kind==='deposit'||state.kind==='balance'))return 'payment';
   return 'instructions';
  }
  if(!storageRecovery&&project.published===true&&nonempty(project.signed_at)&&state?.totals?.remaining===0&&
     Array.isArray(files)&&files.some(file=>nonempty(file?.id)))return 'gallery';
  if(storageRecovery&&(project.status==='delivered'||project.published===true))return 'recovery';
  if(paymentState==='loading')return 'loading';
  if(paymentState==='unavailable')return 'unavailable';
  if(project.status==='delivered'||project.published===true)return 'release';
  return 'progress';
 }
 function message(key,lang){
  if(!key||!Object.hasOwn(copy,key))return null;
  const row=copy[key],i=lang?.startsWith('es')?1:0;
  return {heading:row[i],detail:row[2+i],label:row[4+i],href:row[6]};
 }
 return Object.freeze({describe,message});
});
