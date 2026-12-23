/* Shared forecast grouping logic, used by the browser and offline tests. */
(function(root,factory){
  const data=factory();if(typeof module==='object'&&module.exports)module.exports=data;else root.MonseWeatherData=data;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const zone='America/Chicago';
  const dateFormatter=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  function dateKey(date){
    const d=new Date(date);if(Number.isNaN(d.getTime()))return null;
    const parts=Object.fromEntries(dateFormatter.formatToParts(d).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day;
  }
  const num=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
  const percent=value=>{const n=num(value);return n!==null&&n>=0&&n<=100?Math.round(n):null;};
  function fahrenheit(value,unit){
    const n=num(value);return n===null?null:Math.round(unit==='C'?n*9/5+32:n);
  }
  const temp=p=>fahrenheit(p.temperature,p.temperatureUnit);
  const max=values=>{const filtered=values.filter(v=>v!==null);return filtered.length?Math.max(...filtered):null;};
  const min=values=>{const filtered=values.filter(v=>v!==null);return filtered.length?Math.min(...filtered):null;};
  const rain=p=>percent(p.probabilityOfPrecipitation?.value);
  const wind=p=>[p.windDirection,p.windSpeed].filter(Boolean).join(' ');
  function group(payload,now=new Date()){
    const grouped=new Map(),today=dateKey(now);
    const get=key=>{if(!grouped.has(key))grouped.set(key,{key,day:[],night:[],hours:[]});return grouped.get(key);};
    const periods=Array.isArray(payload?.periods)?payload.periods:[];
    const hours=Array.isArray(payload?.hours)?payload.hours:[];
    for(const p of periods){
      if(!p||typeof p.startTime!=='string')continue;
      const key=dateKey(p.startTime);
      if(key&&key>=today)get(key)[p.isDaytime===false?'night':'day'].push(p);
    }
    for(const h of hours){
      if(!h||typeof h.startTime!=='string')continue;
      const key=dateKey(h.startTime);
      if(key&&key>=today&&Date.parse(h.startTime)+3600000>now.getTime())get(key).hours.push(h);
    }
    return [...grouped.values()].sort((a,b)=>a.key.localeCompare(b.key)).map(d=>{
      d.hours.sort((a,b)=>Date.parse(a.startTime)-Date.parse(b.startTime));
      d.day.sort((a,b)=>Date.parse(a.startTime)-Date.parse(b.startTime));d.night.sort((a,b)=>Date.parse(a.startTime)-Date.parse(b.startTime));
      const dayHours=d.hours.filter(h=>h.isDaytime===true),nightHours=d.hours.filter(h=>h.isDaytime===false);
      const daytime=d.day[0],nighttime=d.night[0],primary=daytime||nighttime||dayHours.find(h=>h.shortForecast)||d.hours.find(h=>h.shortForecast);
      return {...d,today:d.key===today,high:max(d.day.map(temp))??max(dayHours.map(temp)),
        low:min(d.night.map(temp))??min(nightHours.map(temp)),
        condition:primary?.shortForecast||'Forecast available',
        chance:max([...d.day,...d.night,...d.hours].map(rain)),
        wind:wind(daytime||nighttime||dayHours[0]||d.hours[0]||{}),
        partial:!d.day.length||!d.night.length,
        highFromHourly:!d.day.some(p=>temp(p)!==null),
        lowFromHourly:!d.night.some(p=>temp(p)!==null)};
    });
  }
  function icon(condition='',night=false){
    const c=condition.toLowerCase();
    if(/thunder|lightning/.test(c))return '⛈️';
    if(/snow|sleet|ice|freez/.test(c))return '🌨️';
    if(/rain|shower|drizzle/.test(c))return '🌧️';
    if(/fog|haze|smoke|mist|dust/.test(c))return '🌫️';
    if(/partly|mostly (sunny|clear)/.test(c))return night?'🌙':'⛅';
    if(/cloud|overcast/.test(c))return '☁️';
    if(/wind|breezy/.test(c))return '💨';
    if(/sunny|clear|fair/.test(c))return night?'🌙':'☀️';
    return '🌡️';
  }
  return {group,dateKey,temp,rain,wind,percent,icon,zone};
});
