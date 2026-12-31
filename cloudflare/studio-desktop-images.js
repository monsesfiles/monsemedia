import {ownerSession} from './studio-auth.js';
const ORIGIN='https://monsemedia.pages.dev';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers});
const mimeOK=m=>['image/webp','image/jpeg','image/png'].includes(m);
async function valid(row){
 if(!['ash','ash_walk'].includes(row.slot)||!mimeOK(row.mime)||typeof row.image_base64!=='string'||row.image_base64.length<4||row.image_base64.length>1500000||!Number.isFinite(Date.parse(row.verified_at))||!/^[a-f0-9]{64}$/.test(row.sha256))return false;
 try{
  const bytes=Uint8Array.from(atob(row.image_base64),c=>c.charCodeAt(0));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  return hash===row.sha256;
 }catch{return false;}
}
export function createDesktopImagesHandler(authorize=ownerSession){
 return async function({request:r,env:e}){
  try{
   if(new URL(r.url).origin!==ORIGIN||r.headers.get('Sec-Fetch-Site')==='cross-site'||(r.headers.has('Origin')&&r.headers.get('Origin')!==ORIGIN))return reply({error:'Invalid request origin.'},403);
   if(r.method!=='GET')return reply({error:'Method not allowed.'},405);
   if(!await authorize(e,r))return reply({error:'Sign in to Studio first.'},401);
   if(!e.STUDIO_PRIVATE_DB?.prepare)return reply({error:'Private imagery is unavailable.'},503);
   const result=await e.STUDIO_PRIVATE_DB.prepare("SELECT slot,mime,image_base64,sha256,verified_at FROM mm_studio_desktop_images WHERE slot IN ('ash','ash_walk') ORDER BY slot").all();
   const rows=result.results;
   if(!Array.isArray(rows)||!(await Promise.all(rows.map(valid))).every(Boolean))return reply({error:'Private imagery requires verification.'},503);
   return reply({images:rows.map(({slot,mime,image_base64})=>({slot,mime,image_base64}))});
  }catch{return reply({error:'Private imagery is temporarily unavailable.'},503);}
 };
}
export const studioDesktopImages=createDesktopImagesHandler();
