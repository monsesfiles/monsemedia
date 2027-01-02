/* Owner-only academic helpers. Scenarios are local; deadlines use existing private tasks. */
(function(root,factory) {
  const grade = typeof module==='object'&&module.exports ? require('./studio-planning-tools.js').grade : root.MonsePlanning?.grade;
  const api=factory(grade);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseAcademics=api;
})(typeof window!=='undefined'?window:globalThis,function(grade) {
  'use strict';
  const tidy=value=>String(value??'').trim();
  const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
  function percent(value){
    if(!['number','string'].includes(typeof value)||!tidy(value))return null;
    const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=100?n:null;
  }
  function model(current,target,rows){
    const c=percent(current),t=percent(target);
    if(c===null||t===null||!rows.length||rows.length>12)throw Error('Enter the current and target grades and 1–12 remaining assignments.');
    const units=p=>Math.round(p*100);
    let used=0,unset=0,scored=0;
    for(const {weight,score} of rows){
      const w=percent(weight),s=percent(score);
      if(w===null||units(w)<=0||Math.abs(units(w)/100-w)>1e-8)throw Error('Enter each assignment’s positive final-grade weight, using up to two decimal places.');
      if(tidy(score)&&s===null)throw Error('Hypothetical scores must be 0–100, or blank to solve for them.');
      used+=units(w);
      if(s===null)unset+=units(w);else scored+=units(w)*s;
    }
    if(used>10000)throw Error('Combined remaining weights cannot exceed 100% of the final grade.');
    const completed=10000-used,base=(completed*c+scored)/10000,max=base+unset/100;
    const epsilon=1e-8,needed=unset?grade(unset===10000?0:base/(1-unset/10000),unset/100,t):null;
    const outcome=t<=base+epsilon?'met':t>max+epsilon?'unreachable':'possible';
    return {completedWeight:completed/100,unknownWeight:unset/100,min:base,max,needed,outcome};
  }
  function label(course) {
    if(!tidy(course?.name))return '';
    return tidy(course.name)+(tidy(course.term)?' ('+tidy(course.term)+')':'');
  }
  function assignment(title,due,course){
    const text=tidy(title),className=tidy(course);
    if(!text||text.length>110||!validDate(due))throw Error('Enter an assignment name and a valid due date.');
    const full=className?(className.slice(0,Math.max(2,147-text.length))+' · '+text):text;
    return {title:full,due,category:'School',repeat:'none',done:false};
  }
  function upcoming(tasks){
    return (Array.isArray(tasks)?tasks:[]).filter(x=>x.category==='School'&&!x.done&&validDate(x.due))
      .slice().sort((a,b)=>a.due.localeCompare(b.due)||tidy(a.title).localeCompare(tidy(b.title)));
  }
  function weekSummary(tasks,today){
    if(!validDate(today))return null;
    const end=new Date(today+'T00:00:00Z');
    end.setUTCDate(end.getUTCDate()+(7-end.getUTCDay())%7);
    const sunday=end.toISOString().slice(0,10);
    const school=(Array.isArray(tasks)?tasks:[]).filter(x=>x?.category==='School'&&!x.done);
    const dates=upcoming(school);
    return {overdue:dates.filter(x=>x.due<today).length,
      dueThisWeek:dates.filter(x=>x.due>=today&&x.due<=sunday).length,
      withoutDate:school.filter(x=>!validDate(x.due)).length,
      next:dates.filter(x=>x.due>=today).slice(0,3)};
  }
  function calendar(tasks,{alarm=false,now=new Date()}={}){
    const escape=v=>String(v).replace(/\\/g,'\\\\').replace(/[\r\n]+/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
    const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z'),enc=new TextEncoder();
    function fold(text){
      const segments=[];let chunk='',bytes=0;
      for(const ch of text){const n=enc.encode(ch).length;if(bytes+n>75){segments.push(chunk);chunk=' ';bytes=1;}chunk+=ch;bytes+=n;}
      segments.push(chunk);return segments.join('\r\n');
    }
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Monse Media//Studio academic deadlines//EN','CALSCALE:GREGORIAN'];
    for(const x of upcoming(tasks)){
      if(!/^[a-zA-Z0-9-]{1,100}$/.test(x.id))continue;
      lines.push('BEGIN:VEVENT','UID:'+x.id+'@monsemedia.local','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+x.due.replaceAll('-',''),'SUMMARY:'+escape(x.title));
      if(alarm)lines.push('BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY','DESCRIPTION:Assignment due tomorrow','END:VALARM');
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');return lines.map(fold).join('\r\n')+'\r\n';
  }
  function mount({getPlan,addTask,toggleTask,today,taskBusy=()=>false}){
    const $=id=>document.getElementById(id);
    const course=$('academicCourse'),due=$('academicDue'),name=$('academicAssignment'),form=$('academicDeadlineForm'),
      list=$('academicDeadlines'),notice=$('academicDeadlineNotice'),gradeCourse=$('academicGradeCourse'),current=$('academicGradeCurrent'),
      target=$('academicGradeTarget'),rows=$('academicGradeRows'),output=$('academicGradeResult'),addRow=$('academicGradeAddRow'),
      exportButton=$('academicCalendar'),alarm=$('academicCalendarAlarm');
    if(!course||!due||!name||!form||!list||!notice||!gradeCourse||!current||!target||!rows||!output||!addRow||!exportButton||!alarm)return null;
    const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
    const button=(name,action)=>{const b=el('button',name,'admin-button-outline');b.type='button';b.addEventListener('click',action);return b;};
    const gpa=$('ownerGPA'), assignments=$('studioAcademicAssignments');
    const todayPanel=el('section',null,'ops-website-links');
    const actions=el('div',null,'owner-private-actions');
    const weekHeading=el('h3','This week');
    weekHeading.id='academicThisWeekHeading';
    todayPanel.setAttribute('aria-labelledby',weekHeading.id);
    const counts=el('p',null,'admin-muted');
    const nextList=el('ul',null,'owner-private-entries');
    nextList.setAttribute('aria-label','Next three dated assignments');
    const openAssignments=()=>{if(assignments)assignments.open=true;};
    const undated=el('section'),undatedHeading=el('h3','Assignments missing a due date');
    const undatedList=el('ul',null,'owner-private-entries');
    undatedHeading.id='academicUndatedHeading';undatedHeading.tabIndex=-1;
    undated.setAttribute('aria-labelledby',undatedHeading.id);
    undated.hidden=true;undated.append(undatedHeading,undatedList);
    list.after(undated);
    const reviewUndated=button('Review assignments missing due dates',()=>{
      openAssignments();undatedHeading.focus();
    });
    reviewUndated.hidden=true;
    actions.append(button('Add assignment',()=>{openAssignments();name.focus();}),
      button('Open assignments',()=>{openAssignments();assignments?.querySelector('summary')?.focus();}));
    todayPanel.hidden=true;
    actions.append(reviewUndated);
    todayPanel.append(weekHeading,counts,nextList,actions);
    if(gpa?.parentElement){
      const intro=gpa.previousElementSibling;
      if(intro?.classList.contains('admin-muted'))intro.textContent='See what needs your attention, then check saved courses, GPA, or grade scenarios.';
      gpa.before(todayPanel);
    }
    const showDate=value=>new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
    function renderWeek(tasks,day){
      const summary=weekSummary(tasks,day);
      todayPanel.hidden=!summary;
      undatedList.replaceChildren();undated.hidden=true;reviewUndated.hidden=true;
      if(!summary)return;
      const {overdue,dueThisWeek,withoutDate,next}=summary;
      if(withoutDate){
        undated.hidden=false;reviewUndated.hidden=false;
        reviewUndated.textContent='Review '+withoutDate+' '+(withoutDate===1?'assignment':'assignments')+' missing a due date';
        for(const task of tasks.filter(x=>x?.category==='School'&&!x.done&&!validDate(x.due))){
          const title=tidy(task.title)||'Untitled assignment';
          undatedList.append(el('li',title));
        }
      }
      counts.textContent=overdue+' overdue · '+dueThisWeek+' due this week · '+withoutDate+' missing a due date';
      nextList.replaceChildren();
      for(const task of next){
        const row=el('li',task.title+' · ');
        const when=el('time',task.due===day?'Today':showDate(task.due));
        when.dateTime=task.due;row.append(when);nextList.append(row);
      }
      if(!next.length)nextList.append(el('li','No upcoming dated assignments in your saved School checklist.'));
    }
    let options=[];
    function setOptions(input){
      const choice=input.value;
      input.replaceChildren();
      const blank=el('option','No course selected');blank.value='';input.append(blank);
      for(const [index,c] of options.entries()){const op=el('option',label(c));op.value=String(index);input.append(op);}
      if(choice!==''&&options[Number(choice)])input.value=choice;
    }
    const readCourse=control=>control.value===''?null:options[Number(control.value)]||null;
    function render(){
      const data=getPlan();if(!data)return;
      const next=data.courses.filter(c=>label(c));
      const beforeCourse=readCourse(course), beforeGrade=readCourse(gradeCourse);
      options=next;
      for(const [select,previous] of [[course,beforeCourse],[gradeCourse,beforeGrade]]){
        setOptions(select);const index=options.indexOf(previous);select.value=index<0?'':String(index);
      }
      list.replaceChildren();
      const first=today();renderWeek(data.tasks,first);
      const deadlineItems=upcoming(data.tasks);exportButton.disabled=!deadlineItems.length;
      if(!deadlineItems.length)list.append(el('li','No unfinished assignments with a due date.'));
      for(const item of deadlineItems){
        const date=el('time',item.due);date.dateTime=item.due;
        const status=item.due<first?' · Overdue':item.due===first?' · Due today':'';
        const row=el('li',null,'owner-task-row');const title=el('span',item.title+' · ');title.append(date,document.createTextNode(status));
        const done=button('Mark done',()=>toggleTask(item.id));done.disabled=taskBusy();done.setAttribute('aria-label','Mark '+item.title+' done');row.append(title,done);list.append(row);
      }
    }
    form.addEventListener('submit',event=>{
      event.preventDefault();if(!getPlan())return;
      try{const task=assignment(name.value,due.value,label(readCourse(course)));addTask(task);name.value='';due.value='';notice.textContent='Assignment added. Save private workspace to keep it.';}
      catch(error){notice.textContent=error.message;}
    });
    exportButton.addEventListener('click',()=>{
      const plan=getPlan();if(!plan||!upcoming(plan.tasks).length)return;
      const url=URL.createObjectURL(new Blob([calendar(plan.tasks,{alarm:alarm.checked})],{type:'text/calendar;charset=utf-8'}));
      const a=el('a');a.href=url;a.download='monse-academic-deadlines.ics';document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      notice.textContent='Calendar file prepared. Import it in your calendar and confirm that reminders are enabled.';
    });
    gradeCourse.addEventListener('change',()=>{
      const c=readCourse(gradeCourse);current.value=percent(c?.current)??'';target.value=percent(c?.target)??'';output.textContent='';
    });
    function syncRows(){
      addRow.disabled=rows.children.length>=12;
      for(let i=0;i<rows.children.length;i++){
        const item=rows.children[i];item.querySelector('legend').textContent='Remaining assignment '+(i+1);
        item.querySelector('button').disabled=rows.children.length===1;
      }
    }
    function newRow(){
      if(rows.children.length>=12)return;
      const entry=el('fieldset',null,'owner-private-fields'),heading=el('legend');
      const field=(title,key,minimum)=>{const l=el('label',title),input=el('input');input.type='number';input.dataset.grade=key;input.min=minimum;input.max='100';input.step='.01';l.append(input);return l;};
      entry.append(heading,field('Final-grade weight (%)','weight','.01'),field('Hypothetical score (%) or leave blank','score','0'),button('Remove assignment from scenario',()=>{entry.remove();syncRows();output.textContent='';}));
      rows.append(entry);syncRows();output.textContent='';return entry;
    }
    addRow.addEventListener('click',()=>{if(getPlan())newRow()?.querySelector('input').focus();});
    $('academicGradeForm')?.addEventListener('submit',event=>{
      event.preventDefault();if(!getPlan())return;
      try{
        const entries=Array.from(rows.children,entry=>({weight:entry.querySelector('[data-grade=weight]').value,score:entry.querySelector('[data-grade=score]').value}));
        const r=model(current.value,target.value,entries),fmt=value=>value.toFixed(2)+'%';
        if(r.unknownWeight===0)output.textContent='Projected final grade: '+fmt(r.min)+' · '+(r.outcome==='met'?'reaches your target.':'falls below your target.');
        else if(r.outcome==='met')output.textContent='Your target is reached in this scenario even at 0% on the unscored work. Estimated range: '+fmt(r.min)+'–'+fmt(r.max)+'.';
        else if(r.outcome==='unreachable')output.textContent='Your target exceeds what these weights allow. Estimated maximum: '+fmt(r.max)+'.';
        else output.textContent='Aim for at least '+fmt(Math.min(100,Math.ceil((r.needed-1e-9)*100)/100))+' weighted average on the remaining '+fmt(r.unknownWeight)+' of the grade. Estimated range: '+fmt(r.min)+'–'+fmt(r.max)+'.';
      }catch(error){output.textContent=error.message;}
    });
    $('academicGradeForm')?.addEventListener('input',()=>{output.textContent='';});
    function clear(){
      options=[];setOptions(course);setOptions(gradeCourse);form.reset();alarm.checked=false;
      gradeCourse.value='';current.value='';target.value='';rows.replaceChildren();newRow();
      todayPanel.hidden=true;counts.textContent='';nextList.replaceChildren();
      undated.hidden=true;undatedList.replaceChildren();reviewUndated.hidden=true;
      list.replaceChildren();notice.textContent='';output.textContent='';exportButton.disabled=true;
    }
    clear();return Object.freeze({render,clear});
  }
  return Object.freeze({model,assignment,upcoming,weekSummary,calendar,mount});
});
