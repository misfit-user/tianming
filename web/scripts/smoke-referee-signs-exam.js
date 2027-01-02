#!/usr/bin/env node
// scripts/smoke-referee-signs-exam.js — 科举收尾那一串：裁判开着，程序不替谁开科、不掷骰子定人成败，条件摆给裁判看，开科停办由他落（规划稿 0.7 第五批）
//
// 官方剧本真开局，摆好到了火候的事：座主故去、同年满堂、武进士在营、童子科出身的、书院、推开中的改制、君上改元。
// 裁判关着，把收尾里那几步各跑一遍，都动手（不然下面就是白比）；开着真过一回合，一样都不动，条件在苗头里。
// 再真过一回合：开正科、重开、恩科、停办，考程由日子走。
// 用法：node smoke-referee-signs-exam.js [剧本]；缺省天启
'use strict';
const assert = require('assert/strict'), vm = require('vm');
const T = require('./lib-referee-turn');
const scenario = process.argv[2] || '天启';

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + String(e && e.stack || e).slice(0, 2500)); }
}

/** 摆好火候 */
function ripe(c) {
  const G = c.GM, P = c.P, me = G.chars.find((x) => x.isPlayer), ours = G.chars.filter((x) => x.alive !== false && !x.isPlayer && x.faction === me.faction && x.officialTitle);
  const [mentor, ...rest] = ours, pupils = rest.slice(0, 7), soldier = rest[8], child = rest[9];
  vm.runInContext('Math.random=function(){return 1e-6;}', c); // 骰子掷到最小：凡是碰运气的都碰上
  Object.assign(P.conf, { useNewKejuD1: true, useNewKejuD2: true, useNewKejuG2: true, useNewKejuG3: true, useNewKejuG5: true, useNewKejuH: true, useNewKejuL7: true, useNewKejuL8: true });
  Object.assign(P.keju, { enabled: true, currentExam: null, currentEnke: null, _pendingAutoOpen: null, lastExamDate: { year: G.year - 3, month: 2 } });
  mentor.alive = false; mentor.deathTurn = G.turn;
  const d = (x) => ({ name: x.name, cohortYear: G.year - 6, strength: 95, baseStrength: 95, lastInteractionYear: G.year, establishedYear: G.year - 6 });
  G._discipleGraph = { byMentor: { [mentor.name]: { disciples: pupils.map(d) } }, byCohort: { [G.year - 6]: { members: pupils.map((x) => x.name) } },
    byDisciple: Object.fromEntries(pupils.map((x) => [x.name, Object.assign(d(x), { mentor: mentor.name })])) };
  pupils.forEach((x) => { x.discipleOf = mentor.name; });
  Object.assign(soldier, { _origin: 'wuju', _assignedDepot: '试镇' });
  Object.assign(child, { _origin: 'tongzi', _tongziArchetype: 'early_genius_died', birthYear: G.year - 12, resources: Object.assign({}, child.resources, { health: 20 }) });
  G._wujuParty = Object.assign({ name: '武勋', members: [], prestige: 10 }, G._wujuParty);
  G.vars = G.vars || {}; G.vars['边事'] = { value: 90 };
  G._lastReignChangeYear = G.year;
  G._schoolNetwork = { academies: [{ name: '试院', founder: '', foundedYear: G.year - 20, lifecycle: 'flourishing', influence: 60, prestige: 60, learning: '理学', events: [] }], shanzhangByAcademy: {}, tier: 'active' };
  G._kejuParadigm = Object.assign({}, G._kejuParadigm);
  G._kejuParadigm.history = [{ id: 'r1', status: 'ramping', year: G.year - 1, method: 'edict', magnitudeDescriptor: '添策问', magnitudeParsed: { radical: 80 }, reason: '改制' }];
  c.__k = { mentor, pupils, soldier, child, chars: G.chars.length };
  c.__k.record = (soldier._battleRecord || []).length; c.__k.health = soldier.resources && soldier.resources.health;
}
const seen = (c) => { const G = c.GM, k = c.__k, cal = G._specialExamCalendar || {}; return {
  门生联名: (G._kjDiscipleMemorials || []).length, 同年会: (G._kjCohortMeets || []).length, 改制上本: (G._kjReformMemorials || (G._kejuParadigm || {})._reformMemorials || []).length,
  请开特科: (cal.spawned || []).length, 战功: (k.soldier._battleRecord || []).length - k.record, 童子夭: k.child.alive === false ? 1 : 0, 开科头条: c.P.keju._pendingAutoOpen ? 1 : 0 }; };

(async () => {
  await test('裁判关着：老样子，到了火候各自动手（不然下面就是白比）', async () => {
    const c = await T.start(scenario, true); c.P.conf.refereeModeEnabled = false; ripe(c);
    vm.runInContext('_kjCheckDiscipleMemorialTriggers();_kjCheckCohortMeetTriggers();_kjCheckReformMemorialTriggers();_kjCheckSpecialExamTriggers();_kjG3MaybeAddBattleRecord(GM.chars.find(function(x){return x._origin==="wuju";}));_kjG5TongziHealthTick();', c);
    const x = seen(c); ['门生联名', '同年会', '请开特科', '战功', '童子夭'].forEach((k) => assert(x[k] > 0, k + ' 没动：' + JSON.stringify(x)));
  });
  let year = 0, facet = '';
  await test('裁判开着真过一回合：一样都不动，条件在苗头里', async () => {
    const run = await T.turn(() => null, { scenario, order: '照常听政。', before(c) { ripe(c); year = c.GM.year; facet = c.TM.Referee.World.facet(c.GM, 'facet-court'); } });
    const x = seen(run.c); Object.keys(x).forEach((k) => assert(!x[k], k + ' 自己动了：' + JSON.stringify(x)));
    const k = run.c.__k, said = (s) => assert(facet.includes(s), '没有：' + s + '\n' + facet.slice(-1800));
    said('上一科在 ' + (year - 3) + ' 年，至今 3 年'); said('够得上请开恩科的由头：'); said(year + ' 年改元'); said('座主' + k.mentor.name + '不在了，交情深的门生：');
    said((year - 1) + ' 年改科举（添策问），还在推开'); said('在营的武进士 1 人：' + k.soldier.name + '（试镇）'); said(k.child.name + '（12 岁，早慧体弱）'); said('开着的书院 1 处：试院（声势 60）');
    const rows = (/苗头·科举\n[\s\S]*?(?=■|\n苗头|$)/.exec(facet) || [''])[0]; assert(rows, '没有这一栏'); assert.doesNotMatch(rows, /[A-Za-z]{3,}|undefined|NaN/, rows);
  });
  await test('开科、停办由裁判落；开着的不能再开，没开的停不了', async () => {
    const act = (kind, exam, api) => [['examination', { kind, exam, reason: '奉旨行之，礼部具仪。', matter: api.order }]];
    const run = await T.turn((n, api) => (n <= 2 ? act('开科', '正科', api) : n === 3 ? act('开科', '正科', api) : n <= 5 ? act('开科', '恩科', api) : n <= 7 ? act('停办', '恩科', api) : n === 8 ? act('停办', '恩科', api) : null),
      { scenario, order: '着礼部开科取士。', before(c) { Object.assign(c.P.keju, { enabled: false, currentExam: null, currentEnke: null }); } });
    const said = T.results(run, 'examination').join('\n'), K = run.c.P.keju;
    assert.match(said, /复科举，开正科，从「.+」办起/); assert.match(said, /正科已经在办/); assert.match(said, /开恩科，从「.+」办起/); assert.match(said, /恩科停办，办到「.+」为止/); assert.match(said, /恩科眼下没有在办/);
    assert(K.enabled && K.currentExam && K.currentExam.type === 'zhengke' && !K.currentEnke, said);
  });
  console.log(pass + ' 过，' + fail + ' 不过');
  process.exit(fail ? 1 : 0);
})();
