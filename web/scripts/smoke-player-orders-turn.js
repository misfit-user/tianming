#!/usr/bin/env node
// scripts/smoke-player-orders-turn.js — 按钮下的令，真过一回合（规划稿 0.4）
//
// 官方剧本真开局，裁判开着，点三个按钮：发内帑充国用、犒军、赏一个人。然后真过一回合，只有模型是桩。
//   办了的：裁判落了账才动钱，令上记回「已办」，写口上带着这一件；没办的：钱、兵一动不动，令上照裁判说的记；平日里的事判完清掉。
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');

(async () => {
  let army, was, who;
  const run = await T.turn((n, api) => {
    const fund = api.of('内帑拨国用'), troops = api.of('犒军'), daily = api.of('平日里的事');
    if (n === 1) return [fund, troops, daily].map((m) => ['openMatter', { matter: m }]);
    if (n === 2) return [['inspect_politics', { kind: 'fiscal' }]];
    if (n === 3) return [['treasury', { kind: '调拨', account: '内帑', to: '国库', resource: '银', amount: 50000, name: '内帑充国用', reason: '奉旨拨付', matter: fund }]];
    if (n === 4) return [['closeMatter', { matter: fund, account: '内帑银五万两已解户部。', result: '已办', terms: [{ order: '发内帑充国用', result: '已办', receipts: [(/【回执 (r\d+)/.exec(T.results(api, 'treasury')[0]) || [])[1]].filter(Boolean) }] }],
      ['closeMatter', { matter: troops, account: '部库无银，犒赏未发。', result: '未办成', terms: [{ order: '犒军', result: '未办成' }] }],
      ['closeMatter', { matter: daily, account: '受赏者感念。', result: '本期无事' }]];
    return null;
  }, { order: '着户部核太仓出入。', before: (c) => {
    const G = c.GM; c.toast = () => {}; c.confirm = () => true; c.prompt = (q, d) => d || '试';
    army = G.armies.find((a) => a.faction === (G.facs.find((f) => f.isPlayer) || {}).name && !a.destroyed);
    who = G.chars.find((x) => !x.isPlayer && x.alive !== false && x.faction === army.faction);
    was = { morale: army.morale, loyalty: who.loyalty };
    c.NeitangEngine.Actions.rescueGuoku(50000); c._tsBoostMorale(army.name); G.wenduiTarget = who.name; c._wdDoReward('robe');
    assert.equal(G._edictTracker.filter((e) => e.playerOrder).length, 2); assert(G.dayNotes.length >= 1);
    assert.equal(who.loyalty, was.loyalty);
  } });
  const row = (label) => run.G._edictTracker.find((e) => e.playerOrder && e.playerOrder.label === label);
  const paid = T.results(run, 'treasury')[0];
  assert.match(paid, /已落/, paid);
  const fund = row('内帑拨国用'), troops = row('犒军');
  assert.deepEqual([fund.status, fund.feedback], ['completed', '已办。']); assert.deepEqual([troops.status, troops.feedback], ['failed', '没有办成。']);
  assert.equal(run.G.armies.find((a) => a.id === army.id).morale <= was.morale, true, '没落账，士气却涨了');
  assert.equal((run.G.dayNotes || []).filter((n) => /赏|袍/.test(n.text)).length, 0, '平日里的事判完该清掉');
  console.log('PASS 按钮下的令真过一回合：办了的照账动，没办的不动，判语记回令上');
  process.exit(0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
