/* Read the silent clip's color and opacity halves using Canvas 2D; no WebGL required. */
(() => {
  "use strict";
  const box=document.getElementById("monse-logo-intro");
  const hero=document.querySelector("main .hero");
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  if(!box||!hero||!("inert" in HTMLElement.prototype))return;
  const video=box.querySelector("video"),stage=box.querySelector("canvas"),skip=box.querySelector("button");
  if(!video||!stage||!skip)return;
  const onscreen=stage.getContext("2d",{alpha:true});
  const packed=document.createElement("canvas"),layer=document.createElement("canvas");
  const scratch=packed.getContext("2d",{willReadFrequently:true}),color=layer.getContext("2d");
  if(!onscreen||!scratch||!color)return;
  const key="mm-pearl-live-intro-v2";
  const player=document.createElement("button");
  player.type="button";player.className="pearl-play-intro";player.textContent="Play intro";
  const status=document.createElement("span");
  status.className="pearl-play-status";status.setAttribute("role","status");
  const tools=document.createElement("div");tools.className="pearl-intro-tools";tools.append(player,status);
  hero.append(tools);
  // The decoder stays in the viewport rather than under a display:none ancestor.
  video.className="pearl-intro-decoder";video.tabIndex=-1;video.hidden=false;
  video.muted=true;video.defaultMuted=true;video.playsInline=true;
  video.setAttribute("muted","");video.setAttribute("playsinline","");video.setAttribute("webkit-playsinline","");
  document.body.append(video);

  let run=null,width=1,height=1,w=0,h=0,matte,mediaObject="",mediaPending=null,mediaEpoch=0;
  const eased=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  const lookup=Uint8Array.from({length:256},(_,i)=>Math.round(255*eased((i/255-.026)/.948)));
  function resize(){
    width=window.innerWidth||document.documentElement.clientWidth;
    height=window.innerHeight||document.documentElement.clientHeight;
    const d=Math.min(devicePixelRatio||1,1.65,1440/Math.max(width,height));
    stage.width=Math.round(width*d);stage.height=Math.round(height*d);
    onscreen.setTransform(stage.width/width,0,0,stage.height/height,0,0);
    if(run?.active){try{paint(run);}catch{finish(run,true);}}
  }
  function paint(a){
    const t=video.currentTime;
    if(t>=7.37||video.ended){finish(a);return false;}
    if(video.readyState<2||!video.videoHeight)return true;
    const ratio=(video.videoWidth*.5)/video.videoHeight,desired=Math.min(video.videoWidth/2,width<640?512:768);
    if(desired!==w||Math.round(desired/ratio)!==h){
      w=desired;h=Math.round(w/ratio);
      packed.width=w*2;packed.height=h;layer.width=w;layer.height=h;
      matte=color.createImageData(w,h);
      a.last=-1;
    }
    if(a.last!==t){
      scratch.drawImage(video,0,0,w*2,h);
      const raw=scratch.getImageData(0,0,w*2,h).data,out=matte.data;
      for(let row=0;row<h;row++){
        const line=row*w*8,alpha=line+4*w;
        for(let col=0;col<w*4;col+=4){
          const j=row*w*4+col,p=line+col;
          out[j]=raw[p];out[j+1]=raw[p+1];out[j+2]=raw[p+2];out[j+3]=lookup[raw[alpha+col+1]];
        }
      }
      color.putImageData(matte,0,0);a.last=t;
    }
    const zoom=1+eased((t-5.64)/1.44)*(width<height?Math.min(1.05,height/width-1):0);
    const fit=Math.min(width/w,height/h)*zoom;
    const pw=w*fit,ph=h*fit,x=(width-pw)/2,y=(height-ph)/2;
    onscreen.clearRect(0,0,width,height);
    onscreen.fillStyle="#000";onscreen.globalAlpha=1-eased((t-6.62)/.65);
    if(x>0){onscreen.fillRect(0,0,x+1,height);onscreen.fillRect(x+pw-1,0,width-x-pw+1,height);}
    if(y>0){onscreen.fillRect(0,0,width,y+1);onscreen.fillRect(0,y+ph-1,width,height-y-ph+1);}
    onscreen.globalAlpha=1;
    onscreen.drawImage(layer,x,y,pw,ph);
    return true;
  }
  function next(a){
    if(run!==a)return;
    try{
      if(!paint(a))return;
      if(video.requestVideoFrameCallback){
        a.videoFrame=true;a.frame=video.requestVideoFrameCallback(()=>next(a));
      }else{
        a.videoFrame=false;a.frame=requestAnimationFrame(()=>next(a));
      }
    }catch{finish(a,true);}
  }
  function finish(a,failed=false){
    if(run!==a||!a)return;
    run=null;clearTimeout(a.start);clearTimeout(a.guard);a.events.abort();
    if(a.videoFrame)video.cancelVideoFrameCallback?.(a.frame);
    else cancelAnimationFrame(a.frame);
    const focusInside=box.contains(document.activeElement);
    box.hidden=true;video.pause();video.removeAttribute("src");video.load();
    onscreen.clearRect(0,0,width,height);
    player.disabled=false;
    if(a.active){
      document.body.style.overflow=a.overflow;
      for(const node of a.blocked)node.inert=false;
      player.textContent="Replay intro";
      if(focusInside&&a.focus?.isConnected&&a.focus!==document.body)a.focus.focus({preventScroll:true});
      else if(focusInside&&a.manual&&!tools.hidden)player.focus({preventScroll:true});
    }
    status.textContent=failed&&a.manual?"Couldn't play. Tap to try again.":"";
    if(failed&&a.manual&&!a.active)player.focus({preventScroll:true});
  }
  function show(a){
    if(run!==a||a.active)return;
    if(reduce.matches||document.hidden||(!a.manual&&scrollY>180)){finish(a);return;}
    clearTimeout(a.start);
    try{
      resize();a.focus=document.activeElement;a.overflow=document.body.style.overflow;
      a.blocked=[...document.body.children].filter(n=>n!==box&&n!==video&&!n.inert&&!["SCRIPT","STYLE","LINK"].includes(n.tagName));
      if(!paint(a)||run!==a)return;
      a.active=true;box.hidden=false;
      a.blocked.forEach(n=>n.inert=true);document.body.style.overflow="hidden";
      skip.focus({preventScroll:true});
      try{sessionStorage.setItem(key,"1");}catch{}
      a.guard=setTimeout(()=>finish(a),8100);
      next(a);
    }catch{finish(a,true);}
  }
  function getLocalMedia(){
    if(mediaObject)return Promise.resolve(mediaObject);
    if(mediaPending)return mediaPending;
    const epoch=mediaEpoch;
    const job=(async()=>{
      // Some hosts return 200 for media range probes; a local Blob still supports seeking.
      const res=await fetch("images/monse-pearl-aperture.mp4?v=1",{credentials:"same-origin"});
      if(!res.ok||!res.headers.get("Content-Type")?.toLowerCase().startsWith("video/mp4"))throw new Error("Intro unavailable");
      const blob=await res.blob();
      if(blob.size<1024||blob.size>1250000||epoch!==mediaEpoch)throw new Error("Intro unavailable");
      mediaObject=URL.createObjectURL(blob);
      return mediaObject;
    })();
    mediaPending=job;
    job.finally(()=>{if(mediaPending===job)mediaPending=null;}).catch(()=>{});
    return job;
  }
  function playLocal(a,url){
    if(run!==a)return;
    video.src=url;
    try{video.play()?.catch(()=>finish(a,true));}catch{finish(a,true);}
  }
  function start(manual=false){
    if(reduce.matches||document.hidden)return;
    if(run)finish(run);
    const a={manual,active:false,last:-1,events:new AbortController()};
    run=a;
    const opt={signal:a.events.signal};
    status.textContent=manual?"Loading intro…":"";
    player.disabled=manual;
    a.start=setTimeout(()=>finish(a,true),manual?6500:2650);
    video.addEventListener("playing",()=>show(a),opt);
    video.addEventListener("ended",()=>finish(a),opt);
    video.addEventListener("error",()=>finish(a,true),opt);
    if(mediaObject)playLocal(a,mediaObject);
    else getLocalMedia().then(url=>playLocal(a,url),()=>finish(a,true));
  }
  skip.addEventListener("click",()=>finish(run));
  player.addEventListener("click",()=>start(true));
  addEventListener("pointerdown",e=>{if(run&&!run.active&&!run.manual&&!player.contains(e.target))finish(run);},true);
  addEventListener("scroll",()=>{if(run&&!run.active&&!run.manual&&scrollY>180)finish(run);},{passive:true});
  addEventListener("resize",resize,{passive:true});
  addEventListener("pagehide",()=>{finish(run);mediaEpoch++;mediaPending=null;if(mediaObject){URL.revokeObjectURL(mediaObject);mediaObject="";}});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)finish(run);});
  document.addEventListener("keydown",e=>{
    if(!run)return;
    if(!run.active){if(!run.manual&&e.target!==player)finish(run);return;}
    if(e.key==="Escape"){e.preventDefault();finish(run);}
    if(e.key==="Tab"){e.preventDefault();skip.focus({preventScroll:true});}
  });
  function motion(){tools.hidden=reduce.matches;if(reduce.matches)finish(run);}
  reduce.addEventListener?.("change",motion);motion();
  let seen=false;
  try{seen=sessionStorage.getItem(key)==="1";}catch{}
  if(seen)player.textContent="Replay intro";
  if(!seen&&!reduce.matches&&!navigator.connection?.saveData&&!location.hash&&scrollY<=180&&!document.hidden)start();
})();
