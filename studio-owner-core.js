/* Private workspace calculations, no data defaults or network. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseOwnerCore=api;})(typeof window!=='undefined'?window:globalThis,function(){
  const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'));
  function nextDue(date,repeat){
    if(!dateOK(date)||!['weekly','monthly'].includes(repeat))return '';
    const d=new Date(date+'T12:00:00Z');
    if(repeat==='weekly')d.setUTCDate(d.getUTCDate()+7);
    else{const old=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(old,max));}
    return d.toISOString().slice(0,10);
  }
  const known=x=>x!==null&&x!==undefined&&x!==''&&Number.isFinite(Number(x));
  function gpa(courses){const valid=courses.filter(c=>known(c.credits)&&Number(c.credits)>0&&known(c.points)&&Number(c.points)>=0&&Number(c.points)<=4);const credits=valid.reduce((s,c)=>s+Number(c.credits),0);return {value:credits?valid.reduce((s,c)=>s+Number(c.credits)*Number(c.points),0)/credits:null,credits,excluded:courses.length-valid.length};}
  function taskStats(tasks,today){const start=new Date(today+'T12:00:00Z'),end=new Date(start);end.setUTCDate(end.getUTCDate()+6);const week=end.toISOString().slice(0,10),month=today.slice(0,7),open=tasks.filter(t=>!t.done);return {overdue:open.filter(t=>t.due<today).length,today:open.filter(t=>t.due===today).length,week:open.filter(t=>t.due>=today&&t.due<=week).length,month:open.filter(t=>t.due.startsWith(month)).length,open:open.length};}
  // Target one task by stable ID. Do not replace other tasks or create a
  // second successor when a recurring occurrence is marked done again.
  function taskCompletion(rows,{id,done,nextId,newTask=null}){
    const list=Array.isArray(rows)?rows.slice():[],i=list.findIndex(t=>t?.id===id);
    if(i<0&&(!newTask||newTask.id!==id))throw Error('This task no longer exists. Reload your private workspace.');
    if(i<0&&list.length>=500)throw Error('The private checklist is full. Remove an old task before saving.');
    const prior=i>=0?list[i]:newTask;
    const result={...prior,done:done===true};
    if(i>=0)list[i]=result;else list.push(result);
    const next=result.done&&!prior.done&&nextDue(result.due,result.repeat);
    if(next&&!list.some(x=>x?.parent===id)){
      if(list.length>=500)throw Error('Your checklist is full. Remove an old task to keep this recurring reminder scheduled.');
      if(!nextId||list.some(x=>x?.id===nextId))throw Error('Could not create the next reminder. Please try again.');
      list.push({...result,id:nextId,due:next,done:false,parent:id});
    }
    return list;
  }
  return Object.freeze({nextDue,gpa,taskStats,taskCompletion});
});
