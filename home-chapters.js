(() => {
    "use strict";
    const root=document.querySelector("[data-home-deck]");
    if(!root)return;
    const controls=root.querySelector(".mm-home-deck-controls");
    const stage=root.querySelector(".mm-home-deck-stage");
    const tabs=[...controls.querySelectorAll("[role=tab]")];
    const panels=tabs.map(t=>document.getElementById(t.getAttribute("aria-controls")));
    if(panels.some(p=>!p))return;
    const prev=root.querySelector("[data-home-prev]"),next=root.querySelector("[data-home-next]");
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let current=-1,touch=null,sceneAnimation=null;
    function open(i,{focus=false,jump=false,animate=false}={}) {
        i=Math.max(0,Math.min(tabs.length-1,i));
        if(i===current)return;
        const earlier=current,oldFocus=document.activeElement;
        sceneAnimation?.cancel();
        current=i;
        tabs.forEach((tab,j)=>{
            tab.tabIndex=i===j?0:-1;
            tab.setAttribute("aria-selected",String(i===j));
            const panel=panels[j];
            panel.hidden=i!==j;
            panel.setAttribute("role","tabpanel");
            panel.setAttribute("aria-labelledby",tab.id);
            panel.tabIndex=i===j?0:-1;
        });
        prev.setAttribute("aria-disabled",String(i===0));
        next.setAttribute("aria-disabled",String(i===tabs.length-1));
        if(focus||panels.some((panel,j)=>j!==i&&panel.contains(oldFocus)))tabs[i].focus({preventScroll:true});
        if(jump&&controls.getBoundingClientRect().bottom<34) controls.scrollIntoView({block:"start",behavior:"instant"});
        if(animate&&earlier!==-1&&!reduced.matches&&Element.prototype.animate) {
            sceneAnimation=panels[i].animate([
                {transform:"translateX("+(i>earlier?62:-62)+"px)",opacity:.62},
                {transform:"translateX(0)",opacity:1}
            ],{duration:280,easing:"cubic-bezier(.19,.72,.22,1)"});
        }
    }
    function fromHash(scroll=false){
        const i=panels.findIndex(p=>"#"+p.id===location.hash);
        if(i!==-1){
            open(i);
            if(scroll)requestAnimationFrame(()=>panels[i].scrollIntoView({behavior:"instant",block:"start"}));
        } else if(current===-1)open(0);
    }
    fromHash();controls.hidden=false;
    window.addEventListener("hashchange",()=>fromHash(true));
    // Reveal a linked panel before the browser tries to scroll to its anchor.
    document.addEventListener("click",event=>{
        const link=event.target.closest?.('a[href^="#"]');
        if(!link||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
        const i=panels.findIndex(p=>"#"+p.id===link.hash);
        if(i!==-1)open(i);
    });
    tabs.forEach((t,i)=>t.addEventListener("click",()=>open(i,{animate:true})));
    prev.addEventListener("click",()=>open(current-1,{animate:true}));
    next.addEventListener("click",()=>open(current+1,{animate:true}));
    controls.addEventListener("keydown",event=>{
        if(!event.target.closest("[role=tab]"))return;
        const i=({ArrowLeft:(current+tabs.length-1)%tabs.length,ArrowRight:(current+1)%tabs.length,Home:0,End:tabs.length-1})[event.key];
        if(i===undefined)return;
        event.preventDefault();open(i,{animate:true,focus:true});
    });
    function reset(){
        if(current!==-1)panels[current].style.removeProperty("--mm-home-drag");
        touch=null;
    }
    root.addEventListener("touchstart",event=>{
        if(event.touches.length!==1||event.target.closest("a,button,summary,input,video")){reset();return;}
        const p=event.touches[0];if(p.clientX<=16||p.clientX>=innerWidth-16)return;
        touch={x:p.clientX,y:p.clientY,t:Date.now()};
    },{passive:true});
    root.addEventListener("touchmove",event=>{
        if(!touch||reduced.matches||event.touches.length!==1)return;
        const p=event.touches[0],dx=p.clientX-touch.x,dy=p.clientY-touch.y;
        if(Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.4)panels[current].style.setProperty("--mm-home-drag",Math.min(55,Math.max(-55,dx*.39))+"px");
    },{passive:true});
    root.addEventListener("touchcancel",reset,{passive:true});
    root.addEventListener("touchend",event=>{
        if(!touch||event.changedTouches.length!==1){reset();return;}
        const p=event.changedTouches[0],dx=p.clientX-touch.x,dy=p.clientY-touch.y,elapsed=Date.now()-touch.t;
        reset();
        if(Math.abs(dx)>52&&Math.abs(dx)>Math.abs(dy)*1.55&&elapsed<950)open(current+(dx<0?1:-1),{jump:true,animate:true});
    },{passive:true});
})();
