const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const read=file=>readFileSync(new URL('../..'+'/'+file,'file://'+__filename),'utf8');
const pages=['client.html','dashboard.html','service.html','client-gallery.html','private-gallery.html','client-settings.html','booking.html'];

test('Ace is the bilingual client guide and does not render Studio Ash’s badge or controls',()=>{
 const js=read('ash-client.js');
 assert.match(js,/dataset\.assistant = 'client-ace'/);
 assert.match(js,/Hi, I’m Ace, your Monse Media client guide/);
 assert.match(js,/Hola, soy Ace, tu guía para clientes de Monse Media/);
 assert.match(js,/class="client-ace-chat-icon"/);
 assert.doesNotMatch(js,/class="ash-avatar"|<span>Ash<\/span>|Close Ash|Abrir Ash|MonseStudioMusic|MonseFinanceLocal|api\/ace|\bfetch\s*\(/);
 assert.match(read('ash-client.css'),/\.client-ace-chat-icon\s*\{/);
 assert.doesNotMatch(read('ash-client-topics.js'),/Use Ash without voice|Never send Ash/);
});
test('the seven private client entry points load the client guide and retain existing access wrappers',()=>{
 const ids=['dashboard','dashboardWorkspace','svContent','galleryWorkspace','guestActions','settingsWorkspace','bookingWorkspace'];
 pages.forEach((page,i)=>{
   const html=read(page);
   assert.match(html,new RegExp('id="'+ids[i]+'"[^>]*\\bhidden\\b'));
   assert.match(html,/ash-client\.js\?v=client-ace-1/);
   assert.match(html,/ash-client-tools\.js\?v=client-ace-1/);
   assert.match(html,/ash-client-topics\.js\?v=client-ace-1/);
   assert.doesNotMatch(html,/ash-avatar\.css|\bace\.js\?v=|ash-studio-music\.js/);
 });
 assert.doesNotMatch(read('admin.html'),/ash-client\.js\?v=client-ace-1/);
 assert.match(read('admin.html'),/ash-avatar\.css/);
});
test('guest navigation preserves the fragment and contact retains existing one-use handoff',()=>{
 const client=read('ash-client.js'),contact=read('contact.html');
 assert.match(client,/guestGallery \? '#guestPhotos'/);
 assert.match(client,/if \(!dashboard && href\.startsWith\('#'\)\) \{\s*event\.preventDefault\(\)/);
 assert.match(client,/sessionStorage\.setItem\('monse-ash-contact-draft', unresolved\)/);
 assert.match(contact,/sessionStorage\.removeItem\("monse-ash-contact-draft"\)/);
 assert.match(contact,/Ace · Client Space question for Monsé/);
});
