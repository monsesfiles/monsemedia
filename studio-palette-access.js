/* Same verified-owner check as the admin dashboard. No private data is stored here. */
(() => {
  'use strict';
  const workspace=document.getElementById('paletteWorkspace'), status=document.getElementById('paletteAccessStatus'), link=document.getElementById('paletteAccessLink');
  let revision=0, pending=false;
  function deny(message){workspace.hidden=true;status.hidden=false;status.textContent=message;link.hidden=false;}
  async function check(){
    const version=++revision;pending=true;workspace.hidden=true;status.hidden=false;link.hidden=true;status.textContent='Checking studio access…';
    try{
      const session=await window.MonseStudioAuth.status();
      if(session.mode==='independent'){
        if(!session.authenticated)throw Error('Sign in to Studio to use the palette generator.');
        if(version!==revision)return;
        workspace.hidden=false;status.hidden=true;link.hidden=true;return;
      }
      const client=await window.MonseAPI.deliveryClient();
      const {data,error}=await client.auth.getUser();
      if(error||!data?.user?.email_confirmed_at)throw new Error('Sign in to your studio owner account to use the palette generator.');
      const result=await client.from('studio_admins').select('user_id').eq('user_id',data.user.id).maybeSingle();
      if(result.error||!result.data)throw new Error('Studio owner access is required.');
      if(version!==revision)return;
      workspace.hidden=false;status.hidden=true;link.hidden=true;
    }catch(error){if(version===revision)deny(error?.message||'Studio access could not be verified.');}
    finally{if(version===revision)pending=false;}
  }
  check();
  window.MonseStudioAuth.status().then(session=>session.mode==='legacy'?window.MonseAPI.deliveryClient():null).then(client=>client?.auth.onAuthStateChange(event=>{
    if(event==='SIGNED_OUT'){revision++;pending=false;deny('Your studio session has ended. Sign in again.');}
    else if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED'){if(!pending)setTimeout(check,0);}
  })).catch(()=>{});
  window.addEventListener('pageshow',event=>{if(event.persisted)check();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!pending)check();});
})();

