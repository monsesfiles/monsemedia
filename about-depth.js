/* About page depth: pointer tilt, scroll depth and a closing call to action. No libraries. */
(() => {
  'use strict';
  const root = document.querySelector('.about-standalone');
  if (!root || root.dataset.depth) return;
  root.dataset.depth = '1';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');

  const img = root.querySelector('.about-portrait img');
  if (img) { img.loading = 'eager'; img.fetchPriority = 'high'; img.decoding = 'async'; }

  const hero = root.querySelector('#meet-portrait');
  function tilt(el, x, y, max) {
    const a = -y * max, b = x * max, deg = Math.hypot(a, b);
    el.style.setProperty('--mm-tilt-ax', deg ? a.toFixed(3) : '1');
    el.style.setProperty('--mm-tilt-ay', deg ? b.toFixed(3) : '0');
    el.style.setProperty('--mm-tilt-deg', deg.toFixed(2) + 'deg');
  }
  function track(el, max) {
    let frame = 0, point = null;
    el.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || calm.matches || !fine.matches) return;
      point = e;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || !point) return;
        const x = Math.max(-1, Math.min(1, (point.clientX - r.left) / r.width * 2 - 1));
        const y = Math.max(-1, Math.min(1, (point.clientY - r.top) / r.height * 2 - 1));
        tilt(el, x, y, max);
      });
    });
    el.addEventListener('pointerleave', () => { point = null; tilt(el, 0, 0, max); });
  }
  if (hero) track(hero, 5);

  if (hero && 'IntersectionObserver' in window) {
    let on = false, frame = 0;
    const update = () => {
      frame = 0;
      if (calm.matches) { root.style.setProperty('--mm-depth-p', '0'); return; }
      const r = hero.getBoundingClientRect(), vh = innerHeight || 1;
      const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
      root.style.setProperty('--mm-depth-p', p.toFixed(3));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    new IntersectionObserver(entries => {
      const visible = entries.some(e => e.isIntersecting);
      if (visible && !on) { addEventListener('scroll', onScroll, { passive: true }); on = true; update(); }
      else if (!visible && on) { removeEventListener('scroll', onScroll); on = false; }
    }).observe(hero);
  }

  const card = document.querySelector('.mm-about-cta-card');
  if (card) track(card, 4);
})();
