/* Client Ace tools: local-only inputs, no account lookups or network calls. */
(function (root) {
  'use strict';
  const prep = {
    portrait: [
      ['Confirm your arrival time and meeting point.', 'Confirma la hora de llegada y el punto de encuentro.'],
      ['Bring your planned outfits and check for wrinkles or lint.', 'Lleva la ropa que elegiste y revisa que no tenga arrugas ni pelusa.'],
      ['Pack comfortable shoes, water, and any props you discussed.', 'Lleva zapatos cómodos, agua y los accesorios que acordaste.'],
      ['Write down the people and poses you don’t want to miss.', 'Anota las personas y poses que no quieres pasar por alto.']
    ],
    graduation: [
      ['Pack your cap, gown, tassel, and any cords or stoles.', 'Lleva birrete, toga, borla, cordones y estolas.'],
      ['Bring any meaningful props and a spare outfit if planned.', 'Lleva accesorios importantes y un cambio de ropa si lo planeaste.'],
      ['Check building access and confirm the meeting point.', 'Revisa el acceso al edificio y confirma el punto de encuentro.'],
      ['Make a list of the people you want in photos.', 'Haz una lista de las personas que quieres en las fotos.']
    ],
    event: [
      ['Confirm the venue address and any photography restrictions.', 'Confirma la dirección del lugar y cualquier restricción de fotografía.'],
      ['Write down the timeline, key people, and moments you want captured.', 'Anota el horario, las personas y los momentos que quieres capturar.'],
      ['Identify a day-of contact and confirm where to meet.', 'Identifica un contacto para ese día y confirma dónde encontrarse.'],
      ['Note any private moments or people who should not be photographed.', 'Anota los momentos privados o las personas que no deben fotografiarse.']
    ],
    brand: [
      ['Gather brand colors, logos, and visual references.', 'Reúne colores, logotipos y referencias visuales de tu marca.'],
      ['List the products, team members, and scenes to capture.', 'Haz una lista de los productos, el equipo y las escenas que quieres capturar.'],
      ['Clean and label the items you plan to bring.', 'Limpia y etiqueta los artículos que vas a llevar.'],
      ['Note where the final photos or videos will be used.', 'Anota dónde se usarán las fotos o los videos finales.']
    ]
  };
  const zip = {
    iphone: ['In Files, open Downloads or wherever you saved the ZIP. Tap the ZIP once; Files creates a folder beside it. Tap that folder to see the files.', 'En Archivos, abre Descargas o la carpeta donde guardaste el ZIP. Tócalo una vez; Archivos creará una carpeta a su lado. Abre esa carpeta para ver los archivos.'],
    android: ['In Files by Google, browse to the downloaded ZIP, tap it, and choose Extract. Look beside the ZIP for the extracted files.', 'En Files de Google, busca el ZIP descargado, tócalo y selecciona Extraer. Los archivos aparecerán junto al ZIP.'],
    mac: ['Open Downloads in Finder and double-click the ZIP to extract it. Look for the extracted folder beside the original.', 'Abre Descargas en Finder y haz doble clic en el ZIP. Busca la carpeta extraída al lado del original.'],
    windows: ['In File Explorer, open Downloads, right-click the ZIP, and choose Extract All. Choose a destination and open that folder.', 'En el Explorador de archivos, abre Descargas, haz clic derecho en el ZIP y elige Extraer todo. Elige el destino y abre esa carpeta.']
  };
  const L = {
    en: {
      tools:'Client tools', prep:'Shoot prep', prepIntro:'Check off each item as you get ready. Download a copy to keep it.', portrait:'Portraits & families', graduation:'Graduation', event:'Weddings & events', brand:'Brand & product', save:'Download checklist',
      calendar:'Add a confirmed session to your calendar', guide:'Use only the date and time Monsé confirmed. This makes a calendar file; it does not confirm or change a booking.', date:'Date (Central time)', time:'Start time (Central time)', duration:'Duration in minutes', download:'Download calendar event',
      invalid:'Check the date, start time, and duration. If the time changes with daylight saving, use the confirmed time in your calendar app instead.', ready:'Calendar file downloaded. Open it to review and add the event.', zip:'Open a ZIP download', ios:'iPhone / iPad', android:'Android', mac:'Mac', windows:'Windows',
      zipHelp:'If extraction fails, check free space and download the full file again. Don’t delete the original until you can open the extracted photos.', summary:'Monse Media session'
    },
    es: {
      tools:'Herramientas', prep:'Preparar una sesión', prepIntro:'Marca cada punto al prepararte. Descarga una copia para guardarla.', portrait:'Retratos y familias', graduation:'Graduación', event:'Bodas y eventos', brand:'Marca y productos', save:'Descargar lista',
      calendar:'Añadir una sesión confirmada al calendario', guide:'Usa solamente la fecha y hora que confirmó Monsé. Esto crea un archivo de calendario; no confirma ni cambia tu reserva.', date:'Fecha (hora central)', time:'Hora de inicio (hora central)', duration:'Duración en minutos', download:'Descargar evento',
      invalid:'Revisa la fecha, hora y duración. Si hay un cambio de horario de verano, usa la hora confirmada en tu app de calendario.', ready:'Archivo descargado. Ábrelo para revisar y añadir el evento.', zip:'Abrir una descarga ZIP', ios:'iPhone / iPad', android:'Android', mac:'Mac', windows:'Windows',
      zipHelp:'Si no se puede extraer, revisa el espacio libre y vuelve a descargar el archivo completo. No borres el ZIP hasta poder abrir las fotos extraídas.', summary:'Sesión de Monse Media'
    }
  };
  const extra = {
    en: {
      crop:'Print crop preview', cropIntro:'Enter the photo dimensions in pixels, then choose the print size and orientation. This is a centered preview, not a photo upload or a guarantee of print quality.',
      width:'Image width (px)', height:'Image height (px)', size:'Print size (inches)', orientation:'Orientation', portrait:'Portrait', landscape:'Landscape',
      calculate:'Calculate', invalid:'Enter valid, positive numbers.', cropPpi:'Estimated pixels per inch after cropping', cropKeep:'Image kept in a centered crop', cropNote:'Check faces and important details before ordering; your print provider may trim the edges differently.',
      usb:'USB capacity estimate', usbIntro:'Enter the total size of the files you plan to copy. This adds 20% spare space and uses the decimal capacity printed on USB packaging.',
      total:'Total file size', unit:'File size unit', reserve:'Suggested minimum advertised capacity', needed:'Files plus 20% spare space', beyond:'This exceeds the highest capacity in this estimator. Check the drive’s usable space before copying.', usbNote:'This is a planning estimate, not a checkout or a compatibility check.',
      locations:'Compare shoot locations', locationIntro:'Compare up to three places you already have in mind. Use short labels, not home addresses. This does not look up venues or reserve a location.',
      location:'Location', place:'Short label', access:'Parking & accessibility', permissions:'Photography permission', shelter:'Weather backup', blank:'Not checked', yes:'Confirmed', no:'Needs a plan', export:'Download comparison', requireOne:'Name at least one location before downloading.'
    },
    es: {
      crop:'Vista previa del recorte para impresión', cropIntro:'Ingresa las dimensiones de la foto en píxeles y elige tamaño y orientación. Es una vista centrada; no se sube la foto ni se garantiza la calidad de impresión.',
      width:'Ancho de la imagen (px)', height:'Alto de la imagen (px)', size:'Tamaño de impresión (pulgadas)', orientation:'Orientación', portrait:'Vertical', landscape:'Horizontal',
      calculate:'Calcular', invalid:'Ingresa números positivos válidos.', cropPpi:'Píxeles por pulgada estimados después del recorte', cropKeep:'Porcentaje conservado con el recorte centrado', cropNote:'Revisa los rostros y detalles antes de ordenar. El proveedor podría recortar los bordes de otra forma.',
      usb:'Estimación de capacidad USB', usbIntro:'Ingresa el tamaño total de los archivos. La estimación agrega 20% de espacio libre y usa la capacidad decimal indicada en la etiqueta.',
      total:'Tamaño total de los archivos', unit:'Unidad de tamaño', reserve:'Capacidad mínima recomendada en la etiqueta', needed:'Archivos más 20% de espacio libre', beyond:'Esta cifra supera el límite del estimador. Revisa el espacio utilizable de la memoria antes de copiar.', usbNote:'Es una estimación, no una compra ni una comprobación de compatibilidad.',
      locations:'Comparar lugares para la sesión', locationIntro:'Compara hasta tres lugares que ya tienes en mente. Usa nombres cortos, no direcciones de casas. No se buscan ni se reservan lugares.',
      location:'Lugar', place:'Nombre corto', access:'Estacionamiento y accesibilidad', permissions:'Permiso para fotografiar', shelter:'Alternativa por clima', blank:'Sin revisar', yes:'Confirmado', no:'Falta un plan', export:'Descargar comparación', requireOne:'Ponle nombre al menos a un lugar antes de descargar.'
    }
  };
  const printSizes = Object.freeze({'4x6':[4,6],'5x7':[5,7],'8x10':[8,10],'8x12':[8,12],'11x14':[11,14],'12x18':[12,18],'16x20':[16,20],'20x30':[20,30]});
  const capacities = [8,16,32,64,128,256,512,1000,2000];
  function crop(width,height,size,orientation) {
    width=Number(width);height=Number(height);
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>100000||height>100000||
      !Object.hasOwn(printSizes,size)||!['portrait','landscape'].includes(orientation)) return null;
    const [a,b]=printSizes[size], [pw,ph]=orientation==='portrait'?[a,b]:[b,a];
    const scale=Math.min(width/pw,height/ph), keptWidth=pw*scale/width, keptHeight=ph*scale/height;
    return {keptWidth,keptHeight,percent:keptWidth*keptHeight*100,ppi:scale};
  }
  function storage(total,unit) {
    total=Number(total);
    if(!Number.isFinite(total)||total<=0||!['MB','GB','TB'].includes(unit))return null;
    const gb=total*{MB:0.001,GB:1,TB:1000}[unit];
    if(!Number.isFinite(gb)||gb<0.000001||gb>1000000)return null;
    const need=gb*1.2;
    return {need,capacity:capacities.find(x=>x>=need)||null};
  }
  function locationNote(rows,locale) {
    if(!Array.isArray(rows))return null;
    const t=extra[locale==='es'?'es':'en'];
    const labels=['access','permissions','shelter'];
    const values=rows.slice(0,3).map(row=>{
      const name=String(row?.name??'').trim().replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,55);
      if(!name)return null;
      return [name,...labels.map(key=>'- '+t[key]+': '+t[['yes','no'].includes(row[key])?row[key]:'blank'])].join('\n');
    }).filter(Boolean);
    return values.length?t.locations+'\n\n'+values.join('\n\n')+'\n':null;
  }
  const draftText = {
    en: {
      title:'Drafts to save and share', intro:'Make a generic template on this device. It uses no names, addresses, appointment details, or client records. Review the download before sharing it yourself.',
      template:'Template', prep:'Shareable shoot-prep note', event:'Event run-of-show', brief:'Brand or website brief', shoot:'Session type', kind:'Project type', brand:'Brand content', web:'Website design',
      preview:'Preview draft', download:'Download draft', noTimes:'Enter whole minutes from 1 to 240 for each block.',
      planOnly:'Planning draft only. Relative times are not a confirmed schedule or a booking change.',
      note:'Share your confirmed time and location separately with the people who need them.', prepTop:'What to bring and check before the shoot:',
      pauses:['Set up and check in','Main coverage','Group and detail shots','Wrap up'], duration:'Minutes',
      briefFields:['Goal: [What should this project accomplish?]','Audience: [Who is it for?]','Deliverables: [Which formats or pages are needed?]','Visual direction: [Mood, colors, or references.]','Already available: [Logo, approved copy, or owned images.]','Access needs: [Captions, readable type, or other needs.]','Open decisions: [What the studio should confirm before work begins.]']
    },
    es: {
      title:'Borradores para guardar y compartir', intro:'Crea una plantilla en este dispositivo. No usa nombres, direcciones, datos de citas ni registros de clientes. Revisa la descarga antes de compartirla por tu cuenta.',
      template:'Plantilla', prep:'Nota de preparación para compartir', event:'Cronograma del evento', brief:'Resumen para marca o sitio web', shoot:'Tipo de sesión', kind:'Tipo de proyecto', brand:'Contenido de marca', web:'Diseño web',
      preview:'Ver borrador', download:'Descargar borrador', noTimes:'Ingresa minutos enteros del 1 al 240 en cada bloque.',
      planOnly:'Solo para planear. Los tiempos relativos no confirman ni cambian una reserva.',
      note:'Comparte por separado la hora y el lugar confirmados con quienes los necesiten.', prepTop:'Qué llevar y revisar antes de la sesión:',
      pauses:['Preparación y registro','Cobertura principal','Fotos de grupos y detalles','Cierre'], duration:'Minutos',
      briefFields:['Objetivo: [¿Qué debe lograr este proyecto?]','Público: [¿A quién va dirigido?]','Entregables: [¿Qué formatos o páginas hacen falta?]','Estilo visual: [Ambiente, colores o referencias.]','Material disponible: [Logo, texto aprobado o imágenes propias.]','Necesidades de acceso: [Subtítulos, letra legible u otras.]','Decisiones pendientes: [Qué debe confirmar el estudio antes de comenzar.]']
    }
  };
  function createDraft(type,options={},locale='en') {
    const lang=locale==='es'?'es':'en',t=draftText[lang];
    const pack=lines=>lines.join('\n')+'\n';
    if(type==='prep'){
      const category=options.category;
      if(!Object.hasOwn(prep,category))return null;
      return pack([t.prep+' · '+L[lang][category],'',t.prepTop,...prep[category].map(pair=>'- '+pair[lang==='es'?1:0]),'',t.note]);
    }
    if(type==='event'){
      if(!Array.isArray(options.blocks)||options.blocks.length!==t.pauses.length)return null;
      const times=options.blocks.map(Number);
      if(!times.every(n=>Number.isInteger(n)&&n>=1&&n<=240))return null;
      let elapsed=0;
      const stamp=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
      return pack([t.event,'',t.planOnly,'',...times.map((span,index)=>{
        const start=elapsed;elapsed+=span;
        return '+'+stamp(start)+' – +'+stamp(elapsed)+'  '+t.pauses[index];
      })]);
    }
    if(type==='brief'&&['brand','web'].includes(options.kind)){
      return pack([t.brief+' · '+t[options.kind],'',...t.briefFields]);
    }
    return null;
  }
  const tz = new Intl.DateTimeFormat('en-GB', {timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function centralTime(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
    const wall = Date.parse(date+'T'+time+':00Z');
    if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0,16)!==date+'T'+time) return null;
    const expected = date+'T'+time;
    const matches = [5,6].map(offset=>wall+offset*3600000).filter(instant=>{
      const p=Object.fromEntries(tz.formatToParts(instant).map(x=>[x.type,x.value]));
      return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute===expected;
    });
    return matches.length===1?matches[0]:null;
  }
  function confirmedCalendarSlots(rows, now=Date.now()) {
    const instant=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)?Date.parse(value):NaN;
    return Array.from(rows||[]).map(row=>{
      const start=instant(row?.start);
      if(!Number.isFinite(start)||start<=now)return null;
      const part=Object.fromEntries(tz.formatToParts(start).map(p=>[p.type,p.value]));
      const date=part.year+'-'+part.month+'-'+part.day,time=part.hour+':'+part.minute;
      const confirmedEnd=instant(row.end);
      const duration=Number.isFinite(confirmedEnd)?(confirmedEnd-start)/60000:
        typeof row.minutes==='string'&&/^\d+$/.test(row.minutes)?Number(row.minutes):NaN;
      const minutes=Number.isInteger(duration)&&duration>=1&&duration<=1440?String(duration):'';
      return {start,date,time,minutes};
    }).filter(Boolean).sort((a,b)=>a.start-b.start);
  }
  const stamp = millis => new Date(millis).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  function calendar(date,time,minutes,locale='en',now=Date.now(),uid) {
    return calendarAt(centralTime(date,time),minutes,locale,now,uid);
  }
  function calendarAt(start,minutes,locale='en',now=Date.now(),uid) {
    const duration=Number(minutes);
    if(!Number.isFinite(start) || !Number.isInteger(duration) || duration<1 || duration>1440 || !Number.isFinite(now)) return null;
    const end=start+duration*60000, lang=locale==='es'?'es':'en';
    const token=typeof uid==='string'&&/^[A-Za-z0-9-]+$/.test(uid)?uid:start+'-'+now;
    return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Monse Media//Ace Calendar//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:'+token+'@monsemedia.pages.dev','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(start),'DTEND:'+stamp(end),'SUMMARY:'+L[lang].summary,'END:VEVENT','END:VCALENDAR',''].join('\r\n');
  }
  function checklist(category,checked=[],locale='en') {
    const lang=locale==='es'?'es':'en', rows=prep[category];
    if(!Object.hasOwn(prep,category)||!Array.isArray(rows)) return null;
    return [L[lang].prep+' · '+L[lang][category],'',...rows.map((pair,i)=>(checked.includes(i)?'[x] ':'[ ] ')+pair[lang==='es'?1:0]),''].join('\n');
  }
  function download(body,name,type) {
    const u=URL.createObjectURL(new Blob([body],{type}));
    const a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),1000);
  }
  function mount(container,locale,getConfirmedSlots) {
    if (!container) return null;
    const d=container.ownerDocument, t=L[locale==='es'?'es':'en'], i=locale==='es'?1:0;
    const el=(tag,text,parent)=>{const e=d.createElement(tag);if(text)e.textContent=text;if(parent)parent.append(e);return e;};
    const tool=el('details',null,container);tool.className='ash-client-toolbox';
    el('summary',t.tools,tool);
    const section=(title)=>{const s=el('details',null,tool);el('summary',title,s);return s;};
    const select=(labels,parent,caption)=>{const label=el('label',caption,parent);const s=el('select',null,label);for(const [v,text] of Object.entries(labels)){const o=el('option',text,s);o.value=v;}return s;};
    const button=(text,parent,action)=>{const b=el('button',text,parent);b.type='button';b.addEventListener('click',action);return b;};

    const p=section(t.prep);el('p',t.prepIntro,p);
    const category=select(Object.fromEntries(Object.keys(prep).map(k=>[k,t[k]])),p,t.prep);
    const items=el('div',null,p), state={};
    const draw=()=>{items.replaceChildren();const key=category.value;const flags=state[key]??=new Set();
      prep[key].forEach((line,index)=>{const label=el('label',null,items),box=el('input',null,label);box.type='checkbox';box.checked=flags.has(index);el('span',line[i],label);box.addEventListener('change',()=>box.checked?flags.add(index):flags.delete(index));});
    };
    category.addEventListener('change',draw);draw();
    button(t.save,p,()=>download(checklist(category.value,[...state[category.value]],locale),'monse-media-shoot-prep.txt','text/plain;charset=utf-8'));

    const c=section(t.calendar);el('p',t.guide,c);
    const copy=i?{
      select:'Sesiones confirmadas en este portal',manual:'Introducir datos manualmente',
      selected:'Datos tomados de tu sesión confirmada. Revisa antes de descargar.',
      minutes:'La sesión no incluye una duración confirmada. Introduce los minutos antes de descargar.',
      stale:'La sesión ya no está disponible. Selecciona otra sesión o escribe los datos manualmente.'
    }:{
      select:'Confirmed sessions shown in this portal',manual:'Enter the details manually',
      selected:'Details filled from your confirmed session. Review before downloading.',
      minutes:'This session does not show a confirmed duration. Enter the minutes before downloading.',
      stale:'That session is no longer available. Select another session or use manual entry.'
    };
    const selectLabel=el('label',copy.select,c), bookings=el('select',null,selectLabel);
    selectLabel.hidden=true;
    const input=(type,text)=>{const label=el('label',text,c);const x=el('input',null,label);x.type=type;x.required=true;return x;};
    const date=input('date',t.date), time=input('time',t.time), duration=input('number',t.duration);
    duration.min='1';duration.max='1440';duration.step='1';
    const status=el('p',null,c);status.setAttribute('role','status');
    let selected=null, choices=new Map();
    const slotKey=slot=>slot.start+'|'+slot.minutes;
    const loaded=()=>confirmedCalendarSlots(getConfirmedSlots?.());
    function menu(){
      const available=loaded();choices=new Map();
      bookings.replaceChildren();el('option',copy.manual,bookings).value='';
      for(const slot of available){
        const key=slotKey(slot);if(choices.has(key))continue;
        choices.set(key,slot);
        el('option',slot.date+' · '+slot.time+' CT ('+choices.size+')',bookings).value=key;
      }
      selectLabel.hidden=!choices.size;
      if(selected&&choices.has(slotKey(selected)))bookings.value=slotKey(selected);
      else if(selected){
        selected=null;date.value='';time.value='';duration.value='';status.textContent=copy.stale;
      }
    }
    c.addEventListener('toggle',()=>{if(c.open)menu();});
    bookings.addEventListener('change',()=>{
      selected=choices.get(bookings.value)||null;
      date.value=selected?.date||'';time.value=selected?.time||'';duration.value=selected?.minutes||'';
      status.textContent=selected?(selected.minutes?copy.selected:copy.minutes):'';
    });
    button(t.download,c,()=>{
      const unchanged=selected&&date.value===selected.date&&time.value===selected.time;
      if(unchanged&&!loaded().some(slot=>slotKey(slot)===slotKey(selected))){
        menu();status.textContent=copy.stale;return;
      }
      const now=Date.now(),id=root.crypto?.randomUUID?.();
      const body=unchanged?calendarAt(selected.start,duration.value,locale,now,id):calendar(date.value,time.value,duration.value,locale,now,id);
      if(!body){status.textContent=t.invalid;return;}
      download(body,'monse-media-session.ics','text/calendar;charset=utf-8');status.textContent=t.ready;
    });

    const z=section(t.zip);
    const device=select({iphone:t.ios,android:t.android,mac:t.mac,windows:t.windows},z,t.zip);
    const help=el('p',null,z);help.setAttribute('role','status');const show=()=>{help.textContent=zip[device.value][i];};
    device.addEventListener('change',show);show();el('p',t.zipHelp,z);
    const x=extra[i?'es':'en'], format=new Intl.NumberFormat(i?'es-US':'en-US',{maximumFractionDigits:2});
    const number=(parent,text,max,step)=>{const label=el('label',text,parent), field=el('input',null,label);field.type='number';field.min=step;field.max=max;field.step=step;return field;};
    const output=parent=>{const node=el('p',null,parent);node.setAttribute('role','status');return node;};
    const print=section(x.crop);el('p',x.cropIntro,print);
    const w=number(print,x.width,'100000','1'), h=number(print,x.height,'100000','1');
    const size=select(Object.fromEntries(Object.keys(printSizes).map(key=>[key,key.replace('x',' × ')])),print,x.size);
    const orientation=select({portrait:x.portrait,landscape:x.landscape},print,x.orientation);
    const diagram=el('div',null,print);diagram.className='ash-crop-preview';diagram.hidden=true;diagram.setAttribute('aria-hidden','true');
    const inside=el('div',null,diagram);inside.className='ash-crop-area';
    const cropped=output(print);
    button(x.calculate,print,()=>{
      const result=crop(w.value,h.value,size.value,orientation.value);
      diagram.hidden=!result;
      if(!result){cropped.textContent=x.invalid;return;}
      const ratio=Number(w.value)/Number(h.value), previewRatio=Math.max(.2,Math.min(5,ratio));
      diagram.style.setProperty('--crop-ratio',String(previewRatio));
      inside.style.setProperty('--crop-width',(result.keptWidth*100)+'%');
      inside.style.setProperty('--crop-height',(result.keptHeight*100)+'%');
      cropped.textContent=x.cropKeep+': '+format.format(result.percent)+'%. '+x.cropPpi+': '+format.format(result.ppi)+'. '+x.cropNote;
    });

    const estimate=section(x.usb);el('p',x.usbIntro,estimate);
    const total=number(estimate,x.total,'1000000','0.001'), unit=select({GB:'GB',MB:'MB',TB:'TB'},estimate,x.unit);
    const result=output(estimate);
    button(x.calculate,estimate,()=>{
      const value=storage(total.value,unit.value);
      if(!value){result.textContent=x.invalid;return;}
      if(!value.capacity){result.textContent=x.beyond;return;}
      const amount=value.need<.001?format.format(value.need*1e6)+' KB':value.need<.01?format.format(value.need*1000)+' MB':format.format(value.need)+' GB';
      result.textContent=x.needed+': '+amount+'. '+x.reserve+': '+format.format(value.capacity)+' GB. '+x.usbNote;
    });

    const locations=section(x.locations);el('p',x.locationIntro,locations);
    const locationRows=Array.from({length:3},(_,index)=>{
      const fieldset=el('fieldset',null,locations);el('legend',x.location+' '+(index+1),fieldset);
      const label=el('label',x.place,fieldset), name=el('input',null,label);name.type='text';name.maxLength=55;name.autocomplete='off';
      const states={blank:x.blank,yes:x.yes,no:x.no};
      return {name,access:select(states,fieldset,x.access),permissions:select(states,fieldset,x.permissions),shelter:select(states,fieldset,x.shelter)};
    });
    const locationStatus=output(locations);
    button(x.export,locations,()=>{
      const body=locationNote(locationRows.map(row=>Object.fromEntries(Object.entries(row).map(([key,field])=>[key,field.value]))),locale);
      locationStatus.textContent=body?'':x.requireOne;
      if(body)download(body,'monse-media-location-comparison.txt','text/plain;charset=utf-8');
    });
    const dText=draftText[i?'es':'en'];
    const drafts=section(dText.title);el('p',dText.intro,drafts);
    const template=select({prep:dText.prep,event:dText.event,brief:dText.brief},drafts,dText.template);
    const fields=el('div',null,drafts), draftView=el('pre',null,drafts);
    draftView.className='ash-client-draft';draftView.hidden=true;draftView.setAttribute('aria-live','polite');
    const draftStatus=output(drafts);
    let draftOptions=()=>({});
    function refreshDraft(){
      const text=createDraft(template.value,draftOptions(),locale);
      draftStatus.textContent=text?'':dText.noTimes;
      return text;
    }
    function resetDraft(){
      fields.replaceChildren();draftView.replaceChildren();draftView.hidden=true;draftStatus.textContent='';
      if(template.value==='prep'){
        const category=select(Object.fromEntries(Object.keys(prep).map(k=>[k,t[k]])),fields,dText.shoot);
        draftOptions=()=>({category:category.value});
      }else if(template.value==='event'){
        const defaults=[20,60,20,10];
        const blocks=dText.pauses.map((label,index)=>{
          const field=number(fields,label+' · '+dText.duration,'240','1');field.value=defaults[index];return field;
        });
        draftOptions=()=>({blocks:blocks.map(field=>field.value)});
      }else{
        const kind=select({brand:dText.brand,web:dText.web},fields,dText.kind);
        draftOptions=()=>({kind:kind.value});
      }
    }
    template.addEventListener('change',resetDraft);resetDraft();
    function previewDraft(){
      const text=refreshDraft();draftView.hidden=!text;draftView.textContent=text||'';
      return text;
    }
    button(dText.preview,drafts,previewDraft);
    button(dText.download,drafts,()=>{
      const text=previewDraft();
      if(text)download(text,'monse-media-'+template.value+'-draft.txt','text/plain;charset=utf-8');
    });
    return tool;
  }
  const api=Object.freeze({centralTime,calendar,calendarAt,confirmedCalendarSlots,checklist,crop,storage,locationNote,createDraft,mount});
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.MonseAshClientTools=api;
})(typeof globalThis==='object'?globalThis:this);
