/* Client Ash tools: local-only inputs, no account lookups or network calls. */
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
  const stamp = millis => new Date(millis).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  function calendar(date,time,minutes,locale='en',now=Date.now(),uid) {
    const start=centralTime(date,time);
    const duration=Number(minutes);
    if(start===null || !Number.isInteger(duration) || duration<1 || duration>1440 || !Number.isFinite(now)) return null;
    const end=start+duration*60000, lang=locale==='es'?'es':'en';
    const token=typeof uid==='string'&&/^[A-Za-z0-9-]+$/.test(uid)?uid:start+'-'+now;
    return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Monse Media//Ash Calendar//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT','UID:'+token+'@monsemedia.pages.dev','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(start),'DTEND:'+stamp(end),'SUMMARY:'+L[lang].summary,'END:VEVENT','END:VCALENDAR',''].join('\r\n');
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
  function mount(container,locale) {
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
    const input=(type,text)=>{const label=el('label',text,c);const x=el('input',null,label);x.type=type;x.required=true;return x;};
    const date=input('date',t.date), time=input('time',t.time), duration=input('number',t.duration);
    duration.min='1';duration.max='1440';duration.step='1';
    const status=el('p',null,c);status.setAttribute('role','status');
    button(t.download,c,()=>{
      const body=calendar(date.value,time.value,duration.value,locale,Date.now(),root.crypto?.randomUUID?.());
      if(!body){status.textContent=t.invalid;return;}
      download(body,'monse-media-session.ics','text/calendar;charset=utf-8');status.textContent=t.ready;
    });

    const z=section(t.zip);
    const device=select({iphone:t.ios,android:t.android,mac:t.mac,windows:t.windows},z,t.zip);
    const help=el('p',null,z);help.setAttribute('role','status');const show=()=>{help.textContent=zip[device.value][i];};
    device.addEventListener('change',show);show();el('p',t.zipHelp,z);
    return tool;
  }
  const api=Object.freeze({centralTime,calendar,checklist,mount});
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.MonseAshClientTools=api;
})(typeof globalThis==='object'?globalThis:this);
