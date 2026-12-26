/* Native swipe and keyboard controls paired with a visibility-aware autoplay
   clock. Manual navigation pauses the loop until the visitor presses Play. */
"use strict";
document.addEventListener("DOMContentLoaded", () => {
    const story = document.querySelector(".contact-story");
    if (!story) return;
    const track = story.querySelector(".contact-story-track");
    const controls = story.querySelector(".contact-story-controls");
    const tabs = [...story.querySelectorAll("[data-story-index]")];
    const slides = [...story.querySelectorAll(".contact-story-slide")];
    const previous = story.querySelector(".contact-story-prev");
    const next = story.querySelector(".contact-story-next");
    const toggle = story.querySelector(".contact-story-toggle");
    if (!track || !controls || tabs.length !== slides.length || tabs.length !== 3 || !previous || !next || !toggle) return;

    const durations = [8000, 10000, 16000];
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let active = 0;
    let requested = null;
    let settleTimer = null;
    let wrapTimer = null;
    let scrolling = false;
    let hovered = false;
    let visible = false;
    let paused = motion.matches;
    let elapsed = 0;
    let lastTick = null;
    let frame = null;
    const width = () => track.clientWidth;
    const clamp = index => Math.min(tabs.length - 1, Math.max(0, index));
    const canRun = () => !paused && !hovered && visible && !document.hidden && !scrolling && wrapTimer === null;
    function progress() {
        story.style.setProperty("--story-progress", String(Math.min(1, elapsed / durations[active])));
    }
    function resetProgress() {
        elapsed = 0;
        lastTick = null;
        progress();
    }
    function render(index) {
        const chosen = clamp(index);
        if (chosen !== active) {
            active = chosen;
            resetProgress();
        }
        tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === active)));
        slides.forEach((slide, i) => slide.classList.toggle("is-story-active", i === active));
        previous.disabled = active === 0;
        next.disabled = active === tabs.length - 1;
    }
    function sync() {
        if (width()) render(Math.round(track.scrollLeft / width()));
    }
    function updateClock() {
        if (canRun()) {
            if (frame === null) frame = requestAnimationFrame(tick);
        } else {
            if (frame !== null) cancelAnimationFrame(frame);
            frame = null;
            lastTick = null;
        }
    }
    function cancelWrap() {
        if (wrapTimer === null) return;
        clearTimeout(wrapTimer);
        wrapTimer = null;
        story.classList.remove("is-story-wrapping");
    }
    function setPaused(value) {
        paused = value;
        if (paused) cancelWrap();
        story.dataset.storyPaused = String(paused);
        toggle.dataset.paused = String(paused);
        const label = paused ? "Play slideshow" : "Pause slideshow";
        toggle.setAttribute("aria-label", label);
        toggle.setAttribute("title", label);
        updateClock();
    }
    function settle() {
        clearTimeout(settleTimer);
        settleTimer = null;
        requested = null;
        scrolling = false;
        sync();
        updateClock();
    }
    function go(index, instant = false) {
        cancelWrap();
        requested = clamp(index);
        scrolling = true;
        updateClock();
        render(requested);
        resetProgress();
        const left = requested * width();
        if (Math.abs(track.scrollLeft - left) < 1) {
            settle();
            return;
        }
        track.scrollTo({ left, behavior: instant || motion.matches ? "instant" : "smooth" });
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 220);
    }
    function wrapToFirst() {
        if (motion.matches) return go(0, true);
        story.classList.add("is-story-wrapping");
        wrapTimer = setTimeout(() => {
            wrapTimer = null;
            go(0, true);
            story.classList.remove("is-story-wrapping");
        }, 400);
        updateClock();
    }
    function tick(now) {
        frame = null;
        if (!canRun()) { lastTick = null; return; }
        if (lastTick !== null) elapsed += now - lastTick;
        lastTick = now;
        progress();
        if (elapsed >= durations[active]) {
            lastTick = null;
            if (active === slides.length - 1) wrapToFirst();
            else go(active + 1);
            return;
        }
        updateClock();
    }
    function manual(index) {
        setPaused(true);
        go(index);
    }

    tabs.forEach((tab, i) => tab.addEventListener("click", () => manual(i)));
    previous.addEventListener("click", () => manual((requested ?? active) - 1));
    next.addEventListener("click", () => manual((requested ?? active) + 1));
    toggle.addEventListener("click", () => {
        if (paused) {
            if (elapsed >= durations[active]) resetProgress();
            setPaused(false);
        } else setPaused(true);
    });
    track.addEventListener("scroll", () => {
        scrolling = true;
        updateClock();
        if (requested === null) sync();
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 170);
    }, { passive: true });
    let touchStart = null;
    track.addEventListener("pointerdown", event => {
        touchStart = {x:event.clientX,y:event.clientY};
        if(event.pointerType === "mouse") {setPaused(true);requested=null;}
    }, { passive: true });
    track.addEventListener("pointermove", event => {
        if(!touchStart || event.pointerType === "mouse") return;
        const dx=Math.abs(event.clientX-touchStart.x),dy=Math.abs(event.clientY-touchStart.y);
        if(dx>12 && dx>dy){setPaused(true);requested=null;touchStart=null;}
    }, {passive:true});
    for(const name of ["pointerup","pointercancel"]) track.addEventListener(name,()=>{touchStart=null;},{passive:true});
    track.addEventListener("wheel", event => {
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey) {
            setPaused(true);
            requested = null;
        }
    }, { passive: true });
    track.addEventListener("pointerenter", event => {
        if (event.pointerType === "mouse" && matchMedia("(hover: hover) and (pointer: fine)").matches) { hovered = true; updateClock(); }
    }, { passive: true });
    track.addEventListener("pointerleave", event => {
        if (event.pointerType === "mouse") { hovered = false; updateClock(); }
    }, { passive: true });
    story.addEventListener("focusin", event => {
        if (!toggle.contains(event.target)) setPaused(true);
    });
    track.addEventListener("keydown", event => {
        if (event.target !== track) return;
        const moves = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: tabs.length - 1 };
        if (!Object.hasOwn(moves, event.key)) return;
        event.preventDefault();
        manual(moves[event.key]);
    });

    document.addEventListener("visibilitychange", updateClock);
    document.querySelector("#inquiry-form")?.addEventListener("focusin", () => setPaused(true));
    if (motion.addEventListener) motion.addEventListener("change", () => {
        if (motion.matches) setPaused(true);
    });
    // Pause when the carousel is out of sight, including when a visitor
    // scrolls down to the inquiry form. Resume the same remaining time.
    if (window.IntersectionObserver) {
        new IntersectionObserver(entries => {
            const entry = entries[0];
            visible = entry.isIntersecting && entry.intersectionRect.height >= Math.min(entry.boundingClientRect.height, window.innerHeight) * .20;
            updateClock();
        }, { threshold: [0, .05, .1, .15, .2, .25, .35, .5] }).observe(track);
    } else {
        const checkVisibility = () => {
            const rect = track.getBoundingClientRect();
            visible = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0)) >= Math.min(rect.height * .35, window.innerHeight * .35);
            updateClock();
        };
        window.addEventListener("scroll", checkVisibility, { passive: true });
        window.addEventListener("resize", checkVisibility, { passive: true });
        checkVisibility();
    }
    // Preserve the active panel when a phone rotates or the viewport resizes.
    if (window.ResizeObserver) {
        let lastWidth = width();
        new ResizeObserver(() => {
            if (width() === lastWidth || !width()) return;
            lastWidth = width();
            requested = null;
            track.scrollTo({ left: active * lastWidth, behavior: "instant" });
            sync();
        }).observe(track);
    }
    controls.hidden = false;
    sync();
    setPaused(paused);
});
