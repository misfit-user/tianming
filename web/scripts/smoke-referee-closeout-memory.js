'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {enter}=require('./lib-referee-rehearsal-storage');
const {cash,balances}=require('./smoke-referee-intake');
const {scripted}=require('./verify-referee-turn-official');
const plain=x=>JSON.parse(JSON.stringify(x));
const run=w=>w.B.run(w.B.request().ticket);
const neutral='本期裁判收工；未录可公开且已核的制度实账。';
const old={turn:0,text:'旧式记忆条目，保持原样'};
async function completed(){
  const w=await setup();
  w.game._aiMemory=[old];
  installJudge(w,{invalidChronicle:true});
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  verify(w,w.game,w.c.P.keju,2);
  const [prior,memo]=w.game._aiMemory,stamp=w.game._edictTracker[0].outcomes[0]._refereeReceipt;
  assert.deepEqual(plain(prior),old);
  assert.deepEqual(plain(memo),{turn:1,type:'turn',priority:'normal',content:'每科取士名额 350 → 370，尚未开科。',
    text:'每科取士名额 350 → 370，尚未开科。',_refereeCloseout:{schema:1,campaign:w.game._campaignId,
      sources:[{edict:w.id,matter:stamp.matter,receipt:stamp.number}],quotaAudit:plain(stamp.independent)}});
  for(const slot of ['autosave','slot_0']){
    const saved=(await w.db.api.load(slot)).gameState.GM;
    assert.deepEqual(saved._savedAiMemory,plain(w.game._aiMemory));
  }
  installJudge(w,{requested:false});
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.deepEqual(plain(w.game._aiMemory[1]),plain(memo));
  assert.equal(w.game._aiMemory[2].text,neutral);
  assert.deepEqual(plain(w.game._aiMemory[2]._refereeCloseout.sources),[]);
  assert.equal(w.online(),0);
}
async function nonPublicCash(){
  const w=await enter(),{c,R}=w,source='fixture:private-cash';
  const initial=c.callAI;
  c.P.ai.key='offline-fixture-only';c.callAI=async()=>JSON.stringify({actions:[cash]});
  try{
    const q=await R.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:source,maxAttempts:1});
    assert.equal(q.reviewReady,true);
  }finally{c.P.ai.key='';c.callAI=initial;}
  w.game.turn++;
  const m=scripted(c,{source,tool:'transferPublic',own:true});
  w.hook(m.judge);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.deepEqual(balances(c),[40,130,80]);assert.equal(m.writes(),1);
  assert.equal(w.game._aiMemory[0].content,neutral);
  assert.deepEqual(plain(w.game._aiMemory[0]._refereeCloseout.sources),[]);
  assert.doesNotMatch(JSON.stringify(w.game._aiMemory),/乙州|甲州|实存|private-cash/);
  assert.equal(w.online(),0);
}
async function optionalBoundary(){
  const w=await setup();
  // 20 old referee rows plus ordinary memory should retain only the 19 newer
  // referee rows, never gap-deleting normal records when the new row is added.
  const existing=Array.from({length:20},(_,i)=>({turn:i-20,text:'ref-'+i,_refereeCloseout:{schema:1,campaign:w.game._campaignId}}));
  w.game._aiMemory=[old,...existing,{turn:0,text:'still ordinary'}];
  installJudge(w);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.deepEqual(plain(w.game._aiMemory[0]),old);
  assert(!w.game._aiMemory.some(m=>m?.text==='ref-0'));
  assert(w.game._aiMemory.some(m=>m?.text==='still ordinary'));
  assert.equal(w.game._aiMemory.filter(m=>m?._refereeCloseout).length,20);
}
async function failedSave(){
  const w=await setup();w.game._aiMemory=[old];installJudge(w);
  const backing=[...w.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  backing.options.holdWrites=true;
  const pending=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  async function nextWrite(){
    const end=Date.now()+4000;
    while(!pending()&&Date.now()<end)await new Promise(r=>setImmediate(r));
    assert(pending(),'expected original IDB write');return pending();
  }
  const saving=run(w);
  (await nextWrite()).complete();
  const pair=await nextWrite();assert.equal(w.game._aiMemory.length,2);pair.abort();
  assert.equal((await saving).state,'rolled-back');assert.deepEqual(plain(w.game._aiMemory),[old]);
  assert.equal(w.c.P.keju.quotaPerExam,350);
  assert.equal(await w.db.api.load('slot_0'),null);
}
async function main(){
  await completed();await nonPublicCash();await optionalBoundary();await failedSave();
  console.log('PASS existing memory ledger: public original proof only, no model-written fact, neutral no-source closeout, bounded new rows, paired save and rollback');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
