(() => {
 "use strict";
 // A download copy only: no pixel decode/re-encode and no change to the stored photo.
 const RDF="http://www.w3.org/1999/02/22-rdf-syntax-ns#";
 const RIGHTS="http://ns.adobe.com/xap/1.0/rights/";
 const XML="http://www.w3.org/XML/1998/namespace";
 const XMP="http://ns.adobe.com/xap/1.0/";
 const encoder=new TextEncoder();
 const prefix=encoder.encode(XMP+"\0");
 const notice={
  en:"AI editing or alteration is not permitted without prior written permission from Monse Media.",
  es:"No se permite editar ni alterar esta foto con inteligencia artificial sin autorización previa y por escrito de Monse Media."
 };
 const isJPEG=(mime,name)=>/^image\/(?:jpeg|jpg)(?:$|;)/i.test(mime||"")||/\.jpe?g$/i.test(name||"");
 function headers(bytes){
  if(bytes[0]!==255||bytes[1]!==216)return null;
  let offset=2, insert=2, xmp=null;
  while(offset<bytes.length){
   if(bytes[offset]!==255)return null;
   const start=offset++;
   while(bytes[offset]===255)offset++;
   const marker=bytes[offset++];
   if(marker===218)return {insert,xmp};
   if(marker===217||marker<192||marker===216||(marker>=208&&marker<=215))return null;
   const length=bytes[offset]*256+bytes[offset+1], end=offset+length;
   if(!Number.isFinite(end)||length<2||end>bytes.length)return null;
   const data=offset+2;
   // Do not invalidate an existing JPEG JUMBF manifest (e.g., Content Credentials).
   if(marker===235&&bytes[data]===74&&bytes[data+1]===80)return null;
   if(marker===225&&end-data>=prefix.length&&prefix.every((byte,i)=>byte===bytes[data+i])){
    if(xmp)return null; // Do not combine ambiguous, duplicate standard packets.
    xmp={start,end,body:bytes.subarray(data+prefix.length,end)};
   }
   if(marker===224&&start===insert)insert=end;
   offset=end;
  }
  return null; // Header exceeds the read limit or does not contain an image scan.
 }
 function packet(body){
  const source=body?new TextDecoder("utf-8",{fatal:true}).decode(body):
   '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="'+RDF+'"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta>';
  if(/<!DOCTYPE|<!ENTITY/i.test(source))return null;
  const doc=new DOMParser().parseFromString(source,"application/xml");
  if(doc.getElementsByTagName("parsererror").length)return null;
  const rdf=doc.getElementsByTagNameNS(RDF,"RDF")[0];if(!rdf)return null;
  const descriptions=[...rdf.children].filter(node=>node.localName==="Description"&&node.namespaceURI===RDF);
  let desc=descriptions.find(node=>node.getElementsByTagNameNS(RIGHTS,"UsageTerms").length||node.hasAttributeNS(RIGHTS,"UsageTerms"))
    ||descriptions.find(node=>!node.getAttributeNS(RDF,"about"));
  if(!desc){desc=doc.createElementNS(RDF,"rdf:Description");desc.setAttributeNS(RDF,"rdf:about","");rdf.appendChild(desc);}
  let terms=[...desc.children].find(node=>node.localName==="UsageTerms"&&node.namespaceURI===RIGHTS);
  const oldAttribute=desc.getAttributeNS(RIGHTS,"UsageTerms");
  if(!terms){terms=doc.createElementNS(RIGHTS,"xmpRights:UsageTerms");desc.appendChild(terms);}
  if(oldAttribute!==null&&oldAttribute!==undefined)desc.removeAttributeNS(RIGHTS,"UsageTerms");
  let alt=[...terms.children].find(node=>node.localName==="Alt"&&node.namespaceURI===RDF);
  if(!alt){
   if(terms.children.length)return null;
   const old=[oldAttribute,terms.textContent].filter(Boolean).join(" ");
   terms.textContent="";
   alt=doc.createElementNS(RDF,"rdf:Alt");terms.appendChild(alt);
   if(old){const item=doc.createElementNS(RDF,"rdf:li");item.setAttributeNS(XML,"xml:lang","x-default");item.textContent=old;alt.appendChild(item);}
  }
  function add(language,copy){
   let item=[...alt.children].find(node=>node.namespaceURI===RDF&&node.localName==="li"&&node.getAttributeNS(XML,"lang")===language);
   if(!item){
    item=doc.createElementNS(RDF,"rdf:li");item.setAttributeNS(XML,"xml:lang",language);
    if(language==="x-default")alt.insertBefore(item,alt.firstChild);else alt.appendChild(item);
   }
   if(!item.textContent.includes(copy))item.textContent=[item.textContent.trim(),copy].filter(Boolean).join(" ");
  }
  add("x-default",notice.en);add("en",notice.en);add("es",notice.es);
  for(const item of alt.children){
   const lang=item.getAttributeNS(XML,"lang")||"";
   if(/^en-/i.test(lang)&&!item.textContent.includes(notice.en))item.textContent=[item.textContent.trim(),notice.en].filter(Boolean).join(" ");
   if(/^es-/i.test(lang)&&!item.textContent.includes(notice.es))item.textContent=[item.textContent.trim(),notice.es].filter(Boolean).join(" ");
  }
  const bodyOut=encoder.encode(new XMLSerializer().serializeToString(doc));
  const length=2+prefix.length+bodyOut.length;if(length>65535)return null;
  return new Blob([Uint8Array.of(255,225,length>>8,length&255),prefix,bodyOut]);
 }
 async function copy(blob,name,mime){
  if(!isJPEG(mime||blob.type,name))return blob;
  try{
   const scan=headers(new Uint8Array(await blob.slice(0,4*1024*1024).arrayBuffer()));
   if(!scan)return blob;
   const updated=packet(scan.xmp?.body);
   if(!updated)return blob;
   const start=scan.xmp?.start??scan.insert,end=scan.xmp?.end??scan.insert;
   return new Blob([blob.slice(0,start),updated,blob.slice(end)],{type:"image/jpeg"});
  }catch {return blob;} // A malformed or unsupported metadata packet must not block delivery.
 }
 window.MonseGalleryJpegRights=Object.freeze({copy,isJPEG});
})();
