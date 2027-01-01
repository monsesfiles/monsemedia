const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {runInNewContext}=require("node:vm");
const {join}=require("node:path");
const read=file=>readFileSync(join(__dirname,"../..",file),"utf8");
test("the gallery pages load JPEG rights before download controls and carry translated notice copy",()=>{
 const notice="AI editing or alteration is not permitted without prior written permission from Monse Media.";
 for(const [page,app] of [["client-gallery.html","client-gallery.js"],["private-gallery.html","delivery.js"]]){
  const html=read(page),helper=html.indexOf('src="gallery-jpeg-rights.js?v='),handler=html.indexOf('src="'+app+'?v=');
  assert.ok(helper>0&&handler>helper,page);
  assert.ok(html.includes(notice),page);
 }
 assert.ok(read("site-language.js").includes(JSON.stringify(notice)+': "No se permite'));
});
test("non-JPEG, incomplete JPEG headers and JUMBF-bearing copies are returned unchanged",async()=>{
 const window={};
 runInNewContext(read("gallery-jpeg-rights.js"),{window,TextEncoder,TextDecoder,Blob});
 const {copy}=window.MonseGalleryJpegRights;
 const nonjpeg=new Blob([Uint8Array.of(1,2,3)],{type:"image/png"});
 const truncated=new Blob([Uint8Array.of(255,216,255,225,0,30)],{type:"image/jpeg"});
 const jumbf=new Blob([Uint8Array.of(255,216,255,235,0,4,74,80,255,218)],{type:"image/jpeg"});
 assert.equal(await copy(nonjpeg,"photo.png"),nonjpeg);
 assert.equal(await copy(truncated,"photo.jpg"),truncated);
 assert.equal(await copy(jumbf,"photo.jpg"),jumbf);
});
