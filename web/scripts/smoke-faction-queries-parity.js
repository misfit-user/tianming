'use strict';
// 先在 1ab3bae 录玩家一侧的真业务结果。只测旧入口，不把串账、串位当成兼容行为。
// 日期、随机源、账期、流水号固定；比真实库存、期账、任职与交接、事件和回报，不比 ok 数量。
const assert = require('node:assert/strict');
const { world, load } = require('./lib-faction-ledger-fixture');
const { fixture } = require('./fixtures/native-start-fixture.cjs');
const compiler = require('../tm-start-compiler.js'), native = require('../tm-start-world.js');
require('../tm-native-fiscal-adapter.js');
const resources = ['money', 'grain', 'cloth'];
const copy = value => JSON.parse(JSON.stringify(value));
function context() {
  const c = world();
  c.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [1700000000000])); }
    static now() { return 1700000000000; }
  };
  c.Math = Object.create(Math);
  c.Math.random = () => 0.3125;
  c.SettlementPipeline = { register() {} };
  for (const src of ['tm-public-treasury.js', 'tm-fiscal-statements.js', 'tm-fiscal-engine.js', 'tm-promotion.js']) load(c, src);
  Object.assign(c.GM, {
    sid: 'books', turnDays: 30, playerInfo: { factionId: 'A', factionName: '甲' },
    guoku: { money: 5000000, grain: 25, cloth: 5, monthlyIncome: 80000, monthlyExpense: 75000 },
    neitang: { money: 1000, grain: 30, cloth: 20 },
    adminHierarchy: { player: { factionId: 'A', divisions: [{ id: 'r', name: '本州',
      publicTreasury: { money: { stock: 100 }, grain: { stock: 25 }, cloth: { stock: 20 } } }] } },
    officeTree: [{ id: 'd', name: '吏部', positions: [
      { id: 'p1', name: '吏部尚书', rank: '正二品', establishedCount: 1, holder: '甲君',
        actualHolders: [{ name: '甲君', characterId: 'p', joinedTurn: 1 }] },
      { id: 'p2', name: '侍郎', rank: '正三品', establishedCount: 1, actualHolders: [] }
    ] }]
  });
  return c;
}
async function nativeWorld() {
  const f = fixture(), s = f.scenario;
  s.nativeStart.accounts.forEach(a => Object.assign(a, { resource: 'money', flowModel: { type: 'none' } }));
  s.nativeStart.rulesets.forEach(r => { r.config = { privateTreasuryEnabled: false }; });
  s.military.initialTroops.forEach(a => Object.assign(a, {
    monthlyMoneyPayPerSoldier: 0, monthlyGrainPayPerSoldier: 0, monthlyClothPayPerSoldier: 0
  }));
  Object.assign(s.officeRegistryByFaction.fb[0].positions[0], { name: '执事', salaryPayments: [] });
  const source = await compiler.createSource(s, { capabilities: f.capabilities });
  const compiled = await compiler.compile(source, 'pb', { sessionId: 'books', resolveMapAsset: f.resolveMapAsset });
  const sc = native.prepareScenario(compiled);
  const g = { turn: 1, chars: copy(sc.characters), facs: copy(sc.factions), classes: [], parties: [], events: [] };
  native.initialize(g, {}, sc);
  native.finishInitialization(g);
  return g;
}
function parity(c) {
  const g = c.GM, output = {};
  const post = rows => c.applyAITurnChanges({ fiscal_adjustments: rows });
  const entry = (id, target, kind, resource, amount) => ({ id, name: id, target, kind, resource, amount, recurring: false });
  const rejected = post([entry('后宫裁减用度', 'neitang', 'expense', 'money', 13000000)]);
  assert.equal(rejected.rolledBack, true);
  output.rejected = rejected.applied.failed.map(r => r.reason);
  assert.ok(post([entry('赏赐', 'guoku', 'expense', 'money', 30000000)]).ok);
  output.clamped = copy(g.guoku.extraExpense[0]);
  const batch = ['guoku', 'neitang', 'province:r'].flatMap(target =>
    resources.flatMap(r => [entry('入' + target + r, target, 'income', r, 2), entry('支' + target + r, target, 'expense', r, 9)]));
  const posted = post(batch);
  assert.ok(posted.ok, JSON.stringify(posted.applied.failed));
  const annual = { ...entry('征收年例', 'guoku', 'income', 'money', 1200), recurring: true };
  assert.ok(post([annual]).ok);
  output.scheduled = copy(g.guoku.extraIncome.find(r => r.name === annual.name));
  assert.ok(post([{ target:'guoku', kind:'income', action:'stop', name:annual.name }]).ok);
  output.stopped = copy(g.guoku.extraIncome.find(r => r.name === annual.name));
  for (const [from, to] of [['guoku', 'neitang'], ['neitang', 'guoku']]) {
    const t = c.TM.PublicTreasury.transfer({ game:g, from, to, amounts:{ money:5 }, transactionId:from });
    assert.ok(t.ok, t.reason);
    output[from + 'To' + to] = [g.guoku.money, g.neitang.money];
  }
  function balances(boxes) {
    return resources.map(k => {
      const b = boxes[k]; return [b.stock, b.thisTurnIn, b.thisTurnOut, b.deficit, b.sources, b.sinks];
    });
  }
  output.balances = [balances(g.guoku.ledgers), balances(g.neitang.ledgers), balances(g.adminHierarchy.player.divisions[0].publicTreasury)];
  output.penalties = [];
  c.AuthorityEngines = { adjustHuangwei(...args) { output.penalties.push(args); } };
  const state = () => copy({ titles:g.chars.filter(ch => ch.factionId === 'A').map(ch => [ch.id, ch.officialTitle, ch.rankLevel]),
    seats:g.officeTree[0].positions.map(p => [p.id, p.holder, p.holderHistory, p.actualHolders]) });
  assert.ok(c.onAppointment('甲使', '尚书', { dept:'吏部' }).ok);
  output.appointed = state();
  assert.ok(c.applyAITurnChanges({ office_assignments: [{ action:'transfer', name:'甲使', fromPost:'吏部尚书', post:'侍郎' }] }).ok);
  output.transferred = state();
  assert.ok(c.onAppointment('甲使', '吏部尚书', { concurrent:true }).ok);
  output.concurrent = state();
  assert.ok(c.onDismissal('甲使', '致仕').ok);
  output.retired = state();
  output.events = c.events;
  output.report = g._turnReport;
  return copy(output);
}
async function run() {
  const c = context(), g = await nativeWorld();
  const result = { legacy:parity(c), native:{ guoku:g.guoku.money, neitang:g.neitang.money, accounts:g.nativeWorld.accounts.map(a=>[a.ownerFactionId,a.balance]), positions:g.officeTree } };
  assert.deepStrictEqual(result, require('./fixtures/faction-queries-opening.json'));
  console.log('PASS 各方查询·旧式收支、闸门、年例、互拨、任免调兼和原生开局对拍');
}
if (require.main === module) run().catch(e => { console.error(e.stack); process.exitCode=1; });
module.exports = { context, nativeWorld, parity };
