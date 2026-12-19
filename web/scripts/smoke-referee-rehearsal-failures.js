'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const {scripted}=require('./verify-referee-turn-official');
const {tick}=require('./lib-storage-read-deadlines');
const privateText='这个限知错误正文不应出现在回报';
async function check(w,opts,expected){
  const result=await w.B.run(w.B.request().ticket,opts);
  assert.equal(result.state,'rolled-back',w.errors.join('\n'));
  assert.equal(result.sameView,true);
  assert.equal(result.rollbackCause,expected);
  assert.equal(result.recheckToken,undefined);
  assert(!JSON.stringify(result).includes(privateText));
  assert.equal(w.game.turn,1);
  const [left,right]=await Promise.all(['slot_0','autosave'].map(k=>w.db.api.load(k)));
  assert(!left&&!right);
  assert.equal(w.online(),0);
}
async function judge(){
  const w=await enter();
  w.hook(()=>({ok:false,error:{code:'synthetic-unavailable',message:privateText}}));
  await check(w,{},'case-incomplete');
  assert.equal(w.asks(),1,'the failed local reply was not retried through ordinary mode');
}
async function annal(){
  const w=await setup();installJudge(w,{format:'cut'});
  await check(w,{},'annal-unverified');
}
async function ambiguousAnnal(){
  const w=await enter(),fallback=scripted(w.c,{});
  w.hook((conv,opt)=>{
    if(opt.id!=='referee-chronicle')return fallback.judge(conv,opt);
    const chosen=JSON.stringify({style:'annal',order:[]}),other=JSON.stringify({style:'plain',order:[]});
    return {ok:true,text:chosen,assistant:{role:'assistant',text:other,toolCalls:[]},stop:'end_turn'};
  });
  await check(w,{},'annal-unverified');
}
async function historianNotDisk(fake){
  const w=await enter(),normal=scripted(w.c,{}),disk=[...w.worldBooks.backings.values()][0];
  let asked=false,notifications=0;
  w.hook((conv,opt)=>{
    if(opt.id==='referee-chronicle'){
      asked=true;throw Object.assign(Error(privateText),fake);
    }
    return normal.judge(conv,opt);
  });
  await check(w,{onCommitted:()=>notifications++,onRestored:()=>notifications++},undefined);
  assert(asked);assert.equal(notifications,0);
  const writes=disk.transactions.filter(tx=>tx.mode==='readwrite').flatMap(tx=>tx.staged).filter(x=>x.store==='saves');
  assert.deepEqual(writes.map(x=>x.key),['pre_endturn'],'the only write was the already committed recovery point, never a canonical pair');
  assert.equal(w.db.api.writeStatus().blocked,false);assert.equal(w.game.busy,false);
  assert.equal(w.c.TM.Endturn.SaveReconcile.status().state,'idle');
}
async function source(){
  const w=await enter(),row={id:'real-test-issue',title:'水灾复核',description:privateText,status:'pending',visibility:'public'};
  w.game.currentIssues=[row];
  const fallback=scripted(w.c,{});
  w.hook((conv,opt)=>fallback.judge(conv,opt));
  await check(w,{onCaseProgress:()=>{row.visibility='private';}},'original-changed');
  assert.equal(w.asks(),0);
}
async function draft(){
  const w=await setup();installJudge(w);
  const field={value:''}, fallback=w.c._$;
  w.c._$=id=>id==='edict-pol'?field:fallback(id);
  await check(w,{onProgress:stage=>{if(stage==='settling')field.value=privateText;}},'draft-changed');
  assert.equal(field.value,privateText,'the editor draft survives while the public report stays neutral');
}
async function storage(late){
  const w=await enter(),disk=[...w.worldBooks.backings.values()][0];
  disk.options.holdWrites=true;disk.options.abortThrows=!!late;
  const restored=[],playing=w.B.run(w.B.request().ticket,{onRestored:kind=>restored.push(kind)});
  const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
  const next=async()=>{
    const until=Date.now()+4000;
    while(!pending()&&Date.now()<until)await tick();
    assert(pending());return pending();
  };
  (await next()).complete();
  const write=await next();
  assert.equal(write.staged.filter(x=>x.store==='saves').length,2);
  if(late){
    assert.equal(w.db.fire(60000),1);assert.equal(w.db.fire(5000),1);
    const waiting=await playing;
    assert.equal(waiting.state,'unconfirmed');
    assert.equal(waiting.rollbackCause,undefined);
    assert.deepEqual(restored,[]);
    assert.equal(w.db.api.writeStatus().blocked,true);
    if(late==='commit')write.complete();else {disk.options.abortThrows=false;write.abort();}
    await tick();await w.c.TM.Endturn.SaveReconcile.check();
    assert.equal(w.c.TM.Endturn.SaveReconcile.status().state,late==='commit'?'committed':'aborted');
    assert.deepEqual(restored,late==='commit'?[]:['aborted']);
    assert.equal(w.db.api.writeStatus().blocked,false);
  }else{
    write.abort();const rolled=await playing;
    assert.equal(rolled.state,'rolled-back');
    assert.equal(rolled.rollbackCause,'storage-aborted');
  }
  if(late==='commit'){
    assert.equal(w.game.turn,2);
    for(const slot of ['slot_0','autosave'])assert.equal((await w.db.api.load(slot)).gameState.GM.turn,2);
  }else{
    assert.equal(w.game.turn,1);
    assert.equal(await w.db.api.load('slot_0'),null);
  }
}
async function unknown(){
  const w=await enter();
  w.c._endTurn_updateSystems=async()=>{throw Error(privateText);};
  await check(w,{},undefined);
}
(async()=>{
  await judge();await annal();await ambiguousAnnal();await source();await draft();
  await historianNotDisk({storageOutcome:'aborted'});
  await historianNotDisk({storageOutcome:'unconfirmed',code:'SAVE_WRITE_UNCONFIRMED',storageOperationId:'write-1'});
  await storage(false);await storage('abort');await storage('commit');await unknown();
  console.log('PASS actual original source, judge, historian, draft and storage failure classification; no raw errors, unconfirmed writes or invented results');
})().catch(e=>{console.error(e);process.exitCode=1;});
