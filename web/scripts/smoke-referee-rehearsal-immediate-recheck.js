'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {tick}=require('./lib-storage-read-deadlines');

async function exercise(kind){
  const first=kind==='valid',w=first?await setup():await enter();
  const {c,game:g,B,db}=w, priorPair=['autosave','slot_0'];
  if(first)installJudge(w);
  if(kind==='pair-changed'||kind==='changed-after-check'){
    assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
    assert.equal(g.turn,2);
  }
  const expected=g.turn,disk=[...w.worldBooks.backings.values()][0];
  disk.options.holdWrites=true;
  const old=B.request().ticket,unused=B.request().ticket,before=w.asks();
  let committed=0,restored=0;
  const work=B.run(old,{onCommitted:()=>committed++,onRestored:()=>restored++});
  const next=async()=>{
    const until=Date.now()+4200;
    while(Date.now()<until){
      const pending=disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
      if(pending)return pending;
      await tick();
    }
    throw Error(w.errors.join('\n')||'no real transaction');
  };
  const pre=await next();
  const isPre=kind==='pre-only';
  if(!isPre)pre.complete();
  const changed=isPre?pre:await next();
  assert.equal(changed.staged.filter(r=>r.store==='saves').length,isPre?1:2);
  disk.options.holdWrites=false;changed.abort();
  const result=await work;
  assert.equal(result.state,'rolled-back',w.errors.join('\n'));
  assert.equal(result.rollbackCause,'storage-aborted');
  assert.equal(result.sameView,true);assert.equal(committed,0);assert.equal(restored,0);
  assert.equal(g.turn,expected);assert.equal(B.request().ready,false);
  assert(!Object.hasOwn(result,'diskRecheckPoint'));
  const token=result.recheckToken;
  if(isPre){
    assert.equal(token,undefined);assert.equal(w.asks(),before);
    assert.equal(await db.api.load('slot_0'),null);
    return;
  }
  assert(token);
  const n=w.asks();
  assert.equal((await B.run(old)).state,'blocked');
  assert.equal((await B.run(unused)).state,'blocked');
  assert.equal(w.asks(),n);
  if(first)assert.equal(c.P.keju.quotaPerExam,350);
  async function replace(id){
    const prior=await db.api.load(id);assert(prior);
    assert(await db.api.save(id,prior.gameState,{...prior,snapshotId:'unexpected-paired-save'}));
  }
  if(kind==='pair-changed')await replace('autosave');
  if(kind==='point-changed')await replace('pre_endturn');
  if(kind==='borrowed')c.__newui={game:{perspective:()=>({previewing:true})}};
  const clear=['valid','changed-after-check'].includes(kind);
  assert.equal(await B.recheckStopped(token,()=>true),clear);
  assert.equal(await B.recheckStopped(token,()=>true),false);
  assert.equal(w.asks(),n,'rechecking never invokes another model');
  assert.equal((await B.run(unused)).state,'blocked');
  if(!clear)return;
  const fresh=B.request().ticket;assert(fresh);
  if(kind==='changed-after-check'){
    await replace('slot_0');
    assert.equal((await B.run(fresh)).state,'blocked');
    assert.equal(w.asks(),n,'late replacement blocks before another model');
    return;
  }
  installJudge(w);
  assert.equal((await B.run(fresh)).state,'committed',w.errors.join('\n'));
  verify(w,g,c.P.keju,2);
  for(const key of priorPair)assert.equal((await db.api.load(key)).gameState.GM.turn,2);
  assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of ['valid','pre-only','pair-changed','point-changed','borrowed','changed-after-check'])await exercise(kind);
  console.log('PASS genuine immediate canonical abort allows one manual recheck, then a fresh confirmed original turn only with the untouched prior pair');
})().catch(e=>{console.error(e);process.exitCode=1;});
