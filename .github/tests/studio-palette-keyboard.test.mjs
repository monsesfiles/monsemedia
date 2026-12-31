import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../../studio-palette.js',import.meta.url),'utf8');
const assert=(value,message)=>{if(!value)throw Error(message);};
const handlers={};
function node(){return {children:[],style:{},value:'analogous',append(...children){this.children.push(...children);},
  setAttribute(){},addEventListener(){},querySelector(key){return (this.nodes??={})[key]??=node();}};}
const ids={},document={getElementById:id=>ids[id]??=node(),createElement:node,addEventListener:(ev,fn)=>handlers[ev]=fn};
new Function('document',source)(document);
function trigger(matched,overrides={}){
  let prevented=false;
  const prior=document.getElementById('paletteStatus').textContent;
  handlers.keydown({code:'Space',target:{closest:selector=>selector.split(',').includes(matched)?{}:null},
    preventDefault(){prevented=true;},...overrides});
  return {prevented,unchanged:prior===ids.paletteStatus.textContent};
}
for(const target of ['summary','button','input','a','[tabindex]','[contenteditable]']){
  const result=trigger(target);
  assert(!result.prevented&&result.unchanged,target+' must keep native Space behavior');
}
for(const options of [{defaultPrevented:true},{shiftKey:true},{repeat:true},{code:'Enter'}]){
  const result=trigger(null,options);
  assert(!result.prevented&&result.unchanged,'Ignored keyboard event did not remain ignored');
}
ids.paletteWorkspace.hidden=true;
assert(!trigger(null).prevented,'Closed owner workspace must not run shortcuts');
ids.paletteWorkspace.hidden=false;
assert(trigger(null).prevented,'Space on a noninteractive target still generates a palette');
assert(/^New .* palette/.test(ids.paletteStatus.textContent),'Expected palette result');
console.log('Palette keyboard shortcut regression: pass');
