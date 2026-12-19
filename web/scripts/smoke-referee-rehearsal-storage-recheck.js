'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {tick}=require('./lib-storage-read-deadlines');
async function reconcile({phase='canonical',endpoint='abort',switched=false,changedPoint=false}={}){
  const w=phase==='canonical'&&endpoint==='abort'?await setup():await enter();
  const {c,B,game:g,db}=w;
  if(w.original)installJudge(w);
  const disk=[...w.worldBooks.backings.values()][0], restored=[],committed=[];
  disk.options.holdWrites=true;disk.options.abortThrows=true;
  const old=B.request().ticket,unused=B.request().ticket;
  const running=B.run(old,{onRestored:(kind,token)=>restored.push({kind,token}),onCommitted:turn=>committed.push(turn)});
  const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished&&
    t.staged.some(row=>row.store==='saves'));
  const next=async()=>{
    const end=Date.now()+4000;
    while(!pending()&&Date.now()<end)await tick();
    assert(pending());return pending();
  };
  const prior=await next();
  if(phase==='canonical')prior.complete();
  const tx=phase==='canonical'?await next():prior;
  assert.equal(tx.staged.filter(row=>row.store==='saves').length,phase==='canonical'?2:1);
  assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
  assert.equal((await running).state,'unconfirmed',w.errors.join('\n'));
  const already=w.asks();
  assert.deepEqual(restored,[]);assert.deepEqual(committed,[]);
  assert.equal(await B.recheckStopped({},()=>true),false);
  assert.equal(B.request().ready,false);
  if(switched)B.retire();
  disk.options.holdWrites=false;disk.options.abortThrows=false;
  if(endpoint==='commit')tx.complete();else tx.abort();
  await tick();await c.TM.Endturn.SaveReconcile.check();
  await c.TM.Endturn.SaveReconcile.check();
  if(phase==='canonical'&&endpoint==='commit'){
    assert.equal(c.TM.Endturn.SaveReconcile.status().state,'committed');
    assert.equal(g.turn,2);assert.deepEqual(committed,[2]);assert.deepEqual(restored,[]);
    assert.equal((await db.api.load('autosave')).gameState.GM.turn,2);
  }else{
    assert.equal(c.TM.Endturn.SaveReconcile.status().state,phase==='pre'?'prepared-only':'aborted',w.errors.join('\n'));
    assert.equal(g.turn,1);assert.deepEqual(committed,[]);
    assert.equal(restored.length,switched?0:1);
    assert.equal(await db.api.load('slot_0'),null);
    if(phase==='pre'){
      assert.equal(restored[0].kind,'prepared-only');assert(!restored[0].token);
      assert.equal(B.request().ready,false);
    }else if(!switched){
      assert.equal(restored[0].kind,'aborted');assert(restored[0].token);
      assert.equal(c.P.keju.quotaPerExam,350,'actual revised exam quota has been rolled back');
      if(changedPoint){
        const pre=await db.api.load('pre_endturn');assert(pre);
        assert(await db.api.save('pre_endturn',pre.gameState,{...pre,snapshotId:'different-click'}));
      }
      assert.equal(await B.recheckStopped(restored[0].token,()=>true),!changedPoint);
      assert.equal(await B.recheckStopped(restored[0].token,()=>true),false);
      assert.equal(w.asks(),already,'checking recovery never invokes a new judge');
      assert.equal((await B.run(old)).state,'blocked');
      assert.equal((await B.run(unused)).state,'blocked','no earlier confirmation ticket is revived');
      if(changedPoint)assert.equal(B.request().ready,false);
      else{
        installJudge(w);
        assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
        verify(w,g,c.P.keju,2);
      }
    }else assert.equal(B.request().ready,false);
  }
  assert.equal(w.online(),0);
}
async function timeoutWhileComparing(){
  const w=await setup(),{c,B,db}=w;installJudge(w);
  const disk=[...w.worldBooks.backings.values()][0],restored=[],committed=[];
  // The actual click point must commit. Only the final readwrite transaction's
  // comparison is suspended, before it has queued any writes.
  w.gateReplies(()=>{disk.options.holdReads=(kind,store)=>kind==='get'&&store==='saves';});
  disk.options.abortThrows=true;
  const done=B.run(B.request().ticket,{onRestored:(kind,token)=>restored.push({kind,token}),
    onCommitted:turn=>committed.push(turn)});
  let tx;
  const end=Date.now()+4000;
  while(!tx&&Date.now()<end){
    await tick();
    tx=disk.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted&&!t.staged.length&&
      disk.requests.filter(r=>r.tx===t&&r.store==='saves').length===3);
  }
  assert(tx);assert.equal(tx.staged.length,0);
  assert.equal(db.fire(60000),1);assert.equal(db.fire(5000),1);
  assert.equal((await done).state,'unconfirmed');
  assert.equal(B.request().ready,false);
  assert.deepEqual(committed,[]);assert.deepEqual(restored,[]);
  disk.options.holdReads=false;disk.options.abortThrows=false;
  for(const request of disk.requests.filter(r=>r.tx===tx))request.succeed();
  assert.equal(tx.staged.length,0,'already-timed-out compare callbacks cannot enqueue writes');
  tx.complete(); // completion of compares is not durable completion of a write
  await tick();await c.TM.Endturn.SaveReconcile.check();
  assert.equal(c.TM.Endturn.SaveReconcile.status().state,'aborted');
  assert.deepEqual(committed,[]);assert.equal(restored[0]?.kind,'aborted');
  for(const key of ['autosave','slot_0'])assert.equal(await db.api.load(key),null);
  assert.equal(c.GM.turn,1);assert.equal(c.P.keju.quotaPerExam,350);
  assert(restored[0].token&&await B.recheckStopped(restored[0].token,()=>true));
  w.gateReplies(null);installJudge(w);
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  verify(w,c.GM,c.P.keju,2);
  assert.equal(w.online(),0);
}
(async()=>{
  await timeoutWhileComparing();
  await reconcile();
  await reconcile({changedPoint:true});
  await reconcile({switched:true});
  await reconcile({endpoint:'commit'});
  await reconcile({phase:'pre'});
  await reconcile({phase:'pre',endpoint:'commit'});
  console.log('PASS late confirmed original dual-slot abort allows one fresh explicit recheck; unknown, commit and preturn-only cases do not');
})().catch(e=>{console.error(e);process.exitCode=1;});
