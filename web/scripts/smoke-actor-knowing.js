#!/usr/bin/env node
// scripts/smoke-actor-knowing.js — 所知四层：消息照县、省、国、天下传，听到的跟着人走，暗事只有知情的人知道，心思不抄给别人（推演两分·消1）
//
// 官方剧本真开局，地方、路程、钟、行动单、裁判的写口、拼请求都是游戏自己的。
// 运行：node web/scripts/smoke-actor-knowing.js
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
  const c = await A.open('天启'), G = c.GM, K = c.TM.Knowing, who = (n) => A.who(c, n), me = A.player(c);
  const hu = who('胡廷宴'), wang = who('王承恩'), sun = who('孙承宗'), taiji = who('皇太极');
  const seen = A.model(c, (name) => A.block(name));
  c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999;
  const at = (ch, place) => { ch.location = place; delete ch._travelTo; }, today = () => A.day(c), road = (a, b) => c.calcLetterDays(a, b, 'normal');
  const local = (ch, day) => Array.from(K.of(ch, { day }).local, (n) => n.text).join('\n'), world = (ch, day) => Array.from(K.of(ch, { day }).world, (n) => n.text).join('\n');
  const put = (reach, place, text, more) => { const r = K.publish(G, Object.assign({ reach, at: place, text, day: today() }, more)); assert.equal(r.ok, true, r.why); return r; };
  const own = (ch) => c.TM.OwnRecord.text(G, ch, { said: 12, heard: 12 }), step = () => K.day(G, today());
  const ask = (ch) => c.TM.ActorModel.request(G, ch, { id: 'x', items: [{ id: 'i', ref: 'r', kind: '例行', day: 0, from: {}, title: '想一想', text: '没事' }] }).user;
  // 西安的胡廷宴，同省延安的杨鹤，外省的孙承宗，京里的王承恩，外邦的皇太极
  const yang = who('杨鹤'); at(hu, '西安'); at(yang, '延安府'); step();

  await test('消息分四级：县里的只在当地，省里的到一省，国里的到一国，天下的外邦也听得到；哪天听到照路程算', async () => {
    const d = today(); put('县', '西安', '城门税吏打伤了人'); put('省', '西安', '藩库亏空已有三年'); put('国', '西安', '秦地饥民结队就食');
    assert.match(local(hu, d), /城门税吏[^]*藩库亏空[^]*秦地饥民/, '人就在西安，当日都知道');
    assert.equal(local(yang, d), ''); const near = Math.ceil(road('西安', '延安府') * 1.5), far = Math.ceil(road('西安', me.location) * 1.5);
    assert.ok(near < far); assert.match(local(yang, d + near), /西安传来：藩库亏空/); assert.ok(!local(yang, d + near).includes('城门税吏'));
    assert.ok(!local(wang, d + far - 1).includes('饥民')); assert.match(local(wang, d + far), /西安传来（辗转听说，未必确实）：秦地饥民/, '远处来的注明是辗转听说'); assert.ok(!/税吏|藩库/.test(local(wang, d + far)));
    assert.equal(local(taiji, d + 60), '', '别国的地方事到不了沈阳');
    // 明朝的诏令：京里当日，沈阳照路程，而且比本国的驿递慢
    put('天下', me.location, '大赦天下'); const abroad = road(me.location, taiji.location);
    assert.match(world(wang, d), /大赦天下/); assert.ok(!world(taiji, d).includes('大赦')); assert.ok(!world(taiji, d + abroad).includes('大赦')); assert.match(world(taiji, d + Math.ceil(abroad * 1.5)), /大赦天下/);
    assert.match(world(hu, d + road(me.location, '西安')), /大赦天下/); assert.ok(!world(hu, d + road(me.location, '西安') - 1).includes('大赦'));
    assert.equal(K.publish(G, { reach: '天下', at: me.location, text: '大赦天下' }).duplicate, true, '同一句话不重立');
    assert.equal(K.publish(G, { reach: '一府', at: '西安', text: '某事' }).ok, false); assert.equal(K.publish(G, { reach: '县', text: '某事' }).ok, false);
  });

  await test('听到的跟着人走：调了地方，从前在那边听到的还记得；后来的人听不到早过去的议论；人在路上时传到的不算听到', async () => {
    const d = today(); put('县', '西安', '巡抚衙门失火'); await A.go(c, 1, { call: null });
    hu._travelTo = '京师'; await A.go(c, 1, { call: null }); put('县', '西安', '新任知府到任'); await A.go(c, 2, { call: null }); at(hu, '京师'); await A.go(c, 1, { call: null });
    assert.match(local(hu), /在西安时听说，巡抚衙门失火/); assert.ok(!local(hu).includes('新任知府'), '他走了以后的事'); assert.match(ask(hu), /在西安时听说，巡抚衙门失火/);
    at(sun, '西安'); step(); assert.match(local(sun), /新任知府到任/, '才到西安，还在议论的听得到'); assert.ok(!/在西安时/.test(local(sun)));
    at(sun, '宁远'); step(); const late = who('温体仁'); late.location = '西安'; G.knowing.trail[late.id] = [{ at: me.location, till: d + 40 }, { at: '西安', from: d + 40 }];
    assert.ok(!local(late, d + 41).includes('失火'), '过了一个多月，没人再提');
  });

  await test('裁判发的消息落进消息册和知情账：写明传多远就传多远；暗事只有写明的人知道，再传一手记得是谁说的', async () => {
    const R = c.TM.Referee, docket = R.Docket.create([{ id: 'm1', title: '核办诸事', known: true }]), seen = R.seenBook(() => true), tool = R.Writes.create().tools.find((t) => t.name === 'message');
    docket.activate('m1'); let round = 0; const send = (input) => { const rid = 'r' + (++round); return tool.handler(Object.assign({ evidence: '案卷所载' }, input), { docket, round, receiptId: rid, seen: seen.bind(rid, round) }); };
    at(hu, '西安'); at(sun, '宁远'); step(); const d = today();
    const one = send({ layer: 'local', reach: '县', origin: '西安', text: '秦藩宗人当街殴官' }); assert.equal(one.ok, true, one.reason); assert.match(one.text, /从西安.*传出，只在当地/);
    assert.match(local(hu), /秦藩宗人当街殴官/); assert.ok(!local(yang, d + 90).includes('秦藩'));
    send({ layer: 'local', size: 4, origin: '后金', text: '沈阳米价腾贵', seeds: [sun.name] }); assert.match(local(taiji), /沈阳米价腾贵/, '写的是哪一方，就从那一方的京城传出'); assert.match(local(sun), /沈阳米价腾贵/, '写明最先知道的，不等路程'); assert.ok(!local(wang, d + 90).includes('米价'));
    send({ layer: 'world', origin: '西安', text: '秦王薨逝' }); assert.match(world(wang), /秦王薨逝/); assert.ok(!world(hu).includes('秦王薨逝'), '天下的从京师上邸报，再传回陕西'); assert.ok(G.evtLog.some((e) => /秦王薨逝/.test(e.text || '')));
    assert.equal(send({ layer: 'world', reach: '省', origin: '西安', text: '某事传开' }).ok, false);

    const secret = '魏忠贤私改先帝遗诏', queue = (G._gossipQueue || []).length, cui = who('崔呈秀');
    const first = send({ layer: 'rumor', seeds: [cui.name], text: secret }); assert.equal(first.ok, true, first.reason); assert.equal((G._gossipQueue || []).length, queue, '不再投给程序掷骰子去传');
    assert.match(own(cui), /魏忠贤私改先帝遗诏.*外人不知道/); for (const x of [wang, sun, me, taiji]) assert.ok(!(own(x) + ask(x)).includes('遗诏'), x.name + '不知道');
    assert.match(ask(cui), /私改先帝遗诏/); assert.ok(!G.evtLog.some((e) => /遗诏/.test(e.text || '')));
    send({ layer: 'rumor', seeds: [sun.name], origin: cui.name, text: secret }); assert.match(own(sun), /听崔呈秀说，：?「魏忠贤私改先帝遗诏/); assert.equal(G.knowing.known.filter((k) => k.what === secret).length, 1, '同一件事只有一条');
    const row = G.knowing.known.find((k) => k.what === secret).knowers; assert.equal(JSON.stringify(row.map((k) => [k.name, k.from && k.from.name, k.day])), JSON.stringify([[cui.name, null, d], [sun.name, cui.name, d]]));
    assert.ok(!ask(wang).includes('遗诏')); assert.equal(send({ layer: 'rumor', seeds: [sun.name], text: secret }).changed, false, '已经知道的不重记');
    send({ layer: 'rumor', seeds: [wang.name], origin: hu.name, text: '陕西缓报灾情' }); assert.match(own(hu), /陕西缓报灾情/, '说出去的那位自己也知道');
  });

  await test('得知了暗事的人当日就叫醒来拿主意，没得知的不动', async () => {
    seen.length = 0; const cui = who('崔呈秀'), deng = who('毕自严');
    c.TM.Knowing.learn(G, { what: '户部有人私卖盐引', to: [deng], from: cui }); K.publish(G, { reach: '县', at: '宁远', text: '军士鼓噪索饷', first: [sun] });
    await A.go(c, 2, { call: null });
    const asked = (ch, re) => seen.filter((r) => r.who === ch.name && re.test(r.user)).length;
    assert.equal(asked(deng, /崔呈秀告诉你一件事[^]*私卖盐引/), 1); assert.equal(asked(sun, /你得知一件事[^]*鼓噪索饷/), 1); assert.equal(asked(cui, /件事[^]*私卖盐引/), 0, '说出去的那位不必再叫');
    assert.ok(!seen.some((r) => r.who !== deng.name && r.who !== cui.name && /私卖盐引/.test(r.user)));
    K.learn(G, { what: '旧年的一桩事', to: [deng], day: today() - 20 }); await A.go(c, 1, { call: null }); assert.equal(asked(deng, /你得知一件事/), 0, '早知道的不重新叫');
  });

  await test('读档以后还在；账有数，老的收掉', async () => {
    const before = JSON.stringify([K.of(hu, { day: today() }).local, own(hu)]), kept = JSON.parse(JSON.stringify(G.knowing)); G.knowing = kept;
    assert.equal(JSON.stringify([K.of(hu, { day: today() }).local, own(hu)]), before);
    for (let i = 0; i < 450; i++) K.publish(G, { reach: '县', at: '西安', text: '琐事' + i, day: today() }); assert.equal(G.knowing.news.length, K.LIMITS.news);
    assert.equal(K.of(hu, { day: today(), limit: 6 }).local.length, 6); K.day(G, today() + K.LIMITS.days + 1); assert.equal(G.knowing.news.length, 0);
  });

  await test('心思不抄给别人：暗里的盘算、听来的话，对方的记忆里没有；当面的事两边都记得', async () => {
    const M = c.NpcMemorySystem, has = (ch, re) => (ch._memory || []).some((m) => re.test(m.event)), cui = who('崔呈秀');
    M.remember(cui.name, '与杨鹤同席论兵', '平', 5, yang.name); assert.ok(has(yang, /同席论兵/));
    M.remember(cui.name, '听说杨鹤要参他', '忧', 5, yang.name, { source: 'rumor' }); assert.ok(has(cui, /要参他/)); assert.ok(!has(yang, /要参他/));
    // 真走一遍：有人下狱，政敌心里称快，下狱的那位并不知道
    c.AffinityMap.add(cui.name, yang.name, -60, '旧怨'); yang._imprisoned = true; yang._imprisonedTurn = G.turn; c._npcDisgraceRipple();
    assert.ok(has(cui, /政敌杨鹤下狱/)); assert.ok(!has(yang, /政敌杨鹤/)); delete yang._imprisoned;
  });

  console.log('\nsmoke-actor-knowing: ' + passed + ' passed, ' + failures.length + ' failed');
  process.exit(failures.length ? 1 : 0);
})();
