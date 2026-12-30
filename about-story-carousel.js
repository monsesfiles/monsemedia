/* Native swipe, arrow navigation and content-aware height for the About story. */
"use strict";
(() => {
    const carousel = document.querySelector("#about-story.story-carousel");
    if (!carousel) return;
    const track = carousel.querySelector(".story-carousel-track");
    const slides = Array.from(track.querySelectorAll(".story-carousel-slide"));
    const prev = carousel.querySelector("[data-story-prev]");
    const next = carousel.querySelector("[data-story-next]");
    const count = carousel.querySelector("[data-story-count]");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let active = 0;
    let frame = 0;
    let width = track.clientWidth;
    let requested = null;
    let settleTimer = 0;

    const fit = () => {
        carousel.style.setProperty("--story-slide-height", slides[active].offsetHeight + "px");
    };

    function select(index) {
        const changed = index !== active;
        active = index;
        const focused = document.activeElement;
        // Do not leave keyboard focus inside a panel that is becoming inactive.
        if (slides.some((slide, i) => i !== active && slide.contains(focused))) {
            track.focus({preventScroll:true});
        }
        slides.forEach((slide, i) => { slide.inert = i !== active; });
        prev.disabled = active === 0;
        next.disabled = active === slides.length - 1;
        if (changed) {
            count.textContent = (active + 1) + " / " + slides.length;
            if (focused === next && next.disabled) prev.focus({preventScroll:true});
            else if (focused === prev && prev.disabled) next.focus({preventScroll:true});
        }
        fit();
    }

    function move(index) {
        if (index < 0 || index >= slides.length) return;
        requested = index;
        select(index);
        track.scrollTo({left: index * track.clientWidth, behavior: reduced.matches ? "auto" : "smooth"});
        // Native scroll events reconcile the state in case a swipe interrupts the animation.
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 650);
    }

    function settle() {
        if (!track.clientWidth) return;
        requested = null;
        select(Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth))));
    }

    prev.addEventListener("click", () => move(active - 1));
    next.addEventListener("click", () => move(active + 1));
    track.addEventListener("keydown", event => {
        if (event.target !== track) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            move(active + (event.key === "ArrowRight" ? 1 : -1));
        }
    });
    track.addEventListener("scroll", () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            if (!track.clientWidth) return;
            const i = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
            if (requested === null) select(i);
            else if (i === requested) { requested = null; select(i); }
            clearTimeout(settleTimer);
            settleTimer = setTimeout(settle, 160);
        });
    }, {passive:true});
    track.addEventListener("touchstart", () => {requested = null;}, {passive:true});
    if (window.ResizeObserver) {
        const observer = new ResizeObserver(() => {
            const now = track.clientWidth;
            if (now !== width) {
                width = now;
                track.scrollTo({left: active * width, behavior:"auto"});
            }
            fit();
        });
        slides.forEach(slide => observer.observe(slide));
        observer.observe(track);
    } else {
        window.addEventListener("resize", () => {
            width = track.clientWidth;
            track.scrollTo({left: active * width, behavior:"auto"});
            fit();
        });
    }
    function openLinkedStory() {
        if (location.hash !== "#read-my-story") return;
        requested = null;
        select(1);
        track.scrollTo({left: track.clientWidth, behavior: "instant"});
    }
    track.scrollLeft = 0;
    select(0);
    openLinkedStory();
    window.addEventListener("hashchange", openLinkedStory);
    carousel.classList.add("is-ready");
})();
