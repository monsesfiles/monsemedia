"use strict";
((root,factory)=>{const api=factory();if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MonseAgreement=api;})(typeof window!=="undefined"?window:globalThis,()=>{
 const extra=new Map(Array.from("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ").map((c,i)=>[c,[128,130,131,132,133,134,135,136,137,138,139,140,142,145,146,147,148,149,150,151,152,153,154,155,156,158,159][i]]));
 function source(row){
  if(!row?.contract_text&&!row?.signature_contract_text)return "";
  const text=row.signed_at?(row.signature_contract_text||row.contract_text):row.contract_text;
  return text+"\n\n"+(row.signed_at?"SIGNATURE RECORD\nSigned by: "+(row.signed_name||"Client")+"\nSigned at: "+row.signed_at+"\nProject: "+(row.id||"")+(row.signature_sha256?"\nAgreement SHA-256: "+row.signature_sha256:""):"Signature status: Awaiting signature");
 }
 function encode(s){let out="";for(const c of s){const n=c.codePointAt(0),b=extra.get(c)??(n>=32&&n<=126||n>=160&&n<=255?n:null);if(b===null)throw Error("Use Print / Save as PDF for this agreement’s characters.");out+=b<32||b>126||[40,41,92].includes(b)?"\\"+b.toString(8).padStart(3,"0"):c;}return out;}
 function wrap(text,measure){const lines=[];for(const original of text.replace(/\r\n?/g,"\n").split("\n")){let line="";for(const word of original.replace(/\t/g,"    ").split(" ")){const joined=line?line+" "+word:word;if(measure(joined)<=490){line=joined;continue;}if(line){lines.push(line);line="";}for(const ch of word){if(measure(line+ch)>490&&line){lines.push(line);line="";}line+=ch;}}lines.push(line);}return lines;}
 function pdf(row,measure=s=>s.length*8){
  const text=source(row);if(!text)throw Error("Agreement unavailable.");const lines=wrap(text,measure),pages=[];for(let i=0;i<lines.length;i+=46)pages.push(lines.slice(i,i+46));if(!pages.length)pages.push([""]);
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  const kids=[];
  pages.forEach((part,i)=>{const n=objects.length+1,k=n+1;kids.push(n+" 0 R");const heading=row.signed_at?"MONSE MEDIA | SIGNED AGREEMENT":"MONSE MEDIA | UNSIGNED AGREEMENT";let stream="BT /F1 17 Tf 0.18 0.12 0.12 rg 54 744 Td ("+encode(heading)+") Tj ET\nBT /F1 10 Tf 0 0 0 rg 54 714 Td 14 TL\n";part.forEach((line,j)=>{if(j)stream+="T*\n";stream+="("+encode(line)+") Tj\n";});stream+="ET\nBT /F1 9 Tf 0.3 0.3 0.3 rg 54 40 Td (Page "+(i+1)+" of "+pages.length+") Tj ET\n";objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents "+k+" 0 R >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream");});
  objects[1]="<< /Type /Pages /Count "+pages.length+" /Kids ["+kids.join(" ")+"] >>";
  let output="%PDF-1.4\n",offsets=[0];objects.forEach((obj,i)=>{offsets.push(output.length);output+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";});const xref=output.length;output+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n";for(const pos of offsets.slice(1))output+=String(pos).padStart(10,"0")+" 00000 n \n";output+="trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";return new TextEncoder().encode(output);
 }
 function download(row){if(!row?.signed_at)throw Error("This agreement has not been signed yet.");const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(ctx)ctx.font="10px Arial";const bytes=pdf(row,ctx?s=>ctx.measureText(s).width:s=>s.length*8),url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"})),a=document.createElement("a");a.href=url;a.download="Monse-Media-Signed-Agreement-"+String(row.id||"project").replace(/[^a-z0-9-]/gi,"").slice(0,36)+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 return {source,pdf,download};
});
