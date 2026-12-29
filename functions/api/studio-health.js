import {independentConfigured,ownerSession} from '../../cloudflare/studio-auth.js';
import {admin} from './ace.js';
import {snapshot} from '../../cloudflare/studio-health.js';
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
}});
export async function onRequest({request,env}){
 if(request.method!=='GET')return reply({error:'Use GET.'},405);
 const origin=request.headers.get('Origin');
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Invalid request origin.'},403);
 try{
  if(independentConfigured(env)){
   if(!await ownerSession(env,request))return reply({error:'Sign in to Studio.'},401);
  }else await admin(request);
  return reply(await snapshot(env));
 }catch(error){
  const status=[401,403,429].includes(error?.status)?error.status:503;
  return reply({error:status===503?'Studio health is temporarily unavailable. Existing records are unchanged.':'Owner access required.'},status);
 }
}
