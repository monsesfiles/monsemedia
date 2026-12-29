import {clientRecords} from '../../cloudflare/client-records.js';
export function onRequest(context){return clientRecords(context);}
