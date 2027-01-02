(() => {
 const copy={
  en:{back:'← Back to sign in',brand:'MONSE MEDIA · PRIVATE CLIENT SPACE',heading:'Reset your password',intro:'Enter the email you use for Client Space.',email:'Email address',send:'Email me a code',code:'Verification code',password:'New password',hint:'Use at least 12 characters.',confirm:'Confirm new password',reset:'Reset password',restart:'Request another code or change email',checking:'Checking email recovery…',help:'Get account help',signin:'Sign in with your new password',sent:'If that address has an eligible account, we’ll email an 8-digit code. It expires in 10 minutes. Check your spam folder if it doesn’t arrive.',entry:'Enter the code from your email and choose a new password.',unavailable:'Automatic email recovery isn’t available right now. You can still get help with your account.',invalid:'That code is invalid, expired, or already used. Check the email and code, or request another.',match:'Enter matching passwords with at least 12 characters.',limited:'Too many attempts. Wait ten minutes and try again.',saved:'Your password was reset and other sessions were signed out.',error:'We couldn’t complete that request. Try again in a moment.',waiting:'One moment…'},
  es:{back:'← Volver al inicio de sesión',brand:'MONSE MEDIA · ESPACIO PRIVADO PARA CLIENTES',heading:'Restablece tu contraseña',intro:'Ingresa el correo que usas para acceder a tu espacio de cliente.',email:'Correo electrónico',send:'Enviarme un código',code:'Código de verificación',password:'Nueva contraseña',hint:'Usa al menos 12 caracteres.',confirm:'Confirma la nueva contraseña',reset:'Restablecer contraseña',restart:'Solicitar otro código o cambiar el correo',checking:'Comprobando la recuperación por correo…',help:'Recibir ayuda con mi cuenta',signin:'Iniciar sesión con mi nueva contraseña',sent:'Si hay una cuenta que se puede recuperar con ese correo, te enviaremos un código de 8 dígitos. Vence en 10 minutos. Si no llega, revisa el correo no deseado.',entry:'Ingresa el código del correo y elige una nueva contraseña.',unavailable:'La recuperación automática por correo no está disponible en este momento. Aún puedes pedir ayuda con tu cuenta.',invalid:'El código no es válido, venció o ya se usó. Revisa el correo y el código, o solicita otro.',match:'Ingresa dos contraseñas iguales de al menos 12 caracteres.',limited:'Demasiados intentos. Espera diez minutos y vuelve a intentarlo.',saved:'Tu contraseña se restableció y se cerraron las otras sesiones.',error:'No pudimos completar la solicitud. Intenta de nuevo en un momento.',waiting:'Un momento…'}
 };
 const $=id=>document.getElementById(id), request=$('recoveryRequest'), reset=$('recoveryReset'), status=$('recoveryStatus'), toggle=$('recoveryLanguage');
 const langQuery=new URLSearchParams(location.search).get('lang');
 let lang=langQuery==='es'||(langQuery!=='en'&&navigator.language?.toLowerCase().startsWith('es'))?'es':'en';
 let view='checking', notice='checking', busy=false, email='';
 delete status.dataset.copy;
 function render(){
  document.documentElement.lang=lang;
  document.title=copy[lang].heading+' | Monse Media';
  document.querySelectorAll('[data-copy]').forEach(el=>{el.textContent=copy[lang][el.dataset.copy];});
  toggle.textContent=lang==='en'?'Español':'English';toggle.lang=lang==='en'?'es':'en';
  $('recoveryIntro').textContent=view==='reset'?copy[lang].entry:['done','unavailable'].includes(view)?'':copy[lang].intro;
  request.hidden=view!=='request';reset.hidden=view!=='reset';$('recoveryDone').hidden=view!=='done';$('recoveryHelp').hidden=view!=='unavailable';
  status.textContent=notice?copy[lang][notice]:'';
  for(const button of document.querySelectorAll('form button'))button.disabled=busy;
 }
 function set(v,n=''){view=v;notice=n;render();}
 function statusOf(res, fallback){return res.status===429?'limited':res.status===503?'unavailable':res.status===400?fallback:'error';}
 async function post(data){return fetch('/api/client-records',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});}
 toggle.addEventListener('click',()=>{lang=lang==='en'?'es':'en';render();});
 $('recoveryRestart').addEventListener('click',()=>{reset.reset();set('request');request.elements.email.focus();});
 request.addEventListener('submit',async ev=>{
  ev.preventDefault();if(busy||view!=='request')return;
  email=request.elements.email.value.trim();
  busy=true;notice='waiting';render();
  try{
   const res=await post({action:'request-password-recovery',email,language:lang});
   if(res.status===202){reset.reset();reset.elements.username.value=email;set('reset','sent');reset.elements.code.focus();}
   else {notice=statusOf(res,'error');if(notice==='unavailable')view='unavailable';}
  }catch{notice='error';}
  finally{busy=false;render();}
 });
 reset.addEventListener('submit',async ev=>{
  ev.preventDefault();if(busy||view!=='reset')return;
  const fields=reset.elements,p=fields.password.value,confirmPassword=fields.confirmPassword.value;
  if(p!==confirmPassword||Array.from(p).length<12){notice='match';render();fields.confirmPassword.focus();return;}
  busy=true;notice='waiting';render();
  try{
   const res=await post({action:'reset-password-recovery',email,code:fields.code.value,password:p,confirmPassword});
   if(res.ok){reset.reset();request.reset();email='';set('done','saved');$('recoveryDone').querySelector('a').focus();}
   else {notice=statusOf(res,'invalid');if(notice==='unavailable'){reset.reset();view='unavailable';}}
  }catch{notice='error';}
  finally{busy=false;render();}
 });
 render();
 (async()=>{
  try{const r=await fetch('/api/client-records',{credentials:'same-origin',cache:'no-store'});if(r.ok&&(await r.json()).passwordRecovery===true){set('request');return;}}catch{}
  set('unavailable','unavailable');
 })();
})();
