'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {enter}=require('./lib-referee-rehearsal-storage');

async function successfulBudget(){
  const w=await setup(),seen=[],ids=[],hook=w.hook;
  w.hook=handle=>hook((conv,opt)=>{ids.push(opt.id);return handle(conv,opt);});
  installJudge(w,{lesson:{}});
  assert.equal((await w.B.run(w.B.request().ticket,{onUsage:x=>seen.push(x)})).state,'committed',w.errors.join('\n'));
  const count=seen.at(-1);
  assert.equal(count.verify,2);assert.equal(count.chronicle,1);
  verify(w,w.game,w.c.P.keju,2);
  assert.equal(w.online(),0);
  return {ids,count};
}
async function exercise(mode,{ids,count}){
  const w=await setup(),{B,c,db,game:g}=w;
  installJudge(w,{lesson:{}});
  const bounded={optional:'referee-lesson-check',historian:'referee-chronicle',audit:'referee-quota-audit'};
  const limit=bounded[mode]?ids.indexOf(bounded[mode]):1;
  assert(limit>0);
  if(mode==='optional')assert.equal(limit,count.calls-1);
  assert.equal(B.setCallLimit(String(limit)),limit);
  assert.equal(B.readCallLimit().value,limit);
  const offer=B.request();assert.equal(offer.callLimit,limit);
  const used=[],out=await B.run(offer.ticket,mode==='silent'?{}:{onUsage:x=>used.push(x)});
  assert.equal(w.asks(),limit,'no packet is generated beyond the verified cap');
  if(mode==='optional'){
    assert.equal(out.state,'committed',w.errors.join('\n'));
    assert.equal(out.optionalCheckSkipped,true);assert.equal(out.budgetLimitReached,undefined);
    assert.equal(used.at(-1).chronicle,1);assert.equal(used.at(-1).verify,1);
    verify(w,g,c.P.keju,2);
    assert.equal((g._refereeLessons||[]).length,0);
    for(const key of ['slot_0','autosave']){
      const saved=(await db.api.load(key)).gameState.GM;
      assert.equal(saved.turn,2);assert(!saved._refereeLessons?.length);
      assert(!JSON.stringify(saved).includes('rehearsal_call_limit'));
    }
  }else{
    assert.equal(out.state,'rolled-back',w.errors.join('\n'));
    assert.equal(out.budgetLimitReached,limit);assert(!out.stopped);
    assert.equal(g.turn,1);assert.equal(c.P.keju.quotaPerExam,350);
    assert.equal(await db.api.load('slot_0'),null);
    assert.equal(await db.api.load('autosave'),null);
    assert(out.recheckToken);assert.equal((await B.run(offer.ticket)).state,'blocked');
    if(mode==='audit'){
      assert.equal(used.at(-1).judge,limit);assert.equal(used.at(-1).verify,0);
    }
    if(mode==='historian'){
      assert.equal(used.at(-1).judge,limit-1);assert.equal(used.at(-1).verify,1);assert.equal(used.at(-1).chronicle,0);
      assert.equal(B.setCallLimit(0),0);
      assert.equal(await B.recheckStopped(out.recheckToken,()=>true),true);
      assert.equal(await B.recheckStopped(out.recheckToken,()=>true),false);
      assert.equal(w.asks(),limit,'recheck does not open the driver');
      installJudge(w);
      assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
      verify(w,g,c.P.keju,2);
    }
  }
  assert.equal(w.online(),0);
}
async function changingAndStorage(){
  const w=await enter(),{B,c,worldBooks}=w;
  assert.equal(B.readCallLimit().value,0);
  for(const x of ['-1','1.5','61','',null])assert.throws(()=>B.setCallLimit(x),/0 至 60/);
  B.setCallLimit(2);
  const other=await enter({worldBooks,shelf:'5'.repeat(32)});
  assert.equal(other.B.readCallLimit().value,0,'independent shelf keeps the original default');
  const old=B.request().ticket;
  B.setCallLimit(3);
  const denied=await B.run(old);
  assert.equal(denied.state,'blocked');assert.equal(denied.budgetChanged,true);assert.equal(w.asks(),0);
  const original=c.localStorage;
  c.localStorage={getItem:k=>original.getItem(k),setItem(){throw Error('fixture write refused');},removeItem:k=>original.removeItem(k)};
  assert.throws(()=>B.setCallLimit(4),/未能核实/);
  c.localStorage=original;assert.equal(B.readCallLimit().value,3);
  c.TM.RefereeRehearsalStorage.scopedStorage().setItem('rehearsal_call_limit','invalid-previous-cap');
  assert.equal(B.request().ready,false);assert.equal(w.asks(),0);
  assert.equal(B.readCallLimit().value,'');
  assert.equal(B.setCallLimit(3),3);
  c.__newui={game:{perspective:()=>({previewing:true})}};
  assert.equal(B.readCallLimit(),null);
  assert.throws(()=>B.setCallLimit(4),/原预演窗/);
  c.__newui=null;
  let selected,reply;
  const pending=new Promise(r=>{reply=r;}),started=new Promise(r=>{selected=r;});
  w.hook(()=>{selected();return pending;});
  const fresh=B.request().ticket,turn=B.run(fresh);await started;
  assert.throws(()=>B.setCallLimit(4),/空闲/);
  assert.equal(B.stop(fresh),true);
  assert.equal((await turn).stopped,true);
  reply({});
  assert.equal(B.readCallLimit().value,3);
  assert.equal(w.online(),0);
}
(async()=>{
  const count=await successfulBudget();
  for(const mode of ['silent','audit','historian','optional'])await exercise(mode,count);
  await changingAndStorage();
  console.log('PASS native local budget caps actual requests including the historian without publishing partial writes; optional verification may safely be skipped');
})().catch(e=>{console.error(e);process.exitCode=1;});
