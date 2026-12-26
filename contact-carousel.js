/* Native touch scrolling and shared navigation; no effect on the inquiry form. */
"use strict";
document.addEventListener("DOMContentLoaded", () => {
    const story = document.querySelector(".contact-story");
    if (!story) return;
    const track = story.querySelector(".contact-story-track");
    const controls = story.querySelector(".contact-story-controls");
    const tabs = [...story.querySelectorAll("[data-story-index]")];
    const previous = story.querySelector(".contact-story-prev");
    const next = story.querySelector(".contact-story-next");
    if (!track || !controls || !tabs.length || !previous || !next) return;
    let active = 0;
    let requested = null;
    let settleTimer;
    const width = () => track.clientWidth;
    const clamp = index => Math.min(tabs.length - 1, Math.max(0, index));
    function render(index) {
        active = clamp(index);
        tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === active)));
        previous.disabled = active === 0;
        next.disabled = active === tabs.length - 1;
    }
    function sync() {
        if (width()) render(Math.round(track.scrollLeft / width()));
    }
    function settle() {
        clearTimeout(settleTimer);
        requested = null;
        sync();
    }
    function go(index) {
        requested = clamp(index);
        track.scrollTo({
            left: requested * width(),
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
        });
        render(requested);
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 220);
    }
    tabs.forEach((tab, i) => tab.addEventListener("click", () => go(i)));
    previous.addEventListener("click", () => go((requested ?? active) - 1));
    next.addEventListener("click", () => go((requested ?? active) + 1));
    track.addEventListener("scroll", () => {
        if (requested === null) sync();
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 150);
    }, { passive: true });
    track.addEventListener("pointerdown", () => { requested = null; }, { passive: true });
    track.addEventListener("keydown", event => {
        if (event.target !== track) return;
        const moves = { ArrowLeft: active - 1, ArrowRight: active + 1, Home: 0, End: tabs.length - 1 };
        if (!Object.hasOwn(moves, event.key)) return;
        event.preventDefault();
        go(moves[event.key]);
    });
    // Keep the same panel aligned when a phone rotates or viewport resizes.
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
});
