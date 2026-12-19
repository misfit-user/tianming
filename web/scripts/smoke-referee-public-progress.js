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
async function focus({mixed=false,revoke=false}={}){
  const w=await setup(),{B,game}=w;
  const title='北河原案（已经公开）',body='原正文不得出现在等候卷';
  game.currentIssues=[{id:'fixture:public',title,description:body,status:'pending',visibility:'public'},
    {id:'fixture:secret',title:'密牍原案',description:'隐藏文本',status:'pending',visibility:'private'}];
  if(mixed)game.memorials=[{id:'fixture:reply',title:'关联奏疏',content:'同一件',reply:'原批答',relatedTo:'fixture:public',visibility:'public'}];
  const native=w.hook;
  let calls=0,selected,facet;
  w.hook=handle=>native((conv,opt)=>{
    if(opt.id!=='referee-turn')return handle(conv,opt);
    calls++;
    if(calls===1){
      const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),x=>x[1]);
      selected=ids.find(x=>x.includes(encodeURIComponent('currentIssue:fixture:public')));
      facet=ids.find(x=>x.includes('/facet/'));
      assert(selected&&facet);
      assert.equal(selected.includes('+'),mixed);
      assert.doesNotMatch(conv.messages[0].text,/密牍原案/);
    }
    if(calls===2||calls===3)assert.equal(conv.messages.at(-1).results?.[0]?.isError,false);
    if(calls<=3){
      const text='',toolCalls=[{name:'inspectMatter',input:{matter:calls===2?facet:selected},id:'actual-inspect-'+calls}];
      return {ok:true,text,assistant:{role:'assistant',text,toolCalls},stop:'tool_use'};
    }
    return handle(conv,opt);
  });
  installJudge(w,{deferSecond:true});
  const shown=[];
  const res=await B.run(B.request().ticket,{onCaseProgress:progress=>{
    shown.push(plain(progress));
    if(revoke&&progress.activeTitle)game.currentIssues[0].visibility='private';
  }});
  assert.equal(res.state,revoke?'rolled-back':'committed',w.errors.join('\n'));
  if(revoke)assert.equal(calls,1,'source was rechecked after UI callback and before another send');
  if(mixed)assert(!shown.some(x=>x.activeTitle),'opened mixed original never gains a named focus');
  else assert.deepEqual(shown.slice(0,revoke?2:4).map(x=>x.activeTitle),revoke?[undefined,title]:[undefined,title,undefined,title]);
  assert.doesNotMatch(JSON.stringify(shown),/密牍|原正文|fixture:public|关联奏疏/);
  assert.equal(w.online(),0);
}
async function main(){
  await tryTurn(false);await tryTurn(true);await focus();await focus({mixed:true});await focus({revoke:true});
  console.log('PASS waiting-sheet public progress: real case changes only, no duplicate or private counts, callback failure harmless, stale visibility blocks the next model request');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
