/* Rehome existing controls only while Finance is the visible private section. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),workspace=$('workspace'),panel=$('studioFinances'),disclosure=$('financeReserveStudioTools');
 const actions=$('financeReserveStudioActions'),audio=$('financeReserveAudioControls'),connection=$('financeReserveConnection'),music=$('adminEntranceMusic');
 if(!workspace||!panel||!disclosure||!actions||!audio||!connection||!music)return;
 const toggle=$('adminMusicToggle'),volume=$('adminMusicVolume')?.closest('label');
 const move=[
  [workspace.querySelector('.noir-topbar-actions'),actions],
  [toggle,audio],[volume,audio],[$('studioDataConnection'),connection],
 ].filter(([node])=>node);
 if(!move.length)return;
 function place(){
  const on=!workspace.hidden&&!workspace.classList.contains('hidden')&&workspace.dataset.opsSection==='finances';
  if(on===(workspace.dataset.reserveShell==='true'))return;
  if(on){
   for(const entry of move){
    const [node,slot]=entry;
    const marker=document.createComment('Studio control home');
    node.before(marker);entry[2]=marker;slot.append(node);
   }
   workspace.dataset.reserveShell='true';
  }else{
   for(const [node,,marker] of move)if(marker?.isConnected)marker.replaceWith(node);
   disclosure.open=false;
   delete workspace.dataset.reserveShell;
  }
 }
 new MutationObserver(place).observe(workspace,{attributes:true,attributeFilter:['hidden','class','data-ops-section']});
 place();
})();