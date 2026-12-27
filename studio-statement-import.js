/* Local CSV parser. Raw statement bytes never leave this browser. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseStatementImport=api;})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  function rows(input){
    const text=String(input).replace(/^\uFEFF/,'');
    if(text.length>500000)throw Error('File is too large. Use a CSV under 500 KB.');
    const out=[];let row=[],field='',quoted=false,closed=false;
    function push(){row.push(field);field='';closed=false;}
    function finish(){push();if(row.some(v=>v.trim()))out.push(row);row=[];if(out.length>1001)throw Error('Maximum 1,000 transactions per file.');}
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
      if(c===',' ){push();continue;}
      if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;finish();continue;}
      if(closed)throw Error('Unexpected text after a quoted field.');
      if(c==='"'){if(field)throw Error('Invalid quoted field.');quoted=true;}else field+=c;
    }
    if(quoted)throw Error('Unclosed quoted field.');if(field||row.length||closed)finish();return out;
  }
  function date(raw){
    let value=String(raw).trim(),m=value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(m)value=m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
    const d=new Date(value+'T12:00:00Z');return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===value?value:null;
  }
  function amount(raw){
    let x=String(raw).trim();if(/^\(.*\)$/.test(x))x='-'+x.slice(1,-1);x=x.replace(/^([+-]?)\$/,'$1');
    if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(x))return null;
    const sign=x[0]==='-'?-1:1,[whole,decimal='']=x.replace(/^[+-]/,'').replace(/,/g,'').split('.');
    const cents=Number(whole)*100+Number(decimal.padEnd(2,'0'));return Number.isSafeInteger(cents)&&cents>0&&cents<=999999900?sign*cents:null;
  }
  function parse(text,month,sign='negative'){
    if(!/^\d{4}-\d{2}$/.test(month)||!['negative','positive'].includes(sign))throw Error('Select a ledger month and debit convention.');
    const [head,...data]=rows(text);if(!head)throw Error('CSV is empty.');
    const header=head.map(x=>x.trim().toLowerCase().replace(/\s+/g,' '));
    const cols=['date','description','amount'].map(name=>header.indexOf(name));
    if(cols.some(x=>x<0)||new Set(cols).size!==3)throw Error('CSV must have Date, Description, Amount columns.');
    const items=[];let invalid=0,otherMonth=0;
    for(const row of data){
      const [d,desc,m]=cols.map(i=>row[i]??''),day=date(d),name=desc.trim().replace(/[\r\n\t]+/g,' '),cents=amount(m);
      if(!day||!name||name.length>120||cents===null){invalid++;continue;}if(day.slice(0,7)!==month){otherMonth++;continue;}
      items.push({date:day,name,cents:Math.abs(cents),kind:((sign==='negative'&&cents<0)||(sign==='positive'&&cents>0))?'expense':'income'});
    }
    return {items,invalid,otherMonth};
  }
  function key(x){return [x.kind,x.date,x.name.trim().toLowerCase(),x.cents].join('|');}
  return Object.freeze({parse,key,date,amount});
});
