document.addEventListener("DOMContentLoaded", function () {

    "use strict";

    const phone = document.querySelector(".mm-meet .phone-spring");

    if (!phone) return;

    const hand = phone.querySelector(".phone-handset");

    const paths = phone.querySelectorAll(".phone-cord-path");

    const fallback = phone.querySelector(".phone-static-cord");

    if (!hand || !paths.length) return;

    const motion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    );


    /* TELEPHONE ANIMATION SETTINGS */

    const restingLength = 410;

    const coils = 26;

    const duration = 3.2;

    let frame = 0;

    let start = null;

    let ready = false;

    let timeout = 0;
    let pose = {x:0,y:restingLength,angle:0};


    /* ======================================
       DRAW THE COILED TELEPHONE CORD
       ====================================== */

    function render(y, sway = 0, rotation = 0) {
        pose={x:sway,y,angle:rotation};
        // Draw the helix around the actual line from the fixed anchor to the moving receiver.
        let d="";
        if (y>0) {
            const length=Math.hypot(sway,y), amplitude=Math.min(8.2,length/coils*.64);
            const nx=y/length,ny=-sway/length;
            const point=(t,a=0)=>`${(80+sway*t+nx*a).toFixed(2)} ${(y*t+ny*a).toFixed(2)}`;
            d="M80 0";
            for(let i=0;i<coils;i++){
                const t=i/coils,step=1/coils;
                d+=` C${point(t+step*.12,amplitude)} ${point(t+step*.38,amplitude)} ${point(t+step*.5)}`;
                d+=` C${point(t+step*.62,-amplitude)} ${point(t+step*.88,-amplitude)} ${point(t+step)}`;
            }
        }
        paths.forEach(path=>path.setAttribute("d",d));
        hand.setAttribute("transform",`translate(${80+sway} ${y}) rotate(${rotation})`);
    }


    /* ======================================
       FINISH THE ANIMATION
       ====================================== */

    function finish() {

        if (ready) return;

        ready = true;

        cancelAnimationFrame(frame);

        clearTimeout(timeout);

        render(restingLength);

        phone.classList.remove("is-falling");

        phone.classList.add("is-ready");

        phone.removeAttribute("aria-disabled");

        phone.removeAttribute("tabindex");

    }


    /* ======================================
       FALLING AND BOUNCING MOVEMENT
       ====================================== */

    function animate(t) {

        if (ready) return;

        if (start === null) {

            start = t;

        }

        const elapsed = (t - start) / 1000;


        /* PHASE 01 | GRAVITY */

        if (elapsed < .9) {

            const p = elapsed / .9;

            render(

                -185 + 595 * p * p,

                0,

                -5 * (1 - p)

            );

        }


        /* PHASE 02 | ELASTIC RECOIL */

        else if (elapsed < duration) {

            const q = elapsed - .9;

            render(

                restingLength +
                Math.sin(q * 10) *
                Math.exp(-2.5 * q) * 46,

                Math.sin(q * 7) *
                Math.exp(-2 * q) * 9,

                Math.sin(q * 8) *
                Math.exp(-1.8 * q) * 9

            );

        }


        /* PHASE 03 | FINAL RESTING POSITION */

        else {

            finish();

            return;

        }

        frame = requestAnimationFrame(animate);

    }


    /* REMOVE STATIC CORD WHEN JAVASCRIPT IS ACTIVE */

    if (fallback) {

        fallback.style.display = "none";

    }


    /* PREVENT CLICKS DURING FALL */

    phone.addEventListener("click", function (event) {

        if (!ready) {

            event.preventDefault();

        }

    });


    /* Grab the receiver anywhere, give it a toss, and re-grab it mid-swing. */
    const svg=phone.querySelector(".monse-telephone-image");
    let dragging=null,recoil=0,suppressClick=false,suppressTimer=0;
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    function localPoint(x,y){
        const matrix=svg.getScreenCTM();
        if(!matrix)return {x,y};
        const point=svg.createSVGPoint();point.x=x;point.y=y;
        return point.matrixTransform(matrix.inverse());
    }
    function bounds(){
        const hero=phone.closest(".about-editorial-hero").getBoundingClientRect();
        const min=localPoint(Math.max(hero.left,0)+18,hero.top+12);
        const max=localPoint(Math.min(hero.right,window.innerWidth)-18,hero.bottom-18);
        return {left:Math.min(0,Math.max(-900,min.x-80+48)),right:Math.max(0,Math.min(900,max.x-80-48)),
            top:Math.min(restingLength,Math.max(45,min.y+20)),bottom:Math.max(restingLength,Math.min(1050,max.y-185))};
    }
    function settlePhone(x,y,angle,vx=0,vy=0,vr=0){
        cancelAnimationFrame(recoil);
        if(motion.matches){render(restingLength);return;}
        let last=performance.now(),elapsed=0;
        const b=bounds();
        function step(now){
            const dt=Math.min(.032,Math.max(.001,(now-last)/1000));
            last=now;elapsed+=dt;
            // Damped springs retain the velocity of a flick instead of snapping home.
            for(let i=0;i<3;i++){
                const t=dt/3;
                vx+=(-42*x-4.6*vx)*t;
                vy+=(-52*(y-restingLength)-5.2*vy)*t;
                vr+=(-30*(angle-clamp(-x*.07+vx*.025,-48,48))-5.7*vr)*t;
                x+=vx*t;y+=vy*t;angle+=vr*t;
                if(x<b.left||x>b.right){x=clamp(x,b.left,b.right);vx*=-.35;}
                if(y<b.top||y>b.bottom){y=clamp(y,b.top,b.bottom);vy*=-.35;}
                angle=clamp(angle,-90,90);
            }
            render(y,x,angle);
            if(elapsed>4.5||(elapsed>.25&&Math.hypot(x,y-restingLength)<.6&&Math.hypot(vx,vy)<3&&Math.abs(angle)<.5)){
                render(restingLength);recoil=0;return;
            }
            recoil=requestAnimationFrame(step);
        }
        recoil=requestAnimationFrame(step);
    }
    phone.addEventListener("dragstart",event=>event.preventDefault());
    hand.addEventListener("pointerdown",event=>{
        if(!event.isPrimary||event.button!==0||dragging)return;
        suppressClick=false;clearTimeout(suppressTimer);
        if(!ready)finish();
        cancelAnimationFrame(recoil);recoil=0;
        const p=localPoint(event.clientX,event.clientY),now=performance.now();
        dragging={id:event.pointerId,start:p,sx:event.clientX,sy:event.clientY,base:{...pose},last:{...pose},time:now,vx:0,vy:0,vr:0,moved:false};
        try{hand.setPointerCapture(event.pointerId);}catch{}
    });
    hand.addEventListener("pointermove",event=>{
        const d=dragging;if(!d||d.id!==event.pointerId)return;
        if(!d.moved&&Math.hypot(event.clientX-d.sx,event.clientY-d.sy)<5)return;
        d.moved=true;phone.classList.add("is-dragging");
        const p=localPoint(event.clientX,event.clientY),b=bounds(),now=performance.now();
        const x=clamp(d.base.x+p.x-d.start.x,b.left,b.right),y=clamp(d.base.y+p.y-d.start.y,b.top,b.bottom);
        const dt=Math.max(.012,(now-d.time)/1000),instX=clamp((x-d.last.x)/dt,-1800,1800),instY=clamp((y-d.last.y)/dt,-1800,1800);
        const angle=clamp(-x*.09+instX*.016,-65,65);
        d.vx=d.vx*.42+instX*.58;d.vy=d.vy*.42+instY*.58;d.vr=d.vr*.42+clamp((angle-d.last.angle)/dt,-240,240)*.58;
        d.last={x,y,angle};d.time=now;
        if(event.cancelable)event.preventDefault();
        render(y,x,angle);
    },{passive:false});
    function release(event){
        if(!dragging||event.pointerId!==dragging.id)return;
        const d=dragging;dragging=null;
        if(hand.hasPointerCapture(d.id))hand.releasePointerCapture(d.id);
        phone.classList.remove("is-dragging");
        if(d.moved||event.type!=="pointerup"){
            suppressClick=true;clearTimeout(suppressTimer);suppressTimer=setTimeout(()=>{suppressClick=false;},700);
            if(event.cancelable)event.preventDefault();
            const still=performance.now()-d.time>110;
            settlePhone(pose.x,pose.y,pose.angle,still?0:d.vx,still?0:d.vy,still?0:d.vr);
        }else if(Math.hypot(pose.x,pose.y-restingLength)>.6){
            settlePhone(pose.x,pose.y,pose.angle);
        }
    }
    hand.addEventListener("pointerup",release);
    hand.addEventListener("pointercancel",release);
    hand.addEventListener("lostpointercapture",release);
    phone.addEventListener("click",event=>{
        if(suppressClick&&(event.detail!==0||event.pointerType)){
            event.preventDefault();event.stopImmediatePropagation();suppressClick=false;clearTimeout(suppressTimer);
        }
    },true);

    /* REDUCED MOTION SUPPORT */

    if (motion.matches) {

        finish();

        return;

    }

    if (motion.addEventListener) {

        motion.addEventListener("change", function (event) {

            if (event.matches) {

                finish();
                cancelAnimationFrame(recoil);
                if(!dragging)render(restingLength);

            }

        });

    }


    /* Start the existing entrance when this chapter comes into view. */
    function enter() {
        if (motion.matches || ready) { finish(); return; }

    phone.classList.add("is-falling");

    phone.setAttribute("aria-disabled", "true");

    phone.setAttribute("tabindex", "-1");


    render(-185, 0, -5);

    frame = requestAnimationFrame(animate);


    /* FALLBACK IF ANIMATION IS INTERRUPTED */

    timeout = window.setTimeout(finish, 4500);
    fixedPaint();
    }
    function fixedPaint() {
        hero.classList.remove("mm-phone-waiting");
    }
    const hero=phone.closest(".mm-meet");
    if ("IntersectionObserver" in window) {
        hero.classList.add("mm-phone-waiting");
        const observer=new IntersectionObserver(items=>{
            if(items.some(item=>item.isIntersecting)){observer.disconnect();fixedPaint();enter();}
        }, {threshold:0.2});
        observer.observe(hero);
    } else { enter(); }
    phone.addEventListener("focus", ()=>{
        fixedPaint();
        if(!ready) finish();
    });
});

(() => {
    const meet = document.querySelector(".mm-meet");
    const ribbons = meet?.querySelector(".about-liquid-art svg");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => motion.matches ? ribbons?.pauseAnimations?.() : ribbons?.unpauseAnimations?.();
    motion.addEventListener?.("change", syncMotion);
    syncMotion();
    const gallery = document.querySelector("#my-work");
    const more = document.querySelector(".mm-view-all");
    const menu = document.querySelector(".mm-editorial-menu");
    if (!gallery || !more) return;
    let expanded = !!new URLSearchParams(location.search).get("category") || location.hash === "#my-work";
    const update = () => {
        const cards = [...gallery.querySelectorAll(":scope > .portfolio-card")];
        let visible = 0;
        for (const card of cards) {
            const overflow = !expanded && !card.hidden && visible >= 4;
            if (!card.hidden) visible += 1;
            card.classList.toggle("mm-preview-overflow", overflow);
        }
        more.hidden = expanded || visible <= 4;
    };
    new MutationObserver(update).observe(gallery,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
    more.addEventListener("click", () => {
        const first = gallery.querySelector(".mm-preview-overflow > a[href]");
        expanded = true;
        update();
        first?.focus();
    });
    document.querySelector(".portfolio-filters")?.addEventListener("click", event => {
        if (!event.target.closest(".portfolio-filter")) return;
        expanded = true;
        update();
    });
    document.querySelector(".mm-work-rail")?.addEventListener("click", event => {
        const a = event.target.closest("a[data-mm-collection]");
        if (!a || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const filter = document.querySelector('.portfolio-filter[data-filter="' + a.dataset.mmCollection + '"]');
        if (!filter) return;
        event.preventDefault();
        filter.click();
        document.getElementById("portfolio-collection")?.scrollIntoView({behavior:motion.matches ? "instant" : "smooth"});
        filter.focus({preventScroll:true});
    });
    menu?.addEventListener("keydown", event => {
        if (event.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary")?.focus(); }
    });
    document.addEventListener("click", event => {
        if (menu?.open && !menu.contains(event.target)) menu.open = false;
    });
    update();
})();

document.addEventListener("DOMContentLoaded", function () {

    const stack = document.getElementById("monse-photo-stack");

    if (!stack) return;

    const photos = stack.querySelectorAll(".monse-photo");

    const mainPhoto = stack.querySelector(".monse-photo-4");


    /* CLOSE THE PHOTOGRAPH STACK */

    function closeStack() {

        stack.classList.remove("is-open");

        photos.forEach(function (photo) {

            photo.classList.remove("is-selected");

        });

        stack.setAttribute("aria-pressed", "false");

        stack.setAttribute(
            "aria-label",
            "Spread the four Polaroid photographs"
        );

    }


    /* OPEN THE PHOTOGRAPH STACK */

    function openStack() {

        stack.classList.add("is-open");

        stack.setAttribute("aria-pressed", "true");

        stack.setAttribute(
            "aria-label",
            "Select a photograph or click Polaroid 4 to close"
        );

    }


    /* HANDLE PHOTOGRAPH CLICKS */

    stack.addEventListener("click", function (event) {

        const clickedPhoto = event.target.closest(".monse-photo");

        if (!stack.classList.contains("is-open")) {

            openStack();

            return;

        }

        if (clickedPhoto === mainPhoto) {

            closeStack();

            return;

        }

        if (clickedPhoto) {

            photos.forEach(function (photo) {

                photo.classList.remove("is-selected");

            });

            clickedPhoto.classList.add("is-selected");

        } else {

            closeStack();

        }

    });


    /* KEYBOARD ACCESSIBILITY */

    stack.addEventListener("keydown", function (event) {

        if (event.key === "Escape") {

            closeStack();

        }

    });

});

document.addEventListener("DOMContentLoaded", function () {

    const signature = document.getElementById("animated-signature");

    if (!signature) return;

    const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches;

    if (reducedMotion) return;

    if (!("IntersectionObserver" in window)) return;

    signature.classList.add("signature-pending");

    const observer = new IntersectionObserver(

        function (entries) {

            entries.forEach(function (entry) {

                if (entry.isIntersecting) {

                    signature.classList.add("is-writing");

                    observer.unobserve(signature);

                }

            });

        },

        {
            threshold: 0.25
        }

    );

    observer.observe(signature);

});

(()=>{const t=document.querySelector('.mobile-story-track'),b=[...document.querySelectorAll('[data-story]')];if(!t)return;b.forEach((el,i)=>el.addEventListener('click',()=>t.scrollTo({left:i*t.clientWidth,behavior:'smooth'})));t.addEventListener('scroll',()=>{if(!t.clientWidth)return;const i=Math.round(t.scrollLeft/t.clientWidth);b.forEach((el,j)=>el.setAttribute('aria-current',String(i===j)));},{passive:true});})();
(() => {
    const stories = document.querySelector(".mm-story-details");
    const scenes = document.querySelector(".mm-scenes-details");
    function openChapter(scroll) {
        const key = location.hash.slice(1);
        const dest = ["read-my-story","about-story","animated-signature"].includes(key) ? stories :
            ["behind-the-scenes","mm-files","creative-toolkit"].includes(key) ? scenes : null;
        if (!dest) return;
        dest.open = true;
        if (scroll) requestAnimationFrame(() => document.getElementById(key)?.scrollIntoView({block:"start",behavior:"instant"}));
    }
    openChapter(false);
    window.addEventListener("hashchange", () => openChapter(true));
    scenes?.addEventListener("toggle", () => {
        if (scenes.open) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    });
    document.querySelectorAll(".mm-meet-actions a[href^='#']").forEach(a=>a.addEventListener("click",()=>{
        const dest=document.querySelector(a.hash);
        if(!dest)return;
        dest.open=true;
        if(location.hash===a.hash)dest.scrollIntoView({block:"start",behavior:"instant"});
    }));
    const rail = document.querySelector(".mm-work-rail");
    const arrows = [...document.querySelectorAll("[data-hall-step]")];
    if(!rail || !arrows.length) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
        const max = rail.scrollWidth-rail.clientWidth;
        arrows[0].disabled = rail.scrollLeft <= 2;
        arrows[1].disabled = rail.scrollLeft >= max-2;
    };
    function advance(delta) {
        const step = rail.firstElementChild?.getBoundingClientRect().width || rail.clientWidth * .6;
        rail.scrollBy({left:delta*(step+12),behavior:motion.matches?"instant":"smooth"});
    }
    arrows.forEach(button=>button.addEventListener("click",()=>advance(Number(button.dataset.hallStep))));
    rail.addEventListener("scroll",sync,{passive:true});
    rail.addEventListener("keydown",e=>{
        if(e.target!==rail||!["ArrowLeft","ArrowRight"].includes(e.key))return;
        e.preventDefault();advance(e.key==="ArrowLeft"?-1:1);
    });
    window.addEventListener("resize",sync);
    sync();
})();
