/* Gallery print request drafts use only explicit selections from an already-loaded released gallery. */
(function(root){
  'use strict';
  const KEY='monse-gallery-print-draft-v1',MAX=12;
  const SIZES=Object.freeze(['4x6','5x7','8x10','11x14','12x18','16x20','20x30','24x36']);
  const refValue=(value)=>typeof value==='string'||typeof value==='number'?String(value):'';
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const ref=(value,kind)=>{const out=refValue(value);return uuid.test(out)||(kind==='project'&&/^[1-9]\d{0,10}$/.test(out))?out.toLowerCase():null;};
  function clean(draft){
    const kind=draft?.kind;
    if(!['gallery','project'].includes(kind))return null;
    const reference=ref(draft.reference,kind);
    if(!reference||!Array.isArray(draft.lines)||draft.lines.length===0||draft.lines.length>MAX)return null;
    const seen=new Set(),lines=[];
    for(const row of draft.lines){
      const photo=ref(row?.photo,kind),size=row?.size,raw=refValue(row?.qty),qty=/^\d{1,2}$/.test(raw)?Number(raw):NaN;
      if(!photo||!SIZES.includes(size)||!Number.isInteger(qty)||qty<1||qty>20)return null;
      const key=photo+':'+size;if(seen.has(key))return null;
      seen.add(key);lines.push({photo,size,qty});
    }
    return {kind,reference,lines};
  }
  function format(draft){
    const data=clean(draft);if(!data)return null;
    return [
      'Gallery print request for Monsé — please confirm availability and quote.',
      (data.kind==='project'?'Client project':'Gallery')+' reference: '+data.reference,
      ...data.lines.map((r,i)=>(i+1)+') Photo '+r.photo+' | '+r.size+' in | Qty '+r.qty),
      'Request only. This is not an order, payment, or approval to print.'
    ].join('\n');
  }
  function consume(storage){
    try{
      const raw=storage.getItem(KEY);if(!raw)return null;
      storage.removeItem(KEY);
      if(raw.length>2500)return null;
      return format(JSON.parse(raw));
    }catch{return null;}
  }
  const language=()=>/^es\b/i.test(root.document?.documentElement.lang||'')?'es':'en';
  const text={
    en:{title:'Photo print request',help:'Choose specific photos, requested sizes and quantities. This opens a single editable message for Monsé. Nothing is ordered, paid, or sent automatically.',none:'Add a photo from this gallery to make a draft.',add:'Request prints',selected:'Print selections',photo:'Photo',size:'Print size (inches)',qty:'Quantity (1–20)',remove:'Remove size',more:'Add another size',review:'Review in contact form',clear:'Clear selections',preview:'Message preview',invalid:'Choose distinct sizes and a whole quantity of 1–20 for each row.',limit:'Up to 12 size rows per request.',broken:'Could not open a draft in this tab. Your selections are still here.'},
    es:{title:'Solicitud de impresiones',help:'Elige fotos específicas, tamaños y cantidades. Se abre un solo mensaje editable para Monsé. No se envía, cobra ni ordena nada automáticamente.',none:'Agrega una foto de esta galería para crear un borrador.',add:'Pedir impresiones',selected:'Impresiones seleccionadas',photo:'Foto',size:'Tamaño (pulgadas)',qty:'Cantidad (1–20)',remove:'Quitar tamaño',more:'Agregar otro tamaño',review:'Revisar en el formulario de contacto',clear:'Borrar selección',preview:'Vista previa del mensaje',invalid:'Elige tamaños distintos y cantidades enteras del 1 al 20 para cada fila.',limit:'Hasta 12 tamaños por solicitud.',broken:'No se pudo abrir el borrador en esta pestaña. Tu selección sigue aquí.'}
  };
  function mount(opts){
    const {container,kind,reference,files,isActive}=opts;
    const safeRef=ref(reference,kind);
    if(!container||!safeRef||!['gallery','project'].includes(kind)||!Array.isArray(files)||typeof isActive!=='function')return null;
    const doc=container.ownerDocument, t=()=>text[language()];
    const selected=new Map(), activeButtons=new Map();
    const authorized=new Map(files.flatMap((file,index)=>{const id=ref(file?.id,kind);return id?[[id,index+1]]:[];}));
    if(!authorized.size)return null;
    const el=(tag,label,host)=>{const e=doc.createElement(tag);if(label)e.textContent=label;host?.append(e);return e;};
    const button=(label,host,act)=>{const b=el('button',label,host);b.type='button';b.className='secondary';b.addEventListener('click',act);return b;};
    const host=el('details',null,container);host.className='gallery-print-request';
    const summary=el('summary',t().title,host), help=el('p',t().help,host), list=el('div',null,host),
      status=el('p',t().none,host), preview=el('pre',null,host), controls=el('div',null,host);
    status.setAttribute('role','status');preview.setAttribute('aria-label',t().preview);controls.className='gallery-print-controls';
    const clear=button(t().clear,controls,()=>{selected.clear();render();});
    const review=button(t().review,controls,()=>{
      if(!isActive())return;
      const current=clean(combine());if(!current){sync();return;}
      review.disabled=true;
      try{
        root.sessionStorage.setItem(KEY,JSON.stringify(current));
      }catch{review.disabled=false;status.textContent=t().broken;return;}
      // Direct same-tab navigation without query/hash, tokens, media or photos.
      root.location.assign('contact.html#contact');
    });
    let dead=false;
    const count=()=>[...selected.values()].reduce((sum,rows)=>sum+rows.length,0);
    function combine(){return {kind,reference:safeRef,lines:[...selected].flatMap(([photo,rows])=>rows.map(({size,qty})=>({photo,size,qty})))};}
    function sync(){
      const n=count(),message=n?format(combine()):null;
      summary.textContent=t().title+(n?' ('+n+')':'');help.textContent=t().help;
      status.textContent=n?(message?n+' / '+MAX:t().invalid):t().none;
      preview.textContent=message||'';preview.hidden=!message;preview.setAttribute('aria-label',t().preview);
      clear.hidden=n===0;clear.textContent=t().clear;review.hidden=n===0;review.disabled=!message;review.textContent=t().review;
      for(const [id,buttons] of activeButtons)for(const b of buttons){
        if(!b.isConnected)continue;
        b.textContent=selected.has(id)?t().selected:t().add;b.setAttribute('aria-label',b.textContent+' · '+t().photo+' '+authorized.get(id));
      }
      for(const b of list.querySelectorAll('[data-print-more]'))b.disabled=n>=MAX||b.dataset.full==='true';
    }
    function render(){
      const copy=t();list.replaceChildren();
      for(const [photo,rows] of selected){
        const field=el('fieldset',null,list);
        el('legend',copy.photo+' '+authorized.get(photo),field);
        rows.forEach((row,index)=>{
          const line=el('div',null,field);line.className='gallery-print-line';
          const sizeLabel=el('label',copy.size,line),select=el('select',null,sizeLabel);
          for(const value of SIZES){const item=el('option',value.replace('x',' × '),select);item.value=value;}
          select.value=row.size;select.addEventListener('change',()=>{row.size=select.value;sync();});
          const qtyLabel=el('label',copy.qty,line), qty=el('input',null,qtyLabel);
          qty.type='number';qty.min='1';qty.max='20';qty.step='1';qty.inputMode='numeric';qty.value=row.qty;
          qty.addEventListener('input',()=>{row.qty=qty.value;sync();});
          button(copy.remove,line,()=>{rows.splice(index,1);if(!rows.length)selected.delete(photo);render();});
        });
        const more=button(copy.more,field,()=>{
          const next=SIZES.find(size=>!rows.some(row=>row.size===size));
          if(!next||count()>=MAX)return;
          rows.push({size:next,qty:1});render();
        });
        more.dataset.printMore='';more.dataset.full=String(rows.length>=SIZES.length);
      }
      sync();
    }
    function action(file,holder){
      const id=ref(file?.id,kind);if(dead||!holder||!authorized.has(id))return;
      const selectedAtStart=selected.has(id), b=button(selectedAtStart?t().selected:t().add,holder,()=>{
        if(dead||!isActive())return;
        if(!selected.has(id)&&count()>=MAX){host.open=true;status.textContent=t().limit;return;}
        if(!selected.has(id))selected.set(id,[{size:SIZES[0],qty:1}]);
        host.open=true;render();summary.scrollIntoView?.({block:'nearest'});summary.focus();
      });
      b.classList.add('gallery-print-add');
      b.setAttribute('aria-label',b.textContent+' · '+t().photo+' '+authorized.get(id));
      const buttons=(activeButtons.get(id)||[]).filter(x=>x.isConnected);buttons.push(b);activeButtons.set(id,buttons);
    }
    const refresh=()=>{if(!dead)render();};
    root.addEventListener('monse-language-change',refresh);render();
    return Object.freeze({action,destroy(){dead=true;selected.clear();activeButtons.clear();root.removeEventListener('monse-language-change',refresh);host.remove();}});
  }
  const api=Object.freeze({KEY,SIZES,clean,format,consume,mount});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MonseGalleryPrints=api;
})(globalThis);
