'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const plain=x=>JSON.parse(JSON.stringify(x));
const run=w=>w.B.run(w.B.request().ticket);
async function committed(options,retained){
  const w=await setup();
  let checked=0, source;
  installJudge(w,{lesson:{...options,checked(packet){checked++;source=packet.source.receipt;}}});
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.equal(checked,options.badSource?0:1);
  verify(w,w.game,w.c.P.keju,2);
  const books=w.game._refereeLessons;
  if(retained){
    assert.equal(books.length,1);
    assert.deepEqual(plain(books[0]),{schema:1,campaign:w.game._campaignId,turn:1,matter:books[0].matter,
      receipt:source,source:w.id,rule:'settleExamPlaces',practice:'separate-quota-and-exam'});
    assert.match(books[0].matter,/\/order\//);
  }else assert.equal(books,undefined);
  for(const key of ['autosave','slot_0']){
    const g=(await w.db.api.load(key)).gameState.GM;
    verify(w,g,g._savedKeju,2);
    assert.deepEqual(g._refereeLessons,books===undefined?undefined:plain(books));
  }
  assert.equal(w.online(),0);
}
async function main(){
  await committed({},true);
  await committed({badSource:true},false);
  await committed({verdict:'reject'},false);
  await committed({verdict:'other'},false);
  await committed({verdict:'cut'},false);
  for(const verdict of ['split','duplicate-accept','escaped-accept','duplicate-receipt','escaped-receipt'])await committed({verdict},false);
  for(const verdict of ['native','text','equivalent','escaped-unique']) await committed({verdict},true);
  const stale=await setup();
  installJudge(stale,{lesson:{checked(){stale.c.P.keju.quotaPerExam=390;}}});
  assert.equal((await run(stale)).state,'rolled-back',stale.errors.join('\n'));
  assert.equal(stale.c.P.keju.quotaPerExam,350);
  assert.equal(stale.game._refereeLessons,undefined);
  assert.equal(await stale.db.api.load('slot_0'),null);
  const disk=await setup();installJudge(disk,{lesson:{}});
  const backing=[...disk.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  backing.options.holdWrites=true;
  const pending=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  async function nextWrite(){
    const end=Date.now()+4000;
    while(!pending()&&Date.now()<end)await new Promise(r=>setImmediate(r));
    assert(pending(),'expected original IDB write');
    return pending();
  }
  const saving=run(disk);
  (await nextWrite()).complete();
  const pair=await nextWrite();assert.equal(disk.game._refereeLessons.length,1);pair.abort();
  assert.equal((await saving).state,'rolled-back');
  assert.equal(disk.c.P.keju.quotaPerExam,350);
  assert.equal(disk.game._refereeLessons,undefined);
  for(const key of ['autosave','slot_0'])assert.equal(await disk.db.api.load(key),null);
  console.log('PASS offline lesson harvest: real case plus matching independent verdict, no leaks, wrong and incomplete review, stale proof, paired-save rollback');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
