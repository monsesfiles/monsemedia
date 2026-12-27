/* Non-sensitive overview preferences; all client/owner records stay in their existing stores. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseDesktopCore=api;})(typeof window!=='undefined'?window:globalThis,function(){
 const defaults={folders:4,ace:5,ash:3,calendar:4,tasks:5,music:3,vision:3,inquiries:3,upcoming:3,projects:3,galleries:3,weather:9};
 const themes=['ivory','onyx','burgundy'],sizes=[3,4,5,6,8,9,12],keys=Object.keys(defaults);
 function normalize(raw){const v=raw&&typeof raw==='object'?raw:{};const order=Array.isArray(v.order)?v.order.filter((x,i,a)=>keys.includes(x)&&a.indexOf(x)===i):[];const widths=Object.fromEntries(keys.map(k=>[k,sizes.includes(v.widths?.[k])?v.widths[k]:defaults[k]]));return{theme:themes.includes(v.theme)?v.theme:'ivory',order:[...order,...keys.filter(k=>!order.includes(k))],widths,hidden:Array.isArray(v.hidden)?v.hidden.filter((x,i,a)=>keys.includes(x)&&x!=='folders'&&a.indexOf(x)===i):[],focus:v.focus===true};}
 function move(order,id,target,before=true){if(!order.includes(id)||!order.includes(target)||id===target)return order.slice();const next=order.filter(k=>k!==id),index=next.indexOf(target);next.splice(index+(before?0:1),0,id);return next;}
 function shift(order,id,delta){const i=order.indexOf(id),j=i+delta;if(i<0||j<0||j>=order.length)return order.slice();const next=order.slice();[next[i],next[j]]=[next[j],next[i]];return next;}
 return Object.freeze({normalize,move,shift,sizes,keys});
});
