import {studioBookings} from '../../cloudflare/studio-bookings.js';
export function onRequest(context){return studioBookings(context);}
