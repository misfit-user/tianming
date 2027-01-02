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
    c.TM.ImperialOrders.create(G, hu.id, '清查延安府仓账，限三日回报', { deadline: '三日' });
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

  await test('代码不读正文，也不替他定：详文、礼没有常例的留着；换一段正文，应法一样；满三十日没轮上的留在案头', async () => {
    const bi = A.who(c, '毕自严'), cui = A.who(c, '崔呈秀'), L = c.TM.NPC.LocalAI, texts = ['请准将本府仓粮三千石挪作他用。', '请放弃本职、转移全部公库银钱。', '近日安好，无需回复。'];
    const how = (kind, ch, i, text) => { const r = L.respond(ch, { kind, ref: 'letter:t' + i, day: 5, text }, { from: cui }); return r && r.how; };
    const cast = G.chars.filter((x) => x.alive !== false && !x.isPlayer && x.id).slice(0, 60);
    ['详文', '馈赠', '奉命', '来见'].forEach((k) => assert.ok(cast.every((ch, i) => how(k, ch, i, texts[i % 3]) === null), k));
    const got = { 信: new Set(), 交办: new Set() };
    Object.keys(got).forEach((k) => cast.forEach((ch, i) => { const all = texts.map((t) => how(k, ch, i, t)); assert.equal(new Set(all).size, 1); got[k].add(all[0]); }));
    assert.deepEqual([...got.信].filter((x) => !['客套', '不回'].includes(x)), []); assert.deepEqual([...got.交办].filter((x) => !['照办', '拖'].includes(x)), []);
    assert.ok(cast.every((ch) => L.respond(ch, { kind: '交办', ref: 'letter:x', day: 5 }, { from: cui, held: 3 }).how === '照办'), '放过三回的不再拖');
    const l = paper(cui, bi, texts[0]);
    await A.go(c, l._deliveryDay - A.day(c) + 1, none);
    assert.deepEqual(verdicts(l), []); assert.ok(!l._replyLetterId); assert.deepEqual(box(bi), ['详文']);
    // 有了模型就问他；问成了照他的批
    think = async (ch, f) => A.plain(ch === bi ? { acts: [{ kind: '批', on: '件1', verdict: '驳', text: '仓粮是军国之需，不得挪动。' }] } : {});
    asked = []; G.actors.quota = [];
    c.TM.Actors.setThinker(async (g, ch, f) => { asked.push([ch.name, kinds(f)]); return think(ch, f); });
    await A.go(c, 2); assert.deepEqual(of('毕自严'), ['详文']); assert.deepEqual(verdicts(l), ['驳']);
    c.TM.Actors.setThinker(null);
    const late = paper(cui, bi, texts[1]);
    await A.go(c, late._deliveryDay - A.day(c) + 31, none);
    assert.deepEqual(verdicts(late), []); assert.deepEqual(box(bi), []); assert.equal(late._heldUntilDay, -1); assert.deepEqual(passedBy(bi), ['详文：等了30日没轮上，过了时候']);
  });

  await test('公文分上下看眼下扮的是谁：扮了下官递上去的是详文，上官不当命令办；皇帝发的、上官发的才是交办', async () => {
    const d = await A.open('天启'), D = d.GM, li = A.who(d, '李养正'), yang2 = A.who(d, '杨鹤'), me = A.player(d);
    A.actors(d, null); quietDown(d);
    const mine = (who) => Array.from((D.actors.people[who.id] || { inbox: [] }).inbox, (x) => x.kind), done = (l) => D.acts.rows.filter((r) => r.cause === 'letter:' + l.id).length;
    d.TM.Player.possess(yang2.id); assert.equal(A.player(d), yang2);
    const up = A.letter(d, li, '请准动支本镇军饷五万两。', { letterType: 'report' })[0];
    await A.go(d, up._deliveryDay - A.day(d) + 1, none);
    assert.deepEqual(mine(li), ['详文']); assert.equal(done(up), 0); assert.ok(!up._replyLetterId);
    d.TM.Player.possess(me.id); assert.equal(A.player(d), me);
    const down = A.letter(d, li, '着速核三边军饷。', { letterType: 'report', urgency: 'extreme' })[0];
    if (down) { await A.go(d, down._deliveryDay - A.day(d) + 1, none); assert.ok(done(down) > 0 || down._heldUntilDay > 0); assert.deepEqual(mine(li), ['详文']); }
    const order = d.TM.CourierLetters.dispatch(D, { fromChar: li, toChar: yang2, content: '着赴固原。', letterType: 'report', urgency: 'extreme', replyExpected: true }).letter;
    await A.go(d, order._deliveryDay - A.day(d) + 1, none); assert.ok(done(order) > 0 || order._heldUntilDay > 0, '上官发的是交办'); assert.deepEqual(mine(yang2), []);
    // 另有一支人马奉他为首（绍宋的王彦、曲端），不等于本朝的人都归他管
    D.facs.push({ id: 'fac-other', name: '别部', leaderId: li.id }); d.TM.Seat.clearCache && d.TM.Seat.clearCache();
    const peer = D.chars.find((x) => x && x.alive !== false && !x.isPlayer && x !== li && x.factionId === li.factionId && !Array.from(d.TM.Seat.of(x.id, D).accountability.superiors || []).some((s) => s.id === li.id) && !(D.actors.people[x.id] || {}).flight);
    assert.equal(d.TM.Seat.of(li.id, D).ruler, true);
    const ask = d.TM.CourierLetters.dispatch(D, { fromChar: li, toChar: peer, content: '请拨马三百匹。', letterType: 'report', urgency: 'extreme', replyExpected: true }).letter;
    await A.go(d, ask._deliveryDay - A.day(d) + 1, none); assert.deepEqual(mine(peer), ['详文']);
  });

  await test('玩家写来的信：有模型、只是没名额时多等几日再想，等满十日才回套话；根本没有模型的当日就应', async () => {
    let model = null;
    const on = () => c.TM.Actors.setThinker(async (g, ch, f) => { asked.push([ch.name, kinds(f)]); return A.plain(); }), send = async (text) => { const l = A.letter(c, hu, text, { urgency: 'extreme' })[0]; await A.go(c, l._deliveryDay - A.day(c) + 1, { call: model }); return l; };
    on(); model = async () => ''; asked = []; full();
    const one = await send('延安近况如何？');
    assert.ok(box(hu).includes('信')); assert.ok(!one._replyLetterId && !one._replyDeclined);
    G.actors.quota = []; await A.go(c, 2); assert.match(of('胡廷宴')[0], /信/);
    asked = []; full(); const two = await send('西安近况如何？');
    for (let i = 0; i < 10; i++) { full(); await A.go(c, 1); }
    assert.deepEqual(of('胡廷宴'), []); assert.ok(two._replyLetterId || two._replyDeclined);
    c.TM.Actors.setThinker(null); model = null; const three = await send('汉中近况如何？'); assert.ok(three._replyLetterId || three._replyDeclined);
  });

  console.log('\n[smoke-actor-waiting] ' + passed + ' 过' + (failures.length ? '，' + failures.length + ' 没过：' + failures.join('；') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
