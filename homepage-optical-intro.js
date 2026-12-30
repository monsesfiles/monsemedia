/* Silent, homepage-only. The actual brand mark is both the 3D silhouette and particle source. */
(() => {
  const layer=document.getElementById("monse-logo-intro");
  if(!layer||location.hash||window.scrollY>32||document.hidden)return;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const tabKey="monse-homepage-optical-intro-v1";
  if(reduced.matches)return;
  try{if(sessionStorage.getItem(tabKey))return;}catch{}
  const mark=layer.querySelector("img"),canvas=layer.querySelector("canvas"),skip=layer.querySelector("button");
  const ctx=canvas?.getContext("2d");
  if(!ctx||!mark||!skip||!("inert" in HTMLElement.prototype))return;
  const clip=(n)=>Math.max(0,Math.min(1,n));
  const smooth=n=>{n=clip(n);return n*n*(3-2*n);};
  const mix=(a,b,t)=>a+(b-a)*t;
  const c=(w,h)=>{const out=document.createElement("canvas");out.width=w;out.height=h;return out;};
  // Preserve the authored outline exactly, while cropping only empty padding.
  function shape(want) {
    const w=384,h=Math.round(w*mark.naturalHeight/mark.naturalWidth);
    const source=c(w,h),pix=source.getContext("2d",{willReadFrequently:true});
    if(!pix)return null;
    pix.drawImage(mark,0,0,w,h);
    const data=pix.getImageData(0,0,w,h).data;
    const opaque=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&data[(y*w+x)*4+3]>128;
    let x0=w,y0=h,x1=0,y1=0;
    const edge=[];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      if(!opaque(x,y))continue;
      x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
      if(!opaque(x-1,y)||!opaque(x+1,y)||!opaque(x,y-1)||!opaque(x,y+1))edge.push([x,y]);
    }
    if(edge.length<20)return null;
    const wide=x1-x0+1,tall=y1-y0+1;
    const mask=c(wide,tall);
    mask.getContext("2d").drawImage(source,x0,y0,wide,tall,0,0,wide,tall);
    function tint(tones){
      const out=c(wide,tall),p=out.getContext("2d");
      const g=p.createLinearGradient(0,0,wide*.45,tall);
      tones.forEach(([at,color])=>g.addColorStop(at,color));
      p.fillStyle=g;p.fillRect(0,0,wide,tall);
      p.globalCompositeOperation="destination-in";p.drawImage(mask,0,0);
      return out;
    }
    let seed=2718281;
    const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const dust=Array.from({length:want},(_,i)=>{
      const [x,y]=edge[Math.floor(rng()*edge.length)],dx=(x-x0)/wide-.5,dy=(y-y0)/wide-.5;
      const angle=Math.atan2(dy,dx)+(rng()-.5)*1.4;
      return {x:dx,y:dy,u:Math.cos(angle),v:Math.sin(angle),dist:.11+rng()*.77,birth:.23+rng()*1.62,life:.42+rng()*.91,light:rng(),size:.32+rng()*1.3,spin:(rng()-.5)*.32,i};
    });
    return {wide,tall,mask,dust,
      face:tint([[0,"#e9f4ff"],[.19,"#8ca5cd"],[.31,"#f8fbff"],[.47,"#55739f"],[.58,"#afc7ed"],[.72,"#edf5ff"],[.88,"#7692b6"],[1,"#e5eeff"]]),
      warm:tint([[0,"#e3d2df"],[.3,"#9096c2"],[.5,"#fdf4f5"],[.82,"#90a8d5"],[1,"#d5b6c9"]]),
      bevel:tint([[0,"#91a6d0"],[.42,"#243553"],[.8,"#54709f"],[1,"#151d38"]]),
      depth:tint([[0,"#283653"],[.5,"#465d8b"],[1,"#17203b"]])};
  }

  let active=false,frame=0,limit,watch,blocked=[],focus,overflow,model,w,h,unit,begin;
  const narrow=matchMedia("(max-width: 620px)");
  const resize=()=>{
    const r=layer.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);
    const dpr=Math.min(devicePixelRatio||1,narrow.matches?1.45:1.65);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    unit=Math.min(w*(narrow.matches ? .62 : .34),h*.43,365);
  };
  function end(){
    if(!active)return;
    active=false;cancelAnimationFrame(frame);clearTimeout(limit);
    const hadIntroFocus=layer.contains(document.activeElement);
    layer.hidden=true;
    document.body.style.overflow=overflow;
    for(const el of blocked)el.inert=false;
    blocked=[];
    canvas.width=1;canvas.height=1;
    removeEventListener("resize",resize);
    document.removeEventListener("keydown",onKey);
    document.removeEventListener("visibilitychange",visibility);
    removeEventListener("pagehide",end);
    reduced.removeEventListener?.("change",motion);
    if(focus?.isConnected&&focus!==document.body)focus.focus({preventScroll:true});
    else if(hadIntroFocus){
      const hero=document.querySelector("main .hero h1");
      if(hero){hero.setAttribute("tabindex","-1");hero.focus({preventScroll:true});}
    }
  }
  const onKey=e=>{
    if(e.key==="Escape"){e.preventDefault();end();}
    else if(e.key==="Tab"){e.preventDefault();skip.focus({preventScroll:true});}
  };
  const visibility=()=>{if(document.hidden)end();};
  const motion=()=>{if(reduced.matches)end();};
  skip.addEventListener("click",end);

  function paint(ms){
    if(!active)return;
    const t=(ms-begin)/1000;
    if(t>=3.67){end();return;}
    const push=smooth((t-2.09)/1.44),rise=smooth(t/.48);
    const reveal=smooth((t-2.52)/1.02);
    const cx=w*.5,cy=h*.475;
    const scale=mix(.75,1.02,smooth(t/1.63))*Math.pow(9.8,push);
    const tilt=mix(-.41,.095,smooth(t/2.06))*(1-push),skew=mix(.12,-.043,smooth(t/2.1))*(1-push);
    const width=unit*scale,height=width*model.tall/model.wide;
    const squish=Math.cos(tilt),ax=Math.sin(tilt)*unit*.22,ay=unit*.026;
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.clearRect(0,0,w,h);
    const background=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.hypot(w,h)*.56);
    background.addColorStop(0,"#10213c");background.addColorStop(.29,"#080e20");background.addColorStop(1,"#010205");
    ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
    // The lens opening is transparent: the real homepage, not a still, comes into view.
    if(reveal>0){
      ctx.globalCompositeOperation="destination-out";
      const r=Math.max(1,Math.hypot(w,h)*reveal*.78);
      const opening=ctx.createRadialGradient(cx,cy,r*.74,cx,cy,r);
      opening.addColorStop(0,"#000");opening.addColorStop(1,"#0000");
      ctx.fillStyle=opening;ctx.fillRect(0,0,w,h);
      ctx.globalCompositeOperation="source-over";
    }
    const glint=smooth((t-.64)/.58)*(1-smooth((t-1.99)/.81));
    function ray(angle,length,alpha){
      ctx.save();ctx.translate(cx,cy-height*.13);ctx.rotate(angle);
      const g=ctx.createLinearGradient(-length,0,length,0);
      g.addColorStop(0,"#82b9ff00");g.addColorStop(.4,"#82b9ff30");g.addColorStop(.5,"#deefffd8");g.addColorStop(.62,"#90beff30");g.addColorStop(1,"#82b9ff00");
      ctx.globalAlpha=alpha;ctx.fillStyle=g;ctx.fillRect(-length,-1.1,length*2,2.2);
      ctx.globalAlpha=alpha*.28;ctx.fillRect(-length,-5,length*2,10);
      ctx.restore();
    }
    ray(-.02,w*.62,glint*.72);ray(-.57,w*.43,glint*.49);
    // Twelve tiny planes leave an edge visible during the turn instead of scaling a flat bitmap.
    if(push<.93){
      const presence=rise*(1-smooth((push-.57)/.37));
      ctx.save();
      ctx.translate(cx,cy);
      ctx.transform(squish,skew,tilt*.16,1,0,0);
      ctx.globalAlpha=presence;
      const depth=Math.round(narrow.matches?8:12);
      for(let z=depth;z>0;z--){
        const off=z/depth;
        ctx.drawImage(z===1?model.bevel:model.depth,-width/2+ax*off*scale,-height/2+ay*off*scale,width,height);
      }
      ctx.shadowColor="#88b7fa";ctx.shadowBlur=9+(glint*8);
      ctx.drawImage(model.face,-width/2,-height/2,width,height);
      ctx.shadowBlur=0;
      ctx.globalAlpha=presence*smooth((t-1.29)/.77)*.49;
      ctx.drawImage(model.warm,-width/2,-height/2,width,height);
      ctx.restore();
    }
    // Every particle starts on a sampled edge of the emblem and leaves along that edge's outward direction.
    for(const p of model.dust){
      if(t<p.birth||t>p.birth+p.life)continue;
      const life=(t-p.birth)/p.life,fade=Math.sin(Math.PI*life)*(1-reveal*.85);
      const born=smooth(p.birth/1.63),s=unit*mix(.75,1.02,born),ty=mix(-.41,.095,smooth(p.birth/2.06)),hh=s*model.tall/model.wide;
      const d=unit*p.dist*life*(1.03+push);
      const x=cx+p.x*s*Math.cos(ty)+p.y*hh*ty*.16+p.u*d+p.v*life*life*p.spin*unit;
      const y=cy+p.y*hh+p.x*s*mix(.12,-.043,smooth(p.birth/2.1))+p.v*d-p.u*life*life*p.spin*unit;
      ctx.globalAlpha=fade*(.29+p.light*.57);
      ctx.fillStyle=p.light>.86?"#ecdaed":p.light>.57?"#e3f0ff":"#81b8f6";
      const dot=p.size*(1+push*.85);
      ctx.fillRect(x,y,dot*(p.light>.92?2.15:1),dot);
    }
    ctx.globalAlpha=1;
    frame=requestAnimationFrame(paint);
  }
  function start(){
    clearTimeout(watch);
    if(active||reduced.matches||document.hidden||window.scrollY>32||!mark.naturalWidth)return;
    try{model=shape(narrow.matches?270:520);}catch{return;}
    if(!model)return;
    limit=setTimeout(end,4100);
    focus=document.activeElement;
    overflow=document.body.style.overflow;
    blocked=[...document.body.children].filter(el=>el!==layer&&!el.inert&&!["SCRIPT","STYLE","LINK"].includes(el.tagName));
    active=true;
    try{
      blocked.forEach(el=>el.inert=true);
      document.body.style.overflow="hidden";
      layer.hidden=false;
      resize();
      skip.focus({preventScroll:true});
      try{sessionStorage.setItem(tabKey,"1");}catch{}
      addEventListener("resize",resize);
      addEventListener("pagehide",end,{once:true});
      document.addEventListener("keydown",onKey);
      document.addEventListener("visibilitychange",visibility);
      reduced.addEventListener?.("change",motion);
      begin=performance.now();
      paint(begin);
    }catch{end();}
  }
  if(mark.complete)start();
  else {
    watch=setTimeout(()=>mark.removeEventListener("load",start),1200);
    mark.addEventListener("load",start,{once:true});
  }
})();
