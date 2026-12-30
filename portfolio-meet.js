/* Vertical About chapters. The toolkit and archive keep their own interactions. */
(() => {
    "use strict";
    const area = document.querySelector("[data-meet-chapters]");
    if (!area) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const signature = area.querySelector(".mm-story-signature-frame");
    const lastStroke = signature?.querySelector(".mm-signature-strokes path:last-child");
    if (lastStroke && typeof IntersectionObserver === "function" && !motion.matches) {
        let timer;
        const finishInk = () => {
            clearTimeout(timer);
            observer.disconnect();
            delete signature.dataset.ink;
        };
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .55)) return;
            observer.disconnect();
            signature.dataset.ink = "writing";
            timer = setTimeout(finishInk,2850);
        },{threshold:.55});
        signature.dataset.ink = "ready";
        observer.observe(signature);
        lastStroke.addEventListener("animationend",e=>{
            if (e.animationName === "mm-signature-write") finishInk();
        });
        motion.addEventListener?.("change",()=>{if(motion.matches)finishInk();});
    }
    const toolkit=area.querySelector("#meet-toolkit"), scene=area.querySelector(".mm-portrait-toolbox"), trigger=scene?.querySelector("button");
    const grid=toolkit?.querySelector("#meet-program-grid"),hint=toolkit?.querySelector(".mm-program-hint");
    if(!trigger||!grid||!hint)return;
    const launch=scene.querySelector(".mm-case-launch"),openText=trigger.querySelector("[data-meet-open]"),closeText=trigger.querySelector("[data-meet-close]");
    const shell=toolkit.querySelector(".about-toolkit");
    const close=toolkit.querySelector("[data-close-portrait-toolkit]");
    const flights=new Set();
    let open=false, serial=0;
    toolkit.classList.add("mm-toolbox-enabled");
    scene.hidden=false;
    toolkit.hidden=true;
    if(close)close.hidden=false;
    grid.hidden=true;
    grid.tabIndex=0;
    function clearFlights(){
        flights.forEach(({clone,animation,icon})=>{
            animation.cancel();clone.remove();icon.style.visibility="";
        });
        flights.clear();
    }
    function launchIcons(version) {
        if(motion.matches || !open || version!==serial || !Element.prototype.animate)return;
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
        if(!open&&["#creative-toolkit","#meet-toolkit"].includes(location.hash))history.replaceState(history.state,"","#meet-portrait");
        toolkit.hidden=grid.hidden=hint.hidden=!open;openText.hidden=open;closeText.hidden=!open;
        if(open&&animate)launchIcons(serial);
    }
    trigger.addEventListener("click",event=>{
        setOpen(!open,{animate:true});
        if (!open) return;
        const version=serial;
        const showTray=()=>{
            if(!open||version!==serial)return;
            if(event.detail===0)grid.focus({preventScroll:true});
            toolkit.scrollIntoView({block:"nearest",behavior:motion.matches?"instant":"smooth"});
        };
        if(motion.matches)showTray();else setTimeout(showTray,180);
    });
    close?.addEventListener("click",()=>{
        setOpen(false);
        trigger.focus({preventScroll:true});
        trigger.scrollIntoView({block:"nearest",behavior:motion.matches?"instant":"smooth"});
    });
    motion.addEventListener?.("change",()=>{if(motion.matches)clearFlights();});
    function linkedToolkit() {
        if(!["#creative-toolkit","#meet-toolkit"].includes(location.hash))return;
        if(!open)setOpen(true);
        const target=document.getElementById(location.hash.slice(1));
        target?.scrollIntoView({block:"start",behavior:"instant"});
    }
    linkedToolkit();
    window.addEventListener("hashchange",linkedToolkit);
})();

/* Load the About depth layer (tilt, scroll depth, closing call to action) on the About page only. */
(() => {
    if (!document.querySelector(".about-standalone")) return;
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "about-depth.css?v=1";
    document.head.append(css);
    const script = document.createElement("script");
    script.src = "about-depth.js?v=1";
    script.defer = true;
    document.head.append(script);
})();
