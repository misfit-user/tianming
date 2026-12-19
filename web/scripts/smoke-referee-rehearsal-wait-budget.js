'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {tick}=require('./lib-storage-read-deadlines');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const deferred=()=>{let resolve;const done=new Promise(r=>resolve=r);return {done,resolve};};

async function hang(kind){
  const w=await setup(),{B,c,game:g,db}=w;
  B.setWaitLimit('1');
  assert.equal(B.request().waitLimit,1);
  installJudge(w,{lesson:{}});
  const phase={optional:'referee-lesson-check',chronicle:'referee-chronicle',audit:'referee-quota-audit',judge:'referee-turn'}[kind];
  const started=deferred(),reply=deferred(),usage=[];
  const hook=w.hook;
  // installJudge sets the real scripted judge transport again through this wrapping seam.
  w.hook=handle=>hook((conv,opt)=>{
    if(opt.id===phase){started.resolve();return reply.done;}
    return handle(conv,opt);
  });
  installJudge(w,{lesson:{}});
  const run=B.run(B.request().ticket,{onUsage:x=>usage.push({...x})});
  await started.done;
  const out=await run;
  const tail=usage.at(-1);
  reply.resolve({ok:true,text:'不得采纳的迟答',assistant:{role:'assistant',text:'不得采纳的迟答',toolCalls:[]},stop:'end_turn'});
  await tick();
  assert.deepEqual(usage.at(-1),tail);
  if(kind==='optional'){
    assert.equal(out.state,'committed',w.errors.join('\n'));assert.equal(out.optionalCheckSkipped,true);
    assert(!out.waitLimitReached);assert.equal(tail.verify,2);assert(!g._refereeLessons?.length);
    verify(w,g,c.P.keju,2);
  }else{
    assert.equal(out.state,'rolled-back',w.errors.join('\n'));
    assert.equal(out.waitLimitReached,1);assert(!out.stopped);assert(!out.budgetLimitReached);
    assert.equal(g.turn,1);assert.equal(c.P.keju.quotaPerExam,350);
    assert.equal(await db.api.load('autosave'),null);assert.equal(await db.api.load('slot_0'),null);
    if(kind==='judge')assert.equal(w.asks(),1);
    if(kind==='chronicle')assert.equal(tail.chronicle,1);
    if(kind==='audit'){assert.equal(tail.verify,1);assert.equal(tail.chronicle,0);}
    assert(out.recheckToken);
  }
  assert.equal(w.online(),0);
}
async function protectDisk(){
  const w=await setup(),{B,c,db,game:g}=w;
  B.setWaitLimit(1);
  installJudge(w);
  const backing=[...w.worldBooks.backings.values()][0];
  backing.options.holdWrites=true;
  let quiet=false,settling=false;
  const out=B.run(B.request().ticket,{onProgress(stage){if(stage==='settling')settling=true;}});
  out.then(()=>{quiet=true;});
  async function next(){
    const end=Date.now()+4000;
    while(Date.now()<end){
      const tx=backing.transactions.find(x=>x.mode==='readwrite'&&!x.finished&&!x.aborted);
      if(tx)return tx;
      await tick();
    }
    throw Error(w.errors.join('\n')||'native write not reached');
  }
  (await next()).complete();
  const canonical=await next();
  assert(settling);assert.equal(c.P.keju.quotaPerExam,370);
  await sleep(1150);
  assert.equal(quiet,false);assert.equal(canonical.aborted,false);
  backing.options.holdWrites=false;canonical.complete();
  assert.equal((await out).state,'committed',w.errors.join('\n'));
  assert.equal((await db.api.load('slot_0')).gameState.GM.turn,2);
  verify(w,g,c.P.keju,2);
  assert.equal(w.online(),0);
}
async function stale(){
  const w=await setup(),{B,c}=w;
  assert.equal(B.readWaitLimit().value,0);assert.throws(()=>B.setWaitLimit(601),/600/);
  B.setWaitLimit(1);
  const proof=B.request().ticket;
  B.setWaitLimit(2);
  assert.equal((await B.run(proof)).budgetChanged,true);assert.equal(w.asks(),0);
  assert.equal(B.readWaitLimit().value,2);
  assert.equal(w.worldBooks.storage.getItem('rehearsal_wait_limit'),null);
  c.__newui={game:{perspective:()=>({previewing:true})}};
  assert.equal(B.readWaitLimit(),null);assert.throws(()=>B.setWaitLimit(3),/原预演窗/);
  assert.equal(w.online(),0);
}
(async()=>{
  await stale();
  for(const kind of ['judge','audit','chronicle','optional'])await hang(kind);
  await protectDisk();
  console.log('PASS actual local deadlines stop stalled judge and historian, discard late replies, skip optional review, and spare an in-flight canonical save');
})().catch(e=>{console.error(e);process.exitCode=1;});
