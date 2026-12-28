/* Private editing and delivery checkpoints. Never changes the client-visible production stage. */
(function(root){
  'use strict';
  const steps=Object.freeze({
    backup:'Back up source files', select:'Select photos / footage', edit:'Finish edits',
    review:'Review final exports', deliver:'Deliver final files'
  });
  function date(input){
    if(typeof input!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input)||input.startsWith('0000'))return '';
    const d=new Date(input+'T12:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===input?input:'';
  }
  function normalize(input){
    return Object.keys(steps).flatMap(key=>{
      const row=Array.isArray(input)?input.find(x=>x?.key===key):null;
      const due=date(row?.due),done=row?.done===true;
      return due||done?[{key,due,done}]:[];
    });
  }
  function timing(row,today){
    if(row.done)return 'Complete';
    const due=date(row.due);
    return !due?'No date':due<today?'Overdue':due===today?'Due today':'Upcoming';
  }
  const api=Object.freeze({steps,date,normalize,timing});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MonseMilestones=api;
})(globalThis);
