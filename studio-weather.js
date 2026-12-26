(() => {
  'use strict';
  const $=id=>document.getElementById(id),workspace=$('workspace'),root=$('studioWeather'),data=window.MonseWeatherData;
  if(!workspace||!root||!data)return;
  const daysEl=$('studioWeatherDays'),detail=$('studioWeatherDetail'),status=$('studioWeatherStatus'),refresh=$('studioWeatherRefresh');
  const cacheKey='monse-amarillo-forecast-v1',maxCacheAge=3*60*60*1000;
  const dayName=new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'UTC'});
  const dateName=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  const fullDate=new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'});
  const timeName=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone:data.zone});
  const updatedName=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:data.zone});
  let forecast=[],picked=null,busy=false,epoch=0,interval=0,lastPayload=null;
  function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
  function dateValue(key){return new Date(key+'T12:00:00Z');}
  const degrees=n=>n===null||n===undefined?'—':n+'°';
  const percent=n=>n===null||n===undefined?'—':n+'%';
  function message(text,error=false){status.textContent=text;status.dataset.error=String(error);}
  function save(payload){try{sessionStorage.setItem(cacheKey,JSON.stringify(payload));}catch{}}
  function cached(){
    try{const raw=sessionStorage.getItem(cacheKey);if(!raw)return null;
      const p=JSON.parse(raw),age=Date.now()-Date.parse(p.fetchedAt);
      return age>=0&&age<maxCacheAge?p:null;
    }catch{return null;}
  }
  function metric(label,value,note){
    const el=node('div','weather-metric');el.append(node('span','weather-metric-label',label),node('strong','weather-metric-value',value));
    if(note)el.append(node('small','weather-metric-note',note));return el;
  }
  function renderDay(key){
    const d=forecast.find(x=>x.key===key);if(!d)return;
    picked=d.key;
    for(const button of daysEl.querySelectorAll('button[data-date]'))button.setAttribute('aria-pressed',String(button.dataset.date===key));
    $('studioWeatherDate').textContent=(d.today?'Today · ':'')+fullDate.format(dateValue(d.key));
    $('studioWeatherCondition').textContent=d.condition;
    $('studioWeatherIcon').textContent=data.icon(d.condition,!d.day.length&&!!d.night.length);
    const metrics=$('studioWeatherMetrics');metrics.replaceChildren(
      metric('High',degrees(d.high),d.highFromHourly&&d.high!==null?'Available daytime hours':null),
      metric('Low',degrees(d.low),d.low===null?null:d.lowFromHourly?'Available nighttime hours':'Overnight forecast'),
      metric('Precipitation',percent(d.chance),'Highest forecast chance'),
      metric('Wind',d.wind||'—',d.wind?'Forecast direction & speed':null));
    const descriptions=$('studioWeatherDescriptions');descriptions.replaceChildren();
    for(const [label,periods] of [['Daytime',d.day],['Overnight',d.night]]){
      for(const p of periods){
        if(!p.detailedForecast&&!p.shortForecast)continue;
        const area=node('div','weather-description');
        area.append(node('h4','',label),node('p','',p.detailedForecast||p.shortForecast));
        if(data.rain(p)!==null||data.wind(p)){
          const meta=[data.rain(p)!==null?'Precip. '+percent(data.rain(p)):null,data.wind(p)?'Wind '+data.wind(p):null].filter(Boolean).join(' · ');
          area.append(node('small','',meta));
        }
        descriptions.append(area);
      }
    }
    if(!descriptions.children.length)descriptions.append(node('p','weather-muted','Detailed day and overnight outlook is not available for this date.'));
    const hourly=$('studioWeatherHours');hourly.replaceChildren();hourly.scrollLeft=0;
    if(!d.hours.length)hourly.append(node('p','weather-muted','Hourly detail is not available for this date.'));
    else for(const h of d.hours){
      const item=node('div','weather-hour');
      const symbol=node('span','weather-hour-icon',data.icon(h.shortForecast,h.isDaytime===false));symbol.setAttribute('aria-hidden','true');
      item.append(node('span','weather-hour-time',timeName.format(new Date(h.startTime))),symbol,
        node('strong','weather-hour-temp',degrees(data.temp(h))),node('span','weather-hour-condition',h.shortForecast||'—'),
        node('span','weather-hour-rain','Precip. '+percent(data.rain(h))),
        node('span','weather-hour-wind',data.wind(h)||'Wind —'),
        node('span','weather-hour-humidity','Humidity '+percent(data.percent(h.relativeHumidity?.value))));
      hourly.append(item);
    }
    const clothing=$('studioWeatherClothing');
    if(clothing&&window.MonsePlanning)clothing.textContent=window.MonsePlanning.clothing(d.high,d.low,d.wind);
    detail.hidden=false;
  }
  function render(payload,{stale=false}={}){
    const grouped=data.group(payload);if(!grouped.length)throw new Error('No upcoming Amarillo forecast is available.');
    forecast=grouped;lastPayload=payload;daysEl.replaceChildren();
    for(const d of forecast){
      const button=node('button','weather-day');button.type='button';button.dataset.date=d.key;button.setAttribute('aria-pressed','false');
      button.setAttribute('aria-label',fullDate.format(dateValue(d.key))+' '+d.condition+', high '+degrees(d.high)+', low '+degrees(d.low));
      const icon=node('span','weather-day-icon',data.icon(d.condition,!d.day.length&&!!d.night.length));icon.setAttribute('aria-hidden','true');
      const date=dateValue(d.key),temps=node('div','weather-day-temperatures');
      temps.append(node('strong','weather-day-high',degrees(d.high)),node('span','weather-day-low',degrees(d.low)));
      button.append(node('span','weather-day-name',d.today?'Today':dayName.format(date)),
        node('span','weather-day-date',dateName.format(date)),icon,temps,node('span','weather-day-condition',d.condition),
        node('span','weather-day-rain','Precip. '+percent(d.chance)));
      button.addEventListener('click',()=>renderDay(d.key));daysEl.append(button);
    }
    renderDay(forecast.some(d=>d.key===picked)?picked:forecast[0].key);
    const validUpdated=payload.updatedAt&&!Number.isNaN(Date.parse(payload.updatedAt));
    const fetched=!Number.isNaN(Date.parse(payload.fetchedAt));
    $('studioWeatherUpdated').textContent=(validUpdated?'Forecast issued '+updatedName.format(new Date(payload.updatedAt))+' CT':fetched?'Retrieved '+updatedName.format(new Date(payload.fetchedAt))+' CT':'')+(stale?' · Saved forecast':'');
    message(stale?'Using the last saved forecast. Live weather is temporarily unavailable.':
      forecast.length+' available '+(forecast.length===1?'day':'days')+' · Select a day for details.',stale);
  }
  async function request(url,direct=false,timeout=12000){
    const controller=new AbortController(),id=setTimeout(()=>controller.abort(),timeout);
    try{const response=await fetch(url,{signal:controller.signal,cache:'no-cache',credentials:direct?'omit':'same-origin',headers:{Accept:direct?'application/geo+json':'application/json'}});
      if(!response.ok)throw new Error('Forecast request failed.');
      return await response.json();
    }finally{clearTimeout(id);}
  }
  function safeURL(raw,hourly){
    try{
      const u=new URL(raw),pattern=hourly?/^\/gridpoints\/[A-Z]{3}\/-?\d+,-?\d+\/forecast\/hourly$/:/^\/gridpoints\/[A-Z]{3}\/-?\d+,-?\d+\/forecast$/;
      return u.origin==='https://api.weather.gov'&&pattern.test(u.pathname)&&!u.search&&!u.hash&&!u.username&&!u.password?u.href:null;
    }catch{return null;}
  }
  async function directForecast(){
    // Prefer the public NWS feed directly to avoid a shared server rate limit.
    // Only a fixed public city coordinate is transmitted; no account information.
    let point;try{point=await request('https://api.weather.gov/points/35.222,-101.8313',true,8000);}catch{point=null;}
    const props=point?.properties||{},grid='https://api.weather.gov/gridpoints/AMA/48,26/forecast';
    const url=point?safeURL(props.forecast,false):grid,hourURL=point?safeURL(props.forecastHourly,true):grid+'/hourly';
    const [daily,hourly]=await Promise.allSettled([url?request(url,true,8000):Promise.reject(),hourURL?request(hourURL,true,8000):Promise.reject()]);
    const d=daily.status==='fulfilled'?daily.value?.properties:{},h=hourly.status==='fulfilled'?hourly.value?.properties:{};
    return {periods:d?.periods||[],hours:h?.periods||[],updatedAt:d?.updateTime||h?.updateTime||null,fetchedAt:new Date().toISOString()};
  }
  async function load(showSaved=true){
    if(busy||workspace.hidden)return;
    busy=true;const run=++epoch;refresh.disabled=true;
    if(!lastPayload&&showSaved){const p=cached();if(p)try{render(p,{stale:true});}catch{}}
    message(lastPayload?'Checking for a new forecast…':'Loading the latest Amarillo forecast…');
    try{
      let payload;
      try{
        payload=await directForecast();
        if(!data.group(payload).length)throw new Error('No forecast days.');
      }catch{payload=await request('/api/weather');}
      if(run!==epoch||workspace.hidden)return;
      render(payload);save(payload);
    }catch{
      if(run!==epoch||workspace.hidden)return;
      const saved=cached();
      if(saved){try{render(saved,{stale:true});}catch{message('Forecast temporarily unavailable. Please try refreshing.',true);}}
      else{forecast=[];picked=null;lastPayload=null;daysEl.replaceChildren();detail.hidden=true;$('studioWeatherUpdated').textContent='';message('Forecast temporarily unavailable. Try Refresh or open the National Weather Service link.',true);}
    }finally{
      if(run===epoch){busy=false;refresh.disabled=false;}
    }
  }
  function sync(){
    if(workspace.hidden){epoch++;busy=false;clearInterval(interval);interval=0;lastPayload=null;daysEl.replaceChildren();detail.hidden=true;return;}
    if(!interval){void load();interval=setInterval(()=>{if(!document.hidden)void load(false);},30*60*1000);}
  }
  refresh.addEventListener('click',()=>void load(false));
  new MutationObserver(sync).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('online',()=>{if(!workspace.hidden&&!lastPayload)void load();});
  sync();
})();

