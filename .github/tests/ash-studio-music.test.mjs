import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Music from '../../ash-studio-music.js';
function harness(){
  let active=true; const calls=[];
  const allowed={id:'p.mine',type:'library-playlists',attributes:{name:'My demo playlist'}};
  const song={type:'library-songs',id:'i.example'};
  const player={
    isAuthorized:true,isPlaying:true,queue:{nextPlayableItem:{},previousPlayableItem:{}},
    pause(){calls.push('pause');this.isPlaying=false;},
    skipToNextItem(){calls.push('next');},
    skipToPreviousItem(){calls.push('previous');},
    api:{async music(path,params){calls.push([path,params]);return {data:{data:path.endsWith('/tracks')?[song,{type:'music-videos'}]:[allowed,{id:'another',type:'playlists'}]}};}},
    setQueue(arg){calls.push(arg);return {items:arg.items};},
  };
  const ctl=Music.controller({active:()=>active,player:()=>player});
  return {ctl,calls,player,close:()=>{active=false;}};
}
test('exact local commands only, including forms of spoken input',()=>{
  for(const [q,command] of [['Ash, next song please.','next'],['pause','pause'],['Canción anterior','previous'],['pause Apple Music','pause']])assert.equal(Music.parse(q),command);
  for(const q of ['next client','search for a song','please play music','constructor','upload previous song','pause soundtrack'])assert.equal(Music.parse(q),null);
});
test('moves only in existing playing queue; pauses; never auto-starts',async()=>{
  const h=harness();
  assert.match(await h.ctl.run('next'),/Skipped/);
  assert.match(await h.ctl.run('previous'),/Went/);
  assert.match(await h.ctl.run('pause'),/paused/);
  assert.match(await h.ctl.run('next'),/start it/);
  assert.deepEqual(h.calls,['next','previous','pause']);
  h.player.isPlaying=true;h.player.queue.nextPlayableItem=null;
  assert.match(await h.ctl.run('next'),/no next track/);
});
test('reads only authorized playlist metadata and queues explicit saved selection without playing',async()=>{
  const h=harness();
  const rows=await h.ctl.list();
  assert.deepEqual(rows.items,[{id:'p.mine',name:'My demo playlist'}]);
  await assert.rejects(()=>h.ctl.queue('../catalog',rows.items),/authorized playlists/);
  await assert.rejects(()=>h.ctl.queue('p.other',rows.items),/authorized playlists/);
  assert.equal(await h.ctl.queue('p.mine',rows.items),true);
  assert.deepEqual(h.calls,[
    ['v1/me/library/playlists',{limit:25,offset:0}],
    ['v1/me/library/playlists/p.mine/tracks',{limit:100}],
    {items:[{type:'library-songs',id:'i.example'}],startPlaying:false}
  ]);
});
test('cannot operate after logout or without Apple authorization',async()=>{
  const h=harness();h.player.isAuthorized=false;
  await assert.rejects(()=>h.ctl.list(),/Connect/);
  assert.match(await h.ctl.run('next'),/Connect/);
  h.player.isAuthorized=true;h.close();
  assert.match(await h.ctl.run('pause'),/Connect/);
  await assert.rejects(()=>h.ctl.queue('p.mine',[{id:'p.mine'}]),/Connect/);
  assert.deepEqual(h.calls,[]);
});
test('front-end wiring is Studio-only and MusicKit SDK loads only from Apple',()=>{
  const read=path=>fs.readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  const admin=read('admin.html');assert.match(admin,/<script src="ash-studio-music\.js/);
  for(const path of ['client.html','dashboard.html'])if(fs.existsSync(new URL('../../'+path,import.meta.url)))assert.doesNotMatch(read(path),/ash-studio-music\.js/);
  assert.match(read('ash-studio-music.js'),/https:\/\/js-cdn\.music\.apple\.com\/musickit\/v3\/musickit\.js/);
  const handler=read('functions/api/ace.js');assert.ok(handler.indexOf('await admin(request)')<handler.indexOf("if(body.action==='apple_music_config')"));
  assert.match(handler,/STUDIO_APPLE_MUSIC_ENABLED==='true'/);
});

test('MusicKit config is owner-only, opt-in, and not returned by routine Studio status',async()=>{
  const authModule='data:text/javascript;base64,'+fs.readFileSync(new URL('../../cloudflare/studio-auth.js',import.meta.url)).toString('base64');
  const source=Buffer.from(fs.readFileSync(new URL('../../functions/api/ace.js',import.meta.url),'utf8').replace('../../cloudflare/studio-auth.js',authModule));
  const {onRequest}=await import('data:text/javascript;base64,'+source.toString('base64'));
  const previousFetch=globalThis.fetch;
  let allowed=true;
  const owner='12345678-1234-1234-1234-123456789abc';
  const key='test-header.test-payload.test-signature';
  globalThis.fetch=async url=>{
    const {pathname}=new URL(url);
    if(pathname==='/auth/v1/user')return Response.json({id:owner,email_confirmed_at:'synthetic'});
    if(pathname==='/rest/v1/studio_admins')return Response.json(allowed?[{user_id:owner}]:[]);
    throw Error('Unexpected external call');
  };
  const send=(action,env={},token='Bearer fake.token')=>onRequest({
    request:new Request('https://monsemedia.pages.dev/api/ace',{method:'POST',headers:{Origin:'https://monsemedia.pages.dev','Content-Type':'application/json',Authorization:token},body:JSON.stringify({action})}),env
  });
  try{
    const env={STUDIO_APPLE_MUSIC_ENABLED:'true',APPLE_MUSIC_DEVELOPER_TOKEN:key};
    assert.deepEqual(await (await send('apple_music_config',{APPLE_MUSIC_DEVELOPER_TOKEN:key})).json(),{enabled:false});
    assert.deepEqual(await (await send('apple_music_config',{...env,APPLE_MUSIC_DEVELOPER_TOKEN:'private key text'})).json(),{enabled:false});
    const cfg=await send('apple_music_config',env);
    assert.equal(cfg.headers.get('cache-control'),'no-store');
    assert.deepEqual(await cfg.json(),{enabled:true,developerToken:key});
    const routine=await send('status',env);
    assert.doesNotMatch(await routine.text(),/test-payload/);
    assert.equal((await send('apple_music_config',env,'')).status,401);
    allowed=false;
    const nonOwner=await send('apple_music_config',env);
    assert.equal(nonOwner.status,403);
    assert.doesNotMatch(await nonOwner.text(),/test-payload/);
  }finally{globalThis.fetch=previousFetch;}
});

