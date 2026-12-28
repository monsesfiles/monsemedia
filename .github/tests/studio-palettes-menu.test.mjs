import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../../'+name,import.meta.url),'utf8');
test('Palettes is a direct link in the existing Studio menu, prominently placed for phones',()=>{
 const html=read('admin.html');
 const nav=html.match(/<nav class="noir-sidebar-links" aria-label="Dashboard sections">([\s\S]*?)<\/nav>/)?.[1];
 assert.ok(nav);
 const links=[...nav.matchAll(/<a\s+([^>]+)>[\s\S]*?<span>([^<]+)<\/span><\/a>/g)];
 assert.deepEqual(links.slice(0,4).map(([,attrs,name])=>name),['Overview','Notifications','Monse Media','Palettes']);
 assert.equal(links[3][1],'href="palettes.html"');
 assert.match(read('studio-operations.css'),/\.noir-sidebar>\.noir-sidebar-links\{display:flex;overflow-x:auto/);
 const palette=read('palettes.html');
 assert.match(palette,/<a href="palettes\.html" aria-current="page">Palettes<\/a>/);
 assert.match(palette,/id="paletteWorkspace" hidden/);
 assert.match(read('studio-palette-access.js'),/from\('studio_admins'\)/);
});
