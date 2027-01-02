#!/usr/bin/env node
// scripts/smoke-actor-works.js — 书信与文事：碰上贬谪、送别、亡故、胜败的人自己提笔，诗文进文苑、传得远近看名望，标了刺的进案（推演两分·演5b）
//
// 官方剧本真开局，钟照真的走；请求、解析、行动单、驿路、文苑、立案都是游戏自己的，只有接口那头的回答是夹具。
// 运行：node web/scripts/smoke-actor-works.js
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
  const c = await A.open('天启'), G = c.GM, me = A.player(c), who = (n) => A.who(c, n), hu = who('胡廷宴'), yang = who('杨鹤'), sun = who('孙承宗'), wang = who('王承恩'), bi = who('毕自严');
  let say = {};
  const seen = A.model(c, (name, row, n) => A.block(name, say[name] ? say[name](row, n) : {}));
  c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999; c.TM.Actors.LIMITS.routineDays = 9999;
  const run = (n) => A.go(c, n, { call: null }), fond = (a, b, n) => c.OpinionSystem.addEventOpinion(a, b, n, '旧交', { sourceId: 'test:' + a.id + b.id }), at = (ch, place) => { ch.location = place; delete ch._travelTo; };
  const soul = (ch) => { G.ensouled = (G.ensouled || []).concat({ characterId: ch.id, name: ch.name, day: A.day(c) }); }, asked = (ch, re) => seen.filter((r) => r.who === ch.name && re.test(r.user));
  const work = (title, text, more) => Object.assign({ kind: '作', title, text }, more), docket = () => Array.from(c.TM.Matters.inspect(G, {}).candidates || [], (x) => JSON.stringify(x)).join('\n');
  [hu, yang, sun, bi].forEach(soul); at(hu, '西安'); at(yang, '西安'); at(sun, '宁远'); await run(2);

  await test('碰上场合自己提笔：夺了职的作诗自抒，进文苑，体裁缘起照记；赠人的照驿路寄到；传得远近看名望', async () => {
    say = { 杨鹤: (row) => ({ acts: /你已不再任/.test(row.user) ? [work('秋夜', '霜重五更寒，边声入梦难。孤灯照白发，犹自忆长安。', { sub: '诗', to: [sun.name], args: { motive: '自抒', about: '夺职闲居，夜不能寐' } })] : [] }) };
    yang.officialTitle = ''; yang.title = ''; yang.resources = Object.assign({}, yang.resources, { fame: 70 }); await run(3);
    const w = G.culturalWorks.find((x) => x.title === '秋夜'); assert.ok(w, '进了文苑'); assert.equal(JSON.stringify([w.author, w.genre, w.motivation, w.triggerCategory, w.narrativeContext, w.politicalRisk]), JSON.stringify(['杨鹤', 'shi', 'self_express', 'mood', '夺职闲居，夜不能寐', 'low']));
    const l = G.letters.find((x) => x.from === '杨鹤' && x.to === sun.name); assert.ok(l && l._deliveryDay - l._sentDay > 5 && /霜重五更寒/.test(l.content));
    const row = G.acts.rows.find((r) => r.kind === '作' && r.title === '秋夜'); assert.equal(row.receipt.news[0].size, '大', '名望在外，传一国'); assert.equal(row.receipt.suspense.length, 0); assert.ok(!docket().includes('秋夜'), '没标刺的不进案');
    assert.match(Array.from(c.TM.Knowing.of(hu, { day: A.day(c) }).local, (n) => n.text).join(), /杨鹤作《秋夜》/);
    const plain = c.TM.Acts.submit(G, { who: hu, kind: '作', sub: '记', title: '勘灾记', text: '五月不雨，民相食。' }); assert.equal(G.culturalWorks.find((x) => x.title === '勘灾记').genre, 'ji'); assert.equal(G.acts.rows.find((r) => r.id === plain.id).receipt.news[0].size, '小', '没有文名的只在当地');
    const thorn = c.TM.Acts.submit(G, { who: bi, kind: '作', sub: '诗', title: '硕鼠', text: '仓中有鼠大如斗。', thorn: '仓吏' }); assert.equal(thorn.ok, true); assert.match(docket(), /《硕鼠》刺仓吏/, '标了刺的进案');
  });

  await test('送别：有交情的要动身，同在一地的当日知道；没交情的、隔着地方的不叫', async () => {
    say = {}; at(bi, '西安'); await run(1); fond(hu, yang, 70); yang._travelTo = '延安府'; fond(sun, yang, 70); seen.length = 0; await run(2);
    assert.equal(asked(hu, /杨鹤要走了[^]*往延安府去/).length, 1); assert.equal(asked(sun, /杨鹤要走了/).length, 0, '不在一地'); assert.equal(asked(bi, /杨鹤要走了/).length, 0, '在一地，没有交情'); at(bi, me.location); at(yang, '延安府'); await run(1);
  });

  await test('亡故：消息传到那天才知道；没交情的不叫', async () => {
    const li = who('温体仁'); at(li, me.location); fond(hu, li, 80); await run(1); seen.length = 0;
    li.alive = false; li.deathTurn = G.turn; const road = c.calcLetterDays(me.location, '西安', 'normal'); await run(3);
    assert.equal(asked(hu, /温体仁殁了/).length, 0, '京里的丧信还没到陕西'); await run(road);
    assert.equal(asked(hu, /你得知温体仁殁了[^]*素有交情/).length, 1); assert.equal(asked(yang, /温体仁殁了/).length, 0);
  });

  await test('下狱、打仗：处境变了、打完一仗，当事的人自己知道', async () => {
    seen.length = 0; yang._imprisoned = true; await run(2); assert.ok(asked(yang, /你下了狱/).length); assert.ok(!asked(yang, /你出了狱/).length); yang._imprisoned = false; await run(2); assert.ok(asked(yang, /你出了狱/).length);
    const army = G.armies.find((a) => a.commander && a.soldiers > 2000 && c.TM.Acts.person(G, a.commander) && !c.TM.Acts.person(G, a.commander).isPlayer), foe = G.armies.find((a) => a.faction !== army.faction && a.soldiers > 2000), chief = c.TM.Acts.person(G, army.commander);
    const r = c.BattleEngine.resolve(army, foe, { terrain: 'plains' }); (G.battleHistory = G.battleHistory || []).push(r); await run(2);
    assert.equal(asked(chief, new RegExp('你统带的' + army.name + '和[^]*交战，折了 ' + r.attackerLoss + ' 人')).length, 1);
  });

  await test('来信：在外的写给玩家，有题名，急信走得快；寻常信照寻常走', async () => {
    say = { 孙承宗: () => ({ acts: [{ kind: '书', to: [me.name], title: '关宁缺饷书', text: '宁远军中缺饷三月，士卒有怨言。', urgency: '急' }] }) };
    assert.equal(c.TM.ImperialOrders.create(G, sun.id, '回奏军情').ok, true); await run(2);
    const l = G.letters.find((x) => x.subjectLine === '关宁缺饷书'); assert.ok(l); assert.equal(l.urgency, 'urgent'); assert.equal(l.toId, me.id);
    assert.ok(l._deliveryDay - l._sentDay < c.calcLetterDays('宁远', me.location, 'normal')); await run(Math.ceil(l._deliveryDay - A.day(c)) + 1); assert.ok(['delivered', 'returned'].includes(l.status));
  });

  await test('当地的实情交给亲眼看见的那位，不再由程序以「门生」的名义写密启；当地没有这样的人，照旧', async () => {
    say = {}; G.actors.people = {}; G.actors.quota = []; const mi = () => G.letters.filter((l) => l.sourceType === 'renli_truth').length, was = mi();
    at(yang, '延安府'); at(hu, '西安'); const gov = hu.name; fond(hu, me, 90); assert.equal(c.TM.Actors.witnessOf(G, '延安府', gov).name, '杨鹤'); assert.equal(c.TM.Actors.witnessOf(G, '查无此地', gov), null);
    c.TM.Renli.spawnReportedChannels(G, c.P); const box = Object.keys(G.actors.people).flatMap((id) => (G.actors.people[id].inbox || []).filter((x) => /^renli-mi:/.test(x.id)).map((x) => ({ id, x })));
    assert.ok(box.length, '有人看见了'); assert.ok(box.every((b) => b.id !== hu.id && /役负实在约/.test(b.x.text)));
    c.P.ai.key = ''; c.TM.Renli.spawnReportedChannels(G, c.P); assert.ok(mi() > was, '没有模型的，照旧'); c.P.ai.key = 'smoke';
  });

  console.log('\nsmoke-actor-works: ' + passed + ' passed, ' + failures.length + ' failed');
  process.exit(failures.length ? 1 : 0);
})();
