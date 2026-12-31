/* Monse Media — private admin planner. Server data is protected by studio_planners RLS. */
"use strict";
document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);
    const workspace = $("workspace"), panel = $("studioPlanner");
    if (!workspace || !panel) return;
    const zone = "America/Chicago";
    const localDate = value => {
        const p = new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(value));
        const get = type => p.find(x=>x.type===type)?.value;
        return [get("year"),get("month"),get("day")].join("-");
    };
    const prettyDate = day => new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"long",month:"long",day:"numeric"}).format(new Date(day+"T12:00:00Z"));
    const dateTime = value => new Intl.DateTimeFormat("en-US",{timeZone:zone,month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(value));
    const make = (tag, value, className) => {const el=document.createElement(tag);if(value!==undefined)el.textContent=value;if(className)el.className=className;return el;};
    const read = result => {if(result.error)throw new Error(result.error.message||"Unable to load studio records.");return result.data;};
    const safeTasks = value => Array.isArray(value) ? value.slice(0,100).filter(t=>t&&typeof t.id==="string"&&typeof t.text==="string"&&typeof t.done==="boolean").map(t=>({id:t.id,text:t.text.slice(0,180),done:t.done})) : [];
    const snapshot = () => JSON.stringify({tasks,notes:$("plannerNotes").value});
    const status = (value="",error=false)=>{$("plannerStatus").textContent=value;$("plannerStatus").classList.toggle("is-error",error);};
    let db=null,owner=null,cloud=false,revision=null,opened=false,loaded=false,busy=false,generation=0,calendarRequest=0;
    let tasks=[],saved="",selected=localDate(Date.now()),month=selected.slice(0,7),appointments=[],calendarState="loading",upcoming=null,upcomingState="loading";
    const clock=new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
    window.MonseStudioPlanner=Object.freeze({capacitySnapshot(){
        if(workspace.hidden||!opened||!owner||calendarState!=="ready"||appointments.length>=500)return null;
        return {month,starts:appointments.filter(a=>typeof a.starts_at==="string"&&Number.isFinite(Date.parse(a.starts_at)))
            .map(a=>({day:localDate(a.starts_at),time:clock.format(new Date(a.starts_at))})).filter(a=>a.day.startsWith(month+"-"))};
    }});
    const live = token => opened && !workspace.hidden && token===generation;
    const changed = () => loaded && snapshot()!==saved;
    function controls(){
        $("plannerFields").disabled=!loaded||busy||!opened;
        $("plannerSave").disabled=!changed()||busy||!opened;
        $("plannerSave").textContent=busy?"Saving…":"Save planner";
        $("plannerTaskCount").textContent=tasks.length ? tasks.filter(t=>t.done).length+"/"+tasks.length+" done" : "";
    }
    function updateDraft(){status(changed()?"Unsaved changes":"");controls();}
    function renderTasks(){
        const list=$("plannerTasks");list.replaceChildren();
        if(!tasks.length){list.append(make("li","No tasks yet.","admin-muted admin-small"));controls();return;}
        tasks.forEach(task=>{
            const row=make("li",undefined,"studio-planner-task");row.dataset.complete=String(task.done);
            const check=make("input");check.type="checkbox";check.checked=task.done;check.setAttribute("aria-label","Complete "+task.text);
            const input=make("input");input.type="text";input.value=task.text;input.maxLength=180;input.setAttribute("aria-label","Edit task");
            const remove=make("button","×","studio-planner-delete");remove.type="button";remove.setAttribute("aria-label","Remove "+task.text);
            check.addEventListener("change",()=>{task.done=check.checked;row.dataset.complete=String(task.done);updateDraft();});
            input.addEventListener("input",()=>{task.text=input.value;check.setAttribute("aria-label","Complete "+task.text);remove.setAttribute("aria-label","Remove "+task.text);updateDraft();});
            remove.addEventListener("click",()=>{tasks=tasks.filter(t=>t.id!==task.id);renderTasks();updateDraft();});
            row.append(check,input,remove);list.append(row);
        });
        controls();
    }
    const monthDate = value => new Date(value+"-01T12:00:00Z");
    const monthString = d => d.toISOString().slice(0,7);
    const shiftMonth = (value,n) => {const d=monthDate(value);d.setUTCMonth(d.getUTCMonth()+n);return monthString(d);};
    const sessionTitle = a => [a.projects?.service,a.projects?.name].filter(Boolean).join(" · ") || "Confirmed session";
    function renderCalendar(){
        const first=monthDate(month),last=new Date(first);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
        $("plannerMonth").textContent=new Intl.DateTimeFormat("en-US",{timeZone:"UTC",month:"long",year:"numeric"}).format(first);
        const today=localDate(Date.now());$("plannerToday").textContent=prettyDate(today)+" · Amarillo time";
        const grid=$("plannerDays");grid.replaceChildren();
        for(let i=0;i<first.getUTCDay();i++)grid.append(make("span"));
        for(let day=1;day<=last.getUTCDate();day++){
            const date=month+"-"+String(day).padStart(2,"0"),count=appointments.filter(a=>localDate(a.starts_at)===date).length;
            const button=make("button",String(day),"studio-planner-day");button.type="button";
            button.dataset.booked=String(count>0);button.setAttribute("aria-pressed",String(date===selected));
            if(date===today)button.setAttribute("aria-current","date");
            button.setAttribute("aria-label",prettyDate(date)+(count?", "+count+" confirmed session"+(count===1?"":"s"):""));
            button.addEventListener("click",()=>{selected=date;renderCalendar();[...grid.querySelectorAll("button")].find(b=>b.textContent===String(day))?.focus();});
            grid.append(button);
        }
        $("plannerSelectedDate").textContent=prettyDate(selected);
        const list=$("plannerDayAppointments");list.replaceChildren();
        if(calendarState!=="ready"){list.append(make("p",calendarMessage(calendarState,false)));return;}
        const sessions=appointments.filter(a=>localDate(a.starts_at)===selected);
        if(appointments.length>=500)list.append(make("p","This month’s booking list reached its limit. Some confirmed sessions may be missing."));
        else if(!sessions.length)list.append(make("p","No confirmed sessions."));
        for(const a of sessions) list.append(make("p","Confirmed · "+dateTime(a.starts_at)+" · "+sessionTitle(a)));
    }
    async function verifyAdmin(client){
        const u=read(await client.auth.getUser()).user;
        if(!u?.id||!u.email_confirmed_at)throw new Error("Please sign in to your verified admin account.");
        const admin=read(await client.from("studio_admins").select("user_id").eq("user_id",u.id).maybeSingle());
        if(!admin)throw new Error("Administrator access required.");
        return u.id;
    }
    const appointmentColumns="starts_at,projects(name,service)";
    function calendarMessage(state,next){
        if(state==="loading")return next?"Checking for the next confirmed session…":"Checking confirmed sessions…";
        if(state==="disconnected")return "The booking calendar is not connected. This does not mean there are no sessions.";
        return next?"Upcoming sessions unavailable. Refresh to check again.":"Confirmed sessions unavailable. Refresh to check again.";
    }
    function renderUpcoming(){
        const target=$("plannerNextSession");target.replaceChildren();
        if(upcomingState!=="ready")target.append(make("p",calendarMessage(upcomingState,true),"admin-muted"));
        else if(upcoming)target.append(make("strong",sessionTitle(upcoming)),make("small",dateTime(upcoming.starts_at)+" CT"));
        else target.append(make("p","No upcoming sessions.","admin-muted"));
    }
    function bookingRows(result){
        const rows=read(result);
        if(!Array.isArray(rows)||rows.some(a=>typeof a?.starts_at!=="string"||!Number.isFinite(Date.parse(a.starts_at))))throw new Error("Could not verify confirmed sessions.");
        return rows;
    }
    async function loadCalendar({includeUpcoming=true}={}){
        if(!opened||!owner)return;
        if(!db){
            calendarState=upcomingState="disconnected";appointments=[];upcoming=null;
            renderCalendar();renderUpcoming();return;
        }
        const token=generation,request=++calendarRequest,requestedMonth=month;
        const stillCurrent=()=>live(token)&&request===calendarRequest;
        calendarState="loading";appointments=[];renderCalendar();
        // A month change can invalidate an in-flight upcoming request. Restart
        // that request if still pending, without clearing a settled upcoming card.
        const checkUpcoming=includeUpcoming||upcomingState==="loading";
        if(checkUpcoming){upcomingState="loading";upcoming=null;renderUpcoming();}
        async function loadMonth(){
            try{
                const first=monthDate(requestedMonth);first.setUTCDate(first.getUTCDate()-1);
                const end=monthDate(shiftMonth(requestedMonth,1));end.setUTCDate(end.getUTCDate()+1);
                const rows=bookingRows(await db.from("appointments").select(appointmentColumns).eq("status","confirmed").gte("starts_at",first.toISOString()).lt("starts_at",end.toISOString()).order("starts_at").limit(500));
                if(!stillCurrent())return;
                appointments=rows;
                calendarState="ready";
            }catch{if(!stillCurrent())return;appointments=[];calendarState="error";}
            renderCalendar();
        }
        async function loadUpcoming(){
            try{
                const rows=bookingRows(await db.from("appointments").select(appointmentColumns).eq("status","confirmed").gte("starts_at",new Date().toISOString()).order("starts_at").limit(1));
                if(!stillCurrent())return;
                upcoming=rows[0]||null;upcomingState="ready";
            }catch{if(!stillCurrent())return;upcoming=null;upcomingState="error";}
            renderUpcoming();
        }
        await Promise.all([loadMonth(),checkUpcoming?loadUpcoming():undefined]);
    }
    async function open(){
        if(opened||workspace.hidden)return;
        opened=true;loaded=false;busy=false;const token=++generation;
        selected=localDate(Date.now());month=selected.slice(0,7);calendarState=upcomingState="loading";appointments=[];upcoming=null;
        renderCalendar();renderUpcoming();controls();status("Loading your private planner…");
        try{
            const restored=await window.MonseStudioPrivate.load('planner');
            if(!live(token))return;
            let row;
            if(restored){
                cloud=true;revision=restored.revision;owner="studio";row=restored.document;
                void loadCalendar();
            }else{
                const client=await window.MonseAPI.deliveryClient(),id=await verifyAdmin(client);
                if(!live(token))return;
                db=client;owner=id;
                void loadCalendar();
                row=read(await db.from("studio_planners").select("tasks,notes").eq("admin_id",id).maybeSingle());
            }
            if(!live(token))return;
            tasks=safeTasks(row?.tasks);$("plannerNotes").value=typeof row?.notes==="string"?row.notes:"";
            loaded=true;saved=snapshot();renderTasks();status("");
        }catch(error){if(live(token)){
            if(!owner){calendarState=upcomingState="error";renderCalendar();renderUpcoming();}
            status(error.message||"Unable to load your planner. Refresh to retry.",true);
        }}
        controls();
    }
    function close(){
        opened=false;loaded=false;busy=false;generation++;calendarRequest++;db=null;owner=null;cloud=false;revision=null;tasks=[];saved="";appointments=[];upcoming=null;
        $("plannerTasks").replaceChildren();$("plannerDays").replaceChildren();$("plannerDayAppointments").replaceChildren();$("plannerNextSession").replaceChildren();
        $("plannerNotes").value="";$("plannerNewTask").value="";$("plannerSelectedDate").textContent="";$("plannerTaskCount").textContent="";status("");controls();
    }
    function browseMonth(delta){
        if(!opened||workspace.hidden)return;
        month=shiftMonth(month,delta);selected=month+"-01";appointments=[];
        if(db)void loadCalendar({includeUpcoming:false});else renderCalendar();
    }
    $("plannerPrev").addEventListener("click",()=>browseMonth(-1));
    $("plannerNext").addEventListener("click",()=>browseMonth(1));
    $("plannerAddForm").addEventListener("submit",event=>{
        event.preventDefault();
        if(!loaded||busy)return;
        const input=$("plannerNewTask"),value=input.value.trim();if(!value)return;
        if(tasks.length>=100){status("Your planner holds up to 100 tasks. Remove completed tasks to add more.",true);return;}
        tasks.push({id:crypto.randomUUID(),text:value,done:false});input.value="";renderTasks();updateDraft();input.focus();
    });
    $("plannerNotes").addEventListener("input",updateDraft);
    $("plannerSave").addEventListener("click",async()=>{
        if(!loaded||busy||!changed())return;
        if(tasks.some(t=>!t.text.trim())){status("Enter a name for each task, or remove empty tasks.",true);return;}
        const token=generation,id=owner,pending=JSON.parse(snapshot());
        busy=true;controls();status("Saving your planner…");
        try{
            let row=pending;
            if(cloud){
                const result=await window.MonseStudioPrivate.save('planner',pending,revision);
                if(!live(token))return;
                revision=result.revision;
            }else{
                if(await verifyAdmin(db)!==id)throw Error("Please sign in again before saving.");
                if(!live(token))return;
                row=read(await db.from("studio_planners").upsert({admin_id:id,tasks:pending.tasks,notes:pending.notes,updated_at:new Date().toISOString()},{onConflict:"admin_id"}).select("tasks,notes").single());
            }
            if(!live(token))return;
            tasks=safeTasks(row.tasks);$("plannerNotes").value=row.notes;saved=snapshot();renderTasks();status("Planner saved.");
        }catch(error){if(live(token))status(error.message||"Could not save your planner. Try again.",true);}
        finally{if(live(token)){busy=false;controls();}}
    });
    new MutationObserver(()=>{if(workspace.hidden)close();else void open();}).observe(workspace,{attributes:true,attributeFilter:["hidden","class"]});
    window.addEventListener("monse:studio-schedule-updated",()=>{if(opened&&owner)void loadCalendar();});
    window.addEventListener("pagehide",close);
    if(!workspace.hidden)void open();
});
