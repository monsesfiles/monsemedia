// Public, fixed-city weather data only: no client or administrator information.
const POINT='https://api.weather.gov/points/35.222,-101.8313';
// Verified Amarillo city-centre grid. Used only if the live lookup cannot be reached.
const LAST_KNOWN_GRID='https://api.weather.gov/gridpoints/AMA/48,26/forecast';
const ORIGIN='https://api.weather.gov';
const TTL=900;
const headers={'Accept':'application/geo+json','User-Agent':'MonseMediaStudio/1.0 (+https://monsemedia.pages.dev/)'};
function json(value,status=200,cache='no-store'){
  return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':cache,'X-Content-Type-Options':'nosniff'}});
}
function forecastURL(raw,hourly=false){
  let url;try{url=new URL(raw);}catch{return null;}
  const pathPattern=hourly?/^\/gridpoints\/[A-Z]{3}\/-?\d+,-?\d+\/forecast\/hourly$/:/^\/gridpoints\/[A-Z]{3}\/-?\d+,-?\d+\/forecast$/;
  return url.origin===ORIGIN&&!url.username&&!url.password&&pathPattern.test(url.pathname)&&!url.search&&!url.hash?url.href:null;
}
async function fetchJson(url,fetcher){
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),9000);
  try {
    const response=await fetcher(url,{headers,signal:controller.signal,redirect:'follow'});
    if(!response.ok)throw new Error('Forecast provider temporarily unavailable.');
    if(response.url&&new URL(response.url).origin!==ORIGIN)throw new Error('Unexpected forecast origin.');
    return await response.json();
  } finally {clearTimeout(timeout);}
}
function cleanPeriods(value,limit){
  if(!Array.isArray(value))return [];
  return value.slice(0,limit).filter(p=>p&&typeof p.startTime==='string'&&!Number.isNaN(Date.parse(p.startTime))).map(p=>({
    startTime:p.startTime,endTime:p.endTime,name:p.name,isDaytime:p.isDaytime,
    temperature:p.temperature,temperatureUnit:p.temperatureUnit,shortForecast:p.shortForecast,
    detailedForecast:p.detailedForecast,windSpeed:p.windSpeed,windDirection:p.windDirection,
    probabilityOfPrecipitation:{value:p.probabilityOfPrecipitation?.value??null},
    relativeHumidity:{value:p.relativeHumidity?.value??null}
  }));
}
export async function loadForecast(fetcher=fetch,now=new Date()){
  let point;try{point=await fetchJson(POINT,fetcher);}catch{point=null;}
  const p=point?.properties||{};
  const dailyURL=point?forecastURL(p.forecast):LAST_KNOWN_GRID, hourlyURL=point?forecastURL(p.forecastHourly,true):LAST_KNOWN_GRID+'/hourly';
  const requests=[dailyURL,hourlyURL].map(url=>url?fetchJson(url,fetcher):Promise.reject(new Error('Unavailable forecast link.')));
  const [daily,hourly]=await Promise.allSettled(requests);
  const day=daily.status==='fulfilled'?daily.value?.properties:null;
  const hr=hourly.status==='fulfilled'?hourly.value?.properties:null;
  const periods=cleanPeriods(day?.periods,24),hours=cleanPeriods(hr?.periods,200);
  if(!periods.length&&!hours.length)throw new Error('No forecast data available.');
  return {location:'Amarillo, TX',timezone:'America/Chicago',source:'National Weather Service',
    fetchedAt:now.toISOString(),updatedAt:day?.updateTime||hr?.updateTime||null,
    periods,hours};
}
export async function onRequest(context){
  if(context.request.method!=='GET')return json({error:'Use GET.'},405);
  const canonical=new Request(new URL('/api/weather',context.request.url).href,{method:'GET'});
  // Cache only this city's public forecast; the query string and identities are not used.
  const cache=globalThis.caches?.default;
  try {
    if(cache){const cached=await cache.match(canonical);if(cached)return cached;}
  }catch{}
  try {
    const result=await loadForecast();
    const response=json(result,200,'public, max-age='+TTL);
    if(cache){
      const stored=cache.put(canonical,response.clone()).catch(()=>{});
      if(typeof context.waitUntil==='function')context.waitUntil(stored);
      else await stored;
    }
    return response;
  }catch{return json({error:'The National Weather Service forecast is temporarily unavailable.'},503);}
}
