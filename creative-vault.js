(()=>{'use strict';
const C=window.MonseCreative;if(!C)return;const {e,tr,button}=C;let projects=[],direct=[];
const dateOf=r=>typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}/.test(r.date)?r.date.slice(0,10):'';
function reminder(row){
 const d=dateOf(row);if(!d)return;const [year,month,day]=d.split('-').map(Number),now=new Date(),y=Math.max(now.getFullYear(),year+1);let start=new Date(y,month-1,day,12);if(start<now)start=new Date(y+1,month-1,day,12);
 const stamp=dt=>dt.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
 const local=dt=>String(dt.getFullYear())+String(dt.getMonth()+1).padStart(2,'0')+String(dt.getDate()).padStart(2,'0');
 const end=new Date(start);end.setDate(end.getDate()+1);
 // Keep title private: calendar providers may sync calendar events.
 const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Monse Media//Memory reminder//EN','BEGIN:VEVENT','UID:'+crypto.randomUUID()+'@monsemedia.pages.dev','DTSTAMP:'+stamp(now),'DTSTART;VALUE=DATE:'+local(start),'DTEND;VALUE=DATE:'+local(end),'SUMMARY:Revisit my Monse Media memories','RRULE:FREQ=YEARLY','END:VEVENT','END:VCALENDAR',''].join('\r\n');
 const u=URL.createObjectURL(new Blob([ics],{type:'text/calendar;charset=utf-8'}));const a=e('a');a.href=u;a.download='monse-memory-reminder.ics';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function render(){
 const host=document.getElementById('creativeVaultList');if(!host)return;host.replaceChildren();let last=null;
 const rows=[...projects,...direct].sort((a,b)=>dateOf(b).localeCompare(dateOf(a)));
 for(const r of rows){const date=dateOf(r),year=date.slice(0,4)||tr('Undated','Sin fecha');if(year!==last){host.append(e('h3',year));last=year;}
  const row=e('div',null,'mm-vault-row'),content=e('div');content.append(e('strong',r.title),e('p',date||tr('Date unavailable','Fecha no disponible')));const a=e('a',tr('Open collection','Abrir colección'));a.href=r.href;row.append(content,a);
  if(date)row.append(button(tr('Add annual reminder','Agregar recordatorio anual'),()=>reminder(r),true));host.append(row);
 }if(!rows.length)host.append(e('p',tr('No available collections yet. Your existing gallery links remain below.','Aún no hay colecciones disponibles. Tus galerías existentes siguen abajo.')));
}
window.MonseVault=Object.freeze({
 projects(rows){projects=rows.filter(r=>r.published===true&&r.signed_at&&r.id).map(r=>({title:r.event_type||r.service||tr('Session','Sesión'),date:r.appointment?.date||r.event_date,href:'client-gallery.html?project='+encodeURIComponent(r.id)}));render();},
 direct(rows){direct=rows.filter(g=>!g.locked&&g.id).map(g=>({title:g.title,date:g.session_date,href:'private-gallery.html?gallery='+encodeURIComponent(g.id)}));render();},
 reset(){projects=[];direct=[];render();}
});
})();
