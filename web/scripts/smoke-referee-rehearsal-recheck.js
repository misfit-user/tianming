'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {tick}=require('./lib-storage-read-deadlines');
async function stopped(w,{explicit=true,afterWrite=false}={}){
  const turn=w.game.turn, prior=await w.db.api.load('slot_0');
  let started,leave;
  const ready=new Promise(r=>started=r), delayed=new Promise(r=>leave=r);
  if(afterWrite){
    const hook=w.hook;
    w.hook=fn=>hook((conv,opt)=>{
      if(w.c.P.keju.quotaPerExam===370){started();return delayed;}
      return fn(conv,opt);
    });
    installJudge(w);
    w.hook=hook;
  }else w.hook(()=>{started();return delayed;});
  const ticket=w.B.request().ticket,other=w.B.request().ticket,playing=w.B.run(ticket);
  await ready;
  if(afterWrite)assert.equal(w.c.P.keju.quotaPerExam,370,'an actual treasury-independent rule already wrote before stop');
  assert(explicit?w.B.stop(ticket):w.B.stop());
  const result=await playing;
  assert.equal(result.state,'rolled-back',w.errors.join('\n'));
  if(afterWrite)assert.equal(w.c.P.keju.quotaPerExam,350);
  assert.equal(w.game.turn,turn);
  assert.equal(w.B.request().ready,false);
  assert.deepEqual(await w.db.api.load('slot_0'),prior);
  leave({ok:true,text:'迟到的旧轮答复',assistant:{role:'assistant',text:'迟到',toolCalls:[]},stop:'end_turn'});
  await tick();
  assert.equal(w.B.ownsView(w.game,w.c.P),false);
  return {result,ticket,other};
}
async function sameOriginal(){
  const w=await setup(),{result,ticket,other}=await stopped(w,{afterWrite:true}), before=w.asks();
  assert(result.stopped&&result.recheckToken);
  assert.equal(await w.B.recheckStopped({},()=>true),false);
  assert.equal(await w.B.recheckStopped(result.recheckToken,()=>true),true);
  assert.equal(await w.B.recheckStopped(result.recheckToken,()=>true),false);
  assert.equal(w.asks(),before,'the recheck itself does not adjudicate');
  assert.equal(await w.db.api.load('autosave'),null);
  assert.equal((await w.B.run(ticket)).state,'blocked');
  assert.equal((await w.B.run(other)).state,'blocked','other previous tickets do not follow the new session object');
  assert.equal(w.asks(),before);
  const next=w.B.request().ticket;assert(next&&next!==ticket);
  installJudge(w);
  assert.equal((await w.B.run(next)).state,'committed',w.errors.join('\n'));
  verify(w,w.game,w.c.P.keju,2);
  for(const x of ['autosave','slot_0'])assert.equal((await w.db.api.load(x)).gameState.P.keju.quotaPerExam,370);
  assert.equal(w.online(),0);
}
async function scope(fault){
  const w=await enter(),{result}=await stopped(w);
  assert(result.recheckToken);
  const before=w.asks(),restore=w.db.api.list;
  let permission=true,release,probe;
  const started=new Promise(r=>probe=r),held=new Promise(r=>release=r);
  if(fault==='shelf-wait'||fault==='dismissed'){
    const rows=await restore();
    w.db.api.list=()=>{probe();return held;};
    const checking=w.B.recheckStopped(result.recheckToken,()=>permission);
    await started;
    if(fault==='shelf-wait')w.B.retire();else permission=false;
    release(rows);assert.equal(await checking,false);
    w.db.api.list=restore;
  }else{
    if(fault==='copied-world')w.c.GM=structuredClone(w.game);
    if(fault==='read-only')w.db.api.assertWritable=()=>{throw Error('read-only synthetic shelf');};
    if(fault==='borrowed')w.c.__newui={game:{perspective:()=>({previewing:true})}};
    if(fault==='clock')w.game.clock={enabled:true};
    if(fault==='point-replaced'){
      const pre=await w.db.api.load('pre_endturn');
      assert(await w.db.api.save('pre_endturn',pre.gameState,{...pre,snapshotId:'newer-point'}));
    }
    assert.equal(await w.B.recheckStopped(result.recheckToken,()=>true),false);
  }
  assert.equal(w.B.request().ready,false);
  assert.equal(w.asks(),before);
  assert.equal(await w.db.api.load('slot_0'),null);
}
async function diskAdvanced(){
  const w=await enter(),{result}=await stopped(w);
  assert.equal(await w.B.recheckStopped(result.recheckToken,()=>true),true);
  const next=w.B.request().ticket,before=w.asks();
  const point=(await w.db.api.load('pre_endturn')).gameState;
  const advanced={...point,GM:{...point.GM,turn:2}};
  assert(await w.db.api.saveManyAtomic(['slot_0','autosave'].map(id=>({id,gameState:advanced,meta:{turn:2,type:'auto'}}))));
  assert.equal((await w.B.run(next)).state,'blocked');
  assert.equal(w.B.request().ready,false);
  assert.equal(w.asks(),before);
  assert.equal((await w.db.api.load('slot_0')).gameState.GM.turn,2,'do not write over the other advance');
}
async function laterOriginal(){
  const w=await enter();
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(w.game.turn,2);
  const {result}=await stopped(w);
  assert.equal(await w.B.recheckStopped(result.recheckToken,()=>true),true);
  w.hook(null);
  assert.equal((await w.B.run(w.B.request().ticket)).state,'committed',w.errors.join('\n'));
  assert.equal((await w.db.api.load('slot_0')).gameState.GM.turn,3);
}
async function noExplicit(){
  const w=await enter(),{result}=await stopped(w,{explicit:false});
  assert.equal(result.stopped,undefined);assert.equal(result.recheckToken,undefined);
}
(async()=>{
  await sameOriginal();
  for(const fault of ['shelf-wait','dismissed','copied-world','read-only','borrowed','clock','point-replaced'])await scope(fault);
  await noExplicit();await diskAdvanced();await laterOriginal();
  console.log('PASS confirmed player stop can recheck the original shelf once, with fresh confirmation and no replay of prior effects or credentials');
})().catch(e=>{console.error(e);process.exitCode=1;});
