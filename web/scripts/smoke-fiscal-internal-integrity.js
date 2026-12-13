#!/usr/bin/env node
'use strict';
// Real renderer bundle, accounting owners and delegated writes, detached state. No AI request.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const root = path.resolve(__dirname, '..');
const lib = fs.readFileSync(path.join(__dirname,'smoke-fiscal-ai-posting.js'),'utf8')
  .replace(/^#![^\n]*\n/,'').split("run('real central-local")[0];
const { fixture, fa, apply } = new Function('require', '__dirname', lib + ';return {fixture,fa,apply};')(require, __dirname);
const opts = { _commitMode:'per-item', _strictValidation:true };
const incoming = (n=60, more={}) => fa('in','income','money',n,'guoku',{name:'内帑拨入国库',reason:'内帑拨解太仓',...more});
const outgoing = (n=60, more={}) => fa('out','expense','money',n,'neitang',{name:'内帑拨给国库',reason:'内帑拨解太仓',...more});
function stocks(c,a,b,resource='money') {
  for (const [key,n] of [['guoku',a],['neitang',b]]) {
    const acc = c.GM[key];
    assert.equal(acc.ledgers[resource].stock,n, key + ' stock');
    assert.equal(acc[resource],n, key + ' mirror');
    if (resource === 'money') assert.equal(acc.balance,n,key + ' balance');
  }
}
for (const rows of [[incoming()],[incoming(60,{action:"update"})],[outgoing()],[outgoing(200),incoming(200)],
  [incoming(),outgoing(59.5)],[incoming(),outgoing(60,{resource:'grain'})],
  [outgoing(60,{target:'内库',kind:'支出'}), incoming(60,{resource:'cloth'})]]) {
  const c=fixture(), result=apply(c,rows,opts);
  stocks(c,1000,100);
  assert.equal(result.partial,true);
  assert.ok(result.applied.failed.some(f=>f.field==='fiscal_adjustments'));
  assert.equal((c.GM.guoku.extraIncome||[]).length,0);
  assert.equal((c.GM.neitang.extraExpense||[]).length,0);
}
{
  const c=fixture();
  const result=apply(c,[incoming(200),fa('salt','income','money',200,'guoku',{name:'外销盐利'})],opts);
  stocks(c,1200,100);
  assert.ok(result.ok && result.partial,'other rows still post in per-item mode');
  const before=JSON.stringify(c.GM);
  assert.ok(apply(c,[incoming(200),outgoing(200)]).rolledBack);
  assert.equal(JSON.stringify(c.GM),before,'whole-batch policy is not relaxed');
}
for(const first of [true,false]) {
  const c=fixture(), inc=incoming(60,{target:'太仓',kind:'收入'}), out=outgoing(60,{target:'内库',kind:'支出'});
  const rows=first?[inc,out]:[out,inc];
  assert.ok(apply(c,rows,opts).ok);stocks(c,1060,40);
  const again=apply(c,rows,opts);
  assert.ok(again.ok && !again.partial,'exact replay works even when balance is now smaller');
  stocks(c,1060,40);
  assert.equal(c.GM.guoku.extraIncome.length,1);assert.equal(c.GM.neitang.extraExpense.length,1);
  const more=apply(c,[incoming(60,{id:'i2'}),outgoing(60,{id:'o2'})],opts);
  assert.ok(more.partial);stocks(c,1060,40);
}
{
  const c=fixture();
  apply(c,[incoming(),outgoing(),incoming(60,{id:'i2'}),outgoing(60,{id:'o2'})],opts);
  stocks(c,1060,40);
}
{
  const c=fixture();
  const reverse=[fa('o','expense','grain',30,'guoku',{name:'太仓拨入内帑'}),fa('i','income','grain',30,'neitang',{name:'太仓拨入内帑'})];
  assert.ok(!apply(c,reverse,opts).partial);stocks(c,470,80,'grain');
}
{
  const c=fixture();
  const broken=c.FiscalStatement.recordFlow;
  c.FiscalStatement.recordFlow=()=>{throw new Error('synthetic record failure');};
  const r=apply(c,[outgoing(),incoming()],opts);
  c.FiscalStatement.recordFlow=broken;
  assert.ok(!r.ok||r.partial);stocks(c,1000,100);
}
{
  const c=fixture();
  c.FiscalEngine.addToNeitang({money:2000000},'fixture');
  c.GM.guoku.monthlyIncome=100;
  c.GM.guoku.monthlyExpense=100;
  const r=apply(c,[outgoing(1500000),incoming(1500000)],opts);
  assert.ok(r.partial);stocks(c,1000,2000100);
}
for(const persisted of [false,true]){
  const c=fixture();
  for(const file of ['tm-endturn-agent-write-tools.js','tm-wentian-agent.js']) vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),c,{filename:file});
  const operations=[{tool:'adjust_treasury',input:{delta:200,account:'guoku',currency:'money'},reason:'国库增银二百两'}];
  const operationReceipts=c.TM.WentianAgent.applyOperations({operations});
  assert.ok(operationReceipts[0].ok);stocks(c,1200,100);
  if(persisted) {
    c.GM._playerDirectives=JSON.parse(JSON.stringify([{id:'d',category:'hardChange',turn:c.GM.turn,operations,operationReceipts}]));
    c.GM._turnReport=[];
  }
  const row=fa('same','income','money',200,'guoku',{name:'府库注资',reason:operations[0].reason});
  const result=apply(c,[row],opts);
  assert.ok(result.ok && !result.partial);stocks(c,1200,100);
  assert.ok(c.GM._turnReport.some(x=>x.type==='fiscal_adj_dedup'));
  apply(c,[{...row,id:'salt',reason:'另收外销盐利',name:'盐利'}],opts);
  stocks(c,1400,100);
  c.GM.turn++;
  apply(c,[{...row,id:'next'}],opts);
  stocks(c,1600,100);
}
// 显式转账号优先于两张单据各自的行号。没有同源证据，不能拿其他诏书凑另一腿。
for (const [name, extra] of [['修缮',{transferId:'T01'}],['自内帑取银二百两充入国库',{}],['内帑拨给公库',{}]]) {
  const c=fixture(), fields={name,reason:name,...extra};
  assert.ok(apply(c,[outgoing(200,fields),incoming(200,fields)],opts).partial);
  stocks(c,1000,100);
}
{
  const c=fixture(), fields={transferId:'T01',name:'修缮',reason:'修缮'};
  const pair=[outgoing(40,fields),incoming(40,fields)];
  assert.ok(!apply(c,pair,opts).partial);
  const reloaded=JSON.parse(JSON.stringify(c.GM));
  c.GM=reloaded;
  assert.ok(!apply(c,pair.map((r,i)=>({...r,id:'new-row-'+i})).reverse(),opts).partial);
  stocks(c,1040,60);
  assert.equal(c.GM.guoku.extraIncome.length,1);
}
for(const [out,inc] of [
  [{transferId:'tx1'},{transferId:'tx2'}],
  [{edictId:'order-1',reason:'赈济'},{edictId:'order-2',reason:'修缮'}],
  [{edictId:'order-1'},{sourceEdictId:'order-2'}],
  [{reason:'赈济'},{reason:'修缮'}]
]){
  const c=fixture();
  assert.ok(apply(c,[outgoing(30,out),incoming(30,inc)],opts).partial);
  stocks(c,1000,100);
}
{
  const c=fixture();
  assert.ok(!apply(c,[fa('salt','income','money',150,'guoku',{name:'盐课'}),fa('wood','expense','money',150,'neitang',{name:'织造'})],opts).rolledBack);
  stocks(c,1150,0);
}
console.log('smoke-fiscal-internal-integrity PASS');
