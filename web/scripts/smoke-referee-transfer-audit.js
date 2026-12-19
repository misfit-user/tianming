'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {cash,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const copy=x=>JSON.parse(JSON.stringify(x));
const source='test:transfer-audit';

async function setup(sovereign=true){
  const w=await enter({sovereign}),{c,R}=w;
  const original=c.callAI;
  c.P.ai.key='offline-fixture-only';c.callAI=async()=>JSON.stringify({actions:[cash]});
  try{
    const result=await R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1});
    assert.equal(result.reviewReady,true);
  }finally{c.P.ai.key='';c.callAI=original;}
  w.game.turn++;
  return w;
}
function projection(p){
  assert.deepEqual(copy(p),{
    receipt:'r2',claim:p.claim,ledger:{currency:'银',paid:60,
      out:{account:'region:甲州',amount:60,stock:40},in:{account:'region:乙州',amount:60,stock:130}}});
  assert.match(p.claim,/甲州.*乙州.*60/);
  assert.doesNotMatch(JSON.stringify(p),/transfer-audit|州库周转|丙州|actingPositionId/);
}
async function scenario({answers,expectCommit,hidden=false,sovereign=true}){
  const w=await setup(sovereign),{c,B,db,game}=w, start=game.turn,checked=[];
  const m=scripted(c,{source,tool:'transferPublic',own:sovereign,audit:{
    answers,check(p){
      projection(p);checked.push(copy(p));
      if(hidden)game._publicTreasuryTransfers.find(t=>t.id===source+':0:execute').private=true;
    }
  }});
  w.hook(m.judge);
  const request=B.request();
  assert.ok(request.ticket,JSON.stringify(request));
  const result=await B.run(request.ticket);
  assert.equal(result.state,expectCommit?'committed':'rolled-back',JSON.stringify({result,errors:w.errors}));
  if(hidden)assert.equal(result.rollbackCause,'original-changed');
  assert.equal(w.online(),0);
  assert.equal(m.writes(),1);
  assert.equal(checked.length,sovereign?answers.length:0);
  const written=expectCommit;
  assert.deepEqual(balances(c),written?[40,130,80]:[100,70,80]);
  assert.equal(game.turn,start+(expectCommit?1:0));
  assert.equal(game._publicTreasuryTransfers?.filter(t=>t.id===source+':0:execute').length||0,written?1:0);
  for(const slot of ['autosave','slot_0']){
    const saved=await db.api.load(slot);
    if(!expectCommit){assert.equal(saved,null);continue;}
    assert.equal(saved.gameState.GM.turn,start+1);
    assert.doesNotMatch(JSON.stringify(saved.gameState.GM._savedAiMemory),/甲州|乙州|transfer-audit/);
  }
}
(async()=>{
  await scenario({answers:['wrong','accept'],expectCommit:true});
  await scenario({answers:['deny','deny','deny'],expectCommit:false});
  await scenario({answers:['accept'],expectCommit:false,hidden:true});
  await scenario({answers:[],expectCommit:true,sovereign:false});
  console.log('PASS independent same-side two-till audit: exact projection and retry, fail-closed, private/revoked receipts, non-sovereign route and actual save pair');
})().catch(e=>{console.error(e);process.exitCode=1;});
