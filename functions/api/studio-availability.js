import {studioAvailability} from '../../cloudflare/studio-availability.js';
export function onRequest(context){return studioAvailability(context);}
