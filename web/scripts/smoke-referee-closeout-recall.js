'use strict';
const assert=require('node:assert/strict');
const {issue,setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {mutations}=require('./lib-referee-quota-public-fixture');
const run=w=>w.B.run(w.B.request().ticket);
const plain=x=>JSON.parse(JSON.stringify(x));
async function next(mutator,expected,switchProof=false,label='existing proof case'){
  const w=await setup(),source=w.id;
  installJudge(w);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));verify(w,w.game,w.c.P.keju,2);
  const db=w.worldBooks.tab(w.B.partition());await db.api.open();
  const saved=(await db.api.load('slot_0')).gameState.GM;
  w.game._aiMemory=plain(saved._savedAiMemory);
  for(const k of ['edicts','qijuHistory'])w.game[k]=plain(saved[k]);
  w.game._edictTracker=plain(saved._savedEdictTracker||saved._edictTracker);
  w.game._aiMemory.push({turn:1,text:'这是一条私事：乙州密付一千',content:'这是一条私事：乙州密付一千'});
  mutator?.(w.game);
  issue(w,370,390);
  let openings=0;
  installJudge(w,{opening(prompt){
    openings++;
    const part=prompt.split('\n案单：')[0];
    assert.equal(part.includes('本局已核公开记要（往事，不代替现案或现值）'),expected,label);
    assert.equal(part.includes('第1回合：每科取士名额 350 → 370，尚未开科。'),expected);
    assert.doesNotMatch(part,/乙州|密付|一千|未核假话|390|edict-/);
    assert(!part.includes(source));
    assert.equal(w.c.P.keju.quotaPerExam,370,'recall does not apply the earlier decree again');
    if(switchProof)w.game._aiMemory[0].content='未核假话';
  }});
  assert.equal((await run(w)).state,switchProof?'rolled-back':'committed',w.errors.join('\n'));
  assert.equal(w.c.P.keju.quotaPerExam,switchProof?370:390);
  assert.equal(openings,1);assert.equal(w.online(),0);
}
async function main(){
  await next(null,true);
  await next(g=>{g._aiMemory[0].content=g._aiMemory[0].text='未核假话';},false);
  await next(g=>{g._aiMemory[0]._refereeCloseout.campaign='another-campaign';},false);
  await next(g=>{g._aiMemory[0]._refereeCloseout.sources[0].receipt='r999';},false);
  await next(g=>{g._aiMemory[0]._refereeCloseout.sources[0].matter+='+unrelated';},false);
  await next(g=>{g._aiMemory.push(plain(g._aiMemory[0]));},false);
  await next(g=>{g._edictTracker[0].outcomes[0].effects[0].status='cancelled';},false);
  for(const [label,mutate] of mutations)await next(mutate,false,false,label);
  await next(null,true,true);
  console.log('PASS next turn opening: restored public memo re-derived from exact past receipts, private and forged rows excluded, source mutation aborts without replaying an old decree');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
