'use strict';
const assert=require('node:assert/strict');
const {issue,setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const run=w=>w.B.run(w.B.request().ticket);
const plain=x=>JSON.parse(JSON.stringify(x));
async function replay(mutator,present){
  const w=await setup(),prior=w.id;
  installJudge(w,{lesson:{}});
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  verify(w,w.game,w.c.P.keju,2);
  // Re-read the stored row and original proof through a fresh canonical DB
  // port. This fixture does not implement the browser's title/load screens.
  const reload=w.worldBooks.tab(w.B.partition());await reload.api.open();
  const g=(await reload.api.load('slot_0')).gameState.GM;
  assert.equal(g._refereeLessons.length,1);
  for(const k of ['_refereeLessons','edicts','qijuHistory','_edictTracker'])w.game[k]=plain(g[k]);
  mutator?.(w.game);
  issue(w,370,390);
  installJudge(w,{readLesson:{prior,present}});
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.equal(w.c.P.keju.quotaPerExam,390);
  assert.equal(w.game.turn,3);
  assert.equal(w.online(),0);
}
async function main(){
  await replay(null,true);
  await replay(g=>{g._refereeLessons[0].campaign='somewhere-else';},false);
  await replay(g=>{g._refereeLessons[0].turn=g.turn;},false);
  await replay(g=>{g._refereeLessons.push(plain(g._refereeLessons[0]));},false);
  await replay(g=>{g._refereeLessons[0].matter='p/1/order/edictTracker%3Awrong';},false);
  await replay(g=>{g._refereeLessons[0].receipt='r999';},false);
  await replay(g=>{g._refereeLessons[0].matter+='+currentIssue%3Aunrelated';},false);
  await replay(g=>{delete g._edictTracker[0].outcomes[0]._refereeReceipt;},false);
  await replay(g=>{g._edictTracker[0].outcomes[0].effects[0].status='cancelled';},false);
  console.log('PASS next-turn lessons: independent IDB reader and two original judgments, lazy same-case read, no write authority, wrong campaign/case/turn and ambiguous or missing proof excluded');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
