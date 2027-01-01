const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const {runInNewContext}=require("node:vm");
const read=p=>readFileSync(join(__dirname,"../..",p),"utf8");
const wait=()=>new Promise(setImmediate);
function fixture({reduced=false,saveData=false,block=false}={}){
 const elt=(extra={})=>{const events=new Map();return {hidden:false,attrs:{},dataset:{},...extra,addEventListener(name,cb){events.set(name,cb);},emit(name){events.get(name)?.();},getAttribute(n){return n==="src"?this.src:this.attrs[n];},setAttribute(n,v){this.attrs[n]=v;}};};
 const panel=elt({classList:{contains:()=>false}});
 const mql=elt({matches:reduced});
 const video=elt({paused:true,dataset:{src:"client-silk-loop.mp4"},play(){if(block)return Promise.reject(new Error("Autoplay rejected"));this.paused=false;this.emit("playing");return Promise.resolve();},pause(){this.paused=true;this.emit("pause");}});
 const button=elt({firstElementChild:{textContent:""}});
 const document=elt({documentElement:{lang:"en"},getElementById:k=>({clientAccountAccess:panel,clientSilkVideo:video,clientSilkMotion:button})[k]});
 const window=elt({matchMedia:()=>mql});
 runInNewContext(read("client-silk-video.js"),{window,document,navigator:{connection:{saveData}},MutationObserver:class{observe(){}}});
 return {video,button,mql,document};
}
test("sign-in video is silent, inline and looping; has a still fallback",async()=>{
 const html=read("client.html");
 assert.match(html,/<video id="clientSilkVideo"[^>]*muted loop playsinline preload="none"[^>]*poster="client-silk-background.webp"[^>]*data-src="client-silk-loop.mp4"/);
 const {video,button,document}=fixture();await wait();
 assert.equal(video.src,"client-silk-loop.mp4");assert.equal(video.muted,true);assert.equal(video.paused,false);
 assert.equal(button.attrs["aria-label"],"Pause background video");
 button.emit("click");assert.equal(video.paused,true);
 document.emit("visibilitychange");assert.equal(video.paused,true);
 button.emit("click");await wait();assert.equal(video.paused,false);
 document.hidden=true;document.emit("visibilitychange");assert.equal(video.paused,true);
});
test("reduced motion and data saver do not request the video automatically",async()=>{
 const reduce=fixture({reduced:true}),save=fixture({saveData:true}),blocked=fixture({block:true});
 await wait();
 assert.equal(reduce.video.src,undefined);assert.equal(reduce.button.hidden,true);
 assert.equal(save.video.src,undefined);assert.equal(save.button.hidden,false);
 save.button.emit("click");await wait();assert.equal(save.video.paused,false);
 assert.equal(blocked.video.paused,true);
 assert.equal(blocked.button.attrs["aria-label"],"Play background video");
});
