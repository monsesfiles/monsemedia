import {studioPasskeys} from '../../cloudflare/studio-passkeys.js';
export function onRequest(context){return studioPasskeys(context);}
