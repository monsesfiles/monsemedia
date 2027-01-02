/* Studio project presentation only. No uploads, no replica data, and no
   browser storage for project identifiers, notes, or comparison photos. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), w=$('workspace'), box=$('studioProjectOverview'), d=$('studioContactSheet'), display=$('studioProjectViewControls');
  if(!w||!box||!d||!display||typeof d.showModal!=='function')return;
  const phone=matchMedia('(max-width:760px)'), tabs=['photos','notes','agreement'];
  const remembered=new Map(), slots={before:null,after:null}, input=new Map([['before',$('studioCompareBefore')],['after',$('studioCompareAfter')]]);
  let viewChoice=null, current=null, tab='photos', op=0, lastLeft=0, launcher=null, revealProject=false, swipe=null, pending=null;
  const compare=$('studioCompareFrame'), range=$('studioCompareRange');
  function view(){return viewChoice||(phone.matches?'strip':'list');}
  function updateView(){
    const on=!w.hidden&&w.dataset.opsSection==='business'&&w.dataset.opsBusinessView==='projects';
    const hasCards=!!box.querySelector('.noir-project-row');
    display.hidden=!on||!hasCards;
    box.dataset.contactView=view();
    for(const b of display.querySelectorAll('[data-contact-view-choice]'))b.setAttribute('aria-pressed',String(b.dataset.contactViewChoice===view()));
    if(!on&&d.open)d.close();
    if(w.hidden)remembered.clear();
  }
  display.addEventListener('click',event=>{
    const b=event.target.closest('button[data-contact-view-choice]');
    if(!b||display.hidden)return;
    viewChoice=b.dataset.contactViewChoice;
    box.scrollLeft=0;updateView();
  });
  function paintRange(){
    const n=Number(range.value);
    compare.style.setProperty('--studio-split',n+'%');
    range.setAttribute('aria-valuetext',n+' percent before, '+(100-n)+' percent after');
  }
  function canCompare(){compare.hidden=!slots.before?.ready||!slots.after?.ready;}
  function clearSlot(which){
    const previous=slots[which];
    if(previous?.url)URL.revokeObjectURL(previous.url);
    slots[which]=null;$('studioCompareLayer'+which).replaceChildren();
  }
  function clearFiles(){
    for(const [which,field] of input){clearSlot(which);field.value='';}
    range.value='50';$('studioCompareStatus').textContent='';canCompare();paintRange();
  }
  for(const [which,field] of input){
    field.addEventListener('change',()=>{
      clearSlot(which);canCompare();$('studioCompareStatus').textContent='';
      const file=field.files?.[0];if(!file||!current||!d.open)return;
      if(!/^image\/(jpeg|png|webp|avif|gif)$/i.test(file.type)||file.size>24*1024*1024){
        field.value='';$('studioCompareStatus').textContent='Choose a JPG, PNG, WebP, AVIF, or GIF under 24 MB.';return;
      }
      const url=URL.createObjectURL(file), img=document.createElement('img'), entry={url,ready:false};
      slots[which]=entry;
      img.alt=which==='before'?'Before photo':'After photo';img.decoding='async';
      img.onload=()=>{if(slots[which]!==entry)return;entry.ready=true;canCompare();};
      img.onerror=()=>{if(slots[which]!==entry)return;clearSlot(which);field.value='';canCompare();$('studioCompareStatus').textContent='That photo couldn’t be opened on this device.';};
      $('studioCompareLayer'+which).append(img);img.src=url;
    });
  }
  range.addEventListener('input',paintRange);
  $('studioCompareClear').addEventListener('click',clearFiles);
  function presentDetails(value){
    $('studioContactNotes').textContent=value?value.notes||'No inquiry notes were saved for this project.':'The saved notes could not be loaded for this project.';
    $('studioContactAgreement').textContent=value?(value.signed?'Signature recorded.':value.hasAgreement?'Agreement prepared; waiting for signature.':'No saved agreement was found.'):'The agreement status could not be checked.';
    $('studioContactAgreementButton').hidden=!value?.hasAgreement||!current||current.recovered||!current.exact();
    $('studioContactDetailStatus').textContent='';
  }
  function load(){
    if(pending||!current||!d.open)return;
    const project=current,token=op;
    $('studioContactDetailStatus').textContent='Loading this project’s saved details…';
    pending=Promise.resolve().then(()=>project.load()).then(v=>{
      if(current===project&&token===op&&d.open)presentDetails(v);
      return v;
    },()=>{
      if(current===project&&token===op&&d.open)presentDetails(null);
      return null;
    });
  }
  function switchTab(value,remember=true){
    if(!current||!tabs.includes(value))return;
    tab=value;if(remember)remembered.set(current.id,tab);
    for(const key of tabs)$('studioContactTab-'+key).hidden=tab!==key;
    for(const b of d.querySelectorAll('[data-contact-tab]'))b.setAttribute('aria-pressed',String(b.dataset.contactTab===tab));
    if(tab!=='photos')load();
  }
  d.addEventListener('click',event=>{
    const choice=event.target.closest('button[data-contact-tab]');
    if(choice)switchTab(choice.dataset.contactTab);
  });
  d.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='touch'||event.target.closest('button,input,label,a')||!event.target.closest('.studio-contact-body'))return;
    swipe={id:event.pointerId,x:event.clientX,y:event.clientY};
  });
  d.addEventListener('pointercancel',()=>{swipe=null;});
  d.addEventListener('pointerup',event=>{
    if(!swipe||swipe.id!==event.pointerId)return;
    const dx=event.clientX-swipe.x,dy=event.clientY-swipe.y;swipe=null;
    if(Math.abs(dx)<50||Math.abs(dx)<1.5*Math.abs(dy))return;
    const next=tabs[tabs.indexOf(tab)+(dx<0?1:-1)];if(next)switchTab(next);
  });
  $('studioContactClose').addEventListener('click',()=>d.close());
  $('studioContactAgreementButton').addEventListener('click',()=>{
    if(current&&!current.recovered&&current.exact())current.openAgreement();
  });
  $('studioContactFull').addEventListener('click',async()=>{
    const project=current,token=op,b=$('studioContactFull');if(!project||project.recovered||b.disabled)return;
    b.disabled=true;$('studioContactActionStatus').textContent='Opening this project…';
    try{
      if(pending)await pending;
      if(op!==token||!d.open)return;
      const ok=await project.review();
      if(op!==token||!d.open)return;
      if(!ok||!project.exact())throw Error();
      revealProject=true;d.close();
    }catch{
      if(op===token&&d.open)$('studioContactActionStatus').textContent='Could not open that exact project. Check the records connection or try again.';
    }finally{if(op===token)b.disabled=false;}
  });
  d.addEventListener('close',()=>{
    if(d.open)return;
    op++;current=null;pending=null;swipe=null;clearFiles();
    if(revealProject){
      const h=$('studioCurrentProjectTitle');if(h){h.tabIndex=-1;h.focus({preventScroll:true});h.scrollIntoView({block:'start',behavior:'instant'});}
    }else if(!w.hidden&&launcher?.isConnected){box.scrollLeft=lastLeft;launcher.focus({preventScroll:true});}
    launcher=null;revealProject=false;
  });
  function open(record,source){
    if(w.hidden||!record?.id||d.open)return false;
    op++;current=record;launcher=source;lastLeft=box.scrollLeft;pending=null;revealProject=false;
    clearFiles();
    $('studioContactTitle').textContent=record.title;
    $('studioContactMeta').textContent=[record.stage,record.service,record.date||'Date not set'].filter(Boolean).join(' · ');
    $('studioContactNotes').textContent='';$('studioContactAgreement').textContent='';
    $('studioContactDetailStatus').textContent='';$('studioContactActionStatus').textContent='';
    $('studioContactAgreementButton').hidden=true;
    $('studioContactFull').hidden=record.recovered;$('studioContactFull').disabled=false;
    const link=$('studioContactRecords');link.hidden=!record.recovered;
    if(record.recovered)link.href='client-records.html#record-project-'+encodeURIComponent(record.id);
    const initial=remembered.get(record.id)||(/inquiry|more info/i.test(record.stage)?'notes':record.signed?'agreement':'photos');
    d.showModal();switchTab(initial,false);
    return true;
  }
  window.MonseContactSheet=Object.freeze({open,isStrip:()=>view()==='strip'});
  new MutationObserver(updateView).observe(w,{attributes:true,attributeFilter:['hidden','data-ops-section','data-ops-business-view']});
  new MutationObserver(updateView).observe(box,{childList:true});
  phone.addEventListener?.('change',updateView);
  window.addEventListener('pagehide',()=>{if(d.open)d.close();clearFiles();remembered.clear();});
  updateView();
})();
