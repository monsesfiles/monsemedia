import {studioDesktopImages} from '../../cloudflare/studio-desktop-images.js';
export function onRequest(context){return studioDesktopImages(context);}
