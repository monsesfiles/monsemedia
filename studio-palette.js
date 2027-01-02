(() => {
  "use strict";
  const $=id=>document.getElementById(id),rand=(min,max)=>min+Math.random()*(max-min);
  const seed=["#21131B","#79354B","#C87889","#E3B1AF","#F3E8D7"];
  let colors=seed.slice(),locks=[false,false,false,false,false];
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
  function hex(h,s,l){
    h=((h%360)+360)%360;s=clamp(s,0,100)/100;l=clamp(l,0,100)/100;
    const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h/60%2-1)),m=l-c/2;
    const v=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
    return "#"+v.map(n=>Math.round((n+m)*255).toString(16).padStart(2,"0")).join("").toUpperCase();
  }
  function hue(color){
    const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    if(!d)return rand(0,360);
    return ((max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360;
  }
  function generate(){
    if(locks.every(Boolean)){$("paletteStatus").textContent="Unlock a color to generate a new combination.";return;}
    const choice=$("harmony").value;
    const harmonies={
      analogous:[-24,-8,9,25,38],
      complementary:[0,8,177,188,0],
      "split-complementary":[0,150,210,150,0],
      triadic:[0,118,237,118,0],
      tetradic:[0,60,180,240,0],
      square:[0,90,180,270,0],
      monochrome:[0,0,0,0,0]
    };
    const modes=Object.keys(harmonies);
    const mode=choice==="surprise"?modes[Math.floor(Math.random()*modes.length)]:choice;
    const offsets=harmonies[mode];
    // Anchor the harmony to the first locked swatch, in its actual position.
    const locked=locks.indexOf(true),base=locked>=0?hue(colors[locked])-offsets[locked]:rand(0,360);
    const precise=["split-complementary","tetradic","square","monochrome"].includes(mode);
    const saturation=Math.random()<.22?rand(52,75):rand(23,58),lights=[rand(14,26),rand(30,43),rand(47,60),rand(65,79),rand(87,94)];
    const next=offsets.map((v,i)=>locks[i]?colors[i]:hex(base+v+(precise?0:rand(-5,5)),clamp(saturation+rand(-10,10)-(i===4?12:0),10,82),lights[i]));
    colors=next;render();$("paletteStatus").textContent="New "+(mode==="monochrome"?"monochromatic":mode)+" palette. Lock colors to keep them in the next combination.";
  }
  async function copy(text,label){
    try{if(!navigator.clipboard)throw Error();await navigator.clipboard.writeText(text);}
    catch{
      const active=document.activeElement,input=document.createElement("textarea");
      input.value=text;input.readOnly=true;input.tabIndex=-1;input.style.position="fixed";input.style.opacity="0";
      let ok=false;
      try{document.body.append(input);input.select();ok=document.execCommand("copy");}
      catch{/* Clipboard unavailable; surface the HEX codes below. */}
      finally{input.remove();if(document.activeElement!==active)active?.focus?.({preventScroll:true});}
      if(!ok){$("paletteStatus").textContent="Copy unavailable. HEX codes: "+text;return;}
    }
    $("paletteStatus").textContent=label+" copied.";
  }
  // Build the controls once so keyboard focus remains stable during generation.
  for(let i=0;i<5;i++){
    const tile=document.createElement("article");tile.className="swatch";
    const color=document.createElement("div");color.className="swatch-color";color.setAttribute("aria-hidden","true");
    const meta=document.createElement("div");meta.className="swatch-meta";
    const code=document.createElement("p");code.className="swatch-hex";
    const actions=document.createElement("div");actions.className="swatch-controls";
    const lock=document.createElement("button");lock.type="button";lock.className="swatch-lock";
    lock.addEventListener("click",()=>{locks[i]=!locks[i];render();$("paletteStatus").textContent=colors[i]+(locks[i]?" locked.":" unlocked.");});
    const copyBtn=document.createElement("button");copyBtn.type="button";copyBtn.className="swatch-copy";copyBtn.textContent="Copy";
    copyBtn.addEventListener("click",()=>copy(colors[i],colors[i]));
    actions.append(lock,copyBtn);meta.append(code,actions);tile.append(color,meta);$("swatches").append(tile);
  }
  function render(){
    [...$("swatches").children].forEach((tile,i)=>{
      tile.querySelector(".swatch-color").style.backgroundColor=colors[i];
      tile.querySelector(".swatch-hex").textContent=colors[i];
      const lock=tile.querySelector(".swatch-lock");lock.setAttribute("aria-pressed",String(locks[i]));lock.textContent=locks[i]?"Unlock":"Lock";
      lock.setAttribute("aria-label",(locks[i]?"Unlock ":"Lock ")+colors[i]);
      tile.querySelector(".swatch-copy").setAttribute("aria-label","Copy "+colors[i]);
    });
  }
  $("generate").addEventListener("click",generate);
  $("copyAll").addEventListener("click",()=>copy(colors.join(", "),"Palette"));
  $("harmony").addEventListener("change",generate);
  document.addEventListener("keydown",event=>{
    if(document.getElementById("paletteWorkspace").hidden || event.defaultPrevented||event.code!=="Space"||event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
      event.target?.closest?.("input,select,textarea,button,a,summary,[contenteditable],[tabindex],[role='button'],[role='link']"))return;
    event.preventDefault();generate();
  });
  render();
})();

