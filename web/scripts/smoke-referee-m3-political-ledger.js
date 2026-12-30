#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { setup, propose, balances, cash } = require('./smoke-referee-intake');

function load(c) {
  for (const f of [
    'tm-endturn-mode-contract', 'tm-endturn-apply', 'tm-endturn-validity',
    'tm-referee-delegate', 'tm-referee-read-tools', 'tm-referee-prompt', 'tm-referee-orders', 'tm-referee-casebook',
    'tm-referee-historian', 'tm-referee-harness', 'tm-endturn-pipeline-steps'
  ]) c.load(f + '.js');
  c.P.conf.refereeModeEnabled = true;
}

function context(c) {
  const transaction = { gmRef:c.GM, pRef:c.P, turn:c.GM.turn };
  c._tmEndTurnTransactionCurrent = seen => seen === transaction;
  return { input:{}, snapshots:{}, prompt:{}, results:{}, meta:{ transaction } };
}

function model(c, atFirstJudge) {
  let calls = 0;
  c.callAIConversation = async (conversation, opt) => {
    if (opt.id === 'referee-historian') return {ok:false,error:{message:'fixed fallback for the fixture'}};
    if (++calls !== 1) return {ok:true,stop:'end_turn',assistant:{role:'assistant',text:'收工。',toolCalls:[]}};
    atFirstJudge();
    const first = conversation.messages[0].text;
    const ids = Array.from(first.matchAll(/^- ([A-Za-z0-9_-]+)「[^」]+」〔未办〕/gm), m => m[1]);
    assert(ids.length >= 5);
    return {ok:true,stop:'tool_use',assistant:{role:'assistant',text:'逐件核毕。',toolCalls:ids.map((id,i)=>{
      return {id:'view-'+i,name:'closeMatter',input:{matter:id,account:'本期无事，因未见该面新增待决公文。',result:'本期无事'}};
    }).concat([{id:'memo-0',name:'writeMemo',input:{summary:'本期五必审面均无新增待决公文，照常收工。',sources:[ids[0]]}}])}};
  };
  return () => calls;
}

async function main() {
  const c = setup(), g = c.GM;
  const ordinary = 'm3ordinary-political';
  const held = 'm3-trial-custody';
  await propose(c,cash,ordinary,true); // same real legacy producer used by the wall-clock queue
  g.turn++;
  c.callAI = async () => JSON.stringify({actions:[cash]});
  const owned = await c.TM.Referee.Pending.planForTrial('甲国',{actorId:'a',actingPositionId:'pa',sourceId:held,maxAttempts:1});
  assert.equal(owned.trialOwner,held);
  g.turn++;
  load(c);
  const row = id => g._npcActionState.politicalPending.find(x=>x.sourceId===id);
  const receipts = () => Object.values(g._npcActionState.receipts).filter(x => x.result && x.result.actionId === ordinary+':0');
  assert.equal(row(ordinary).status,'waiting');
  assert.equal(row(held).status,'waiting');
  assert.deepEqual(balances(c),[100,70,80]);
  const calls = model(c,()=>{
    assert.deepEqual(balances(c),[40,130,80],'formal referee settles the existing ordinary queue before first asking');
    assert.equal(row(ordinary).status,'completed');
    assert.equal(receipts().length,1);
    assert.equal(row(held).status,'waiting','direct settlement never takes over an isolated-trial packet');
  });
  const ctx = context(c);
  const ai = c.TM.Endturn.PipelineSteps.list.find(s=>s.name==='ai');
  await ai.fn(ctx);
  assert.equal(ctx.results.aiResult.mode,'referee');
  assert.equal(calls(),2);
  assert.equal(c.TM.PoliticalActions.flush(),0);
  assert.deepEqual(balances(c),[40,130,80]);
  assert.equal(receipts().length,1,'a second legacy flush cannot execute an already settled order');
  assert.equal(row(held).status,'waiting');

  const broken = setup();
  load(broken);
  const prod = broken.TM.Endturn.AI.apply;
  const strict = prod.advancePoliticalLedger;
  prod.advancePoliticalLedger = () => { throw new Error('known ledger rollback'); };
  let wire = 0;
  broken.callAIConversation = async()=>{wire++; throw new Error('must not ask after failed prelude');};
  const formal = broken.TM.Endturn.PipelineSteps.list.find(s=>s.name==='ai');
  await assert.rejects(formal.fn(context(broken)), /known ledger rollback/);
  assert.equal(wire,0);
  prod.advancePoliticalLedger = strict;
  delete prod.settlePoliticalLedger;
  await assert.rejects(formal.fn(context(broken)), /原政治|政治账/);
  assert.equal(wire,0);
  console.log('PASS formal referee uses the ordinary political prelude once, preserves separate trial custody, and fails before contacting judge if the prelude fails');
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
