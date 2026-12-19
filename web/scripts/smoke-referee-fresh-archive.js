'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const copy=x=>JSON.parse(JSON.stringify(x));
const sid='sc-tang840-840',keys=['autosave','slot_0'],pair=w=>Promise.all(keys.map(id=>w.db.api.load(id)));
function uiLoader(c){
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
  const start=src.indexOf('const saveMeta ='),end=src.indexOf('// ---------- 动作 ----------',start);
  return vm.runInContext('(()=>{const w=window,desktop=()=>false,boot=async()=>{},rehearse=()=>w.TM.Referee.Rehearsal;'+src.slice(start,end)+';return saves;})()',c);
}
async function original(){
  const w=await setup({archiveDigest:true});w.game.culturalWorks=[];
  installJudge(w);
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  return w;
}
async function menu(old,options={}){
  const w=await enter({worldBooks:old.worldBooks,freshMenu:true,...options});
  restoreFixture(w.c);
  const node=w.c._$;w.c._$=id=>({...node(id),value:''});
  return w;
}
const view=(resume=true)=>({resume,current:()=>true,watch(){}});
async function nextTurn(){
  const old=await original(),oldCount=old.asks(),before=await pair(old);
  const stamp=before[0].refereeArchive;
  assert.equal(stamp.sid,sid);assert.equal(stamp.turn,2);
  assert.match(stamp.checksum,/^[a-f0-9]{64}$/);
  assert.deepEqual(copy(stamp),copy(before[1].refereeArchive));
  assert(!Object.hasOwn(before[0].gameState.GM,'refereeArchive'));
  let exported;
  old.c.TM.fileExport={async saveJsonParts(parts){exported=parts.join('');return {mode:'fixture-only'};}};
  await old.c.SaveManager.exportSave(0);
  assert(exported);
  assert.doesNotMatch(exported,/refereeArchive|fixed.*factory/,'portable export contains neither out-of-game proof nor a grant');
  const fresh=await menu(old),{c,B,db}=fresh,app=uiLoader(c);
  assert.equal(B.canReopenArchive(),false);
  assert.equal(B.offerArchiveResume(),null);
  await assert.rejects(app.load('slot:0',view()),/未能读入/);
  assert.equal(B.request().ready,false);
  assert.equal(fresh.factories(),0);
  assert.equal((await B.stageArchive(sid,fresh.factory)).ok,true);
  assert.equal(B.canReopenArchive(),true);
  assert.equal(B.request().ready,false);
  assert.equal(fresh.factories(),0);
  assert.equal(await app.load('slot:0',view()),true);
  assert.equal(c.GM.turn,2);
  assert.equal(c.GM._timelineId,stamp.timelineId);
  assert.equal(c.P.keju.quotaPerExam,370);
  assert.equal(fresh.asks(),0);
  assert.deepEqual(copy(await pair(fresh)),copy(before),'fresh authority and read itself do not write either original slot');
  const ticket=B.request().ticket;assert(ticket);
  assert.equal((await B.run(ticket)).state,'committed',fresh.errors.join('\n'));
  assert.equal(fresh.online(),0);assert.equal(old.asks(),oldCount);
  assert.equal(c.GM._edictTracker.find(x=>x.id===old.id).outcomes.length,1);
  for(const key of keys){
    const row=await db.api.load(key);
    assert.equal(row.gameState.GM.turn,3);
    assert.equal(row.refereeArchive.turn,3);
  }
}
async function blocked(mode){
  const old=await original(),fresh=await menu(old),{B,c,db}=fresh,prior=await pair(fresh);
  const backing=[...fresh.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  const pub=backing.rows('saves');
  if(mode==='same-content-replacement'){
    const autosave=prior[0];
    assert(await db.api.save('autosave',autosave.gameState,autosave));
  }else if(mode==='changed-matching-pair'){
    for(const key of keys){
      const row=pub.get(key),parsed=JSON.parse(row.gameState);
      parsed.P.keju.quotaPerExam=399;
      pub.set(key,{...row,gameState:JSON.stringify(parsed)});
    }
  }else if(mode==='foreign-proof'){
    for(const key of keys){const row=pub.get(key);pub.set(key,{...row,refereeArchive:{...row.refereeArchive,shelf:'8'.repeat(32)}});}
  }else if(mode==='ordinary-open'){
    assert((await B.stageArchive(sid,fresh.factory)).ok);
    const token=B.offerArchiveResume();
    assert(await uiLoader(c).load('slot:0',view(false)));
    assert.equal(await B.reopenArchive(token,()=>true),false);
    assert.equal(B.canReopenArchive(),false);
    assert.equal(B.request().ready,false);
    assert.equal(fresh.asks(),0);
    return;
  }else if(mode==='pending-replaced'){
    assert((await B.stageArchive(sid,fresh.factory)).ok);
    const row=pub.get('autosave');pub.set('autosave',{...row,refereeArchive:{...row.refereeArchive,turn:9}});
    await assert.rejects(uiLoader(c).load('slot:0',view()),/未能读入/);
    assert.equal(fresh.asks(),0);
    return;
  }
  assert.equal((await B.stageArchive(mode==='wrong-volume'?'sc-tianqi7-1627':sid,fresh.factory)).ok,false);
  assert.equal(B.canReopenArchive(),false);
  assert.equal(fresh.asks(),0);
}
if(require.main===module)(async()=>{
  await nextTurn();
  for(const mode of ['same-content-replacement','changed-matching-pair','foreign-proof','wrong-volume','ordinary-open','pending-replaced'])await blocked(mode);
  console.log('PASS fresh document continuation requires a fresh authorized fixed driver and the actual same-shelf canonical pair; opening runs no replies, later explicit turn writes once');
})().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={uiLoader,menu};
