#!/usr/bin/env node
// scripts/smoke-actor-memorials.js — 奏疏归有事的人自己上：按路程到、经中枢首席拟议、批下来他自己知道（推演两分·演5a）
//
// 官方剧本真开局，钟照真的走；请求、多轮调法、解析、行动单、奏疏那条路都是游戏自己的，只有接口那头的回答是夹具。
// 运行：node web/scripts/smoke-actor-memorials.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const A = require('./lib-actor-opening');

let passed = 0;
const failures = [];
async function test(name, fn) {
  const began = Date.now();
  try { await fn(); passed++; console.log('PASS ' + name + '（' + ((Date.now() - began) / 1000).toFixed(1) + 's）'); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n  ' + String((e && e.stack) || e).split('\n').slice(0, 7).join('\n  ')); }
}

(async () => {
  const c = await A.open('天启'), G = c.GM, me = A.player(c), hu = A.who(c, '胡廷宴'), huang = A.who(c, '黄立极'), bi = A.who(c, '毕自严');
  // 共用的开局把旧奏疏那一支换成了空的，这里换回游戏自己的
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'tm-memorials.js'), 'utf8'), c, { filename: 'tm-memorials.js' });
  let say = {};
  const seen = A.model(c, (name, row, n) => A.block(name, say[name] ? say[name](row, n) : {})), other = [], inner = c.fetch;
  c.fetch = async (url, init) => { const t = JSON.parse(init.body).messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'); if (!/交回 <<<(?:人|纪要)/.test(t)) other.push(t); return inner(url, init); };
  const quiet = () => { c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999; delete G.actors; };
  quiet();
  [huang, bi].forEach((x) => { x.location = me.location; delete x._travelTo; });
  const run = (n) => A.go(c, n, { call: null }), order = (x, t) => assert.equal(c.TM.ImperialOrders.create(G, x.id, t).ok, true), mem = (who) => G.memorials.filter((m) => m.from === who.name);
  const own = (x) => c.TM.OwnRecord.text(G, x, { said: 12, heard: 12 }), asked = (who, re) => seen.filter((r) => r.who === who.name && re.test(r.user));
  const memorial = (title, text, sub) => ({ kind: '文', sub: sub || '军务', title, to: [me.name], text });

  await test('有事的人自己上疏：在京的当日到案头，在外的照路程到；首席辅臣拟议附在疏上，密奏不经他的手', async () => {
    say = {
      毕自严: () => ({ acts: [memorial('请裁冗役疏', '臣谨奏：冗役一项岁费二十万，请先裁三成。', '经济')] }),
      胡廷宴: () => ({ acts: [memorial('延安灾伤疏', '臣谨奏：延安三月不雨，请缓征。', '民生')] }),
      黄立极: (row) => ({ acts: /先经你的手/.test(row.user) ? [{ kind: '文', sub: '拟议', on: '件1', text: '冗役宜裁，着户部先列清单。' }] : [] })
    };
    order(bi, '查户部岁出'); order(hu, '勘延安灾伤');
    await run(6);
    const near = mem(bi)[0]; assert.ok(near); assert.equal(near.type, '经济'); assert.equal(near._fuchenNiyi, '冗役宜裁，着户部先列清单。'); assert.equal(near._niyiBy, '黄立极');
    assert.equal(mem(hu).length, 0, '陕西的还在路上');
    const road = G._pendingMemorialDeliveries.find((m) => m.from === hu.name); assert.ok(road._deliveryDay > A.day(c));
    await run(Math.ceil(road._deliveryDay - A.day(c)) + 7);
    assert.ok(mem(hu)[0]); assert.ok(mem(hu)[0]._fuchenNiyi);
    assert.equal(G.acts.rows.filter((r) => r.sub === '拟议').length, 2); assert.ok(G.acts.rows.filter((r) => r.sub === '拟议').every((r) => r.receipt.ok && !r.receipt.suspense.length && !r.receipt.news.length), '拟一句批语，没有什么要裁判判的');
    assert.match(own(huang), /给奏疏拟议：「冗役宜裁/); assert.match(asked(huang, /先经你的手/)[0].user, /请先裁三成/);
    assert.equal(c.TM.Acts.submit(G, Object.assign({ who: huang }, memorial('乞休疏', '臣老病，乞骸骨。', '乞休'))).ok, true); const own0 = asked(huang, /先经你的手/).length; await run(5); assert.equal(asked(huang, /先经你的手/).length, own0, '自己的疏不给自己拟'); mem(huang)[0].status = 'annotated';
    say = { 毕自严: () => ({ acts: [memorial('密陈内库疏', '臣密奏：内库有亏。', '密奏')] }) };
    order(bi, '密查内库'); const n = asked(huang, /先经你的手/).length; await run(8);
    assert.equal(mem(bi).find((m) => m.type === '密奏').subtype, '密折'); assert.equal(asked(huang, /先经你的手/).length, n); assert.ok(!seen.some((r) => r.who === huang.name && /内库有亏/.test(r.user)));
  });

  await test('同几日到的几道并成一回拟；批定了的不再拟', async () => {
    say = { 黄立极: (row) => ({ acts: Array.from(row.user.matchAll(/件(\d+)（拟议/g), (m) => ({ kind: '文', sub: '拟议', on: '件' + m[1], text: '拟' + m[1] })) }) };
    const n = asked(huang, /先经你的手/).length;
    for (const t of ['甲疏', '乙疏']) { assert.equal(c.TM.Acts.submit(G, Object.assign({ who: bi }, memorial(t, t + '的正文'))).ok, true); await run(1); }
    const late = c.TM.Acts.submit(G, Object.assign({ who: bi }, memorial('丙疏', '丙疏的正文'))); mem(bi).find((m) => m.title === '丙疏').status = 'approved';
    await run(6);
    assert.equal(asked(huang, /先经你的手/).length, n + 1); assert.deepEqual(['甲疏', '乙疏'].map((t) => /^拟\d$/.test(mem(bi).find((m) => m.title === t)._fuchenNiyi)), [true, true]); assert.ok(!mem(bi).find((m) => m.title === '丙疏')._fuchenNiyi);
    assert.ok(!asked(huang, /先经你的手/).slice(-1)[0].user.includes('丙疏的正文')); assert.equal(late.ok, true);
    assert.match(c.TM.Acts.submit(G, { who: huang, kind: '文', sub: '拟议', on: 'memorial:' + mem(bi).find((m) => m.title === '丙疏').id, text: '迟了' }).whyNot, /已经批过/);
  });

  await test('批下来他自己知道：在京的当日，在外的等朱批回传；驳了的不当成交办；接着再奏的还是奏疏', async () => {
    say = { 毕自严: (row) => (/批下来了/.test(row.user) ? { acts: [memorial('再请裁冗役疏', '臣再奏：陛下谓缓议，臣以为不可缓。', '经济')] } : {}), 胡廷宴: (row) => (/批下来了/.test(row.user) ? { acts: [memorial('再请缓征疏', '臣再奏延安事。', '民生')] } : {}) };
    G.actors.quota = [];
    const near = mem(bi).find((m) => m.title === '请裁冗役疏'), far = mem(hu)[0];
    Object.assign(near, { status: 'rejected', reply: '缓议。' }); Object.assign(far, { status: 'approved', reply: '着户部议。' });
    c._commitMemorialDecisions();
    const back = G.letters.find((l) => l._memorialReply && l.to === hu.name); await run(1); assert.ok(back._deliveryDay > A.day(c) + 3); assert.equal(asked(hu, /批下来了/).length, 0, '朱批还在路上'); await run(3);
    assert.match(asked(bi, /批下来了/)[0].user, /「毕自严奏疏·请裁冗役疏」：驳。批语：「缓议。」/); assert.ok(mem(bi).find((m) => m.title === '再请裁冗役疏'));
    await run(Math.ceil(back._deliveryDay - A.day(c)) + 5);
    assert.match(asked(hu, /批下来了/)[0].user, /延安灾伤疏」：准。批语：「着户部议。」/); assert.match(asked(hu, /批下来了/)[0].user, /件1（交办/);
    assert.ok(G._pendingMemorialDeliveries.concat(G.memorials).some((m) => m.title === '再请缓征疏'), '接着再奏的还是奏疏，不成了回信');
    const again = G._pendingMemorialDeliveries.concat(G.memorials).find((m) => m.title === '再请缓征疏'); await run(Math.max(0, Math.ceil(again._deliveryDay - A.day(c))) + 1); say = {};
    Object.assign(mem(hu).find((m) => m.title === '再请缓征疏'), { status: 'rejected', reply: '不准。' }); c._commitMemorialDecisions(); G.actors.quota = []; await run(12);
    assert.match(asked(hu, /再请缓征疏」：驳/)[0].user, /件1（眼前/, '驳了的没有什么可照办');
  });

  await test('换节时旧的那一批不再写：没批的留在案头，批定了的收走；关着开关，旧的照旧', async () => {
    const open = mem(bi).filter((m) => m.status === 'pending').length; assert.ok(open >= 2);
    G.turn++; const n = other.length; c.generateMemorials(); await A.delay(300);
    assert.equal(other.length, n, '没有替人写奏疏的调用'); assert.equal(mem(bi).filter((m) => m.status === 'pending').length, open); assert.ok(!G.memorials.some((m) => m.status === 'approved' || m.status === 'rejected')); G.turn--;
    c.P.conf.actorsEnabled = false; c.generateMemorials(); await A.delay(600); c.P.conf.actorsEnabled = true;
    assert.ok(other.slice(n).some((t) => /奏疏/.test(t) && /from\(上奏者\)|"from"/.test(t)), '关着，旧的那一批照旧调');
  });

  await test('积在账上的民情、役政交给该管的那位，册上是实数，报不报由他；没有有名有姓的主官，照旧由有司具题', async () => {
    say = {}; G.actors.quota = []; G.memorials = []; G.actors.people = {};
    c.TM.Renli.spawnReportedChannels(G, c.P);
    const box = G.actors.people[hu.id].inbox.filter((x) => /^renli:/.test(x.id));
    assert.equal(box.length, 1, '一个人名下几处并成一件'); assert.ok(box[0].text.split('\n').length > 3); assert.ok(!G.memorials.some((m) => m.sourceType === 'renli_reported' && m.from === hu.name));
    const P = c.TM.MinxinPressureActions, row = (region) => ({ id: 'mpa-' + region, regionName: region, className: '自耕农', true: 12, perceived: 60, severity: 'high', turn: G.turn, spawnedChannels: [] });
    assert.equal(c.TM.Actors.chargeOf(G, '延安府').name, hu.name); assert.equal(c.TM.Actors.chargeOf(G, '查无此地'), null);
    P._spawnMemorial(G, row('延安府')); assert.equal(G.memorials.filter((m) => m.sourceType === 'minxin_pressure').length, 0); assert.ok(G.actors.people[hu.id].inbox.some((x) => /^minxin:/.test(x.id) && /延安府·自耕农：民心实情12/.test(x.text)));
    P._spawnMemorial(G, row('查无此地')); assert.equal(G.memorials.filter((m) => m.sourceType === 'minxin_pressure').length, 1);
    await run(2); assert.match(asked(hu, /役政，册上的实数/).slice(-1)[0].user, /民情积着没办/);
    c.P.ai.key = ''; G.memorials = []; c.TM.Renli.spawnReportedChannels(G, c.P); assert.ok(G.memorials.length > 0, '没有模型的，照旧由程序写'); c.P.ai.key = 'smoke';
  });

  await test('开局候选的事、等着授官的进士，交给经手的人；只有本朝臣子的请求里有上奏疏这一样', async () => {
    G.actors.people = {}; G.actors.quota = []; G.turn = 2;
    G._candidateEvents = [{ type: 'memorial', presenter: '毕自严', title: '请定辽饷', payload: '辽饷岁缺百万' }, { type: 'memorial', presenter: me.name, title: '不算', payload: 'x' }]; G._kejuPendingAssignment = [{ name: '某甲', rank: 1 }];
    c.generateMemorials(); await run(2);
    assert.match(asked(bi, /请定辽饷/)[0].user, /辽饷岁缺百万/); assert.equal(G._candidateEvents[0]._fired, true); assert.ok(!G._candidateEvents[1]._fired);
    const quan = c.findOfficeByFunction('铨选'); if (quan && quan.holder) assert.ok(seen.some((r) => r.who === quan.holder && /某甲（第1名）/.test(r.user)));
    const ask = (x) => c.TM.ActorModel.request(G, x, { id: 't', items: [{ id: 'a', ref: 'a', kind: '例行', day: A.day(c), from: {}, title: '想想', text: '想想' }] }).user;
    assert.match(ask(bi), /"to":\["朱由检"\].*上奏疏/); assert.doesNotMatch(ask(A.who(c, '皇太极')), /上奏疏/);
  });

  console.log('\n[smoke-actor-memorials] ' + passed + ' 过' + (failures.length ? '，没过：' + failures.join('、') : ''));
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
