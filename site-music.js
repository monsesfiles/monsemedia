/* One audio element stays alive while public pages navigate in a same-origin frame. */
(()=>{"use strict";
 const start=()=>{
  const origin=location.origin, base=new URL(".",location.href), names=new Set(["","index","about","portfolio","services","contact","webdesign"]);
  const publicPage=url=>{try{const u=new URL(url,location.href);return u.origin===origin&&u.pathname.startsWith(base.pathname)&&names.has(u.pathname.slice(base.pathname.length).replace(/\.html$/,"").replace(/\/$/,""));}catch{return false;}};
  const existing=document.getElementById("music-toggle");
  let parentShell=null;try{if(parent!==window&&parent.MonseMusicShell&&parent.location.origin===origin)parentShell=parent.MonseMusicShell;}catch{}
  function clickTarget(e){if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return null;const a=e.target.closest?.("a[href]");if(!a||a.hasAttribute("download")||(a.target&&a.target!=="_self"))return null;return a;}
  if(parentShell){if(existing)existing.style.display="none";const oldAudio=document.getElementById("background-music");if(oldAudio)oldAudio.pause();
   document.addEventListener("click",e=>{const a=clickTarget(e);if(!a)return;const u=new URL(a.href,location.href);if(u.protocol!=="http:"&&u.protocol!=="https:")return;if(u.pathname===location.pathname&&u.search===location.search&&u.hash)return;e.preventDefault();if(publicPage(u.href))parentShell.navigate(u.href);else parent.location.href=u.href;});
   return;
  }
  const audio=document.getElementById("background-music")||document.createElement("audio");if(!audio.id){audio.id="background-music";audio.src=new URL("audio/monse-music.mp3",base).href;document.body.append(audio);}audio.loop=true;audio.preload="none";audio.volume=.4;
  const button=existing||document.createElement("button");if(!existing){button.id="music-toggle";button.type="button";document.body.append(button);}
  button.style.zIndex="2147483647";if(!existing){Object.assign(button.style,{position:"fixed",bottom:"24px",right:"24px",background:"#410c1e",color:"#f5e9e9",border:"1px solid #d2aab4",padding:"14px 22px",font:"11px Raleway, sans-serif",letterSpacing:"2px",cursor:"pointer"});}
  for(const [k,v] of Object.entries({background:"transparent",border:"none",boxShadow:"none",color:"#fff",padding:"10px",width:"44px",height:"44px",minWidth:"44px",display:"grid",placeItems:"center",borderRadius:"0"}))button.style.setProperty(k.replace(/[A-Z]/g,m=>"-"+m.toLowerCase()),v,"important");
  let frame=null,active=false;
  if(matchMedia("(max-width:760px)").matches){for(const [k,v] of Object.entries({"border-radius":"50%","background":"rgba(10,10,10,.55)","backdrop-filter":"blur(8px)","border":"1px solid rgba(255,255,255,.2)"}))button.style.setProperty(k,v,"important");}
  const update=()=>{button.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/>'+(audio.paused?'<path d="m16 9 5 6m0-6-5 6"/>':'<path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>')+'</svg>';button.setAttribute("aria-pressed",String(!audio.paused));button.setAttribute("aria-label",audio.paused?"Turn background music on":"Turn background music off");};
  button.addEventListener("click",async()=>{try{if(audio.paused){await audio.play();active=true;}else audio.pause();}catch(err){console.warn("Music playback unavailable",err);}update();});audio.addEventListener("play",update);audio.addEventListener("pause",update);update();
  function display(url,push=true){const u=new URL(url,location.href);if(!publicPage(u.href)){location.href=u.href;return;}if(push&&u.href!==location.href)history.pushState({monseMusic:true},"",u.href);
   if(!frame){frame=document.createElement("iframe");frame.title="Monse Media page";frame.setAttribute("allow","autoplay");Object.assign(frame.style,{position:"fixed",inset:"0",width:"100%",height:"100%",border:"0",background:"#000",zIndex:"2147483646",display:"block"});frame.src=u.href;document.body.append(frame);for(const node of [...document.body.children])if(node!==frame&&node!==button&&node!==audio&&!["SCRIPT","STYLE","LINK"].includes(node.tagName)){node.inert=true;node.style.display="none";}document.body.style.overflow="hidden";frame.addEventListener("load",()=>{try{const child=frame.contentWindow;if(!publicPage(child.location.href)){location.href=child.location.href;return;}document.title=child.document.title;frame.focus();}catch{}});}
   else frame.contentWindow.location.replace(u.href);
  }
  window.MonseMusicShell={navigate:url=>display(url)};
  document.addEventListener("click",e=>{if(!active)return;const a=clickTarget(e);if(!a||!publicPage(a.href))return;const u=new URL(a.href);if(u.pathname===location.pathname&&u.search===location.search&&u.hash)return;e.preventDefault();display(u.href);});
  window.addEventListener("popstate",()=>{if(frame&&publicPage(location.href))display(location.href,false);});
 };
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();