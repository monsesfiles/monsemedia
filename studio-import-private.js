'use strict';
document.getElementById('privateImport').addEventListener('submit',async event=>{
 event.preventDefault();const form=event.currentTarget,field=document.getElementById('migrationFile'),file=field.files[0],status=document.getElementById('migrationStatus'),button=form.querySelector('button');
 if(button.disabled||!file)return;
 if(file.size>1400000){status.textContent='The backup exceeds the import limit.';return;}
 button.disabled=true;status.textContent='Importing and verifying private records…';
 try{
  const response=await fetch('/api/studio-import-private',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:file});
  const data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.error||'Import failed.');
  status.textContent=data.manifest.map(row=>row.kind+': '+row.count).join(' · ')+' · Verified.';
  form.reset();
 }catch(e){status.textContent=e.message||'Import failed.';}
 finally{button.disabled=false;}
});
