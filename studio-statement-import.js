/* Local CSV/TSV parser. Raw statement bytes never leave the browser. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseStatementImport=api;})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const aliases={
    date:['date','transaction date','posted date','posting date','post date','purchase date','receipt date','fecha'],
    description:['description','transaction description','merchant','merchant name','payee','details','memo','name','description of transaction','descripcion'],
    amount:['amount','transaction amount','net amount','total','amount usd','monto'],
    debit:['debit','debits','withdrawal','withdrawals','money out','debit amount','expense','cargo'],
    credit:['credit','credits','deposit','deposits','money in','credit amount','income','abono']
  };
  const delimiters=[',','\t',';'];
  function delimiterOf(text){
    const counts=delimiters.map(()=>0);let quoted=false;
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(c==='"'){if(quoted&&text[i+1]==='"'){i++;continue;}quoted=!quoted;continue;}
      if(!quoted){
        if(c==='\r'||c==='\n'){if(Math.max(...counts)>0)break;continue;}
        const index=delimiters.indexOf(c);if(index>=0)counts[index]++;
      }
    }
    const max=Math.max(...counts);
    return max>0&&counts.filter(x=>x===max).length===1?delimiters[counts.indexOf(max)]:',';
  }
  function rows(input,delimiter){
    const text=String(input).replace(/^\uFEFF/,'');
    if(text.length>500000)throw Error('File is too large. Use a statement under 500 KB.');
    const sep=delimiter||delimiterOf(text);
    if(!delimiters.includes(sep))throw Error('Choose comma, tab, or semicolon as the separator.');
    const out=[];let row=[],field='',quoted=false,closed=false;
    function push(){row.push(field);if(row.length>100)throw Error('Maximum 100 columns per file.');field='';closed=false;}
    function finish(){push();if(row.some(v=>v.trim()))out.push(row);row=[];if(out.length>1001)throw Error('Maximum 1,000 transactions per file.');}
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
      if(c===sep){push();continue;}
      if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;finish();continue;}
      if(closed)throw Error('Unexpected text after a quoted field.');
      if(c==='"'){if(field)throw Error('Invalid quoted field.');quoted=true;}else field+=c;
    }
    if(quoted)throw Error('Unclosed quoted field.');if(field||row.length||closed)finish();return out;
  }
  function inspect(text,delimiter=''){
    const [header]=rows(text,delimiter);
    if(!header||header.length<2)throw Error('A statement needs a header and separate columns.');
    const normalized=header.map(x=>x.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim());
    const suggestions={};
    for(const [role,names] of Object.entries(aliases)){
      const matches=normalized.flatMap((v,i)=>names.includes(v)?[i]:[]);
      suggestions[role]=matches.length===1?matches[0]:-1;
    }
    return {headers:header.map(x=>x.trim().slice(0,90)),suggestions};
  }
  function date(raw,order='mdy'){
    let value=String(raw).trim(),m=value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(m)value=m[3]+'-'+m[order==='dmy'?2:1].padStart(2,'0')+'-'+m[order==='dmy'?1:2].padStart(2,'0');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
    const d=new Date(value+'T12:00:00Z');return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===value?value:null;
  }
  function amount(raw,allowZero=false){
    let x=String(raw).trim();if(/^\(.*\)$/.test(x))x='-'+x.slice(1,-1);x=x.replace(/^([+-]?)\$/,'$1');
    if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(x))return null;
    const sign=x[0]==='-'?-1:1,[whole,decimal='']=x.replace(/^[+-]/,'').replace(/,/g,'').split('.');
    const cents=Number(whole)*100+Number(decimal.padEnd(2,'0'));return Number.isSafeInteger(cents)&&(cents>0||allowZero)&&cents<=999999900?(cents===0?0:sign*cents):null;
  }
  function parse(text,month,sign='negative',config={}){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!['negative','positive'].includes(sign))throw Error('Select a ledger month and debit convention.');
    const {delimiter='',dateOrder='mdy',mode='signed',columns}=config;
    if(!['mdy','dmy'].includes(dateOrder)||!['signed','split'].includes(mode))throw Error('Select a supported layout and date format.');
    const [head,...data]=rows(text,delimiter);if(!head)throw Error('Statement is empty.');
    const fallback=head.map(x=>x.trim().toLowerCase().replace(/\s+/g,' '));
    const selected=columns||{date:fallback.indexOf('date'),description:fallback.indexOf('description'),amount:fallback.indexOf('amount')};
    const roles=mode==='split'?['date','description','debit','credit']:['date','description','amount'];
    const ids=roles.map(k=>selected[k]);
    if(ids.some(x=>!Number.isInteger(x)||x<0||x>=head.length)||new Set(ids).size!==ids.length)throw Error('Map each required field to a different statement column.');
    const items=[];let invalid=0,otherMonth=0;
    for(const row of data){
      const read=role=>String(row[selected[role]]??'').trim();
      const day=date(read('date'),dateOrder),name=read('description').replace(/[\r\n\t]+/g,' ');let cents,kind;
      if(mode==='split'){
        const debit=read('debit')?amount(read('debit'),true):0,credit=read('credit')?amount(read('credit'),true):0;
        if(debit===null||credit===null||Boolean(debit)===Boolean(credit))cents=null;
        else {cents=Math.abs(debit||credit);kind=debit?'expense':'income';}
      }else{
        const raw=amount(read('amount'));cents=raw===null?null:Math.abs(raw);
        kind=((sign==='negative'&&raw<0)||(sign==='positive'&&raw>0))?'expense':'income';
      }
      if(!day||!name||name.length>120||cents===null){invalid++;continue;}if(day.slice(0,7)!==month){otherMonth++;continue;}
      items.push({date:day,name,cents,kind});
    }
    return {items,invalid,otherMonth};
  }
  function key(x){return [x.kind,x.date,x.name.trim().toLowerCase(),x.cents].join('|');}
  return Object.freeze({inspect,parse,key,date,amount});
});
