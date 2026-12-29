/* No tokens or passwords in localStorage. Independent Studio session lives
   in a secure HttpOnly cookie. Client account auth is not changed. */
(()=>{'use strict';
 let state=null;
 async function call(data){
   const r=await fetch('/api/studio-auth',{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
   let v;try{v=await r.json();}catch{throw Error('Studio sign-in service is unavailable.');}
   if(!r.ok){const e=Error(v.error||'Studio sign-in service is unavailable.');e.status=r.status;throw e;}
   return v;
 }
 async function status(){const v=await call();if(!['legacy','independent'].includes(v.mode))throw Error('Studio sign-in service is unavailable.');state=v;return v;}
 async function login(email,password){const v=await call({action:'login',email,password});if(v.authenticated!==true)throw Error('Studio sign-in could not be confirmed.');state=v;return v;}
 async function logout(){const v=await call({action:'logout'});if(!v.ok)throw Error('Studio logout could not be confirmed.');state={mode:'independent',authenticated:false};return v;}
 async function headers(){const v=await status();if(v.mode==='independent'){if(!v.authenticated)throw Error('Sign in to your Studio again.');return {};}
   const client=await window.MonseAPI.deliveryClient();const {data,error}=await client.auth.getSession();if(error||!data?.session?.access_token)throw Error('Sign in to your Studio again.');return {Authorization:'Bearer '+data.session.access_token};
 }
 window.MonseStudioAuth=Object.freeze({status,login,logout,headers,current:()=>state});
})();
