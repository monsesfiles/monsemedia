/* Monse Media | cinematic fireworks on successful contact submission.
   One responsive, time-based renderer; no interaction or form logic. */
"use strict";
(() => {
    const TAU = Math.PI * 2;
    const reduce = "(prefers-reduced-motion: reduce)";
    const compact = "(max-width: 760px), (max-width: 1023px) and (pointer: coarse)";
    const random = (lo, hi) => lo + Math.random() * (hi - lo);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const warm = ["#ffc579", "#ffe3ae", "#fff4d4"];
    const colors = {
        ruby: ["#e82f38", "#ff4d58", "#ff8075"],
        champagne: ["#ffaa51", "#ffd082", "#ffe6b9"],
        blush: ["#ff7296", "#ff9da6", "#ffd1ba"]
    };
    let running = null, frame = 0;

    const phoneCues = [
        [0,.57,.47,.25,1,"ruby","peony"],
        [.30,.65,.22,.45,.78,"champagne","chrysanthemum"],
        [.68,.56,.77,.37,.82,"blush","peony"],
        [1.22,.63,.50,.46,1.03,"champagne","willow"]
    ];
    const desktopCues = [
        [0,.64,.50,.25,.94,"ruby","peony"],
        [.26,.65,.23,.40,.82,"champagne","chrysanthemum"],
        [.59,.67,.77,.32,.91,"blush","peony"],
        [.94,.62,.36,.48,.65,"ruby","chrysanthemum"],
        [1.18,.68,.65,.49,.73,"ruby","peony"],
        [1.65,.69,.50,.38,1.13,"champagne","willow"]
    ];

    function makeCue(row, small) {
        const [time, flight, x, y, size, hue, type] = row;
        const count = small ? (type === "willow" ? 99 : 81) : (type === "willow" ? 151 : 120);
        const particles = [];
        // Project a spherical shell into two dimensions. Depth, unequal
        // velocities and inner stars avoid the look of an evenly spaced wheel.
        const rotation = random(0, TAU);
        for (let i = 0; i < count; i++) {
            const inner = i >= count * .83;
            const z = random(-.99,.99), spread = Math.sqrt(1-z*z);
            const theta = rotation + i * 2.399963 + random(-.13,.13);
            const speed = random(.86,1.17) * (inner ? random(.34,.66) : 1);
            const willow = type === "willow", chrys = type === "chrysanthemum";
            particles.push({
                dx: Math.cos(theta)*spread*speed,
                dy: Math.sin(theta)*spread*speed,
                life: willow ? random(1.5,2.55) : chrys ? random(1.08,1.94) : random(1.11,1.93),
                drag: random(1.15,1.95),
                trail: willow ? random(.28,.43) : chrys ? random(.18,.32) : random(.15,.23),
                width: random(.52,1.22),
                color: inner || Math.random() < .12 ? pick(warm) : pick(colors[hue]),
                ember: Math.random() < .35,
                phase: random(0,TAU),
                depth: .68+.32*(z+1)/2
            });
        }
        return {time,flight,x,y,size,hue,type,particles,bend:random(-.12,.12),soundPlayed:false};
    }

    function measure(canvas,ctx) {
        const rect=canvas.getBoundingClientRect();
        const width=rect.width||window.innerWidth, height=rect.height||window.innerHeight;
        if (!width||!height) return null;
        const dpr=Math.max(1,Math.min(window.devicePixelRatio||1,2,Math.sqrt(2200000/(width*height))));
        const w=Math.round(width*dpr), h=Math.round(height*dpr);
        if(canvas.width!==w||canvas.height!==h) {canvas.width=w;canvas.height=h;}
        ctx.setTransform(w/width,0,0,h/height,0,0);
        return {width,height};
    }
    function dot(ctx,x,y,r,color,alpha) {
        if(alpha<=0 || r<=0) return;
        ctx.globalAlpha=clamp(alpha,0,1); ctx.fillStyle=color;
        ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
    }
    function line(ctx,a,b,color,alpha,width) {
        if(alpha<=0) return;
        ctx.globalAlpha=clamp(alpha,0,1);ctx.strokeStyle=color;
        ctx.lineWidth=width;ctx.lineCap="round";
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    function bloom(ctx,x,y,r,color,alpha) {
        if(alpha<=0||r<=0) return;
        ctx.globalAlpha=clamp(alpha,0,1);
        const g=ctx.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,color);g.addColorStop(.19,color+"a0");g.addColorStop(.55,color+"30");g.addColorStop(1,color+"00");
        ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
    }
    function rocketPoint(cue,t,v) {
        const p=clamp(t,0,1), u=1-Math.pow(1-p,1.35);
        return {x:v.width*(cue.x+cue.bend*Math.pow(1-u,1.2)),y:v.height*(1.04+(cue.y-1.04)*u)};
    }
    function rocket(ctx,cue,p,v) {
        const head=rocketPoint(cue,p,v);
        // Broken, tapering incandescent launch trail, not a single solid line.
        for(let i=13;i>0;i--) {
            const a=rocketPoint(cue,p-i*.014,v),b=rocketPoint(cue,p-(i-1)*.014,v);
            const fade=1-i/14;
            line(ctx,a,b,"#e99748",.18*fade,4*fade+.55);
            line(ctx,a,b,"#ffd59b",.65*fade,1.75*fade+.25);
            if(i%2===0) dot(ctx,a.x+Math.sin(i*12.4+p*10)*i*.45,a.y, .5+fade*.4,"#d9985b",.33*fade);
        }
        bloom(ctx,head.x,head.y,11,"#ffbb6d",.62);
        dot(ctx,head.x,head.y,1.7,"#fff7df",1);
    }
    function particlePoint(p,t,x,y,r,gravity) {
        const d=r*2.65*(1-Math.exp(-p.drag*t))/p.drag;
        return {x:x+p.dx*d,y:y+p.dy*d+gravity*t*t*.5};
    }

    function burst(ctx,cue,age,v) {
        const {width,height}=v, x=width*cue.x,y=height*cue.y,short=Math.min(width,height);
        // Scale to the actual viewport and keep the outer shell in view.
        const r=Math.max(15,Math.min(short* .225*cue.size,x*.53,(width-x)*.53,y*.59,(height-y)*.55));
        const gravity=short*(cue.type==="willow"?.115:.096);
        if(age<.31) {
            bloom(ctx,x,y,r*(.18+age*.56),"#ffac60",.7*Math.exp(-age*13));
            bloom(ctx,x,y,Math.max(7,r*.078),"#fff1c5",.95*Math.exp(-age*20));
        }
        // Faint, expanding local smoke; never obscure the form or flash the whole page.
        if(age>.16&&age<2.2) {
            const haze=.035*Math.min(1,(age-.16)*3)*Math.pow(1-age/2.2,1.4);
            ctx.globalCompositeOperation="source-over";
            bloom(ctx,x+age*7,y+age*3,r*(.22+age*.40),"#b8a39a",haze);
            ctx.globalCompositeOperation="lighter";
        }
        for(const p of cue.particles) {
            if(age>=p.life) continue;
            const rem=1-age/p.life;
            const ignition=Math.min(1,age/.035);
            const pulse=p.ember&&age>.35 ? .65+.35*Math.sin(age*35+p.phase) : 1;
            const a=ignition*Math.pow(rem,.62)*p.depth*pulse;
            const head=particlePoint(p,age,x,y,r,gravity);
            const tailLen=p.trail*Math.min(1,age*6);
            const steps=3;
            // Ballistic streaks with dim warm tails and a luminous colored head.
            for(let k=steps;k>0;k--) {
                const t0=Math.max(0,age-tailLen*k/steps),t1=Math.max(0,age-tailLen*(k-1)/steps);
                const start=particlePoint(p,t0,x,y,r,gravity),end=particlePoint(p,t1,x,y,r,gravity);
                const weight=1-(k-1)/steps;
                const color=k===3&&age>.25?"#e7a05b":p.color;
                line(ctx,start,end,color,a*weight*.27,p.width*(3.0+weight));
                line(ctx,start,end,color,a*weight*.91,p.width*(.45+weight*.65));
            }
            dot(ctx,head.x,head.y,p.width*1.6,p.color,a*.18);
            dot(ctx,head.x,head.y,p.width*.88,p.ember?"#fff1d0":p.color,a*.96);
            // Sporadic tiny embers fall from the shell instead of artificial star icons.
            if(p.ember&&age>.42&&rem>.08) {
                const t=Math.max(0,age-.10-.08*Math.sin(p.phase));
                const e=particlePoint(p,t,x,y,r,gravity);
                dot(ctx,e.x+Math.sin(p.phase)*3*age,e.y+age*8,p.width*.42,"#ffdb9d",a*.48);
            }
        }
    }
    function clear() {
        if(frame) window.cancelAnimationFrame(frame);
        frame=0;
        if(running) {
            const {canvas,ctx}=running;
            ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
            ctx.globalCompositeOperation="source-over";ctx.clearRect(0,0,canvas.width,canvas.height);
        }
        running=null;
    }
    function draw(now) {
        if(!running) return;
        const {canvas,ctx,start,show}=running;
        if(window.matchMedia(reduce).matches||document.hidden) {clear();return;}
        const v=measure(canvas,ctx);
        if(!v){clear();return;}
        const elapsed=Math.max(0,(now-start)/1000);
        ctx.globalCompositeOperation="source-over";ctx.globalAlpha=1;
        ctx.clearRect(0,0,v.width,v.height);
        ctx.globalCompositeOperation="lighter";
        let active=false;
        for(const cue of show) {
            const t=elapsed-cue.time;
            if(t<0){active=true;continue;}
            if(t<cue.flight){rocket(ctx,cue,t/cue.flight,v);active=true;continue;}
            const age=t-cue.flight;
            if(age<2.65) {
                if(!cue.soundPlayed) {
                    cue.soundPlayed=true;
                    if(age<.25) window.monseFireworkSound?.(cue.type==="willow" ? 1 : cue.size);
                }
                burst(ctx,cue,age,v);
                active=true;
            }
        }
        ctx.globalAlpha=1;ctx.globalCompositeOperation="source-over";
        if(active) frame=window.requestAnimationFrame(draw);
        else clear();
    }
    window.launchMonseFireworks = canvas => {
        if(window.matchMedia(reduce).matches||document.hidden) return true;
        if(!canvas) return false;
        const ctx=canvas.getContext("2d");
        if(!ctx) return false;
        clear();
        const small=window.matchMedia(compact).matches;
        const show=(small?phoneCues:desktopCues).map(cue=>makeCue(cue,small));
        running={canvas,ctx,show,start:performance.now()};
        frame=window.requestAnimationFrame(draw);
        return true;
    };
    // Compatibility with previously cached contact.html.
    window.launchMonseMobileFireworks=window.launchMonseFireworks;
    window.addEventListener("pagehide",clear);
    document.addEventListener("visibilitychange",()=>{if(document.hidden)clear();});
})();
