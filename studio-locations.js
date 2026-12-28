/* Private location scouting archive. The owner workspace stores notes and opaque photo IDs only. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseStudioLocations=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const limits={name:100,area:140,parking:320,light:320,permit:420,tags:120},cap=60,photoCap=4;
  const validID=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  const clean=value=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim():'';
  const labels={unknown:'Not checked',check:'Check with venue or authority',reportedRequired:'Owner note: permit may be needed',reportedClear:'Owner note: no permit indicated',reportedPermission:'Owner note: permission recorded'};
  const own=(o,k)=>Object.hasOwn(o,k);
  function validDate(value){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const date=new Date(value+'T00:00:00Z');
    return !Number.isNaN(+date)&&date.toISOString().slice(0,10)===value;
  }
  function safeEntry(input,id){
    if(!validID(id)||!clean(input?.name))return null;
    return {id,...Object.fromEntries(Object.keys(limits).map(key=>[key,clean(input[key]).slice(0,limits[key])])),
      permitStatus:own(labels,input?.permitStatus)?input.permitStatus:'unknown',
      checked:validDate(input?.checked)?input.checked:'',
      photos:[...new Set(Array.isArray(input?.photos)?input.photos.filter(validID):[])].slice(0,photoCap)};
  }
  function records(input){
    const rows=new Map();
    for(const item of Array.isArray(input)?input:[]){
      const safe=safeEntry(item,item?.id);if(safe&&!rows.has(safe.id))rows.set(safe.id,safe);
    }
    return [...rows.values()].slice(0,cap);
  }
  function put(rows,input,id,today){
    const entry=safeEntry(input,id);
    if(!entry)throw Error('Enter a location name.');
    if(Object.keys(limits).some(key=>clean(input[key]).length>limits[key]))throw Error('One location field is too long.');
    if(input.checked&&(!validDate(input.checked)||input.checked>today))throw Error('Enter a valid last-check date that is not in the future.');
    const current=records(rows),previous=current.find(row=>row.id===id);
    if(!previous&&current.length>=cap)throw Error('60 locations are saved. Remove an older entry before adding another.');
    return [...current.filter(row=>row.id!==id),{...entry,photos:previous?.photos||[]}];
  }
  function bindPhoto(rows,id,photo){
    if(!validID(photo))throw Error('A private photo ID was not returned.');
    const current=records(rows),entry=current.find(row=>row.id===id);
    if(!entry)throw Error('The location is no longer in your archive.');
    if(entry.photos.includes(photo))return current;
    if(entry.photos.length>=photoCap)throw Error('Up to four private reference photos can be attached to one location.');
    return current.map(row=>row.id===id?{...row,photos:[...row.photos,photo]}:row);
  }
  const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function search(input,term,permit=''){
    const tokens=normalize(term).trim().split(/\s+/).filter(Boolean);
    return records(input).filter(row=>{
      if(permit&&row.permitStatus!==permit)return false;
      const haystack=normalize([...Object.keys(limits).map(key=>row[key]),labels[row.permitStatus]].join(' '));
      return tokens.every(token=>haystack.includes(token));
    }).sort((a,b)=>a.name.localeCompare(b.name)||a.area.localeCompare(b.area));
  }
  function creativeLocation(entry){
    if(!entry?.area)return clean(entry?.name).slice(0,180);
    const area=clean(entry.area).slice(0,140),name=clean(entry.name);
    return name?name.slice(0,177-area.length)+' · '+area:area;
  }
  async function raster(file){
    const accepted=['image/jpeg','image/png','image/webp'];
    if(!file||!accepted.includes(file.type)||file.size<1||file.size>12*1024*1024)throw Error('Choose one JPG, PNG, or WebP image up to 12 MB.');
    let bitmap;
    try{bitmap=await createImageBitmap(file);}catch{throw Error('The browser could not open that photo. Try a JPG copy.');}
    try{
      if(bitmap.width<1||bitmap.height<1)throw Error('The photo has no readable dimensions.');
      const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');if(!context)throw Error('Photo resizing is unavailable in this browser.');
      context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86));
      if(!blob||blob.type!=='image/jpeg'||blob.size>2000000)throw Error('Could not prepare a compact JPG reference photo.');
      // Re-encoding pixels strips source EXIF, filenames, and GPS metadata.
      return blob;
    }finally{bitmap.close();}
  }
  function mount({getPlan,onEdit,workspace,today}){
    const $=id=>document.getElementById(id),host=$('studioLocations'),form=$('locationArchiveForm'),query=$('locationArchiveSearch'),
      filter=$('locationArchivePermitFilter'),list=$('locationArchiveList'),status=$('locationArchiveStatus'),newButton=$('locationArchiveNew'),
      photoPanel=$('locationArchivePhotos'),photoList=$('locationArchivePhotoList'),preview=$('locationArchivePreview'),
      picker=$('locationArchiveFile'),pass=$('locationArchivePass'),upload=$('locationArchiveAttach'),lockButton=$('locationArchiveLock');
    if(!host||!workspace||!form||!query||!filter||!list||!status||!newButton||!photoPanel||!photoList||!preview||!picker||!pass||!upload||!lockButton)return null;
    const fields=Object.fromEntries([...Object.keys(limits),'permitStatus','checked'].map(k=>[k,form.elements.namedItem(k)]));
    if(Object.values(fields).some(x=>!x))return null;
    const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
    const btn=(text,handler)=>{const b=el('button',text,'admin-button-outline');b.type='button';b.addEventListener('click',handler);return b;};
    for(const [value,text] of Object.entries(labels))for(const select of [filter,fields.permitStatus]){const option=el('option',text);option.value=value;select.append(option);}
    let selected='',generation=0,objectURL='',busy=false;
    const vault=()=>window.MonseLocationPhotoVault;
    const active=()=>!!getPlan()&&!workspace.hidden&&host.open&&workspace.dataset.opsSection==='business'&&workspace.dataset.opsBusinessView==='hub';
    const selectedRow=()=>records(getPlan()?.locations).find(row=>row.id===selected);
    const say=text=>status.textContent=text;
    function lock(){
      generation++;busy=false;pass.value='';picker.value='';preview.replaceChildren();
      if(objectURL){URL.revokeObjectURL(objectURL);objectURL='';}
      upload.disabled=!vault()||!selectedRow()||(selectedRow()?.photos.length||0)>=photoCap;
    }
    function select(row){
      lock();selected=row?.id||'';form.reset();
      for(const [k,control] of Object.entries(fields))control.value=row?.[k]??(k==='permitStatus'?'unknown':'');
      render();
    }
    function readPass(){
      if(pass.value.length<12)throw Error('Enter your vault passphrase (at least 12 characters).');
      const value=pass.value;pass.value='';return value;
    }
    function addPreview(blob,index){
      if(objectURL)URL.revokeObjectURL(objectURL);
      objectURL=URL.createObjectURL(blob);
      const img=el('img');img.alt='Private location reference '+index;img.src=objectURL;img.decoding='async';
      img.style.maxWidth='100%';img.style.maxHeight='420px';img.style.objectFit='contain';
      preview.replaceChildren(img);
    }
    async function photoOperation(run){
      if(!active()||!selectedRow()||busy)return;
      const uiEpoch=generation,location=selected,guard=()=>uiEpoch===generation&&active()&&selected===location;
      try{
        if(!vault())throw Error('The private vault is not available. No photo was uploaded.');
        const secret=readPass();
        busy=true;upload.disabled=true;
        // Starting a new photo operation locks any previous preview.
        preview.replaceChildren();if(objectURL){URL.revokeObjectURL(objectURL);objectURL='';}
        await run({secret,location,guard});
      }catch(error){if(guard())say(error.message);}
      finally{if(guard()){busy=false;renderPhotos();}}
    }
    function renderPhotos(){
      const row=selectedRow();
      photoPanel.hidden=!row;photoList.replaceChildren();
      upload.disabled=busy||!vault()||!row||row.photos.length>=photoCap;
      if(!row)return;
      for(const [index,id] of row.photos.entries()){
        const item=el('div',null,'owner-task-row');
        item.append(el('span','Reference photo '+(index+1)),btn('Decrypt preview',()=>photoOperation(async({secret,guard})=>{
          say('Decrypting the photo in this browser…');
          const blob=await vault().read(id,secret,guard);
          if(!guard())return;
          addPreview(blob,index+1);say('Private preview unlocked. Use Lock photos when you finish.');
        })),btn('Remove link',()=>{
          if(!active()||busy||!window.confirm('Remove this photo from the location? The encrypted copy stays in your Vault.'))return;
          const plan=getPlan();
          plan.locations=records(plan.locations).map(item=>item.id===selected?{...item,photos:item.photos.filter(x=>x!==id)}:item);
          lock();onEdit();say('Photo link removed. Save private workspace to keep the change.');
        }));
        photoList.append(item);
      }
      if(!vault())photoList.append(el('p','Private photo storage is unavailable. Location notes can still be saved.','admin-muted'));
      else if(!row.photos.length)photoList.append(el('p','No reference photos linked.','admin-muted'));
    }
    function render(){
      const plan=getPlan();list.replaceChildren();
      if(!plan){form.hidden=true;photoPanel.hidden=true;return;}
      form.hidden=false;
      const matches=search(plan.locations,query.value,filter.value);
      if(!matches.length)list.append(el('p',records(plan.locations).length?'No locations match this search.':'No saved scouting locations yet.','admin-muted'));
      for(const row of matches){
        const card=el('article',null,'owner-private-card');
        const parts=[row.area,row.tags,labels[row.permitStatus],row.photos.length+' private photo'+(row.photos.length===1?'':'s')].filter(Boolean);
        card.append(el('strong',row.name),el('p',parts.join(' · '),'admin-muted'),
          btn(row.id===selected?'Selected · edit':'View / edit',()=>{if(!active()||busy)return;select(row);fields.name.focus();}));
        if(row.id===selected){
          const desc=el('dl');
          for(const [label,key] of [['Parking notes','parking'],['Best-light notes','light'],['Permit notes','permit'],['Last manual check','checked']])if(row[key])desc.append(el('dt',label),el('dd',row[key]));
          const creative=$('studioCreativePlanner'),field=creative?.querySelector('input[name="location"]');
          if(field)card.append(btn('Use location in Creative Prep',()=>{
            if(!active())return;
            const value=creativeLocation(row);
            if(field.value&&field.value!==value&&!window.confirm('Replace the location in your local Creative Prep draft?'))return;
            field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));creative.open=true;field.focus();
            say('Location copied to the local Creative Prep draft. Private permit notes and photos were not copied.');
          }));
          card.append(desc,btn('Remove location',()=>{
            if(!active()||busy||!window.confirm('Remove this saved location? Its encrypted photos remain in the private Vault.'))return;
            const current=getPlan();current.locations=records(current.locations).filter(item=>item.id!==row.id);
            select(null);onEdit();say('Location removed. Save private workspace to keep the change.');
          }));
        }
        list.append(card);
      }
      renderPhotos();
    }
    form.addEventListener('submit',event=>{
      event.preventDefault();const plan=getPlan();if(!active()||!plan||busy)return;
      const id=selected||crypto.randomUUID();
      try{
        const input=Object.fromEntries(Object.entries(fields).map(([k,control])=>[k,control.value]));
        plan.locations=put(plan.locations,input,id,today());
        if(!selected)select(records(plan.locations).find(row=>row.id===id));
        onEdit();say('Location updated in the draft archive. Save private workspace to keep it.');
      }catch(error){say(error.message);}
    });
    query.addEventListener('input',render);filter.addEventListener('change',render);
    newButton.addEventListener('click',()=>{if(!active()||busy)return;select(null);fields.name.focus();say('Enter details for the new location.');});
    upload.addEventListener('click',()=>{
      const file=picker.files[0];
      if(!file){say('Choose a JPG, PNG, or WebP photo first.');return;}
      if((selectedRow()?.photos.length||0)>=photoCap)return;
      picker.value='';
      void photoOperation(async({secret,location,guard})=>{
        say('Preparing and encrypting this photo in your browser…');
        const image=await raster(file);if(!guard())return;
        const id=await vault().put(image,secret,guard);
        if(!guard())return;
        const plan=getPlan();plan.locations=bindPhoto(plan.locations,location,id);onEdit();
        say('Photo encrypted and stored. Save private workspace to keep its location link.');
      });
    });
    lockButton.addEventListener('click',()=>{lock();say('Private photo previews locked.');});
    function clear(){
      selected='';query.value='';filter.value='';form.reset();lock();say('');render();
    }
    host.addEventListener('toggle',()=>{if(!host.open)lock();});
    new MutationObserver(()=>{if(!active())lock();}).observe(workspace,{attributes:true,attributeFilter:['hidden','data-ops-section','data-ops-business-view']});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)lock();});
    window.addEventListener('pagehide',clear);
    clear();return Object.freeze({render,clear});
  }
  return Object.freeze({records,put,bindPhoto,search,creativeLocation,mount});
});
