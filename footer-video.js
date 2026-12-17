document.addEventListener("DOMContentLoaded",()=>{
 const motion=matchMedia("(prefers-reduced-motion: reduce)");
 for(const v of document.querySelectorAll("video.footer-video")){
  v.muted=true;v.defaultMuted=true;v.loop=true;v.playsInline=true;v.controls=false;
  v.setAttribute("playsinline","");v.setAttribute("webkit-playsinline","");
  v.setAttribute("disablepictureinpicture","");v.setAttribute("disableremoteplayback","");
  v.removeAttribute("controls");
  let inView=false;
  const reveal=()=>{if(!v.paused&&!motion.matches)v.classList.add("is-playing");};
  const conceal=()=>v.classList.remove("is-playing");
  const play=()=>{if(document.hidden||motion.matches)return;if(!v.paused){reveal();return;}const p=v.play();if(p&&p.catch)p.catch(conceal);};
  v.addEventListener("playing",reveal);v.addEventListener("pause",conceal);v.addEventListener("error",conceal);
  v.addEventListener("canplay",()=>{if(inView)play();});
  if("IntersectionObserver" in window){new IntersectionObserver(entries=>{inView=entries.some(e=>e.isIntersecting);if(inView)play();},{rootMargin:"120px"}).observe(v.closest(".site-footer")||v);}
  else {inView=true;play();}
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&inView)play();});
  document.addEventListener("touchend",()=>{if(inView&&!motion.matches)play();},{passive:true});
  document.addEventListener("pointerdown",()=>{if(inView&&!motion.matches)play();},{passive:true});
  motion.addEventListener?.("change",()=>{if(motion.matches){v.pause();conceal();}else if(inView)play();});
  if(motion.matches){v.autoplay=false;v.removeAttribute("autoplay");v.pause();}else if(!v.paused)reveal();
 }
});