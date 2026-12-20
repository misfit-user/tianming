#!/usr/bin/env node
// scripts/smoke-core-fixes-regression.js
// 覆盖 6 项独立核心缺陷修复的可执行回归冒烟（零源码字符串断言）：
//   1. 无密钥模式边患与党派 AI 判线 + 边患读档过期丢弃
//   2. AI 对话终止信号解析（Gemini finishReason 优先级 + OpenAI 兼容 Anthropic content[] 块）
//   3. 廷议/御前异步插话换厅/读档防串台 + 问对延迟关窗竞态守卫
//   4. 皇威漏损走正式国库账本记账（同回合幂等 + 异常旧档安全降级）
//   5. 赈济诏令跨朝代货币单位防混扣（含含数字/单位地名与多金额防误扣）
//   6. 新界面书案直答到期本地现场约见（discuss / discuss_response + 过期/重复提交防护）
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert/strict');
const { dailyFixture } = require('./lib-npc-daily-fixture');

const WEB = path.resolve(__dirname, '..');

function loadFile(ctx, name) {
  vm.runInContext(fs.readFileSync(path.join(WEB, name), 'utf8'), ctx, { filename: name });
}

let passed = 0, failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('PASS ' + name);
  } catch (err) {
    failed++;
    console.error('FAIL ' + name + ': ' + (err && err.stack || err));
  }
}

// =========================================================================
// 1. 边患 & 党派无密钥模式判线 + 读档过期丢弃
// =========================================================================
function makeBorderCtx(opts) {
  const jobs = [];
  let aiCalls = 0;
  let resolveAI = null;
  const eb = [];
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date, Promise,
    parseInt, parseFloat, isNaN, isFinite,
    _tmLoadGen: 1,
    P: {
      ai: opts.primary || { key: '', url: '', model: '' },
      conf: { borderInvasionEnabled: true },
      playerInfo: { factionName: '大明' }
    },
    _useSecondaryTier: () => !!opts.useSecondary,
    _getAITier: (tier) => (tier === 'secondary' ? (opts.secondary || { key: '', url: '' }) : (opts.primary || { key: '', url: '' })),
    _tmPlayerFactionName: () => '大明',
    TM: {
      Factions: {
        relationTo: (f) => Number(f.rel != null ? f.rel : -80)
      }
    },
    IntegrationBridge: {
      getLeafDivisions: (ah) => (ah && ah.player && ah.player.divisions) || []
    },
    addEB: (cat, msg) => eb.push({ cat, msg }),
    _enqueuePostTurnJob: (name, fn) => jobs.push({ name, fn }),
    extractJSON: (raw) => { try { return JSON.parse(raw); } catch (_) { return null; } },
    callAI: async () => {
      aiCalls++;
      if (opts.holdAI) {
        return await new Promise((resolve) => { resolveAI = resolve; });
      }
      return JSON.stringify({
        actions: [{ faction: '后金', action: 'invade', target: '辽东', reason: '趁虚入寇', soldiers: 35000 }]
      });
    },
    GM: {
      turn: 3,
      eraName: '天启',
      armies: [],
      facs: [{ id: 'f_jin', name: '后金', rel: -85, strength: 70 }],
      adminHierarchy: {
        player: {
          divisions: [{ id: 'r_ld', name: '辽东', borderRisk: 82 }]
        }
      },
      huangwei: { index: 55 }
    }
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadFile(ctx, 'tm-border-invasion.js');
  return {
    ctx, jobs, eb,
    getAiCalls: () => aiCalls,
    releaseAI: (val) => { if (resolveAI) resolveAI(val); }
  };
}

function makePartyCtx(opts) {
  const jobs = [];
  let aiCalls = 0;
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date, Promise,
    parseInt, parseFloat, isNaN, isFinite,
    P: {
      ai: opts.primary || { key: '', url: '', model: '' },
      conf: { partyInferenceEnabled: true }
    },
    _useSecondaryTier: () => !!opts.useSecondary,
    _getAITier: (tier) => (tier === 'secondary' ? (opts.secondary || { key: '', url: '' }) : (opts.primary || { key: '', url: '' })),
    addEB() {},
    uid: () => 'id1',
    _enqueuePostTurnJob: (name, fn) => jobs.push({ name, fn }),
    extractJSON: (raw) => { try { return JSON.parse(raw); } catch (_) { return null; } },
    callAI: async (prompt) => {
      aiCalls++;
      if (String(prompt).indexOf('立身份') >= 0 || String(prompt).indexOf('creed') >= 0) {
        return JSON.stringify({
          parties: [{ name: '东林党', creed: '正心诚意', style: '清议直谏', goal: '清肃朝纲', redline: '不与阉党同流' }]
        });
      }
      return JSON.stringify({
        actions: [{ party: '东林党', type: 'propaganda', summary: '士林清议', influenceDelta: 3 }]
      });
    },
    GM: {
      turn: 4,
      eraName: '天启',
      memorials: [],
      chars: [{ id: 'c1', name: '杨涟', alive: true, party: '东林党', officialTitle: '左副都御史' }],
      parties: [
        { id: 'p1', name: '东林党', status: 'active', influence: 60, cohesion: 70, standing: 'opposition', leader: '杨涟' }
      ],
      classes: []
    }
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadFile(ctx, 'tm-party-inference.js');
  return { ctx, jobs, getAiCalls: () => aiCalls };
}

// =========================================================================
// 2. AI 对话终止信号解析（Gemini + OpenAI-compat Anthropic content[]）
// =========================================================================
function makeAiConvCtx(aiCfg, payload) {
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date, Promise,
    parseInt, parseFloat, isNaN, isFinite,
    AbortController, AbortSignal, TextDecoder, TextEncoder, Response, Headers, URL, performance,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem() { return null; }, setItem() {} },
    fetch: async () => new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    P: { ai: Object.assign({ key: 'k', temp: 0.5 }, aiCfg), conf: {} },
    GM: { turn: 2 }
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  // 严格按 lint-split-contracts 顺序加载
  loadFile(ctx, 'tm-ai-request-options.js');
  loadFile(ctx, 'tm-ai-infra-json.js');
  loadFile(ctx, 'tm-ai-infra-retry.js');
  loadFile(ctx, 'tm-ai-infra.js');
  loadFile(ctx, 'tm-ai-infra-conversation.js');
  return ctx;
}

// =========================================================================
// 3. 朝议插话防串台 & 问对延迟关窗竞态
// =========================================================================
function makeChaoyiCtx() {
  const bubbles = [];
  let pendingResolve = null;
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise,
    parseInt, parseFloat, isNaN, isFinite,
    setTimeout: (f) => f && f(),
    clearTimeout() {},
    _tmLoadGen: 7,
    GM: { turn: 2, playerCharacterId: 'p1' },
    CY: { open: true, _abortChaoyi: false, _pendingPlayerLine: null, _ty2: { decision: null, topic: '辽饷' }, _yq2: { decision: null, topic: '和战' } }
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadFile(ctx, 'tm-chaoyi.js');
  ctx.addCYBubble = (name, html, sys, reply) => {
    if (name !== '内侍' && name !== '皇帝') bubbles.push({ name, html, reply: !!reply });
  };
  ctx.findCharByName = (n) => ({ name: n, officialTitle: '尚书', personality: '刚直', loyalty: 70, party: '无' });
  ctx.escHtml = (s) => String(s);
  ctx._cy_jishiAdd = () => {};
  ctx._aiDialogueTok = () => 300;
  ctx._aiDialogueWordHint = () => '';
  ctx._useSecondaryTier = () => true;
  ctx.extractJSON = (raw) => { try { return JSON.parse(raw); } catch (_) { return null; } };
  ctx.toast = () => {};
  ctx.callAI = () => new Promise((resolve) => { pendingResolve = resolve; });
  return {
    ctx, bubbles,
    resolveAI: (val) => { const r = pendingResolve; pendingResolve = null; if (r) r(val); }
  };
}

function makeWenduiCtx() {
  const timers = [];
  let closed = 0;
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date, Promise,
    parseInt, parseFloat, isNaN, isFinite,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    _$: () => null,
    P: { playerFactionName: '大宋', playerInfo: { factionName: '大宋' }, conf: {} },
    GM: {
      turn: 5,
      wenduiTarget: '金国使',
      chars: [
        { name: '金国使', _envoy: true, fromFaction: '大金', interactionType: 'sue_for_peace' },
        { name: '高丽使', _envoy: true, fromFaction: '高丽', interactionType: 'tribute' }
      ],
      facs: [{ name: '大金', strength: 60 }, { name: '高丽', strength: 20 }],
      activeWars: []
    },
    findCharByName: (n) => ctx.GM.chars.find((c) => c.name === n) || null,
    setFactionRelation() {},
    addEB() {},
    toast() {}
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadFile(ctx, 'tm-wendui.js');
  ctx.closeWenduiModal = () => { closed++; };
  return { ctx, timers, getClosed: () => closed };
}

// =========================================================================
// 4. 皇威漏损正式记账 & 5. 赈济跨朝代币种核验
// =========================================================================
function makeFiscalEventCtx(opts) {
  const stock = opts.stock != null ? opts.stock : 1000000;
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date,
    parseInt, parseFloat, isNaN, isFinite,
    P: { conf: {}, fiscalConfig: opts.fiscalConfig || {} },
    GM: {
      turn: opts.turn || 5,
      huangwei: { index: opts.hwIndex != null ? opts.hwIndex : 20 },
      corruption: { trueIndex: opts.corr != null ? opts.corr : 60, overall: opts.corr != null ? opts.corr : 60 },
      fiscalConfig: opts.fiscalConfig || {},
      guoku: {
        annualIncome: 12000000,
        money: opts.money != null ? opts.money : stock,
        balance: opts.balance != null ? opts.balance : stock,
        ledgers: {
          money: {
            stock: stock,
            available: stock,
            thisTurnIn: 0,
            thisTurnOut: 0,
            sources: {},
            sinks: {},
            sinkDetails: {},
            history: []
          }
        }
      }
    },
    addEB() {},
    _adjAuthority() {}
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadFile(ctx, 'tm-fiscal-statements.js');
  loadFile(ctx, 'tm-fiscal-engine.js');
  loadFile(ctx, 'tm-event-bus.js');
  return ctx;
}

function makeReliefCtx(unit, regionName) {
  const rName = regionName || '陕西布政使司';
  const rId = 'reg_1';
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date,
    parseInt, parseFloat, isNaN, isFinite,
    P: {
      conf: {},
      playerInfo: { factionName: '本朝' },
      fiscalConfig: unit ? { unit: { money: unit } } : {}
    },
    GM: {
      turn: 3,
      sid: 'test_sc',
      _campaignId: 'camp_1',
      transferOrders: [],
      activeDisasters: [{ region: rName }],
      chars: [],
      fiscalConfig: unit ? { unit: { money: unit } } : {},
      guoku: {
        unit: unit ? { money: unit } : undefined,
        money: 5000000,
        balance: 5000000,
        ledgers: {
          money: {
            stock: 5000000,
            available: 5000000,
            thisTurnIn: 0,
            thisTurnOut: 0,
            sources: {},
            sinks: {},
            sinkDetails: {},
            history: []
          }
        }
      },
      adminHierarchy: {
        player: {
          divisions: [{
            id: rId,
            name: rName,
            disaster: { active: true }
          }]
        }
      },
      fiscal: {
        regions: {
          [rId]: { name: rName, ledgers: { money: 1000, grain: 500, cloth: 200 } }
        }
      }
    },
    uid: (() => { let n = 0; return () => 'to_' + (++n); })(),
    addEB() {},
    toast() {}
  };
  ctx.GM.adminHierarchy.player.divisions[0].fiscal = ctx.GM.fiscal.regions[rId];
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadFile(ctx, 'tm-fiscal-statements.js');
  loadFile(ctx, 'tm-fiscal-engine.js');
  loadFile(ctx, 'tm-number-parser.js');
  // 严格按 lint-split-contracts 顺序加载 currency → engine
  loadFile(ctx, 'tm-economy-engine-currency.js');
  loadFile(ctx, 'tm-economy-engine.js');
  loadFile(ctx, 'tm-edict-parser.js');
  return ctx;
}

// =========================================================================
// 6. 新界面书案本地现场约见直答（tm-npc-daily-ui.js meetingChoice）
// =========================================================================
function advanceMeetingDays(c, days) {
  c.P.time.daysPerTurn = days;
  const interval = c.TM.SimTime.prepare(c.GM);
  c.GM.turn++;
  assert.equal(c.TM.SimTime.commit(c.GM, interval).ok, true);
  c.GM.busy = true; c.GM._endTurnBusy = true;
  const out = c.TM.NPC.ActionLedger.advance(c.GM);
  c.GM.busy = false; c.GM._endTurnBusy = false;
  assert.equal(out.ok, true, out.reason);
}

function makeMeetingUiFixture(playerRole) {
  const c = dailyFixture();
  const D = c.TM.NPC.DailyActivities;
  c.GM.mapData.regions[0].geographicCenter = [116, 40];
  c.GM.mapData.regions[1].geographicCenter = [117, 40];
  c.TM.SimTime.ensure(c.GM);
  c._tmLoadGen = 1;
  const a = c.add('meet:actor', '甲');
  const b = c.add('meet:target', '乙');
  const human = playerRole === 'target' ? b : a;
  human.isPlayer = true;
  c.GM.playerCharacterId = human.id;
  c.GM.affinityMap = { ['甲|乙']: 70 };
  const submitAs = (ch, cmd) => D.controlled(ch) ? D.submitHuman(D.ticket(ch, cmd), cmd) : D.submitNPC(ch, cmd);
  const src = submitAs(a, {
    actionId: 'meet:src', activityKind: 'assistance', targetId: b.id,
    task: { kind: 'material_summary', title: '阅读已有身份资料', materialRefs: [{ kind: 'character_public', characterId: a.id }] }
  });
  assert.equal(src.outcome, 'submitted', src.reason);
  let p = D.get(src.planId);
  advanceMeetingDays(c, 1);
  assert.equal(submitAs(b, { actionId: 'meet:src-resp', planId: p.id, phase: 'respond', response: 'accept', expectedRevision: p.localActivity.revision, termsVersion: p.localActivity.termsVersion }).outcome, 'submitted');
  advanceMeetingDays(c, 1);
  p = D.get(src.planId);
  assert.equal(submitAs(b, { actionId: 'meet:src-perf', planId: p.id, phase: 'perform', expectedRevision: p.localActivity.revision, termsVersion: p.localActivity.termsVersion }).outcome, 'submitted');
  advanceMeetingDays(c, 1);
  p = D.get(src.planId);
  assert.equal(submitAs(a, { actionId: 'meet:src-fb', planId: p.id, phase: 'feedback', response: 'satisfied', expectedRevision: p.localActivity.revision, termsVersion: p.localActivity.termsVersion }).outcome, 'completed');
  advanceMeetingDays(c, 1);
  const opp = D.consultationOpportunities(a).find((o) => o.action.targetId === b.id);
  assert(opp, 'consultation opportunity ready');
  c.load('tm-npc-local-ai.js');
  c.load('tm-npc-daily-ui.js');
  const start = D.day() + 4;
  const created = submitAs(a, {
    actionId: 'meet:create', activityKind: 'meeting', targetId: b.id,
    meeting: {
      locationId: 'place-a', requestedStartDay: start, durationDays: 2, windowDays: 3,
      discussion: {
        topicId: opp.action.consultation.topicId,
        sourceOpportunity: opp.action.consultation.sourceOpportunity,
        preferredExchange: 'question'
      }
    }
  });
  assert.equal(created.outcome, 'submitted', created.reason);
  const planId = created.planId;
  const stepDays = playerRole === 'target' ? 1 : 30;
  for (let i = 0; i < 20 && !c.TM.NPC.Meetings.pendingPlayerChoice(); i++) {
    advanceMeetingDays(c, stepDays);
    const cur = D.get(planId);
    const v = D.view(cur, human);
    if (v && v.nextPhase === 'respond') {
      const r = D.submitHuman(D.ticket(human, { planId, phase: 'respond', expectedRevision: v.revision, termsVersion: v.termsVersion }), { response: 'accept' });
      assert.equal(r.outcome, 'submitted', r.reason);
    } else if (v && v.nextPhase === 'depart') {
      const r = D.submitHuman(D.ticket(human, { planId, phase: 'depart', expectedRevision: v.revision, termsVersion: v.termsVersion }), {});
      assert.equal(r.outcome, 'started', r.reason);
    }
  }
  return { c, D, a, b, human, planId };
}

async function main() {
  await test('1a. 无密钥边患：不排 AI 队列、不调 callAI、满 3 回合走本地确定性出兵', async () => {
    const { ctx, jobs, getAiCalls } = makeBorderCtx({
      primary: { key: '', url: '' },
      secondary: { key: '', url: '' },
      useSecondary: true
    });
    for (let t = 1; t <= 3; t++) {
      ctx.GM.turn = t;
      ctx.TM.BorderInvasion.tick(ctx.GM);
    }
    assert.equal(jobs.length, 0, 'keyless must not enqueue borderInvasionAI');
    assert.equal(getAiCalls(), 0, 'keyless must not invoke callAI');
    assert.equal(ctx.GM.armies.length, 1, 'keyless deterministic fallback must spawn army on 3rd high-risk turn');
    const direct = await ctx.TM.BorderInvasion.tickAI(ctx.GM);
    assert.equal(direct, null);
    assert.equal(getAiCalls(), 0);
  });

  await test('1b. 副模型有密钥边患：排 AI 队列；await 期间读档换代丢弃迟到回包', async () => {
    const { ctx, jobs, getAiCalls, releaseAI } = makeBorderCtx({
      primary: { key: '', url: '' },
      secondary: { key: 'sk-sec', url: 'https://sec.test/v1' },
      useSecondary: true,
      holdAI: true
    });
    ctx.TM.BorderInvasion.tick(ctx.GM);
    assert.equal(jobs.length, 1, 'configured secondary tier should enqueue AI job');
    const pending = jobs[0].fn();
    assert.equal(getAiCalls(), 1);
    ctx._tmLoadGen = 2; // 模拟在等待 callAI 期间读档换代
    releaseAI(JSON.stringify({
      actions: [{ faction: '后金', action: 'invade', target: '辽东', reason: '迟到响应', soldiers: 35000 }]
    }));
    const res = await pending;
    assert.equal(res, null, 'stale loadGen must drop late AI response');
    assert.equal(ctx.GM.armies.length, 0, 'dropped response must not spawn army');
  });

  await test('1c. 无密钥党派演绎：aiOn=false、schedule 零排队、tickInference 走本地模板且不耗回合戳', async () => {
    const { ctx, jobs, getAiCalls } = makePartyCtx({
      primary: { key: '', url: '' },
      secondary: { key: '', url: '' },
      useSecondary: true
    });
    assert.equal(ctx.TM.PartyInference.aiOn(), false);
    ctx.TM.PartyInference.schedule(ctx.GM);
    assert.equal(jobs.length, 0);
    await ctx.TM.PartyInference.tickInference(ctx.GM);
    assert.equal(getAiCalls(), 0);
    assert.equal(ctx.GM._partyInferTurn, undefined, 'keyless local fallback must not stamp _partyInferTurn');
    assert.ok(ctx.GM.parties[0]._identity && ctx.GM.parties[0]._identity.creed, 'local template identity forged');
  });

  await test('1d. 有密钥党派演绎：aiOn=true 并走真实 AI 推理与落地', async () => {
    const { ctx, getAiCalls } = makePartyCtx({
      primary: { key: '', url: '' },
      secondary: { key: 'sk-sec', url: 'https://sec.test/v1' },
      useSecondary: true
    });
    assert.equal(ctx.TM.PartyInference.aiOn(), true);
    await ctx.TM.PartyInference.tickInference(ctx.GM);
    assert.ok(getAiCalls() >= 1);
    assert.equal(ctx.GM._partyInferTurn, 4);
  });

  await test('2. AI 对话响应终止信号：Gemini 截断/拒答优先于 tool_use + OpenAI 兼容 Anthropic 块补齐状态与 usage', async () => {
    const conv = { system: 's', messages: [{ role: 'user', text: 'hi' }], tools: [{ name: 'lookup', description: 'd', parameters: { type: 'object', properties: {} } }] };
    const gemCfg = { url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash' };
    const oaiCfg = { url: 'https://proxy.example.test/v1', model: 'claude-3-7-sonnet' };

    const gemLen = await makeAiConvCtx(gemCfg, {
      candidates: [{
        finishReason: 'MAX_TOKENS',
        content: { parts: [{ functionCall: { name: 'lookup', args: { id: 1 } } }] }
      }]
    }).callAIConversation(conv);
    assert.equal(gemLen.ok, false);
    assert.equal(gemLen.stop, 'length');
    assert.equal(gemLen.truncated, true);
    assert.equal(gemLen.droppedToolCalls, 1);
    assert.equal(gemLen.error && gemLen.error.code, 'ai-text-truncated');

    const gemSafe = await makeAiConvCtx(gemCfg, {
      candidates: [{
        finishReason: 'SAFETY',
        content: { parts: [{ functionCall: { name: 'lookup', args: { id: 1 } } }] }
      }]
    }).callAIConversation(conv);
    assert.equal(gemSafe.ok, false);
    assert.equal(gemSafe.stop, 'refusal');
    assert.equal(gemSafe.toolCalls.length, 0);
    assert.equal(gemSafe.error && gemSafe.error.code, 'ai-text-refused');

    const gemTool = await makeAiConvCtx(gemCfg, {
      candidates: [{
        finishReason: 'STOP',
        content: { parts: [{ functionCall: { name: 'lookup', args: { id: 1 } } }] }
      }]
    }).callAIConversation(conv);
    assert.equal(gemTool.ok, true);
    assert.equal(gemTool.stop, 'tool_use');
    assert.equal(gemTool.truncated, false);
    assert.equal(gemTool.toolCalls.length, 1);

    const compatRefuse = await makeAiConvCtx(oaiCfg, {
      content: [{ type: 'text', text: '不能作答' }],
      stop_reason: 'refusal',
      usage: { input_tokens: 120, output_tokens: 18, cache_read_input_tokens: 60 }
    }).callAIConversation(conv);
    assert.equal(compatRefuse.ok, false);
    assert.equal(compatRefuse.stop, 'refusal');
    assert.equal(compatRefuse.truncated, false);
    assert.equal(compatRefuse.error && compatRefuse.error.code, 'ai-text-refused');
    assert.equal(compatRefuse.usage.input, 120);
    assert.equal(compatRefuse.usage.output, 18);
    assert.equal(compatRefuse.usage.cacheRead, 60);

    const compatTrunc = await makeAiConvCtx(oaiCfg, {
      content: [{ type: 'text', text: '半截话' }],
      stop_reason: 'max_tokens'
    }).callAIConversation(conv);
    assert.equal(compatTrunc.ok, false);
    assert.equal(compatTrunc.stop, 'length');
    assert.equal(compatTrunc.truncated, true);
    assert.equal(compatTrunc.error && compatTrunc.error.code, 'ai-text-truncated');
    assert.equal(compatTrunc.error && compatTrunc.error.contextFull, false);

    const compatCtx = await makeAiConvCtx(oaiCfg, {
      content: [{ type: 'text', text: '超窗' }],
      stop_reason: 'model_context_window_exceeded'
    }).callAIConversation(conv);
    assert.equal(compatCtx.ok, false);
    assert.equal(compatCtx.stop, 'length');
    assert.equal(compatCtx.truncated, true);
    assert.equal(compatCtx.error && compatCtx.error.code, 'ai-text-truncated');
    assert.equal(compatCtx.error && compatCtx.error.contextFull, true);
  });

  await test('3a. 朝议插话防串台：等待 AI 期间读档/换厅/已决断均不写迟到气泡，原场次正常写入', async () => {
    // 读档换代
    const a = makeChaoyiCtx();
    const pA = a.ctx._cyInterjectRespond('温体仁，此事如何？', { kind: 'tinyi', topic: '辽饷', attendees: ['温体仁', '韩爌'], stances: {} });
    a.ctx._tmLoadGen = 8;
    a.resolveAI('{"line":"迟到发言"}');
    await pA;
    assert.equal(a.bubbles.length, 0, 'loadGen change must drop late interject bubble');

    // 换厅（新 CY._ty2 对象）
    const b = makeChaoyiCtx();
    const pB = b.ctx._cyInterjectRespond('温体仁，此事如何？', { kind: 'tinyi', topic: '辽饷', attendees: ['温体仁', '韩爌'], stances: {} });
    b.ctx.CY._ty2 = { decision: null, topic: '新议题' };
    b.resolveAI('{"line":"换厅迟到发言"}');
    await pB;
    assert.equal(b.bubbles.length, 0, 'room switch must drop late interject bubble');

    // 决断已定
    const c = makeChaoyiCtx();
    const pC = c.ctx._cyInterjectRespond('温体仁，此事如何？', { kind: 'tinyi', topic: '辽饷', attendees: ['温体仁', '韩爌'], stances: {} });
    c.ctx.CY._ty2.decision = 'adopted';
    c.resolveAI('{"line":"决断后迟到发言"}');
    await pC;
    assert.equal(c.bubbles.length, 0, 'decision finalized must drop late interject bubble');

    // 正常同场次
    const d = makeChaoyiCtx();
    const pD = d.ctx._cyInterjectRespond('温体仁，此事如何？', { kind: 'tinyi', topic: '辽饷', attendees: ['温体仁', '韩爌'], stances: {} });
    d.resolveAI('{"line":"臣温体仁谨对。"}');
    await pD;
    assert.equal(d.bubbles.length, 1);
    assert.equal(d.bubbles[0].name, '温体仁');
  });

  await test('3b. 问对延迟关窗竞态：600ms 内切换问对对象不误关新窗，同对象正常关闭', async () => {
    const a = makeWenduiCtx();
    a.ctx._wdEnvoyDecision('accept');
    assert.equal(a.timers.length, 1);
    a.ctx.GM.wenduiTarget = '高丽使';
    a.ctx._wdSessionEpoch = (a.ctx._wdSessionEpoch || 0) + 1;
    a.timers[0].fn();
    assert.equal(a.getClosed(), 0, 'switching wendui target within 600ms must not close new modal');

    const b = makeWenduiCtx();
    b.ctx._wdEnvoyDecision('accept');
    assert.equal(b.timers.length, 1);
    b.timers[0].fn();
    assert.equal(b.getClosed(), 1, 'unchanged wendui session should close after 600ms');
  });

  await test('4. 皇威漏损正式记账：借记 stock/thisTurnOut/sinks/sinkDetails + 同回合幂等 + 旧不一致档安全降级', async () => {
    const ctx = makeFiscalEventCtx({ turn: 5, stock: 1000000, hwIndex: 20, corr: 60 });
    ctx.PhaseF2.tick({ turn: 5, monthRatio: 1 });
    const g = ctx.GM.guoku, led = g.ledgers.money;
    // lost 段: corr=60 => leakRate=0.03, annualIncome=12000000, mr=1 => extraLoss=30000
    assert.equal(g._leakageThisTurn, 30000);
    assert.equal(led.stock, 970000);
    assert.equal(g.money, 970000);
    assert.equal(g.balance, 970000);
    assert.equal(led.thisTurnOut, 30000);
    assert.equal(led.sinks['皇威漏损'], 30000);
    const leakEntries = Object.values(led.sinkDetails || {}).flat().filter((e) => e && e.id === 'authority-leakage');
    assert.equal(leakEntries.length, 1);
    assert.equal(leakEntries[0].amount, 30000);
    assert.equal(g._authorityLeakageReceipt.turn, 5);
    assert.equal(g._authorityLeakageReceipt.posted, 30000);

    // 同回合重复 tick 必须幂等不双扣
    ctx.PhaseF2.tick({ turn: 5, monthRatio: 1 });
    assert.equal(led.stock, 970000);
    assert.equal(led.thisTurnOut, 30000);
    assert.equal(led.sinks['皇威漏损'], 30000);

    // 推进至第 6 回合正常再记一次
    ctx.GM.turn = 6;
    ctx.PhaseF2.tick({ turn: 6, monthRatio: 1 });
    assert.equal(led.stock, 940000);
    assert.equal(led.sinks['皇威漏损'], 60000);

    // 旧不一致档（money !== stock）：bookAuthorityLeakage 返回 null，走原标量路径而不伪造账本
    const legacy = makeFiscalEventCtx({ turn: 5, stock: 1000000, money: 900000, balance: 1000000, hwIndex: 20, corr: 60 });
    assert.equal(legacy.FiscalEngine.bookAuthorityLeakage(legacy.GM, 5, 30000), null);
    legacy.PhaseF2.tick({ turn: 5, monthRatio: 1 });
    assert.equal(legacy.GM.guoku.money, 870000);
    assert.equal(legacy.GM.guoku.ledgers.money.stock, 1000000, 'legacy inconsistent ledger stock untouched');
    assert.equal(legacy.GM.guoku._authorityLeakageReceipt, undefined);
  });

  await test('5. 赈济诏令跨朝代货币单位防混扣：贯/两/文互斥、含数地名不误判、多金额冲突拦截', async () => {
    // 晚唐/绍宋：贯本位 — 跨币种必被币种闸拦下
    for (const bad of ['发太仓银五万两赈济陕西', '发太仓铜钱五万文赈济陕西', '发太仓银五万贯赈济陕西']) {
      const c = makeReliefCtx('贯', '陕西布政使司');
      const r = c.EdictParser.tryExecute(bad, {}, {});
      assert.equal(r.ok, false, '贯本位应拒：' + bad);
      assert.equal(r.executionResult && r.executionResult.code, 'edict-relief-money-unit', '应报币种错误码：' + bad);
      assert.equal(c.GM.guoku.balance, 5000000, '被拒不得扣款：' + bad);
      assert.equal(c.GM.transferOrders.length, 0);
    }
    // 混写双金额亦须拒绝且不得扣款
    {
      const c = makeReliefCtx('贯', '陕西布政使司');
      const r = c.EdictParser.tryExecute('发太仓钱五万贯赈济陕西，再拨十万贯', {}, {});
      assert.equal(r.ok, false);
      assert.equal(c.GM.guoku.balance, 5000000);
      assert.equal(c.GM.transferOrders.length, 0);
    }
    // 贯本位正常拨付（含「两浙路」带币种字地名 + 无单位结构化额默认本位）
    for (const [text, rName, params] of [['发太仓钱五万贯赈济两浙路', '两浙路', {}], ['从国库拨款五万赈济陕西', '陕西布政使司', { amount: 50000 }]]) {
      const c = makeReliefCtx('贯', rName);
      const r = c.EdictParser.tryExecute(text, params, {});
      assert.equal(r.ok, true, '贯本位合法拨款应通过：' + text + ' -> ' + JSON.stringify(r));
      assert.equal(c.GM.guoku.balance, 4950000);
      assert.equal(c.GM.transferOrders.length, 1);
    }
    // 天启：两本位
    const mingBad = makeReliefCtx('两', '陕西布政使司');
    const rBad = mingBad.EdictParser.tryExecute('发太仓钱五万贯赈济陕西', {}, {});
    assert.equal(rBad.ok, false);
    assert.equal(rBad.executionResult && rBad.executionResult.code, 'edict-relief-money-unit');
    assert.equal(mingBad.GM.guoku.balance, 5000000);

    const mingOk = makeReliefCtx('两', '三河县');
    const rOk = mingOk.EdictParser.tryExecute('发太仓银五万两赈济三河县', {}, {});
    assert.equal(rOk.ok, true, JSON.stringify(rOk));
    assert.equal(mingOk.GM.guoku.balance, 4950000);
  });

  await test('6a. 本地现场约见直答（discuss）：借观拒开、过期句柄拒交、合法提交推进并一次性失效', async () => {
    const { c, D, planId } = makeMeetingUiFixture('actor');
    const pending = c.TM.NPC.Meetings.pendingPlayerChoice();
    assert.equal(pending && pending.phase, 'discuss');

    // 借观 / 非本位拒开
    assert.equal(c.TM.NPC.DailyUI.meetingChoice(() => false), null);

    // 过期句柄：_tmLoadGen 变化后拒交且不污染状态
    const stale = c.TM.NPC.DailyUI.meetingChoice(() => true);
    assert.ok(stale && stale.phase === 'discuss' && stale.choices.length === 3);
    assert.equal(stale.other, '乙');
    assert.equal(stale.current(), true);
    c._tmLoadGen = 2;
    assert.equal(stale.current(), false);
    const staleRes = stale.submit('question');
    assert.equal(staleRes.ok, false);
    assert.equal(staleRes.outcome, 'expired');
    assert.equal(D.get(planId).localActivity.meeting.discussion.status, 'awaiting_actor');

    // 正常提交：非法选项被拒后仍可正常提交；合法提交成功且二次提交失效
    let own = true;
    const offer = c.TM.NPC.DailyUI.meetingChoice(() => own);
    assert.ok(offer);
    const badChoice = offer.submit('not_a_choice');
    assert.equal(badChoice.ok, false);
    assert.equal(offer.current(), true);

    const okRes = offer.submit('question');
    assert.equal(okRes.ok, true, okRes.message);
    assert.equal(D.get(planId).localActivity.meeting.discussion.status, 'awaiting_target');
    assert.equal(offer.current(), false);
    const doubleRes = offer.submit('question');
    assert.equal(doubleRes.ok, false);
    assert.equal(doubleRes.outcome, 'expired');
  });

  await test('6b. 本地现场约见直答（discuss_response）：回显对方发言、选择回应后完成现场讨论', async () => {
    const { c, D, planId } = makeMeetingUiFixture('target');
    const pending = c.TM.NPC.Meetings.pendingPlayerChoice();
    assert.equal(pending && pending.phase, 'discuss_response');

    const offer = c.TM.NPC.DailyUI.meetingChoice(() => true);
    assert.ok(offer);
    assert.equal(offer.phase, 'discuss_response');
    assert.equal(offer.other, '甲');
    assert.ok(offer.heard && offer.heard.length > 0, 'should expose heard opponent speech');
    assert.deepEqual(Array.from(offer.choices, (x) => x.value), ['answer', 'uncertain', 'counter']);

    const res = offer.submit('answer');
    assert.equal(res.ok, true, res.message);
    assert.equal(D.get(planId).localActivity.meeting.discussion.status, 'completed');
    assert.equal(c.TM.NPC.Meetings.pendingPlayerChoice(), null);
  });

  console.log(`\n[smoke-core-fixes-regression] passed=${passed} failed=${failed}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
