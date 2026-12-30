/* Read the silent clip's color and opacity halves using Canvas 2D; no WebGL required. */
(() => {
  "use strict";
  const boot=window.monsePearlBoot;
  const box=document.getElementById("monse-logo-intro");
  const hero=document.querySelector("main .hero");
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  if(!box||!hero||!("inert" in HTMLElement.prototype)){boot?.finish(false);return;}
  const video=box.querySelector("video"),stage=box.querySelector("canvas"),skip=box.querySelector("button");
  if(!video||!stage||!skip){boot?.finish(false);return;}
  const onscreen=stage.getContext("2d",{alpha:true});
  const packed=document.createElement("canvas"),layer=document.createElement("canvas");
  const scratch=packed.getContext("2d",{willReadFrequently:true}),color=layer.getContext("2d");
  if(!onscreen||!scratch||!color){boot?.finish(false);return;}
  const key="mm-pearl-live-intro-v7";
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
  const imageBytes=new Map();
  const storyboardBytes=new Map();
  const smallPortrait=matchMedia("(max-width: 640px) and (orientation: portrait)");
  const root=document.documentElement;
  const littleEndian=new Uint8Array(new Uint32Array([1]).buffer)[0]===1;
  let chrome=null;
  function darkenChrome(){
    chrome=document.createElement("meta");chrome.name="theme-color";chrome.content="#000000";
    // Safari uses the first matching theme-color definition.
    document.head.prepend(chrome);
  }
  const eased=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  const lookup=Uint8Array.from({length:256},(_,i)=>Math.round(255*eased((i/255-.026)/.948)));
  function resize(){
    width=window.innerWidth||document.documentElement.clientWidth;
    height=window.innerHeight||document.documentElement.clientHeight;
    const d=Math.min(devicePixelRatio||1,smallPortrait.matches?2.35:1.65,2050/Math.max(width,height));
    stage.width=Math.round(width*d);stage.height=Math.round(height*d);
    onscreen.setTransform(stage.width/width,0,0,stage.height/height,0,0);
    if(run?.active){try{if(run.mode==="sprites"){if(run.drawn>=0)drawSprite(run,run.drawn);}else if(run.mode==="video")paint(run);}catch{finish(run,true);}}
  }
  function paint(a){
    const t=video.currentTime;
    if(video.ended){finish(a);return false;}
    if(video.readyState<2||!video.videoHeight)return true;
    const ratio=(video.videoWidth*.5)/video.videoHeight,desired=Math.min(video.videoWidth/2,width<640?(ratio<1?612:644):768);
    if(a.active)root.classList.toggle("pearl-intro-opening",t>=5.18);
    if(desired!==w||Math.round(desired/ratio)!==h){
      w=desired;h=Math.round(w/ratio);
      packed.width=w*2;packed.height=h;layer.width=w;layer.height=h;
      matte=color.createImageData(w,h);
      a.last=-1;
    }
    if(a.last!==t){
      scratch.drawImage(video,0,0,w*2,h);
      const raw=scratch.getImageData(0,0,w*2,h).data,out=matte.data;
      if(littleEndian){
        const input=new Uint32Array(raw.buffer),result=new Uint32Array(out.buffer);
        for(let row=0;row<h;row++){
          const start=row*w*2,alpha=start+w,at=row*w;
          for(let col=0;col<w;col++)result[at+col]=(input[start+col]&0xffffff)|(lookup[(input[alpha+col]>>>8)&255]<<24);
        }
      }else{
        for(let row=0;row<h;row++){
          const line=row*w*8,alpha=line+4*w;
          for(let col=0;col<w*4;col+=4){
            const j=row*w*4+col,p=line+col;
            out[j]=raw[p];out[j+1]=raw[p+1];out[j+2]=raw[p+2];out[j+3]=lookup[raw[alpha+col+1]];
          }
        }
      }
      color.putImageData(matte,0,0);a.last=t;
    }
    const zoom=1+eased((t-5.64)/1.44)*(ratio>1&&width<height?Math.min(1.05,height/width-1):0);
    const fit=Math.min(width/w,height/h)*zoom;
    const pw=w*fit,ph=h*fit,x=(width-pw)/2,y=(height-ph)/2;
    onscreen.clearRect(0,0,width,height);
    onscreen.fillStyle="#000";onscreen.globalAlpha=1-eased((t-6.62)/.65);
    if(x>0){onscreen.fillRect(0,0,x+1,height);onscreen.fillRect(x+pw-1,0,width-x-pw+1,height);}
    if(y>0){onscreen.fillRect(0,0,width,y+1);onscreen.fillRect(0,y+ph-1,width,height-y-ph+1);}
    onscreen.globalAlpha=1;
    onscreen.imageSmoothingQuality="high";onscreen.drawImage(layer,x,y,pw,ph);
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
    run=null;clearTimeout(a.start);clearTimeout(a.guard);clearTimeout(a.reveal);a.events.abort();
    if(a.sheets)for(const rec of a.sheets.values())URL.revokeObjectURL(rec.url);
    if(a.videoFrame)video.cancelVideoFrameCallback?.(a.frame);
    else cancelAnimationFrame(a.frame);
    const focusInside=box.contains(document.activeElement);
    box.hidden=true;box.classList.remove("pearl-image-playback","pearl-storyboard-playback");
    if(a.still){a.still.removeAttribute("src");a.still.remove();}
    if(a.stillURL)URL.revokeObjectURL(a.stillURL);
    boot?.finish(false);
    root.classList.remove("pearl-has-intro","pearl-intro-opening");chrome?.remove();chrome=null;
    video.pause();video.removeAttribute("src");video.load();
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
      if(a.mode==="video"){
        resize();
        if(!paint(a)||run!==a)return;
      }else if(a.mode==="sprites"){
        resize();drawSprite(a,0);a.drawn=0;
        box.classList.add("pearl-storyboard-playback");
      }else{
        box.classList.add("pearl-image-playback");
      }
      a.focus=document.activeElement;a.overflow=document.body.style.overflow;
      a.blocked=[...document.body.children].filter(n=>n!==box&&n!==video&&!n.inert&&!["SCRIPT","STYLE","LINK"].includes(n.tagName));
      a.active=true;darkenChrome();root.classList.add("pearl-has-intro");box.hidden=false;
      boot?.finish(true);
      a.blocked.forEach(n=>n.inert=true);
      if(a.mode==="video"||a.desktop)document.body.style.overflow="hidden";
      skip.focus({preventScroll:true});
      try{sessionStorage.setItem(key,"1");}catch{}
      if(a.mode==="video"){
        // Allow the decoder to finish the actual clip; only abort a stalled clock.
        let lastTime=video.currentTime,lastAdvance=performance.now();
        const watch=()=>{if(run!==a)return;if(video.currentTime>lastTime+.01){lastTime=video.currentTime;lastAdvance=performance.now();}if(performance.now()-lastAdvance>8000){finish(a,true);return;}a.guard=setTimeout(watch,500);};
        a.guard=setTimeout(watch,500);
        next(a);
      }else if(a.mode==="sprites"){
        a.cursor=1;a.nextAt=performance.now()+1000/a.story.fps;
        if(!a.desktop)a.guard=setTimeout(()=>finish(a),12500);
        a.frame=requestAnimationFrame(now=>spriteStep(a,now));
      }else{
        // The browser composites the animated image and its alpha directly.
        // Only reveal the page when the artwork's traced gap begins opening.
        a.reveal=setTimeout(()=>{if(run===a)root.classList.add("pearl-intro-opening");},5100);
        // The encoded animation is 7.416 s; leave room for the first paint and the last frame.
        a.guard=setTimeout(()=>finish(a),7890);
      }
    }catch{finish(a,true);}
  }
  async function parseStoryboard(blob,desktop) {
    if(!blob||blob.size<1024||blob.size>3400000)throw new Error("Intro frames unavailable");
    const buf=await blob.arrayBuffer(),d=new DataView(buf);
    if(d.getUint32(0,false)!==0x4d4d4631)throw new Error("Invalid frame header");
    const [w,h,cols,rows,fps,count,tiles,reveal]=Array.from({length:8},(_,i)=>d.getUint16(4+i*2,true));
    const layoutOk=desktop
      ? w===768&&h===432&&fps===24&&count===175&&tiles===15&&reveal===124
      : w>=100&&w<=1000&&h>=100&&h<=1800&&fps===18&&count===134&&tiles===12&&reveal<count;
    if(!layoutOk||cols!==3||rows!==4)
      throw new Error("Invalid intro layout");
    const parts=[];
    let pos=20;
    for(let i=0;i<tiles;i++){
      const size=d.getUint32(pos,true);pos+=4;
      if(size<200||pos+size>blob.size)throw new Error("Incomplete intro frame");
      parts.push(blob.slice(pos,pos+size,"image/webp"));pos+=size;
    }
    if(pos!==blob.size)throw new Error("Frame pack mismatch");
    return {w,h,cols,rows,fps,count,reveal,parts,per:cols*rows};
  }
  function loadSheet(a,i){
    if(run!==a||i>=a.story.parts.length)return null;
    if(a.sheets.has(i))return a.sheets.get(i);
    const img=new Image(),rec={img,url:URL.createObjectURL(a.story.parts[i]),ready:false,failed:false};
    a.sheets.set(i,rec);
    rec.promise=new Promise(resolve=>{
      img.onload=()=>{
        if(img.naturalWidth!==a.story.w*a.story.cols||img.naturalHeight!==a.story.h*a.story.rows){
          rec.failed=true;resolve(false);return;
        }
        rec.ready=true;resolve(true);
      };
      img.onerror=()=>{rec.failed=true;resolve(false);};
      img.src=rec.url;
    });
    return rec;
  }
  function drawSprite(a,idx){
    const {w,h,cols,per,reveal}=a.story;
    const rec=a.sheets.get(Math.floor(idx/per));
    if(!rec?.ready)return false;
    const tile=idx%per;
    const scale=a.desktop?Math.min(width/w,height/h):Math.max(width/w,height/h);
    const dw=w*scale,dh=h*scale,x=(width-dw)/2,y=(height-dh)*(a.desktop ? .5 : .48);
    onscreen.clearRect(0,0,width,height);
    if(a.desktop){
      // Preserve the wide composition and fade its black margins with the reveal.
      onscreen.fillStyle="#000";onscreen.globalAlpha=1-eased((idx/a.story.fps-6.62)/.65);
      if(x>0){onscreen.fillRect(0,0,x+1,height);onscreen.fillRect(x+dw-1,0,width-x-dw+1,height);}
      if(y>0){onscreen.fillRect(0,0,width,y+1);onscreen.fillRect(0,y+dh-1,width,height-y-dh+1);}
      onscreen.globalAlpha=1;
    }
    onscreen.imageSmoothingQuality="high";
    onscreen.drawImage(rec.img,(tile%cols)*w,Math.floor(tile/cols)*h,w,h,x,y,dw,dh);
    root.classList.toggle("pearl-intro-opening",idx>=reveal);
    box.dataset.introFrame=String(idx);
    return true;
  }
  function spriteStep(a,now){
    if(run!==a)return;
    if(now>=a.nextAt){
      if(a.cursor>=a.story.count){finish(a);return;}
      const n=Math.floor(a.cursor/a.story.per);
      const current=loadSheet(a,n);
      loadSheet(a,n+1);loadSheet(a,n+2);
      if(current?.failed){finish(a,true);return;}
      if(drawSprite(a,a.cursor)){
        a.drawn=a.cursor++;a.waited=0;
        a.nextAt=Math.max(a.nextAt+1000/a.story.fps,now+17);
        if(a.cursor===a.story.count)a.nextAt=Math.max(a.nextAt,now+(a.desktop?166:150));
        for(const [i,rec] of a.sheets)if(i<n){URL.revokeObjectURL(rec.url);a.sheets.delete(i);}
      }else{
        a.waited ||= now;
        if(now-a.waited>1800){finish(a,true);return;}
      }
    }
    a.frame=requestAnimationFrame(t=>spriteStep(a,t));
  }
  async function startStoryboard(a,desktop=false){
    a.mode="sprites";a.desktop=desktop;
    a.portrait=!desktop;a.sheets=new Map();a.drawn=-1;
    const path=desktop?"images/monse-pearl-desktop-frames.bin?v=1":"images/monse-pearl-mobile-frames.bin?v=1";
    const recover=()=>{
      if(run!==a||a.mode!=="sprites")return;
      if(desktop&&!a.active){
        for(const rec of a.sheets.values())URL.revokeObjectURL(rec.url);
        a.sheets=null;
        tryAnimation(a);
      }else finish(a,true);
    };
    a.start=setTimeout(recover,a.manual?6300:(desktop?4600:3100));
    try{
      if(!storyboardBytes.has(path)){
        let data=await (!a.manual&&boot?.framePath===path?boot.frames:null);
        if(run!==a||a.mode!=="sprites")return;
        if(!data){
          const res=await fetch(path,{signal:a.events.signal,credentials:"same-origin"});
          if(!res.ok)throw new Error("Intro unavailable");
          data=await res.blob();
        }
        const decoded=await parseStoryboard(data,desktop);
        storyboardBytes.set(path,decoded);
      }
      if(run!==a||a.mode!=="sprites")return;
      a.story=storyboardBytes.get(path);
      const first=loadSheet(a,0),second=loadSheet(a,1);
      loadSheet(a,2);
      const results=await Promise.all([first.promise,second.promise]);
      if(run===a&&a.mode==="sprites"){if(results.every(Boolean))show(a);else recover();}
    }catch{recover();}
  }
  function tryAnimation(a){
    if(run!==a||a.triedImage)return;
    if(a.active||reduce.matches||document.hidden){finish(a,true);return;}
    a.triedImage=true;a.mode="image";a.portrait=smallPortrait.matches;
    clearTimeout(a.start);
    const still=new Image();
    still.alt="";still.className="pearl-intro-fallback";still.setAttribute("aria-hidden","true");still.draggable=false;
    a.still=still;box.prepend(still);
    a.start=setTimeout(()=>finish(a,true),a.manual?6500:4100);
    still.addEventListener("load",()=>{if(a.mode==="image")show(a);},{once:true,signal:a.events.signal});
    still.addEventListener("error",()=>{if(a.mode==="image")videoFallback(a);},{once:true,signal:a.events.signal});
    const name=a.portrait?"monse-pearl-gap.webp":"monse-pearl-gap-wide.webp";
    (async()=>{
      // In Safari a streaming/cached animation can advance while not yet visible.
      // Give each attempt its own URL only once the complete animation is buffered.
      let blob=imageBytes.get(name);
      if(!blob){
        const res=await fetch("images/"+name+"?v=1",{credentials:"same-origin",signal:a.events.signal});
        if(!res.ok||!res.headers.get("Content-Type")?.toLowerCase().startsWith("image/webp"))throw new Error("Intro unavailable");
        blob=await res.blob();
        if(blob.size<1024||blob.size>3000000)throw new Error("Intro unavailable");
        imageBytes.set(name,blob);
      }
      if(run!==a||a.mode!=="image")return;
      a.stillURL=URL.createObjectURL(blob);
      still.src=a.stillURL;
    })().catch(()=>{if(run===a&&a.mode==="image")videoFallback(a);});
  }
  function videoFallback(a){
    if(run!==a||a.active||a.triedVideo||reduce.matches||document.hidden){finish(a,true);return;}
    a.triedVideo=true;a.mode="video";
    clearTimeout(a.start);
    if(a.still){a.still.removeAttribute("src");a.still.remove();a.still=null;}
    if(a.stillURL){URL.revokeObjectURL(a.stillURL);a.stillURL="";}
    const opt={signal:a.events.signal};
    a.start=setTimeout(()=>finish(a,true),matchMedia("(min-width: 901px)").matches?12000:(a.manual?5500:2400));
    video.addEventListener("playing",()=>{if(a.mode==="video")show(a);},opt);
    video.addEventListener("ended",()=>{if(a.mode==="video")finish(a);},opt);
    video.addEventListener("error",()=>finish(a,true),opt);
    if(mediaObject)playLocal(a,mediaObject);
    else getLocalMedia().then(url=>playLocal(a,url),()=>finish(a,true));
  }
  function getLocalMedia(){
    if(mediaObject)return Promise.resolve(mediaObject);
    if(mediaPending)return mediaPending;
    const epoch=mediaEpoch;
    const job=(async()=>{
      // Some hosts return 200 for media range probes; a local Blob still supports seeking.
      const pull=async name=>{
        const res=await fetch("images/"+name+"?v=1",{credentials:"same-origin"});
        if(!res.ok||!res.headers.get("Content-Type")?.toLowerCase().startsWith("video/mp4"))throw new Error("Intro unavailable");
        const blob=await res.blob();
        if(blob.size<1024||blob.size>3000000)throw new Error("Intro unavailable");
        return blob;
      };
      const landscape="monse-pearl-aperture.mp4";
      const blob=smallPortrait.matches?await pull("monse-pearl-aperture-portrait.mp4").catch(()=>pull(landscape)):await pull(landscape);
      if(epoch!==mediaEpoch)throw new Error("Intro unavailable");
      mediaObject=URL.createObjectURL(blob);
      return mediaObject;
    })();
    mediaPending=job;
    job.finally(()=>{if(mediaPending===job)mediaPending=null;}).catch(()=>{});
    return job;
  }
  function playLocal(a,url){
    if(run!==a||a.mode!=="video")return;
    video.src=url;
    try{video.play()?.catch(()=>finish(a,true));}catch{finish(a,true);}
  }
  box.addEventListener("touchmove",event=>{if(run?.active)event.preventDefault();},{passive:false});
  function start(manual=false){
    if(reduce.matches||document.hidden)return;
    if(run)finish(run);
    const a={manual,active:false,mode:"video",last:-1,events:new AbortController()};
    run=a;
    if(smallPortrait.matches)startStoryboard(a);
    else if(matchMedia("(min-width: 901px)").matches)startStoryboard(a,true);
    else tryAnimation(a);
  }
  skip.addEventListener("click",()=>finish(run));
  addEventListener("monse-pearl-boot-cancel",()=>{if(run&&!run.active&&!run.manual)finish(run);});
  player.addEventListener("click",()=>start(true));
  addEventListener("pointerdown",e=>{if(run&&!run.active&&!run.manual&&e.target?.id!=="pearl-boot-skip"&&!player.contains(e.target))finish(run);},true);
  addEventListener("scroll",()=>{if(run&&!run.active&&!run.manual&&scrollY>180)finish(run);},{passive:true});
  addEventListener("resize",()=>{if(run?.mode==="image"||run?.mode==="sprites"){if(smallPortrait.matches!==run.portrait)finish(run);else if(run.desktop&&run.mode==="sprites")resize();return;}resize();},{passive:true});
  addEventListener("pagehide",()=>{finish(run);mediaEpoch++;mediaPending=null;if(mediaObject){URL.revokeObjectURL(mediaObject);mediaObject="";}});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)finish(run);});
  document.addEventListener("keydown",e=>{
    if(!run)return;
    if(!run.active){
      if(boot?.active&&e.key==="Tab"){e.preventDefault();document.getElementById("pearl-boot-skip")?.focus({preventScroll:true});return;}
      if(!run.manual&&e.target!==player&&e.target?.id!=="pearl-boot-skip")finish(run);return;
    }
    if(e.key==="Escape"){e.preventDefault();finish(run);}
    if(e.key==="Tab"){e.preventDefault();skip.focus({preventScroll:true});}
  });
  function motion(){tools.hidden=reduce.matches;if(reduce.matches)finish(run);}
  reduce.addEventListener?.("change",motion);motion();
  let seen=false;
  try{seen=sessionStorage.getItem(key)==="1";}catch{}
  if(seen)player.textContent="Replay intro";
  const navigation=performance.getEntriesByType?.("navigation")?.[0]?.type;
  if(!seen&&!window.monsePearlSkipAuto&&navigation!=="back_forward"&&!reduce.matches&&!navigator.connection?.saveData&&!location.hash&&scrollY<=180&&!document.hidden&&!boot?.cancelled)start();
  else boot?.finish(false);
})();
