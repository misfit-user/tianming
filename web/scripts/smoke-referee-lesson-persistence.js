'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const acorn=require('acorn');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const {tick}=require('./lib-storage-read-deadlines');
const key='refereeLessonLimit';
const source=f=>fs.readFileSync(path.join(__dirname,'../',f),'utf8');
function util(c){
  install(c,'tm-utils.js',['saveP','_tmPersistLiteSkeleton','_tmStripAiKeyView','_tmLiteSafeConf']);
}
function install(c,file,names){
  const src=source(file);
  for(const name of names){
    const n=acorn.parse(src,{ecmaVersion:'latest'}).body.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);
    assert(n,name);vm.runInContext(src.slice(n.start,n.end),c,{filename:file+':'+name});
  }
}
async function failedStorage(){
  const w=await setup(),{c}=w;
  util(c);
  const p=c.TM.Referee.LessonLimit,old=c.P.conf;
  const savedWrite=w.worldBooks.storage.setItem;
  const db=[...w.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  db.options.throwTransaction=true;
  w.worldBooks.storage.setItem=()=>{throw Error('deliberate browser preferences storage failure');};
  // Actual legacy saveP intentionally still returns true for best-effort P,
  // even when neither of its independent write paths succeeds.
  assert.equal(c.saveP({light:true}),true);
  await tick();
  assert(w.errors.some(e=>e.includes('deliberate browser preferences storage failure')));
  assert(w.errors.some(e=>e.includes('Fixture transaction failure')));
  assert.throws(()=>p.set(0),/心得上限|storage/);
  assert.equal(c.P.conf,old);assert.equal(p.read(),200);
  assert.equal(w.worldBooks.storage.getItem('tm_P_lite'),null);
  w.worldBooks.storage.setItem=savedWrite;
  assert.equal(p.set(25),25,'a verified standalone preference does not falsely depend on a broken project write');
  const scoped=c.TM.RefereeRehearsalStorage.scopedStorage(),before=c.P.conf;
  w.worldBooks.storage.setItem=()=>{}; // write returns, but device readback has not changed
  assert.throws(()=>p.set(0),/回读不符/);
  assert.equal(c.P.conf,before);assert.equal(p.read(),25);
  assert.equal(scoped.getItem('tm_referee_lesson_limit'),'25');
  w.worldBooks.storage.setItem=savedWrite;db.options.throwTransaction=false;
}
function renderAdapters(c){
  const noop=()=>{};
  Object.assign(c,{_$:()=>({style:{},classList:{add:noop}}),enterGame:noop,renderOfficeTree:noop,renderBiannian:noop,
    renderMemorials:noop,renderJishi:noop,loadT:noop,showScnManage:noop});
  Object.assign(c.ChronicleSystem,{deserialize:noop});
  const src=source('tm-save-world-validation.js');vm.runInContext(src,c);
  vm.runInContext(source('tm-save-stable-id-migration.js'),c);
  install(c,'tm-patches-start.js',['_tmCulturalRestoreOptions','_tmSavedCulturalSource','_tmRestoredCulturalWorks']);
  c.TM.Referee.Rehearsal?.retire?.();
}
async function archive(){
  const w=await setup(),{c}=w;
  util(c);
  installJudge(w,{lesson:{}});
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  const row=(await w.db.api.load('slot_0')).gameState.GM;
  const track=row._edictTracker.find(t=>t.id===w.id),lesson=row._refereeLessons[0];
  const stamp={matter:lesson.matter,number:lesson.receipt};
  assert.deepEqual(track.outcomes[0]._refereeReceipt,stamp);
  renderAdapters(c);
  const p=c.TM.Referee.LessonLimit;
  const deviceKey='tm_referee_lesson_limit';
  async function openOlder(store,slot,turn,saved){
    const before={GM:structuredClone(c.GM),P:structuredClone(c.P)};
    before.P.conf={...before.P.conf,[key]:saved};
    before.GM.turn=turn;
    before.GM.culturalWorks=[];
    assert.equal(await store.save('slot_'+slot,before,{turn,type:'manual'}),true);
    c.P.conf[key]=487; // even a stale in-memory boot/project cache must not win
    assert.equal(await c.SaveManager.loadFromSlot(slot),true,[...w.notices,...w.errors].join('\n'));
    assert.equal(c.GM.turn,turn);
  }
  w.worldBooks.storage.setItem(deviceKey,'63');
  assert.equal(p.read(),200,'a fresh preview profile never inherits ordinary device settings');
  assert.equal(p.set(0),0);
  const isolated=c.TM.RefereeRehearsalStorage.scopedStorage();
  await openOlder(w.db.api,2,8,200);
  assert.equal(c.P.conf[key],0);
  assert.equal(p.read(),0);
  const stored=c.GM._edictTracker.find(t=>t.id===w.id).outcomes[0]._refereeReceipt;
  assert.deepEqual(JSON.parse(JSON.stringify(stored)),stamp,'actual archive restore retains the original case/receipt binding');
  assert.equal(w.worldBooks.storage.getItem(deviceKey),'63');
  assert.equal(isolated.getItem(deviceKey),'0');
  const ordinary=w.worldBooks.tab();await ordinary.api.open();
  c.TM_SaveDB=ordinary.api;c.location=ordinary.c.location;c.__tmRefereeOfflineShelf=undefined;
  vm.runInContext(source('tm-referee-rehearsal-storage.js'),c);
  assert.equal(p.read(),63);
  await openOlder(ordinary.api,2,9,0);
  assert.equal(c.P.conf[key],63);
  assert.equal(p.read(),63);
  assert.equal(isolated.getItem(deviceKey),'0');
}
async function main(){
  if(process.env.TEST!='archive')await failedStorage();
  if(process.env.TEST!='storage')await archive();
  console.log('PASS storage truth and exact archived refolding of a verified device preference');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
