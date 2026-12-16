/* Lossless JPEG metadata privacy. Does not decode or recompress the image.
 * Intentionally preserves provenance; signed files are rejected if a metadata change would be needed.
 */
"use strict";
(()=>{
 const textDecoder=new TextDecoder(),encoder=new TextEncoder();
 const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 const prefix=(a,s)=>{const b=encoder.encode(s);return a.length>=b.length&&b.every((v,i)=>a[i]===v);};
 const concat=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length;}return out;};
 const EXIF="Exif\0\0",XMP="http://ns.adobe.com/xap/1.0/\0",EXT="http://ns.adobe.com/xmp/extension/\0",PS="Photoshop 3.0\0";
 const exifPrivate=new Set([0x013c,0x927c,0x9286,0xa420,0xa430,0xa431,0xa435]);
 const xmpLocation=name=>/^gps/i.test(name)||["location","locationcreated","locationshown","sublocation","city","state","province","country","countrycode","countryname","worldregion","locationid","locationname"].includes(name.toLowerCase());
 const xmpPrivate=name=>["serialnumber","bodyserialnumber","lensserialnumber","cameraserialnumber","cameraownername","ownername","imageuniqueid","makernote","makernotes","hostcomputer","usercomment","deviceid"].includes(name.toLowerCase());
 const isProtected=a=>/c2pa|content.?credentials|jumbf/i.test(textDecoder.decode(a));
 function redactExif(payload,settings){
  const out=new Uint8Array(payload),t=out.subarray(6),d=new DataView(t.buffer,t.byteOffset,t.byteLength);
  if(t.length<8)throw Error("Malformed EXIF metadata.");
  const le=t[0]===73&&t[1]===73;
  if(!le&&!(t[0]===77&&t[1]===77))throw Error("Unknown EXIF byte order.");
  const requireRange=(o,n)=>{if(!Number.isSafeInteger(o)||!Number.isSafeInteger(n)||o<0||n<0||o+n>t.length)throw Error("Invalid EXIF metadata offset.");};
  const u16=o=>{requireRange(o,2);return d.getUint16(o,le);},u32=o=>{requireRange(o,4);return d.getUint32(o,le);};
  const w16=(o,x)=>d.setUint16(o,x,le),w32=(o,x)=>d.setUint32(o,x,le);
  if(u16(2)!==42)throw Error("Unsupported EXIF TIFF structure.");
  const visited=new Set(),widths=[0,1,1,2,4,8,1,1,2,4,8,4,8,4];
  const values=(entry)=>{const type=u16(entry+2),count=u32(entry+4),width=widths[type];if(!width)throw Error("Unsupported EXIF field type.");const n=count*width,o=n<=4?entry+8:u32(entry+8);requireRange(o,n);return {type,count,o,n};};
  const wipeEntry=(entry)=>{const v=values(entry);if(v.n>4)t.fill(0,v.o,v.o+v.n);};
  function walk(offset,removeAll=false,depth=0){
   if(!offset)return;if(depth>12||visited.has(offset))throw Error("Invalid EXIF directory structure.");visited.add(offset);
   const count=u16(offset);if(count>2048)throw Error("Unsupported EXIF directory size.");
   const first=offset+2,tail=first+count*12;requireRange(first,count*12+4);
   const next=u32(tail),kept=[];
   for(let i=0;i<count;i++){
    const e=first+i*12,tag=u16(e),v=values(e);
    if(tag===0x8825&&settings.location){walk(u32(e+8),true,depth+1);wipeEntry(e);continue;}
    if(removeAll||(settings.device&&exifPrivate.has(tag))){wipeEntry(e);continue;}
    if([0x8769,0xa005,0x8825].includes(tag)){walk(u32(e+8),false,depth+1);}
    if(tag===0x014a&&v.count){if(v.count>64||v.type!==4)throw Error("Unsupported EXIF subdirectory.");for(let j=0;j<v.count;j++)walk(u32(v.o+j*4),false,depth+1);}
    kept.push(t.slice(e,e+12));
   }
   if(next)walk(next,removeAll,depth+1);
   if(removeAll){t.fill(0,offset,tail+4);return;}
   if(kept.length!==count){w16(offset,kept.length);let p=first;for(const e of kept){t.set(e,p);p+=12;}w32(p,next);t.fill(0,p+4,tail+4);}
  }
  walk(u32(4));return out;
 }
 function redactXmp(payload,settings){
  const offset=encoder.encode(XMP).length,xml=textDecoder.decode(payload.subarray(offset)).replace(/\0+$/,"");
  const parsed=new DOMParser().parseFromString(xml,"application/xml");
  if(parsed.getElementsByTagName("parsererror").length)throw Error("Unrecognized XMP metadata.");
  const shouldRemove=n=>(settings.location&&xmpLocation(n))||(settings.device&&xmpPrivate(n));
  let changed=false;
  for(const node of Array.from(parsed.getElementsByTagName("*"))){
   if(shouldRemove(node.localName)){node.remove();changed=true;continue;}
   for(const attr of Array.from(node.attributes)){if(shouldRemove(attr.localName)){node.removeAttributeNode(attr);changed=true;}}
  }
  return changed?concat([payload.subarray(0,offset),encoder.encode(new XMLSerializer().serializeToString(parsed))]):payload;
 }
 function redactIptc(payload,settings){
  if(!settings.location||!prefix(payload,PS))return payload;
  const out=new Uint8Array(payload),v=new DataView(out.buffer),start=encoder.encode(PS).length;let i=start;
  while(i<out.length){
   if(i+7>out.length||String.fromCharCode(...out.subarray(i,i+4))!=="8BIM")throw Error("Unsupported Photoshop metadata layout.");
   const id=v.getUint16(i+4);i+=6;const nameLen=out[i];i+=1+nameLen;if((nameLen+1)%2)i++;if(i+4>out.length)throw Error("Invalid Photoshop metadata.");
   const n=v.getUint32(i);i+=4;if(i+n>out.length)throw Error("Invalid Photoshop resource size.");
   if(id===0x0404){let p=i;while(p<i+n){if(p+5>i+n||out[p]!==0x1c)throw Error("Unsupported IPTC metadata.");const record=out[p+1],dataset=out[p+2];let len=v.getUint16(p+3);p+=5;if(len&0x8000){const bytes=len&0x7fff;if(bytes<1||bytes>4||p+bytes>i+n)throw Error("Invalid IPTC length.");len=0;for(let j=0;j<bytes;j++)len=len*256+out[p++];}if(p+len>i+n)throw Error("Invalid IPTC field.");if(record===2&&[90,92,95,100,101].includes(dataset))out.fill(32,p,p+len);p+=len;}}
   i+=n+(n%2);
  }
  return out;
 }
 function sanitizeJPEG(bytes,settings){
  if(bytes[0]!==0xff||bytes[1]!==0xd8)throw Error("Not a valid JPEG.");
  const parts=[bytes.subarray(0,2)];let pos=2,changed=false,protectedFile=false,sawScan=false;
  while(pos<bytes.length){
   const start=pos;if(bytes[pos++]!==0xff)throw Error("Invalid JPEG segment.");while(bytes[pos]===0xff)pos++;
   const marker=bytes[pos++];
   if(marker===0xda||marker===0xd9){parts.push(bytes.subarray(start));sawScan=true;break;}
   if(marker===0x01||(marker>=0xd0&&marker<=0xd7)){parts.push(bytes.subarray(start,pos));continue;}
   if(pos+2>bytes.length)throw Error("Invalid JPEG header.");const length=bytes[pos]*256+bytes[pos+1];if(length<2||pos+length>bytes.length)throw Error("Invalid JPEG segment length.");
   const end=pos+length,payload=bytes.subarray(pos+2,end);let updated=payload;
   if(marker===0xeb)protectedFile=true;
   if(marker===0xe1&&prefix(payload,EXIF))updated=redactExif(payload,settings);
   if(marker===0xe1&&prefix(payload,XMP)){if(isProtected(payload))protectedFile=true;updated=redactXmp(payload,settings);}
   if(marker===0xe1&&prefix(payload,EXT))throw Error("Extended XMP requires a privacy-safe export from your editor; no changes were made.");
   if(marker===0xed)updated=redactIptc(payload,settings);
   if(!same(updated,payload)){changed=true;if(updated.length>65533)throw Error("Metadata exceeds JPEG segment size.");const n=updated.length+2;parts.push(new Uint8Array([0xff,marker,n>>8,n&255]),updated);}else parts.push(bytes.subarray(start,end));
   pos=end;
  }
  if(!sawScan)throw Error("Incomplete JPEG.");
  if(changed&&protectedFile)throw Error("Authenticity credentials detected. Changing metadata may invalidate them; export with privacy settings in your editor, or explicitly upload unchanged.");
  return changed?{bytes:concat(parts),changed:true}:{bytes,changed:false};
 }
 // JPEG metadata is stored in the header before the first scan. Read only
 // that header; never load or copy the original compressed pixel stream.
 function headerEnd(bytes){
  if(bytes.length<2)return null;
  if(bytes[0]!==0xff||bytes[1]!==0xd8)throw Error("Not a valid JPEG.");
  let pos=2;
  while(pos<bytes.length){
   if(bytes[pos++]!==0xff)throw Error("Invalid JPEG segment.");
   while(pos<bytes.length&&bytes[pos]===0xff)pos++;
   if(pos>=bytes.length)return null;
   const marker=bytes[pos++];
   if(marker===0xda||marker===0xd9)return pos;
   if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
   if(pos+2>bytes.length)return null;
   const length=bytes[pos]*256+bytes[pos+1];
   if(length<2)throw Error("Invalid JPEG segment length.");
   if(pos+length>bytes.length)return null;
   pos+=length;
  }
  return null;
 }
 async function process(file,settings){
  if(!settings.location&&!settings.device)return {file,changed:false,unchanged:true};
  if(file.type!=="image/jpeg")throw Error("Privacy processing currently supports JPEG only. Export as JPEG or uncheck both options to upload unchanged.");
  let limit=Math.min(file.size,256*1024);
  for(;;){
   const header=new Uint8Array(await file.slice(0,limit).arrayBuffer()),end=headerEnd(header);
   if(end!==null){
    const result=sanitizeJPEG(header.subarray(0,end),settings);
    const output=result.changed?new File([result.bytes,file.slice(end)],file.name,{type:file.type,lastModified:file.lastModified}):file;
    return {file:output,changed:result.changed,unchanged:false};
   }
   if(limit>=file.size)throw Error("Incomplete JPEG.");
   limit=Math.min(file.size,limit*2);
  }
 }
 window.MonsePhotoPrivacy=Object.freeze({process,sanitizeJPEG});
})();