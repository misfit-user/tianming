#!/usr/bin/env node
// scripts/smoke-actor-kernel-month.js — 演2 演员内核：绍宋、晚唐各走一节（推演两分·人物线）
//
// 两部大的剧本真开局、真月结：各方各人都有动静，办的事进案，日拍里这一步够快，存档涨得有数。天启的逐条在 smoke-actor-kernel.js。
// 运行：node web/scripts/smoke-actor-kernel-month.js
'use strict';
const assert = require('node:assert/strict');
const A = require('./lib-actor-opening');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 7).join('\n  ')); }
}

(async () => {
  for (const name of ['绍宋', '晚唐']) {
    await test(name + '走一节：近处的人和各方之主都有动静，30 日以前的日志搬走，不出错', async () => {
      const d = await A.open(name), D = d.GM, moved = [], errors = [];
      d.TM.errors.captureSilent = (e, at) => { if (/^(actor|clock:actors)/.test(at)) errors.push(at + ' ' + (e && e.message)); };
      const spent = [];
      const kept = []; d.TM.ActorLog.keep = (g, rowsOut) => { kept.push(...rowsOut); };
      A.actors(d, async (g, ch, f) => { moved.push([A.day(d), ch.name, ch.faction]); return A.plain({ acts: [{ kind: '自由', text: ch.name + '整饬本部' }], note: '第' + f.day + '日' }); });
      const real = d.TM.Actors.day;
      d.TM.Actors.day = (g, t, o) => { const at = process.hrtime.bigint(), out = real(g, t, o); spent.push(Number(process.hrtime.bigint() - at) / 1e6); return out; };
      await A.go(d, 34);
      d.TM.Actors.day = real;
      assert.deepEqual(errors, []);
      assert.ok(moved.length >= 12 && moved.length <= 26, '动了 ' + moved.length + ' 次');
      assert.ok(new Set(moved.map((m) => m[2])).size >= 4, '不止一家'); assert.ok(d.TM.Actors.usage(D).used <= 24);
      assert.ok(d.TM.Acts.pending(D).length >= 5, '他们办的事都进案');
      assert.equal(kept.length > 0, true); assert.ok(D.actors.log.every((r) => A.day(d) - r.day <= 30));
      const ms = spent.reduce((a, b) => a + b, 0) / spent.length;
      assert.ok(ms < 30, '日拍里这一步平均 ' + ms.toFixed(1) + ' 毫秒');
      assert.ok(JSON.stringify(D.actors).length < 200000);
      console.log('  · ' + name + ' ' + moved.length + ' 次，日拍里平均 ' + ms.toFixed(1) + ' 毫秒，最慢 ' + Math.max(...spent).toFixed(0) + ' 毫秒，存档多 ' + (JSON.stringify(D.actors).length / 1024).toFixed(0) + ' KB');
    });
  }

  console.log('\n[smoke-actor-kernel-month] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 没过：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
