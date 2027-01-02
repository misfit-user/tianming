#!/usr/bin/env node
// scripts/smoke-referee-signs-people.js — 党派、阶层、君上、连带反应：裁判开着，程序不替谁拿主意，条件摆给裁判看（规划稿 0.7 第四批）
//
// 官方剧本真开局，摆好几样到了火候的事：一股人的头子死了、大臣下狱、一桩密谋走满了、一座城围到破、一个人压到崩、民情坏透、久悬的缺。
// 收尾真跑两期，再跑过回合前后那几步（党派阶层调度、民情上疏、廷议前后钩子），裁判关、开各一局：关着，老样子各自动手；开着，一样都不动。
// 天启再真过一回合：君上陷在敌营，监国、另立、归来、复位，都由裁判落。
// 用法：node smoke-referee-signs-people.js [剧本]；缺省天启
'use strict';
const assert = require('assert/strict'), vm = require('vm');
const T = require('./lib-referee-turn'), { settler } = require('./lib-referee-settle');
const scenario = process.argv[2] || '天启', settle = settler(scenario, 2);

const run0 = {};
let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + String(e && e.stack || e).slice(0, 2500)); }
}

function ripe(c) {
  const G = c.GM, me = G.chars.find((x) => x.isPlayer), court = G.chars.filter((x) => x.alive !== false && !x.isPlayer && x.faction === me.faction && x.officialTitle);
  const [a, b, jailed, friend, foe, worn] = court;
  vm.runInContext('Math.random=function(){return 1e-6;}', c); // 骰子掷到最小：凡是碰运气的都碰上
  const lead = (x) => { const d = G.chars.find((y) => y.name === x); if (d) { d.alive = false; d.deathTurn = G.turn; } return d; };
  const group = Object.values(G.influenceGroupState || {}).find((x) => x.leader && G.chars.some((y) => y.name === x.leader && y.alive !== false && !y.isPlayer && ![a, b, jailed, friend, foe, worn].includes(y)));
  c.__group = group; c.__dead = group && lead(group.leader);
  Object.assign(jailed, { _imprisoned: true, _imprisonedTurn: G.turn, loyalty: 60 });
  const tie = (x, y, v) => { G.affinityMap[[x.name, y.name].sort().join('|')] = v; }; tie(jailed, friend, 70); tie(jailed, foe, -70); friend.loyalty = foe.loyalty = 60; worn.stress = 99; worn.loyalty = 60;
  const kept = court.filter((x) => ![a, b, jailed, friend, foe, worn, c.__dead].includes(x))[0]; Object.assign(kept, { _imprisoned: true, _imprisonReacted: true, _imprisonedTurn: G.turn - 3, health: 60, loyalty: 60 });
  G.conv.push({ role: 'assistant', content: JSON.stringify({ char_updates: { [b.name]: { loyalty_delta: -7 } } }) }); b.loyalty = 60; // 从前别的模式留下的最后一份回答
  const lady = G.chars.find((x) => x.alive !== false && x.gender === '女' && x.faction === me.faction) || court.find((x) => ![a, b, jailed, friend, foe, worn, kept].includes(x));
  G.harem = Object.assign({ heirs: [] }, G.harem, { pregnancies: [{ motherName: lady.name, progressDays: 290 }], consorts: [{ name: a.name, rank: '贵人', favor: 5, ambition: 90, status: '安宁', age: 30, children: [] }] });
  Object.assign(c, { __kept: kept, __lady: lady, __stale: b });
  Object.assign(c, { __jailed: jailed, __friend: friend, __foe: foe, __worn: worn });
  c.P.schemeConfig = Object.assign({}, c.P.schemeConfig, { enabled: true });
  G._feudalSchemes = [{ id: 's1', schemer: a.name, target: b.name, typeName: '构陷', status: 'active', progress: 99, phase: { current: 1, total: 1 }, successRate: 90 }];
  c.P.battleConfig = Object.assign({}, c.P.battleConfig, { siegeConfig: { enabled: true } });
  G.activeSieges = [{ attackerArmy: '无此军', attackerFaction: '试军', targetCity: '试城', status: 'ongoing', progress: 0.99, garrison: 800, fortLevel: 1, garrisonSupply: 5, garrisonMorale: 60 }];
  G._contradictions = [{ title: '试矛盾', dimension: 'political', phase: 'latent', intensity: 95 }];
  (G.classes || []).forEach((x) => { x.satisfaction = 8; x.influence = 90; });
  Object.values(G.minxin.byRegion || {}).forEach((r) => { r.true = r.index = 12; });
  c.__n = { mem: (G.memorials || []).length, topic: (G._pendingTinyiTopics || []).length, parties: G.parties.length, letters: (G.letters || []).length, chars: G.chars.length };
}
async function around(c) { // 过回合前后那几步，收尾管线以外的
  c.__before = c.__stale.loyalty;
  const G = c.GM, run = (s) => vm.runInContext(s, c);
  run('TM.PartyClassActionScheduler.scheduleBeforeSubmit(GM,{turn:GM.turn,source:"试"})'); run('TM.ClassMinxinBridge.maintain(GM,{turn:GM.turn})'); run('TM.MinxinPressureActions.maintain(GM,{turn:GM.turn})');
  run('TM.MinxinCommitmentTracker.tick(GM,{turn:GM.turn})'); run('TM.MinxinResponsibilityChain.tick(GM,{turn:GM.turn})'); run('TM.Renli.endturnTick(GM,P)');
  const t = G.turn; G.turn = 12; run('TM.OfficeFallback.tick(GM,P)'); G.turn = t;
  run('_ty3_phase15_scanAndSpawnTopics && EndTurnHooks.execute && 0'); await run('EndTurnHooks.execute("before")'); await run('EndTurnHooks.execute("after")');
}
const seen = (r) => { const G = r.G, c = r.c, n = c.__n; return {
  奏疏: (G.memorials || []).filter((m) => /^renli-|minxin/i.test(m.id + (m.sourceSystem || ''))).length, 议题: (G._pendingTinyiTopics || []).length - n.topic, 新党: G.parties.length - n.parties,
  密谋了结: (G._turnSchemeResults || []).length, 城破: G.activeSieges.length ? 0 : 1, 矛盾爆发: G._contradictions.filter((x) => x.phase !== 'latent').length, 崩溃: c.__worn._breakdownTurn ? 1 : 0,
  牵连: c.__friend.stress > 0 && c.__jailed._imprisonReacted ? 1 : 0, 头子换了: c.__group && c.__group.leader !== c.__dead.name || c.__group && c.__group.status && c.__group.status !== 'active' ? 1 : 0,
  旧回答又落: c.__stale.loyalty < c.__before - 5 ? 1 : 0, 宫怨: G.harem.consorts.some((x) => x._grievanceLogged) ? 1 : 0, 足月撤了: G.harem.pregnancies.length ? 0 : 1,
  阶层动作: (G.class_actions || []).length + (G.party_actions || []).length }; };

(async () => {
  const off = await settle(false, ripe), on = await settle(true, ripe);
  await around(off.c); await around(on.c);
  await test('裁判关着：老样子，到了火候各自动手（不然下面就是白比）', async () => {
    const x = seen(off); ['议题', '密谋了结', '城破', '矛盾爆发', '崩溃', '牵连', '阶层动作', '旧回答又落', '宫怨', '足月撤了'].forEach((k) => assert(x[k] > 0, k + ' 没动：' + JSON.stringify(x)));
  });
  await test('裁判开着：同样的火候，一样都不动', async () => {
    const x = seen(on); Object.keys(x).forEach((k) => assert(!(x[k] > 0), k + ' 自己动了：' + JSON.stringify(x)));
    assert.equal(on.G.chars.length, on.c.__n.chars, '程序造了新人');
    assert(on.G.activeSieges[0].garrison < 800, '围城的损耗没照日子算');
  });
  await test('条件写成苗头，各在各的那一面', async () => {
    const F = (id) => on.c.TM.Referee.World.facet(on.G, id), c = on.c, court = F('facet-court'), all = [court, F('facet-military'), F('facet-local')].join('\n');
    const said = (re) => assert.match(all, new RegExp(re), '没有：' + re);
    said('密谋：.*构陷，走到 100 分'); said('试军围着试城：攻到 10 成'); said('试矛盾：烈度 \\d+'); said(c.__worn.name + '.*心里压到 \\d+');
    said(c.__jailed.name + '下狱：交好的 .*' + c.__friend.name); said('有隙的 .*' + c.__foe.name);
    if (c.__dead) said('领头的' + c.__dead.name + '已经不在');
    said(c.__kept.name + '关着，\\d+ 期了；身子 \\d+'); said(c.__lady.name + '有孕，已经足月'); said('失宠（宠爱 \\d+），心气却高');
    const rows = (all.match(/苗头·(?:围城|异心|牵动的人|党与人群|心里压得重的|矛盾|缺粮、逃亡|君上|在押的|宫中)\n[\s\S]*?(?=■|$)/g) || []).join('\n');
    assert.equal((rows.match(/.{0,60}(?:[A-Za-z]{3,}|undefined|NaN).{0,60}/) || [''])[0], '');
  });
  await test('新出头的人、有孕、生下来的孩子由裁判入册；同名的、带着官来的不收', async () => {
    let mother = '', father = '', fac = '';
    const put = (api, path, value) => [['edit', { edits: [{ path, op: 'push', value }], reason: '照实入册。', matter: api.order }]];
    const run = await T.turn((n, api) => {
      if (n <= 2) return put(api, 'chars', { name: '沈试之', gender: '男', age: 24, faction: fac, location: '京师', origin: '寒门', intelligence: 82, bio: '乡里荐其才。' });
      if (n === 3) return put(api, 'chars', { name: '沈试之', gender: '男', age: 30 });
      if (n === 4) return put(api, 'chars', { name: '沈又之', gender: '男', age: 30, officialTitle: '尚书' });
      if (n <= 6) return put(api, 'harem.pregnancies', { mother, progressDays: 120 });
      if (n === 7) return put(api, 'harem.pregnancies', { mother });
      return n === 8 ? put(api, 'chars', { name: '试皇子', gender: '男', age: 0, mother, father }) : null;
    }, { scenario, order: '照常听政。', before(c) {
      const G = c.GM, me = G.chars.find((x) => x.isPlayer), lady = G.chars.find((x) => x.alive !== false && !x.isPlayer && x.gender === '女' && x.faction === me.faction) || G.chars.find((x) => x.alive !== false && !x.isPlayer);
      father = me.name; fac = me.faction; mother = lady.name; G.harem = Object.assign({ heirs: [], pregnancies: [] }, G.harem);
    } });
    const said = T.results(run, 'edit').join('\n'), G = run.G, of = (n) => G.chars.filter((x) => x.name === n), man = of('沈试之'), kid = of('试皇子'), mom = of(mother)[0];
    assert.equal(man.length, 1, said); assert(man[0].id && man[0].faction === fac && man[0].intelligence === 82 && man[0].loyalty >= 0 && man[0].alive, JSON.stringify(man[0]));
    assert.match(said, /已有「沈试之」/); assert.match(said, /先入册，再用 office/); assert(!of('沈又之').length); assert.match(said, /已经记着有孕了/);
    assert.equal(kid.length, 1, said); assert(kid[0].motherId === mom.id && mom.childrenIds.includes(kid[0].id) && kid[0].faction === fac, JSON.stringify(kid[0])); assert.equal(G.harem.pregnancies.length, 0, '生了还记着有孕'); assert(G.harem.heirs.includes('试皇子'), JSON.stringify(G.harem.heirs));
    [man[0], kid[0]].forEach((x) => Object.keys(x).forEach((k) => assert(!(typeof x[k] === 'number' && !isFinite(x[k])), x.name + ' 的 ' + k + ' 不是数')));
  });
  if (scenario === '天启') await test('君上陷在敌营：程序不立新君，监国、另立、归来、复位都由裁判落', async () => {
    let heir = '', regent = '';
    const run = await T.turn((n, api) => {
      const on2 = (x) => Object.assign({ matter: api.order }, x), act = (x) => [['captiveCourt', on2(x)]];
      if (n <= 2) return act({ kind: '监国', who: regent, scene: '诸臣会于文华殿，议以首辅监国，急诏各镇勤王。' });
      if (n <= 4) return act({ kind: '另立', who: heir, scene: '群臣以国不可一日无君，奉信王即位，遥尊旧主。' });
      if (n <= 6) return [['person', on2({ who: run0.player, kind: '俘还', how: '放还', reason: '敌以其无用，送归关内' })]];
      if (n <= 8) return act({ kind: '复位', title: '信王', scene: '夜启南宫，旧主复御奉天殿，百官入贺。' });
      return n === 9 ? act({ kind: '监国', who: regent, scene: '再议监国之事，诸臣不知所对。' }) : null;
    }, { order: '照常听政。', before(c) {
      const G = c.GM, p = G.chars.find((x) => x.isPlayer); run0.player = p.name; run0.title = p.officialTitle || '';
      const ok = (x) => x.alive !== false && !x.isPlayer && x.faction === p.faction;
      heir = (G.chars.find((x) => x.name === '朱由检' && ok(x)) || G.chars.find(ok)).name; regent = G.chars.find((x) => ok(x) && x.officialTitle && x.name !== heir).name;
      Object.assign(p, { _captured: true, _capturedBy: '后金', _capturedLocation: '沈阳', _capturedTurn: G.turn - 9 });
      c.TM.CaptiveCourt.tick(G); assert(!G._rivalEmperor, '程序自己立了新君');
      assert.match(c.TM.Referee.World.facet(G, 'facet-court'), new RegExp('君上' + p.name + '陷在后金（沈阳），9 期了；没有监国；没有另立新君'));
    } });
    const said = T.results(run, 'captiveCourt').join('\n'), G = run.G, p = G.chars.find((x) => x.isPlayer);
    assert.match(said, new RegExp('监国：' + regent)); assert.match(said, new RegExp('另立：' + heir)); assert.match(said, /复位。夜启南宫/); assert.match(said, /既没有陷在敌营，朝中也没有两个主上/);
    assert(!p._captured, T.results(run, 'person').join('\n')); assert(!G._rivalEmperor && !G._regent); assert.equal(p.officialTitle || '', run0.title); assert.equal(G.chars.find((x) => x.name === heir).officialTitle, '信王');
  });
  console.log(pass + ' 过，' + fail + ' 不过');
  process.exit(fail ? 1 : 0);
})();

