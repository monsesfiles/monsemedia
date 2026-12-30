/* Same-page story, tools and archive. Do not consume horizontal gestures in inner galleries. */
(() => {
    "use strict";
    const area = document.querySelector("[data-meet-chapters]");
    if (!area) return;
    const nav = area.querySelector(".mm-chapter-navigation");
    const stage = area.querySelector(".mm-chapter-stage");
    const tabs = [...nav.querySelectorAll("[role=tab]")];
    const panels = tabs.map(t=>document.getElementById(t.getAttribute("aria-controls")));
    if (panels.some(p=>!p)) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const chapterFromHash = key => ["read-my-story","about-story","animated-signature","monse-photo-stack"].includes(key) ? 1 :
        ["behind-the-scenes","mm-files","mm-archive-tray"].includes(key) ? 3 :
        ["creative-toolkit","meet-toolkit"].includes(key) ? 2 :
        ["meet-monse","meet-portrait"].includes(key) ? 0 : -1;
    const navBelow = area.hasAttribute("data-meet-nav-below");
    let current = -1, transition = null;
    const signature = panels[1].querySelector(".mm-story-signature-frame");
    const lastStroke = signature?.querySelector(".mm-signature-strokes path:last-child");
    const inkObserver = lastStroke && typeof IntersectionObserver === "function" ?
        new IntersectionObserver(entries => {
            if (current !== 1 || motion.matches || signature.dataset.ink !== "ready" ||
                !entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .55)) return;
            inkObserver.unobserve(signature);
            signature.dataset.ink = "writing";
            inkTimer = setTimeout(finishInk, 2850);
        }, {threshold:.55}) : null;
    let inkTimer;
    function finishInk() {
        clearTimeout(inkTimer);
        if (signature) delete signature.dataset.ink;
    }
    function armInk(isStory) {
        if (!inkObserver) return;
        inkObserver.unobserve(signature);
        finishInk();
        if (isStory && !motion.matches) {
            signature.dataset.ink = "ready";
            inkObserver.observe(signature);
        }
    }
    lastStroke?.addEventListener("animationend", event => {
        if (event.animationName === "mm-signature-write") finishInk();
    });
    motion.addEventListener?.("change", () => { if (motion.matches) armInk(false); });
    const portrait = panels[0], nextPortrait = portrait.querySelector("[data-next-meet]");
    function select(i,{focus=false,save=false,keepPlace=false,animate=false,fromTabs=false}={}) {
        i = Math.max(0,Math.min(tabs.length-1,i));
        if (current === i) {if(focus) tabs[i].focus({preventScroll:true});return;}
        const oldFocus = document.activeElement, previous=current;
        transition?.cancel();
        current = i;
        armInk(i === 1);
        tabs.forEach((tab,j)=>{
            tab.setAttribute("aria-selected",String(i===j));
            tab.tabIndex = i===j ? 0 : -1;
            panels[j].setAttribute("role","tabpanel");
            panels[j].tabIndex = i===j ? 0 : -1;
            panels[j].hidden = i!==j;
        });
        if (focus || panels.some((panel,j)=>j!==i&&panel.contains(oldFocus))) tabs[i].focus({preventScroll:true});
        if (save) {
            const hash=["#meet-monse","#about-story","#creative-toolkit","#behind-the-scenes"][i];
            history.replaceState(history.state,"",hash);
        }
        if (navBelow && fromTabs) {
            if (!focus) panels[i].focus({preventScroll:true});
            stage.scrollIntoView({block:"start",behavior:"instant"});
        }
        if (keepPlace && nav.getBoundingClientRect().bottom < 20) nav.scrollIntoView({block:"start",behavior:"instant"});
        if (animate && previous!==-1 && !motion.matches && Element.prototype.animate) {
            transition=panels[i].animate([
                {transform:"translateX("+((i>previous?1:-1)*Math.min(130,innerWidth*.28))+"px)",opacity:.52},
                {transform:"translateX(0)",opacity:1}
            ],{duration:310,easing:"cubic-bezier(.16,.72,.23,1)"});
        }
        requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")));
    }
    nav.hidden=false;
    if(nextPortrait) {
        nextPortrait.hidden=false;
        nextPortrait.addEventListener("click",()=>select(1,{save:true,keepPlace:true,animate:true,fromTabs:navBelow}));
    }
    const first = chapterFromHash(location.hash.slice(1));
    select(first===-1 ? 0 : first);
    tabs.forEach((tab,i)=>tab.addEventListener("click",()=>select(i,{save:true,animate:true,fromTabs:true})));
    nav.addEventListener("keydown",event=>{
        if(!event.target.closest("[role=tab]"))return;
        const keys={ArrowLeft:(current+tabs.length-1)%tabs.length,ArrowRight:(current+1)%tabs.length,Home:0,End:tabs.length-1};
        if (!(event.key in keys)) return;
        event.preventDefault();
        select(keys[event.key],{focus:true,save:true,animate:true});
    });
    window.addEventListener("hashchange",()=>{
        const i=chapterFromHash(location.hash.slice(1));
        if(i!==-1)select(i);
    });
    let touch=null;
    const protectedSurface="button,a,dialog,input,select,textarea,[data-tray-track],.mm-archive-print,.story-carousel-track,.mobile-story-track,.toolkit-grid,.mm-files-scene,.mm-toolbox-trigger";
    function clearTouch() {
        touch=null;
        portrait.style.removeProperty("--portrait-drag");
    }
    area.addEventListener("touchstart",event=>{
        if(event.touches.length!==1 || (stage.contains(event.target)&&event.target.closest(protectedSurface))){clearTouch();return;}
        const p=event.touches[0];
        touch=p.clientX>16&&p.clientX<innerWidth-16 ? {x:p.clientX,y:p.clientY,time:Date.now(),portrait:portrait.contains(event.target)} : null;
    },{passive:true});
    area.addEventListener("touchmove",event=>{
        if(!touch?.portrait||motion.matches||event.touches.length!==1)return;
        const p=event.touches[0],dx=p.clientX-touch.x,dy=p.clientY-touch.y;
        if(Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.4)portrait.style.setProperty("--portrait-drag",Math.min(42,Math.max(-72,dx*(dx<0?.44:.21)))+"px");
    },{passive:true});
    area.addEventListener("touchcancel",clearTouch,{passive:true});
    area.addEventListener("touchend",event=>{
        if(!touch || event.changedTouches.length!==1){clearTouch();return;}
        const p=event.changedTouches[0],dx=p.clientX-touch.x,dy=p.clientY-touch.y,dt=Date.now()-touch.time;
        clearTouch();
        if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*1.5 && dt<850){
            select(current+(dx<0?1:-1),{save:true,keepPlace:true,animate:true});
        }
    },{passive:true});
    const toolkit=panels[2], scene=toolkit.querySelector(".mm-toolbox-scene"), trigger=scene?.querySelector("button");
    const grid=toolkit.querySelector("#meet-program-grid"),hint=toolkit.querySelector(".mm-program-hint");
    if(!trigger||!grid||!hint)return;
    const launch=scene.querySelector(".mm-case-launch"),openText=trigger.querySelector("[data-meet-open]"),closeText=trigger.querySelector("[data-meet-close]");
    const shell=toolkit.querySelector(".about-toolkit");
    const flights=new Set();
    let open=false, serial=0;
    toolkit.classList.add("mm-toolbox-enabled");
    scene.hidden=false;
    grid.hidden=true;
    grid.tabIndex=0;
    function clearFlights(){
        flights.forEach(({clone,animation,icon})=>{
            animation.cancel();clone.remove();icon.style.visibility="";
        });
        flights.clear();
    }
    function launchIcons(version) {
        if(motion.matches || !open || current!==2 || version!==serial || !Element.prototype.animate)return;
        const tray=grid.getBoundingClientRect(),origin=launch.getBoundingClientRect(),canvas=shell.getBoundingClientRect();
        const icons=[...grid.querySelectorAll(".toolkit-icon")].filter(el=>{
            const b=el.getBoundingClientRect();return b.right>tray.left+9&&b.left<tray.right-9;
        }).slice(0,7);
        icons.forEach((icon,i)=>{
            const b=icon.getBoundingClientRect(),clone=icon.cloneNode(true);
            const dx=origin.left-(b.left+b.width/2),dy=origin.top-(b.top+b.height/2);
            const spin=(i%2 ? 1 : -1)*25;
            clone.classList.add("mm-toolbox-flight");clone.setAttribute("aria-hidden","true");
            Object.assign(clone.style,{left:(b.left-canvas.left)+"px",top:(b.top-canvas.top)+"px",width:b.width+"px",height:b.height+"px",display:"grid"});
            shell.append(clone);
            const animation=clone.animate([
                {transform:"translate("+dx+"px,"+dy+"px) scale(.28) rotate("+spin+"deg)",opacity:0},
                {transform:"translate("+(dx*.62+spin*1.2)+"px,"+(dy-85-i*8)+"px) scale(.86) rotate("+(-spin)+"deg)",opacity:1,offset:.43},
                {transform:"translate(0,0) scale(1) rotate(0deg)",opacity:1}
            ],{duration:680,delay:155+i*71,easing:"cubic-bezier(.21,.75,.31,1)",fill:"both"});
            icon.style.visibility="hidden";
            const entry={clone,animation,icon};flights.add(entry);
            animation.finished.catch(()=>{}).then(()=>{
                if(!flights.delete(entry))return;
                clone.remove();icon.style.visibility="";animation.cancel();
            });
        });
    }
    function setOpen(value,{animate=false}={}) {
        open=value;serial++;clearFlights();
        trigger.setAttribute("aria-expanded",String(open));
        grid.hidden=hint.hidden=!open;openText.hidden=open;closeText.hidden=!open;
        if(open&&animate)launchIcons(serial);
    }
    trigger.addEventListener("click",()=>setOpen(!open,{animate:true}));
    motion.addEventListener?.("change",()=>{if(motion.matches)clearFlights();});
    if(location.hash==="#creative-toolkit")setOpen(true);
    window.addEventListener("hashchange",()=>{if(location.hash==="#creative-toolkit")setOpen(true);});
})();
