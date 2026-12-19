'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,issue,installJudge}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const sid='sc-tang840-840',keys=['autosave','slot_0'],pair=w=>Promise.all(keys.map(k=>w.db.api.load(k)));
const plain=x=>JSON.parse(JSON.stringify(x)),view=resume=>({resume,current:()=>true,watch(){}});
function nativeAdapter(c){
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
  const start=src.indexOf('const saveMeta ='),end=src.indexOf('// ---------- 动作 ----------',start);
  return vm.runInContext('(()=>{const w=window,desktop=()=>false,boot=async()=>{},rehearse=()=>w.TM.Referee.Rehearsal;'+src.slice(start,end)+';return saves;})()',c);
}
async function oldDocument(){
  const w=await setup({archiveDigest:true});w.game.culturalWorks=[];
  const first=w.id,{B,db}=w;
  installJudge(w);
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(w.c.P.keju.quotaPerExam,370);
  const before=await pair(w);
  issue(w,370,410);
  let called,late;
  const started=new Promise(r=>called=r),waiting=new Promise(r=>late=r);
  w.hook(()=>{called();return waiting;});
  const token=B.request().ticket,pending=B.run(token);
  await started;
  const now=await db.api.load('pre_endturn');
  assert.equal(now.refereeNextArchive.priorChecksum,before[0].refereeArchive.checksum);
  assert.equal(now.refereeNextArchive.snapshotId,now.snapshotId);
  assert.equal(now.gameState.GM.turn,2);
  assert.equal(now.gameState.P.keju.quotaPerExam,370);
  assert(now.gameState.GM.edicts.some(e=>e.id===w.id),'the true player order exists only on the current checkpoint');
  assert(before.every(x=>x.gameState.GM.edicts.every(e=>e.id!==w.id)));
  assert(B.stop(token));
  const stopped=await pending;
  assert(stopped.stopped&&stopped.recheckToken);
  late({ok:true,text:'旧答复不再使用',stop:'end_turn'});
  assert.deepEqual(plain(await pair(w)),plain(before));
  return {w,first,stopped,before};
}
async function prepareFresh(w){
  const fresh=await enter({worldBooks:w.worldBooks,freshMenu:true}),{c}=fresh;
  restoreFixture(c);
  for(const f of ['tm-qiju-ledger.js','tm-edict-outcomes.js','tm-referee-write-civic.js','tm-hongyan-edict-ui.js'])c.load(f);
  const node=c._$;c._$=id=>({...node(id),value:''});
  return fresh;
}
async function readLatest(fresh,w){
  const {B,c}=fresh,loader=nativeAdapter(c);
  assert.equal(B.canReopenArchive('next'),false);
  assert.equal((await B.stageNextArchive(sid,fresh.factory)).ok,true);
  assert.equal(B.request().ready,false);
  assert.equal(fresh.factories(),0);
  assert.equal(B.canReopenArchive('initial'),false);
  assert.equal(B.canReopenArchive(),false);
  assert.equal(await loader.load('pre',view('next')),true,fresh.errors.join('\n'));
  assert.equal(c.GM.turn,2);
  assert.equal(c.P.keju.quotaPerExam,370);
  assert(c.GM.edicts.some(e=>e.id===w.id));
  assert.equal(fresh.asks(),0);assert.equal(fresh.factories(),0);
  return fresh;
}
async function resumed(){
  const {w,first,before}=await oldDocument();
  const historic=await prepareFresh(w);
  assert.equal((await historic.B.stageArchive(sid,historic.factory)).ok,true);
  assert.equal(await nativeAdapter(historic.c).load('slot:0',view(true)),true);
  assert(!historic.c.GM.edicts.some(e=>e.id===w.id),'canonical old archive is not misrepresented as the current pre-click record');
  const f=await readLatest(await prepareFresh(w),w),{B,c}=f;
  assert.deepEqual(plain(await pair(f)),plain(before));
  installJudge({...f,id:w.id,from:370,to:410,currentFact:w.currentFact});
  assert.equal((await B.run(B.request().ticket)).state,'committed',f.errors.join('\n'));
  assert.equal(c.P.keju.quotaPerExam,410);
  for(const id of [first,w.id]){
    const row=c.GM._edictTracker.find(x=>x.id===id);
    assert.equal(row.status,'completed');
    assert.equal(row.outcomes.length,1);
  }
  for(const row of await pair(f))assert.equal(row.gameState.GM.turn,3);
  assert.equal(f.online(),0);
}
async function advancedMeanwhile(){
  const {w,stopped}=await oldDocument(),f=await readLatest(await prepareFresh(w),w);
  const token=f.B.request().ticket;assert(token);
  assert.equal(await w.B.recheckStopped(stopped.recheckToken,()=>true),true);
  installJudge(w);
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal((await f.B.run(token)).state,'blocked');
  assert.equal(f.asks(),0);
  for(const row of await pair(f))assert.equal(row.gameState.GM.turn,3);
  const last=await prepareFresh(w);
  assert.equal((await last.B.stageNextArchive(sid,last.factory)).ok,false);
}
async function badAnchor(mode){
  const {w}=await oldDocument(),f=await prepareFresh(w);
  const backing=[...f.worldBooks.backings.values()][0],records=backing.rows('saves');
  if(mode==='no-anchor')for(const key of keys)assert(await f.db.api.delete(key));
  else if(mode==='wrong-commit'){
    const p=records.get('pre_endturn');
    records.set('pre_endturn',{...p,refereeNextArchive:{...p.refereeNextArchive,priorChecksum:'0'.repeat(64)}});
  }else if(mode==='different-pair'){
    for(const key of keys){
      const row=records.get(key),state=JSON.parse(row.gameState);
      state.P.keju.quotaPerExam=399;
      records.set(key,{...row,gameState:JSON.stringify(state)});
    }
  }
  assert.equal((await f.B.stageNextArchive(sid,f.factory)).ok,false);
  assert.equal((await f.B.stageInitialArchive(sid,f.factory)).ok,false);
  assert.equal(f.asks(),0);
}
(async()=>{
  await resumed();await advancedMeanwhile();
  for(const mode of ['no-anchor','wrong-commit','different-pair'])await badAnchor(mode);
  console.log('PASS current-turn native recovery preserves player orders after a proven prior commit, no replay or rewind, and no reply before fresh confirmation');
})().catch(e=>{console.error(e);process.exitCode=1;});
