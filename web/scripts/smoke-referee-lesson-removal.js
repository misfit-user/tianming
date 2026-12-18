'use strict';
const assert=require('node:assert/strict');
const {setup,issue,installJudge}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));
async function learned(){
  const w=await setup();w.game.culturalWorks=[];
  installJudge(w,{lesson:{}});
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(w.game._refereeLessons.length,1);
  return w;
}
async function afterSave(abort){
  const w=await learned(),{B,game:g,db,c}=w,originalId=w.id,origin=copy(g.edicts[0]),book=copy(g._edictTracker[0]);
  const other={...copy(g._refereeLessons[0]),practice:'confirm-seat-ledger',rule:'fillVacancy',title:'非本次目标'};
  g._refereeLessons.push(other);
  const token=B.prepareLessonRemoval(),prior=await db.api.load('slot_0');
  assert(token);assert.equal(B.confirmLessonRemoval({}),false);
  assert.equal(B.confirmLessonRemoval(token),true);
  assert.equal(B.confirmLessonRemoval(token),false);
  assert.equal(B.lessonRemovalPending(),true);
  assert.equal(g._refereeLessons.length,2);
  assert.deepEqual(copy(await db.api.load('slot_0')),copy(prior),'preparing does not alter either slot');
  issue(w,370,390);
  installJudge(w,{readLesson:{prior:originalId,present:false},lesson:{checked:()=>assert.fail('do not relearn the just-removed practice this turn')}});
  const disk=[...w.worldBooks.backings.values()][0];disk.options.holdWrites=true;
  const playing=B.run(B.request().ticket);
  const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
  const next=async()=>{
    const end=Date.now()+4000;while(!pending()&&Date.now()<end)await tick();
    assert(pending());return pending();
  };
  (await next()).complete();const pair=await next();
  assert.deepEqual(copy(g._refereeLessons),[other]);
  assert.equal(B.readPlayerLessons(),null);assert.deepEqual(copy(await db.api.load('slot_0')),copy(prior));
  disk.options.holdWrites=false;
  if(abort)pair.abort();else pair.complete();
  assert.equal((await playing).state,abort?'rolled-back':'committed',w.errors.join('\n'));
  assert.equal(g.turn,abort?2:3);assert.equal(c.P.keju.quotaPerExam,abort?370:390);
  assert.equal(g._refereeLessons[0].practice,abort?'separate-quota-and-exam':other.practice);
  assert.deepEqual(copy(g.edicts.find(e=>e.id===originalId)),origin);
  assert.deepEqual(copy(g._edictTracker.find(e=>e.id===originalId)),book);
  for(const key of ['autosave','slot_0']){
    const row=(await db.api.load(key)).gameState.GM;
    assert.equal(row._refereeLessons.some(x=>x.practice==='separate-quota-and-exam'),abort);
    assert.deepEqual(copy(row._edictTracker.find(e=>e.id===originalId)),book);
  }
  if(!abort){
    restoreFixture(c);c.closeSaveManager=()=>{};
    assert.equal(await c.SaveManager.loadFromSlot(0),true,w.notices.join('\n'));
    assert.deepEqual(copy(c.GM._refereeLessons),[other]);
  }
}
async function stale(){
  const w=await learned(),{B,game:g}=w, record=g._refereeLessons[0],e=g.edicts[0];
  const token=B.prepareLessonRemoval();
  e.visibility='private';assert.equal(B.confirmLessonRemoval(token),false);
  delete e.visibility;assert.equal(B.confirmLessonRemoval(token),false);
  assert.equal(B.confirmLessonRemoval(B.prepareLessonRemoval()),true);
  assert.equal(B.cancelLessonRemoval(),true);
  assert.equal(B.lessonRemovalPending(),false);
  assert.equal(g._refereeLessons[0],record);
  const another=B.prepareLessonRemoval();
  B.retire();assert.equal(B.confirmLessonRemoval(another),false);
}
async function changedBeforeSend(){
  const w=await learned(),{B,game:g,db}=w;
  assert.equal(B.confirmLessonRemoval(B.prepareLessonRemoval()),true);
  g.edicts[0].visibility='private';
  issue(w,370,390);
  const asks=w.asks();
  assert.equal((await B.run(B.request().ticket)).state,'rolled-back',w.errors.join('\n'));
  assert.equal(w.asks(),asks);
  assert.equal(g._refereeLessons.length,1);
  assert.equal((await db.api.load('slot_0')).gameState.GM._refereeLessons.length,1);
}
async function changedAtCommit(){
  const w=await learned(),{B,game:g,db}=w;
  assert.equal(B.confirmLessonRemoval(B.prepareLessonRemoval()),true);
  const old=copy(g._refereeLessons[0]);
  issue(w,370,390);installJudge(w);
  const result=await B.run(B.request().ticket,{onProgress:stage=>{
    if(stage==='settling')g._refereeLessons.push(old);
  }});
  assert.equal(result.state,'rolled-back',w.errors.join('\n'));
  assert.equal(g._refereeLessons.length,1);assert.equal((await db.api.load('slot_0')).gameState.GM.turn,2);
}
(async()=>{
  await stale();await changedBeforeSend();await afterSave(true);await afterSave(false);await changedAtCommit();
  console.log('PASS same-view explicit removal omits the lesson from next inference, confirms atomically, preserves original accounts and survives native reread');
})().catch(e=>{console.error(e);process.exitCode=1;});
