/* Studio-only planning: deterministic templates and local text exports. */
(function (root, factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MonseCreativePlanner=api;
})(globalThis,()=>{
  const templates={
    portrait:['Wide establishing portrait','Mid-length portrait','Close-up portrait','Movement or candid moment','One final variation with alternate lighting'],
    wedding:['Establishing venue and details','Ceremony key moments (verify timing and access)','Couple portraits','Requested family groups','Reception moments (confirm coverage)'],
    graduation:['Cap and gown full-length','Diploma or tassel detail','Campus or chosen location wide','Individual close-up','Family or friends if included'],
    event:['Venue establishing shot','Décor and signage details','Host and VIP shots (confirm permissions)','Key programme moments','Closing and guest candids'],
    product:['Hero product shot','Alternate angles','Material and detail close-ups','Scale or context shot','Delivery crop variants'],
    video:['Opening hook or establishing frame','Main action or interview','Cutaways and supporting B-roll','Detail and transition shots','Closing image or call to action']
  };
  const labels={portrait:'Portrait',wedding:'Wedding',graduation:'Graduation',event:'Event',product:'Product / branding',video:'Video / film'};
  const clean=(value,max=500)=>String(value??'').trim().slice(0,max);
  const lines=(value,max=40)=>clean(value,8000).split(/\r?\n/).map(v=>clean(v,210)).filter(Boolean).slice(0,max);
  function startMinute(value){
    const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
    return m?Number(m[1])*60+Number(m[2]):null;
  }
  function dateValue(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
    const date=new Date(value+'T12:00:00Z');
    return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value?value:'';
  }
  function normalize(input={}){
    const durationText=clean(input.duration,6), duration=/^\d{1,3}$/.test(durationText)?Number(durationText):0;
    return { title:clean(input.title,100),type:Object.hasOwn(templates,input.type)?input.type:'portrait',date:dateValue(clean(input.date,10)),
      start:clean(input.start,5),duration:duration>=15&&duration<=720?duration:0,zone:clean(input.zone,80),
      location:clean(input.location,180),crew:lines(input.crew,20),concept:clean(input.concept,500),notes:lines(input.notes,25),shots:lines(input.shots) };
  }
  function template(type){return [...(Object.hasOwn(templates,type)?templates[type]:templates.portrait)];}
  const timeLabel=(minute)=>[Math.floor(minute/60),minute%60].map(n=>String(n).padStart(2,'0')).join(':');
  function build(input){
    const x=normalize(input),start=startMinute(x.start),missing=[];
    if(!x.title)missing.push('Project name');
    if(!x.date)missing.push('Confirmed date');
    if(start===null)missing.push('Confirmed start time');
    if(!x.duration)missing.push('Duration (15–720 minutes)');
    if(!x.zone)missing.push('Time zone');
    if(!x.location)missing.push('Confirmed location / meeting point');
    if(!x.crew.length)missing.push('Crew or owner-confirmed solo coverage');
    let schedule=[];
    if(start!==null&&x.duration){
      const end=start+x.duration;
      if(end>=1440)missing.push('Schedule crosses midnight; write the next-day details by hand');
      else {
        const setup=Math.min(20,Math.floor(x.duration*.2)),review=Math.min(15,Math.floor(x.duration*.15));
        schedule=[{time:timeLabel(start),task:'Arrival / setup and access check'},
          {time:timeLabel(start+setup),task:'Priority coverage'},
          {time:timeLabel(end-review),task:'Review coverage / pickup shots'},
          {time:timeLabel(end),task:'Planned finish'}];
      }
    }
    const shots=x.shots;
    const outline=x.type==='video'?[
      'Opening — establish the setting or introduce the hook.',
      'Middle — develop the main action or interview, with supporting B-roll.',
      'Close — resolve the story and add the approved call to action if applicable.'
    ]:[];
    return {project:x,missing,schedule,shots,outline};
  }
  function asText(result, done=[]){
    const {project:x,missing,schedule,shots,outline}=result;
    const field=v=>v||'Not entered / verify';
    const text=['MONSE MEDIA | DRAFT CALL SHEET','Planning only. This does not confirm a booking or notify anyone.','',
      'Project: '+field(x.title),'Service: '+labels[x.type],'Date: '+field(x.date),'Start: '+field(startMinute(x.start)!==null?x.start:''),
      'Time zone: '+field(x.zone),'Duration: '+(x.duration?x.duration+' minutes':field('')),'Location: '+field(x.location),'',
      'CREW / ROLES',...(x.crew.length?x.crew:[field('')]),'','TENTATIVE TIMELINE',
      ...(schedule.length?schedule.map(row=>row.time+'  '+row.task):['No timeline calculated. Confirm start and duration first.']),'',
      'SHOT CHECKLIST',...(shots.length?shots.map((shot,i)=>(done.includes(i)?'[x] ':'[ ] ')+shot):['No shots entered.']),''];
    if(x.concept)text.push('CONCEPT / INTENT',x.concept,'');
    if(outline.length)text.push('SUGGESTED SCRIPT OUTLINE',...outline,'');
    if(x.notes.length)text.push('NOTES / PERMISSIONS TO CHECK',...x.notes,'');
    if(missing.length)text.push('STILL TO VERIFY',...missing.map(name=>'- '+name),'');
    return text.join('\n');
  }
  return Object.freeze({build,template,asText});
});
