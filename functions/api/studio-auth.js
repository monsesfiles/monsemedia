import {studioAuth} from '../../cloudflare/studio-auth.js';
export function onRequest(context){return studioAuth(context);}
