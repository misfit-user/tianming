#!/usr/bin/env node
// scripts/smoke-actor-powers.js — 势力与军：约书由收到的那位自己答，党争由党魁自己动，军里出了事主将自己管（推演两分·演5c）
//
// 官方剧本真开局，钟照真的走；请求、解析、行动单、外交那本账、党派那一支都是游戏自己的，只有接口那头的回答是夹具。
// 运行：node web/scripts/smoke-actor-powers.js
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
  const c = await A.open('天启'), G = c.GM, me = A.player(c), who = (n) => A.who(c, n), taiji = who('皇太极'), wei = who('魏忠贤'), cui = who('崔呈秀');
  let say = {};
  const seen = A.model(c, (name, row, n) => A.block(name, say[name] ? say[name](row, n) : {}));
  c.P.conf.actorFloors = { 奏疏: 0, 文事: 0, 来信: 0, 求见: 0 }; c.TM.Actors.LIMITS.turnDays = 9999;
  const run = (n) => A.go(c, n, { call: null }), asked = (ch, re) => seen.filter((r) => r.who === ch.name && re.test(r.user)), D = c.TM.FactionDiplomacy, pol = c.TM.PoliticalActions;
  const fac = (n) => G.facs.find((f) => f.name === n), jin = fac('后金'), han = fac('朝鲜'), lead = pol.principals(han)[0], king = lead.actor;
  const offer = (terms) => { const r = D.recordProposals(han, [{ toFactionId: jin.id, type: 'deal', terms, actingPositionId: lead.assignment.pos.id }], G.turn, { binding: pol.bind(han, king.id, { actingPositionId: lead.assignment.pos.id }) }); assert.equal(r.recorded, 1, JSON.stringify(r)); return r.results[0].proposalId; };
  const arrive = async () => { const t = G.turn; while (G.turn === t) await run(5); }, pact = (id) => D.get(id), rows = () => G.acts.rows.filter((r) => r.kind === '批' && /^pact:/.test(r.on || ''));
  const free = () => { G.actors.quota = []; };

  await test('约书送到有权答复的那位手上：允了两边签字成约，规矩要几个人议的，挨个送到各人手上；不允退回；改约写明改成怎样；不在他手上的答不了', async () => {
    say = { 皇太极: (row) => ({ acts: /递来约书/.test(row.user) ? [{ kind: '批', on: '件1', verdict: /递来约书（[^）]*）：\n[^\n]*互市/.test(row.user) ? '允' : '不允', text: '依议。' }] : [] }) };
    const one = offer('义州互市，各守边界'); await run(1); assert.equal(asked(taiji, /递来约书/).length, 0, '使者还在路上'); await arrive(); await run(3);
    assert.match(asked(taiji, /递来约书/)[0].user, /朝鲜递来约书（交易）：\n义州互市，各守边界\n期限：36个月/); assert.match(asked(taiji, /递来约书/)[0].user, /"verdict":"允、不允、改约、缓议之一"/);
    assert.equal(rows()[0].receipt.did[0].what, '答复了约书：允'); assert.notEqual(pact(one).status, 'accepted', '只签了一边'); const council = pol.principals(han).map((x) => x.actor).filter((ch) => ch !== king);
    [king].concat(council).forEach((ch) => { say[ch.name] = (row) => ({ acts: /递来约书/.test(row.user) ? [{ kind: '批', on: '件1', verdict: '允', text: '谨如约。' }] : [] }); });
    await arrive(); await run(3); assert.match(asked(king, /递来约书/)[0].user, /后金递来约书（交易，对方已签字）/); assert.equal(council.filter((ch) => asked(ch, /递来约书/).length).length, 1, '备边司要两个人点头'); assert.equal(pact(one).status, 'accepted'); assert.ok(G.treaties.some((t) => t.proposalId === one && t.active)); assert.equal(rows()[2].receipt.did[0].what, '两边都签了，约成');
    free(); const two = offer('请后金岁输人参'); await arrive(); await run(3); assert.equal(pact(two).status, 'rejected'); assert.ok(!G.treaties.some((t) => t.proposalId === two));
    const three = offer('请还被掳人口'); await arrive(); say = {}; await run(1); const put = (x) => c.TM.Acts.submit(G, Object.assign({ who: taiji, kind: '批', on: 'pact:' + three }, x));
    assert.match(put({ verdict: '改约' }).whyNot, /写明改成怎样/); assert.match(put({ verdict: '准' }).whyNot, /允、不允/); assert.match(c.TM.Acts.submit(G, { who: wei, kind: '批', on: 'pact:' + three, verdict: '允' }).whyNot, /不在他手上/);
    assert.equal(put({ verdict: '改约', text: '许还老弱，丁壮不还' }).ok, true); assert.equal(pact(three).version, 2); assert.equal(pact(three).terms, '许还老弱，丁壮不还'); assert.match(put({ verdict: '允' }).whyNot, /不在他手上|已经了结/, '该等对方答了');
    assert.match(c.TM.OwnRecord.text(G, taiji, { said: 12 }), /答复约书：改约/);
  });

  await test('党争：党魁拿到党里眼下的光景自己动，程序不再替各党拿主意、改声势；没有党魁的那一党不动；关着时照旧', async () => {
    const calls = [], was = c.callAI, nums = () => JSON.stringify(G.parties.map((p) => [p.name, p.influence, p.cohesion, p.currentAgenda])), before = nums();
    c.callAI = async (q) => { calls.push(q); return JSON.stringify({ parties: [{ name: '东林党', actions: [{ type: 'propaganda', influenceDelta: 6 }] }] }); };
    G.parties.find((p) => p.name === '阉党')._identity = { creed: '拱卫内廷', redlines: '司礼监不可失' }; seen.length = 0; free(); G._partyInferTurn = null;
    const got = await c.TM.PartyInference.tickInference(G); assert.ok(!calls.some((q) => /决断本回合作为/.test(q))); assert.equal(nums(), before); assert.equal(got.handed, G.parties.filter((p) => c.TM.Acts.person(G, p.leader)).length); assert.ok(got.handed < G.parties.length);
    say = { 魏忠贤: () => ({ acts: [{ kind: '自由', title: '授意台谏攻韩爌', text: '着崔呈秀联络台谏，合疏攻韩爌。', with: [cui.name] }] }) }; await run(3);
    assert.match(asked(wei, /你是阉党之首/)[0].user, /（例行）你是阉党之首/); assert.match(asked(wei, /你是阉党之首/)[0].user, /声势 92[^]*不能退的是：司礼监不可失/); assert.match(Array.from(c.TM.Matters.inspect(G, {}).candidates, (x) => JSON.stringify(x)).join(), /授意台谏攻韩爌/);
    c.P.conf.actorsEnabled = false; G._partyInferTurn = null; await c.TM.PartyInference.tickInference(G); c.P.conf.actorsEnabled = true; c.callAI = was; assert.ok(calls.some((q) => /决断本回合作为/.test(q))); assert.notEqual(nums(), before);
  });

  await test('主将：军里新欠了饷、断了粮、要哗变，当日知道；老毛病不反复叫，写在他那支军后头', async () => {
    say = {}; seen.length = 0; free(); const army = G.armies.find((a) => a.commander === cui.name); Object.assign(army, { payArrearsMonths: 0, supply: 80, morale: 60, mutinyRisk: 0 }); await run(1);
    assert.equal(asked(cui, /不安稳/).length, 0); Object.assign(army, { payArrearsMonths: 3, supply: 20 }); await run(2);
    const q = asked(cui, /不安稳/); assert.equal(q.length, 1); assert.match(q[0].user, new RegExp(army.name + '（' + army.soldiers + '人[^）]*）已欠饷3个月，粮草只剩2成。')); assert.match(q[0].user, /欠饷 3 个月，粮草 20/);
    free(); await run(6); assert.equal(asked(cui, /不安稳/).length, 1, '还是那些毛病，不再叫'); army.mutinyRisk = 75; await run(2); assert.match(asked(cui, /不安稳/)[1].user, /哗变的险情有75分/);
  });

  await test('一方之主的请求里有遣使、宣战这些，臣子没有；国书照路程到，那边的主自己答', async () => {
    const ask = (ch) => c.TM.ActorModel.request(G, ch, { id: 'x', items: [{ id: 'i', ref: 'r', kind: '例行', day: 0, from: {}, title: '想一想', text: '没事' }] });
    assert.match(ask(taiji).user, /"sub":"国书"/); assert.ok(!/"sub":"国书"/.test(ask(cui).user)); assert.match(ask(cui).system, /量力而行/);
    free(); seen.length = 0; say = { 皇太极: () => ({ acts: [{ kind: '文', sub: '国书', title: '致朝鲜国王书', to: [king.name], text: '两国接壤，当约为兄弟之国。' }] }) };
    assert.equal(c.TM.Actors.hand(G, taiji, { id: 'test:1', title: '诸贝勒议和战', text: '议定先和朝鲜。' }), true); await run(3);
    const l = G.letters.find((x) => x.from === taiji.name && x.to === king.name); assert.ok(l && l._deliveryDay > l._sentDay); await run(Math.ceil(l._deliveryDay - A.day(c)) + 2); assert.ok(asked(king, /约为兄弟之国/).length, '国书到了，朝鲜国王自己拿主意');
  });

  console.log('\nsmoke-actor-powers: ' + passed + ' passed, ' + failures.length + ' failed');
  process.exit(failures.length ? 1 : 0);
})();
