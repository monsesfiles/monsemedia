import {independentConfigured,ownerSession} from '../../cloudflare/studio-auth.js';
import {admin} from './ace.js';
import {testB2Connection} from '../../cloudflare/b2-storage.js';
import {snapshot} from '../../cloudflare/studio-health.js';
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
}});
export async function onRequest({request,env}){
 if(!['GET','POST'].includes(request.method))return reply({error:'Use GET or POST.'},405);
 const origin=request.headers.get('Origin');
 if((request.method==='POST'&&origin!==new URL(request.url).origin)||(origin&&origin!==new URL(request.url).origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Invalid request origin.'},403);
 try{
  if(independentConfigured(env)){
   if(!await ownerSession(env,request))return reply({error:'Sign in to Studio.'},401);
  }else await admin(request);
  if(request.method==='POST')return reply(await testB2Connection(env));
  return reply(await snapshot(env));
 }catch(error){
  const status=[401,403,429].includes(error?.status)?error.status:503;
  return reply({error:status===503?'Studio health is temporarily unavailable. Existing records are unchanged.':'Owner access required.'},status);
 }
}
