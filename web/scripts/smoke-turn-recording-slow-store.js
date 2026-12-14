#!/usr/bin/env node
// 真 TurnRecorder 入口 + 可控制开库、事务时延的 IndexedDB 桩；不冒充真实长档压测。
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const src = require('node:fs').readFileSync(require('node:path').join(__dirname,'../tm-turn-recorder.js'),'utf8');
function client(disk, openDelay, txDelay) {
  let now=0, jobs=[], aborted=0, closed=0;
  const errors=[];
  function schedule(fn,ms) { const j={at:now+ms,fn}; jobs.push(j); return j; }
  function drain() {
    while(jobs.length) {
      jobs.sort((a,b)=>a.at-b.at);
      const j=jobs.shift(); now=j.at; j.fn();
    }
  }
  const db={ close(){closed++;}, transaction(){
    let row, read, cancelled=false;
    const tx={abort(){ cancelled=true; aborted++; }, objectStore(){
      return { put(x){row=x;}, get(){return (read={});} };
    }};
    schedule(()=>{
      if(cancelled) return;
      if(row) disk.row=structuredClone(row);
      if(read){ read.result=disk.row; read.onsuccess(); }
      tx.oncomplete();
    },txDelay);
    return tx;
  }};
  const c={GM:{turn:1},TM:{errors:{captureSilent:e=>errors.push(e.message)}},
    setTimeout:schedule,clearTimeout:j=>{jobs=jobs.filter(t=>t!==j);},
    indexedDB:{ open(){const req={result:db}; schedule(()=>req.onsuccess(),openDelay); return req;} }};
  vm.runInNewContext(src,c);
  const R=c.TM.TurnRecorder;
  function finish(id) {
    assert.ok(R.begin({transactionId:id}));
    assert.ok(R.finish('committed',{transactionId:id,snapshotId:id}));
  }
  return {R,finish,drain,errors,stats:()=>({aborted,closed})};
}
async function main(){
  const disk={}, writer=client(disk,4000,14000);
  writer.finish('slow'); writer.drain(); await Promise.resolve();
  assert.equal(disk.row?.snapshotId,'slow','慢开库也要把刚录完的一盘存下');
  assert.deepEqual(writer.errors,[]);
  const reader=client(disk,4000,14000), p=reader.R.loadLast(); reader.drain();
  assert.equal((await p).snapshotId,'slow');
  for(const [op,tx,aborted] of [[60000,10,0],[10,60000,1]]){
    const late=client(disk,op,tx);
    late.finish('late'); late.drain(); await Promise.resolve();
    assert.equal(disk.row.snapshotId,'slow');
    assert.equal((await late.R.loadLast()).snapshotId,'late');
    assert.deepEqual(late.stats(),{aborted,closed:1});
    assert.equal(late.errors.length,1);
  }
  console.log('PASS 慢开库 + 慢写 + 重开后读取、真实超时收尾、内存保底');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
