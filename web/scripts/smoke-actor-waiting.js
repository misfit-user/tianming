#!/usr/bin/env node
// scripts/smoke-actor-waiting.js — 眼下问不成他的（没模型、名额满、断了网）：不丢，也不替他定（推演两分·人物线）
//
// 官方剧本真开局，钟照真的走；信、交办、行动单、席位都是游戏自己的，只有想事情的那一步是桩。
// 运行：node web/scripts/smoke-actor-waiting.js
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
const kinds = (f) => Array.from(f.items, (i) => i.kind).join('、');
const quietDown = (c) => { c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999; delete c.GM.actors; };

(async () => {
  const c = await A.open('天启'), G = c.GM, hu = A.who(c, '胡廷宴'), yang = A.who(c, '杨鹤'), wei = A.who(c, '魏忠贤');
  let asked = [], think = async () => A.plain();
  A.actors(c, async (g, ch, f) => { asked.push([ch.name, kinds(f), Array.from(f.items, (i) => i.text).join('／')]); return think(ch, f); });
  quietDown(c);
  const box = (ch) => Array.from((G.actors.people[ch.id] || { inbox: [] }).inbox, (x) => x.kind), of = (n) => asked.filter((a) => a[0] === n).map((a) => a[1]);
  const full = () => { G.actors.quota = Array.from({ length: 24 }, () => ({ day: A.day(c), who: 'x', from: [] })); }, none = { call: null };
  const passedBy = (ch) => Array.from(G.actors.log.filter((r) => r.who === ch.id && r.passed), (r) => r.got[0].kind + '：' + r.passed);

  await test('没有模型、名额满了：派给他的差事、来见、升贬都留在他手上，轮上了再问，一件不丢', async () => {
    c.TM.Actors.setThinker(null);
    await A.go(c, 1, none);
    c.TM.ImperialOrders.create(G, hu.id, '清查延安府仓账，限三日回报');
    c.TM.Acts.submit(G, { who: A.who(c, '崔呈秀'), kind: '见', to: wei, text: '崔呈秀说内廷要变天' });
    yang.officialTitle = '兵部右侍郎';
    await A.go(c, 2, none);
    assert.ok(box(hu).includes('奉命')); assert.ok(box(wei).includes('来见')); assert.deepEqual(box(yang), ['场合']);
    c.TM.Actors.setThinker(async (g, ch, f) => { asked.push([ch.name, kinds(f), Array.from(f.items, (i) => i.text).join('／')]); return think(ch, f); });
    full(); await A.go(c, 2); assert.equal(asked.length, 0); assert.ok(box(hu).includes('奉命'), '名额满了也还在');
    G.actors.quota = []; await A.go(c, 1);
    assert.match(of('胡廷宴')[0], /奉命/); assert.match(of('魏忠贤')[0], /来见/); assert.deepEqual(of('杨鹤'), ['场合']);
    assert.match(asked.find((a) => a[0] === '胡廷宴')[2], /清查延安府仓账/); assert.deepEqual(box(hu), []);
  });

  await test('等着的时候差事办完了就不再问；别的等满三十日算过了时候，日志里留一笔', async () => {
    asked = []; full();
    assert.equal(c.TM.ImperialOrders.create(G, wei.id, '查内库积欠').ok, true);
    const cui = A.who(c, '崔呈秀'); cui.officialTitle = '回籍听勘';
    await A.go(c, 1); assert.deepEqual(box(wei), ['奉命']); assert.deepEqual(box(cui), ['场合']);
    G._npcCommitments['魏忠贤'].forEach((x) => { x.status = 'completed'; });
    await A.go(c, 1); assert.deepEqual(box(wei), []);
    for (let i = 0; i < 30; i++) { full(); await A.go(c, 1); }
    assert.equal(asked.length, 0); assert.deepEqual(box(cui), []); assert.deepEqual(passedBy(cui), ['场合：等了30日没轮上，过了时候']); assert.deepEqual(passedBy(wei), []);
  });

  await test('断了网：过三日再问一回，两回都没成才作罢；同一对人来回太多的等着，他想别的事时搭着一起问', async () => {
    asked = []; G.actors.quota = []; think = async () => { throw Error('断网'); };
    c.TM.ImperialOrders.create(G, yang.id, '核三边军册');
    await A.go(c, 1); assert.deepEqual(of('杨鹤'), ['奉命']);
    await A.go(c, 2); assert.equal(of('杨鹤').length, 1, '隔三日'); await A.go(c, 4); assert.equal(of('杨鹤').length, 2);
    await A.go(c, 6); assert.equal(of('杨鹤').length, 2); assert.deepEqual(passedBy(yang), ['奉命：问了两回都没问成']);
    think = async () => A.plain(); asked = [];
    const other = A.who(c, '洪承畴'); other.location = wei.location;
    for (let i = 0; i < 3; i++) G.actors.quota.push({ day: A.day(c), who: String(wei.id), from: [String(other.id)] });
    assert.equal(c.TM.Acts.submit(G, { who: other, kind: '见', to: wei, text: '洪承畴有话面禀' }).ok, true);
    await A.go(c, 2); assert.deepEqual(of('魏忠贤'), []); assert.deepEqual(box(wei), ['来见']);
    c.TM.ImperialOrders.create(G, wei.id, '查厂库积弊'); await A.go(c, 1);
    assert.equal(of('魏忠贤').length, 1); assert.match(of('魏忠贤')[0], /来见/); assert.match(of('魏忠贤')[0], /奉命/);
  });

  // 文书走官驿，两头的人写明了就寄得出
  const paper = (from, to, text, type) => c.TM.CourierLetters.dispatch(G, { fromChar: from, toChar: to, content: text, letterType: type || 'report', urgency: 'extreme', replyExpected: true }).letter;
  const verdicts = (l) => Array.from(G.acts.rows.filter((r) => r.on === 'letter:' + l.id || r.cause === 'letter:' + l.id), (r) => r.verdict || r.kind);

  await test('常例说转呈、上头却没有人的：压着，不改成准；有上官的照转', async () => {
    c.TM.Actors.setThinker(null);
    const khan = A.who(c, '皇太极'), hong = A.who(c, '洪承畴');
    [khan, hu].forEach((x) => assert.equal(c.TM.ActorMind.addStanding(G, x, { on: '详文', do: '转呈', why: '不敢自专' }).ok, true));
    const one = paper(A.who(c, '林丹汗'), khan, '请借道喀喇沁。'), two = paper(hong, hu, '请准动支仓粮三千石。');
    await A.go(c, Math.max(one._deliveryDay, two._deliveryDay) - A.day(c), none);
    assert.deepEqual(verdicts(one), []); assert.ok(one._heldUntilDay > A.day(c)); assert.match(one._heldReason, /没有上官/); assert.ok(!one._replyLetterId);
    assert.deepEqual(verdicts(two), ['转呈']);
  });

  console.log('\n[smoke-actor-waiting] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 没过：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
