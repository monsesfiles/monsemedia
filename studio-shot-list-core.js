/* Internal shot documents scoped to a verified Studio project id. */
(function(root){
  'use strict';
  const LIMIT=100, MAX_LISTS=100;
  const projectId=id=>typeof id==='string'&&(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)||/^[1-9][0-9]{0,14}$/.test(id));
  function items(value){
    if(!Array.isArray(value))return [];
    const used=new Set(), rows=[];
    for(const row of value){
      if(rows.length>=LIMIT)break;
      const text=typeof row?.text==='string'?row.text.trim().slice(0,180):'';
      if(!text||typeof row.id!=='string'||!/^[-\w]{1,80}$/.test(row.id)||used.has(row.id))continue;
      used.add(row.id);rows.push({id:row.id,text,done:row.done===true});
    }
    return rows;
  }
  function lists(value){
    if(!Array.isArray(value))return [];
    const used=new Set(), out=[];
    for(const row of value){
      if(out.length>=MAX_LISTS)break;
      if(!projectId(row?.projectId)||used.has(row.projectId))continue;
      const rows=items(row.items);
      if(rows.length){used.add(row.projectId);out.push({projectId:row.projectId,items:rows});}
    }
    return out;
  }
  function replace(value,id,rows){
    if(!projectId(id))throw Error('Select an authorized project first.');
    const next=lists(value),idx=next.findIndex(x=>x.projectId===id),checked=items(rows);
    if(!Array.isArray(rows)||checked.length!==rows.length)throw Error('Enter complete, unique shot descriptions; maximum 100 per project.');
    if(idx<0&&checked.length&&next.length>=MAX_LISTS)throw Error('Maximum 100 project shot lists. Remove all shots from an unused list to make room.');
    if(idx>=0&&checked.length)next[idx]={projectId:id,items:checked};
    else if(idx>=0)next.splice(idx,1);
    else if(checked.length)next.push({projectId:id,items:checked});
    return next;
  }
  const api=Object.freeze({projectId,items,lists,replace,LIMIT});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MonseProjectShotLists=api;
})(globalThis);
