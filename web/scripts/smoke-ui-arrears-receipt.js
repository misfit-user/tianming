#!/usr/bin/env node
'use strict';
// 真实天启开局，旧军政面板入账后核对次回合提示。不发起模型请求。
const fs=require('fs'), path=require('path'), vm=require('vm'), assert=require('assert/strict'), acorn=require('acorn');
const file=path.join(__dirname,'smoke-start-game-data-integrity.js');
const source=fs.readFileSync(file,'utf8').replace(/^#![^\n]*\n/,'');
const ast=acorn.parse(source,{ecmaVersion:'latest'});
function isMainCall(node) {
  if (!node || node.type!=='CallExpression') return false;
  return node.callee.type==='FunctionExpression' ? node.callee.id?.name==='main' :
    node.callee.type==='MemberExpression' && isMainCall(node.callee.object);
}
const entry=ast.body.find(n=>n.type==='ExpressionStatement'&&isMainCall(n.expression));
assert(entry,'find the source suite entry by syntax');
const helper=new Function('require','process','__dirname','__filename','module','exports',
  source.slice(0,entry.start)+'\nreturn {loadGame,dispose:()=>disposeGame()};')(require,process,__dirname,file,{exports:{}},{});
(async function(){
  const c=helper.loadGame(null);
  c.__source=JSON.parse(fs.readFileSync(path.join(__dirname,'../../scenarios/天启七年·九月（官方）.json'),'utf8'));
  vm.runInContext("P.scenarios=P.scenarios.filter(s=>s.id!==__source.id);P.scenarios.push(__source);P.ai.key='';P.ai.url='';P.ai.model='';doActualStart(__source.id);",c,{timeout:60000});
  await new Promise(resolve=>setTimeout(resolve,250));
  const g=c.GM, e=c.TM.EdictOutcomes;
  g.turn=8;
  const army=g.armies.find(a=>a.name==='东江镇军'), navy=g.armies.find(a=>a.name==='东江水师');
  const money=g.guoku.ledgers.money, initial=money.stock;
  const ms=c.MilitarySystems||c.TM.MilitarySystems, settle=ms.settleArmyArrears;
  const count=(g._edictTracker||[]).length;
  try {
    ms.settleArmyArrears=()=>({ok:false,reason:'测试：账簿未齐'});
    c._tsSettleArrears(army.name);
    assert.equal((g._edictTracker||[]).length,count);
    assert.equal(money.stock,initial);
    assert.equal(army.payArrearsMonths,5);
  } finally { ms.settleArmyArrears=settle; }
  c._tsSettleArrears(army.name);
  const full=g._edictTracker.at(-1);
  assert.equal(initial-money.stock,154410);
  assert.equal(army.payArrearsMonths,0);
  assert.match(full.content,/已实付钱 154410 两/);
  c._tsSettleArrears(army.name);
  assert.equal(g._edictTracker.length,count+1);
  money.stock=money.available=g.guoku.balance=g.guoku.money=100;
  c._tsSettleArrears(navy.name);
  const part=g._edictTracker.at(-1);
  assert.equal(money.stock,0);
  assert(navy.payArrearsMonths>0);
  assert.match(part.content,/已实付钱 100 两.*尚欠钱 20488/);
  const legacy={id:'ts_1797150654524_g4oo',turn:8,category:'发饷',status:'pending',
    content:'补饷交割：某营已实付钱 100 两·粮 6666 石·帛 0 匹。尚欠钱 20488、粮 0、帛 0，原承付库续记待筹。'};
  g._edictTracker.push(legacy);
  const [manual]=e.collect(g,{military:'着户部核实余欠，东江水师尚欠钱粮须单独复报。'},g.turn);
  const receipts=[full,part,legacy];
  const ids=receipts.map(r=>r.id);
  const activeSnapshot=()=>{
    const cov=e.coverage(g,{}, {},g.turn);
    const prompt=e.inputPrompt(g,{},g.turn);
    const cards=c._buildEdictProgressCards();
    const envelope=c.TM.MemoryEnvelope.collect(g,{});
    const priority=c.TM.MemoryRetrieval.collectPriorityHits(g,{query:'补饷交割 东江水师',keywords:['补饷交割','东江水师']},{});
    return {cov,prompt,cards,envelope,priority};
  };
  for (g.turn of [8,9]) {
    const {cov,prompt,cards,envelope,priority}=activeSnapshot();
    assert(cov.required.includes(manual)&&cov.missing.includes(manual)&&prompt.includes(manual.id));
    assert(!cov.required.some(t=>ids.includes(t.id))&&!cov.missing.some(t=>ids.includes(t.id)), '交割回执不得重新追报');
    assert(!prompt.includes('补饷交割')&&!cards.includes('补饷交割'));
    assert(envelope.some(h=>h.id===manual.id&&h.type==='active_law'));
    assert(priority.some(h=>h.id===manual.id&&h.source==='activeEdict'));
    assert(!envelope.some(h=>ids.includes(h.id)&&h.type==='active_law'));
    assert(!priority.some(h=>ids.includes(h.id)&&h.source==='activeEdict'));
    assert(receipts.every(r=>g._edictTracker.includes(r)&&!c.TM.EdictEfficacy.isCurrent(r,g.turn)));
  }
  const history=g._edictTracker.length;
  try {
    ms.settleArmyArrears=undefined;
    c._tsSettleArrears(navy.name);
    const pending=g._edictTracker.at(-1);
    assert.equal(g._edictTracker.length,history+1);
    assert.equal(pending.status,'pending');
    assert.match(pending.content,/户部速拨银两/);
    assert(e.coverage(g,{}, {},g.turn).required.includes(pending));
    assert(e.inputPrompt(g,{},g.turn).includes(pending.id));
  } finally { ms.settleArmyArrears=settle; }
  assert.equal(full.status,'completed');
  assert.equal(full.progressPercent,100);
  assert.equal(part.status,'partial');
  assert.equal(part.completedTurn,undefined);
  assert.equal(legacy.status,'pending'); // 旧档只过滤读取，不篡改历史
  assert(!c.TM.EdictEfficacy.isSettlementReceipt({...legacy,id:'custom'}));
  assert(!c.TM.EdictEfficacy.isSettlementReceipt({...legacy,content:'谕：户部速拨银两·发东江镇军积欠军饷·安定军心。'}));
  assert.equal(money.stock,0);
  console.log('smoke-ui-arrears-receipt PASS');
})().catch(e=>{console.error(e.stack||e); process.exitCode=1;}).finally(helper.dispose);
