'use strict';
const assert=require('node:assert/strict');
const Gate=require('../preview/scroll-startup-seed-gate.js');
const meta={source:'scenarios/小卷.json',sourceSha256:'a'.repeat(64),summary:{id:'official-mini',keys:['id','name','map','extra']},blueprint:{modules:[{id:'scene'}]}};
const full={...structuredClone(meta),scenario:{id:'official-mini',name:'官方底稿',map:{regions:[{id:'甲',points:[[0,0],[1,0],[0,1]]}]},extra:{value:0}}};
const draft={scenario:{id:'work',name:'作者未存草稿'},original:{id:'work',name:'原稿'},undo:[{path:'name'}],currentProjectId:'my-book',composer:'国师未发送'};
const committed=JSON.stringify(draft);
const valid=()=>true, from=v=>async()=>v;
const prepare=(g,options)=>g.ensure({validate:valid,...options});
const exp={protocol:'https:',search:'?tmWorkshop=scroll&from=title&tmStartupSeed=1',WorkerType:function(){}};
function delayed(){let release;const promise=new Promise(r=>{release=r});return {release,promise};}
(async()=>{
  assert.equal(Gate.shell(exp),'experimental-scroll');
  for(const variant of [{protocol:'file:'},{protocol:'http:',WorkerType:undefined},{search:'?tmWorkshop=scroll&from=title'},
                        {search:'?tmStartupSeed=1'},{search:'?tmWorkshop=scroll&tmStartupSeed=1' }])
    assert.equal(Gate.shell({...exp,...variant}),'legacy-full');
  // Empty shelf and projects with drafts can construct the gate without doing any read.
  const gate=Gate.create(meta);assert.equal(gate.peek(),null);
  await assert.rejects(prepare(gate,{read:from(full)}),{code:'startup-seed-context'});
  await assert.rejects(gate.ensure({read:from(full),isCurrent:valid}),{code:'startup-seed-context'});
  await assert.rejects(prepare(gate,{read:async()=>{throw new Error('asset failed')},isCurrent:valid}),/asset failed/);
  for(const partial of [null,{...meta},{...full,scenario:{id:'another-book'}},{...full,scenario:{id:'official-mini',name:'截断'}},{...full,sourceSha256:'b'.repeat(64)},
                       {...full,blueprint:{modules:[{id:'different'}]}},{...full,summary:{id:'official-mini',label:'版本冲突'}}])
    await assert.rejects(prepare(gate,{read:from(partial),isCurrent:valid}),{code:'startup-seed-mismatch'});
  await assert.rejects(prepare(gate,{read:from(full),isCurrent:valid,validate:()=>false}),{code:'startup-seed-invalid'});
  assert.equal(gate.peek(),null);
  const pre=new AbortController();pre.abort();
  await assert.rejects(prepare(gate,{read:()=>assert.fail('cancelled shell cannot read'),signal:pre.signal,isCurrent:valid}),{code:'project-cancelled'});
  const pending=delayed(),mid=new AbortController();
  const open=prepare(gate,{read:()=>pending.promise,signal:mid.signal,isCurrent:valid});
  await Promise.resolve();mid.abort();
  await assert.rejects(open,{code:'project-cancelled'});
  pending.release(full);assert.equal(gate.peek(),null);
  const switching=delayed();let same=true;
  const open2=prepare(gate,{read:()=>switching.promise,isCurrent:()=>same});
  await Promise.resolve();same=false;switching.release(full);
  await assert.rejects(open2,{code:'startup-seed-stale'});
  assert.equal(gate.peek(),null);
  const a=delayed(),b=delayed();
  const first=prepare(gate,{read:()=>a.promise,isCurrent:valid});await Promise.resolve();
  const last=prepare(gate,{read:()=>b.promise,isCurrent:valid});await Promise.resolve();
  a.release(full);await assert.rejects(first,{code:'startup-seed-stale'});assert.equal(gate.peek(),null);
  b.release(full);assert.equal(await last,full.scenario);assert.equal(gate.peek(),full.scenario);
  await assert.rejects(prepare(gate,{read:()=>assert.fail('stale cannot use the cache'),isCurrent:()=>false}),{code:'startup-seed-stale'});
  assert.equal(await prepare(gate,{read:()=>assert.fail('same version is already prepared'),isCurrent:valid}),full.scenario);
  assert.equal(JSON.stringify(draft),committed,'no action writes the current scenario, undo, project, or composer');
  console.log('PASS: 空架、失败、前中取消、版本不符、换卷、重试、竞态与旧路均有夹具；未切换真实入口。');
})().catch(err=>{console.error(err);process.exitCode=1});
