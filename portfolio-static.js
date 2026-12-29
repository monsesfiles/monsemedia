/* Code-first public portfolio. Staged manifest is deliberately inactive until
   every selected image has been recovered and verified in the repository. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseStaticPortfolio=api;})(typeof window==='undefined'?globalThis:window,function(){
 const categories=['all','photography','videography','graphic-design','web-design'];
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
 function build(manifest,base,originals,names){
  if(!manifest||manifest.active!==true)return null;
  if(manifest.version!==1||!Array.isArray(manifest.capacity)||!Array.isArray(manifest.originals)||!Array.isArray(manifest.photos))throw Error('Invalid static portfolio manifest.');
  const slots=Object.fromEntries(categories.map(c=>[c,[...(base[c]||[])]]));
  const cap=new Map();
  for(const row of manifest.capacity){if(!categories.includes(row.category)||cap.has(row.category)||!Number.isInteger(row.capacity)||row.capacity<1||row.capacity>10000)throw Error('Invalid portfolio capacity.');cap.set(row.category,row.capacity);slots[row.category]=Array.from({length:Math.max(slots[row.category].length,row.capacity)},(_,i)=>slots[row.category][i]||null);}
  const moved=new Set(),ids=new Set(),locations=new Set();
  for(const row of manifest.originals){
   if(!Number.isInteger(row.position)||row.position<1||row.position>(cap.get('all')||30)||moved.has(row.position)||!(row.original_number===null||Number.isInteger(row.original_number)&&row.original_number>=1&&row.original_number<=30))throw Error('Invalid original portfolio position.');
   moved.add(row.position);slots.all[row.position-1]=row.original_number===null?null:originals[row.original_number-1];
  }
  for(const p of manifest.photos){
   const loc=p.category+':'+p.position;
   if(!uuid.test(p.id)||ids.has(p.id)||locations.has(loc)||!categories.includes(p.category)||!Number.isInteger(p.position)||p.position<1||p.position>(cap.get(p.category)||slots[p.category].length)||p.src!=='images/portfolio-migrated/'+p.id+'.jpg'||p.mime!=='image/jpeg'||!Number.isSafeInteger(p.bytes)||p.bytes<1||p.bytes>25*1024*1024)throw Error('Invalid published portfolio photo.');
   ids.add(p.id);locations.add(loc);slots[p.category][p.position-1]={position:p.position,src:p.src,href:p.src,alt:names[p.category]+' portfolio photograph'};
  }
  return slots;
 }
 return Object.freeze({build});
});
