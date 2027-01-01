(() => {
 "use strict";
 const video=document.getElementById("clientSilkVideo"), panel=document.getElementById("clientAccountAccess");
 if(!video||!panel)return;
 const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
 const saveData=navigator.connection?.saveData===true;
 let pending=false,failed=false;
 const eligible=()=>!panel.hidden&&!panel.classList.contains("hidden")&&!reduced.matches&&!document.hidden&&!saveData;
 function sync(){
  if(!eligible()){
   if(!video.paused)video.pause();
   return;
  }
  if(pending||failed||!video.paused)return;
  if(!video.getAttribute("src")){
   video.muted=true;
   video.defaultMuted=true;
   video.playsInline=true;
   video.src=video.dataset.src;
  }
  pending=true;
  void video.play().catch(()=>{/* If autoplay is unavailable, keep the still background. */}).finally(()=>{
   pending=false;
   if(!eligible())video.pause();
  });
 }
 video.addEventListener("playing",()=>{if(!eligible())video.pause();});
 video.addEventListener("error",()=>{failed=true;video.hidden=true;});
 document.addEventListener("visibilitychange",sync);
 window.addEventListener("pagehide",()=>video.pause());
 window.addEventListener("pageshow",sync);
 reduced.addEventListener?.("change",sync);
 new MutationObserver(sync).observe(panel,{attributes:true,attributeFilter:["hidden","class"]});
 sync();
})();
