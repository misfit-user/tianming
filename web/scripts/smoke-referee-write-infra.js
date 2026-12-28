#!/usr/bin/env node
// scripts/smoke-referee-write-infra.js — 裁判线 M1 通用写口与兜底基础设施端到端回归
//
// 实跑真实落账模块（TM.Timeline、TM.Gossip、TM.AIChange.PathUtils、applyAITurnChanges、
// TM.Referee.Measures、TM.Referee.Writes、timeline/message/anyPath/registerMeasure/reportGap
// 及 TM.Referee.createRun 多轮对话循环），零静态字符串假断言。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { boot, model, stub, fixture, plain, noViolations } = require('./lib-referee-stub');
const { functionSource } = require('./lib-perf-round1');

const WEB = path.resolve(__dirname, '..');
const BEFORE = [
  'tm-office-system.js',
  'tm-start-contracts.js',
  'tm-start-world.js',
  'tm-sim-time.js',
  'tm-timeline.js',
  'tm-mechanics-world.js',
  'tm-ai-change-pathutils.js',
  'tm-ai-change-army.js',
  'tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js',
  'tm-ai-apply-deaths.js'
];
const AFTER = [
  'tm-referee-writes.js',
  'tm-referee-measures.js',
  'tm-referee-world-ops.js',
  'tm-referee-write-timeline.js',
  'tm-referee-write-message.js',
  'tm-referee-write-fallback.js'
];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

function makeWorld() {
  return {
    turn: 4,
    simDay: 10,
    clock: { day: 10, inferenceSeq: 2 },
    _campaignId: 'camp-m1',
    _timelineId: 'tl-m1',
    startContext: { schemaVersion: 'tm-start-context/1', playerFactionId: 'fac-alpha', currentPlayerCharacterId: 'c-lord' },
    chars: [
      { id: 'c-lord', name: '林昭', isPlayer: true, alive: true, factionId: 'fac-alpha', officialTitle: '主君', loyalty: 100 },
      { id: 'c-a', name: '沈毅', alive: true, factionId: 'fac-alpha', officialTitle: '转运使', loyalty: 72 },
      { id: 'c-b', name: '周衡', alive: true, factionId: 'fac-beta', officialTitle: '节度使', loyalty: 65 },
      { id: 'c-dead', name: '韩旧', alive: false, factionId: 'fac-alpha', officialTitle: '前知府' }
    ],
    facs: [
      { id: 'fac-alpha', name: '宣平', isPlayer: true, leaderId: 'c-lord', strength: 60, economy: 55 },
      { id: 'fac-beta', name: '北朔', leaderId: 'c-b', strength: 52, economy: 48 }
    ],
    armies: [
      { id: 'army-1', name: '镇北军', factionId: 'fac-alpha', commanderId: 'c-a', soldiers: 12000, morale: 70, training: 65, supply: 80, loyalty: 75 }
    ],
    items: [
      { id: 'item-1', name: '虎符', owner: '林昭', acquired: true }
    ],
    parties: [{ id: 'p-1', name: '清流', influence: 40, cohesion: 50 }],
    classes: [{ id: 'cl-1', name: '士绅', influence: 45, satisfaction: 60 }],
    adminHierarchy: {
      player: {
        factionId: 'fac-alpha',
        divisions: [
          { id: 'div-west', name: '西川州', minxin: 58, customNote: '初立' },
          { id: 'div-east', name: '东海州', minxin: 62, customNote: '平安' }
        ]
      }
    },
    mapData: {
      regions: [
        { id: 'reg-west', name: '西川州' },
        { id: 'reg-east', name: '东海州' }
      ]
    },
    vars: {
      '威望': { value: 55, min: 0, max: 100, unit: '点' },
      '欠饷汇总': { value: 300, derived: true, armyArrears: true },
      '驿站存马': { value: 40, min: 0, max: 200, unit: '匹' }
    },
    guoku: { money: 2000, grain: 500, cloth: 300 },
    neitang: { money: 600 },
    minxin: { trueIndex: 60, perceivedIndex: 60, revolts: [] },
    corruption: { trueIndex: 25, overall: 25 },
    huangwei: { index: 65 },
    huangquan: { index: 70 },
    eraState: { stability: 64 },
    globalState: { taxPressure: 32 },
    population: { national: { mouths: 500000, households: 100000 }, total: 500000 },
    activeWars: [],
    activeProjects: [],
    activeDisasters: [],
    activeEdicts: [],
    omens: [],
    religions: [],
    memorials: [],
    currentIssues: [],
    evtLog: [],
    _turnReport: [],
    _unappliedChanges: [],
    turnChanges: { variables: [], characters: [] },
    _aiMemory: []
  };
}

function loadWorld(url, world) {
  const eb = [];
  const recorderGaps = [];
  const c = boot(url || 'http://127.0.0.1:9/v1/messages', {
    before: BEFORE,
    after: AFTER,
    globals: {
      SettlementPipeline: { register() {} },
      GameHooks: { on() {}, emit() {} },
      checkPersonalityEvolution() {},
      addEB(type, text, opts) {
        const row = Object.assign({ turn: c.GM.turn, type, text }, opts || {});
        c.GM.evtLog.push(row);
        eb.push(row);
      },
      recordUnappliedChange(field, row, reason, source) {
        c.GM._unappliedChanges.push({ field, row, reason, source });
      },
      _dbg() {},
      getTSText: (t) => '第' + t + '回合',
      escHtml: String
    }
  });
  ['_tmPlayerFaction', '_tmIsPlayerFaction'].forEach((fn) => {
    vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), fn), c, { filename: 'tm-utils.js:' + fn });
  });
  c.GM = world || makeWorld();
  c.P = Object.assign(c.P || {}, {
    conf: {},
    playerInfo: { characterName: '林昭', factionId: 'fac-alpha' },
    variables: [{ name: '漕运畅度', value: 70 }]
  });
  // 模拟舆图里程：西川州 <-> 东海州 620 km（TM.Timeline 常递 100km/日 = 7 日，急递 300km/日 = 3 日）
  c.TM.MapRouteDays = {
    planRoute(map, fromId, toId) {
      if ((fromId === 'reg-west' && toId === 'reg-east') || (fromId === 'reg-east' && toId === 'reg-west')) {
        return { status: 'reachable', km: 620 };
      }
      return { status: 'unreachable', km: 0 };
    }
  };
  c.TM.TurnRecorder = {
    active() { return false; },
    call(_kind, _args, _meta, fn) { return fn(); },
    refereeGap(entry) { recorderGaps.push(plain(entry)); }
  };
  c.eb = eb;
  c.recorderGaps = recorderGaps;
  return c;
}

function makeDirect(c) {
  const R = c.TM.Referee;
  const w = R.Writes.create();
  const docket = R.Docket.create([{ id: 'm1', title: '核办诸事', known: true }]);
  docket.activate('m1');
  const seen = R.seenBook(() => true);
  let round = 0;
  function nextCtx() {
    round += 1;
    const rid = 'r' + round;
    return { docket, round, receiptId: rid, seen: seen.bind(rid, round) };
  }
  function tool(name) {
    const t = w.tools.find((x) => x.name === name);
    assert(t, 'tool missing: ' + name);
    return t;
  }
  return {
    w,
    docket,
    show: (ref) => R.Writes.show(nextCtx(), ref),
    call: (name, input) => tool(name).handler(input, nextCtx())
  };
}

(async function main() {
  await test('排未来（timeline）：新增、30日上限不污落空表、路程自动顺延、保护弹章复核、改判与撤销走先看后写', async () => {
    const c = loadWorld();
    const d = makeDirect(c);

    // 1. 超过 30 日上限拒绝且不写入 _unappliedChanges
    const over = d.call('timeline', { action: 'schedule', afterDays: 35, title: '远期盟会' });
    assert.equal(over.ok, false);
    assert.match(over.reason, /排演期上限/);
    assert.equal(c.GM._unappliedChanges.length, 0);

    // 2. 禁止用通用排期冒充 case-review:*
    const hijacked = d.call('timeline', { action: 'schedule', id: 'case-review:case-1', afterDays: 3, title: '假复核' });
    assert.equal(hijacked.ok, false);
    assert.match(hijacked.reason, /case_review/);

    // 3. 路程自动顺延：turn=4 当前第 90 日，请求 2 日后（第 92 日），但 620km 常递需 7 日 → 顺延至第 97 日
    const scheduled = d.call('timeline', {
      action: 'schedule',
      afterDays: 2,
      kind: 'arrival',
      title: '西川粮运抵东海',
      summary: '水陆联运首船抵港',
      visibility: 'public',
      fromRegion: '西川州',
      toRegion: '东海州',
      eventText: '西川首批官粮抵东海。'
    });
    assert.equal(scheduled.ok, true, scheduled.reason);
    assert.equal(scheduled.changed, true);
    assert.match(scheduled.text, /第 97 日/);
    assert.match(scheduled.text, /按路程顺延/);
    const pending = c.TM.Timeline.listPending(c.GM);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].day, 97);
    const tlId = pending[0].id;

    // 4. 改判走先看后写：首轮未看先挡并给出当前排期，次轮成功改判至第 102 日
    const firstResched = d.call('timeline', { action: 'reschedule', id: tlId, day: 102, title: '西川粮运改期抵东海' });
    assert.equal(firstResched.ok, false);
    assert.match(firstResched.reason, /写前先看/);
    assert.match(firstResched.reason, /第 97 日/);
    const secondResched = d.call('timeline', { action: 'reschedule', id: tlId, day: 102, title: '西川粮运改期抵东海' });
    assert.equal(secondResched.ok, true, secondResched.reason);
    assert.equal(secondResched.changed, true);
    assert.equal(c.TM.Timeline.listPending(c.GM)[0].day, 102);
    assert.equal(c.TM.Timeline.listPending(c.GM)[0].title, '西川粮运改期抵东海');

    // 5. 撤销（上一轮改判后自动续看现值，下一轮可直接撤销）
    const cancelled = d.call('timeline', { action: 'cancel', id: tlId, reason: '河道封冻改陆运' });
    assert.equal(cancelled.ok, true, cancelled.reason);
    assert.equal(cancelled.changed, true);
    assert.equal(c.TM.Timeline.listPending(c.GM).length, 0);
    assert.equal(c.GM.timeline.history.length, 1);
    assert.equal(c.GM.timeline.history[0].status, 'cancelled');

    // 6. 已存在的待决弹章复核不可被 timeline 改判或撤销
    c.GM.timeline.entries.push({ id: 'case-review:case-99', day: 15, kind: 'deadline', status: 'pending', visibility: 'public', title: '限期复核·盐政案' });
    const touchReview = d.call('timeline', { action: 'cancel', id: 'case-review:case-99', reason: '想删' });
    assert.equal(touchReview.ok, false);
    assert.match(touchReview.reason, /待决弹章/);
  });

  await test('改判实报旧日及新日，不把旧日读成刚写下的新日', () => {
    const c = loadWorld();
    const d = makeDirect(c);
    const made = d.call('timeline', { action: 'schedule', id: 'road-due', afterDays: 7, title: '军粮转送' });
    assert.equal(made.ok, true, made.reason);
    d.show('timeline:road-due');
    const changed = d.call('timeline', { action: 'reschedule', id: 'road-due', afterDays: 12 });
    assert.equal(changed.ok, true, changed.reason);
    assert.match(changed.text, /第 97 日 → 第 102 日/);
    const receipts = d.w.book.of('m1');
    assert.equal(receipts[receipts.length - 1].oldDay, 97);
    assert.equal(receipts[receipts.length - 1].day, 102);
  });

  await test('改判按路程计算后的实际日期受上限约束，拒绝只影响本笔', () => {
    const c = loadWorld();
    const d = makeDirect(c);
    assert.equal(d.call('timeline', { action: 'schedule', id: 'too-far', afterDays: 7, title: '跨境转送' }).ok, true);
    c.TM.MapRouteDays.planRoute = () => ({ status: 'reachable', km: 3500 });
    d.show('timeline:too-far');
    const rejected = d.call('timeline', {
      action: 'reschedule', id: 'too-far', afterDays: 2, title: '不应换标题',
      fromRegion: '西川州', toRegion: '东海州'
    });
    assert.equal(rejected.ok, false);
    assert.match(rejected.reason, /排演期上限/);
    const pending = c.TM.Timeline.listPending(c.GM);
    assert.equal(pending[0].day, 97);
    assert.equal(pending[0].title, '跨境转送');
    assert.equal(c.GM._unappliedChanges.length, 0);
    assert.equal(d.call('timeline', { action: 'schedule', id: 'nearby', afterDays: 3, title: '近地转送' }).ok, true);
  });

  await test('裁判改记事不擦除旧排期的已登记动作，原动作到期只执行一次', () => {
    const c = loadWorld();
    const d = makeDirect(c);
    const oldAction = { fiscal_adjustments: [{ target: 'guoku', kind: 'expense', amount: 100 }] };
    assert.equal(c.TM.Timeline.schedule(c.GM, {
      id: 'legacy-pay', day: 97, kind: 'due', title: '旧档赈济',
      payload: { aiChanges: oldAction, eventText: '旧记事' }
    }).ok, true);
    d.show('timeline:legacy-pay');
    const changed = d.call('timeline', {
      action: 'reschedule', id: 'legacy-pay', eventText: '赈济另行核验之后照发'
    });
    assert.equal(changed.ok, true, changed.reason);
    const entry = c.TM.Timeline.listPending(c.GM)[0];
    assert.deepEqual(plain(entry.payload.aiChanges), oldAction);
    assert.equal(entry.payload.eventText, '赈济另行核验之后照发');
    const calls = [];
    c.applyAITurnChanges = (changes) => { calls.push(plain(changes)); return { ok: true }; };
    const settled = c.TM.Timeline.advanceToDay(c.GM, 97);
    assert.equal(settled.executed.length, 1);
    assert.deepEqual(calls, [oldAction]);
    assert.equal(c.TM.Timeline.advanceToDay(c.GM, 97).executed.length, 0);
    assert.equal(calls.length, 1);
  });

  await test('发消息（message）：三层知情隔离、暗事禁无源造谣、死人不可发端、同源去重', async () => {
    const c = loadWorld();
    const d = makeDirect(c);

    // 1. rumor 无发端人拒绝
    const noSeed = d.call('message', { layer: 'rumor', text: '传闻北朔密议南下', evidence: '密探口供' });
    assert.equal(noSeed.ok, false);
    assert.match(noSeed.reason, /发端人/);

    // 2. rumor 发端人已殁拒绝
    const deadSeed = d.call('message', { layer: 'rumor', text: '传闻账册失窃', seeds: ['韩旧'], evidence: '流言' });
    assert.equal(deadSeed.ok, false);
    assert.match(deadSeed.reason, /已殁/);

    // 3. rumor 合法在世发端人：仅进 _gossipQueue，绝不泄入公开 evtLog
    const rumor = d.call('message', {
      layer: 'rumor',
      origin: '西川州',
      subject: '沈毅',
      size: 3,
      seeds: ['c-a'],
      text: '私下传言转运司正核查仓谷亏空',
      evidence: '转运司书吏口风'
    });
    assert.equal(rumor.ok, true, rumor.reason);
    assert.equal(rumor.changed, true);
    assert.equal(c.GM.evtLog.length, 0, '暗事风声不得泄入公开事件簿');
    assert.equal(c.GM._gossipQueue.length, 1);

    // 4. 重复同源同文 rumor 不重复入队
    const dupRumor = d.call('message', {
      layer: 'rumor',
      origin: '西川州',
      subject: '沈毅',
      size: 3,
      seeds: ['沈毅'],
      text: '私下传言转运司正核查仓谷亏空',
      evidence: '转运司书吏口风'
    });
    assert.equal(dupRumor.ok, true);
    assert.equal(dupRumor.changed, false);
    assert.equal(c.GM._gossipQueue.length, 1);

    // 5. world / local 正常落公开事件簿
    const pub = d.call('message', {
      layer: 'world',
      origin: 'fac-alpha',
      text: '宣平颁行新驿政，各州驿站一体遵行',
      evidence: '邸报抄传'
    });
    assert.equal(pub.ok, true, pub.reason);
    assert.equal(pub.changed, true);
    assert.equal(c.GM.evtLog.length, 1);
    assert.equal(c.GM.evtLog[0].type, '天下');
    assert.match(c.GM.evtLog[0].text, /【宣平】/);
  });

  await test('登记新量（registerMeasure）：保留字与已有变量防撞、持久化、上限、自动入缺口单', async () => {
    const c = loadWorld();
    c.P.conf.refereeMeasureCap = 2;
    const d = makeDirect(c);

    // 1. 保留字核心账本撞名拦截
    const res1 = d.call('registerMeasure', { name: '国库', description: '试图另记国库', unit: '点', min: 0, max: 100, value: 50, reason: '测试' });
    assert.equal(res1.ok, false);
    assert.match(res1.reason, /核心账本/);

    // 2. 与已有 GM.vars 撞名并指回原路径
    const res2 = d.call('registerMeasure', { name: '威望', description: '重复建威望', unit: '点', min: 0, max: 100, value: 50, reason: '测试' });
    assert.equal(res2.ok, false);
    assert.match(res2.reason, /vars\.威望\.value/);

    // 3. 与剧本 P.variables 撞名并指回原路径
    const res3 = d.call('registerMeasure', { name: '漕运畅度', description: '重复建漕运', unit: '点', min: 0, max: 100, value: 50, reason: '测试' });
    assert.equal(res3.ok, false);
    assert.match(res3.reason, /vars\.漕运畅度\.value/);

    // 4. 合法登记两个新量 + 第三个触上限
    const ok1 = d.call('registerMeasure', {
      name: '河工进度',
      description: '西川堤防修筑完工度',
      unit: '点',
      min: 0,
      max: 100,
      value: 15,
      owner: 'fac-alpha',
      reason: '河工专项进度暂无独立字段',
      wantedTool: 'waterworks'
    });
    assert.equal(ok1.ok, true, ok1.reason);
    assert.equal(ok1.changed, true);
    assert.equal(c.GM.vars['裁判量·河工进度'].value, 15);
    assert.equal(c.GM.vars['裁判量·河工进度'].originKind, 'referee-register');
    assert.equal(c.GM.vars['裁判量·河工进度'].owner, '宣平');

    const ok2 = d.call('registerMeasure', {
      name: '边市盐引',
      description: '北境互市已核验盐引张数',
      unit: '件',
      min: 0,
      max: 500,
      value: 20,
      reason: '互市票据暂无专门账本'
    });
    assert.equal(ok2.ok, true, ok2.reason);

    const capHit = d.call('registerMeasure', {
      name: '第三量',
      description: '超上限测试',
      unit: '次',
      min: 0,
      max: 10,
      value: 1,
      reason: '超上限'
    });
    assert.equal(capHit.ok, false);
    assert.match(capHit.reason, /上限（2\/2）/);

    // 5. 经 JSON 存档反序列化后仍可查询读写
    c.GM = plain(c.GM);
    const v = c.TM.Referee.Measures.view(c.GM, '河工进度');
    assert(v && v.key === 'measure:裁判量·河工进度' && /15点/.test(v.text));
    assert.equal(d.w.gaps.size(), 2);
    assert.equal(d.w.gaps.list()[0].source, 'registerMeasure');
  });

  await test('任意改（anyPath）与报缺口（reportGap）：聚合量/专门领地拦截、边界校验、先看后写、防代码生成', async () => {
    const c = loadWorld();
    const d = makeDirect(c);

    // 1. 显式聚合量与核心原账全部拦截并给改道指引
    for (const [p, expectedRe] of [
      ['minxin.trueIndex', /聚合量（全国民心）/],
      ['民心', /聚合量（全国民心）/],
      ['population.national.mouths', /聚合量（全国人口/],
      ['corruption.trueIndex', /聚合量（全局吏治/],
      ['guoku.money', /财政原账/],
      ['neitang.money', /财政原账/],
      ['huangwei.index', /全局聚合势态/],
      ['eraState.stability', /eraStability/],
      ['globalState.taxPressure', /taxPressure/],
      ['vars.欠饷汇总.value', /派生或只读变量/],
      ['chars.沈毅.loyalty', /person/],
      ['armies.镇北军.morale', /army/],
      ['facs.北朔.strength', /fortune/],
      ['items.虎符.owner', /item/]
    ]) {
      const rej = d.call('anyPath', { path: p, op: 'delta', delta: 5, reason: '试图直改' });
      assert.equal(rej.ok, false, 'should reject ' + p);
      assert.match(rej.reason, expectedRe, p + ' -> ' + rej.reason);
    }

    // 2. 登记新量后，下一轮无需重看即可用 anyPath 合法增减；超界被拦截
    const reg = d.call('registerMeasure', {
      name: '治河物料',
      description: '堤岸备料份数',
      unit: '件',
      min: 0,
      max: 100,
      value: 30,
      reason: '河工物料暂无专账'
    });
    assert.equal(reg.ok, true, reg.reason);

    const outOfBounds = d.call('anyPath', { path: 'vars.裁判量·治河物料.value', op: 'delta', delta: 80, reason: '超界测试' });
    assert.equal(outOfBounds.ok, false);
    assert.match(outOfBounds.reason, /高于上限 100/);
    assert.equal(c.GM.vars['裁判量·治河物料'].value, 30);

    const moved = d.call('anyPath', { path: '裁判量·治河物料', op: 'delta', delta: 25, reason: '西川调拨新料入库', wantedTool: 'publicWorks' });
    assert.equal(moved.ok, true, moved.reason);
    assert.equal(moved.changed, true);
    assert.equal(c.GM.vars['裁判量·治河物料'].value, 55);

    // 3. 普通既有标量叶路径走先看后写 + 同件同向防重闸
    const leaf1 = d.call('anyPath', { path: 'vars.驿站存马.value', op: 'delta', delta: 5, reason: '补买官马' });
    assert.equal(leaf1.ok, false);
    assert.match(leaf1.reason, /写前先看/);
    const leaf2 = d.call('anyPath', { path: 'vars.驿站存马.value', op: 'delta', delta: 5, reason: '补买官马' });
    assert.equal(leaf2.ok, true, leaf2.reason);
    assert.equal(c.GM.vars['驿站存马'].value, 45);
    const dupDir = d.call('anyPath', { path: 'vars.驿站存马.value', op: 'delta', delta: 3, reason: '再补一批' });
    assert.equal(dupDir.ok, false);
    assert.match(dupDir.reason, /疑似重复/);
    const explicitAgain = d.call('anyPath', { path: 'vars.驿站存马.value', op: 'delta', delta: 3, reason: '另行增补', again: '别州又拨来三匹' });
    assert.equal(explicitAgain.ok, true, explicitAgain.reason);
    assert.equal(c.GM.vars['驿站存马'].value, 48);

    // 4. reportGap 拦截可执行代码，合法调用只记缺口单不改世界
    const codeGap = d.call('reportGap', {
      goal: '想自动算税',
      workaround: 'function calc(){ return 1; }',
      wantedTool: 'taxCalc'
    });
    assert.equal(codeGap.ok, false);
    assert.match(codeGap.reason, /可执行代码/);

    const snapshotBefore = JSON.stringify(c.GM);
    const validGap = d.call('reportGap', {
      goal: '跨方互市税银按季分成结算',
      workaround: '本回合暂记案头待专门双边财税写口补齐',
      wantedTool: 'bilateralTradeSettle',
      wantedParams: '条约编号、双方势力、季税额、分成比例'
    });
    assert.equal(validGap.ok, true, validGap.reason);
    assert.equal(validGap.changed, false);
    assert.equal(JSON.stringify(c.GM), snapshotBefore, 'reportGap 绝不改动世界状态');

    // 5. 缺口单收齐 registerMeasure(1) + anyPath(3) + reportGap(1) = 5 条，且同步通知了 TurnRecorder
    assert.equal(d.w.gaps.size(), 5);
    assert.deepEqual(plain(d.w.gaps.list().map((g) => g.source)), ['registerMeasure', 'anyPath', 'anyPath', 'anyPath', 'reportGap']);
    assert.equal(c.recorderGaps.length, 5);
  });

  await test('真实多轮裁判循环（TM.Referee.createRun）：登记新量→改量→排期→改判→暗事风声→报缺口→结案', async () => {
    const m = model();
    const s = await stub([
      m.use([
        ['open', { id: 'm1' }],
        ['registerMeasure', { name: '赈粮到位', description: '东海州赈粮入仓百分比', unit: '点', min: 0, max: 100, value: 20, owner: 'fac-alpha', reason: '分批到粮暂无专门进度字段' }],
        ['timeline', { action: 'schedule', id: 'tl-grain-1', afterDays: 5, kind: 'arrival', title: '二批赈粮抵东海', visibility: 'public' }]
      ]),
      m.use([
        ['anyPath', { path: 'vars.裁判量·赈粮到位.value', op: 'delta', delta: 30, reason: '首船抵岸卸粮' }],
        ['timeline', { action: 'reschedule', id: 'tl-grain-1', afterDays: 8 }],
        ['message', { layer: 'rumor', seeds: ['c-a'], subject: '赈粮', text: '闻听东海仓官私议粮船滞风', evidence: '押运官随从议论' }],
        ['reportGap', { goal: '记录多批漕船分舱损耗', workaround: '暂用自定义记量记录总到位率', wantedTool: 'grainConvoy' }]
      ]),
      m.use([
        ['timeline', { action: 'reschedule', id: 'tl-grain-1', afterDays: 8 }],
        ['close', { id: 'm1', account: '已登记赈粮到位率并推至五成，二批粮船改期至第 18 日，流言已入暗线风闻。' }]
      ]),
      m.say('本轮核办完毕。')
    ]);
    try {
      const c = loadWorld(s.url);
      const w = c.TM.Referee.Writes.create();
      const f = fixture(c, {
        addTools: () => w.tools,
        items: [{ id: 'm1', title: '核办东海赈粮', known: true }]
      });
      const res = await f.run.go();
      assert.equal(res.stop.reason, 'done', JSON.stringify(res));
      noViolations(s);

      assert.equal(c.GM.vars['裁判量·赈粮到位'].value, 50);
      assert.equal(c.TM.Timeline.listPending(c.GM)[0].day, 98);
      assert.equal(c.GM.evtLog.length, 0, '暗事风声不得进入公开事件簿');
      assert.equal(c.GM._gossipQueue.length, 1);
      assert.equal(w.gaps.size(), 3);
      assert.equal(f.run.docket.get('m1').status, 'closed');

      // 确认第 2 轮改判被先看后写拦下，第 3 轮成功落账
      const tlReceipts = plain(f.run.receipts()).filter((r) => r.tool === 'timeline');
      assert.deepEqual(tlReceipts.map((r) => r.tag), ['已落', '未落', '已落']);
    } finally {
      await s.close();
    }
  });

  await test('Writes.kinds() 保持只暴露对应旧输出字段的写口，allKinds() 包含登记新量与报缺口', async () => {
    const c = loadWorld();
    const fieldKinds = c.TM.Referee.Writes.kinds().map((k) => k.name);
    const allKinds = c.TM.Referee.Writes.allKinds().map((k) => k.name);
    assert(fieldKinds.includes('timeline'));
    assert(fieldKinds.includes('message'));
    assert(fieldKinds.includes('anyPath'));
    assert(!fieldKinds.includes('registerMeasure'));
    assert(!fieldKinds.includes('reportGap'));
    assert(allKinds.includes('registerMeasure'));
    assert(allKinds.includes('reportGap'));
  });

  console.log('[smoke-referee-write-infra] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
