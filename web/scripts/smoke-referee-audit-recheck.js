'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {cash,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const source='test:audit-recheck';
const keys=['autosave','slot_0'];
const originals=db=>Promise.all(keys.map(k=>db.api.load(k)));

async function prepare(){
  const w=await enter(),{c,R,B}=w;
  const online=c.callAI;
  c.P.ai.key='offline-fixture-only';c.callAI=async()=>JSON.stringify({actions:[cash]});
  try {
    assert.equal((await R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1})).reviewReady,true);
  } finally {c.P.ai.key='';c.callAI=online;}
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(w.game.turn,2);
  assert.deepEqual(balances(c),[100,70,80]);
  return w;
}
async function auditExhausts(w){
  const {B,c,db,game}=w, old=await originals(db),sends=[];
  const fresh=scripted(c,{source,tool:'transferPublic',own:true,audit:{answers:['deny','deny','deny']}});
  w.hook((conv,opt)=>{sends.push(opt.id);return fresh.judge(conv,opt);});
  const ticket=B.request().ticket,oldSecond=B.request().ticket;
  assert(ticket&&oldSecond);
  const failed=await B.run(ticket);
  assert.equal(failed.state,'rolled-back',JSON.stringify({failed,errors:w.errors}));
  assert.equal(failed.rollbackCause,'audit-incomplete',JSON.stringify({failed,errors:w.errors}));
  assert.ok(failed.recheckToken);
  assert.equal(B.request().ready,false,'no implicit retry');
  assert.equal(game.turn,2);
  assert.equal(fresh.writes(),1,'temporary actual transfer was performed only once');
  assert.equal(sends.filter(x=>x==='referee-transfer-audit').length,3);
  assert(!sends.includes('referee-chronicle'));
  assert.deepEqual(balances(c),[100,70,80]);
  assert.deepEqual(await originals(db),old,'both existing slots keep the prior committed day and state');
  return {ticket,oldSecond,failed};
}
async function sameShelf(){
  const w=await prepare(),{B,c,db,game}=w,{ticket,oldSecond,failed}=await auditExhausts(w);
  const before=w.asks(),factoryBefore=w.factories();
  assert.equal(await B.recheckStopped(failed.recheckToken,()=>true),true);
  assert.equal(await B.recheckStopped(failed.recheckToken,()=>true),false,'offer consumed at most once');
  assert.equal(w.asks(),before,'recheck opens only confirmation, not the judge');
  assert.equal(w.factories(),factoryBefore);
  assert.equal((await B.run(ticket)).state,'blocked');
  assert.equal((await B.run(oldSecond)).state,'blocked');
  const retry=scripted(c,{source,tool:'transferPublic',own:true});
  w.hook(retry.judge);
  const next=B.request().ticket;
  assert(next&&next!==ticket);
  assert.equal((await B.run(next)).state,'committed',w.errors.join('\n'));
  assert.equal(retry.writes(),1);
  assert.equal(w.factories(),factoryBefore+1);
  assert.deepEqual(balances(c),[40,130,80]);
  assert.equal(game._publicTreasuryTransfers.filter(x=>x.id===source+':0:execute').length,1);
  for(const row of await originals(db))assert.equal(row.gameState.GM.turn,3);
  assert.equal(w.online(),0);
}
async function alterCheckpointContents(w){
  const {db}=w,before=await originals(db), checkpoint=await db.api.load('pre_endturn');
  const backing=[...w.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  const records=backing.rows('saves'),raw=records.get('pre_endturn');
  assert.equal(raw._compressed,false);
  const altered=checkpoint.gameState.GM.adminHierarchy.fa.divisions[0].publicTreasury.money;
  assert.equal(altered.stock,100);
  altered.stock=129;
  records.set('pre_endturn',{...raw,gameState:JSON.stringify(checkpoint.gameState)});
  const reread=await db.api.load('pre_endturn');
  assert.equal(reread.gameState.GM.adminHierarchy.fa.divisions[0].publicTreasury.money.stock,129);
  const {gameState:oldState,...originalMetadata}=checkpoint,{gameState:newState,...newMetadata}=reread;
  assert.deepEqual(newMetadata,originalMetadata);
  assert.deepEqual(await originals(db),before,'the canonical slots must not take part in the fixture change');
}
async function stale(kind){
  const w=await prepare(),{B,c,db}=w,{failed}=await auditExhausts(w),before=w.asks();
  if(kind==='other-view')c.__newui={game:{perspective:()=>({previewing:true})}};
  if(kind==='checkpoint'){
    const r=await db.api.load('pre_endturn');
    assert(await db.api.save('pre_endturn',r.gameState,{...r,snapshotId:'separate-snapshot'}));
  }
  if(kind==='checkpoint-content')await alterCheckpointContents(w);
  if(kind==='advanced'||kind==='checkpoint-content-late'){
    assert.equal(await B.recheckStopped(failed.recheckToken,()=>true),true);
    const ticket=B.request().ticket, prior=(await db.api.load('slot_0')).gameState;
    if(kind==='advanced') await db.api.saveManyAtomic(keys.map(id=>({id,gameState:{...prior,GM:{...prior.GM,turn:3}},meta:{type:'auto',turn:3}})));
    else await alterCheckpointContents(w);
    assert.equal((await B.run(ticket)).state,'blocked');
    assert.equal((await db.api.load('slot_0')).gameState.GM.turn,kind==='advanced'?3:2);
  }else assert.equal(await B.recheckStopped(failed.recheckToken,()=>true),false);
  assert.equal(w.asks(),before);
  assert.equal(B.request().ready,false);
}
async function unrelatedModelFailure(){
  const w=await enter(),{B}=w;
  w.hook(()=>{throw Object.assign(Error('fictional driver failure'),{code:'REFEREE_AUDIT_INCOMPLETE'});});
  const r=await B.run(B.request().ticket);
  assert.equal(r.state,'rolled-back');
  assert.notEqual(r.rollbackCause,'audit-incomplete');
  assert.equal(r.recheckToken,undefined);
  assert.equal(B.request().ready,false);
  assert.equal(w.online(),0);
}
(async()=>{
  await sameShelf();
  for(const variant of ['other-view','checkpoint','advanced','checkpoint-content','checkpoint-content-late'])await stale(variant);
  await unrelatedModelFailure();
  console.log('PASS exhausted independent audit permits one same-shelf recheck and fresh confirmation; no automatic retry, checkpoint replacement, foreign view or duplicate write');
})().catch(e=>{console.error(e);process.exitCode=1;});
