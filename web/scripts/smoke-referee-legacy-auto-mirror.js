'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const plain=x=>JSON.parse(JSON.stringify(x));
function originalAdapter(c){
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
  const start=src.indexOf('const saveMeta ='),end=src.indexOf('// ---------- 动作 ----------',start);
  assert(start>=0&&end>start);
  return vm.runInContext('(()=>{const w=window,desktop=()=>false,boot=async()=>{},rehearse=()=>w.TM.Referee.Rehearsal;'+src.slice(start,end)+';return saves;})()',c);
}
const view=(resume=false)=>({resume,current:()=>true,watch(){}});
async function prepared(){
  const w=await setup();w.game.culturalWorks=[];
  installJudge(w);
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  restoreFixture(w.c);
  return {...w,adapter:originalAdapter(w.c)};
}
async function onlyMirror(){
  const w=await prepared(),{c,db,B,adapter,game}=w;
  const mirror=await db.api.load('autosave'),before=w.asks();
  assert(await db.api.delete('slot_0'));
  c._getSaveIndex=()=>({slot_0:{name:'陈旧主槽索引',turn:110}});
  const list=await adapter.list(),row=list.slots.find(x=>x.auto);
  assert.equal(row.key,'auto-mirror');assert.equal(row.slot,null);
  assert.equal(row.mirrorOnly,true);
  assert.equal(row.turn,2);
  assert(!list.slots.some(x=>x.key==='slot:0'));
  await assert.rejects(adapter.load(row.key,view(true)),/未能读入/);
  assert.equal(c.GM,game,'no resume disguised as plain mirror access');
  assert.equal(await adapter.load(row.key,view()),true,w.errors.join('\n'));
  assert.notEqual(c.GM,game);
  assert.notEqual(c.GM._timelineId,game._timelineId,'ordinary mirror opening forks normally');
  assert.equal(c.GM.turn,2);
  assert.equal(c.P.keju.quotaPerExam,370);
  assert.equal(B.request().ready,false);
  assert.equal(B.offerArchiveResume(),null);
  assert.equal(await db.api.load('slot_0'),null);
  assert.deepEqual(plain(await db.api.load('autosave')),plain(mirror),'read does not populate a missing primary slot');
  assert.equal(w.asks(),before);assert.equal(w.online(),0);
}
async function mainPresent(kind){
  const w=await prepared(),{c,db,B,adapter}=w,before=w.asks(),old=c.GM;
  const primary=await db.api.load('slot_0');
  assert.equal((await adapter.list()).slots.find(x=>x.auto).key,'slot:0');
  if(kind==='corrupt'){
    assert(await db.api.save('slot_0',null,primary));
    await assert.rejects(adapter.load('slot:0',view()),/未能读入/);
  }else if(kind==='appeared'){
    assert(await db.api.delete('slot_0'));
    assert.equal((await adapter.list()).slots.find(x=>x.auto).key,'auto-mirror');
    const load=db.api.load;
    db.api.load=async key=>{
      const r=await load(key);
      if(key==='autosave')await db.api.save('slot_0',primary.gameState,primary);
      return r;
    };
  }
  await assert.rejects(adapter.load('auto-mirror',view()),/未能读入/);
  assert.equal(c.GM,old);
  assert(B.ownsView(c.GM,c.P));
  assert.equal(w.asks(),before);assert.equal(w.online(),0);
}
async function primaryDuringHydration(kind){
  const w=await prepared(),old=w.c.GM,oldP=w.c.P,before=w.asks();
  const primary=await w.db.api.load('slot_0');
  assert(await w.db.api.delete('slot_0'));
  const peer=w.worldBooks.tab(w.B.partition());await peer.api.open();
  let hydrating,release;
  const wait=new Promise(r=>hydrating=r),held=new Promise(r=>release=r);
  w.c.TMOfficialScenarioLoader={async hydrateLoadedWorld(){hydrating();await held;}};
  const loading=w.adapter.load('auto-mirror',view());
  await wait;
  if(kind!=='absent')assert(await peer.api.save('slot_0',kind==='corrupt'?null:primary.gameState,primary));
  release();
  if(kind==='absent'){
    assert.equal(await loading,true);
    assert.notEqual(w.c.GM,old);
    assert.equal(w.B.request().ready,false);
  }else{
    await assert.rejects(loading,/未能读入/);
    assert.equal(w.c.GM,old);assert.equal(w.c.P,oldP);
    assert.equal(w.c.GM.turn,2);assert.equal(w.c.P.keju.quotaPerExam,370);
    assert.equal(w.B.request().ready,false); // rolled-back native load still invalidates stale confirmation leases
  }
  assert.equal(w.asks(),before);assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of ['valid','corrupt','absent'])await primaryDuringHydration(kind);
  await onlyMirror();
  for(const mode of ['present','corrupt','appeared'])await mainPresent(mode);
  console.log('PASS legacy autosave-only selection uses the actual native mirror, never substitutes for a present, corrupt or newly created primary, and does not restore rehearsal authority');
})().catch(e=>{console.error(e);process.exitCode=1;});
