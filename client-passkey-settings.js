/* Native client passkey settings; browser-only, no persistent credentials. */
document.addEventListener('DOMContentLoaded',()=>{
 const helper=window.MonseClientPasskeys,section=document.getElementById('passkeys');
 if(!section||!helper?.supported())return;
 const form=document.getElementById('clientPasskeyForm'),fields=document.getElementById('clientPasskeyFields'),password=document.getElementById('clientPasskeyPassword'),label=document.getElementById('clientPasskeyLabel'),list=document.getElementById('clientPasskeyList'),status=document.getElementById('clientPasskeyStatus');
 let busy=false,live=true,enabled=false;
 const message=s=>status.textContent=s;
 function lock(value){busy=value;fields.disabled=value||!enabled;for(const b of list.querySelectorAll('button'))b.disabled=value;}
 function render(keys){
  list.replaceChildren();
  if(!keys.length){const p=document.createElement('p');p.textContent='No passkeys added yet.';list.append(p);return;}
  for(const k of keys){
   const box=document.createElement('div'),name=document.createElement('p'),button=document.createElement('button');
   name.textContent=k.label||'Passkey';button.type='button';button.className='secondary';button.textContent='Remove';box.append(name,button);list.append(box);
   button.onclick=async()=>{
    if(busy||!live||!enabled)return;
    if(!password.value){message('Enter your current password above to remove a passkey.');password.focus();return;}
    if(!confirm('Remove this passkey and sign out all current client sessions?'))return;
    const current=password.value;password.value='';lock(true);
    try{await helper.revoke(k.id,current);location.assign('client.html');}
    catch(err){if(live)message(err.message);}
    finally{if(live)lock(false);}
   };
  }
 }
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!live||!enabled||!form.reportValidity())return;
  const current=password.value,name=label.value;password.value='';lock(true);message('Follow the instructions on your device.');
  try{const result=await helper.register(current,name);if(live){render(result.keys||[]);label.value='';message('Passkey added. You can now use it to sign in.');}}
  catch(err){if(live)message(err.message);}
  finally{if(live)lock(false);}
 };
 window.addEventListener('pagehide',()=>{live=false;enabled=false;password.value='';label.value='';list.replaceChildren();section.hidden=true;lock(true);});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 void (async()=>{try{const state=await helper.status();if(!live||!state.authenticated)return;enabled=true;section.hidden=false;render((await helper.list()).keys||[]);lock(false);}catch{if(live&&enabled){message('Passkey service unavailable. You can still use your password.');lock(true);}}})();
});
