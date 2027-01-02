#!/usr/bin/env node
// scripts/smoke-actor-model-replay.js — 演3 演员调模型：钟走着的那一段录下来，能原样重放（推演两分·人物线）
//
// 官方剧本真开局，钟照真的走；请求照游戏的多轮调法真发出去，只有接口那头的回答是夹具。查的都是真发出去的请求、真落下的账。
// 运行：node web/scripts/smoke-actor-model-replay.js
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const A = require('./lib-actor-opening');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 7).join('\n  ')); }
}

(async () => {
  // 信的编号前八位是真实的钟点，两回自然不同，比的时候去掉
  await test('录了能重放：回答慢慢来，落地的日子由快慢定；照录制重放，落地日、账、掷骰逐条一样，请求一字不差', async () => {
    const begin = await A.open('天启');
    begin.P.conf.actorFloors = { 奏疏: 1, 文事: 0, 来信: 0, 求见: 0 };
    ['胡廷宴', '毕自严', '孙承宗', '杨鹤'].forEach((n) => A.letter(begin, A.who(begin, n), '问' + n));
    const start = JSON.stringify(begin._buildSaveState({ format: 'idb', detach: true }));
    const play = async (tape) => {
      const d = await A.open('天启');                              // 两回都从同一份存档走起
      await d.fullLoadGame({ gameState: JSON.parse(start) }, { source: 'actor-smoke' }); await A.delay(300);
      if (!d.TM.Clock.getState(d.GM).enabled) d.TM.Clock.enable(d.GM, { autoPause: { monthly: false } });
      const D = d.GM, R = d.TM.TurnRecorder; let asked = 0, slow = [];
      vm.runInContext('Math', d).random = (() => { let s = tape ? 77 : 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();   // 两回的骰子本来不一样
      const got = A.model(d, async (who) => {
        asked++;
        await new Promise((r) => slow.push({ r, at: A.day(d) + 1 + (asked % 3) }));
        return A.block(who, { acts: [{ kind: '书', to: [A.player(d).name], text: who + '答：' + A.day(d) }], handoff: who + '记着' });
      });
      if (tape) R.replay(tape);
      for (let i = 0; i < 32;) {
        const r = await d.TM.Clock.stepDay(D, { silent: true, enforceMaxInterval: false });
        if (r.ok) i++;
        slow = slow.filter((x) => (x.at <= A.day(d) || r.reason === 'decision-pending' ? (x.r(), false) : true));
        for (let k = 0; k < 6; k++) await A.delay(1);
      }
      return { d, D, R, asked, seen: got, log: Array.from(D.actors.log, (r) => [r.id, r.day, r.name, r.failed || '', Array.from(r.rows, (x) => x.ok + x.why)]),
        acts: JSON.stringify(Array.from(D.acts.rows, (r) => [r.id, r.day, r.at, r.who.name, r.kind, r.text, r.receipt])).replace(/letter:\w{8}/g, 'letter:'), books: JSON.stringify([D.guoku, D.neitang, D.chars.map((x) => [x.id, x.loyalty, x.stress, x.location, x.resources, x._eventOpinions]), D.armies.map((x) => [x.id, x.soldiers, x.morale])]),
        letters: Array.from(D.letters, (l) => [l.from, l.to, l.content, l._deliveryDay, l.status]).filter((l) => l[2].length < 60), tape: JSON.parse(JSON.stringify(R.lead() || null)) };
    };
    const a = await play(null);
    assert.ok(a.log.length >= 5, '走一节有几份主意：' + a.log.length); assert.ok(a.tape.calls.length >= 5 && a.tape.dice.length > 0, '回答、掷骰都录了');
    for (const r of a.log) assert.ok(a.tape.calls.some((x) => x.id === 'actor:' + r[0]) && a.tape.landings[r[0]], r[2] + '的回答和落地日都录了');
    assert.ok(!JSON.stringify(a.tape).includes('smoke-key') && !JSON.stringify(a.tape).includes('缺陷照演'), '不录提示词、不录密钥');
    const b = await play(a.tape), rep = b.R.replayReport();
    assert.deepEqual(b.log, a.log); assert.deepEqual(b.letters, a.letters); assert.equal(b.acts, a.acts, '行动单'); assert.equal(b.books, a.books, '库、人、军');
    assert.deepEqual(Array.from(rep.miss).filter((k) => a.tape.calls.some((x) => k === x.kind + '|' + x.id + '#' + x.n)), []); assert.ok(b.asked <= 1, '只有录到末了还没回来的那一次真去问'); assert.deepEqual(Array.from(rep.changed), [], '请求逐字相同');
    assert.equal(rep.dice.miss, 0); assert.equal(rep.dice.used, a.tape.dice.length);
  });

  console.log('\n[smoke-actor-model-replay] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 没过：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
