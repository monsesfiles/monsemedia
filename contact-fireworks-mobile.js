/* Monse Media | mobile contact celebration.
   Only runs after the existing submission handler confirms success.
   Transparent, touch-safe, device-pixel-aware and time-based. */
"use strict";
(() => {
    const smallScreen = "(max-width: 760px), (max-width: 1023px) and (pointer: coarse)";
    const reducedMotion = "(prefers-reduced-motion: reduce)";
    const TAU = Math.PI * 2;
    const palette = {
        red: ["#ff5156", "#f12635", "#f98091", "#ffdfb2", "#fff7e7"],
        rose: ["#ff819e", "#fd4d6e", "#ffa7b9", "#ffe6c0", "#fff5ee"],
        champagne: ["#ffd190", "#ffb95e", "#ffedcb", "#f66373", "#fff7e7"]
    };
    const cues = [
        {time: 0.00, flight: .52, x: .50, y: .27, size: 1.00, colors: palette.red,       bend: -.075},
        {time: .25, flight: .50, x: .24, y: .43, size: .82, colors: palette.rose,      bend: .055},
        {time: .44, flight: .53, x: .76, y: .35, size: .87, colors: palette.champagne, bend: -.055},
        {time: .96, flight: .51, x: .48, y: .52, size: .94, colors: palette.champagne, bend: .075}
    ];
    let frameId = 0;
    let running = null;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const random = (lo, hi) => lo + Math.random() * (hi - lo);
    const pick = values => values[Math.floor(Math.random() * values.length)];

    function makeParticles(cue) {
        const particles = [];
        const outerCount = 57;
        const innerCount = 26;
        for (let i = 0; i < outerCount + innerCount; i++) {
            const outer = i < outerCount;
            const index = outer ? i : i - outerCount;
            const count = outer ? outerCount : innerCount;
            const angle = index / count * TAU + random(-.041, .041);
            particles.push({
                dx: Math.cos(angle),
                dy: Math.sin(angle),
                velocity: outer ? random(1.85, 2.75) : random(.75, 1.7),
                life: outer ? random(.96, 1.65) : random(.67, 1.2),
                drag: outer ? random(1.55, 2.3) : random(1.9, 2.6),
                trail: random(.065, .14),
                width: random(.55, 1.12),
                hue: outer ? pick(cue.colors) : pick(["#fff6df", "#ffc77f", cue.colors[1]]),
                twinkle: random(0, TAU),
                glitter: Math.random() < .16
            });
        }
        return particles;
    }

    function measure(canvas, ctx) {
        // Read the fixed canvas's actual CSS dimensions, even when Safari's
        // browser bars or keyboard change the viewport height.
        const rect = canvas.getBoundingClientRect();
        const width = rect.width || window.innerWidth;
        const height = rect.height || window.innerHeight;
        if (!width || !height) return null;
        const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(1900000 / (width * height))));
        const pixelsWide = Math.max(1, Math.round(width * dpr));
        const pixelsHigh = Math.max(1, Math.round(height * dpr));
        if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
            canvas.width = pixelsWide;
            canvas.height = pixelsHigh;
        }
        ctx.setTransform(pixelsWide / width, 0, 0, pixelsHigh / height, 0, 0);
        return {width, height};
    }

    function streak(ctx, x0, y0, x1, y1, hue, alpha, width) {
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineCap = "round";
        // Two light layers read as a glow without expensive large shadow blur.
        ctx.globalAlpha = alpha * .23;
        ctx.strokeStyle = hue;
        ctx.lineWidth = width * 3.1;
        ctx.stroke();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = width;
        ctx.stroke();
    }

    function spark(ctx, x, y, hue, alpha, size) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = hue;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, TAU);
        ctx.fill();
    }

    function rocketPoint(cue, progress, viewport) {
        const p = clamp(progress, 0, 1);
        const rise = 1 - Math.pow(1 - p, 1.38);
        const x = viewport.width * (cue.x + cue.bend * (1 - rise));
        const y = viewport.height * (1.035 + (cue.y - 1.035) * rise);
        return {x,y};
    }

    function rocket(ctx, cue, progress, viewport) {
        const head = rocketPoint(cue, progress, viewport);
        const tail = rocketPoint(cue, Math.max(0, progress - .13), viewport);
        streak(ctx, tail.x, tail.y, head.x, head.y, cue.colors[0], .67, 1.65);
        const brightTail = rocketPoint(cue, Math.max(0, progress - .065), viewport);
        streak(ctx, brightTail.x, brightTail.y, head.x, head.y, "#ffe2b3", .9, 1);
        spark(ctx, head.x, head.y, "#fff7e7", .9, 1.6);
    }

    function particlePoint(particle, t, x, y, radius, gravity) {
        const distance = radius * particle.velocity * (1 - Math.exp(-particle.drag * t)) / particle.drag;
        return {
            x: x + particle.dx * distance,
            y: y + particle.dy * distance + gravity * t * t * .5
        };
    }

    function burst(ctx, cue, age, viewport) {
        const {width,height} = viewport;
        const x = width * cue.x, y = height * cue.y;
        const short = Math.min(width,height);
        // Keep the circular bursts and their tails within the viewing area.
        const radius = Math.max(18, Math.min(short * .235 * cue.size, (x-12)*.75, (width-x-12)*.75, (y-10)*.75, (height-y-26)*.75));
        const gravity = short * .12;
        if (age < .20) {
            const flashAlpha = .72 * Math.pow(1 - age / .20, 2);
            const gradient = ctx.createRadialGradient(x,y,0,x,y,Math.max(5,radius*.20));
            gradient.addColorStop(0,"#fff6dd");
            gradient.addColorStop(.22,cue.colors[0]);
            gradient.addColorStop(1,"#ff929200");
            ctx.fillStyle = gradient;
            ctx.globalAlpha = flashAlpha;
            ctx.fillRect(x-radius*.20,y-radius*.20,radius*.40,radius*.40);
        }
        for (const particle of cue.particles) {
            if (age >= particle.life) continue;
            const remaining = 1 - age / particle.life;
            const twinkle = .83 + .17 * Math.sin(age * 26 + particle.twinkle);
            const alpha = Math.pow(remaining,.95) * twinkle;
            const end = particlePoint(particle,age,x,y,radius,gravity);
            const tail = particlePoint(particle,Math.max(0,age-particle.trail),x,y,radius,gravity);
            streak(ctx,tail.x,tail.y,end.x,end.y,particle.hue,alpha,particle.width);
            spark(ctx,end.x,end.y,particle.glitter ? "#fff4df" : particle.hue,alpha*.9,particle.width*.58);
            if (particle.glitter && age > .48 && remaining > .17) {
                const shine = 1.3 * (0.65 + 0.35 * Math.sin(age*22 + particle.twinkle));
                ctx.globalAlpha = alpha * .7;
                ctx.strokeStyle = "#fff4d4";
                ctx.lineWidth = .55;
                ctx.beginPath();
                ctx.moveTo(end.x-shine,end.y);
                ctx.lineTo(end.x+shine,end.y);
                ctx.moveTo(end.x,end.y-shine);
                ctx.lineTo(end.x,end.y+shine);
                ctx.stroke();
            }
        }
    }

    function clear() {
        if (frameId) window.cancelAnimationFrame(frameId);
        frameId = 0;
        if (running) {
            const {canvas,ctx} = running;
            ctx.setTransform(1,0,0,1,0,0);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = "source-over";
            ctx.clearRect(0,0,canvas.width,canvas.height);
        }
        running = null;
    }

    function draw(now) {
        if (!running) return;
        const {canvas,ctx,start,show} = running;
        if (window.matchMedia(reducedMotion).matches) { clear(); return; }
        const viewport = measure(canvas,ctx);
        if (!viewport) { clear(); return; }
        const age = Math.max(0,(now-start)/1000);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0,0,viewport.width,viewport.height);
        // Additive light occurs only in the narrow spark trails, with no full-screen flash.
        ctx.globalCompositeOperation = "lighter";
        let unfinished = false;
        for (const cue of show) {
            const local = age-cue.time;
            if (local < 0) { unfinished = true; continue; }
            if (local < cue.flight) {
                rocket(ctx,cue,local/cue.flight,viewport);
                unfinished = true;
                continue;
            }
            const sinceBurst = local-cue.flight;
            if (sinceBurst < 1.65) {
                if (!cue.soundPlayed) {
                    cue.soundPlayed = true;
                    if (sinceBurst < .25) window.monseFireworkSound?.();
                }
                burst(ctx,cue,sinceBurst,viewport);
                unfinished = true;
            }
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        if (unfinished) frameId = window.requestAnimationFrame(draw);
        else clear();
    }

    window.launchMonseMobileFireworks = canvas => {
        if (!window.matchMedia(smallScreen).matches) return false;
        if (window.matchMedia(reducedMotion).matches) return true;
        if (!canvas) return false;
        const ctx = canvas.getContext("2d");
        if (!ctx) return false;
        clear();
        const show = cues.map(cue => ({...cue,particles:makeParticles(cue)}));
        running = {canvas,ctx,show,start:performance.now()};
        frameId = window.requestAnimationFrame(draw);
        return true;
    };
    window.addEventListener("pagehide",clear);
})();
