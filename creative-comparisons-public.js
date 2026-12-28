(()=>{'use strict';
const C=window.MonseCreative;if(!C)return;const {e,tr,take,select,comparison}=C;
async function init(){
 const host=document.querySelector('.portfolio-outro');if(!host)return;
 try{const s=await window.MonseAPI.deliveryClient(),rows=take(await s.from('studio_comparisons').select('id,title,category,position').eq('published',true).order('position').order('created_at').limit(50));if(!rows.length)return;
 const bucket=s.storage.from('studio-comparison-media'),paths=rows.flatMap(r=>[r.id+'/before.jpg',r.id+'/after.jpg']),signed=take(await bucket.createSignedUrls(paths,180)),urls=new Map(signed.filter(r=>r.signedUrl&&!r.error).map(r=>[r.path,r.signedUrl]));
 const panel=e('section',null,'mm-creative'),list=e('div',null,'mm-list'),filter=select({all:tr('All comparisons','Todas las comparaciones'),portrait:tr('Portraits','Retratos'),wedding:tr('Weddings','Bodas'),graduation:tr('Graduations','Graduaciones'),event:tr('Events','Eventos'),commercial:tr('Commercial','Comercial'),creative:tr('Creative','Creativo'),other:tr('Other','Otro')});
 panel.append(e('h2',tr('Before & after','Antes y después')),C.field(tr('Filter comparisons','Filtrar comparaciones'),filter),list);
 const visible=rows.filter(r=>urls.has(r.id+'/before.jpg')&&urls.has(r.id+'/after.jpg'));if(!visible.length)return;
 const cards=visible.map(row=>({row,card:comparison(urls.get(row.id+'/before.jpg'),urls.get(row.id+'/after.jpg'),row.title)})),empty=e('p',tr('No comparisons in this category.','Sin comparaciones en esta categoría.'));list.append(...cards.map(x=>x.card),empty);function render(){let count=0;for(const {row,card} of cards){card.hidden=filter.value!=='all'&&row.category!==filter.value;if(!card.hidden)count++;}empty.hidden=!!count;}
 filter.onchange=render;render();host.before(panel);
 }catch{/* Existing portfolio stays untouched when the feature is unavailable. */}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
