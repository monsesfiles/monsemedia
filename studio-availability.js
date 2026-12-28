
/* Shared studio availability: client time slots and studio-only schedule editor. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const CENTRAL = "America/Chicago";
  const DAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  const pad = n => String(n).padStart(2,"0");
  const hhmm = t => String(t || "").slice(0,5);
  const minutes = t => Number(t.slice(0,2))*60 + Number(t.slice(3,5));
  const labelTime = t => {
    const [h,m] = t.split(":").map(Number);
    return (h%12||12)+":"+pad(m)+" "+(h<12?"AM":"PM");
  };
  const formatters = new Map();
  function parts(epoch, zone) {
    if(!formatters.has(zone)) formatters.set(zone,new Intl.DateTimeFormat("en-CA",{
      timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",
      hour:"2-digit",minute:"2-digit",hourCycle:"h23"
    }));
    const p = Object.fromEntries(formatters.get(zone).formatToParts(new Date(epoch)).map(x=>[x.type,x.value]));
    return {date:p.year+"-"+p.month+"-"+p.day,time:p.hour+":"+p.minute};
  }
  function shiftDate(date,n) {
    return new Date(Date.parse(date+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
  }
  function toEpoch(date,time,zone) {
    const target=Date.parse(date+"T"+time+":00Z");
    let epoch=target;
    for(let i=0;i<4;i++){
      const p=parts(epoch,zone);
      const diff=target-Date.parse(p.date+"T"+p.time+":00Z");
      if(diff===0)return epoch;
      epoch+=diff;
    }
    const p=parts(epoch,zone);
    return p.date===date&&p.time===time?epoch:null;
  }
  function openAt(date,time,zone,weekly,overrides,now=Date.now()){
    const epoch=toEpoch(date,time,zone);
    if(epoch===null||epoch<=now)return false;
    const central=parts(epoch,CENTRAL);
    const dow=new Date(central.date+"T12:00:00Z").getUTCDay();
    const rule=overrides.find(r=>r.appointment_date===central.date)||weekly.find(r=>r.weekday===dow);
    return !!rule?.available&&minutes(central.time)>=minutes(hhmm(rule.opens_at))&&minutes(central.time)<minutes(hhmm(rule.closes_at));
  }
  const db=()=>window.MonseAPI.deliveryClient();
  const unwrap=r=>{if(r.error)throw Error(r.error.message);return r.data;};

  function setupBooking(){
    const grid=$("bookingTimeSlots"),date=$("booking-date"),time=$("booking-time"),
      zone=$("booking-timezone"),notice=$("bookingTimeStatus"),clear=$("bookingClearTime");
    if(!grid||!date||!time||!zone)return;
    let generation=0,previousDate="",previousZone="";
    const render=async(restoreTime)=>{
      const version=++generation,day=date.value,tz=zone.value||CENTRAL,prior=typeof restoreTime==="string"?restoreTime:day===previousDate&&tz===previousZone?time.value:"";
      date.min=parts(Date.now(),tz).date;
      if(day!==previousDate||tz!==previousZone){time.value="";previousDate=day;previousZone=tz;}
      grid.replaceChildren();clear.disabled=true;
      if(!day){time.value="";notice.textContent="Choose a preferred date to view available times.";return;}
      if(day<date.min){time.value="";notice.textContent="Please choose today or a future date.";return;}
      notice.textContent="Checking studio availability…";time.value="";
      try{
        const s=await db();
        const [w,o]=await Promise.all([
          s.from("studio_weekly_availability").select("weekday,available,opens_at,closes_at").order("weekday"),
          s.from("studio_date_availability").select("appointment_date,available,opens_at,closes_at")
            .gte("appointment_date",shiftDate(day,-2)).lte("appointment_date",shiftDate(day,2))
        ]);
        const weekly=unwrap(w),overrides=unwrap(o);
        if(version!==generation)return;
        if(!weekly||weekly.length!==7)throw Error("Incomplete schedule");
        const fragment=document.createDocumentFragment();
        let count=0;
        const selected=prior;
        for(let m=0;m<1440;m+=30){
          const value=pad(Math.floor(m/60))+":"+pad(m%60);
          const available=openAt(day,value,tz,weekly,overrides);
          if(!available&&(m<480||m>1320))continue;
          const button=document.createElement("button");
          button.type="button";button.className="studio-time-slot";
          button.textContent=labelTime(value);button.disabled=!available;
          button.setAttribute("aria-pressed","false");
          if(!available){
            button.setAttribute("aria-label",labelTime(value)+" — unavailable");
            button.title="Unavailable; contact Monse Media to arrange a special session.";
          }else{
            count++;
            if(selected===value){time.value=value;button.setAttribute("aria-pressed","true");}
            button.addEventListener("click",()=>{
              if(version!==generation)return;
              time.value=value;time.dispatchEvent(new Event("input",{bubbles:true}));
              grid.querySelectorAll("[aria-pressed]").forEach(el=>el.setAttribute("aria-pressed",String(el===button)));
              notice.textContent="Preferred time: "+labelTime(value)+". Your request still needs studio approval.";
              clear.disabled=false;
            });
          }
          fragment.append(button);
        }
        grid.append(fragment);
        clear.disabled=!time.value;
        notice.textContent=time.value?"Preferred time: "+labelTime(time.value)+". Subject to confirmation."
          :count?"Choose an available time, or leave it open. Crossed-out times are unavailable."
          :"No standard times are available on this date. Contact Monse Media for special arrangements.";
      }catch(e){
        if(version!==generation)return;
        time.value="";grid.replaceChildren();
        notice.textContent="Availability is temporarily unavailable. You can request a session without a preferred time, or contact Monse Media.";
      }
    };
    for(const el of [date,zone])el.addEventListener("change",render);
    document.addEventListener("monse:restore-booking-draft",e=>void render(e.detail?.time||""));
    clear.addEventListener("click",()=>{
      time.value="";clear.disabled=true;time.dispatchEvent(new Event("input",{bubbles:true}));
      grid.querySelectorAll("[aria-pressed]").forEach(el=>el.setAttribute("aria-pressed","false"));
      notice.textContent="No preferred time selected. Monse Media will coordinate with you.";
    });
    $("booking-form").addEventListener("reset",()=>queueMicrotask(render));
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState==="visible"&&date.value&&!$("bookingWorkspace").hidden)void render();
    });
    date.min=parts(Date.now(),zone.value||CENTRAL).date;
    void render();
  }

  function setupAdmin(){
    const panel=$("studioAvailability"),workspace=$("workspace"),weeklyForm=$("studioWeeklyForm"),
      dateForm=$("studioDateForm"),rows=$("studioWeeklyRows"),overridesList=$("studioOverrides"),
      status=$("studioAvailabilityStatus");
    if(!panel||!weeklyForm||!dateForm)return;
    let weekly=[],overrides=[],generation=0,busy=false;
    const dateInput=$("studioOverrideDate"),closed=$("studioOverrideClosed"),
      open=$("studioOverrideOpen"),close=$("studioOverrideClose");
    const weekPreview=$("studioWeekPreview"),dayPreview=$("studioDayPreview"),weekTitle=$("studioWeekTitle"),prev=$("studioWeekPrev"),next=$("studioWeekNext"),editDay=$("studioEditSelectedDate");
    let weekOffset=0,selectedDate=parts(Date.now(),CENTRAL).date;
    const fmtDate=(d,options)=>new Intl.DateTimeFormat("en-US",{timeZone:"UTC",...options}).format(new Date(d+"T12:00:00Z"));
    const dateRule=date=>overrides.find(r=>r.appointment_date===date)||weekly.find(r=>r.weekday===new Date(date+"T12:00:00Z").getUTCDay());
    function paintPreview(focus=false){
      if(!weekPreview||weekly.length!==7)return;
      const today=parts(Date.now(),CENTRAL).date,day=new Date(today+"T12:00:00Z").getUTCDay(),monday=shiftDate(today,-((day+6)%7)+weekOffset*7),end=shiftDate(monday,6);
      weekTitle.textContent=fmtDate(monday,{month:"short",day:"numeric"})+" – "+fmtDate(end,{month:"short",day:"numeric"});
      prev.disabled=weekOffset===0;next.disabled=false;
      if(selectedDate<monday||selectedDate>end)selectedDate=weekOffset===0?today:monday;
      weekPreview.replaceChildren();
      for(let i=0;i<7;i++){
        const date=shiftDate(monday,i),rule=dateRule(date),b=document.createElement("button");b.type="button";b.className="noir-week-day";b.disabled=date<today;b.dataset.available=String(!!rule?.available);b.setAttribute("aria-pressed",String(date===selectedDate));const work=window.MonseWorkSchedule?.forDay(date)?.shift;b.dataset.work=String(!!work);if(work)b.title=work.label;b.setAttribute("aria-label",fmtDate(date,{weekday:"long",month:"long",day:"numeric"})+(rule?.available?" — available":" — unavailable")+(work?" — "+work.label:""));
        const d=document.createElement("span"),n=document.createElement("strong");d.textContent=fmtDate(date,{weekday:"short"});n.textContent=Number(date.slice(-2));b.append(d,n);b.addEventListener("click",()=>{selectedDate=date;paintPreview(true);});weekPreview.append(b);if(focus&&date===selectedDate)b.focus({preventScroll:true});
      }
      const rule=dateRule(selectedDate),title=document.createElement("strong"),line=document.createElement("div"),desc=document.createElement("span"),label=document.createElement("small");
      title.textContent=fmtDate(selectedDate,{weekday:"long",month:"short",day:"numeric"});line.className="noir-day-rule";line.dataset.available=String(!!rule?.available);desc.textContent=rule?.available?labelTime(hhmm(rule.opens_at))+" – "+labelTime(hhmm(rule.closes_at)):"Unavailable";label.textContent=overrides.some(r=>r.appointment_date===selectedDate)?"Date override":"Weekly studio hours";line.append(desc,label);dayPreview.replaceChildren(title,line);const work=window.MonseWorkSchedule?.forDay(selectedDate);if(work?.shift){const shift=document.createElement("p");shift.className="studio-calendar-work";shift.textContent=work.shift.label;dayPreview.append(shift);}editDay.disabled=false;
    }
    window.addEventListener("monse-work-shifts-updated",()=>{if(!workspace.hidden)paintPreview();});
    prev?.addEventListener("click",()=>{if(weekOffset>0){weekOffset--;paintPreview();}});
    next?.addEventListener("click",()=>{weekOffset++;paintPreview();});
    editDay?.addEventListener("click",()=>{if(workspace.hidden||busy||weekly.length!==7)return;panel.open=true;dateInput.value=selectedDate;dateInput.dispatchEvent(new Event("change"));dateForm.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});dateInput.focus({preventScroll:true});});
    dateInput.min=parts(Date.now(),CENTRAL).date;
    function say(message,error=false){status.textContent=message;status.classList.toggle("is-error",error);}
    function updateDisabled(){weeklyForm.querySelector("fieldset").disabled=busy;dateForm.querySelector("fieldset").disabled=busy;}
    function setBusy(value){busy=value;updateDisabled();}
    async function adminDb(){
      const s=await db(),u=unwrap(await s.auth.getUser()).user;
      if(!u||!u.email_confirmed_at)throw Error("Sign in to your studio account.");
      const permitted=unwrap(await s.from("studio_admins").select("user_id").eq("user_id",u.id).maybeSingle());
      if(!permitted)throw Error("Studio administrator access required.");
      return s;
    }
    function label(text,input){const l=document.createElement("label");l.append(input,document.createTextNode(" "+text));return l;}
    function timeInput(value,day,kind){
      const input=document.createElement("input");input.type="time";input.step="1800";
      input.value=hhmm(value)||"08:00";input.required=true;
      input.dataset.day=String(day);input.dataset.kind=kind;
      input.setAttribute("aria-label",DAYS[day]+" "+kind+" time");
      return input;
    }
    function paintWeekly(){
      rows.replaceChildren();
      for(const day of [1,2,3,4,5,6,0]){
        const row=weekly.find(x=>x.weekday===day);
        if(!row)continue;
        const div=document.createElement("div");div.className="studio-week-row";
        const title=document.createElement("strong");title.textContent=DAYS[day];
        const check=document.createElement("input");check.type="checkbox";check.checked=row.available;
        check.dataset.day=String(day);check.dataset.kind="available";
        const start=timeInput(row.opens_at,day,"opens"),end=timeInput(row.closes_at,day,"closes");
        const sync=()=>{start.disabled=end.disabled=!check.checked;};
        check.addEventListener("change",sync);sync();
        const timeLabel=(str,input)=>{const l=document.createElement("label");l.className="studio-hour-label";l.append(document.createTextNode(str),input);return l;};
        div.append(title,label("Available",check),timeLabel("From",start),timeLabel("To",end));rows.append(div);
      }
    }
    function fillOverride(row){
      dateInput.value=row.appointment_date;closed.checked=!row.available;
      open.value=hhmm(row.opens_at);close.value=hhmm(row.closes_at);syncOverride();
    }
    function syncOverride(){open.disabled=close.disabled=closed.checked;}
    function paintOverrides(){
      overridesList.replaceChildren();
      if(!overrides.length){overridesList.textContent="No upcoming date overrides.";return;}
      for(const row of overrides){
        const div=document.createElement("div");div.className="studio-override-row";
        const desc=document.createElement("span");
        desc.textContent=new Date(row.appointment_date+"T12:00:00Z").toLocaleDateString("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric",year:"numeric"})+" — "+(row.available?labelTime(hhmm(row.opens_at))+"–"+labelTime(hhmm(row.closes_at)):"Unavailable");
        const edit=document.createElement("button");edit.type="button";edit.className="admin-button-outline";edit.textContent="Edit";
        edit.addEventListener("click",()=>{fillOverride(row);dateInput.focus();});
        const del=document.createElement("button");del.type="button";del.className="admin-button-outline";del.textContent="Use weekly hours";
        del.addEventListener("click",async()=>{
          if(busy)return;
          setBusy(true);say("Removing date override…");
          try{const s=await adminDb();const deleted=unwrap(await s.from("studio_date_availability").delete().eq("appointment_date",row.appointment_date).select("appointment_date"));if(deleted.length!==1)throw Error("Date override was not removed.");await load("Date override removed. Weekly hours restored.");}
          catch(e){say(e.message,true);}finally{setBusy(false);}
        });
        div.append(desc,edit,del);overridesList.append(div);
      }
    }
    async function load(message="Studio availability is up to date."){
      const version=++generation;
      try{
        const s=await adminDb();
        const [w,o]=await Promise.all([
          s.from("studio_weekly_availability").select("*").order("weekday"),
          s.from("studio_date_availability").select("*").gte("appointment_date",parts(Date.now(),CENTRAL).date).order("appointment_date")
        ]);
        if(version!==generation||workspace.hidden)return;
        weekly=unwrap(w);overrides=unwrap(o);if(weekly.length!==7)throw Error("Weekly schedule is incomplete.");
        paintWeekly();paintOverrides();paintPreview();say(message);
      }catch(e){if(version===generation){say(e.message,true);if(dayPreview&&weekly.length!==7)dayPreview.textContent="Hours could not load. Open Manage weekly hours to retry.";}}
    }
    panel.addEventListener("toggle",async()=>{
      if(!panel.open||workspace.hidden||busy)return;
      setBusy(true);say("Loading studio availability…");
      try{await load();}finally{setBusy(false);}
    });
    new MutationObserver(()=>{
      if(workspace.hidden){generation++;panel.open=false;weekly=[];overrides=[];rows.replaceChildren();overridesList.replaceChildren();say("");weekPreview?.replaceChildren();if(dayPreview)dayPreview.textContent="Loading studio hours…";if(editDay)editDay.disabled=true;if(prev)prev.disabled=true;if(next)next.disabled=true;weekOffset=0;selectedDate=parts(Date.now(),CENTRAL).date;}
      else if(weekPreview&&!busy){setBusy(true);say("Loading studio availability…");void load().finally(()=>setBusy(false));}
    }).observe(workspace,{attributes:true,attributeFilter:["hidden"]});
    if(weekPreview&&!workspace.hidden&&!busy){setBusy(true);void load().finally(()=>setBusy(false));}
    closed.addEventListener("change",syncOverride);
    dateInput.addEventListener("change",()=>{
      const existing=overrides.find(r=>r.appointment_date===dateInput.value);
      if(existing)fillOverride(existing);
      else{const weekday=new Date(dateInput.value+"T12:00:00Z").getUTCDay();const rule=weekly.find(r=>r.weekday===weekday);if(rule){closed.checked=!rule.available;open.value=hhmm(rule.opens_at);close.value=hhmm(rule.closes_at);syncOverride();}}
    });
    weeklyForm.addEventListener("submit",async e=>{
      e.preventDefault();if(busy||weekly.length!==7)return;
      try{
        const values=weekly.map(row=>{
          const value=kind=>rows.querySelector('[data-day="'+row.weekday+'"][data-kind="'+kind+'"]');
          const available=value("available").checked;
          const opens_at=value("opens").value||hhmm(row.opens_at),closes_at=value("closes").value||hhmm(row.closes_at);
          if(minutes(opens_at)>=minutes(closes_at))throw Error(DAYS[row.weekday]+": closing time must be after opening time.");
          return {weekday:row.weekday,available,opens_at,closes_at};
        });
        setBusy(true);say("Saving weekly schedule…");
        const s=await adminDb();const saved=unwrap(await s.from("studio_weekly_availability").upsert(values,{onConflict:"weekday"}).select("weekday"));
        if(saved.length!==7)throw Error("Weekly schedule was not fully saved.");
        await load("Weekly availability saved. Clients will see the new times.");
      }catch(err){say(err.message,true);}finally{setBusy(false);}
    });
    dateForm.addEventListener("submit",async e=>{
      e.preventDefault();if(busy)return;
      try{
        const appointment_date=dateInput.value,available=!closed.checked,
          opens_at=open.value||"08:00",closes_at=close.value||"22:00";
        if(!appointment_date||appointment_date<dateInput.min)throw Error("Choose today or a future date.");
        if(minutes(opens_at)>=minutes(closes_at))throw Error("Closing time must be after opening time.");
        setBusy(true);say("Saving date override…");
        const s=await adminDb();unwrap(await s.from("studio_date_availability").upsert({appointment_date,available,opens_at,closes_at},{onConflict:"appointment_date"}).select("appointment_date").single());
        await load("Date availability saved. The override takes priority over weekly hours.");
      }catch(err){say(err.message,true);}finally{setBusy(false);}
    });
  }

  // Expose pure functions only for verification; UI initializes after scripts load.
  if(typeof module!=="undefined"&&module.exports){module.exports={parts,shiftDate,toEpoch,openAt,labelTime};return;}
  document.addEventListener("DOMContentLoaded",()=>{
    setupBooking();setupAdmin();
    const refs=$("bookingReferences"),summary=$("bookingReferenceSummary");
    if(refs&&summary&&!$("bookingDraftBar")){
      const update=()=>{const n=refs.files.length;summary.textContent=n? n+" image"+(n===1?"":"s")+" selected: "+Array.from(refs.files).map(f=>f.name).join(", "):"No images selected.";};
      refs.addEventListener("change",update);
      $("booking-form").addEventListener("reset",()=>queueMicrotask(update));
    }
  });
})();


