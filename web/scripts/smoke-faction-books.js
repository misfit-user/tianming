'use strict';
const assert = require('node:assert/strict');
const { context, nativeWorld, parity } = require('./smoke-faction-queries-parity');
const { load } = require('./lib-faction-ledger-fixture');
const { makeBaseGM } = require('./verify-writeback-golden');
const { setupCannedWorld } = require('./verify-runmain-golden');
function test() {
  const c = context();
  for (const f of ['tm-faction-books.js', 'tm-faction-npc-guoku.js']) load(c, f);
  const B = c.TM.FactionBooks, g = c.GM;
  assert.deepStrictEqual(parity(c), require('./fixtures/faction-queries-opening.json').legacy);
  const f = g.facs[1], r = g.adminHierarchy.player.divisions[0];
  f.treasury = { money:333, ledgers:{ money:{ stock:0, thisTurnIn:2, thisTurnOut:1, sources:{ 税:2 } }, grain:{ stock:-4 } } };
  f.innerTreasury = { money:9 };
  g.facs[2].name = 'B'; // 名字撞了另一方的编号
  g.facs[3].name = '乙';
  g.facs[2].treasury = 110000;
  g.facs[3].treasury = {};
  g.adminHierarchy.B = { factionId:'B', divisions:[{ id:'rb', name:r.name, fiscal:{ ledgers:{ money:{ stock:7 } } } }] };
  const before = JSON.stringify(g);
  assert.equal(B.playerFactionId(g), 'A');
  assert.equal(B.resolve(g, '乙').code, 'ambiguous-faction');
  assert.equal(B.resolve(g, 'B').faction, 'B');
  assert.equal(B.resolve(g, 'B').isPlayer, false);
  assert.equal(B.resolve(g, 'A').isPlayer, true);
  assert.equal(B.resolve(g, { id:'C', name:'甲' }).code, 'faction-conflict');
  assert.equal(B.resolve(g, { id:'unknown', name:'甲' }).code, 'unknown-faction');
  assert.equal(B.resolve(g, null).ok, false);
  assert.equal(B.account(g, 'C', 'guoku').code, 'legacy-scalar');
  assert.equal(B.account(g, 'C', 'guoku').legacyValue, 110000);
  assert.equal(B.account(g, 'D', 'guoku').code, 'unknown-balance');
  assert.equal(B.account(g, 'D', 'neitang').code, 'no-account');
  assert.equal(B.account(g, 'B', 'province:r').code, 'wrong-region-owner');
  assert.equal(B.account(g, 'A', 'province:本州').code, 'ambiguous-region');
  assert.equal(B.account(g, 'B', 'province:无').code, 'unknown-region');
  assert.equal(B.account(g, 'B', 'guoku').label, '乙·公库');
  assert.equal(B.stock(g, 'A', 'province:r', 'money'), 93);
  assert.equal(B.stock(g, 'B', 'province:rb', 'money'), 7);
  assert.equal(B.stock(g, 'B', 'guoku', 'money'), 0);
  assert.equal(B.stock(g, 'B', 'guoku', 'grain'), -4);
  assert.equal(B.stock(g, 'B', 'neitang', 'money'), 9);
  assert.equal(B.statement(g, 'B', 'neitang', 'money').thisTurnOut, null);
  assert.equal(B.statement(g, 'A', 'guoku', 'cloth').deficit, 2);
  assert.equal(B.statement(g, 'A', 'guoku', 'cloth').thisTurnOut, 7);
  assert.equal(B.statement(g, 'A', 'guoku', 'cloth').thisTurnIn, 2);
  assert.equal(B.statement(g, 'A', 'guoku', 'cloth').period.turn, g.turn);
  const line = B.statement(g, 'B', 'guoku', 'money');
  assert.equal(line.faction, 'B');
  line.sources.税 = 10;
  B.account(g, 'A', 'guoku').book.ledgers.money.stock = 999;
  for (const [id, k, code] of [['C','money','legacy-scalar'], ['B','cloth','unknown-balance'],
    ['B','__proto__','unknown-resource'], ['unknown','grain','unknown-faction']]) {
    assert.throws(() => B.stock(g, id, 'guoku', k), { code });
  }
  assert.equal(JSON.stringify(g), before);
  f.treasury = g.guoku;
  assert.equal(B.account(g, 'B', 'guoku').code, 'account-conflict');
  assert.equal(B.account(g, 'A', 'guoku').code, 'account-conflict');
  delete f.treasury;
  g.mapData = { regions:[{ id:'cell', currentOwner:'B', accountingLeafIds:['r'] }] };
  assert.equal(B.stock(g, 'B', 'province:r', 'money'), 93);
  assert.equal(B.account(g, 'A', 'province:r').code, 'wrong-region-owner');
  g.mapData.regions[0].currentOwner = '';
  assert.equal(B.account(g, 'A', 'province:r').code, 'region-owner-unknown');

  const detached = { facs:[{ id:'A',name:'甲' }, { id:'B',name:'乙' }], guoku:{ money:5 }, playerInfo:{ factionId:'B' } };
  assert.equal(B.account(detached, 'B', 'guoku').code, 'owner-unknown');
  assert.equal(B.stock(detached, 'A', 'guoku', 'money', { playerInfo:{ factionId:'A' } }), 5);
  detached.playerInfo = { factionId:'' };
  assert.equal(B.playerFactionId(detached, c.P), null);
  delete detached.playerInfo;
  assert.equal(B.playerFactionId(detached), null);
  detached.facs[0].isPlayer = true;
  detached.adminHierarchy = [{ id:'r', publicTreasury:{ money:{ stock:1 } } }];
  assert.equal(B.account(detached, 'A', 'province:r').code, 'region-owner-unknown');
  detached.facs[1].isPlayer = true;
  assert.equal(B.account(detached, 'A', 'guoku').code, 'owner-conflict');
  detached.facs[1].id = 'A';
  assert.equal(B.resolve(detached, '甲').code, 'ambiguous-faction');
  const canned = {};
  setupCannedWorld(canned);
  for (const w of [makeBaseGM(), canned.GM]) {
    assert.equal(B.playerFactionId(w), null);
    assert.equal(B.storageOwner(w).ok, false);
  }
  f.name = '乙方';
  f.treasury = { money:50, grain:0, cloth:15 };
  f.fiscalProfile = { schema:'tm-fiscal-profile/1' };
  f.derivedEconomy = { _source:{ model:'tm-fiscal-profile/1' },
    annualRevenueResources:{ money:24, grain:12, cloth:0 }, annualExpenseResources:{ money:12, grain:24, cloth:12 } };
  c._getDaysPerTurn = () => 30;
  const cycle = c.TM.FactionNpcGuoku._runFiscalCycle(f);
  assert.equal(cycle.model, 'tm-fiscal-profile/1');
  const profile = JSON.stringify(g);
  for (const [k, v] of [['money',51], ['grain',0], ['cloth',14]]) assert.equal(B.stock(g, 'B', 'guoku', k), v);
  assert.equal(JSON.stringify(g), profile);
  g.turn++;
  c.TM.FactionNpcGuoku.generate();
  const after = JSON.stringify(g);
  const sideFlow = B.statement(g, 'B', 'guoku', 'grain');
  assert.equal(sideFlow.npcPeriod.income, 1);
  assert.equal(sideFlow.npcPeriod.expense, 2);
  assert.equal(sideFlow.npcPeriod.debtAfter, 2);
  assert.equal(sideFlow.thisTurnOut, null);
  assert.equal(B.statement(g, 'B', 'neitang', 'money').npcPeriod, null);
  assert.equal(JSON.stringify(g), after);
  g.turn++;
  assert.equal(B.statement(g, 'B', 'guoku', 'grain').npcPeriod, null);
  return B;
}
(async () => {
  const B = test(), g = await nativeWorld();
  assert.equal(B.playerFactionId(g), 'fb');
  assert.equal(B.stock(g, 'fb', 'guoku', 'money'), 7);
  assert.equal(B.stock(g, 'fa', 'guoku', 'money'), 0);
  assert.throws(() => B.stock(g, 'fb', 'guoku', 'grain'), { code:'unknown-balance' });
  assert.equal(B.account(g, 'fb', 'neitang').code, 'no-account'); // native 未开户也有零镜像
  assert.equal(B.account(g, 'fc', 'guoku').code, 'no-account');
  const side = g.facs.find(f => f.id === 'fb');
  delete side.treasury;
  for (const a of g.nativeWorld.accounts) Object.defineProperty(a, 'balance', { get(){ throw Error('禁止误触重绑'); } });
  assert.equal(B.stock(g, 'fb', 'guoku', 'money'), 7);
  assert.ok(!Object.hasOwn(side, 'treasury'));
  console.log('PASS 势力认定、存储归属、实账与期流、地块易主、旧数字/缺账/零、profile、原生及金样夹具');
})().catch(e => { console.error(e.stack); process.exitCode=1; });
