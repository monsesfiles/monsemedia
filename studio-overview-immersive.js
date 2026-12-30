/* Owner Overview motion only. No rendering, auth or soundtrack responsibilities. */
(() => {
  'use strict';
  const ws=document.getElementById('workspace'),hero=document.getElementById('studioOverview'),
    today=document.getElementById('studioAttention'),button=document.getElementById('studioOverviewMotion'),
    root=document.documentElement;
  if(!ws||!hero||!today||!button||!window.matchMedia)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const native=typeof window.CSS?.supports==='function'&&CSS.supports('animation-timeline','view()')&&CSS.supports('animation-range','entry 0% entry 100%');
  const key='monse-studio-overview-motion-off';
  let off=false,frame=0;
  try{off=localStorage.getItem(key)==='1';}catch{}
  const visible=()=>!ws.hidden&&ws.dataset.opsSection==='overview';
  const clamp=v=>Math.max(0,Math.min(1,v)),ease=v=>1-(1-clamp(v))**3;
  const props=['--studio-flower-scale','--studio-overview-heading-y','--studio-overview-today-y','--studio-overview-attention-y'];
  const clear=()=>{for(const p of props)root.style.removeProperty(p);};
  function paint(){
    frame=0;
    if(native||!visible()||off||reduced.matches){clear();return;}
    const h=hero.getBoundingClientRect(),v=window.innerHeight;
    const p=clamp(-h.top/Math.max(150,h.height*.92));
    const stage=clamp((v*.90-today.getBoundingClientRect().top)/Math.max(125,v*.34));
    const total=window.innerWidth<=650?18:30;
    root.style.setProperty(props[0],(1.21-p*.145).toFixed(4));
    [[props[1],.0,13],[props[2],.11,Math.round(total*.75)],[props[3],.22,total]].forEach(([k,offset,px])=>{
      root.style.setProperty(k,(px*(1-ease((stage-offset)/.77))).toFixed(2)+'px');
    });
  }
  function queue(){if(!frame&&!native&&visible()&&!off&&!reduced.matches)frame=requestAnimationFrame(paint);}
  function sync(){
    const active=visible(),still=off||reduced.matches;
    button.hidden=!active;
    button.disabled=reduced.matches;
    button.textContent=still?'Motion off':'Motion on';
    button.setAttribute('aria-pressed',String(!still));
    button.title=reduced.matches?'Motion is off in your device’s accessibility settings.':'Toggle Overview motion';
    root.classList.toggle('studio-overview-motion-off',active&&still);
    root.classList.toggle('studio-overview-motion-fallback',active&&!still&&!native);
    if(!active||still||native){if(frame)cancelAnimationFrame(frame);frame=0;clear();}
    else queue();
  }
  button.addEventListener('click',()=>{
    if(!visible()||reduced.matches)return;
    off=!off;try{localStorage.setItem(key,off?'1':'0');}catch{}sync();
  });
  const obs=new MutationObserver(sync);
  obs.observe(ws,{attributes:true,attributeFilter:['hidden','data-ops-section']});
  if(reduced.addEventListener)reduced.addEventListener('change',sync);else if(reduced.addListener)reduced.addListener(sync);
  if(!native){window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue,{passive:true});}
  window.addEventListener('pagehide',()=>{if(frame)cancelAnimationFrame(frame);frame=0;clear();});
  window.addEventListener('pageshow',sync);
  sync();
})();
