import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const data=require('../../studio-weather-data.js');
const api=await import('data:text/javascript;base64,'+Buffer.from(await readFile(new URL('../../functions/api/weather.js',import.meta.url),'utf8')).toString('base64'));
const now=new Date('2026-12-23T17:00:00Z');
const point='https://api.weather.gov/points/35.222,-101.8313';
const daily='https://api.weather.gov/gridpoints/AMA/37,48/forecast';
const hourly=daily+'/hourly';
const forecast=[
 {startTime:'2026-12-23T12:00:00-06:00',isDaytime:true,temperature:54,temperatureUnit:'F',shortForecast:'Mostly Sunny',windDirection:'SW',windSpeed:'10 to 15 mph',probabilityOfPrecipitation:{value:0}},
 {startTime:'2026-12-23T18:00:00-06:00',isDaytime:false,temperature:32,temperatureUnit:'F',shortForecast:'Clear',probabilityOfPrecipitation:{value:null}},
 {startTime:'2026-12-24T06:00:00-06:00',isDaytime:true,temperature:45,temperatureUnit:'F',shortForecast:'Rain',probabilityOfPrecipitation:{value:40}},
 {startTime:'2026-12-24T18:00:00-06:00',isDaytime:false,temperature:24,temperatureUnit:'F'}
];
const hours=[
 {startTime:'2026-12-23T10:00:00-06:00',isDaytime:true,temperature:48,temperatureUnit:'F',probabilityOfPrecipitation:{value:5}},
 {startTime:'2026-12-23T12:00:00-06:00',isDaytime:true,temperature:53,temperatureUnit:'F',probabilityOfPrecipitation:{value:0}},
 {startTime:'2026-12-23T18:00:00-06:00',isDaytime:false,temperature:36,temperatureUnit:'F',probabilityOfPrecipitation:{value:20}},
 {startTime:'2026-12-24T00:00:00-06:00',isDaytime:false,temperature:30,temperatureUnit:'F',probabilityOfPrecipitation:{value:null}},
 {startTime:'2026-12-25T13:00:00-06:00',isDaytime:true,temperature:40,temperatureUnit:'F',shortForecast:'Sunny'}
];
test('Amarillo timezone dates are grouped correctly past UTC midnight',()=>{
 assert.equal(data.dateKey('2026-12-24T02:00:00Z'),'2026-12-23');
 assert.equal(data.dateKey('2026-06-01T04:59:00Z'),'2026-05-31');
});
test('groups day and overnight forecasts with current and future hourly data',()=>{
 const d=data.group({periods:forecast,hours},now);
 assert.equal(d.length,3);assert.equal(d[0].key,'2026-12-23');assert.equal(d[0].today,true);
 assert.equal(d[0].high,54);assert.equal(d[0].low,32);
 assert.equal(d[0].chance,20);assert.equal(d[0].hours.length,2);
 assert.equal(d[1].high,45);assert.equal(d[1].low,24);assert.equal(d[1].chance,40);
 assert.equal(d[2].high,40);assert.equal(d[2].low,null);assert.equal(d[2].partial,true);
});
test('does not invent precipitation or temperatures when providers omit them',()=>{
 const result=data.group({hours:[{startTime:'2026-12-23T19:00:00-06:00',isDaytime:false,temperature:null,probabilityOfPrecipitation:{value:null}}]},now)[0];
 assert.equal(result.high,null);assert.equal(result.low,null);assert.equal(result.chance,null);
 assert.equal(data.percent(0),0);assert.equal(data.temp({temperature:0,temperatureUnit:'C'}),32);
});
test('reads current daily and hourly forecast from trusted NWS endpoints',async()=>{
 const calls=[];
 const fetcher=async(url,opts)=>{calls.push(url);assert.ok(opts.headers['User-Agent']);return Response.json(url===point?{properties:{forecast:daily,forecastHourly:hourly}}:url===daily?{properties:{periods:forecast}}:{properties:{periods:hours}})};
 const result=await api.loadForecast(fetcher,now);assert.equal(result.periods.length,4);assert.equal(result.hours.length,5);
 assert.deepEqual(calls,[point,daily,hourly]);assert.equal(result.location,'Amarillo, TX');
});
test('renders a partial provider response if hourly forecast fails',async()=>{
 const fetcher=async(url)=>url===point?Response.json({properties:{forecast:daily,forecastHourly:hourly}}):url===daily?Response.json({properties:{periods:forecast}}):new Response('Unavailable',{status:503});
 const result=await api.loadForecast(fetcher,now);assert.equal(result.periods.length,4);assert.equal(result.hours.length,0);
});
test('rejects untrusted endpoint URLs and leaves the API GET-only',async()=>{
 const calls=[];await assert.rejects(api.loadForecast(async url=>{calls.push(url);return Response.json({properties:{forecast:'https://example.net/admin',forecastHourly:'https://example.org/forecast/hourly'}})},now));
 assert.deepEqual(calls,[point]);
 const result=await api.onRequest({request:new Request('https://monsemedia.pages.dev/api/weather',{method:'POST'})});assert.equal(result.status,405);
});

test('falls back to verified Amarillo grid if the points lookup is unavailable',async()=>{
 const calls=[];
 const lookup=async(url)=>{calls.push(url);if(url===point)return new Response('Unavailable',{status:503});
 return Response.json({properties:{periods:url.endsWith('/hourly')?hours:forecast}});};
 const result=await api.loadForecast(lookup,now);
 assert.equal(result.periods.length,4);assert.equal(result.hours.length,5);
 assert.ok(calls.includes('https://api.weather.gov/gridpoints/AMA/48,26/forecast'));
});
