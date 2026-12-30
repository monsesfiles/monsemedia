/* =============================================================
   MONSE MEDIA | ONE MANILA FOLDER, ONE CONTINUOUS STORY
   10 photos -> 3 real logo pieces -> explanatory paper -> logo reassembles
   Replace the OLD js/archive.js with this entire file.
   No libraries required.
   ============================================================= */
(() => {
  const section = document.querySelector('#mm-files');
  if (!section) return;

  const pin = section.querySelector('.mm-files-pin');
  const scene = section.querySelector('.mm-files-scene');
  const folder = section.querySelector('.mm-upright-folder');
  const cards = [...section.querySelectorAll('.mm-files-photo')];
  const story = section.querySelector('.mm-mark-story');
  const paper = story?.querySelector('.mm-mark-story-copy');
  const visual = story?.querySelector('.mm-mark-visual');
  const pieces = story ? [...story.querySelectorAll('.mm-mark-piece')] : [];
  const guides = story ? [...story.querySelectorAll('.mm-mark-graph, .mm-mark-ring')] : [];
  const indexes = story ? [...story.querySelectorAll('.mm-mark-index')] : [];
  const timeline = story?.querySelector('.mm-mark-timeline');
  const progressBar = section.querySelector('.mm-files-progress-bar');
  const progressLabel = section.querySelector('.mm-files-progress-label');
  const continueButton = section.querySelector('.mm-files-continue');
  const hint = section.querySelector('[data-archive-hint]');
  const tourButton = section.querySelector('[data-archive-tour]');
  const mobile = window.matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse) and (max-width: 980px)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const prefersCompact = () => section.hasAttribute('data-archive-compact') || mobile.matches;
  const compact = () => prefersCompact() && !section.classList.contains('is-archive-tour');
  if (!pin || !scene || !folder || !story || !paper || !visual || pieces.length !== 3 || cards.length !== 10) return;

  // If the demo SVG pictures are absent, look for JPG/PNG images with
  // the same names. Completely different filenames must be edited in HTML.
  cards.forEach(card => {
    const img = card.querySelector('img');
    if (!img) return;
    const original = img.getAttribute('src') || '';
    const stem = original.replace(/\.(svg|jpg|jpeg|png|webp)$/i, '');
    const originalExt = (original.match(/\.([^.]+)$/) || [,'svg'])[1];
    const extensions = [...new Set([originalExt,'jpg','png','jpeg','webp','JPG','PNG','svg'])];
    let next = 1;
    img.addEventListener('error', () => {
      if (next < extensions.length) img.src = `${stem}.${extensions[next++]}`;
      else console.warn('Missing image:', stem, '— check the filename in images/.');
    });
  });

  const clamp = (v,a=0,b=1) => Math.min(b, Math.max(a,v));
  const ease = t => 1 - Math.pow(1 - clamp(t),3);
  const part = (p,start,end) => ease((p-start)/(end-start));
  let dims = null;
  let rafId = 0;
  let syncArchiveMode = () => {};

  function measure() {
    syncArchiveMode();
    if(compact()){
      dims=null;
      section.style.removeProperty('height');
      section.style.setProperty('--mf-open','0');
      for(const card of cards){card.tabIndex=-1;card.setAttribute('aria-hidden','true');}
      return;
    }
    if(continueButton)continueButton.firstChild.textContent=prefersCompact()?'Exit scroll tour':'Skip animation';
    // Clear transforms to measure destinations rather than animated positions.
    paper.style.transform = 'none';
    pieces.forEach(piece => {piece.style.transform='none';});
    section.style.height = `${Math.max(3500,pin.offsetHeight * 8.2)}px`;
    const sr = scene.getBoundingClientRect();
    const fr = folder.getBoundingClientRect();
    const cr = paper.getBoundingClientRect();
    const vr = visual.getBoundingClientRect();
    const first = cards[0];
    // Start every photo physically INSIDE the upright folder's pocket.
    // Its full height fits inside the folder before it begins sliding right.
    const photoWidth = first.offsetWidth;
    const photoHeight = first.offsetHeight;
    const pocketX = Math.min(
      fr.left - sr.left + fr.width * .63 - photoWidth / 2,
      fr.right - sr.left - photoWidth - 3
    );
    const pocketY = fr.top - sr.top + Math.max(
      5,
      (fr.height - photoHeight) * .45
    );
    dims = {
      stageWidth: sr.width,
      stageHeight: sr.height,
      startX: pocketX,
      startY: pocketY,
      step: Math.max(110, photoWidth * .80),
      // Logo parts and paper fly out from the SAME interior pocket.
      sourceX: fr.left + fr.width * .63,
      sourceY: fr.top + fr.height * .40,
      paperX: cr.left + cr.width / 2,
      paperY: cr.top + cr.height / 2,
      logoX: vr.left + vr.width / 2,
      logoY: vr.top + vr.height / 2,
      photoWidth: photoWidth
    };
    update();
  }

  function update() {
    if (!dims) return;
    const available = Math.max(1,section.offsetHeight-pin.offsetHeight);
    const progress = clamp(-section.getBoundingClientRect().top/available);

    // 0–10% open cover; 10–52% release 10 photos; 52–61% clear them.
    const open = part(progress,0,.105);
    section.style.setProperty('--mf-open',open.toFixed(4));
    // Keep the upright folder visible while EVERY other element exits it.
    folder.style.opacity = '1';

    const phase = clamp((progress-.105)/.405)*cards.length;
    const photoFade = 1-part(progress,.515,.605);
    cards.forEach((card,i) => {
      const age = phase - i;
      const appeared = age > .03;
      // At age 0 the photo is hidden inside the manila pocket.
      // It travels sideways out of the folder's right edge, never up
      // from the bottom of the section.
      const slide = Math.max(0, age);
      const emergence = ease(Math.min(1, slide));
      const x = dims.startX + slide * dims.step;
      const y = dims.startY - emergence * 13 + Math.sin(i * 1.7) * emergence * 6;
      const angle = parseFloat(card.style.getPropertyValue('--photo-rotate')) || 0;
      const scale = .88 + .12 * emergence;
      card.style.transform = `translate3d(${x}px,${y}px,0) rotate(${angle * emergence}deg) scale(${scale})`;
      card.style.opacity = String(clamp(age * 3.2) * photoFade);
      card.style.zIndex=String(100-i);
      const clickable=appeared && photoFade>.35 && x<dims.stageWidth+dims.photoWidth;
      card.classList.toggle('is-visible',clickable);
      card.tabIndex=clickable?0:-1;
      if(clickable)card.removeAttribute('aria-hidden');else card.setAttribute('aria-hidden','true');
    });

    // 61% onwards: NOTHING cuts to a new screen.
    // All three actual M shapes start at the folder and fly to their
    // exact same-size overlay destinations, one after another.
    story.style.visibility=progress>.60?'visible':'hidden';
    story.style.opacity='1';
    const split=part(progress,.875,.933)*(1-part(progress,.935,.992));
    const spreadX=Math.min(115,dims.stageWidth*.11);
    const spreadY=Math.min(72,dims.stageHeight*.12);
    const offsets=[[-spreadX,-spreadY,-9],[spreadX*.23,0,4],[spreadX,spreadY,8]];
    pieces.forEach((piece,i)=>{
      const fly=part(progress,.605+i*.052,.744+i*.052);
      const dx=dims.sourceX-dims.logoX;
      const dy=dims.sourceY-dims.logoY;
      const [sx,sy,angle]=offsets[i];
      piece.style.transform=`translate3d(${dx*(1-fly)+sx*split}px,${dy*(1-fly)+sy*split}px,0) rotate(${(i-1)*-19*(1-fly)+angle*split}deg) scale(${.07+.93*fly})`;
      piece.style.opacity=String(clamp((fly-.07)*2.1));
    });

    // The explanatory design sheet comes from inside the SAME folder.
    const paperFly=part(progress,.735,.875);
    const paperDx=dims.sourceX-dims.paperX;
    const paperDy=dims.sourceY-dims.paperY;
    paper.style.transform=`translate3d(${paperDx*(1-paperFly)}px,${paperDy*(1-paperFly)}px,0) rotate(${-11*(1-paperFly)}deg) scale(${.08+.92*paperFly})`;
    paper.style.opacity=String(clamp((paperFly-.08)*1.5));

    const guideReveal=part(progress,.81,.92);
    guides.forEach(g=>g.style.opacity=String(guideReveal*.55));
    indexes.forEach((el,i)=>el.style.opacity=String(part(progress,.88+i*.01,.92+i*.01)*split));
    if(timeline) timeline.style.opacity=String(part(progress,.9,.95));

    if(progressLabel){
      if(progress<.605) {
        const count=Math.max(1,Math.min(10,Math.ceil(phase)));
        progressLabel.innerHTML=`${String(count).padStart(2,'0')} <i>/</i> 10`;
      } else {
        const count=Math.max(1,Math.min(3,Math.ceil(part(progress,.605,.86)*3)));
        progressLabel.innerHTML=`${String(count).padStart(2,'0')} <i>/</i> 03`;
      }
    }
    if(progressBar) progressBar.style.width=`${(progress*100).toFixed(1)}%`;
    if(hint) hint.textContent=progress<.58?(prefersCompact()?'Scroll to play the tour':'Or scroll for the animated tour'):'From the archive / The three M’s';
  }

  function requestUpdate(){
    if(rafId)return;
    rafId=requestAnimationFrame(()=>{rafId=0;update();});
  }
  function continueNormally(){
    if(prefersCompact()&&section.classList.contains('is-archive-tour')){
      section.classList.remove('is-archive-tour');
      measure();
      section.scrollIntoView({block:'start',behavior:'instant'});
      tourButton?.focus({preventScroll:true});
      return;
    }
    const end=section.getBoundingClientRect().top+window.scrollY+section.offsetHeight;
    window.scrollTo({top:end+2,behavior:'auto'});
  }
  const viewer=document.querySelector('#mm-archive-viewer');
  const print=viewer?.querySelector('[data-archive-print]');
  const image=viewer?.querySelector('[data-archive-image]');
  const imageError=viewer?.querySelector('[data-archive-error]');
  const counter=viewer?.querySelector('[data-archive-count]');
  const close=viewer?.querySelector('[data-archive-close]');
  const openers=[...section.querySelectorAll('[data-archive-open]')];
  if(viewer&&print&&image&&imageError&&counter&&close&&typeof viewer.showModal==='function'){
    let current=0,opener=null,drag=null;
    const clearDrag=()=>{drag=null;print.classList.remove('is-dragging');print.style.removeProperty('--archive-drag');};
    const show=index=>{
      current=(index+cards.length)%cards.length;
      const source=cards[current].querySelector('img');
      imageError.hidden=true;image.hidden=false;
      image.alt=source?.alt||'Archive photo '+(current+1);
      image.src=source?.currentSrc||source?.src||'';
      counter.textContent='Photo '+(current+1)+' of '+cards.length;
      clearDrag();
    };
    const openAt=(index,button)=>{
      if(viewer.open)return;
      opener=button;show(index);viewer.showModal();close.focus({preventScroll:true});
    };
    image.addEventListener('error',()=>{if(viewer.open){image.hidden=true;imageError.hidden=false;}});
    const tray=section.querySelector('#mm-archive-tray'),track=tray?.querySelector('[data-tray-track]');
    const trayCount=tray?.querySelector('[data-tray-count]'),prev=tray?.querySelector('[data-tray-prev]'),next=tray?.querySelector('[data-tray-next]');
    const canUnfold=Boolean(tray&&track&&trayCount&&prev&&next);
    const captionOpen=openers.find(b=>b.classList.contains('mm-archive-open'));
    let trayCards=[],trayIndex=0,scrollFrame=0;
    const noteIndex=index=>{
      trayIndex=index;
      const label='Print '+(index+1)+' of '+cards.length;
      if(trayCount.textContent!==label)trayCount.textContent=label;
      // Keep the focused direction control available, also at either end.
      prev.setAttribute('aria-disabled',String(index===0));
      next.setAttribute('aria-disabled',String(index===cards.length-1));
    };
    const choosePrint=(index,behavior=reduced.matches?'instant':'smooth')=>{
      const i=clamp(index,0,cards.length-1),card=trayCards[i];
      if(!card)return;
      track.scrollTo({left:card.offsetLeft+(card.offsetWidth-track.clientWidth)/2,behavior});
      noteIndex(i);
    };
    const buildTray=()=>{
      if(trayCards.length)return;
      trayCards=cards.map((card,index)=>{
        const original=card.querySelector('img'),button=document.createElement('button'),photo=document.createElement('img'),serial=document.createElement('span');
        button.type='button';button.className='mm-archive-loose-print';button.setAttribute('aria-haspopup','dialog');
        button.setAttribute('aria-label','Open print '+(index+1)+' of '+cards.length+' full-size');
        photo.alt='';photo.loading='lazy';photo.decoding='async';photo.draggable=false;
        photo.src=original?.currentSrc||original?.src||'';
        serial.textContent=String(index+1).padStart(2,'0')+' / '+cards.length;
        button.append(photo,serial);button.addEventListener('click',()=>openAt(index,button));return button;
      });
      track.append(...trayCards);
    };
    const setTray=open=>{
      if(!canUnfold)return;
      if(open)buildTray();
      section.classList.toggle('is-archive-unfolded',open);
      tray.hidden=!open;
      if(open)choosePrint(trayIndex,'instant');
      syncArchiveMode();
    };
    syncArchiveMode=()=>{
      if(!canUnfold)return;
      const inline=compact();
      if(!inline&&!tray.hidden){
        section.classList.remove('is-archive-unfolded');
        tray.hidden=true;
      }
      const open=inline&&!tray.hidden;
      for(const b of openers){
        b.setAttribute('aria-controls',inline?tray.id:viewer.id);
        if(inline){
          b.removeAttribute('aria-haspopup');b.setAttribute('aria-expanded',String(open));
        }else{
          b.setAttribute('aria-haspopup','dialog');b.removeAttribute('aria-expanded');
        }
        if(b===captionOpen){
          b.firstChild.textContent=open?'Close folder ':'Open folder ';
          b.querySelector('span').textContent=open?'−':'↗';
        }else b.setAttribute('aria-label',open?'Close the Monse Media photo archive':'Open the Monse Media photo archive');
      }
    };
    if(canUnfold){
      const step=delta=>choosePrint(trayIndex+delta);
      prev.addEventListener('click',()=>{if(trayIndex>0)step(-1);});
      next.addEventListener('click',()=>{if(trayIndex<cards.length-1)step(1);});
      track.addEventListener('scroll',()=>{
        if(scrollFrame)return;
        scrollFrame=requestAnimationFrame(()=>{
          scrollFrame=0;if(tray.hidden)return;
          const middle=track.scrollLeft+track.clientWidth/2;
          let i=0,distance=Infinity;
          trayCards.forEach((c,n)=>{const d=Math.abs(c.offsetLeft+c.offsetWidth/2-middle);if(d<distance){distance=d;i=n;}});
          noteIndex(i);
        });
      },{passive:true});
      tray.addEventListener('keydown',e=>{
        if(e.altKey||e.ctrlKey||e.metaKey)return;
        if(e.key==='Escape'){e.preventDefault();setTray(false);captionOpen?.focus({preventScroll:true});}
        else if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
          e.preventDefault();const i=e.key==='Home'?0:e.key==='End'?cards.length-1:trayIndex+(e.key==='ArrowLeft'?-1:1);
          choosePrint(i,'instant');
          if(track.contains(document.activeElement))trayCards[clamp(i,0,cards.length-1)]?.focus({preventScroll:true});
        }
      });
    }
    openers.forEach(b=>b.addEventListener('click',()=>{
      if(!compact()||!canUnfold){openAt(0,b);return;}
      const open=tray.hidden;setTray(open);
      if(open)requestAnimationFrame(()=>{
        const heading=tray.querySelector('h3');
        if(!tray.hidden&&heading&&heading.getBoundingClientRect().bottom>window.innerHeight-20)heading.scrollIntoView({block:'nearest',behavior:'instant'});
      });
    }));

    cards.forEach((b,index)=>b.addEventListener('click',()=>openAt(index,b)));
    viewer.querySelector('[data-archive-prev]')?.addEventListener('click',()=>show(current-1));
    viewer.querySelector('[data-archive-next]')?.addEventListener('click',()=>show(current+1));
    close.addEventListener('click',()=>viewer.close());
    viewer.addEventListener('close',()=>{
      clearDrag();image.removeAttribute('src');
      (opener?.isConnected&&opener.tabIndex>=0&&opener.getClientRects().length?opener:openers[0])?.focus({preventScroll:true});opener=null;
    });
    viewer.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      const byKey={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:cards.length-1};
      if(Object.hasOwn(byKey,e.key)){e.preventDefault();show(byKey[e.key]);}
    });
    print.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||drag)return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
      print.setPointerCapture(e.pointerId);
    });
    print.addEventListener('pointermove',e=>{
      if(drag?.id!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy)){
        print.classList.add('is-dragging');
        print.style.setProperty('--archive-drag',clamp(dx*.55,-88,88)+'px');
      }
    });
    print.addEventListener('pointerup',e=>{
      if(drag?.id!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.abs(dx)>=36&&Math.abs(dx)>Math.abs(dy)*1.25)show(current+(dx<0?1:-1));else clearDrag();
    });
    print.addEventListener('pointercancel',clearDrag);
    print.addEventListener('lostpointercapture',clearDrag);
  }else{
    openers.forEach(b=>{b.hidden=true;});
    cards.forEach(c=>c.addEventListener('click',continueNormally));
  }
  continueButton?.addEventListener('click',continueNormally);
  tourButton?.addEventListener('click',()=>{
    if(!compact()||reduced.matches)return;
    section.classList.add('is-archive-tour');
    measure();
    section.scrollIntoView({block:'start',behavior:'instant'});
    continueButton?.focus({preventScroll:true});
    requestUpdate();
  });
  if(reduced.matches){
    section.style.height='100vh';
    section.style.setProperty('--mf-open','1');
    cards.forEach(c=>{c.style.opacity='0'; c.tabIndex=-1;});
    story.style.visibility='visible';story.style.opacity='1';
    paper.style.transform='none';paper.style.opacity='1';
    pieces.forEach(p=>{p.style.transform='none';p.style.opacity='1';});
    guides.forEach(g=>g.style.opacity='.35');
    if(compact())measure();
    return;
  }
  window.addEventListener('scroll',requestUpdate,{passive:true});
  window.addEventListener('resize',measure);
  window.addEventListener('load',measure);
  document.fonts?.ready?.then(measure);
  measure();
})();
