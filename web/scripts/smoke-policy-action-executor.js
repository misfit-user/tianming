#!/usr/bin/env node
// scripts/smoke-policy-action-executor.js：政策动作只认字段，不认句子（规划稿第〇章）
//
// 官方剧本真开局。结构化的动作照字段落到真的账上，缺字段、对不上名字就说缺什么；
// 同样的话写成诏令、书信、朝议、朱批，世界一项不动，只记一道令。
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');
const LOG = new Set(['_edictTracker', '_pendingMemorials', 'letters', 'evtLog', 'jishiRecords', '_currencyPolicyActions', '_populationPolicyActions', '_centralLocalPolicyActions', '_envPolicyActions']);
(async () => {
  let fails = 0;
  const test = async (name, fn) => { try { await fn(); console.log('PASS ' + name); } catch (e) { fails++; console.error('FAIL ' + name + '\n' + (e && e.stack || e)); } };
  const c = await T.start(process.argv[2] || '天启'), G = c.GM, EP = c.EdictParser;
  c.P.conf.refereeModeEnabled = false;
  await c._endTurn_updateSystems(1, ''); // 地方的账结过一回合才有
  const act = (field, raw) => EP.tryExecute('', Object.assign({}, raw), { field, raw });
  const yes = (field, raw) => { const r = act(field, raw); assert.equal(r.ok, true, field + ' ' + JSON.stringify(raw) + ' → ' + r.reason); return r; };
  const no = (field, raw, why) => { const r = act(field, raw); assert.equal(r.ok, false, JSON.stringify(raw)); assert.match(r.reason, why); };
  const world = () => { const seen = new WeakSet(); return JSON.stringify(Object.fromEntries(Object.entries(G).filter(([k]) => !LOG.has(k))), (k, v) => { if (v && typeof v === 'object') { if (seen.has(v)) return undefined; seen.add(v); } return v; }); };
  const place = c.TM.Referee.Paths.places(G).map((p) => p.node).find((n) => n && G.fiscal.regions[n.id] && G.fiscal.regions[n.id].ledgers);

  await test('央地：拨银立调拨单、扣真银子，强征、巡按、起运存留各落各的账', () => {
    const had = G.guoku.money, orders = (G.transferOrders || []).length, rf = G.fiscal.regions[place.id];
    yes('central_local_actions', { action: 'transfer_to_region', region: place.name, amount: 5000, purpose: 'disaster_relief' });
    assert.equal(had - G.guoku.money, 5000); assert.equal(G.transferOrders.length, orders + 1); assert.equal(G.transferOrders[orders].toRegion, place.id);
    yes('central_local_actions', { action: 'dispatch_censor', regionId: place.id });
    yes('central_local_actions', { action: 'set_region_allocation', region: place.name, qiyunRatio: 0.7 });
    assert.deepEqual(JSON.parse(JSON.stringify(rf.allocation.perTax.salt)), { qiyun: 0.7, cunliu: 1 - 0.7 });
    no('central_local_actions', { action: 'transfer_to_region', region: place.name }, /amount/);
    no('central_local_actions', { action: 'transfer_to_region', amount: 5000 }, /region/);
    no('central_local_actions', { action: 'transfer_to_region', region: '乌有府', amount: 5000 }, /没有「乌有府」/);
    no('central_local_actions', { action: '下拨', region: place.name, amount: 5000 }, /不认得动作「下拨」，写 transfer_to_region/);
  });
  await test('币制：发钞写明多少才发，废钞要对得上名字，减铸只认有的钱', () => {
    const paper = G.currency.paper.issuances, n = paper.length;
    no('currency_adjustments', { action: 'issue_paper', paperName: '新钞' }, /amount/);
    yes('currency_adjustments', { action: 'issue_paper', paperName: '新钞', amount: 300000, reserveRatio: 0.5 });
    assert.equal(paper.length, n + 1); assert.equal(paper[n].originalAmount, 300000);
    no('currency_adjustments', { action: 'abolish_paper', paperName: '旧钞' }, /没有这种/);
    yes('currency_adjustments', { action: 'abolish_paper', paperName: '新钞' }); assert.equal(paper[n].state, 'abolish');
    const was = G.currency.coins.copper.debasementLevel;
    yes('currency_adjustments', { action: 'debase_coin', coinType: 'copper', level: 0.05 }); assert(G.currency.coins.copper.debasementLevel > was);
    no('currency_adjustments', { action: 'debase_coin', coinType: '玉' }, /coinType/);
    yes('currency_adjustments', { action: 'ban_private_mint' });
  });
  await test('户口、环境：照动作名办，地方不写就是天下', () => {
    G.population.hiddenCount = 1000;
    yes('population_adjustments', { action: 'purge_hidden' }); assert.equal(G.population.hiddenCount, 500);
    yes('population_adjustments', { action: 'recount' }); yes('population_adjustments', { action: 'baojia_setup' });
    const money = G.guoku.money;
    yes('environment_actions', { action: 'dredge' }); assert(G.guoku.money < money);
    assert(G.environment.activePolicies.some((p) => p.id === 'yi_he_shui'));
    no('environment_actions', { action: '治河' }, /不认得动作/);
  });
  await test('同样的话只写成字：诏令、旨、朝议、朱批都不动世界，只记一道令', () => {
    const was = world(), text = '下拨' + place.name + '银5000两赈济水灾；蠲免' + place.name + '田赋一年；发行宝钞一百万贯；设立文书司，正五品；清丈田亩，兴修水利。';
    for (const ctx of [undefined, {}, { source: 'changchao' }, { typeOverride: 'currency_reform' }]) assert.equal(EP.tryExecute(text, { amount: 5000 }, ctx).ok, false);
    G._edictTracker = (G._edictTracker || []).concat({ id: 'e-letter', letterId: 'l-1', content: text, status: 'pending_delivery', turn: G.turn });
    c._ltMarkFormalDelivered({ id: 'l-1', letterType: 'formal_edict', content: text });
    const sent = G._edictTracker.find((e) => e.id === 'e-letter'); assert.deepEqual([sent.status, sent.deliveredTurn], ['delivered', G.turn]);
    G._pendingMemorials = [{ id: 'm-1', drafter: '户部尚书', subject: text, status: 'drafted', turn: G.turn }];
    const rows = G._edictTracker.length;
    assert(EP.processImperialAssent('m-1', 'approve').ok); assert.equal(G._edictTracker.length, rows + 1); assert.equal(G._edictTracker[rows].content, '准户部尚书所奏：' + text);
    const now = JSON.parse(world()), then = JSON.parse(was);
    for (const k of new Set(Object.keys(now).concat(Object.keys(then)))) assert.equal(JSON.stringify(now[k]) === JSON.stringify(then[k]), true, '这一项变了：' + k);
  });
  await test('诏书、批答、正文里写开科，不替人开考；真开恩科、武举照旧从国库支钱', async () => {
    assert.equal(['_kjG2ScanCtxInputEdictsForEnke', '_kjG3ScanCtxInputEdictsForWuju', '_kjG5ScanCtxInputEdictsForTongzi', '_kjpHScanCtxInputEdictsForSchool'].filter((k) => k in c).length, 0);
    c.P.conf.useNewKejuG2 = c.P.conf.useNewKejuG3 = true; G.keju = Object.assign(G.keju || {}, { preparingExam: true }); // 旧档停在「筹办中」
    const said = '开恩科，开武举，举童子科，复立书院。今科放榜，科举大典完成，考生入场。', was = JSON.stringify([c.P.keju, G._specialExams, G._enkeHistory, G._wujuHistory, G._tongziHistory]);
    const post = c.TM.Endturn.PipelineSteps.list.find((s) => s.name === 'post-ai-edict');
    await post.fn({ input: { edicts: { political: said }, edictActions: {} }, results: { aiResult: { shizhengji: said, zhengwen: said, shilu: said } }, meta: {} });
    await c._endTurn_updateSystems(1, said);
    assert.equal(JSON.stringify([c.P.keju, G._specialExams, G._enkeHistory, G._wujuHistory, G._tongziHistory]), was); assert.equal(G.keju.preparingExam, false);
    for (const fn of ['_kjG2ApplyEnkeLifecycleCost', '_kjG3ApplyWujuLifecycleCost']) { const money = G.guoku.money; c[fn]({}); assert(G.guoku.money < money, fn + ' 没从国库支钱'); }
  });
  await test('动态机构一回合只结一次：旧的第二个入口没了', () => { assert.equal(typeof c.PhaseC, 'undefined'); assert.equal(typeof EP.tick, 'function'); });
  console.log('\nsmoke-policy-action-executor: ' + (fails ? fails + ' failed' : '全过'));
  process.exit(fails ? 1 : 0);
})();
