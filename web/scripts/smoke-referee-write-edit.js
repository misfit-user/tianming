#!/usr/bin/env node
// scripts/smoke-referee-write-edit.js — 裁判的通用改账 edit（推演两分·推2b）
//
// 官方剧本真开局，真的引擎。原先裁判说「没有写法」的几样——税率、年例、俸额、军饷、募兵、币制——逐样改，断言世上真的变了、
// 引擎照新账测算也跟着变了；不该改的说得出缘由、世界原样；几处一起改的全成或全撤。末了真过一回合：改的留得住，年例照扣，令核照账认。
'use strict';
const assert = require('assert/strict');
const { open, desk, world, who } = require('./lib-referee-opening');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const edit = (d, ...edits) => d.call('edit', { edits, reason: '奉诏', again: '另一笔' });
const ok = (r) => { assert(r.ok && r.changed, r.text); return r.text; };
const all = (c) => world(c) + JSON.stringify([c.GM.fiscalConfig, c.GM.armies, c.GM.currency, c.GM.minxin, c.GM.huangwei, c.GM.vars]);
const no = (c, d, e, re) => { const was = all(c), r = edit(d, ...[].concat(e)); assert.equal(r.ok, false, r.text); assert.match(r.text, re); assert.equal(all(c), was, '没落却动了世界'); };
const at = (c, p) => { const f = c.TM.Referee.Paths.find(c.GM, p); assert(!f.error, f.error); return f.hits[0].value; };
const taxed = (c, name) => c.CascadeTax.previewRevenue({ game: c.GM }).regions.reduce((n, r) => n + r.taxes.filter((t) => t.name === name).reduce((a, t) => a + t.collected, 0), 0);
const near = (a, b, why) => assert(Math.abs(a - b) <= Math.abs(b) * 0.001 + 1, (why || '') + a + ' 该约等于 ' + b);

const only = process.argv[2];
(async () => {
  const c = await open('天启'), LIAO = 'fiscalConfig.customTaxes.辽饷加派';

  await test('搜得到：说「辽饷」「俸禄」「军饷」「宝钞」「年例」都指到改得动的地方，照着路径看得见现值', async () => {
    const P = c.TM.Referee.Paths, hit = (q, re) => { const r = P.search(c.GM, q, 8); assert(r.some((x) => re.test(x.at)), q + ' 搜到的是 ' + r.map((x) => x.at)); };
    hit('辽饷', /^fiscalConfig\.customTaxes/); hit('俸禄', /^fiscalConfig\.fixedExpense/); hit('军饷', /^armies/); hit('宝钞', /^currency/); hit('年例', /^(guoku|neitang)/); hit('蠲免', /^fiscalConfig\.taxPolicies/);
    const tools = c.TM.Referee.ReadTools.create().tools, look = (path) => tools.find((t) => t.name === 'inspect_path').handler({ path }, {});
    assert.match((await look(LIAO)).text, /"nominalRate":0\.009/);
    assert.match((await look('armies.没有这支军.soldiers')).reason, /armies 里没有「没有这支军」，有：/);
  });

  await test('先看后写：没看过的头一次不落，回执给现值；看过再写就落', async () => {
    const d = desk(c), tool = d.w.tools.find((t) => t.name === 'edit'), book = c.TM.Referee.seenBook(() => true);
    const ctx = (n) => ({ docket: d.docket, round: n, receiptId: 'x' + n, seen: book.bind('x' + n, n) }), input = { edits: [{ path: 'place.西安府.minxin', op: 'add', value: 2 }], reason: '赈济' }, was = at(c, 'place.西安府.minxin');
    const first = tool.handler(input, ctx(1));
    assert(!first.ok && /写前先看/.test(first.reason) && first.reason.includes('= ' + was), first.reason);
    assert.equal(at(c, 'place.西安府.minxin'), was);
    assert(tool.handler(input, ctx(2)).ok);
    assert.equal(at(c, 'place.西安府.minxin'), was + 2);
  });

  await test('加派、减派、罢税、立新税：引擎照新税率测算，收上来的跟着变', async () => {
    const d = desk(c), was = taxed(c, '辽饷加派'), land = taxed(c, '田赋折银（条编）'), rate = at(c, 'fiscalConfig.taxList.田赋折银（条编）.rate');
    assert(was > 0 && land > 0);
    assert.match(ok(edit(d, { path: LIAO + '.nominalRate', op: 'set', value: 0.018 })), /0\.009 → 0\.018[\s\S]*引擎照新账测算：税入·辽饷加派/);
    near(taxed(c, '辽饷加派'), was * 2);
    ok(edit(d, { path: 'fiscalConfig.taxList.田赋折银（条编）.rate', op: 'set', value: rate / 2 }));
    near(taxed(c, '田赋折银（条编）'), land / 2);
    ok(edit(d, { path: LIAO, op: 'remove' }));
    assert.equal(taxed(c, '辽饷加派'), 0);
    ok(edit(d, { path: 'fiscalConfig.taxList', op: 'push', value: { name: '矿税', base: 'arableLand', baseFactor: 1, rate: 0.001, storeAs: 'money', sourceTag: 'qita', annual: true } }));
    assert(taxed(c, '矿税') > 0);
    no(c, d, { path: 'fiscalConfig.taxList', op: 'push', value: { name: '酒税', rate: 0.1 } }, /还缺「base、/);
    no(c, d, { path: 'fiscalConfig.taxList.*.rate', op: 'set', value: -1 }, /没有负数/);
  });

  await test('蠲免一处一年：只那一处少收，满期自停', async () => {
    const d = desk(c), sum = () => c.CascadeTax.previewRevenue({ game: c.GM }).regions.filter((r) => JSON.stringify(r).includes('西安')).length, before = taxed(c, '田赋折银（条编）');
    ok(edit(d, { path: 'fiscalConfig.taxPolicies', op: 'push', value: '蠲免西安府田赋一年' }));
    const p = c.GM.fiscalConfig.taxPolicies.slice(-1)[0];
    assert.deepEqual([p.value, p.endDay - p.startDay], [0, 360]);
    assert(p.regionNames.includes('西安府') && taxed(c, '田赋折银（条编）') < before, String(sum()));
    no(c, d, { path: 'fiscalConfig.taxPolicies', op: 'push', value: '蠲免无此府田赋一年' }, /可识别的地区/);
  });

  await test('俸额、军饷：每回合支出的测算跟着变；改到不顶用的地方，回执说没有变化', async () => {
    const d = desk(c), pay = () => c.FixedExpense.preview(), was = pay();
    ok(edit(d, { path: 'fiscalConfig.fixedExpense.salaryAnnualOverride.money', op: 'set', value: at(c, 'fiscalConfig.fixedExpense.salaryAnnualOverride.money') / 2 }));
    near(pay().salary.money, was.salary.money / 2);
    const text = ok(edit(d, { path: 'armies.[faction=明朝廷].monthlyMoneyPayPerSoldier', op: 'add', value: 0.5 }));
    assert.match(text, /17 处/);
    assert(pay().army.money > was.army.money * 1.2, was.army.money + ' → ' + pay().army.money);
    assert.match(ok(edit(d, { path: 'fiscalConfig.fixedExpense.salaryMonthlyPerRank.正一品', op: 'add', value: 10 })), /都没有变化/);
  });

  await test('募兵、裁兵、建军：兵额真的变，募兵照扣银和军械；全裁就是撤了这支军', async () => {
    const d = desk(c), ARMY = 'armies.关宁军主力.soldiers', n = at(c, ARMY), silver = c.GM.guoku.money, arms = c.GM.guoku.armory.兵刃.stock;
    assert.match(ok(edit(d, { path: ARMY, op: 'add', value: 3000 })), /连带：国库银/);
    assert.equal(at(c, ARMY), n + 3000);
    assert(c.GM.guoku.money < silver && c.GM.guoku.armory.兵刃.stock < arms, '募兵没扣银、没领械');
    ok(edit(d, { path: ARMY, op: 'add', value: -5000 }));
    assert.equal(at(c, ARMY), n - 2000);
    ok(edit(d, { path: 'armies', op: 'push', value: { name: '天雄军', soldiers: 5000, faction: '明朝廷', garrison: '大名府', armyType: '步军' } }));
    assert.deepEqual([at(c, 'armies.天雄军').soldiers, at(c, 'armies.天雄军').faction], [5000, '明朝廷']);
    ok(edit(d, { path: 'armies.天雄军.soldiers', op: 'set', value: 0 }));
    no(c, d, { path: ARMY, op: 'add', value: -9e6 }, /没有负数/);
    no(c, d, { path: 'armies.关宁军主力', op: 'remove' }, /soldiers 设成 0/);
    const foe = c.GM.armies.find((a) => a.faction === '后金'), had = foe.soldiers;
    ok(edit(d, { path: 'armies.' + foe.name + '.soldiers', op: 'add', value: 1000 }));
    assert.equal(foe.soldiers === had + 1000 || at(c, 'armies.' + foe.name + '.soldiers') === had + 1000, true, '别的方募兵没落');
  });

  await test('年例：立、改、停；币制：成色、停用、发钞', async () => {
    const d = desk(c), LIST = 'guoku.extraExpense';
    ok(edit(d, { path: LIST, op: 'push', value: { name: '察哈尔岁赏', amount: 80000 } }));
    assert.deepEqual([at(c, LIST + '.察哈尔岁赏').recurring, at(c, LIST + '.察哈尔岁赏').amount], [true, 80000]);
    no(c, d, { path: LIST, op: 'push', value: { name: '察哈尔岁赏', amount: 1 } }, /已有同名/);
    ok(edit(d, { path: LIST + '.察哈尔岁赏.amount', op: 'set', value: 60000 }));
    ok(edit(d, { path: LIST + '.察哈尔岁赏', op: 'remove' }));
    assert(!c.GM.guoku.extraExpense.some((e) => e.name === '察哈尔岁赏' && e.recurring && !e.stopped), JSON.stringify(c.GM.guoku.extraExpense));
    ok(edit(d, { path: 'currency.coins.copper.purity', op: 'set', value: 0.6 }));
    assert.equal(c.GM.currency.coins.copper.purity, 0.6);
    ok(edit(d, { path: 'currency.paper.issuances', op: 'push', value: { name: '通行宝钞', amount: 1000000 } }));
    assert.equal(c.GM.currency.paper.issuances.slice(-1)[0].currentCirculation, 1000000);
    assert.equal(c.GM.currency.paper.activeIssuances.length, 1);
  });

  await test('民心、皇威、国库、内帑都改得动：几处镜像一起变，国库折成收支簿上的一笔', async () => {
    const d = desk(c), G = c.GM, mx = G.minxin.trueIndex, hw = G.huangwei.index, bank = G.guoku.money, eb = G.evtLog.length;
    ok(edit(d, { path: '民心.trueIndex', op: 'add', value: 3 }, { path: '皇威.index', op: 'add', value: 2 }));
    near(G.minxin.trueIndex, mx + 3); assert.equal(G.huangwei.index, hw + 2);
    ok(edit(d, { path: '国库.money', op: 'add', value: -5000 }));
    assert.deepEqual([G.guoku.money, G.guoku.balance, G.guoku.ledgers.money.stock], [bank - 5000, bank - 5000, bank - 5000]);
    assert(G.evtLog.slice(eb).some((e) => e.type === '财政'));
    no(c, d, { path: '国库.money', op: 'set', value: -1 }, /没有负数|不够减/);
  });

  await test('设官、裁官：新座位能任人，裁掉的座位上的人一并离任', async () => {
    const d = desk(c), POS = 'officeTree.户部.positions';
    ok(edit(d, { path: POS, op: 'push', value: { name: '督饷侍郎', rank: '正三品', establishedCount: 1, salary: 35 } }));
    assert.deepEqual([at(c, POS + '.督饷侍郎').salary, at(c, POS + '.督饷侍郎').vacancyCount], [35, 1]);
    ok(d.call('office', { kind: '任命', who: '韩爌', post: '督饷侍郎' }));
    assert.equal(at(c, POS + '.督饷侍郎').holder, '韩爌');
    ok(edit(d, { path: POS + '.督饷侍郎', op: 'remove' }));
    assert(!JSON.stringify(c.GM.officeTree).includes('督饷侍郎'));
    assert(![...c.TM.Referee.Office.seatsOf(c.GM, who(c, '韩爌'))].some((s) => s.includes('督饷')));
    ok(edit(d, { path: 'officeTree', op: 'push', value: { name: '督饷部院', positions: [{ name: '督饷大臣', rank: '正二品' }] } }));
    assert.equal(at(c, 'officeTree.督饷部院.positions.督饷大臣').establishedCount, 1);
  });

  await test('一批一起改：全成或全撤，后一处不成，前头的也退回', async () => {
    const d = desk(c), P = 'place.*.minxin', nodes = c.TM.Referee.Paths.find(c.GM, P).hits.length;
    assert(nodes > 100);
    assert.match(ok(edit(d, { path: P, op: 'add', value: 1 })), new RegExp(nodes + ' 处'));
    no(c, d, [{ path: 'huangwei.index', op: 'add', value: 1 }, { path: 'guoku.extraExpense', op: 'push', value: { name: '无数目' } }], /几处都撤回了.*年例写成/);
    const adjust = c.adjustCharacterLoyalty; // 落账代码少动了，读回来核不上：整笔撤
    c.adjustCharacterLoyalty = () => ({ ok: true });
    no(c, d, [{ path: 'huangwei.index', op: 'add', value: 1 }, { path: 'chars.韩爌.loyalty', op: 'add', value: 2 }], /该是 .*落下的是/);
    c.adjustCharacterLoyalty = adjust;
    ok(edit(d, { path: 'chars.韩爌.loyalty', op: 'add', value: 2 }));
  });

  await test('改不了的各有缘由，世界原样：时辰、编号、旧史、算出来的数、牵动一串的事、同类没有的字段、写错的类型和范围、代码', async () => {
    const d = desk(c), A = 'armies.关宁军主力';
    no(c, d, { path: 'turn', op: 'set', value: 9 }, /不能改：时辰/);
    no(c, d, { path: A + '.id', op: 'set', value: 'x' }, /编号/);
    no(c, d, { path: 'shijiHistory', op: 'push', value: { html: 'x' } }, /不改旧史/);
    no(c, d, { path: 'population.national.mouths', op: 'set', value: 1 }, /各地加总.*populationDetail/);
    no(c, d, { path: 'guoku.annualIncome', op: 'set', value: 1 }, /预算/);
    no(c, d, { path: 'chars.韩爌.alive', op: 'set', value: false }, /用 death/);
    no(c, d, { path: 'chars.韩爌.officialTitle', op: 'set', value: '首辅' }, /用 office/);
    no(c, d, { path: A + '.commander', op: 'set', value: '韩爌' }, /用 army/);
    no(c, d, { path: 'facs.后金.leader', op: 'set', value: '韩爌' }, /用 succession/);
    no(c, d, { path: A + '.magicPower', op: 'set', value: 1 }, /同类里谁都没有/);
    no(c, d, { path: A + '.morale', op: 'set', value: 180 }, /0～100/);
    no(c, d, { path: A + '.morale', op: 'set', value: '高' }, /原来是数/);
    no(c, d, { path: 'chars.韩爌.appearance', op: 'set', value: '(()=>1)()' }, /代码|谁都没有/);
    no(c, d, { path: 'officeTree', op: 'set', value: [] }, /不整本换/);
    no(c, d, { path: 'armies.*', op: 'remove' }, /不删|删不用/);
    const same = edit(d, { path: A + '.morale', op: 'set', value: at(c, A + '.morale') });
    assert(same.ok && !same.changed && /没有改动/.test(same.text));
  });

  await test('令核：加派、募兵、岁赏、铸钱、设官的令，账上没动不许报已办；动了才认', async () => {
    const f = (x) => c.TM.Referee.Claims.changes(c.GM, x).map((y) => y.kind).join();
    assert.equal(f('辽饷加派减半征收；关宁军增募三千人为一军；每年给察哈尔赏银八万两；改铸当十大钱'), 'tax,army,yearly,coin');
    assert.equal(f('蠲免陕西田赋一年'), 'tax'); assert.equal(f('增百官俸禄三成'), 'pay'); assert.equal(f('增设税务司'), 'office');
    ['发内帑银十万两赈济陕西', '催解辽饷', '着户部议加派之事', '不得加派', '罢魏忠贤', '命孙承宗督师蓟辽', '整饬军纪，严查空饷', '减膳撤乐'].forEach((x) => assert.equal(f(x), '', x));
    const d = desk(c, ['辽饷加派减半征收']), shut = d.close('辽饷加派业已减半，各省照行。', '已办');
    assert(!shut.ok && /诏令要的「辽饷加派减半征收」还没落账.*edit/.test(shut.said), shut.said);
    ok(edit(d, { path: 'fiscalConfig.taxList.田赋折银（条编）.rate', op: 'add', value: -0.001 }));
    assert(d.close('辽饷加派业已减半，各省照行。', '已办').ok);
  });

  await test('真过一回合：减派、年例、募兵、立官都留得住，年例按日扣，军饷按新兵额发，史记写着原来和现在', async () => {
    const act = (n, api) => {
      const jobs = [['辽饷加派', '辽饷加派减半。', { path: LIAO + '.nominalRate', op: 'set', value: 0.0045 }], ['关宁军', '关宁军募足三千人。', { path: 'armies.关宁军主力.soldiers', op: 'add', value: 3000 }],
        ['察哈尔', '察哈尔岁赏立为年例。', { path: 'guoku.extraExpense', op: 'push', value: { name: '察哈尔岁赏', amount: 360000 } }], ['户部增设', '户部设督饷侍郎。', { path: 'officeTree.户部.positions', op: 'push', value: { name: '督饷侍郎', rank: '正三品' } }]];
      if (n > 3) return null;
      return jobs.map((j) => (n === 3 ? ['closeMatter', { matter: api.of(j[0]), account: j[1], result: '已办' }] : ['edit', { edits: [j[2]], reason: '奉诏', matter: api.of(j[0]) }]));
    };
    const r = await T.turn(act, { order: '辽饷加派减半征收；关宁军增募三千人；每年给察哈尔赏银三十六万两；户部增设督饷侍郎。', looks: [['search_world', { mode: 'search', query: '辽饷' }]] });
    const said = T.results(r, 'edit'), G = r.G, find = (p) => r.c.TM.Referee.Paths.find(G, p);
    assert.match(said[0], /写前先看/); assert(said.some((t) => /0\.009 → 0\.0045/.test(t)));
    T.results(r, 'closeMatter').slice(0, 4).forEach((t) => assert.match(t, /已结/));
    assert.equal(find(LIAO + '.nominalRate').hits[0].value, 0.0045);
    assert(find('armies.关宁军主力.soldiers').hits[0].value > 80000, '募的兵过了回合没了');
    assert(!find('officeTree.户部.positions.督饷侍郎').error);
    const y = G.guoku.extraExpense.find((e) => e.name === '察哈尔岁赏');
    assert(y && y.recurring, '年例过了回合没了');
    const sinks = G.guoku.ledgers.money.sinks, days = G.daysPerTurn || r.c.P.time.daysPerTurn || 30;
    near(y.lastSettlementAmount, 360000 * days / 360, '年例这回合该付的：');
    assert((sinks.其他 || 0) + (sinks.其他_欠 || 0) >= y.lastSettlementAmount, '年例没进国库支出：' + JSON.stringify(sinks));
    assert.match(r.text, /辽饷加派·税率由 0\.009 改为 0\.0045/);
    assert.match(r.text, /关宁军主力·兵额由 80000 改为 83000/);
    assert.match(r.text, /新立「察哈尔岁赏」，每年 360000/);
  });

  console.log('\nsmoke-referee-write-edit: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
