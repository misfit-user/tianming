'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {scripted}=require('./verify-referee-turn-official');
const plain=x=>JSON.parse(JSON.stringify(x));
const run=w=>w.B.run(w.B.request().ticket);
const original={id:'signal:canal',title:'河道公开勘查',description:'公开议事留给本部复核。',status:'pending',visibility:'public',raisedTurn:1};
const hidden={id:'signal:secret',title:'绝密勿展',description:'不可转送。',status:'pending',visibility:'private'};
const caseId=turn=>'p/'+turn+'/signal/'+encodeURIComponent('currentIssue:'+original.id);
async function next(mutator,wants,appears){
  const w=await enter();w.game.currentIssues=[{...original},{...hidden}];
  const init=scripted(w.c,{});
  w.hook(init.judge);
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  const db=w.worldBooks.tab(w.B.partition());await db.api.open();
  const saved=(await db.api.load('slot_0')).gameState.GM;
  assert.equal(saved._refereePublicCarry.cases.length,1);
  assert.deepEqual(plain(saved._refereePublicCarry.cases[0]),{key:'currentIssue:'+original.id,matter:caseId(1),
    proof:JSON.stringify({id:original.id,title:original.title,description:original.description,status:'pending',raisedTurn:1})});
  assert.doesNotMatch(JSON.stringify(saved._refereePublicCarry),/绝密|留给复核/);
  w.game._refereePublicCarry=plain(saved._refereePublicCarry);w.game.currentIssues=plain(saved.currentIssues);
  mutator?.(w.game);
  let opened=false;
  const next=scripted(w.c,{});
  w.hook((conv,opt)=>{
    if(!opened&&opt.id==='referee-turn'){
      opened=true;
      const text=conv.messages[0].text;
      assert(!text.includes(caseId(1)),'prior case ID is never a live tool selector');
      assert.equal(text.includes(caseId(2)),appears,text);
      assert.equal(text.includes('上期留案'),wants,text);
      assert.doesNotMatch(text,/绝密|不可转送/);
    }
    return next.judge(conv,opt);
  });
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert(opened);assert.equal(w.online(),0);
  if(!appears)assert.equal(w.game._refereePublicCarry,null);
}
async function failedSave(){
  const w=await enter();w.game.currentIssues=[{...original}];
  const backing=[...w.worldBooks.backings.entries()].find(([name])=>name.startsWith('tianming_referee_rehearsal_v1_'))[1];
  backing.options.holdWrites=true;
  const pending=()=>backing.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
  async function nextWrite(){
    const end=Date.now()+4000;
    while(!pending()&&Date.now()<end)await new Promise(r=>setImmediate(r));
    assert(pending());return pending();
  }
  const saving=run(w);
  (await nextWrite()).complete();
  const pair=await nextWrite();assert.equal(w.game._refereePublicCarry.cases[0].matter,caseId(1));pair.abort();
  assert.equal((await saving).state,'rolled-back');
  assert.equal(w.game._refereePublicCarry,undefined);
}
async function main(){
  await next(null,true,true);
  await next(g=>{g.currentIssues[0].description+='另起新议。';},false,true);
  await next(g=>{g.currentIssues[0].visibility='private';},false,false);
  await next(g=>{g.currentIssues[0].status='completed';},false,false);
  await next(g=>{g.currentIssues.push(plain(g.currentIssues[0]));},false,false);
  await next(g=>{g._refereePublicCarry.cases.push(plain(g._refereePublicCarry.cases[0]));},false,true);
  await next(g=>{g._refereePublicCarry.campaign='elsewhere';},false,true);
  await failedSave();
  console.log('PASS native next-turn held case: same live public original, fresh matter ID, changed or missing sources and ambiguous carry excluded, durable rollback');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
