/* Private Studio: manually pasted message → reviewable draft. No account access, network, or persistence. */
(function(root){
  'use strict';
  const MAX_MESSAGE=6000;
  const definitions=[
    ['name','Client name',/^(?:client(?: name)?|(?:my )?name|cliente|(?:mi )?nombre)\s*[:\-]\s*(.+)$/i],
    ['contact','Contact',/^(?:email|e-mail|phone|contact|correo|tel[eé]fono|contacto)\s*[:\-]\s*(.+)$/i],
    ['service','Service requested',/^(?:service|session type|project type|servicio|tipo de sesi[oó]n|tipo de proyecto)\s*[:\-]\s*(.+)$/i],
    ['date','Requested date or availability',/^(?:requested date|session date|possible dates?|date|fecha(?: solicitada)?|fechas posibles)\s*[:\-]\s*(.+)$/i],
    ['time','Preferred time',/^(?:preferred time|time|hora(?: preferida)?)\s*[:\-]\s*(.+)$/i],
    ['location','Location',/^(?:location|venue|address|ubicaci[oó]n|lugar|direcci[oó]n)\s*[:\-]\s*(.+)$/i],
    ['party','Group size',/^(?:head ?count|group size|guests|number of people|people|invitados|personas|n[uú]mero de personas)\s*[:\-]\s*(.+)$/i],
    ['duration','Coverage length',/^(?:length|duration|hours|coverage hours|duraci[oó]n|horas de cobertura|horas)\s*[:\-]\s*(.+)$/i],
    ['work','Deliverables requested',/^(?:deliverables|what i need|entregables|lo que necesito)\s*[:\-]\s*(.+)$/i],
    ['budget','Client-stated budget (not a quote)',/^(?:my budget|budget|presupuesto(?: del cliente)?)\s*[:\-]\s*(.+)$/i],
    ['deadline','Requested delivery deadline',/^(?:delivery deadline|delivery date|deadline|fecha de entrega|plazo)\s*[:\-]\s*(.+)$/i]
  ];
  const explicit={
    name:[/(?:\bmy name is|\bme llamo)\s+([\p{L}\p{M}’'-]+(?:\s+[\p{L}\p{M}’'-]+){0,3})(?=[.!?,;\n]|$)/giu],
    service:[/\b((?:(?:graduation|senior|engagement|couples?|family|maternity|product|brand|event|wedding|real estate|automotive|concert|portrait)\s+(?:photo(?:s|graphy)?(?:\s+(?:session|shoot))?|portraits?|session|shoot|video(?:graphy)?|coverage))|(?:graphic design|logo design|website design))\b/gi,/\b((?:fotos|retratos|fotograf[ií]a|video)\s+de\s+(?:graduaci[oó]n|compromiso|boda|familia|producto|evento)|dise[nñ]o gr[aá]fico|dise[nñ]o web)\b/gi],
    contact:[/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
    date:[/(?:\bon|\bfor|\bel|\bpara el)\s+(\b(?:January|February|March|April|May|June|July|August|September|October|November|December|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?\b)/gi,/(?:\bon|\bfor|\bel|\bpara el)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/gi,/(?:\bel|\bpara el)\s+(\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:\s+de\s+\d{4})?)\b/gi],
    time:[/(?:\bat|\ba las)\s+(\d{1,2}(?::[0-5]\d)?\s*(?:a\.?\s*m\.?|p\.?\s*m\.?))(?!\w)/gi],
    party:[/\b(\d{1,4}\s+(?:people|persons?|guests?|personas?|invitados?))\b/gi],
    duration:[/\b(?:for|coverage of|por|cobertura de)\s+(\d{1,2}(?:[.,]\d{1,2})?\s*(?:hours?|hrs?|horas?))\b/gi],
    budget:[/\b(?:my budget is|our budget is|budget is|mi presupuesto es|el presupuesto es)\s*((?:about\s+|around\s+|up to\s+|hasta\s+)?(?:USD\s*|\$\s*)\d[\d,.]*)/gi]
  };
  const clean=(value,limit=240)=>String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,limit);
  function extract(message){
    const source=String(message??'').slice(0,MAX_MESSAGE);
    const lines=source.split(/\r?\n/);
    const fields={};
    for(const [key,description,label] of definitions){
      const labelled=lines.flatMap(line=>{const m=line.trim().match(label);return m?[m[1]]:[]});
      const snippets=labelled.length?labelled:(explicit[key]??[]).flatMap(pattern=>Array.from(source.matchAll(pattern),m=>m[1]??m[0]));
      const seen=new Set();
      const values=snippets.map(value=>clean(value)).filter(value=>{const k=value.toLowerCase();if(!k||seen.has(k))return false;seen.add(k);return true;});
      fields[key]={description,values:values.slice(0,4)};
    }
    return fields;
  }
  function hundredths(value,max){
    const match=String(value??'').trim().match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);
    if(!match)return null;
    const value100=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'));
    return value100<=max*100?value100:null;
  }
  function calculate(items){
    let subtotal=0;
    const rows=items.flatMap(item=>{
      const label=clean(item.label,100), quantity=String(item.quantity??'').trim(), rate=String(item.rate??'').trim();
      if(!label&&!quantity&&!rate)return [];
      const quantity100=hundredths(quantity,1000), rateCents=hundredths(rate,1000000);
      const valid=!!label&&quantity100!==null&&quantity100>0&&rateCents!==null;
      const cents=valid?Math.floor((quantity100*rateCents+50)/100):null;
      if(valid)subtotal+=cents;
      return [{label,quantity,rate,valid,cents}];
    });
    return {rows,subtotal,complete:!!rows.length&&rows.every(row=>row.valid)};
  }
  const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
  function draftText(fields,items){
    const quote=calculate(items);
    const parts=['MONSE MEDIA · INTERNAL DRAFT — NOT A CONFIRMED BOOKING OR FINAL QUOTE','', 'INQUIRY — REVIEW ALL DETAILS'];
    for(const [,description] of definitions){
      const value=clean(fields[description],320);
      parts.push(description+': '+(value||'Needs confirmation'));
    }
    parts.push('','QUOTE — OWNER-ENTERED ITEMS (USD)');
    if(!quote.rows.length)parts.push('No pricing entered.');
    for(const row of quote.rows){
      parts.push(row.valid?`${row.label}: ${row.quantity} × ${money(hundredths(row.rate,1000000))} = ${money(row.cents)}`:`${row.label||'Unnamed item'}: needs an item name, valid quantity and rate`);
    }
    if(quote.complete)parts.push('Draft subtotal: '+money(quote.subtotal));
    else if(quote.rows.some(row=>row.valid))parts.push('Partial subtotal (completed items only): '+money(quote.subtotal));
    parts.push('Verify availability, scope and applicable terms or fees separately. Nothing has been booked, saved or sent by this tool.');
    return parts.join('\n');
  }
  const api=Object.freeze({extract,calculate,draftText,MAX_MESSAGE});
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(!root?.document)return;
  const doc=root.document, workspace=doc.getElementById('workspace'), inquiries=doc.getElementById('studioInquiries');
  if(!workspace||!inquiries||!workspace.contains(inquiries))return;
  const node=(tag,copy)=>{const el=doc.createElement(tag);if(copy)el.textContent=copy;return el;};
  const button=(copy,fn)=>{const el=node('button',copy);el.type='button';el.className='admin-button-outline';el.addEventListener('click',fn);return el;};
  const label=(copy,input)=>{const el=node('label',copy);el.style.display='block';input.style.display='block';input.style.width='100%';input.style.boxSizing='border-box';el.append(input);return el;};
  const panel=node('dialog');panel.id='ashStudioInquiryDraft';panel.className='admin-panel';
  panel.setAttribute('aria-labelledby','ashStudioInquiryTitle');
  Object.assign(panel.style,{width:'min(92vw, 700px)',maxHeight:'84dvh',overflow:'auto',padding:'1rem'});
  const title=node('h2','Ash · Draft an inquiry from a message');title.id='ashStudioInquiryTitle';
  const open=button('Draft an inquiry from a message',()=>{if(!workspace.hidden&&!panel.open)panel.showModal();});
  open.setAttribute('aria-haspopup','dialog');
  panel.append(title,button('Close draft',()=>panel.close()));
  panel.append(node('p','Paste only the details you need. This tool runs in this tab without sending, saving, or looking up anything. Dates and prices are not confirmed.'));
  const source=node('textarea');source.maxLength=MAX_MESSAGE;source.rows=5;source.autocomplete='off';source.spellcheck=false;
  source.placeholder='Example: Service: graduation photos\nDate: June 14 (tentative)\nLocation: Amarillo College';
  panel.append(label('Paste a client message',source));
  const actions=node('div'), fieldsWrap=node('fieldset'), itemsWrap=node('fieldset'), status=node('p'), output=node('textarea');
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  output.rows=10;output.readOnly=true;output.spellcheck=false;
  const fields={};let rows=[];
  fieldsWrap.append(node('legend','Extracted details (editable, not confirmed)'));
  for(const [key,description] of definitions){
    const input=node('input');input.type='text';input.maxLength=320;input.autocomplete='off';input.spellcheck=false;
    fields[key]=input;fieldsWrap.append(label(description,input));
  }
  itemsWrap.append(node('legend','Quote items (USD; enter your own quantities and rates)'));
  const addItem=()=>{
    if(rows.length>=12){status.textContent='Up to 12 items fit in this draft.';return;}
    const box=node('fieldset'), item=node('input'), qty=node('input'), rate=node('input');
    box.append(node('legend','Draft line item'));
    for(const input of [item,qty,rate]){input.type='text';input.autocomplete='off';input.spellcheck=false;}
    item.maxLength=100;qty.maxLength=8;rate.maxLength=10;qty.inputMode=rate.inputMode='decimal';
    const row={item,qty,rate};
    box.append(label('Item',item),label('Quantity',qty),label('Rate per unit ($)',rate),
      button('Remove item',()=>{rows=rows.filter(r=>r!==row);box.remove();clearOutput();}));
    rows.push(row);itemsWrap.insertBefore(box,add);
  };
  const add=button('Add quote item',addItem);
  itemsWrap.append(add);addItem();
  const clearOutput=()=>{output.value='';copy.disabled=true;};
  const render=()=>{
    const entries=Object.fromEntries(definitions.map(([key,description])=>[description,fields[key].value]));
    const lines=rows.map(({item,qty,rate})=>({label:item.value,quantity:qty.value,rate:rate.value}));
    output.value=draftText(entries,lines);copy.disabled=false;
    status.textContent='Draft ready for review. Nothing has been submitted.';
  };
  const copy=button('Copy draft to clipboard',async()=>{
    if(!output.value)return;
    try{await root.navigator.clipboard.writeText(output.value);status.textContent='Draft copied. Nothing was sent.';}
    catch{output.focus();output.select();status.textContent='Clipboard unavailable. The draft is selected; use your device’s Copy command.';}
  });
  copy.disabled=true;
  function clear(){
    source.value='';for(const input of Object.values(fields))input.value='';
    for(const box of itemsWrap.querySelectorAll('fieldset'))box.remove();
    rows=[];addItem();clearOutput();status.textContent='';
  }
  fieldsWrap.addEventListener('input',clearOutput);itemsWrap.addEventListener('input',clearOutput);
  panel.addEventListener('close',()=>clear());
  actions.append(button('Extract details',()=>{
    if(!source.value.trim()){status.textContent='Paste the message first, or fill out the draft fields by hand.';return;}
    if(Object.values(fields).some(input=>input.value)){
      status.textContent='Clear the current draft before extracting another message. You can copy it first.';return;
    }
    const entries=extract(source.value);
    for(const [key,field] of Object.entries(entries))fields[key].value=field.values.join(' / ').slice(0,320);
    source.value='';clearOutput();
    status.textContent='Details pulled from the message. Review any alternatives and fill in the missing fields. The pasted text has been cleared.';
  }),button('Clear draft',()=>{clear();source.focus();}));
  panel.append(actions,fieldsWrap,itemsWrap,button('Preview draft',render),label('Reviewable draft',output),copy,status);
  // Keep client details only in the current open area; clear them when Studio is locked.
  new MutationObserver(()=>{if(workspace.hidden){if(panel.open)panel.close();clear();}}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  inquiries.append(open,panel);
})(typeof globalThis==='object'?globalThis:null);
