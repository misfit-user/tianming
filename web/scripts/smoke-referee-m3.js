#!/usr/bin/env node
// scripts/smoke-referee-m3.js — 新裁判线 M3 端到端回归（模式契约、真实管线接线、隐私隔离成史、成史不连坐裁决、跨期承接、三部官方剧本实跑）
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { boot } = require('./lib-referee-stub');

const ROOT = path.resolve(__dirname, '..', '..');

const BEFORE = [
  'tm-sim-time.js',
  'tm-timeline.js',
  'tm-clock.js',
  'tm-mechanics-world.js',
  'tm-matters.js',
  'tm-office-system.js',
  'tm-start-contracts.js',
  'tm-start-world.js',
  'tm-ai-change-pathutils.js',
  'tm-ai-change-army.js',
  'tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js',
  'tm-ai-apply-deaths.js',
  'tm-endturn-agent-read-tools.js',
  'tm-turn-ledger-facts.js',
  'tm-endturn-mode-contract.js',
  'tm-endturn-validity.js',
  'tm-endturn-reliability.js'
];

const AFTER = [
  'tm-referee-paths.js',
  'tm-referee-writes.js',
  'tm-referee-write-death.js',
  'tm-referee-measures.js',
  'tm-referee-ledgers.js',
  'tm-referee-write-timeline.js',
  'tm-referee-write-message.js',
  'tm-referee-write-edit.js',
  'tm-referee-write-fallback.js',
  'tm-referee-read-tools.js',
  'tm-referee-prompt.js',
  'tm-referee-orders.js',
  'tm-referee-casebook.js',
  'tm-referee-historian.js',
  'tm-referee-harness.js',
  'tm-referee-history.js',
  'tm-endturn-core.js',
  'tm-endturn-render.js',
  'tm-player-settings.js',
  'tm-endturn-pipeline-steps.js'
];

let pass = 0;
let fail = 0;

async function test(name, fn) {
  try {
    await fn();
    pass++;
    console.log('PASS ' + name);
  } catch (e) {
    fail++;
    console.error('FAIL ' + name + ': ' + (e && e.stack || e));
  }
}

function makeBaseWorld() {
  const gm = {
    turn: 3,
    simDay: 60,
    sid: 'test-m3',
    playerCharacterId: 'c-lord',
    facs: [
      { id: 'f-a', name: '甲朝', isPlayer: true, strength: 70, economy: 65, treasury: { money: 10000 } },
      { id: 'f-b', name: '乙国', isPlayer: false, strength: 62, economy: 55, treasury: { money: 9000 } }
    ],
    chars: [
      { id: 'c-lord', name: '甲君', isPlayer: true, alive: true, faction: '甲朝', officialTitle: '君主', loyalty: 100 },
      { id: 'c-a', name: '沈甲', alive: true, faction: '甲朝', officialTitle: '巡抚', loyalty: 75, location: '边城' },
      { id: 'c-b', name: '周乙', alive: true, faction: '乙国', officialTitle: '主将', loyalty: 78, location: '北塞' }
    ],
    armies: [
      { id: 'a-1', name: '边镇军', faction: '甲朝', commander: '沈甲', soldiers: 10000, morale: 75, supply: 80, location: '边城' }
    ],
    parties: [{ id: 'p-1', name: '清流', influence: 48, cohesion: 60 }],
    classes: [{ id: 'cl-1', name: '士绅', satisfaction: 55, influence: 60 }],
    items: [],
    vars: { '边防戒备': { value: 60, min: 0, max: 100, unit: '点' } },
    adminHierarchy: {
      player: { faction: '甲朝', divisions: [{ id: 'd-1', name: '边城', population: 40000, prosperity: 55, children: [] }] }
    },
    provinceStats: { '边城': { governor: '沈甲', prosperity: 55, minxin: 60, corruption: 20 } },
    guoku: { money: 8000, grain: 3000, cloth: 1000 },
    neitang: { money: 2000, grain: 0, cloth: 0 },
    minxin: { trueIndex: 60, revolts: [] },
    corruption: { trueIndex: 22, activeCases: [] },
    activeWars: [],
    treaties: [],
    activeDisasters: [],
    activeEdicts: [],
    activeProjects: [],
    memorials: [],
    currentIssues: [],
    evtLog: [],
    shijiHistory: [{ turn: 2, shizhengji: '上回边城初定，朝野暂安。' }],
    _turnReport: [],
    turnChanges: { variables: [], characters: [] },
    _aiMemory: [],
    _edictTracker: [],
    _playerDirectives: []
  };
  const p = {
    conf: {},
    ai: { key: 'stub-key' },
    scenarios: [{ id: 'test-m3', name: '测试朝代', era: '某朝三年' }],
    playerInfo: { characterName: '甲君', factionName: '甲朝' }
  };
  return { gm, p };
}

function setup(customWorld) {
  const { gm, p } = customWorld || makeBaseWorld();
  const toasts = [];
  let legacyInferCalls = 0;
  let edictActionsCalls = 0;
  const c = boot('https://example.invalid/v1/messages', {
    before: BEFORE,
    after: AFTER,
    globals: {
      GM: gm,
      P: p,
      addEB(type, text) { gm.evtLog.push({ turn: gm.turn, type, text }); },
      SettlementPipeline: { register() {} },
      EndTurnHooks: { register() {}, registerFragment() {} },
      GameHooks: { on() {}, emit() {} },
      checkPersonalityEvolution() {},
      findCharByName(n) { return gm.chars.find((x) => x.name === n) || null; },
      findScenarioById(id) { return p.scenarios.find((s) => s.id === id) || null; },
      saveP() {},
      toast(m) { toasts.push(m); },
      _dbg() {},
      _$(id) { return id === 'launch' ? { style: {} } : null; },
      escHtml(text) { return String(text).replaceAll('<', '&lt;'); },
      deepClone: structuredClone,
      ChronicleSystem: { addMonthDraft() {} },
      generateMemorials() {},
      getTSText(t) { return '第' + t + '回合'; },
      _endTurn_aiInfer() { legacyInferCalls++; throw new Error('裁判模式下绝不应回退调用 _endTurn_aiInfer'); },
      applyEdictActions() { edictActionsCalls++; },
      fetch() { throw new Error('测试禁止真实网络请求'); }
    }
  });
  c._metrics = {
    toasts,
    get legacyInferCalls() { return legacyInferCalls; },
    get edictActionsCalls() { return edictActionsCalls; }
  };
  return c;
}

// 通用桩模型：识别裁判对话与独立史官对话，可注入史官故障或强制不完结
function makeStubCaller(opts) {
  opts = opts || {};
  const historianPrompts = [];
  let judgeRound = 0;

  const call = async (conv, callOpts) => {
    if (callOpts && callOpts.id === 'referee-historian') {
      historianPrompts.push(conv);
      if (opts.historianThrows) throw new Error('模拟史官模型网络超时');
      if (opts.historianBadJson) return { ok: true, text: '这不是合法JSON文本' };
      if (opts.historianInvents) return { ok: true, text: JSON.stringify({ shizhengji: '越期无据文本：两个月后撤军且立约。' }) };
      return { ok: true, text: '<<<标题>>>\n核军储以固边\n<<<时政记>>>\n本期颁令核查边防军储，户部张榜通行，边镇各官奉令查点，限期具报，朝野暂无他事可录。' };
    }

    judgeRound++;
    const firstMsg = (conv.messages[0] && conv.messages[0].text) || '';
    // 从第一条消息里自动解析出所有未办件号
    const ids = [];
    const re = /^- ([A-Za-z0-9_-]+)「([^」]+)」〔未办〕/gm;
    let m;
    while ((m = re.exec(firstMsg)) !== null) ids.push({ id: m[1], title: m[2] });
    const nonFacets = ids.filter((x) => !x.id.startsWith('facet-'));
    const facets = ids.filter((x) => x.id.startsWith('facet-'));

    if (opts.stopIncomplete) {
      return {
        ok: true, stop: 'tool_use', usage: { input: 200, output: 50 },
        assistant: { role: 'assistant', text: '只看案单不结案。', toolCalls: [{ id: 'tc1', name: 'viewDocket', input: {} }] }
      };
    }

    if (judgeRound === 1) {
      const calls = [];
      if (nonFacets.length) calls.push({ id: 'c1', name: 'openMatter', input: { matter: nonFacets[0].id } });
      else calls.push({ id: 'c1', name: 'openMatter', input: { matter: facets[0].id } });
      if (opts.inspectPerson) calls.push({ id: 'c2', name: 'inspect_person', input: { who: opts.inspectPerson } });
      return {
        ok: true, stop: 'tool_use', usage: { input: 300, output: 100 },
        assistant: { role: 'assistant', text: '先调卷查实情。', toolCalls: calls }
      };
    }

    if (judgeRound === 2) {
      const mainMatter = nonFacets.length ? nonFacets[0].id : facets[0].id;
      const calls = [
        { id: 'w1', name: 'registerMeasure', input: { name: '冬防薪炭', unit: '件', min: 0, max: 5000, value: 900, description: '冬防物资储量', owner: '全局', reason: '无冬防物资专账', matter: mainMatter } },
        { id: 'w2', name: 'timeline', input: { action: 'schedule', afterDays: 7, kind: 'due', visibility: 'hidden', title: '绝密暗查期限', matter: mainMatter } },
        { id: 'w3', name: 'message', input: { layer: 'world', text: '朝廷颁令核查边防军储', evidence: '本期颁行令旨', matter: mainMatter } },
        { id: 'w5', name: 'timeline', input: { action: 'schedule', afterDays: 8, kind: 'due', visibility: 'public', title: '排期自由文本不可当成史实', matter: mainMatter } },
        { id: 'w6', name: 'message', input: { layer: 'local', text: '地方风闻仅供当事人参考', evidence: '本期办件', matter: mainMatter } }
      ];
      if (opts.rumorSeed) {
        calls.push({ id: 'w4', name: 'message', input: { layer: 'rumor', text: '绝密风声：有人私通敌营密谋', seeds: [opts.rumorSeed], evidence: '暗探密报', matter: mainMatter } });
      }
      return {
        ok: true, stop: 'tool_use', usage: { input: 400, output: 150 },
        assistant: { role: 'assistant', text: '逐笔落账。', toolCalls: calls }
      };
    }

    if (judgeRound === 3 && !opts.leaveWithoutReview) {
      const calls = [];
      if (nonFacets.length) {
        calls.push({ id: 'cl0', name: 'closeMatter', input: { matter: nonFacets[0].id, account: '已核查令旨并登记冬防薪炭专账、发公开通告。', result: '已办' } });
        for (let i = 1; i < nonFacets.length; i++) {
          calls.push({ id: 'df' + i, name: 'deferMatter', input: { matter: nonFacets[i].id, reason: '余项待下期续核' } });
        }
      }
      facets.forEach((f, idx) => {
        calls.push({
          id: 'cf' + idx,
          name: 'closeMatter',
          input: { matter: f.id, account: '本期无事，因核查依据只可回原卷。', result: '本期无事' }
        });
      });
      return {
        ok: true, stop: 'tool_use', usage: { input: 500, output: 180 },
        assistant: { role: 'assistant', text: '核结全部必办案单与五必审面。', toolCalls: calls }
      };
    }

    return {
      ok: true, stop: 'end_turn', usage: { input: 200, output: 30 },
      assistant: { role: 'assistant', text: '本期案单全结，收工。', toolCalls: [] }
    };
  };

  return { call, historianPrompts };
}

(async function main() {
  // 1. ModeContract 缺省关闭、隔离兼容与设置开关
  await test('ModeContract 缺省仍选 LLM，保留旧 trial 兼容，仅 refereeModeEnabled=true 切入新裁判线', async () => {
    const c = setup();
    const MC = c.TM.Endturn.ModeContract;
    assert.equal(MC.MODES.join(','), 'llm,agent');
    assert.equal(MC.selectedMode(c.P), 'llm');

    // 兼容既有 smoke-referee-turn-gate 契约：旧 experimentalMode='referee' 不绕开显式开关
    c.P.conf.experimentalEnabled = true;
    c.P.conf.experimentalMode = 'referee';
    assert.equal(MC.selectedMode(c.P), 'llm');

    // 显式开启 refereeModeEnabled → 选 referee
    c._toggleRefereeModeEnabled(true);
    assert.equal(c.P.conf.refereeModeEnabled, true);
    assert.equal(MC.selectedMode(c.P), 'referee');

    // 上限设置钳位
    c._setRefereeMeasureCap(250);
    c._setRefereeInsightCap(300);
    assert.equal(c.P.conf.refereeMeasureCap, 250);
    assert.equal(c.P.conf.refereeInsightCap, 300);

    // 关闭即恢复默认
    c._toggleRefereeModeEnabled(false);
    assert.equal(MC.selectedMode(c.P), 'llm');
  });

  // 2. 真实管线接线（plan-prefetch → ai → post-ai-edict）+ 暗事不泄史官 + 跨期承接
  await test('真实管线接线：plan-prefetch 跳过旧预热、ai 走 Harness、暗事与隐秘排期绝不泄入史官、留案与记要跨期承接', async () => {
    const c = setup();
    c.P.conf.refereeModeEnabled = true;
    const stub = makeStubCaller({ inspectPerson: '沈甲', rumorSeed: '沈甲' });
    c.callAIConversation = stub.call;

    const steps = c.TM.Endturn.PipelineSteps.list;
    const stepOf = (name) => steps.find((s) => s.name === name);
    const ctx = {
      input: {
        edicts: { military: '核查边防军储', diplomacy: '留意乙国使团动向' },
        xinglu: '',
        edictActions: { appointments: [{ name: '不应走旧批' }] }
      },
      results: {},
      meta: {}
    };

    // Step 1: plan-prefetch
    await stepOf('plan-prefetch').fn(ctx);
    assert.equal(ctx.meta.aiMode, 'referee');
    assert.equal(ctx.input._planPrefetchKickedOff, true);

    // Step 2: ai（走 TM.Referee.Harness.run + Validity 校验）
    await stepOf('ai').fn(ctx);
    assert.equal(c._metrics.legacyInferCalls, 0, '绝不可调用旧式 _endTurn_aiInfer');
    assert.equal(ctx.meta.endturnValidity.ok, true);
    assert.equal(ctx.meta.aiModeContract.ok, true);
    assert.equal(ctx.results.aiResult.mode, 'referee');
    assert.equal(ctx.results.aiResult.agentMode, false);
    assert.match(ctx.results.refereeCloseout.badge, /结 .* 件，落账 .* 条/);
    assert.ok(ctx.results.refereeCloseout.usage && typeof ctx.results.refereeCloseout.usage.cacheHitRate === 'number', 'closeout 应暴露用量与缓存命中率');
    assert.ok(ctx.results.refereeCloseout.usage.promptTotal > 0);

    // 断言独立史官未见到暗事风声或隐秘排期
    assert.equal(stub.historianPrompts.length, 1);
    const histInput = stub.historianPrompts[0].messages[0].text;
    assert.doesNotMatch(histInput, /私通敌营密谋/, '暗事风声（rumor）绝不可泄入独立史官输入');
    assert.doesNotMatch(histInput, /绝密暗查期限/, '隐秘排期（hidden）绝不可泄入独立史官输入');
    assert.match(histInput, /朝廷颁令核查边防军储/, '公开消息连同内容交给史官');
    assert.match(histInput, /已定期限：排期自由文本不可当成史实（拟于第 \d+ 日，还没有发生）/, '公开排期永远明记为还没发生的事');
    assert.doesNotMatch(histInput, /冬防薪炭|核查依据只可回原卷|已核查令旨并登记/);
    assert.match(histInput, /【前篇末段[^\n]*\n上回边城初定/, '前篇末段只为接文气');
    assert.equal(ctx.results.refereeCloseout.historianFallback, false);
    assert.match(ctx.results.aiResult.shizhengji, /^本期颁令核查边防军储，户部张榜通行/);
    assert.equal(ctx.results.refereeCloseout.landedCount > ctx.results.refereeCloseout.receiptIds.length, true);

    // Step 3: post-ai-edict 不重复走旧 applyEdictActions
    await stepOf('post-ai-edict').fn(ctx);
    assert.equal(c._metrics.edictActionsCalls, 0, '裁判模式不重复执行旧批 applyEdictActions');

    // 跨期承接：留案与记要均已落入 GM，次期案单自动接续
    assert.ok(Array.isArray(c.GM._refereeDeferred) && c.GM._refereeDeferred.length >= 1, '未办非面留案应落入 GM._refereeDeferred');
    assert.ok(c.GM._refereeMemo && c.GM._refereeMemo.summary, '收工记要应落入 GM._refereeMemo');

    c.GM.turn += 1;
    const nextAsm = c.TM.Referee.Casebook.assemble(c.GM, c.P, {});
    assert.ok(nextAsm.docket.items().some((it) => it.from === '留案'), '次期案单应自动承接上次留案');
    assert.match(nextAsm.firstMessage, /上次收工记要/, '次期第一条消息应自动带入上次收工记要');
  });

  // 3. 失败不穿越 LLM + 成史失败不连坐已核验裁决
  await test('裁判未完结显式抛 ModeExecutionError 不穿越旧式；史官故障时保留已落实账并确定性兜底成史', async () => {
    // 3a. 未完结 → 显式报错、不回退 LLM
    const c1 = setup();
    c1.P.conf.refereeModeEnabled = true;
    const badStub = makeStubCaller({ stopIncomplete: true });
    let caught = null;
    try {
      await c1.TM.Referee.Harness.run(
        { input: { edicts: { military: '检阅边军' } }, results: {}, meta: { aiMode: 'referee' } },
        { call: badStub.call, limits: { calls: 1 } }
      );
    } catch (e) { caught = e; }
    assert.ok(caught, '裁判未完结应显式抛错');
    assert.equal(caught.name, 'ModeExecutionError');
    assert.equal(caught.code, 'referee-incomplete');
    assert.equal(c1._metrics.legacyInferCalls, 0);

    // 3b. 史官模型抛异常 → 不连坐裁决（冬防薪炭已落账保留！），确定性兜底成史且 Validity 通过
    const c2 = setup();
    c2.P.conf.refereeModeEnabled = true;
    const histFailStub = makeStubCaller({ historianThrows: true });
    const ctx2 = { input: { edicts: { military: '筹备冬防炭薪' } }, results: {}, meta: { aiMode: 'referee' } };
    await c2.TM.Referee.Harness.run(ctx2, { call: histFailStub.call });
    assert.equal(c2.GM.vars['裁判量·冬防薪炭'].value, 900, '已核验落账的自定义记量绝不可因史官报错丢失');
    assert.equal(ctx2.results.refereeCloseout.historianFallback, true);
    assert.ok(ctx2.results.aiResult.shizhengji.length > 10);
    assert.equal(c2.TM.Endturn.Validity.validateBeforeCommit(ctx2).ok, true);
  });

  await test('传统回合向裁判发送引擎已经锁定的起止日，不重新推算', async () => {
    const c = setup();
    c.P.time = { daysPerTurn: 12 };
    const original = c.TM.SimTime.prepare(c.GM);
    c.P.time.daysPerTurn = 30;
    const stub = makeStubCaller();
    let firstMessage = '';
    const call = async (conv, options) => {
      if (!firstMessage) firstMessage = JSON.stringify(conv.messages);
      return stub.call(conv, options);
    };
    await c.TM.Referee.Harness.run({ input: {}, results: {}, meta: {} }, { call, skipHistorianModel:true });
    assert.match(firstMessage, new RegExp('传统回合（第 ' + original.fromDay + ' 日 → 第 ' + original.toDay + ' 日）'));
  });

  await test('同一正式事务存史：公开回执进入史卷和桌面分卷，试验仍遮蔽，日钟只进位一次', async () => {
    const c = setup();
    c.P.conf.refereeModeEnabled = true;
    c.P.time = { year: 840, startMonth: 1, startDay: 1 };
    c.GM.saveName = 'formal-test';
    c.tianming = { isDesktop: true };
    c.TM.PerspectiveInfer = { isSovereignMode: () => true, applyPerspectiveOutcome() {} };
    c._composeShijiHtml = () => { throw Error('正式裁判正文绝不能从旧全局分卷补料'); };
    c.GM._turnAiResults = { legacy: '仅供识别的旧批' };
    c._endTurn_saveSnapshot = async () => true;
    c._endTurn_render = () => {};
    // This fixture isolates the real history finalizer; the separate
    // smoke-referee-m3-political-ledger suite runs the actual accounting prelude.
    const aiNamespace = c.TM.Endturn.AI = c.TM.Endturn.AI || {};
    const apply = aiNamespace.apply = aiNamespace.apply || {};
    apply.advancePoliticalLedger = () => {};
    apply.settlePoliticalLedger = () => {};
    const clock = c.TM.Clock.ensure(c.GM);
    const seq = clock.inferenceSeq;
    const txn = { gmRef: c.GM, pRef: c.P, loadGen: 0, turn: c.GM.turn };
    const ctx = { input: { edicts: { military: '仅供识别的诏令原稿' } }, results: {}, meta: {
      transaction: txn, clockDriven: true,
      clockWindow: { fromDay: 45, toDay: 60, elapsedDays: 15 }
    } };
    c.callAIConversation = makeStubCaller({ historianInvents: true }).call;
    const ai = c.TM.Endturn.PipelineSteps.list.find(step => step.name === 'ai');
    await ai.fn(ctx);
    assert.equal(clock.inferenceSeq, seq, '裁判不提前进位，统一交给正式提交');
    assert.equal(ctx.results.refereeCloseout.historianFallback, true);
    assert.equal(ctx.meta.deferredIssues[0].stage, 'referee-historian');
    assert.doesNotMatch(ctx.results.aiResult.shizhengji, /越期无据文本/);
    const args = c.TM.Endturn.Validity.renderArgs(ctx);
    assert.equal(args.at(-1).source, 'referee-formal-receipts');
    assert.throws(() => c._endTurn_finalizeRecords(...args.slice(0, -1), { ...args.at(-1) }), /同事务公开回执/);
    args[0] = '另一条不入史的正文';
    ctx.meta.turnRenderArgs = args;
    assert.equal(await c._tmFinalizeEndTurnTransaction(ctx, txn), true);
    assert.equal(clock.inferenceSeq, seq + 1);
    assert.equal(txn.committed, true);
    const row = c.GM.shijiHistory.at(-1);
    assert.equal(row.generatedBy, 'endturn.referee-formal-receipts');
    assert.equal(row.shizhengji, ctx.results.aiResult.shizhengji);
    assert.equal(row.szjTitle, ctx.results.aiResult.szjTitle);
    assert.match(row.html, /朝廷颁令核查边防军储/);
    assert.doesNotMatch(JSON.stringify(row), /隔离原稿|另一条不入史|仅供识别的旧批|越期无据文本/);
    assert.equal(row.refereeReceipts.length, 2);
    assert.equal(c.TM.Referee.PublicHistory.publicTurn(row), row, '载入后仍保留真正的正式史录');
    assert.equal(ctx.meta.turnPresentation.turnData.aiResults.refereeReceipts.length, 2);
    assert.doesNotMatch(JSON.stringify(ctx.meta.turnPresentation.turnData.aiResults), /仅供识别/);

    c._composeShijiHtml = undefined;
    const trial = c._endTurn_finalizeRecords(...args.slice(0, -1), { source: 'referee-receipts', refereeReceipts: [{ receipt: 'r9' }] });
    assert.equal(c.GM.shijiHistory.at(-1).shizhengji, c.TM.Referee.PublicHistory.text);
    assert.equal(trial.turnData.aiResults.refereeReceipts.length, 0);
  });

  await test('收工闸自动留案不冒充五面已核：面按未成记；已落了账的件不回滚，留到下回接着办，落过的账随件带去', async () => {
    for (const landed of [false, true]) {
      const c = setup();
      const ctx = { input: landed ? { edicts: { military: '核验待办' } } : {}, results: {}, meta: { aiMode: 'referee' } };
      const stub = makeStubCaller({ leaveWithoutReview: true });
      const call = landed ? stub.call : async () => ({
        ok: true, stop: 'end_turn', usage: { input: 10, output: 10 },
        assistant: { role: 'assistant', text: '建议先收工。', toolCalls: [] }
      });
      await c.TM.Referee.Harness.run(ctx, { call, skipHistorianModel: true });
      const out = ctx.results.refereeCloseout;
      assert.equal(out.docketSummary.closed, 0);
      assert.equal(out.docketSummary.deferred, landed ? 1 : 0);
      assert.equal(out.docketSummary.failed, 5);
      assert.equal(out.unverifiedFacets.length, 5);
      assert.equal(c.GM._refereeDeferred.length, landed ? 1 : 0);
      if (landed) {
        assert.match(c.GM._refereeDeferred[0].landed[0], /冬防薪炭/);
        const next = c.TM.Referee.Casebook.buildDocket(c.GM, c.P, { includeFacets: false }), id = next.docket.items().find((x) => x.from === '留案').id;
        assert.match(next.dossiers[id].materials.join('\n'), /上回已经落了的账，别再落一遍[\s\S]*冬防薪炭/);
      }
      assert.match(out.badge, /已核结 0\/\d+ 件/);
      assert.match(ctx.results.aiResult.shizhengji, /5 个必审面未获核验/);
      assert.equal(c.TM.Endturn.Validity.validateBeforeCommit(ctx).ok, true, '未核验如实提示，不撤已验证的结果');
      if (landed) assert.equal(c.GM.vars['裁判量·冬防薪炭'].value, 900);
    }
  });

  await test('公开大事核验入史：严格凭公开事件簿与稳定编号/前后实账互证，未公开地方状态、同名顶替与空战讲和全部拦截', async () => {
    const c = setup();
    const g = c.GM;
    const turn = g.turn;

    // 真实实时世界与公开 evtLog 凭据（模拟正式写口落账后的世界状态）
    g.facs.push({ id: 'f-c', name: '戊部', strength: 45, liege: '' });
    g.facs.push({ id: 'f-new', name: '丙镇', strength: 40 });
    g.facs.push({ id: 'f-dead', name: '丁部', dissolved: true });
    g.chars.push({ id: 'c-lord-impostor', name: '甲君', faction: '甲朝', alive: true }); // 同名不同 ID 顶替者
    g.facs[0].leader = '甲君';
    g.facs[0].leaderId = 'c-lord';
    g.activeWars.push({ id: 'w-1', attacker: '甲朝', defender: '乙国', status: 'active', startTurn: turn });
    g.treaties.push(
      { id: 'tr-1', type: 'trade', typeName: '互市之约', parties: ['甲朝', '乙国'], status: 'active', signedTurn: turn },
      { id: 'tr-peace', type: 'truce', typeName: '停战之约', parties: ['甲朝', '戊部'], status: 'active', signedTurn: turn },
      { id: 'tr-peace-only', type: 'truce', typeName: '停战之约', parties: ['乙国', '戊部'], status: 'active', signedTurn: turn }
    );
    // 未公开的内部地方账：不入 evtLog，不得渗入公开史录
    g._routeDisruptions = [{ id: 'post:f-a:d-1:3:0', divisionId: 'd-1', side: 'f-a', from: '边城', resolved: false }];
    g.adminHierarchy.player.divisions[0].statusEffects = [{ id: 'fx-drought', source: 'ai', kind: 'disaster', name: '秋旱' }];
    c.TM.RegionStatus = { list: (div) => (div && Array.isArray(div.statusEffects) ? div.statusEffects : []) };

    // 官方写口落账同步写入的公开 evtLog 凭据
    g.evtLog.push(
      { turn, type: '外交', text: '甲朝以"边衅"为由向乙国宣战' },
      { turn, type: '外交', text: '甲朝与乙国缔结互市之约（期限12回合）' },
      { turn, type: '外交', text: '甲朝与戊部停战，至第10回合' },
      { turn, type: '外交', text: '甲朝与戊部缔结停战之约（期限6回合）' },
      { turn, type: '外交', text: '乙国与戊部缔结停战之约（期限6回合）' },
      { turn, type: '外交', text: '丙镇与丁部停战，至第10回合' },
      { turn, type: '继承', text: '【甲朝】旧君→甲君(平稳承袭)' },
      { turn, type: '势力', text: '【新势力竖起】丙镇成立（藩镇）' },
      { turn, type: '势力', text: '【势力覆灭】丁部（被征服）' }
    );

    const bookRows = [
      // 合法可互证公开事实（稳定 ID + 前后实账 + 本期公开 evtLog 凭据）
      { receipt: 'r1', tool: 'diplomacy', field: 'faction_war_declare', kind: '宣战', sides: [{ id: 'f-a', name: '甲朝' }, { id: 'f-b', name: '乙国' }], row: { attacker: '甲朝', defender: '乙国' }, reason: '私密理由不可入史' },
      { receipt: 'r2', tool: 'diplomacy', field: 'faction_pact_make', kind: '立约', sides: [{ id: 'f-a', name: '甲朝' }, { id: 'f-b', name: '乙国' }], pact: { type: 'trade', typeName: '互市之约' }, row: { from: '甲朝', to: '乙国', fromId: 'f-a', toId: 'f-b' }, reason: '条约私密备注' },
      { receipt: 'r3', tool: 'diplomacy', field: 'faction_war_peace', kind: '讲和', sides: [{ id: 'f-a', name: '甲朝' }, { id: 'f-c', name: '戊部' }], ended: [{ id: 'w-old', attacker: '甲朝', defender: '戊部' }], pact: { type: 'truce', typeName: '停战之约' }, row: { from: '甲朝', to: '戊部', fromId: 'f-a', toId: 'f-c' } },
      { receipt: 'r4', tool: 'succession', faction: { id: 'f-a', name: '甲朝' }, heir: { id: 'c-lord', name: '甲君' }, was: '旧君' },
      { receipt: 'r5', tool: 'establish', faction: { id: 'f-new', name: '丙镇' } },
      { receipt: 'r6', tool: 'fall', faction: { id: 'f-dead', name: '丁部' } },

      // 必须严格拦截：未公开的地方状态/驿路/静默易主（无公开广播凭据）
      { receipt: 'r7', tool: 'territory', division: 'd-1', to: 'f-a', reason: '易主私密说明' },
      { receipt: 'r8', tool: 'postRoute', region: 'd-1', side: 'f-a', id: 'post:f-a:d-1:3:0', action: 'block', reason: '阻路私密说明' },
      { receipt: 'r9', tool: 'regionStatus', region: 'd-1', action: 'add', status: { id: 'fx-drought', kind: 'disaster', name: '秋旱' }, reason: '灾异私密说明' },
      // 必须严格拦截：同名不同 ID 继位顶替者
      { receipt: 'r10', tool: 'succession', faction: { id: 'f-a', name: '甲朝' }, heir: { id: 'c-lord-impostor', name: '甲君' }, was: '旧君' },
      // 必须严格拦截：空战争列表且无 ended / 停战约的伪造讲和
      { receipt: 'r11', tool: 'diplomacy', kind: '讲和', sides: [{ id: 'f-b', name: '乙国' }, { id: 'f-c', name: '戊部' }] },
      // 必须严格拦截：串拼他方已结战争（乙国与戊部虽有停战约与缔结公告，但 ended 给的是丙镇与丁部的战争）
      { receipt: 'r17', tool: 'diplomacy', field: 'faction_war_peace', kind: '讲和', sides: [{ id: 'f-b', name: '乙国' }, { id: 'f-c', name: '戊部' }], ended: [{ id: 'w-cd', attacker: '丙镇', defender: '丁部' }], pact: { type: 'truce', typeName: '停战之约' }, row: { from: '乙国', to: '戊部', fromId: 'f-b', toId: 'f-c' } },
      // 必须严格拦截：ended 只有裸编号、未绑定两方攻守名号
      { receipt: 'r18', tool: 'diplomacy', field: 'faction_war_peace', kind: '讲和', sides: [{ id: 'f-b', name: '乙国' }, { id: 'f-c', name: '戊部' }], ended: [{ id: 'w-bare' }], pact: { type: 'truce', typeName: '停战之约' } },
      // 必须严格拦截：缺少该场战争对应的「乙国与戊部停战」公开停战公告（仅有缔结停战之约）
      { receipt: 'r19', tool: 'diplomacy', field: 'faction_war_peace', kind: '讲和', sides: [{ id: 'f-b', name: '乙国' }, { id: 'f-c', name: '戊部' }], ended: [{ id: 'w-bc', attacker: '乙国', defender: '戊部' }], pact: { type: 'truce', typeName: '停战之约' } },
      // 必须严格拦截：row 载荷双方编号与 sides 不一致的串拼讲和
      { receipt: 'r20', tool: 'diplomacy', field: 'faction_war_peace', kind: '讲和', sides: [{ id: 'f-a', name: '甲朝' }, { id: 'f-c', name: '戊部' }], ended: [{ id: 'w-old', attacker: '甲朝', defender: '戊部' }], pact: { type: 'truce', typeName: '停战之约' }, row: { from: '甲朝', to: '戊部', fromId: 'f-a', toId: 'f-b' } },
      // 必须严格拦截：无公开 evtLog 凭据的称臣、关系暗漂、人物心性、未互证伪造宣战与未解除伪造毁约
      { receipt: 'r12', tool: 'diplomacy', kind: '称臣', sides: [{ id: 'f-c', name: '戊部' }, { id: 'f-a', name: '甲朝' }] },
      { receipt: 'r13', tool: 'diplomacy', kind: '交恶', sides: [{ id: 'f-a', name: '甲朝' }, { id: 'f-b', name: '乙国' }] },
      { receipt: 'r14', tool: 'person', who: '沈甲', reason: '暗中怨怼' },
      { receipt: 'r15', tool: 'diplomacy', kind: '宣战', sides: [{ id: 'f-b', name: '乙国' }, { id: 'f-a', name: '甲朝' }] },
      { receipt: 'r16', tool: 'diplomacy', kind: '毁约', sides: [{ id: 'f-a', name: '甲朝' }, { id: 'f-b', name: '乙国' }], broke: [{ id: 'tr-1' }] }
    ];
    const fakeAsm = { writes: { book: { list: () => bookRows, size: () => bookRows.length } } };

    let fencedPrompt = '';
    const histFenced = await c.TM.Referee.Harness.compileHistory(g, { meta: {} }, fakeAsm, {
      historianCall: async (conv) => { fencedPrompt = conv.messages[0].text; return { ok: false }; }
    }, { summary: { total: 6, closed: 6 }, unverifiedFacets: [] });
    assert.deepEqual(Array.from(histFenced.visibleReceipts, (r) => r.id), ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
    assert.doesNotMatch(fencedPrompt, /私密理由|条约私密|易主私密|阻路私密|灾异私密|暗中怨怼|秋旱|驿路受阻|归属易主/);
    assert.match(histFenced.result.shizhengji, /甲朝向乙国正式宣战/);
    assert.match(histFenced.result.shizhengji, /甲朝与乙国正式订立「互市之约」/);
    assert.match(histFenced.result.shizhengji, /甲朝与戊部正式讲和息兵/);
    assert.match(histFenced.result.shizhengji, /甲朝更易首领，由甲君继位掌政/);
    assert.match(histFenced.result.shizhengji, /天下新立势力「丙镇」/);
    assert.match(histFenced.result.shizhengji, /势力「丁部」覆亡/);
    assert.doesNotMatch(histFenced.result.shizhengji, /乙国与戊部正式讲和|秋旱|驿路受阻|归属易主/);

    // 静默回合（仅有内账落账、无公开大事）：给出自然可读摘要且绝不泄露内账细节
    const quietAsm = { writes: { book: { list: () => [{ receipt: 'r1', tool: 'person', who: '沈甲', secret: '内部密事' }], size: () => 1 } } };
    const quietHist = await c.TM.Referee.Harness.compileHistory(g, { meta: {} }, quietAsm, { skipHistorianModel: true }, { summary: { total: 6, closed: 6 }, unverifiedFacets: [] });
    assert.match(quietHist.result.shizhengji, /朝野平安，无大事可录/);
    assert.doesNotMatch(quietHist.result.shizhengji, /沈甲|内部密事/);
  });

  await test('正式写口端到端成史：真调用 diplomacy/succession/establish/fall 落账并自动互证入史，不泄自由缘由正文', async () => {
    const e2eBefore = [
      'tm-sim-time.js', 'tm-timeline.js', 'tm-clock.js', 'tm-utils.js', 'tm-dynamic-systems.js',
      'tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js', 'tm-change-queue.js',
      'tm-indices.js', 'tm-relations.js', 'tm-faction-perspective.js', 'tm-faction-membership.js',
      'tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js',
      'generated/tm-ai-change-applier.bundle.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js',
      'tm-endturn-mode-contract.js', 'tm-endturn-validity.js', 'tm-endturn-reliability.js'
    ];
    const e2eAfter = [
      'tm-political-actions.js', 'tm-vassal-ledger.js', 'tm-feudal.js', 'tm-feudal-warfare.js',
      'tm-faction-diplomacy.js', 'tm-referee-paths.js', 'tm-referee-ledgers.js', 'tm-referee-writes.js', 'tm-referee-write-faction.js',
      'tm-referee-write-timeline.js', 'tm-referee-write-message.js', 'tm-referee-write-edit.js', 'tm-referee-write-fallback.js',
      'tm-referee-read-tools.js', 'tm-referee-prompt.js', 'tm-referee-orders.js', 'tm-referee-casebook.js',
      'tm-referee-historian.js',
      'tm-referee-harness.js', 'tm-referee-history.js'
    ];
    const gm = {
      turn: 4, simDay: 120, sid: 'sc-e2e-chronicle', _campaignId: 'camp-e2e', _timelineId: 'tl-e2e',
      playerCharacterId: 'c-p',
      chars: [
        { id: 'c-p', name: '甲帝', isPlayer: true, alive: true, officialTitle: '君主', faction: '甲朝' },
        { id: 'c-b1', name: '乙旧主', alive: true, title: '国主', faction: '乙国' },
        { id: 'c-b2', name: '乙嗣君', alive: true, title: '世子', faction: '乙国' },
        { id: 'c-b2-dup', name: '乙嗣君', alive: true, title: '宗室', faction: '甲朝' },
        { id: 'c-new', name: '丙帅', alive: true, title: '节度', faction: '乙国' },
        { id: 'c-d', name: '丁酋', alive: true, title: '酋长', faction: '丁部' }
      ],
      facs: [
        { id: 'f-a', name: '甲朝', leader: '甲帝', leaderId: 'c-p', isPlayer: true, strength: 80, economy: 70, cohesion: { political: 60, military: 60 } },
        { id: 'f-b', name: '乙国', leader: '乙旧主', leaderId: 'c-b1', strength: 65, economy: 60, succession: { rule: 'primogeniture', designatedHeir: '', stability: 50 }, historicalEvents: [] },
        { id: 'f-d', name: '丁部', leader: '丁酋', leaderId: 'c-d', strength: 25, economy: 20, historicalEvents: [] }
      ],
      armies: [], parties: [], classes: [], items: [], vars: {},
      adminHierarchy: {}, provinceStats: {}, _provinceToFaction: {},
      guoku: { money: 5000, grain: 2000 }, neitang: { money: 1000 },
      minxin: { trueIndex: 55, revolts: [] }, corruption: { trueIndex: 20, activeCases: [] },
      activeWars: [], treaties: [], activeDisasters: [], activeEdicts: [], activeProjects: [],
      memorials: [], currentIssues: [], evtLog: [], shijiHistory: [], qijuHistory: [],
      _turnReport: [], turnChanges: { variables: [], characters: [] }, _aiMemory: [], _edictTracker: [], _playerDirectives: []
    };
    const c = boot('http://127.0.0.1:9/v1/messages', {
      before: e2eBefore,
      after: e2eAfter,
      globals: {
        GM: gm,
        P: { conf: { refereeModeEnabled: true }, ai: { key: 'k' }, scenarios: [{ id: gm.sid, name: '端到端测试局' }] },
        addEB(type, text) { gm.evtLog.push({ turn: gm.turn, type, text }); },
        getTSText(t) { return '第' + t + '回合'; },
        escHtml: String,
        deepClone: structuredClone,
        findCharByName(n) { return gm.chars.find((x) => x.name === n) || null; },
        _dbg() {}, toast() {}, saveP() {},
        checkPersonalityEvolution() {},
        addTurnReport(e) { gm._turnReport.push(Object.assign({ turn: gm.turn }, e)); },
        SettlementPipeline: { register() {} },
        EndTurnHooks: { register() {}, registerFragment() {} },
        GameHooks: { on() {}, emit() {} }
      }
    });
    if (typeof c.buildIndices === 'function') c.buildIndices();

    let round = 0;
    let histInput = '';
    const call = async (conv, opts) => {
      if (opts && opts.id === 'referee-historian') {
        histInput = conv.messages[0].text;
        return { ok: true, text: '<<<时政记>>>\n' + histInput.split('\n').filter((l) => l.startsWith('· ') || l.startsWith('   账上落实')).join('\n') };
      }
      round++;
      if (round === 1) {
        return {
          ok: true, stop: 'tool_use', usage: { input: 200, output: 80 },
          assistant: {
            role: 'assistant', text: '先查各方现值。',
            toolCalls: [
              { id: 't1', name: 'openMatter', input: { matter: 'm1' } },
              { id: 't2', name: 'inspect_faction', input: { faction: 'f-a' } },
              { id: 't3', name: 'inspect_faction', input: { faction: 'f-b' } },
              { id: 't4', name: 'inspect_faction', input: { faction: 'f-d' } },
              { id: 't5', name: 'inspect_relation', input: { a: 'f-a', b: 'f-b' } },
              { id: 't6', name: 'inspect_person', input: { who: 'c-b2' } },
              { id: 't7', name: 'inspect_person', input: { who: 'c-new' } }
            ]
          }
        };
      }
      if (round === 2) {
        return {
          ok: true, stop: 'tool_use', usage: { input: 300, output: 120 },
          assistant: {
            role: 'assistant', text: '依次落宣战、关系暗漂、继统、立国、灭亡。',
            toolCalls: [
              { id: 'w1', name: 'diplomacy', input: { faction: 'f-a', other: 'f-b', kind: '宣战', reason: '绝密战前密议原文不得入史' } },
              { id: 'w2', name: 'diplomacy', input: { faction: 'f-a', other: 'f-b', kind: '交恶', degree: '轻', reason: '私下冷淡不得入史' } },
              { id: 'w3', name: 'succession', input: { faction: 'f-b', heir: 'c-b2', how: '平稳承袭', reason: '乙国宫闱密语不得入史' } },
              { id: 'w4', name: 'establish', input: { name: '丙镇', type: '藩镇', leader: 'c-new', reason: '丙帅私下密谋自立不得入史' } },
              { id: 'w5', name: 'fall', input: { faction: 'f-d', how: '被征服', by: 'f-a', reason: '丁部密档不得入史' } }
            ]
          }
        };
      }
      if (round === 3) {
        return {
          ok: true, stop: 'tool_use', usage: { input: 320, output: 100 },
          assistant: {
            role: 'assistant', text: '再查战况后正式讲和。',
            toolCalls: [
              { id: 'r_rel', name: 'inspect_relation', input: { a: 'f-a', b: 'f-b' } }
            ]
          }
        };
      }
      if (round === 4) {
        return {
          ok: true, stop: 'tool_use', usage: { input: 340, output: 120 },
          assistant: {
            role: 'assistant', text: '讲和停兵并结案。',
            toolCalls: [
              { id: 'w6', name: 'diplomacy', input: { faction: 'f-a', other: 'f-b', kind: '讲和', reason: '密约条款细节不得入史' } },
              { id: 'cl1', name: 'closeMatter', input: { matter: 'm1', account: '各方战和、继统、立国与灭亡均按实账核结。', result: '已办' } },
              { id: 'cf1', name: 'closeMatter', input: { matter: 'facet-diplomacy', account: '见战和实账。', result: '已办' } },
              { id: 'cf2', name: 'closeMatter', input: { matter: 'facet-military', account: '本期无其余军情。', result: '本期无事' } },
              { id: 'cf3', name: 'closeMatter', input: { matter: 'facet-fiscal', account: '本期无其余财计。', result: '本期无事' } },
              { id: 'cf4', name: 'closeMatter', input: { matter: 'facet-personnel', account: '见乙国继统与丙镇新立。', result: '已办' } },
              { id: 'cf5', name: 'closeMatter', input: { matter: 'facet-livelihood', account: '本期无其余民生异动。', result: '本期无事' } }
            ]
          }
        };
      }
      return { ok: true, stop: 'end_turn', usage: { input: 100, output: 20 }, assistant: { role: 'assistant', text: '收工。', toolCalls: [] } };
    };

    const ctx = { input: { edicts: { diplomacy: '与乙国宣战后议和，并定周边诸部' } }, results: {}, meta: { aiMode: 'referee' } };
    await c.TM.Referee.Harness.run(ctx, { call, historianCall: call, skipPoliticalAdvance: true });

    const out = ctx.results.aiResult;
    assert.equal(ctx.results.refereeCloseout.historianFallback, false, '端到端真实写口应产出合法公开回执并由史官编次');
    // 宣战之后在同一回合讲和，w1 战事已被讲和了结（不再活跃），讲和/继统/立国/灭亡四项经前后实账+公开evtLog全部入史！
    assert.match(out.shizhengji, /甲朝与乙国正式讲和息兵/);
    assert.match(out.shizhengji, /乙国更易首领，由乙嗣君继位掌政/);
    assert.match(out.shizhengji, /天下新立势力「丙镇」/);
    assert.match(out.shizhengji, /势力「丁部」覆亡/);
    assert.doesNotMatch(histInput + '\n' + out.shizhengji, /绝密战前密议|私下冷淡|宫闱密语|密谋自立|丁部密档|密约条款细节|交恶/, '任何模型自由缘由正文与关系暗漂都不得渗入史官或史录');
  });

  // 4. 三部官方剧本（天启七年、绍宋、晚唐）真实数据加载 + 新旧两窗口（传统回合 + 日钟窗口）端到端实跑
  const officialSpecs = [
    { file: '天启七年·九月（官方）.json', id: 'sc-tianqi7-1627', clockDriven: false, edict: '核查边镇钱粮与军备实数' },
    { file: '绍宋·建炎元年八月（官方）.json', id: 'sc-shaosong-1127', clockDriven: true, edict: '清点江淮军储与驿路通阻' },
    { file: '晚唐·开成五年（官方）.json', id: 'sc-tang840-840', clockDriven: false, edict: '核验各镇奏报与府库收支' }
  ];

  for (const spec of officialSpecs) {
    await test('官方剧本端到端验证：' + spec.file + (spec.clockDriven ? '（日钟推演窗口）' : '（传统回合）'), async () => {
      const fp = path.join(ROOT, 'scenarios', spec.file);
      assert.ok(fs.existsSync(fp), '缺少官方剧本文件：' + fp);
      const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
      const sc = Array.isArray(raw.scenarios) ? raw.scenarios[0] : raw;
      assert.ok(sc && Array.isArray(sc.characters) && sc.characters.length > 0, '剧本应含真实人物');

      const facs = (sc.factions || []).map((f, i) => Object.assign({ id: f.id || ('f-' + i) }, f));
      const chars = sc.characters.slice(0, 40).map((ch, i) => Object.assign({
        id: ch.id || ('ch-' + i), alive: ch.alive !== false
      }, ch));
      const playerChar = chars.find((ch) => ch.isPlayer) || chars[0];
      playerChar.isPlayer = true;
      const seedChar = chars.find((ch) => ch !== playerChar && ch.alive !== false) || playerChar;

      const gm = {
        turn: 1,
        simDay: 30,
        sid: sc.id || spec.id,
        playerCharacterId: playerChar.id,
        facs: facs,
        chars: chars,
        armies: (sc.armies || []).slice(0, 12).map((a, i) => Object.assign({ id: a.id || ('a-' + i) }, a)),
        parties: (sc.parties || []).slice(0, 8),
        classes: (sc.classes || []).slice(0, 8),
        items: [],
        vars: {},
        adminHierarchy: sc.adminHierarchy || {},
        provinceStats: {},
        guoku: { money: 10000, grain: 5000, cloth: 2000 },
        neitang: { money: 3000, grain: 0, cloth: 0 },
        minxin: { trueIndex: 55, revolts: [] },
        corruption: { trueIndex: 30, activeCases: [] },
        activeWars: [],
        treaties: [],
        activeDisasters: [],
        activeEdicts: [],
        activeProjects: [],
        memorials: [],
        currentIssues: [],
        evtLog: [],
        shijiHistory: [],
        _turnReport: [],
        turnChanges: { variables: [], characters: [] },
        _aiMemory: [],
        _edictTracker: [],
        _playerDirectives: []
      };
      const p = {
        conf: { refereeModeEnabled: true },
        ai: { key: 'stub-key' },
        scenarios: [{ id: gm.sid, name: sc.name || spec.file, era: sc.era || sc.dynasty || '', postSystem: sc.postSystem }],
        playerInfo: { characterName: playerChar.name, factionName: (facs[0] && facs[0].name) || '' }
      };

      const c = setup({ gm, p });
      const stub = makeStubCaller({ inspectPerson: seedChar.id, rumorSeed: seedChar.id });
      const ctx = {
        input: { edicts: { political: spec.edict } },
        results: {},
        meta: {
          aiMode: 'referee',
          clockDriven: spec.clockDriven,
          clockWindow: spec.clockDriven ? { fromDay: 15, toDay: 30, elapsedDays: 15, monthlySeq: 0, scale: { scale: 'medium' } } : null
        }
      };

      await c.TM.Referee.Harness.run(ctx, { call: stub.call });
      assert.equal(ctx.results.aiResult.mode, 'referee');
      assert.equal(c.TM.Endturn.Validity.validateBeforeCommit(ctx).ok, true);
      assert.equal(c.GM.vars['裁判量·冬防薪炭'].value, 900);
      assert.ok(ctx.results.refereeCloseout.landedCount >= 3);
      assert.doesNotMatch(stub.historianPrompts[0].messages[0].text, /私通敌营密谋/);
    });
  }

  console.log('[smoke-referee-m3] ' + pass + ' pass / ' + fail + ' fail');
  if (fail > 0) process.exit(1);
})().catch((e) => {
  console.error('FATAL:', e && e.stack || e);
  process.exit(1);
});
