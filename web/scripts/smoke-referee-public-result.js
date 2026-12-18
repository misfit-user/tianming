'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const {enter,committedLateRecord}=require('./lib-referee-rehearsal-storage');
const {cash,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const {mutations}=require('./lib-referee-quota-public-fixture');
const plain=x=>JSON.parse(JSON.stringify(x));
async function publicResult(){
  const w=await setup();
  w.game.currentIssues=[{id:'fixture:deferral',title:'公开水利原议',description:'本事须另核',status:'pending',visibility:'public'},
    {id:'fixture:secret',title:'秘议',description:'本位不可转传',status:'pending',visibility:'private'}];
  installJudge(w,{deferSecond:true});
  let review;
  assert.equal((await w.B.run(w.B.request().ticket,{onCommitted:(turn,locate,open)=>{
    assert.equal(turn,2);assert.equal(locate(),0);review=open;
  }})).state,'committed',w.errors.join('\n'));
  assert.deepEqual(plain(review()),{settled:1,deferred:1});
  assert.equal((await w.db.api.load('slot_0')).gameState.GM.turn,2);
  w.game.currentIssues[0].visibility='private';
  assert.deepEqual(plain(review()),{settled:1,deferred:0});
  w.game.shijiHistory.push({...w.game.shijiHistory[0]});
  assert.equal(review(),null);
  w.game.shijiHistory.pop();
  w.game._aiMemory[0]._refereeCloseout.sources[0].receipt='r999';
  assert.equal(review(),null);
  w.B.retire();assert.equal(review(),null);
}
async function changedVisibility(){
  for(const [label,mutate] of mutations){
    const w=await setup();
    installJudge(w);
    let review;
    assert.equal((await w.B.run(w.B.request().ticket,{onCommitted:(...args)=>{review=args[2];}})).state,'committed',w.errors.join('\n'));
    assert.deepEqual(plain(review()),{settled:1,deferred:0},label);
    mutate(w.game);
    const savedBooks=JSON.stringify([w.game.edicts,w.game.qijuHistory,w.game._edictTracker,w.game.letters]);
    assert.equal(review(),null,label);
    assert.equal(JSON.stringify([w.game.edicts,w.game.qijuHistory,w.game._edictTracker,w.game.letters]),savedBooks);
    assert.equal(w.c.P.keju.quotaPerExam,370,'withholding a projection is not undoing a real decree');
  }
}
async function limitKnown(){
  const w=await enter(),{c,R}=w,source='fixture:private-cash';
  const old=c.callAI;c.P.ai.key='offline-fixture-only';c.callAI=async()=>JSON.stringify({actions:[cash]});
  try{
    const r=await R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1});
    assert(r.reviewReady);
  }finally{c.P.ai.key='';c.callAI=old;}
  w.game.turn++;
  w.hook(scripted(c,{source,tool:'transferPublic',own:true}).judge);
  let review;
  const progress=[];
  assert.equal((await w.B.run(w.B.request().ticket,{onCommitted:(...args)=>{review=args[2];},onCaseProgress:m=>progress.push(m)})).state,'committed',w.errors.join('\n'));
  assert.deepEqual(progress,[],'the genuinely private paid transfer is not counted while waiting');
  assert.deepEqual(balances(c),[40,130,80]);
  assert.deepEqual(plain(review()),{settled:0,deferred:0},'private accounting is not counted even for the current ruler');
  assert.equal(w.online(),0);
}
async function main(){
  await publicResult();await changedVisibility();await limitKnown();await committedLateRecord();
  console.log('PASS native public result: only uniquely attested public outcomes, exact current view and confirmed save, no carry from limited books, no progress report before storage is confirmed');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
