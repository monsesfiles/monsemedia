import {clientPasskeys} from '../../cloudflare/client-passkeys.js';
export function onRequest(context){return clientPasskeys(context);}
