const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const F=require('../studio-ash-finder.js');
const rows=[
 {id:'p1',title:'Ana Rivera',types:['Photography','Graduation'],date:'2027-01-12',status:'Approved'},
 {id:'p2',title:'Ana Rivas',types:['Photography','Portraits'],date:'2027-01-14',status:'Inquiry'},
 {id:'p3',title:'Amy Lewis',types:['Videography','Graduation'],date:'2027-02-14',status:'Approved'}
];
const snapshot={projects:{status:'ready',rows},galleries:{status:'partial',rows:[]}};
test('reserves exact English and Spanish command forms without intercepting generic drafts',()=>{
 assert.deepEqual(F.parse('Hey Ash, find project named Ana Rivera'),{mode:'find',kind:'projects',field:'title',term:'ana rivera',es:false});
 assert.deepEqual(F.parse('Oye Ash, busca consulta por tipo graduación'),{mode:'find',kind:'inquiries',field:'types',term:'graduacion',es:true});
 assert.deepEqual(F.parse('Open studio settings'),{mode:'open',kind:'settings',es:false});
 assert.equal(F.parse('Write a reply asking where their gallery is'),null);
 assert.equal(F.parse('find project').term,'');
});
test('exact names are prioritized, ambiguous names enumerate options and by-type does not search names',()=>{
 assert.deepEqual(F.find(rows,'ana r','title').map(r=>r.id),['p2','p1']);
 assert.equal(F.find([...rows,{title:'Ana Rivera + crew',types:[]}],'ana rivera','title')[0].id,'p1');
 assert.deepEqual(F.find(rows,'Amy','types'),[]);
 assert.deepEqual(F.find(rows,'photography','title'),[]);
 assert.deepEqual(F.find(rows,'Graduation','types').map(r=>r.id),['p3','p1']);
 const r=F.answer('find project named Ana',{active:true,snapshot});
 assert.match(r.text,/2 matches/);
 assert.match(r.text,/Ana Rivera/);
 assert.match(r.text,/Ana Rivas/);
 assert.ok(r.actions.some(a=>a.href==='admin.html?section=business&project=p2#studioProjectReview'));
});
test('missing, empty and partial datasets are not conflated',()=>{
 assert.match(F.answer('find gallery named Sunset',{active:true,snapshot}).text,/loaded preview/);
 assert.match(F.answer('find session named Sunset',{active:true,snapshot}).text,/not available here yet/);
 assert.match(F.answer('find project named None',{active:true,snapshot}).text,/No match in the loaded projects list/);
 assert.doesNotMatch(F.answer('find project named None',{active:true,snapshot}).text,/not available/);
 assert.match(F.answer('find project',{active:true,snapshot}).text,/Add a name or type/);
 assert.match(F.answer('find gallery '+ 'a'.repeat(121),{active:true,snapshot}).text,/up to 120 characters/);
});
test('the signed-out path reveals no private data; links are a safe fixed set',()=>{
 const r=F.answer('find project named Ana',{active:false,snapshot});
 assert.deepEqual(r.actions,[]);
 assert.doesNotMatch(r.text,/Rivera/);
 assert.equal(F.answer('Abre el calendario',{active:true}).actions[0].href,'admin.html?section=calendar#studioPlanner');
 assert.equal(F.answer('open galleries',{active:true}).actions[0].href,'admin-deliveries.html');
 const bad={galleries:{status:'ready',rows:[{title:'Named record',types:[],target:'delivery',id:'https://evil.test'}]}};
 assert.ok(F.answer('find gallery named Named record',{active:true,snapshot:bad}).actions.every(a=>a.href==='admin-deliveries.html'));
});
test('Studio form intercepts private lookups before cloud and mounted export is only summary data',()=>{
 const ace=readFileSync(require.resolve('../ace.js'),'utf8'),admin=readFileSync(require.resolve('../admin.js'),'utf8');
 const branch=ace.slice(ace.indexOf('    if(finderCommand()){'),ace.indexOf('    if(musicCommand()){'));
 assert.match(branch,/renderTurn\('assistant'/);
 assert.match(branch,/resetPhotos\(\)/);
 assert.doesNotMatch(branch,/\b(?:fetch|api|voiceReply)\(/);
 assert.match(admin,/return signedIn&&!leaving&&\$\('workspace'\)\?\.hidden===false/);
 const summary=admin.slice(admin.indexOf('        const ashProject='),admin.indexOf('        text("studioInquiryCount",countLabel(inquiries.length));'));
 assert.doesNotMatch(summary,/\b(?:payment|contract|userEmail|fingerprint|supabase|fetch)\b/i);
 assert.match(admin,/overviewRows=\[\];ashRecordIndex=\{\}/);
});
