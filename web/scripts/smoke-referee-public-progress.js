'use strict';
const assert=require('node:assert/strict');
const {setup,installJudge}=require('./smoke-referee-exam-quota-turn');
const plain=x=>JSON.parse(JSON.stringify(x));
async function tryTurn(stale){
  const w=await setup();
  w.game.currentIssues=[{id:'fixture:public',title:'水利公议',description:'公开原事须查',status:'pending',visibility:'public'},
    {id:'fixture:secret',title:'不应外传的暗账',description:'隐藏文本',status:'pending',visibility:'private'}];
  installJudge(w,{deferSecond:true});
  const received=[],stages=[];
  const r=await w.B.run(w.B.request().ticket,{
    onProgress:stage=>{stages.push(stage);},
    onCaseProgress:counts=>{
      assert.equal(stages.at(-1),'judge');
      received.push(plain(counts));
      if(stale)w.game.currentIssues[0].visibility='private';
      else throw Error('progress presentation cannot fail a valid turn');
    }
  });
  assert.equal(r.state,stale?'rolled-back':'committed',w.errors.join('\n'));
  const expected=[{total:2,checked:0,deferred:0,failed:0},{total:2,checked:1,deferred:0,failed:0},
    {total:2,checked:1,deferred:1,failed:0}];
  assert.deepEqual(received,stale?expected.slice(0,1):expected);
  if(stale){
    assert.equal(w.asks(),0,'a view that changes during a progress callback cannot send the old prompt');
    assert.equal(await w.db.api.load('slot_0'),null);
  }
  assert.equal(w.online(),0);
}
async function main(){
  await tryTurn(false);await tryTurn(true);
  console.log('PASS waiting-sheet public progress: real case changes only, no duplicate or private counts, callback failure harmless, stale visibility blocks the next model request');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
