const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','admin.js'),'utf8');
const i=source.indexOf('    async function loadProjects(projects)'),j=source.indexOf('    function syncControls()',i);
const loadProjectsSource=source.slice(i,j);
async function browse(query,selectedId=null){
  const clicked=[], messages=[];
  const make=()=>({append(){},replaceChildren(){},querySelectorAll:()=>[],closest:()=>null});
  const records=[{id:'fixture-a',status:'pending'},{id:'fixture-b',status:'approved'}];
  const context={location:{search:query},URLSearchParams,selectedId,version:0,signedIn:true,leaving:false,list:make(),
    document:{createElement:make},getProjects:async()=>records,getArchivedPrivateGalleries:async()=>({rows:[],failed:false}),
    updateStudioOverview(){},closeArchiveDialog(){},isArchived:()=>false,text(){},show(){},
    message:(_id,copy)=>messages.push(copy),archiveFolder:()=>({contents:make(),folder:make()}),
    projectCard:make,resetProject:()=>clicked.push(null),
    selectProject:async id=>clicked.push(id)};
  await vm.runInNewContext(loadProjectsSource+'; loadProjects();',context);
  return {clicked,messages};
}
test('an exact Ash shortcut opens its requested record instead of defaulting to the first one',async()=>{
  const finder=require('../studio-ash-finder.js');
  const snapshot={projects:{status:'ready',rows:[{id:'fixture-b',title:'Blue portrait'}]}};
  const shortcut=finder.answer('Find projects Blue portrait',{active:true,snapshot}).actions[0];
  const url=new URL(shortcut.href,'https://example.test/');
  assert.equal(url.hash,'#studioProjectReview');
  assert.deepEqual((await browse(url.search)).clicked,['fixture-b']);
});
test('missing, invalid, or ambiguous shortcut IDs never open a different record',async()=>{
  for(const query of ['?project=missing','?project=','?project=%2f','?project=fixture-a&project=fixture-b']){
    const view=await browse(query);
    assert.deepEqual(view.clicked,[null]);
    assert.match(view.messages.at(-1),/couldn’t be opened from this shortcut/);
  }
});
test('normal Projects browsing and a subsequent manual selection retain existing behavior',async()=>{
  assert.deepEqual((await browse('?section=business')).clicked,['fixture-a']);
  assert.deepEqual((await browse('?project=fixture-a','fixture-b')).clicked,['fixture-b']);
});
