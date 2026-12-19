'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const {tick}=require('./lib-storage-read-deadlines');
const plain=x=>JSON.parse(JSON.stringify(x));
const count=x=>[...JSON.stringify(x)].length;
const input=conv=>count(conv);
async function stock(){
  const w=await setup(),actual=[],shown=[];
  const hook=w.hook;
  w.hook=handle=>hook(async(conv,opt)=>{
    const row={kind:opt.id,sent:input(conv)};
    actual.push(row);
    const result=await handle(conv,opt);
    row.received=count(result);
    return result;
  });
  installJudge(w,{lesson:{}});
  assert.equal((await w.B.run(w.B.request().ticket,{onUsage(data){
    assert(Object.isFrozen(data));shown.push(plain(data));
    throw Error('the meter cannot abort the original case');
  }})).state,'committed',w.errors.join('\n'));
  assert.equal(actual.length,w.asks());
  assert.equal(shown.length,actual.length*2);
  assert.deepEqual(shown[0],{calls:1,judge:1,chronicle:0,verify:0,other:0,sent:actual[0].sent,received:0});
  assert.deepEqual(shown.at(-1),{calls:actual.length,judge:actual.length-3,chronicle:1,verify:2,other:0,
    sent:actual.reduce((n,r)=>n+r.sent,0),received:actual.reduce((n,r)=>n+r.received,0)});
  assert(actual.some(x=>x.kind==='referee-lesson-check'));
  assert(actual.some(x=>x.kind==='referee-quota-audit'));
  const dump=JSON.stringify(await Promise.all(['autosave','slot_0'].map(x=>w.db.api.load(x))));
  assert(!dump.includes('referee-local-usage')&&!dump.includes('"received":'+shown.at(-1).received));
  assert.equal(w.online(),0);
}
async function held(leave){
  const w=await enter(),shown=[];
  let newRequest,finish;
  const entry=new Promise(r=>newRequest=r), pending=new Promise(r=>finish=r);
  w.hook(()=>{newRequest();return pending;});
  const ticket=w.B.request().ticket;
  const playing=w.B.run(ticket,{onUsage(x){shown.push(plain(x));}});
  await entry;
  assert.deepEqual(shown.map(x=>[x.calls,x.received]),[[1,0]]);
  if(leave){
    w.c.__newui={game:{perspective:()=>({previewing:true})}};
    w.B.retire();
  }else assert.equal(w.B.stop(ticket),true);
  await playing;
  finish({ok:true,text:'迟到答复不可送给另一视角',assistant:{role:'assistant',text:'迟到正文',toolCalls:[]},stop:'end_turn'});
  await tick();
  assert.deepEqual(shown.map(x=>[x.calls,x.received]),[[1,0]]);
  assert.equal(await w.db.api.load('slot_0'),null);assert.equal(w.online(),0);
}
async function blocked(){
  const w=await enter(),offer=w.B.request(),reported=[];
  w.game._savedEdictDrafts={pol:'未提交的草稿'};
  assert.equal((await w.B.run(offer.ticket,{onUsage:x=>reported.push(x)})).state,'blocked');
  assert.deepEqual(reported,[]);assert.equal(w.asks(),0);
}
(async()=>{
  await stock();await held(false);await held(true);await blocked();
  console.log('PASS rehearsal usage matches fixed judge, chronicle and verifier exchanges; no report on denied requests or delayed replies after cancel or view change');
})().catch(e=>{console.error(e);process.exitCode=1;});
