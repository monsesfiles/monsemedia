import {studioPrivate} from '../../cloudflare/studio-private.js';
export function onRequest(context){return studioPrivate(context);}
