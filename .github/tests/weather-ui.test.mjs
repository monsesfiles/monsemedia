import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),data=require('../../studio-weather-data.js');
const script=await readFile(new URL('../../studio-weather.js',import.meta.url),'utf8');
class El{
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.handlers={};this.textContent='';this.hidden=false;this.disabled=false;}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 addEventListener(name,handler){(this.handlers[name]??=[]).push(handler);}
 dispatchEvent(event){for(const fn of this.handlers[event.type]||[])fn(event);}
 setAttribute(k,v){this.attrs[k]=v;}
 querySelectorAll(sel){return sel==='button[data-date]'?this.children.filter(c=>c.tag==='button'&&c.dataset.date):[];}
}
test('dashboard renders forecast cards and clicking another day updates details',async()=>{
 const ids=['workspace','studioWeather','studioWeatherDays','studioWeatherDetail','studioWeatherStatus','studioWeatherRefresh','studioWeatherDate','studioWeatherCondition','studioWeatherIcon','studioWeatherMetrics','studioWeatherDescriptions','studioWeatherHours','studioWeatherUpdated'];
 const elements=Object.fromEntries(ids.map(id=>[id,new El()]));
 const days=[new Date(Date.now()+86400000).toISOString().slice(0,10),new Date(Date.now()+172800000).toISOString().slice(0,10)];
 const periods=days.map((d,i)=>({startTime:d+'T12:00:00-06:00',isDaytime:true,temperature:50+i*10,temperatureUnit:'F',shortForecast:i?'Rain':'Sunny',detailedForecast:i?'Rain later in the day.':'Clear and warm.',probabilityOfPrecipitation:{value:i*50}}));
 const grid='https://api.weather.gov/gridpoints/AMA/48,26/forecast';
 const calls=[];
 const fakeFetch=async(url)=>{calls.push(url);
  if(url.endsWith('/points/35.222,-101.8313'))return Response.json({properties:{forecast:grid,forecastHourly:grid+'/hourly'}});
  return Response.json({properties:{periods,updateTime:new Date().toISOString()}});
 };
 const doc=new El();doc.getElementById=id=>elements[id];doc.createElement=tag=>new El(tag);
 const win=new El();win.MonseWeatherData=data;
 const context={document:doc,window:win,fetch:fakeFetch,Response,URL,AbortController,Date,Intl,Promise,MutationObserver:class{observe(){}},setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>2,clearInterval:()=>{},sessionStorage:{getItem:()=>null,setItem:()=>{}}};
 vm.runInNewContext(script,context);
 for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(elements.studioWeatherDays.children.length,2);
 assert.equal(elements.studioWeatherCondition.textContent,'Sunny');
 assert.equal(elements.studioWeatherDetail.hidden,false);
 assert.ok(calls.every(url=>url.startsWith('https://api.weather.gov/')));
 elements.studioWeatherDays.children[1].dispatchEvent({type:'click'});
 assert.equal(elements.studioWeatherCondition.textContent,'Rain');
 assert.equal(elements.studioWeatherDays.children[1].attrs['aria-pressed'],'true');
 assert.equal(elements.studioWeatherDays.children[0].attrs['aria-pressed'],'false');
 assert.equal(elements.studioWeatherMetrics.children[0].children[1].textContent,'60°');
});
