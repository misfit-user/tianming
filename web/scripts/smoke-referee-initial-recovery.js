'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const sid='sc-tang840-840', action=()=>({resume:'initial',current:()=>true,watch(){}});
const keys=['autosave','slot_0'],pair=w=>Promise.all(keys.map(k=>w.db.api.load(k)));
const scope=w=>{for(const f of ['tm-qiju-ledger.js','tm-edict-outcomes.js','tm-referee-write-civic.js','tm-hongyan-edict-ui.js'])w.c.load(f);};
function nativeAdapter(c){
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
  const start=src.indexOf('const saveMeta ='),end=src.indexOf('// ---------- 动作 ----------',start);
  return vm.runInContext('(()=>{const w=window,desktop=()=>false,boot=async()=>{},rehearse=()=>w.TM.Referee.Rehearsal;'+src.slice(start,end)+';return saves;})()',c);
}
async function interrupted(){
  const old=await setup({archiveDigest:true}),{B,game}=old;
  game.culturalWorks=[];
  let called,late;
  const started=new Promise(r=>called=r),waiting=new Promise(r=>late=r);
  old.hook(()=>{called();return waiting;});
  const turn=B.request().ticket,running=B.run(turn);
  await started;
  const row=await old.db.api.load('pre_endturn');
  assert.equal(row.gameState.GM.turn,1);
  assert.equal(row.gameState.P.keju.quotaPerExam,350);
  assert.equal(row.gameState.GM.edicts[0].id,old.id,'the actual original pre-click order survives');
  assert.equal(row.refereeInitialArchive.snapshotId,row.snapshotId);
  assert.match(row.refereeInitialArchive.checksum,/^[a-f0-9]{64}$/);
  assert(!Object.hasOwn(row.gameState.GM,'refereeInitialArchive'));
  assert(B.stop(turn));
  const stopped=await running;
  assert(stopped.stopped&&stopped.recheckToken);
  assert.deepEqual(await pair(old),[null,null]);
  late({ok:true,text:'迟到也不用',stop:'end_turn'});
  return {old,stopped};
}
async function freshPage(old){
  const fresh=await enter({worldBooks:old.worldBooks,freshMenu:true}),{B,c}=fresh;
  restoreFixture(c);scope(fresh);
  const node=c._$;c._$=id=>({...node(id),value:''});
  assert.equal(B.canReopenArchive('initial'),false);
  const adapter=nativeAdapter(c);
  await assert.rejects(adapter.load('pre',action()),/未能读入/);
  assert.equal((await B.stageArchive(sid,fresh.factory)).ok,false,'pre-turn is not a committed archive');
  assert.equal((await B.stageInitialArchive(sid,fresh.factory)).ok,true);
  assert.equal(B.canReopenArchive('initial'),true);
  assert.equal(B.canReopenArchive(),false);
  assert.equal(await adapter.load('pre',action()),true,fresh.errors.join('\n'));
  assert.equal(c.GM.turn,1);assert.equal(c.P.keju.quotaPerExam,350);
  assert.equal(c.GM.edicts[0].id,old.id);
  assert.equal(fresh.asks(),0);
  assert.deepEqual(await pair(fresh),[null,null]);
  return fresh;
}
async function first(){
  const {old}=await interrupted(),fresh=await freshPage(old),{B,c}=fresh;
  installJudge({...fresh,id:old.id,original:old.original,currentFact:old.currentFact,from:350,to:370});
  const next=B.request().ticket;assert(next);
  assert.equal((await B.run(next)).state,'committed',fresh.errors.join('\n'));
  verify(old,c.GM,c.P.keju,2);
  for(const slot of await pair(fresh))assert.equal(slot.gameState.GM.turn,2);
  assert.equal(fresh.online(),0);
}
async function anotherCommitWins(){
  const {old,stopped}=await interrupted(),fresh=await freshPage(old);
  const next=fresh.B.request().ticket;assert(next);
  assert.equal(await old.B.recheckStopped(stopped.recheckToken,()=>true),true);
  installJudge(old);
  assert.equal((await old.B.run(old.B.request().ticket)).state,'committed',old.errors.join('\n'));
  assert.equal((await fresh.B.run(next)).state,'blocked','check the shelf again right before any authoritative continuation');
  assert.equal(fresh.asks(),0);
  const later=await enter({worldBooks:old.worldBooks,freshMenu:true});
  assert.equal((await later.B.stageInitialArchive(sid,later.factory)).ok,false,'a durable later pair excludes the old first checkpoint');
  for(const row of await pair(fresh))assert.equal(row.gameState.GM.turn,2);
}
async function modifiedCheckpoint(){
  const {old}=await interrupted(),fresh=await enter({worldBooks:old.worldBooks,freshMenu:true});
  const book=[...fresh.worldBooks.backings.values()][0],set=book.rows('saves'),base=set.get('pre_endturn');
  const state=JSON.parse(base.gameState);state.P.keju.quotaPerExam=360;
  set.set('pre_endturn',{...base,gameState:JSON.stringify(state)});
  assert.equal((await fresh.B.stageInitialArchive(sid,fresh.factory)).ok,false);
  assert.equal(fresh.asks(),0);
}
(async()=>{
  await first();await anotherCommitWins();await modifiedCheckpoint();
  console.log('PASS first unfinished turn safely reopens its real checkpoint with a fresh driver; no reply or accounting until confirmation, no replay after a competing commit');
})().catch(e=>{console.error(e);process.exitCode=1;});
