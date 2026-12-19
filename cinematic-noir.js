/* Private studio interface behavior. Only the sidebar preference is stored. */
document.addEventListener("DOMContentLoaded",()=>{
 const body=document.body,collapse=document.querySelector("[data-noir-collapse]");
 const apply=value=>{body.classList.toggle("noir-side-collapsed",value);if(collapse){collapse.setAttribute("aria-expanded",String(!value));collapse.setAttribute("aria-label",value?"Expand sidebar":"Collapse sidebar");}for(const link of document.querySelectorAll(".noir-sidebar a")){const label=link.querySelector("span")?.textContent?.trim();if(label)link.setAttribute("aria-label",label);}};
 if(collapse){let collapsed=false;try{collapsed=localStorage.getItem("monseSidebarCollapsed")==="1";}catch{}apply(collapsed);collapse.addEventListener("click",()=>{const next=!body.classList.contains("noir-side-collapsed");apply(next);try{localStorage.setItem("monseSidebarCollapsed",next?"1":"0");}catch{}});}
 const nav=[...document.querySelectorAll("[data-noir-hash]")];
 function active(){const hash=location.hash||nav[0]?.getAttribute("href");for(const a of nav){if(a.getAttribute("href")===hash)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}}
 if(nav.length){window.addEventListener("hashchange",active);active();}
 for(const a of document.querySelectorAll("[data-open-hours]"))a.addEventListener("click",()=>{const p=document.getElementById("studioAvailability");if(p)p.open=true;});
 const videos=document.querySelectorAll(".noir-client-video,.noir-portal-hero .client-flower-video"),reduced=matchMedia("(prefers-reduced-motion: reduce)");
 function motion(){for(const v of videos){if(document.hidden||reduced.matches||v.closest("[hidden]"))v.pause();else{v.muted=true;v.play().catch(()=>{});}}}
 document.addEventListener("visibilitychange",motion);reduced.addEventListener?.("change",motion);
 const workspace=document.getElementById("dashboardWorkspace");if(workspace)new MutationObserver(motion).observe(workspace,{attributes:true,attributeFilter:["hidden"]});motion();
});

// Render a live clock only on pages that contain a clock face.
document.addEventListener("DOMContentLoaded",()=>{
 const clocks=Array.from(document.querySelectorAll("[data-noir-clock]")).map(el=>{
  const zone=el.dataset.noirClock, options=zone==="local"?{}:{timeZone:zone};
  return {el,time:el.querySelector("[data-clock-time]"),period:el.querySelector("[data-clock-period]"),date:el.querySelector("[data-clock-date]"),timeFormatter:new Intl.DateTimeFormat("en-US",{...options,hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:true}),dateFormatter:new Intl.DateTimeFormat("en-US",{...options,weekday:"short",month:"short",day:"numeric"})};
 });
 if(!clocks.length)return;
 function update(){
  const now=new Date();
  for(const c of clocks){
   const parts=c.timeFormatter.formatToParts(now),get=kind=>parts.find(p=>p.type===kind)?.value||"";
   c.time.textContent=[get("hour"),get("minute"),get("second")].join(":");c.time.dateTime=now.toISOString();
   c.period.textContent=get("dayPeriod");c.date.textContent=c.dateFormatter.format(now);
  }
 }
 let timer=0;function resume(){clearInterval(timer);update();if(!document.hidden)timer=setInterval(update,1000);}
 document.addEventListener("visibilitychange",resume);window.addEventListener("pageshow",resume);resume();
});
