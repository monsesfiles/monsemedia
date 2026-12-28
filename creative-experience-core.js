(()=>{'use strict';
const e=(tag,t,cls)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;if(cls)n.className=cls;return n;};
const tr=(en,es)=>document.documentElement.lang.toLowerCase().startsWith('es')?es:en;
const take=r=>{if(r.error)throw Error(r.error.message||'Request failed.');return r.data;};
const field=(label,input)=>{const l=e('label',label);l.append(input);return l;};
const button=(name,fn,secondary=false)=>{const b=e('button',name,secondary?'mm-secondary':'');b.type='button';if(fn)b.addEventListener('click',fn);return b;};
const input=(type='text',max=160)=>{const n=e('input');n.type=type;if(type==='text'||type==='url')n.maxLength=max;return n;};
const select=(items)=>{const s=e('select');for(const [v,t] of Object.entries(items)){const o=e('option',t);o.value=v;s.append(o);}return s;};
const status=()=>{const n=e('p','','mm-status');n.setAttribute('role','status');return n;};
async function imageCopy(blob){
 if(!blob||!blob.size||blob.size>150*1024*1024)throw Error(tr('Choose an image up to 150 MB.','Elige una imagen de hasta 150 MB.'));
 let img,url;
 try{
  if(typeof createImageBitmap==='function')try{img=await createImageBitmap(blob);}catch{}
  if(!img){url=URL.createObjectURL(blob);img=new Image();img.src=url;await img.decode();}
  const w=img.width,h=img.height;if(!w||!h)throw Error('Invalid image.');
  const scale=Math.min(1,1600/Math.max(w,h)),canvas=e('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing unavailable.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const data=await new Promise(res=>canvas.toBlob(res,'image/jpeg',.86));if(!data?.size||data.size>5242880)throw Error('Could not prepare website-sized image.');return {blob:data,width:canvas.width,height:canvas.height};
 }finally{img?.close?.();if(url)URL.revokeObjectURL(url);}
}
function comparison(before,after,title){
 const f=e('figure',null,'mm-comparison'),media=e('div',null,'mm-compare-media'),a=e('img'),b=e('img'),line=e('div',null,'mm-compare-line');
 a.alt=tr('Edited photograph','Fotografía editada');b.alt=tr('Original photograph','Fotografía original');b.className='mm-compare-before';a.referrerPolicy=b.referrerPolicy='no-referrer';a.src=after;b.src=before;
 a.addEventListener('load',()=>{if(a.naturalWidth)media.style.setProperty('--ratio',a.naturalWidth+'/'+a.naturalHeight);});
 media.append(a,b,line);const tags=e('div',null,'mm-compare-tags');tags.append(e('span',tr('Before','Antes')),e('span',tr('After','Después')));
 const range=input('range');range.min='0';range.max='100';range.value='50';range.setAttribute('aria-label',tr('Before and after reveal percentage','Porcentaje de comparación'));range.oninput=()=>media.style.setProperty('--split',range.value+'%');
 f.append(media,tags,range,e('figcaption',title||tr('Drag to compare the original and finished edit.','Desliza para comparar la edición.')));return f;
}
async function adminDb(){const s=await window.MonseAPI.deliveryClient(),session=await s.auth.getUser(),u=session.data?.user;if(session.error||!u?.email_confirmed_at)throw Error(tr('Please sign in to your verified Studio account.','Inicia sesión en tu cuenta de Studio verificada.'));const row=take(await s.from('studio_admins').select('user_id').eq('user_id',u.id).maybeSingle());if(!row)throw Error(tr('This page is available only to the Studio owner.','Esta página es solo para la propietaria del Studio.'));return s;}
window.MonseCreative=Object.freeze({e,tr,take,field,button,input,select,status,imageCopy,comparison,adminDb});
})();
