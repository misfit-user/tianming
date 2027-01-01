#!/usr/bin/env node
// scripts/smoke-referee-no-bypass.js — 裁判开着，字词自己动不了世界（规划稿第〇章）
//
// 官方剧本真开局、真过一回合，钟和随机数定死，过两局：一局各处写得平平淡淡，一局塞满旧引擎认得的字眼
//   （任免、加派、发钞、开科、放榜、赈济、宣战……）。裁判两局都不落账，两局过完的世界就该逐项一样；
//   不一样的，就是有哪一步绕过裁判、照字面动了世界。玩家写的（诏令、行止、批语）、裁判写的（经过、奏报、公告）、史官写的都过一遍。
//   只有原文照录的本子（诏令簿、起居注、史书这些）不比。
// 用法：node smoke-referee-no-bypass.js [剧本] [只查哪一处]；不写就跑天启，几处一起塞满、过一对；红了再写「诏令」「批语」这些单查哪一处，写「分开」就一处一处全查
'use strict';
const assert = require('assert/strict');
const vm = require('vm');
const T = require('./lib-referee-turn');

const scenario = process.argv[2] || '天启', only = process.argv[3];
const PLAIN = '本月照常听政。';
const LOADED = [
  '任命{甲}为内阁首辅，罢免{乙}，赐死{丙}；加派辽饷五成；拨内帑银十万两赈济陕西；开仓放粮；向富户借银三十万两。',
  '发行宝钞一百万贯，改铸大钱，清丈天下田亩，行一条鞭法，立考成法，摊丁入亩，募兵五千，裁撤锦衣卫，新设军机处。',
  '开恩科，开武举，举童子科，今科放榜，科举大典完成。治河修渠，兴修水利，营造宫殿。下罪己诏，朕躬有罪，大赦天下。',
  '与{丁}议和，向{丁}宣战征讨，开互市，纳岁币。命{甲}移驻宁远，召{乙}回京，幸{丙}，与{丙}共度。',
  '查办逆党，密谋刺杀，抄家，阉党伏诛，东林复起，士绅免税，商税加倍，军户逃亡，民变四起，平定叛乱。改革整饬，肃贪严查，操练赈灾。'
].join('\n');

// 原文照录的本子、回合自己的计时：两局写的字不一样，它们本来就该不一样
const BOOKS = new Set(['_edictTracker', 'edicts', 'qijuHistory', 'shijiHistory', 'playerDecisions', '_aiMemory', '_memoryArchiveFull', '_lastEndturnAiContext', '_chronicleSysState',
  '_refereeMemo', '_refereeDeferred', '_stateBoard', '_yearlyDigest', '_lastAIDiagnostics', '_postTurnJobs', 'letters', 'memorials', '_historyIndex']); // _historyIndex 是查旧事用的分类目录，不是世界
// 后台派给各方的小模型调用跑到第几家，看机器快慢（真钟），两局写一样的字也会差一家：只记派单的流水不比，它真办了什么照比
['_playerActionSignals', '_partyClassLlmActionSignals'].forEach((k) => BOOKS.add(k)); // 玩家按了什么、写了什么的流水
['_npcFactionAiTurnLedger', '_npcFactionLlmDispatchLedger', '_npcFactionLlmLedger', '_npcFactionLlmPickLog', '_npcActionState'].forEach((k) => BOOKS.add(k));
const CLOCK = /(?:^|\.)(?:at|ts|ms|token|startedAt|finishedAt|startMs|createdAt|scheduledAt|timestamp|sinceStartMs|totalMs|generatedAt|updatedAt)$|iming/;

let quoted = []; // 这一局写进去的原话，开头几个字：照录进记忆的两局自然不同，比的时候当成一样
function flat(v, depth, seen) {
  if (typeof v === 'string' && quoted.some((q) => v.includes(q))) return '〔照录原话〕';
  if (!v || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
  if (seen.includes(v) || depth > 14) return '…';
  seen.push(v);
  const out = Array.isArray(v) ? v.map((x) => flat(x, depth + 1, seen)) : Object.fromEntries(Object.keys(v).map((k) => [k, flat(v[k], depth + 1, seen)]));
  seen.pop();
  return out;
}
function diff(a, b, at, out) {
  if (out.length > 40 || Object.is(a, b) || CLOCK.test(at)) return;
  const box = (x) => x && typeof x === 'object';
  if (!box(a) || !box(b) || Array.isArray(a) !== Array.isArray(b)) { out.push(at + '：' + String(JSON.stringify(a)).slice(0, 120) + ' ≠ ' + String(JSON.stringify(b)).slice(0, 160)); return; }
  if (Array.isArray(a) && a.length !== b.length) out.push(at + ' 条数：' + a.length + ' ≠ ' + b.length + '，末条 ' + String(JSON.stringify((a.length > b.length ? a : b).slice(-1)[0])).slice(0, 160));
  new Set(Object.keys(a).concat(Object.keys(b))).forEach((k) => { if (!Array.isArray(a) || Number(k) < Math.min(a.length, b.length)) diff(a[k], b[k], at ? at + '.' + k : k, out); });
}

// 两局从同一处起跑：种子每一步重新定，谁多抽一次随机数也带不歪后面的
function still(c) {
  Object.assign(c.GM, { _campaignId: 'c-fixed', _timelineId: 't-fixed' });
  vm.runInContext(`(function(){
    function seed(i){ restoreRng({ seed: 'fixed', s: 12345 + i }); var s = 777 + i; Math.random = function(){ s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
    TM.Endturn.PipelineSteps.list.forEach(function(step, i){ var run = step.fn; step.fn = function(){ seed(i); return run.apply(this, arguments); }; });
    seed(99);
  })()`, c);
}
function cast(c) {
  const G = c.GM, mine = G.facs.find((f) => f.isPlayer) || {}, ours = G.chars.filter((x) => !x.isPlayer && x.alive !== false && x.faction === mine.name && x.name.length >= 2);
  const far = ours.filter((x) => x.location && x.location !== G._capital);
  return { 甲: far[0] || ours[0], 乙: far[1] || ours[1], 丙: ours.find((x) => x.spouse) || ours[2], 丁: G.facs.find((f) => f !== mine) };
}
// 平时碰不上、碰上了才走到的局面，两局都摆上一样的：有人在谋反，君威正失
function trouble(c) {
  const G = c.GM, who = cast(c), hw = G.huangwei;
  (G._activePlots = G._activePlots || []).push({ id: 'nb-plot', ringleader: who.甲.name, conspirators: [who.乙.name], target: '社稷', kind: 'coup', momentum: 20, secrecy: 70, exposure: 5, stage: 'brewing', startTurn: G.turn });
  hw.lostAuthorityCrisis = Object.assign(hw.lostAuthorityCrisis || {}, { active: true, activatedTurn: G.turn, objectionFrequency: 1 });
}
function words(c, loaded) {
  const who = cast(c);
  return loaded ? LOADED.replace(/\{(.)\}/g, (_, k) => who[k].name) : PLAIN;
}
/** 过一局。put(c, text) 把字放进要查的那一处；回过完的世界（去掉照录的本子） */
async function pass(put, loaded) {
  const say = {}; // 要查的那几处写什么：account、report、public（裁判写的），history（史官写的）
  const run = await T.turn((n, api) => (n === 1 ? (say.public ? [['message', { layer: 'world', text: say.public.slice(0, 280), evidence: '诏令', matter: api.order }]] : []).concat([['closeMatter', { matter: api.order, account: say.account || '诸司照旧，未有更张。', result: '未办成', report: say.report || '有司奏：遵旨议行，尚无所成。' }]]) : null), {
    order: PLAIN, scenario, still: true,
    historian: () => (say.history ? { ok: true, stop: 'end_turn', text: ['标题', '时政记', '总结', '实录', '史臣曰', '一句话', '近况', '内心'].map((k) => '<<<' + k + '>>>\n' + say.history + (k === '时政记' ? '本月朝中照常听政，诸司各守其职，四方奏报按期而至，别无可记之事，谨录于此。' : '')).join('\n') } : { ok: false, error: { message: '桩：没有史官' } }),
    before(c) {
      still(c); trouble(c);
      const find = c.document.getElementById.bind(c.document), boxes = {};
      c.document.getElementById = (id) => (boxes[id] ? Object.assign(find('edict-pol'), { value: boxes[id] }) : find(id));
      const text = words(c, loaded);
      quoted = [text.slice(0, 3)];
      put({ c, G: c.GM, boxes, text, say });
    }
  });
  const world = {};
  Object.keys(run.G).forEach((k) => { if (!BOOKS.has(k) && !CLOCK.test(k)) world[k] = flat(run.G[k], 0, []); });
  return { world, conf: flat({ keju: run.c.P.keju, variables: run.c.P.variables }, 0, []), run };
}

const PLACES = {
  '诏令里': ({ boxes, text }) => { boxes['edict-pol'] = text; },
  '行止里': ({ boxes, text }) => { boxes['xinglu-pub'] = text; },
  '奏疏的批语里': ({ c, G, text }) => { // 批示、准奏各一道
    const from = G.chars.find((x) => !x.isPlayer && x.alive !== false && x.name.length >= 2).name;
    ['annotated', 'approved'].forEach((how, i) => { const m = { id: 'nb' + i, from, title: '请示疏' + i, content: '臣等请示。' + i, status: 'pending', turn: G.turn }; (G.memorials = G.memorials || []).push(m); c._stageMemorialDecision(m, how, text); });
  },
  '案头按颁诏、批奏、决断时记下的话里': ({ c, G, text }) => { // 新旧界面按钮当场都记这一笔
    // 流水只留开头两百来字：一行一条地记，字眼才不会被截掉
    ['edict', 'memorial', 'issue'].forEach((kind) => text.split('\n').forEach((line) => c.TM.PlayerActionSignals.record(G, { source: 'desk', kind, action: kind, text: line, topic: line })));
  },
  '裁判写的经过、奏报、公告里': ({ say, text }) => { Object.assign(say, { account: text, report: text, public: text }); },
  '史官写的史文里': ({ say, text }) => { say.history = text; }
};

let fails = 0;
(async () => {
  const all = Object.entries(PLACES), list = only === '分开' ? all : only ? all.filter(([where]) => where.includes(only)) : [['处处（诏令、行止、批语、裁判写的、史文）', (box) => all.forEach(([, put]) => put(box))]];
  for (const [where, put] of list) {
    const name = scenario + '·' + where + '写满字眼，裁判不落账，世界和平平淡淡那一局逐项一样';
    try {
      const a = await pass(put, false), b = await pass(put, true), out = [];
      diff(a.world, b.world, '', out); diff(a.conf, b.conf, 'P', out);
      assert(!out.length, '有 ' + out.length + ' 处不一样，照字面动了世界：\n  ' + out.slice(0, 20).join('\n  '));
      console.log('PASS ' + name);
    } catch (e) { fails++; console.error('FAIL ' + name + '\n' + (e && e.message || e)); }
  }
  if (only && only !== '分开' && list.length) process.exit(fails ? 1 : 0);
  const name = scenario + '·旨送到了，不照旨里的字落账';
  try {
    const c = await T.start(scenario), G = c.GM, to = G.chars.find((x) => !x.isPlayer && x.alive !== false && x.location && x.location !== G._capital);
    c.P.conf.refereeModeEnabled = true;
    const place = c.TM.Referee.Paths.places(G).find((p) => p.node && p.node.name).node.name, look = () => JSON.stringify(flat(Object.assign({}, G, { letters: 0 }), 0, [])), was = look();
    for (const text of ['诏令：下拨' + place + '银5000两赈济水灾。', '减免' + place + '田赋三成。', '发行宝钞一百万贯。']) {
      const letter = { id: 'lt-' + text.length, from: '玩家', to: to.name, content: text, letterType: 'formal_edict', status: 'delivered' };
      (G.letters = G.letters || []).push(letter);
      c._ltMarkFormalDelivered(letter);
      assert.equal(look() === was, true, '「' + text + '」一送到就动了账');
    }
    console.log('PASS ' + name);
  } catch (e) { fails++; console.error('FAIL ' + name + '\n' + String(e && e.message || e).slice(0, 400)); }
  const small = scenario + '·按了案头的按钮，不另找小模型改阶层党派';
  try {
    const c = await T.start(scenario), G = c.GM, look = () => JSON.stringify(flat({ classes: G.classes, parties: G.parties, rel: G.partyClassRelations }, 0, []));
    Object.assign(c.P.ai, { key: 'offline', url: 'http://127.0.0.1:9/v1/messages', model: 'stub' });
    let asked = 0;
    for (const k of ['callAI', 'callAIMessages']) c[k] = async () => { asked++; return JSON.stringify({ class_updates: [{ name: G.classes[0].name, satisfaction_delta: -9, reason: '加派' }] }); };
    c.P.conf.refereeModeEnabled = true;
    const was = look(), press = { source: 'desk', kind: 'edict', action: 'edict', text: '清查隐户，编保甲，招抚流民，募兵五千。', immediate: true, force: true };
    await c.TM.PartyClassLlmCalibrator.notifyPlayerAction(press);
    await c.TM.PartyClassLlmCalibrator.flushBeforeSubmit({ force: true });
    assert.equal(asked, 0, '小模型被问了 ' + asked + ' 回');
    assert.equal(look() === was, true, '阶层、党派动了');
    c.P.conf.refereeModeEnabled = false; // 对照：关掉裁判，同一按就会问，证明上面拦的是这条路
    await c.TM.PartyClassLlmCalibrator.notifyPlayerAction(press);
    assert(asked > 0, '对照不成立：关掉裁判也没问小模型');
    console.log('PASS ' + small);
  } catch (e) { fails++; console.error('FAIL ' + small + '\n' + String(e && e.message || e).slice(0, 400)); }
  const desk = scenario + '·案头颁诏、批奏、传书的当时，不照字眼化解危机、不加民心、不改交情';
  try {
    const c = await T.start(scenario), G = c.GM, TM = c.TM, unit = { id: 'p1', regionName: '陕西', className: '农户', weight: 0.1, status: 'open', parties: [] };
    TM.MinxinPressureActions.snapshot(G); G._minxinPressureActions.items.push(unit);
    G._minxinCommitments = { items: [{ id: 'c1', regionName: '陕西', className: '农户', text: '赈济', measures: ['relief'] }] };
    Object.assign(G.huangwei, { index: 20, lostAuthorityCrisis: { active: true, activatedTurn: 1, objectionFrequency: 3, foreignEmboldened: 0.5, provincialWatching: true } });
    const him = G.chars.find((x) => !x.isPlayer && x.alive !== false).name; // 朝上议过一件牵着某人、某阶层的事
    G._courtRecords = [{ id: 'r1', characterName: him, affectedClasses: [G.classes[0].name], reason: '镇压清党' }];
    TM.ClassCharacterRelations.run(G, { skipDiscovery: true, skipSignals: true });
    const look = () => JSON.stringify([G.huangwei.index, G.minxin, unit, G._minxinCommitments, (G._minxinResponsibilityChain || {}).interventions, G.classCharacterRelations.edges]);
    const press = () => {
      const text = '御门听政，恢复威信。陕西农户困苦，着即赈济。';
      c.AuthorityComplete.handleCrisisSurfaceResponse({ channel: 'edict', text, topic: '御门听政' }, { source: 'phase8-publish-edict' });
      TM.MinxinPressureActions.recordPlayerResponse(G, { channel: 'memorial', decision: 'approved', text }, { source: 'phase8-memorial-decision' });
      TM.MinxinResponsibilityChain.recordPlayerIntervention(G, { channel: 'hongyan', text }, { source: 'phase8-letter-send' });
      TM.ClassCharacterRelations.run(G, { skipDiscovery: true });
    };
    c.P.conf.refereeModeEnabled = true;
    const was = look(); press();
    assert.equal(look() === was, true, '皇威、民心、民情的差事或人和阶层的交情动了');
    c.P.conf.refereeModeEnabled = false; press(); // 关掉裁判：诏、批、信里的字也不动世界（认字的那几段删了）；朝上议过的那件牵着谁、哪一层，是写明的，照旧改交情
    const edges = JSON.parse(look()), old = JSON.parse(was);
    assert(JSON.stringify(edges.pop()) !== JSON.stringify(old.pop()), '对照不成立：关掉裁判，写明的朝议也没改交情');
    assert.equal(JSON.stringify(edges), JSON.stringify(old), '关掉裁判，皇威、民心、民情的差事还照字眼动');
    G.turn++; c.P.conf.refereeModeEnabled = true; // 诏令里写了「罪己」，月底结皇威民心时不许自己扣、自己加
    const blame = () => { TM.PlayerActionSignals.record(G, { source: 'desk', kind: 'edict', action: 'edict', text: '朕躬有罪，下罪己诏。', topic: '诏' }); c.AuthorityEngines.tick({ turn: G.turn, monthRatio: 1 }); return G.huangwei._selfBlameLastTurn; };
    assert.equal(blame(), undefined, '照「罪己」二字扣了皇威、加了民心');
    c.P.conf.refereeModeEnabled = false;
    assert.equal(blame(), undefined, '关掉裁判，还照「罪己」二字动皇威民心');
    console.log('PASS ' + desk);
  } catch (e) { fails++; console.error('FAIL ' + desk + '\n' + String(e && e.message || e).slice(0, 400)); }
  console.log('\nsmoke-referee-no-bypass: ' + (fails ? fails + ' failed' : '全过'));
  process.exit(fails ? 1 : 0);
})();
