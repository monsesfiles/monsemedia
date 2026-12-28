(()=>{'use strict';
const C=window.MonseCreative;if(!C)return;const {e,tr,field,input,select,button,status,imageCopy}=C;
const rates={'4x6':18,'5x7':128,'8x10':294,'8x8':284,'11x14':786,'12x18':1086,'16x20':1486,'20x30':2086,'24x36':2286};
let active=null;
async function open(photoBlob=null){
 if(active?.open)return;
 const dialog=e('dialog',null,'mm-creative');active=dialog;dialog.setAttribute('aria-label',tr('Virtual print preview','Vista previa de impresión'));const close=button(tr('Close','Cerrar'),()=>dialog.close(),true),message=status(),wall=e('div',null,'mm-print-wall'),roomImage=e('img'),frame=e('div',null,'mm-print-frame'),print=e('img');
 roomImage.alt=tr('Your room','Tu habitación');roomImage.hidden=true;print.alt=tr('Print preview','Vista previa de impresión');frame.hidden=true;frame.append(print);wall.append(roomImage,frame);
 const room=input('file'),photo=input('file');room.accept=photo.accept='image/jpeg,image/png,image/webp';const size=select(Object.fromEntries(Object.keys(rates).map(x=>[x,x.replace('x',' × ')+' in']))),orientation=select({portrait:tr('Portrait','Vertical'),landscape:tr('Landscape','Horizontal')}),width=input('number'),x=input('range'),y=input('range'),price=e('p'),grid=e('div',null,'mm-fields');
 size.value='16x20';width.min='24';width.max='1000';width.step='1';width.value='120';x.min=y.min='0';x.max=y.max='100';x.value=y.value='50';
 grid.append(field(tr('Room photo (stays on this device)','Foto de habitación (solo en este dispositivo)'),room),field(tr('Photograph to print','Fotografía para imprimir'),photo),field(tr('Wall width shown in the room photo (inches)','Ancho de pared en la foto (pulgadas)'),width),field(tr('Print size','Tamaño de impresión'),size),field(tr('Orientation','Orientación'),orientation),field(tr('Horizontal position','Posición horizontal'),x),field(tr('Vertical position','Posición vertical'),y));
 dialog.append(close,e('h2',tr('See it on your wall.','Mírala en tu pared.')),e('p',tr('For approximate scale, take a straight-on photo of the wall and enter the real width visible in that photo. The preview crops to the selected print ratio. Nothing is uploaded or ordered.','Para una escala aproximada, toma una foto frontal de la pared y escribe el ancho real visible. La vista se recorta al tamaño elegido. No se sube ni se pide nada.')),grid,wall,price,message);document.body.append(dialog);let roomURL=null,photoURL=null,version=0,roomVersion=0;
 function update(){const dims=size.value.split('x').map(Number),w=orientation.value==='portrait'?Math.min(...dims):Math.max(...dims),h=orientation.value==='portrait'?Math.max(...dims):Math.min(...dims),real=Number(width.value);const okay=width.checkValidity()&&real>=24&&real<=1000;frame.hidden=!photoURL||!okay;
  const wp=100*w/real;frame.style.width=wp+'%';frame.style.aspectRatio=w+'/'+h;frame.style.left=x.value+'%';frame.style.top=y.value+'%';
  price.textContent=tr('Estimated single print: ','Impresión estimada: ')+new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format((rates[size.value]+500)/100)+tr(' (including the $5 per-order handling fee; final quote and availability confirmed by Monse).',' (incluye $5 de gestión por pedido; Monse confirma el precio final y disponibilidad).');
 }
 function setRoom(blob){const n=++roomVersion;return imageCopy(blob).then(({blob,width:w,height:h})=>{if(!dialog.open||n!==roomVersion)return;if(roomURL)URL.revokeObjectURL(roomURL);roomURL=URL.createObjectURL(blob);roomImage.src=roomURL;roomImage.hidden=false;wall.style.aspectRatio=w+'/'+h;}).catch(err=>{message.textContent=err.message;});}
 async function setPhoto(blob){const n=++version;try{const copy=await imageCopy(blob);if(!dialog.open||n!==version)return;if(photoURL)URL.revokeObjectURL(photoURL);photoURL=URL.createObjectURL(copy.blob);print.src=photoURL;orientation.value=copy.width>copy.height?'landscape':'portrait';update();}catch(err){message.textContent=err.message;}}
 room.onchange=()=>{if(room.files[0])void setRoom(room.files[0]);};photo.onchange=()=>{if(photo.files[0])void setPhoto(photo.files[0]);};for(const el of [size,orientation,width,x,y])el.addEventListener('input',update);
 dialog.addEventListener('close',()=>{version++;roomVersion++;if(roomURL)URL.revokeObjectURL(roomURL);if(photoURL)URL.revokeObjectURL(photoURL);dialog.remove();active=null;},{once:true});dialog.showModal();update();if(photoBlob)await setPhoto(photoBlob);
}
window.MonsePrint=Object.freeze({open,close:()=>active?.close()});
document.addEventListener('DOMContentLoaded',()=>{const b=document.getElementById('creativePrintLaunch');if(b)b.onclick=()=>open();});
})();
