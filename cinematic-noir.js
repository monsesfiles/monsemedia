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
