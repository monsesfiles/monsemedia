/* Ash's exact, local Studio commands. Reads only already-loaded summary rows. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseStudioFinder=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const normalized=text=>String(text??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const route={
    calendar:['Open studio calendar','Abrir calendario del estudio','admin.html?section=calendar#studioPlanner'],
    projects:['Open projects & inquiries','Abrir proyectos y consultas','admin.html?section=business#studioProjects'],
    galleries:['Open gallery management','Abrir gestión de galerías','admin-deliveries.html'],
    settings:['Open Studio overview · use Customize','Abrir el estudio · usa Customize','admin.html?section=overview#desktopToolbar'],
    sessions:['Open studio calendar','Abrir calendario del estudio','admin.html?section=calendar#studioPlanner'],
    inquiries:['Open projects & inquiries','Abrir proyectos y consultas','admin.html?section=business#studioProjects']
  };
  const navKinds={calendar:'calendar',calendario:'calendar',projects:'projects',project:'projects',proyecto:'projects',proyectos:'projects',
    galleries:'galleries',gallery:'galleries',galeria:'galleries',galerias:'galleries',settings:'settings',configuracion:'settings',ajustes:'settings'};
  const searchKinds={project:'projects',projects:'projects',proyecto:'projects',proyectos:'projects',inquiry:'inquiries',inquiries:'inquiries',
    consulta:'inquiries',consultas:'inquiries',gallery:'galleries',galleries:'galleries',galeria:'galleries',galerias:'galleries',
    session:'sessions',sessions:'sessions',sesion:'sessions',sesiones:'sessions'};
  const own=(obj,p)=>Object.hasOwn(obj,p);
  function parse(text){
    const q=normalized(text).replace(/^(?:(?:hey|hi|oye|hola) )?(?:ash|ace) /,'').replace(/^(?:please|por favor) /,'')
      .replace(/ (?:please|por favor)$/,'');
    const nav=q.match(/^(open|go to|navigate to|abre|abrir|ve a|ir a) (?:(?:my|the|la|el|los|mis|mi) )?(?:studio |del estudio )?([a-z]+)(?: del estudio)?$/);
    if(nav&&own(navKinds,nav[2]))return {mode:'open',kind:navKinds[nav[2]],es:/^(?:abre|abrir|ve a|ir a)$/.test(nav[1])};
    const find=q.match(/^(find|look up|search(?: for)?|busca|buscar|encuentra|encontrar) (?:(?:the|a|my|mis|mi|la|el|un|una) )?(?:studio )?([a-z]+)(?: (.+))?$/);
    if(!find||!own(searchKinds,find[2]))return null;
    const rest=find[3]||'',suffix=rest.match(/^(by type|por tipo|by name|por nombre|named|called|for|llamad[oa]s?|de|para)(?: (.*))?$/);
    return {mode:'find',kind:searchKinds[find[2]],field:/by type|por tipo/.test(suffix?.[1]||'')?'types':/by name|por nombre|named|called|llamad/.test(suffix?.[1]||'')?'title':'any',
      term:suffix?suffix[2]||'':rest,es:/^(?:busca|buscar|encuentra|encontrar)$/.test(find[1])};
  }
  function action(kind,es){
    const info=route[kind];
    return {label:info[es?1:0],href:info[2]};
  }
  const labels={projects:['projects','proyectos'],inquiries:['inquiries','consultas'],galleries:['galleries','galerías'],sessions:['sessions','sesiones']};
  const safePart=value=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,140);
  const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
  function link(row,kind,es){
    if(kind==='sessions')return action(kind,es);
    if(!idOK(row.id))return action(kind,es);
    const href=row.target==='delivery'&&kind==='galleries'?'admin-deliveries.html?gallery='+encodeURIComponent(row.id):
      'admin.html?section=business&project='+encodeURIComponent(row.id)+'#studioProjectReview';
    return {label:safePart(row.title)+(row.date?' · '+safePart(row.date):''),href};
  }
  function find(rows,term,field='any'){
    const needles=normalized(term).split(' ').filter(Boolean);
    if(!needles.length)return [];
    const exact=needles.join(' ');
    return rows.map(r=>{
      const types=(Array.isArray(r.types)?r.types:[]).map(normalized);
      const fields=field==='types'?types:field==='title'?[normalized(r.title)]:[normalized(r.title),...types];
      if(fields.includes(exact))return [r,2];
      const words=fields.join(' ').split(' ');
      return [r,needles.every(needle=>words.some(word=>word.startsWith(needle)))?1:0];
    }).filter(([,rank])=>rank).sort((a,b)=>b[1]-a[1]||safePart(a[0].title).localeCompare(safePart(b[0].title)))
      .map(([row])=>row);
  }
  function answer(input,{active=false,snapshot=null}={}){
    const request=parse(input);if(!request)return null;
    const {es,kind}=request,copy=(en,sp)=>es?sp:en;
    if(!active)return {text:copy('Sign in to Studio to use private lookup.','Inicia sesión en el estudio para usar la búsqueda privada.'),actions:[]};
    const browse=action(kind,es);
    if(request.mode==='open')return {text:kind==='settings'?copy('Customize is on the Studio overview toolbar. This does not change your settings.',
      'Customize está en la barra de inicio del estudio. No se cambiará tu configuración.'):copy('Use the link to open this Studio view.','Usa el enlace para abrir esta sección del estudio.'),actions:[browse]};
    if(!request.term||request.term.length>120)return {text:copy('Add a name or type to search, up to 120 characters.','Agrega un nombre o tipo de hasta 120 caracteres.'),actions:[browse]};
    const label=labels[kind][es?1:0],data=snapshot?.[kind],status=data?.status;
    if(!data||!['ready','partial'].includes(status))return {text:
      copy('The Studio list for '+label+' is not available here yet. Open the matching view to check it. Nothing was sent to cloud AI.',
        'La lista del estudio para '+label+' aún no está disponible aquí. Abre la sección correspondiente. No se envió nada a la IA en la nube.'),actions:[browse]};
    const hits=find(Array.isArray(data.rows)?data.rows:[],request.term,request.field);
    const limited=status==='partial';
    const scope=limited?copy(' Only the loaded preview was searched; the full view may have more records.',
      ' Solo se revisó la vista previa cargada; es posible que la sección completa tenga más registros.'):'';
    if(!hits.length)return {text:copy('No match in the loaded '+label+' list. Try a different name or type.',
      'No encontré coincidencias en la lista cargada de '+label+'. Prueba con otro nombre o tipo.')+scope,actions:[browse]};
    const visible=hits.slice(0,5),seen=new Set(),links=[];
    for(const row of visible){
      const open=link(row,kind,es);if(!seen.has(open.href)){links.push(open);seen.add(open.href);}
    }
    const lines=visible.map(row=>[safePart(row.title)||copy('Untitled','Sin título'),...(Array.isArray(row.types)?row.types.slice(0,2).map(safePart):[]),
      safePart(row.date),safePart(row.status)].filter(Boolean).join(' · '));
    const head=hits.length>1?copy(hits.length+' matches. Choose the right record or refine by name or type.',
      hits.length+' coincidencias. Elige el registro correcto o ajusta el nombre o tipo.'):copy('One match in the loaded list.','Una coincidencia en la lista cargada.');
    if(!seen.has(browse.href))links.push(browse);
    return {text:head+scope+'\n'+lines.join('\n')+(hits.length>5?copy('\nShowing the first five.','\nSe muestran las primeras cinco.'):''),
      actions:links};
  }
  return Object.freeze({parse,find,answer});
});
