/* Original, dependency-free ZIP32 store writer. No compression; JPEGs are already compressed. */
"use strict";
(()=>{
 const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
 const crc=bytes=>{let c=0xffffffff;for(const b of bytes)c=(c>>>8)^table[(c^b)&255];return(c^0xffffffff)>>>0;};
 const block=(n,fn)=>{const b=new Uint8Array(n);fn(new DataView(b.buffer));return b;};
 const u16=(v,o,x)=>v.setUint16(o,x,true),u32=(v,o,x)=>v.setUint32(o,x,true);
 function create(entries){
  if(entries.length>65535)throw Error("Too many files in one ZIP.");
  const parts=[],central=[];let offset=0,totalCentral=0;
  for(const entry of entries){
   const filename=new TextEncoder().encode(entry.name),data=entry.data,checksum=crc(data);
   const local=block(30,v=>{u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x800);u16(v,12,33);u32(v,14,checksum);u32(v,18,data.length);u32(v,22,data.length);u16(v,26,filename.length);});
   const header=block(46,v=>{u32(v,0,0x02014b50);u16(v,4,20);u16(v,6,20);u16(v,8,0x800);u16(v,14,33);u32(v,16,checksum);u32(v,20,data.length);u32(v,24,data.length);u16(v,28,filename.length);u32(v,42,offset);});
   parts.push(local,filename,data);central.push(header,filename);offset+=local.length+filename.length+data.length;totalCentral+=header.length+filename.length;
  }
  const end=block(22,v=>{u32(v,0,0x06054b50);u16(v,8,entries.length);u16(v,10,entries.length);u32(v,12,totalCentral);u32(v,16,offset);});
  return new Blob([...parts,...central,end],{type:"application/zip"});
 }
 window.MonseZIP=Object.freeze({create});
})();