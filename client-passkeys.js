/* Native WebAuthn presentation helpers. No credentials or tokens in browser storage. */
(()=>{
'use strict';
const supported=()=>location.origin==='https://monsemedia.pages.dev'&&window.isSecureContext&&typeof PublicKeyCredential!=='undefined'&&!!navigator.credentials?.create&&!!navigator.credentials?.get;
const enc=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const dec=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const descriptors=value=>value?.map(k=>({...k,id:dec(k.id)}));
async function api(data){
  const r=await fetch('/api/client-passkeys',{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
  let v;try{v=await r.json();}catch{throw Error('Passkey service is unavailable. Use your client password.');}
  if(!r.ok)throw Error(v.error||'Passkey service is unavailable. Use your client password.');
  return v;
}
function serialize(c,registration){
  if(!c||c.type!=='public-key')throw Error('No passkey was returned.');
  const r=c.response;
  const response={clientDataJSON:enc(r.clientDataJSON)};
  if(registration){
    response.attestationObject=enc(r.attestationObject);
    if(r.getTransports)response.transports=r.getTransports();
  }else{
    response.authenticatorData=enc(r.authenticatorData);
    response.signature=enc(r.signature);
    if(r.userHandle)response.userHandle=enc(r.userHandle);
  }
  return {id:c.id,rawId:enc(c.rawId),type:c.type,response,clientExtensionResults:c.getClientExtensionResults(),...(c.authenticatorAttachment?{authenticatorAttachment:c.authenticatorAttachment}:{})};
}
function friendly(e){
  if(['NotAllowedError','AbortError'].includes(e?.name))return Error('Passkey request was canceled, timed out, or no matching passkey is available. You can use your password.');
  if(e?.name==='InvalidStateError')return Error('This passkey is already registered. Use another device or sign in with it.');
  if(e?.name==='SecurityError')return Error('Open Monse Media Client Space directly in Safari, Chrome, or a supported browser.');
  return e;
}
async function register(password,label){
  if(!supported())throw Error('Open the production Client Space in a browser that supports passkeys.');
  const {options,token}=await api({action:'register-start',password,label});
  password='';
  try{
    const publicKey=PublicKeyCredential.parseCreationOptionsFromJSON?PublicKeyCredential.parseCreationOptionsFromJSON(options):{...options,challenge:dec(options.challenge),user:{...options.user,id:dec(options.user.id)},excludeCredentials:descriptors(options.excludeCredentials)};
    const c=await navigator.credentials.create({publicKey});
    return await api({action:'register-finish',token,response:serialize(c,true)});
  }catch(e){throw friendly(e);}
}
async function login(){
  if(!supported())throw Error('This browser does not support client passkeys. Use your password.');
  const {options,token}=await api({action:'login-start'});
  try{
    const publicKey=PublicKeyCredential.parseRequestOptionsFromJSON?PublicKeyCredential.parseRequestOptionsFromJSON(options):{...options,challenge:dec(options.challenge),allowCredentials:descriptors(options.allowCredentials)};
    const c=await navigator.credentials.get({publicKey});
    const result=await api({action:'login-finish',token,response:serialize(c,false)});
    if(result.authenticated!==true)throw Error('Passkey sign-in could not be confirmed.');
    return result;
  }catch(e){throw friendly(e);}
}
window.MonseClientPasskeys=Object.freeze({supported,status:()=>api(),login,register,list:()=>api({action:'list'}),revoke:(id,password)=>api({action:'revoke',id,password})});
})();
