'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const copy=x=>JSON.parse(JSON.stringify(x));
const source='test:office-audit';
const vacant={type:'office_change',kind:'appoint',targetId:'l',positionId:'va',actingPositionId:'pa'};

async function exercise(mode){
  const own=mode!=='other-seat';
  const w=await enter({sovereign:own}),{c,R,B,db,game}=w;
  const appoint=()=>c.TM.OfficeHolderState.position(game,{organizationId:'fa',positionId:'va'});
  const original=c.callAI;
  c.liaison.privateBiography='不可出案牍的别传';
  c.P.ai.key='offline-fixture-only';c.callAI=async()=>JSON.stringify({actions:[vacant]});
  try{
    const proposal=await R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1});
    assert.equal(proposal.reviewReady,true);
  }finally{c.P.ai.key='';c.callAI=original;}
  game.turn++;
  const checked=[],calls=[],answers=mode==='denied'?['deny','deny','deny']:mode==='retry'?['wrong','accept']:['accept'];
  const m=scripted(c,{source,tool:'fillVacancy',own,audit:{answers,check(p){
    checked.push(copy(p));
    assert.deepEqual(copy(p),{receipt:'r2',claim:'甲国 甲署·甲缺〔va〕 实缺→联络人〔l〕',
      ledger:{office:'甲署·甲缺',before:'实缺',holder:'联络人',after:'已任一员'}});
    assert.doesNotMatch(JSON.stringify(p),/别传|政治|actingPositionId|office-audit|乙国/);
    const holder=appoint().pos.actualHolders[0];
    assert.equal(holder.appointmentId,source+':0');
    if(mode==='stale')holder.private=true;
  }}});
  w.hook((conv,opt)=>{calls.push(opt.id);return m.judge(conv,opt);});
  const request=B.request();
  assert.ok(request.ticket,JSON.stringify(request));
  const result=await B.run(request.ticket);
  const pass=mode==='retry'||!own;
  assert.equal(result.state,pass?'committed':'rolled-back',JSON.stringify({result,errors:w.errors}));
  if(mode==='stale')assert.equal(result.rollbackCause,'original-changed');
  assert.equal(w.online(),0);
  assert.equal(m.writes(),1);
  assert.equal(checked.length,own?answers.length:0);
  assert.equal(appoint().pos.actualHolders.length,pass?1:0);
  if(pass){
    const holder=appoint().pos.actualHolders[0];
    assert.equal(holder.appointmentId,source+':0');
    assert.equal(holder.characterId,'l');
    if(own)assert(calls.lastIndexOf('referee-office-audit')<calls.indexOf('referee-chronicle'));
    else assert(!calls.includes('referee-office-audit'));
  }else assert(!calls.includes('referee-chronicle'));
  for(const slot of ['autosave','slot_0']){
    const saved=await db.api.load(slot);
    if(!pass){assert.equal(saved,null);continue;}
    assert.equal(saved.gameState.GM.turn,3);
    assert.doesNotMatch(JSON.stringify(saved.gameState.GM._savedAiMemory),/联络人|甲缺|office-audit/);
  }
}
(async()=>{
  for(const mode of ['retry','denied','stale','other-seat'])await exercise(mode);
  console.log('PASS independent actual office holder review: exact aperture, decline/retry, protected originals, one appointment, paired save and rollback');
})().catch(e=>{console.error(e);process.exitCode=1;});
