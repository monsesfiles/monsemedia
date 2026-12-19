/* Enhance the existing contact page without intercepting form submissions. */
"use strict";
document.addEventListener("DOMContentLoaded",()=>{
    if(!document.body.classList.contains("contact-page")||!window.IntersectionObserver||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const selectors=".contact-main h2,.contact-process h2,.contact-map-heading h2,.contact-process .process-left";
    const observer=new IntersectionObserver(entries=>{
        for(const entry of entries){
            if(!entry.isIntersecting)continue;
            entry.target.classList.add(entry.target.classList.contains("process-left")?"contact-timeline-reveal":"contact-heading-reveal");
            observer.unobserve(entry.target);
        }
    },{threshold:.12});
    document.querySelectorAll(selectors).forEach(node=>observer.observe(node));
});
