#!/usr/bin/env node
// scripts/smoke-referee-turn-resume.js — 断了能从断处接着办，关了游戏重开也一样；令改了、案单对不上就从头推（推演两分·推2b 第 6 刀）
'use strict';
const assert = require('node:assert/strict');
const { game, ORDER, dead } = require('./lib-referee-breaks');

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + (e && e.stack || e)); } }

(async () => {
  await test('推到一半接口不认账（403），关了游戏重开：读回快照再按一次，从断处接着办，办过的不再花钱，银子只发一回', async () => {
    const g = await game({ fault: (who, n) => (who === 'round' && n === 9 ? dead : null) });
    assert.equal(await g.press(), 0);
    assert.equal(g.pauses.length, 1); assert.equal(g.pauses[0].hasJournal, true); assert.match(g.pauses[0].spentText, /^推了 8 轮，用了约 [\d.]+ 万字，/);
    const asks = g.asks, start = g.money();
    await g.reopen();
    assert.equal(await g.press(), 1);
    assert.equal(g.rounds, g.need + 1, '重开以后又从头推了一遍'); // 只多出断掉的那一次
    assert.equal(g.asks, asks, '各方动议又问了一遍');
    // 银子只有裁判那一笔：游戏不再在开卷以前自己先照令解一笔
    assert.equal(Number(/落账 (\d+) 条/.exec(g.badge())[1]), 1); assert.equal((g.c.GM.transferOrders || []).length, 0);
    const purse = g.c.GM.neitang.ledgers.money, paid = [].concat(...Object.values(purse.sinkDetails || {})).filter((e) => /^referee:/.test(e.id)).map((e) => e.amount);
    assert.deepEqual(paid, [100000], '银子该只发一回：' + paid);
    assert(Math.abs(g.money() - (start + purse.thisTurnIn - purse.thisTurnOut)) < 0.01, '内帑和这一期的账对不上');
    assert.equal(g.c.GM.shijiHistory[g.c.GM.shijiHistory.length - 1].refereeCloseout.resumedFromJournal, true);
    assert.equal(await g.store.load(), null, '办完了日志没清');
  });

  await test('重开以后改了诏令，旧进度不认，从头推', async () => {
    const g = await game({ fault: (who, n) => (who === 'round' && n === 6 ? dead : null) });
    assert.equal(await g.press(), 0);
    g.box.value = ORDER + '；谕各边谨守汛地';
    const used = g.rounds, asks = g.asks;
    assert.equal(await g.press(), 1);
    assert(g.asks > asks, '令改了，各方的主意还是照旧令拿的');
    const row = g.c.GM.shijiHistory[g.c.GM.shijiHistory.length - 1].refereeCloseout;
    assert(!row.resumedFromJournal); assert(g.rounds - used > 15);
  });

  await test('案单对不上就不照旧回答办：诏令、账面都一样，案单多出一件，从头推，动议照用', async () => {
    const g = await game({ fault: (who, n) => (who === 'round' && n === 6 ? dead : null) }), C = g.c.TM.Referee.Casebook, make = C.assemble;
    assert.equal(await g.press(), 0);
    const asks = g.asks, used = g.rounds;
    C.assemble = (a, b, o) => make(a, b, Object.assign({}, o, { extraItems: [{ title: '新到的急报', from: '引擎', kind: 'matter', known: true, score: 900, keys: ['late-news'] }].concat(o.extraItems) }));
    assert.equal(await g.press(), 1);
    assert.equal(g.asks, asks); assert(g.told.some((t) => /和现在的案单对不上，这回从头推/.test(t)), g.told.join('|'));
    assert(g.rounds - used > 15); assert(!g.c.GM.shijiHistory[g.c.GM.shijiHistory.length - 1].refereeCloseout.resumedFromJournal);
  });

  console.log('\nsmoke-referee-turn-resume: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
