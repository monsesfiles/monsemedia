import {clientRecords} from '../../cloudflare/client-records.js';
export function onRequest(context){return clientRecords({request:context.request,env:context.env,waitUntil:typeof context.waitUntil==='function'?p=>context.waitUntil(p):undefined});}
