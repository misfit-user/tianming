#!/usr/bin/env node
// scripts/smoke-actor-letters-arrive.js — 演0 按日投信：远近各方的信都在到的那天送到（推演两分·人物线）
//
// 三部官方剧本真开局，日拍、月结都真走。换个场合扮他也记得的那些在 smoke-actor-letters-by-day.js；分成两支，免得一支跑得太久。
// 运行：node web/scripts/smoke-actor-letters-arrive.js
'use strict';
const assert = require('node:assert/strict');
const A = require('./lib-actor-opening');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 6).join('\n  ')); }
}
const alive = (c) => c.GM.chars.filter((x) => x && x.alive !== false && x.dead !== true && x.id != null && x.location);
const said = (x, words) => (x._memory || []).filter((m) => String(m.event).includes(words)).length;

const opened = {};
async function everyLetterOnItsDay(name) {
  const c = opened[name] = await A.open(name, { mode: 'strict_hist' });
  const G = c.GM, me = A.player(c);
  // 截获照现有规矩由引擎掷：数每封掷几次，一律掷成没截
  const rolls = {};
  c._ltCalcInterceptRate = (l) => { rolls[l.id] = (rolls[l.id] || 0) + 1; return 0; };
  // 远近不同的收信人，各方都有；另让两位 NPC 互相写信，和玩家的信同一套日子
  const byDays = new Map();
  alive(c).filter((x) => x !== me && !c._isSameLocation(x.location, me.location) && !x._imprisoned && !x._missing).forEach((x) => {
    const d = c.calcLetterDays(me.location, x.location, 'urgent');
    if (d <= 40 && !byDays.has(d)) byDays.set(d, x);
  });
  const to = [...byDays.values()];
  assert.ok(to.length >= 8, name + '：远近不同的收信人要够多，只有 ' + to.length);
  await A.walk(c, 25, { settle: false });              // 从月中寄起，路上要跨月结
  const sentOn = A.day(c), words = '各处近况如何，据实回我。';
  const letters = A.letter(c, to, words);
  assert.equal(letters.length, to.length);
  const npc = c.TM.CourierLetters.dispatch(G, { fromChar: to[0], toChar: to[to.length - 1], content: '前番所托之事，已有眉目。', urgency: 'urgent' }).letter;
  const due = {}, got = {};
  letters.concat(npc).forEach((l) => {
    due[l.id] = sentOn + c.calcLetterDays(l.fromLocation, l.toLocation, 'urgent');
    assert.equal(l._deliveryDay, due[l.id], '到日照舆图路程算');
  });
  await A.walk(c, 45, { settle: false, each: (d) => letters.concat(npc).forEach((l) => { if (l.status !== 'traveling' && got[l.id] == null) got[l.id] = d; }) });
  letters.concat(npc).forEach((l) => {
    assert.equal(got[l.id], due[l.id], name + '：' + l.from + '致' + l.to + '的信当日到（应 ' + due[l.id] + '，实 ' + got[l.id] + '）');
    assert.equal(rolls[l.id], 1, name + '：截获只掷一次');
  });
  to.forEach((x) => assert.equal(said(x, words), 1, name + '：' + x.name + '收信只记一次，月结不重投'));
}

(async () => {
  for (const name of ['天启', '绍宋', '晚唐']) await test(name + '：远近各方的信都在到的那天送到，跨月结不重投，截获只掷一次', () => everyLetterOnItsDay(name));

  await test('晚唐：月结当口排进来的 NPC 互寄信，照收信人自己的所在算到日', async () => {
    const c = opened.晚唐, G = c.GM, me = A.player(c);
    const far = alive(c).filter((x) => x !== me && !c._isSameLocation(x.location, me.location));
    const pair = far.flatMap((a) => far.slice(0, 40).map((b) => [a, b])).find(([a, b]) => a !== b && a.name !== b.name &&
      Math.abs(c.calcLetterDays(a.location, b.location, 'normal') - c.calcLetterDays(a.location, me.location, 'normal')) >= 5);
    assert.ok(pair, '要有一对到彼此与到玩家处路程不同的人');
    const [a, b] = pair, before = new Set(G.letters.map((l) => l.id));
    G._pendingNpcLetters.push({ from: a.name, fromId: a.id, to: b.name, toId: b.id, content: '两镇当互为声援。', type: 'personal', urgency: 'normal' });
    c._settleLettersAndTravel();
    const l = G.letters.find((q) => !before.has(q.id));
    assert.equal(l.toId, b.id);
    assert.equal(l._travelDays, c.calcLetterDays(a.location, b.location, 'normal'));
  });

  console.log('\n[smoke-actor-letters-arrive] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 败：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
