#!/usr/bin/env node
// scripts/smoke-actor-acts-landing.js — 人物下的令，结果由裁判在回合里落账，照单子的编号只落一回（推演两分·人物线）
//
// 天启真开局 → 有人立一张「开仓」的单子 → 真的过一回合（_endTurnInternal，裁判模式），只有模型是桩。
// 运行：node web/scripts/smoke-actor-acts-landing.js
'use strict';
const assert = require('node:assert/strict');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
/** 玩家那一方里管着一处仓的人：仓里照剧本立的账，够支一千石就行 */
function keeper(c) {
  const G = c.GM, B = c.TM.FactionBooks, me = c.TM.Player.getCharacter(G);
  for (const s of c.TM.Seat.all(G)) {
    if (s.isPlayer || s.ruler || !s.charges.regions.length || String(s.faction && s.faction.id) !== String(me.factionId)) continue;
    for (const d of c.TM.ActKinds.storesOf(G, s)) {
      const v = B.account(G, { id: s.faction.id }, 'province:' + d.id), stock = () => Number(B.statement(c.GM, { id: v.faction }, v.target, 'grain').stock) || 0;
      if (!v.ok || !d.publicTreasury || !d.publicTreasury.grain) continue;
      if (stock() >= 5000) return { ch: G.chars.find((x) => x.id === s.character.id), store: String(d.id), stock };
    }
  }
  throw new Error('没有管着粮仓的人');
}

(async () => {
  await test('开仓一千石：当天仓里不动；裁判在回合里支一回，账上正好出一千石；判过的单子不再上案，本人知道有了结果', async () => {
    let k, was, id;
    const run = await T.turn((n, api) => {
      const m = api.of('开仓'), pay = ['treasury', { kind: '支出', account: k.store, resource: '粮', amount: 1000, name: '开仓赈济', reason: '照单子上写的', matter: m }];
      if (n <= 2) return [pay];                                      // 头一回写前先看，第二回照现值落
      return n === 3 ? [['closeMatter', { matter: m, account: '仓粮一千石已发，饥户稍安；经手的书吏私匿了账页。', told: '仓粮一千石发下去了，饥户都领到了。', result: '已办' }]] : null;
    }, { order: '着诸道各安其民。', before(c) {
      k = keeper(c); was = k.stock();
      const r = c.TM.Acts.submit(c.GM, { who: k.ch, kind: '动', sub: '开仓', amounts: { grain: 1000 }, args: { store: k.store }, to: { type: 'region', id: 'x', name: '本州' }, text: '先赈饥户' }, { call: 'cang', line: 0 });
      assert.equal(r.ok, true, r.whyNot); assert.equal(k.stock(), was, '当天一石不动'); id = r.id;
    } });
    const c = run.c, G = run.G, row = G.acts.rows.find((x) => x.id === id), out = c.TM.FactionBooks.statement(G, { id: k.ch.factionId }, 'province:' + k.store, 'grain');
    assert.match(run.first, new RegExp('开仓1000石粮赈本州，办成怎样')); assert.equal(T.results(run, 'treasury').filter((t) => /已落/.test(t)).length, 1);
    // 开卷以前先结算这一段的收支，仓里的数已经动过，所以数出账、对回执，不拿当天的数比
    assert.equal(out.thisTurnOut, 1000, JSON.stringify(out)); const moved = /([\d.]+) → ([\d.]+) 石/.exec(T.results(run, 'treasury').join('\n'));
    assert.ok(moved && Math.abs(moved[1] - moved[2] - 1000) < 0.01, T.results(run, 'treasury').join('\n'));
    assert.equal(row.receipt.suspense[0].state, '判了'); assert.equal(c.TM.Acts.pending(G).filter((p) => p.act.id === id).length, 0);
    assert.equal(c.TM.Matters.inspect(G, {}).candidates.filter((x) => x.key.includes(id)).length, 0, '判过一回，不再立');
    const own = c.TM.OwnRecord.text(G, k.ch, {}); assert.match(own, /开仓1000石粮赈本州.*结果：仓粮一千石发下去了，饥户都领到了/); assert.ok(!own.includes('私匿'), '经过里的暗事他不知道');
  });
  console.log('\n[smoke-actor-acts-landing] ' + pass + ' 过，' + fail + ' 败');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
