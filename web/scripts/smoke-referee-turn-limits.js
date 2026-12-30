#!/usr/bin/env node
// scripts/smoke-referee-turn-limits.js — 正常回合不被拦在半路，中转断流自己接着办（推演两分·推2b 第 6 刀）；原来写死的六十轮、六十万字、十二分钟会拦下来好几次
'use strict';
const assert = require('node:assert/strict');
const { game, broken } = require('./lib-referee-breaks');

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + (e && e.stack || e)); } }

(async () => {
  await test('一个勤快回合七十来轮、两百多万字地来回发，缺省不设上限，一次也不停；进度里看得见推了几轮、用了多少', async () => {
    const g = await game({ busy: 4 }), before = g.money();
    assert.deepEqual(JSON.parse(JSON.stringify(g.c.TM.Referee.Harness.limitsOf(g.c.P))), {});
    assert.equal(await g.press(), 1);
    assert.deepEqual(g.pauses, []);
    assert(g.rounds > 60, '桩办得太快，试不出：' + g.rounds);
    assert(before - g.money() > 50000, '银子没发出去');
    assert.match(g.badge(), /已核结/);
    assert(g.sessions.some((d) => /^推了 [67]\d 轮，用了约 [\d.]+ 万字，/.test(d.spentText)), JSON.stringify(g.sessions[g.sessions.length - 2]));
  });

  await test('中转老断流：裁判办案断五次、史官断两次，自己等一等接着办，不停、不误留案，史书照样写成', async () => {
    const g = await game({ fault: (who, n) => ((who === 'round' && [3, 4, 9, 10, 15].includes(n)) || (who === 'historian' && n <= 2) ? broken : null) });
    assert.equal(await g.press(), 1);
    assert.deepEqual(g.pauses, []);
    assert.doesNotMatch(g.badge(), /留案/);
    assert.equal(g.chronicle, 3);
    assert.match(String(g.c.GM.shijiHistory[g.c.GM.shijiHistory.length - 1].shizhengji), /发内帑银十万两赈济陕西。户部奉诏/);
  });

  await test('设置里设了上限：到了就停下来问，说清用了多少；放宽就接着办完', async () => {
    const g = await game({ conf: { refereeCallCap: 7, refereeTokenCap: 900, refereeMinuteCap: 0 }, onPause: () => 'raise-limit' });
    assert.deepEqual(JSON.parse(JSON.stringify(g.c.TM.Referee.Harness.limitsOf(g.c.P))), { calls: 7, tokens: 9000000 });
    assert.equal(await g.press(), 1);
    assert.equal(g.pauses.length, 1);
    assert.equal(g.pauses[0].reason, 'limit'); assert.match(g.pauses[0].message, /到了设置里的上限（调用 7 次，上限 7 次）/);
  });

  await test('一轮能写多少照型号来：认不出按 8192，玩家设了照玩家的，至多 16384', async () => {
    const g = await game(), H = g.c.TM.Referee.Harness, cap = (conf, ai) => H.outputCap({ conf: conf || {}, ai: ai || { model: 'no-such-model', url: '' } });
    assert.equal(cap(), 8192); assert.equal(cap({ maxOutputTokens: 4000 }), 4000); assert.equal(cap({ maxOutputTokens: 200000 }), 16384);
    assert.equal(cap({ _detectedMaxOutput: 12000, _ctxCacheKey: 'x@u' }, { model: 'x', url: 'u' }), 12000);
  });

  console.log('\nsmoke-referee-turn-limits: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
