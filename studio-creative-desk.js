/* Owner creative drafts stay in memory unless manually backed up as a file. */
(()=>{
  'use strict';
  const ws=document.getElementById('workspace'),panel=document.getElementById('studioCreativeDesk'),core=window.MonseCreativeDeskCore;
  if(!ws||!panel||!core)return;
  const get=selector=>panel.querySelector(selector), form=get('form'), fields=form.elements, post=get('[data-desk-post-fields]'),
    currentTitle=get('[data-desk-editor-title]'), archive=get('[data-desk-archive]'), search=get('[data-desk-search]'),
    calendar=get('[data-desk-date]'), calendarList=get('[data-desk-calendar]'), ideaList=get('[data-desk-ideas]'), archiveList=get('[data-desk-archive-list]'),
    later=get('[data-desk-later]'), status=get('[data-desk-message]'), picker=get('[data-desk-import]');
  const E=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;},
    today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  let entries=[],editId=null,epoch=0,url=null,timer=null;
  function button(text,run){
    const b=E('button',text);b.type='button';b.className='admin-button-outline';b.addEventListener('click',()=>{if(!ws.hidden)run();});return b;
  }
  function postInputs(){
    const enabled=fields.namedItem('type').value==='post';
    post.hidden=!enabled;
    for(const n of post.querySelectorAll('input'))n.disabled=!enabled;
    fields.namedItem('date').required=enabled;
  }
  function resetEditor(){
    editId=null;form.reset();currentTitle.textContent='New draft';postInputs();
  }
  function open(item){
    editId=item.id;currentTitle.textContent='Edit draft';
    for(const name of ['type','title','date','tags','note','reference','channel','state','rights'])fields.namedItem(name).value=item[name];
    postInputs();fields.namedItem('title').focus();
  }
  function release(){
    if(timer!==null){clearTimeout(timer);timer=null;}
    if(url){URL.revokeObjectURL(url);url=null;}
  }
  function entryRow(row){
    const item=E('li'),label=E('strong',row.title),meta=[row.channel,row.tags,row.state].filter(Boolean).join(' · ');
    item.append(label);
    if(meta)item.append(E('small',meta));
    if(row.note)item.append(E('p',row.note));
    if(row.reference)item.append(E('p','Reference / rights note: '+row.reference));
    if(row.type==='post')item.append(E('p',row.rights==='owner-confirmed'?'Rights marked reviewed by owner.':'Public use not confirmed.'));
    const actions=E('div');actions.className='creative-desk-actions';
    actions.append(button('Edit',()=>open(row)),button(row.archived?'Restore':'Archive',()=>{
      entries=entries.map(x=>x.id===row.id?{...x,archived:!row.archived}:x);
      if(editId===row.id)resetEditor();
      render();status.textContent=row.archived?'Draft restored.':'Draft archived.';
    }));
    item.append(actions);return item;
  }
  function fill(list,rows,empty){
    list.replaceChildren(...(rows.length?rows.map(entryRow):[E('li',empty)]));
  }
  function render(){
    if(ws.hidden)return;
    const term=search.value.trim().toLowerCase();
    const visible=entries.filter(row=>!term||[row.title,row.tags,row.note,row.channel].join(' ').toLowerCase().includes(term));
    const active=visible.filter(row=>!row.archived), week=core.week(calendar.value);
    fill(ideaList,active.filter(x=>x.type==='idea'),'No active ideas match.');
    const posts=active.filter(x=>x.type==='post');
    calendarList.replaceChildren(...week.map(d=>{
      const day=E('section'),heading=E('h4',new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'})),list=E('ul');
      fill(list,posts.filter(x=>x.date===d),'No draft.');
      day.append(heading,list);return day;
    }));
    const other=posts.filter(x=>!week.includes(x.date)).sort((a,b)=>a.date.localeCompare(b.date));
    later.replaceChildren(...(other.length?other.map(row=>{
      const item=entryRow(row);item.prepend(E('small',row.date));return item;
    }):[E('li','No other planned posts match.')]));
    archiveList.replaceChildren(...(archive.checked?
      (visible.some(x=>x.archived)?visible.filter(x=>x.archived).map(entryRow):[E('li','No archived drafts match.')]):[]));
    archiveList.hidden=!archive.checked;
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();if(ws.hidden)return;
    const old=entries.find(x=>x.id===editId);
    const next=core.entry({...Object.fromEntries(new FormData(form)),id:old?.id||crypto.randomUUID(),archived:old?.archived===true});
    if(!next){status.textContent='Enter a title and a planning date for any post.';return;}
    if(entries.filter(x=>x.id!==next.id&&x.type===next.type).length>=core.LIMIT){status.textContent='The desk is full for this type. Back up your drafts before starting a new session.';return;}
    entries=old?entries.map(x=>x.id===old.id?next:x):[...entries,next];
    const isPost=next.type==='post';if(isPost)calendar.value=next.date;
    resetEditor();render();status.textContent=old?'Draft updated for this session.':'Draft added for this session.';
  });
  fields.namedItem('type').addEventListener('change',postInputs);
  get('[data-desk-new]').addEventListener('click',()=>{if(ws.hidden)return;resetEditor();status.textContent='';});
  calendar.addEventListener('change',render);search.addEventListener('input',render);archive.addEventListener('change',render);
  get('[data-desk-export]').addEventListener('click',()=>{
    if(ws.hidden)return;
    if(!entries.length){status.textContent='There are no drafts to back up yet.';return;}
    release();url=URL.createObjectURL(new Blob([JSON.stringify({schema:'monse-creative-desk-v1',entries})],{type:'application/json'}));
    const link=E('a');link.href=url;link.download='monse-creative-desk-private.json';docAppend(link);
    timer=setTimeout(release,1000);status.textContent='Private backup prepared. Keep the unencrypted file somewhere only you can access.';
  });
  function docAppend(link){document.body.append(link);link.click();link.remove();}
  picker.addEventListener('change',async()=>{
    if(ws.hidden)return;
    const file=picker.files?.[0];picker.value='';if(!file)return;
    const token=epoch;
    try{
      if(file.size>600000)throw Error('Choose a small Creative Desk JSON backup.');
      const raw=await file.text();if(ws.hidden||token!==epoch)return;
      const restored=core.merge(raw,entries);entries=restored.entries;render();status.textContent=restored.added?
        restored.added+' draft(s) imported. Matching IDs were kept as they were.':'No new drafts. Matching IDs were kept as they were.';
    }catch(error){if(!ws.hidden&&token===epoch)status.textContent=error.message||'Backup not imported.';}
  });
  function clear(){
    epoch++;entries=[];release();resetEditor();panel.open=false;archive.checked=false;search.value='';picker.value='';calendar.value=today();
    status.textContent='';for(const n of [calendarList,ideaList,archiveList,later])n.replaceChildren();archiveList.hidden=true;
  }
  new MutationObserver(()=>{if(ws.hidden)clear();}).observe(ws,{attributes:true,attributeFilter:['hidden']});
  panel.addEventListener('toggle',()=>{if(panel.open)render();});
  window.addEventListener('pagehide',clear);
  clear();
})();
