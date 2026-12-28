/* Studio-only caption editing and export. No transcription, sends, or storage. */
(function(root){
 'use strict';
 const MAX=200000, CUES=300;
 function ms(value){
  const m=String(value).match(/^(?:(\d{1,2}):)?([0-5]\d):([0-5]\d)[,.](\d{3})$/);
  if(!m)return null;
  return ((Number(m[1]||0)*60+Number(m[2]))*60+Number(m[3]))*1000+Number(m[4]);
 }
 function stamp(value,sep){
  const num=n=>String(n).padStart(2,'0');
  return num(Math.floor(value/3600000))+':'+num(Math.floor(value/60000)%60)+':'+num(Math.floor(value/1000)%60)+sep+String(value%1000).padStart(3,'0');
 }
 function parse(raw){
  if(typeof raw!=='string'||raw.length>MAX)throw Error('Use a caption file under 200 KB.');
  const input=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if(!input)throw Error('Enter at least one timed caption.');
  const blocks=input.split(/\n[ \t]*\n+/);
  const isVtt=/^WEBVTT(?:[ \t]|\n|$)/.test(blocks[0]);if(isVtt)blocks.shift();
  if(!blocks.length||blocks.length>CUES)throw Error('Use between 1 and 300 timed captions.');
  let endOfLast=0;
  return blocks.map((block,index)=>{
   const lines=block.split('\n');
   if(lines.length>2&&!lines[0].includes('-->'))lines.shift();
   const timing=lines.shift()?.trim().match(/^(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/);
   const start=timing?ms(timing[1]):null,end=timing?ms(timing[2]):null;
   if(start===null||end===null||end<=start)throw Error('Caption '+(index+1)+' needs increasing start and end times.');
   if(start<endOfLast)throw Error('Caption '+(index+1)+' overlaps or is out of order. Check its timing.');
   const plain=lines.map(x=>x.trim()).join('\n');
   const copy=isVtt?plain.replaceAll('&amp;','&'):plain;
   if(!copy||copy.length>700||/[\u0000-\u0008\u000B-\u001F]/.test(copy)||copy.includes('-->')||copy.includes('<')||copy.includes('>'))throw Error('Caption '+(index+1)+' needs plain text under 700 characters without markup or timing arrows.');
   endOfLast=end;
   return {start,end,copy};
  });
 }
 function exportCaptions(cues,format){
  if(!['srt','vtt'].includes(format))throw Error('Choose SRT or WebVTT.');
  const vtt=format==='vtt',sep=vtt?'.':',';
  return (vtt?'WEBVTT\n\n':'')+cues.map((c,i)=>
   (vtt?'':String(i+1)+'\n')+stamp(c.start,sep)+' --> '+stamp(c.end,sep)+'\n'+(vtt?c.copy.replaceAll('&','&amp;'):c.copy)
  ).join('\n\n')+'\n';
 }
 if(typeof module==='object'&&module.exports){module.exports=Object.freeze({parse,exportCaptions});return;}
 const doc=root.document,host=doc.getElementById('studioCaptions'),workspace=doc.getElementById('workspace');
 if(!host||!workspace)return;
 const read=key=>host.querySelector('[data-caption-'+key+']');
 const input=read('source'),file=read('file'),status=read('status');let run=0;
 function clear(){run++;input.value='';file.value='';status.textContent='';host.open=false;}
 function check(){
  if(workspace.hidden)return null;
  try{
   const cues=parse(input.value);
   status.textContent=cues.length+' timed caption'+(cues.length===1?'':'s')+' ready. Review the wording and sync before using.';
   return cues;
  }catch(error){status.textContent=error.message;return null;}
 }
 file.addEventListener('change',async()=>{
  const chosen=file.files?.[0],epoch=++run;if(!chosen||workspace.hidden)return;
  if(chosen.size>MAX){status.textContent='Use a caption file under 200 KB.';return;}
  try{const raw=await chosen.text();if(epoch!==run||workspace.hidden)return;input.value=raw;check();}
  catch{if(epoch===run&&!workspace.hidden)status.textContent='Could not read this caption file.';}
 });
 input.addEventListener('input',()=>{run++;status.textContent='';});
 read('check').addEventListener('click',check);
 for(const format of ['srt','vtt'])read(format).addEventListener('click',()=>{
  const cues=check();if(!cues)return;
  const type=format==='vtt'?'text/vtt':'application/x-subrip';
  const url=URL.createObjectURL(new Blob([exportCaptions(cues,format)],{type}));
  const anchor=doc.createElement('a');anchor.href=url;anchor.download='monse-media-captions.'+format;
  doc.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 });
 new MutationObserver(()=>{if(workspace.hidden)clear();}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
 if(workspace.hidden)clear();
})(typeof window==='object'?window:globalThis);
