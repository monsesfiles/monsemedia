import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const note=(html)=>html.match(/<aside class="panel" aria-labelledby="pastGalleryHelpHeading">([\s\S]+?)<\/aside>/)?.[1];
test('gallery help appears inside the signed-in gallery and gallery history workspaces',()=>{
 for(const [file,workspace] of [['client-gallery.html','galleryWorkspace'],['dashboard.html','dashboardWorkspace']]){
  const html=read(file),index=html.indexOf('id="'+workspace+'" hidden');
  assert.ok(index>0,file);
  const n=note(html);assert.ok(n,file);
  assert.ok(html.indexOf(n)>index,file);
  assert.equal(html.match(/id="pastGalleryHelpHeading"/g)?.length,1);
  assert.match(html,/<script src="site-language\.js\?v=[a-z0-9-]+" defer><\/script>/i);
  if(file==='dashboard.html')assert.match(html.slice(html.indexOf('id="history"'),html.indexOf('id="notifications"')),/pastGalleryHelpHeading/);
 }
});
test('past gallery help explicitly makes availability conditional and navigates without private identifiers',()=>{
 const n=note(read('client-gallery.html'));assert.equal(n,note(read('dashboard.html')));
 assert.match(n,/only possible if the files are still available/);
 assert.match(n,/new link or a ZIP file/);
 assert.match(n,/Do not include passwords or private gallery links/);
 assert.deepEqual([...n.matchAll(/href="([^"]+)"/g)].map(x=>x[1]),['contact.html#contact']);
 assert.doesNotMatch(n,/<(?:form|script|input|button)|on(?:click|submit)=/i);
});
test('every new label is present in the Spanish translation dictionary',()=>{
 const l=read('site-language.js'),n=note(read('client-gallery.html'));
 const words=[...n.matchAll(/<(?:h3|p|a)\b[^>]*>([^<]+)<\//g)].map(x=>x[1]);
 assert.equal(words.length,4);
 for(const phrase of words)assert.ok(l.includes(JSON.stringify(phrase)+': "'),phrase);
});
