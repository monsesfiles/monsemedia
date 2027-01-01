/* Presentation only. Every file and action comes from the authorized gallery view. */
(function () {
  const node = (tag, cls, copy) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (copy) el.textContent = copy;
    return el;
  };
  const button = (copy, cls, handler) => {
    const el = node("button", cls, copy);
    el.type = "button";
    el.addEventListener("click", handler);
    return el;
  };
  function mount({ host, files, cover, load, open, grid, favorites, toggleFavorite, download, more, notice, save, canSave }) {
    if (!host || !files.length) return null;
    const root = node("section", "mm-mirror-hall");
    const es = () => document.documentElement.lang.toLowerCase().startsWith("es");
    const t = (en, sp) => es() ? sp : en;
    root.setAttribute("aria-label", "Mirror Hall");
    const toolbar = node("div", "mm-mirror-toolbar");
    toolbar.append(button(t("View grid","Ver cuadrícula"), "", grid));
    if (favorites) toolbar.append(button(t("Favorites","Favoritas"), "", favorites));
    if (download) {download.classList.add("mm-mirror-download"); toolbar.append(download);}
    const eyebrow = node("p", "mm-mirror-eyebrow", t("MONSE MEDIA / PRIVATE COLLECTION","MONSE MEDIA / COLECCIÓN PRIVADA"));
    const title = node("h3", "mm-mirror-title", "Mirror Hall");
    const hint = node("p", "mm-mirror-hint", t("Swipe or use the arrows · Tap the center photo to open","Desliza o usa las flechas · Toca la foto central para abrirla"));
    const stage = node("div", "mm-mirror-stage");
    const rail = node("div", "mm-mirror-rail");
    const footer = node("div", "mm-mirror-footer");
    const position = node("span", "mm-mirror-position");
    position.setAttribute("aria-live","polite");
    const heart = toggleFavorite ? button("♡", "mm-mirror-heart", () => {
      const file=files[index]; if (file) toggleFavorite(file);
    }) : null;
    const prev = button("‹", "mm-mirror-arrow", () => step(-1));
    prev.setAttribute("aria-label",t("Previous photo","Foto anterior"));
    const next = button("›", "mm-mirror-arrow", () => step(1));
    next.setAttribute("aria-label",t("Next photo","Foto siguiente"));
    const middle=node("div","mm-mirror-info");
    middle.append(position);
    if (heart) middle.append(heart);
    footer.append(prev,middle,next);
    stage.append(rail,footer);
    root.append(toolbar);
    if (download || save) root.append(node("p", "mm-mirror-deadline gallery-ai-usage", "AI editing or alteration is not permitted without prior written permission from Monse Media."));
    if (notice && !notice.hidden) {notice.classList.add("mm-mirror-deadline");root.append(notice);}
    root.append(eyebrow,title,hint,stage);
    const saveBar=node("div","mm-mirror-save-bar");
    const saveStatus=node("p","mm-mirror-save-status");
    saveStatus.setAttribute("role","status");
    if(save){
      const label=t("Save to Camera Roll","Guardar en Fotos");
      const control=button(label,"mm-mirror-save",async()=>{
        if(control.disabled || (canSave && !canSave(files[index])))return;
        control.disabled=true;
        control.textContent=t("Preparing photo…","Preparando foto…");
        saveStatus.textContent="";
        try { await save(files[index]); }
        catch(error){saveStatus.textContent=error?.message||t("Could not prepare the original. Try again.","No se pudo preparar la foto. Intenta otra vez.");}
        finally {control.disabled=false;control.textContent=label;}
      });
      saveBar.append(control,saveStatus);
      root.append(saveBar);
    }
    if (more) root.append(button(t("More gallery options","Más opciones de la galería"),"mm-mirror-more",more));
    host.append(root);

    let index = Math.max(0, files.indexOf(cover)), destroyed = false, swallow = 0;
    const spots = new Map();
    const mobile = matchMedia("(max-width: 620px)");
    const pad = value => String(value).padStart(2,"0");
    const wanted = offset => ((index+offset)%files.length+files.length)%files.length;
    const queue = [];
    let inflight = 0;
    function drain() {
      while (!destroyed && inflight < 3 && queue.length) {
        const item=queue.shift();
        if (!item.card.isConnected) continue;
        inflight++;
        Promise.resolve().then(() => {
          if(!item.card.isConnected || destroyed) return;
          return load(item.image,files[item.at]);
        }).then(() => {
          if (item.card.isConnected && !destroyed) item.card.dataset.ready="true";
        }).catch(() => {
          if (item.card.isConnected) item.card.dataset.ready="failed";
        }).finally(() => {inflight--;drain();});
      }
    }
    function card(at) {
      const photo = node("img", "mm-mirror-photo");
      photo.alt=""; photo.draggable=false; photo.decoding="async"; photo.referrerPolicy="no-referrer";
      const frame = node("span", "mm-mirror-frame");
      const number = node("span", "mm-mirror-number", pad(at+1));
      const tile = button("", "mm-mirror-card", () => {
        if (Date.now() < swallow) return;
        if (index !== at) {index=at;draw();return;}
        open(files[at],tile);
      });
      frame.append(photo); tile.append(number,frame);
      rail.append(tile);
      const item = {card:tile,image:photo,at};
      queue.push(item);
      return item;
    }
    function sync() {
      if(save) saveBar.hidden=Boolean(canSave&&!canSave(files[index]));
      if (!heart) return;
      const favorite=!!files[index].favorite;
      heart.textContent=favorite?"♥":"♡";
      heart.setAttribute("aria-pressed",String(favorite));
      heart.setAttribute("aria-label",favorite?t("Remove favorite","Quitar de favoritas"):t("Add to favorites","Añadir a favoritas"));
      heart.title=heart.getAttribute("aria-label");
    }
    function draw() {
      const offsets=[0,-1,1,-2,2].slice(0,Math.min(files.length,mobile.matches?3:5));
      const visible = new Set(offsets.map(wanted));
      for(const [at,item] of spots) if(!visible.has(at)){item.card.remove();item.image.removeAttribute("src");spots.delete(at);}
      for(const offset of offsets) {
        const at=wanted(offset);
        if (!spots.has(at)) spots.set(at,card(at));
        const tile=spots.get(at).card;
        tile.dataset.offset=String(offset);
        tile.style.setProperty("--slot",String(offset));
        tile.setAttribute("aria-label",(offset?t("Focus photo ","Centrar foto "):t("Open photo ","Abrir foto "))+(at+1));
        tile.tabIndex=offset===0?0:-1;
      }
      position.textContent=pad(index+1)+" / "+pad(files.length);
      prev.disabled=next.disabled=files.length<2;
      sync();
      drain();
    }
    function step(dir){if(files.length>1){index=wanted(dir);draw();}}
    function key(e) {
      if (e.key!=="ArrowLeft"&&e.key!=="ArrowRight") return;
      e.preventDefault();
      step(e.key==="ArrowLeft"?-1:1);
      if (e.target.classList.contains("mm-mirror-card")) spots.get(index)?.card.focus();
    }
    stage.addEventListener("keydown",key);
    let touch;
    rail.addEventListener("touchstart", e => {touch=e.touches.length===1?[e.touches[0].clientX,e.touches[0].clientY]:null;}, {passive:true});
    rail.addEventListener("touchcancel", () => {touch=null;}, {passive:true});
    rail.addEventListener("touchend", e => {
      if (!touch) return;
      const x=e.changedTouches[0].clientX-touch[0], y=e.changedTouches[0].clientY-touch[1];
      touch=null;
      if (Math.abs(x)>38 && Math.abs(x)>Math.abs(y)*1.3) {swallow=Date.now()+420;step(x<0?1:-1);}
    }, {passive:true});
    mobile.addEventListener?.("change",draw);
    draw();
    return {sync,focus(){root.querySelector(".mm-mirror-toolbar button")?.focus({preventScroll:true});root.scrollIntoView({block:"start"});},destroy(){destroyed=true;mobile.removeEventListener?.("change",draw);root.remove();for(const item of spots.values()) item.image.removeAttribute("src");spots.clear();queue.length=0;}};
  }
  window.MonseMirrorHall = Object.freeze({mount});
})();
