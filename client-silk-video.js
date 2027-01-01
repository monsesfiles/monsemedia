(() => {
 "use strict";
 const video=document.getElementById("clientSilkVideo"), button=document.getElementById("clientSilkMotion");
 const panel=document.getElementById("clientAccountAccess");
 if(!video||!button||!panel)return;
 const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
 const saveData=navigator.connection?.saveData===true;
 let pausedByUser=false, manual=false, pending=false,failed=false;
 const showing=()=>!panel.hidden&&!panel.classList.contains("hidden");
 const eligible=()=>showing()&&!reduced.matches&&!document.hidden;
 function label(){
  const playing=!video.paused;
  const spanish=document.documentElement.lang.toLowerCase().startsWith("es");
  const text=spanish?(playing?"Pausar video de fondo":"Reproducir video de fondo"):(playing?"Pause background video":"Play background video");
  button.setAttribute("aria-label",text);
  button.title=text;
  button.firstElementChild.textContent=playing?"Ⅱ":"▶";
 }
 function sync(){
  button.hidden=!showing()||reduced.matches||failed;
  if(!eligible()||pausedByUser||(saveData&&!manual)){
   if(!video.paused)video.pause();
   label();return;
  }
  if(pending||failed||!video.paused)return;
  if(!video.getAttribute("src")){
   video.muted=true;
   video.defaultMuted=true;
   video.playsInline=true;
   video.src=video.dataset.src;
  }
  pending=true;
  void video.play().catch(()=>{/* Keep the still and let the Play button retry. */}).finally(()=>{
   pending=false;
   if(!eligible()||pausedByUser)video.pause();
   label();
  });
 }
 video.addEventListener("playing",()=>{if(!eligible()||pausedByUser)video.pause();label();});
 video.addEventListener("pause",label);
 video.addEventListener("error",()=>{failed=true;video.hidden=true;button.hidden=true;});
 button.addEventListener("click",()=>{
  if(!eligible()||failed)return;
  manual=true;
  pausedByUser=!video.paused;
  sync();
 });
 document.addEventListener("visibilitychange",sync);
 window.addEventListener("pagehide",()=>video.pause());
 window.addEventListener("pageshow",sync);
 reduced.addEventListener?.("change",sync);
 new MutationObserver(sync).observe(panel,{attributes:true,attributeFilter:["hidden","class"]});
 new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 sync();
})();
