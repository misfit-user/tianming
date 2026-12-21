#!/usr/bin/env node
// scripts/smoke-referee-runtime-ux.js — 新裁判线运行期交互闭环回归（REFEREE_BEATS 拍表、脱敏进度、暂停/继续、放宽上限、就此收束、保留进度换密钥断点续办、改诏令指纹失效、撤回清日志、新旧 UI 桥接）
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { boot } = require('./lib-referee-stub');

const WEB = path.resolve(__dirname, '..');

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
  'tm-referee-writes.js',
  'tm-referee-write-death.js',
  'tm-referee-measures.js',
  'tm-referee-write-timeline.js',
  'tm-referee-write-message.js',
  'tm-referee-write-fallback.js',
  'tm-referee-read-tools.js',
  'tm-referee-prompt.js',
  'tm-referee-casebook.js',
  'tm-referee-harness.js',
  'tm-referee-history.js'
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

function makeWorld() {
  return {
    turn: 4,
    simDay: 90,
    sid: 'sc-test-ux',
    _campaignId: 'camp-ux',
    _timelineId: 'tl-ux',
    playerCharacterId: 'c-lord',
    facs: [
      { id: 'f-a', name: '甲朝', isPlayer: true, strength: 70, economy: 65, treasury: { money: 10000 } },
      { id: 'f-b', name: '乙国', isPlayer: false, strength: 62, economy: 55, treasury: { money: 9000 } }
    ],
    chars: [
      { id: 'c-lord', name: '甲君', isPlayer: true, alive: true, faction: '甲朝', officialTitle: '君主', loyalty: 100 },
      { id: 'c-a', name: '沈甲', alive: true, faction: '甲朝', officialTitle: '巡抚', loyalty: 75, location: '边城' }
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
    evtLog: [],
    qijuHistory: [],
    edicts: [],
    letters: [],
    _timeline: { nextId: 1, pending: [], history: [] },
    _refereeDeferred: []
  };
}

function makeMiniDom() {
  const byId = new Map();
  function makeNode(tag) {
    const listeners = {};
    const children = [];
    const cls = new Set();
    const node = {
      tagName: String(tag || 'DIV').toUpperCase(),
      _id: '',
      get id() { return this._id; },
      set id(v) {
        if (this._id && byId.get(this._id) === this) byId.delete(this._id);
        this._id = String(v || '');
        if (this._id) byId.set(this._id, this);
      },
      className: '',
      textContent: '',
      innerHTML: '',
      type: '',
      disabled: false,
      style: {},
      dataset: {},
      parentNode: null,
      children,
      classList: {
        add: (...xs) => xs.forEach((x) => cls.add(x)),
        remove: (...xs) => xs.forEach((x) => cls.delete(x)),
        contains: (x) => cls.has(x),
        toggle: (x, f) => (f == null ? (cls.has(x) ? cls.delete(x) : cls.add(x)) : (f ? cls.add(x) : cls.delete(x)))
      },
      appendChild(ch) {
        if (ch.parentNode) ch.parentNode.removeChild(ch);
        ch.parentNode = this;
        children.push(ch);
        if (ch.id) byId.set(ch.id, ch);
        return ch;
      },
      removeChild(ch) {
        const i = children.indexOf(ch);
        if (i >= 0) children.splice(i, 1);
        ch.parentNode = null;
        if (ch.id && byId.get(ch.id) === ch) byId.delete(ch.id);
        return ch;
      },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      removeEventListener(type, fn) {
        const list = listeners[type] || [];
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
      },
      click() { (listeners.click || []).slice().forEach((fn) => fn({ currentTarget: node, target: node })); },
      querySelectorAll(sel) {
        const out = [];
        const clsMatch = sel.startsWith('.') ? sel.slice(1) : null;
        const walk = (n) => {
          n.children.forEach((ch) => {
            if (clsMatch ? (ch.className.split(/\s+/).includes(clsMatch) || ch.classList.contains(clsMatch)) : ch.tagName.toLowerCase() === sel.toLowerCase()) {
              out.push(ch);
            }
            walk(ch);
          });
        };
        walk(this);
        return out;
      }
    };
    return node;
  }
  const head = makeNode('head');
  const body = makeNode('body');
  return {
    head,
    body,
    readyState: 'complete',
    createElement: (tag) => makeNode(tag),
    getElementById: (id) => byId.get(String(id || '')) || null,
    querySelectorAll: () => []
  };
}

function makeEnv(extraAfter) {
  const events = [];
  const loadingCalls = [];
  const listeners = {};
  const doc = makeMiniDom();
  const gm = makeWorld();
  const c = boot('https://example.invalid/v1/messages', {
    before: BEFORE,
    after: AFTER.concat(extraAfter || []),
    globals: {
      GM: gm,
      P: {
        dynasty: '甲朝',
        time: { year: 1200, startMonth: 1, startDay: 1, daysPerTurn: 30 },
        playerInfo: { characterId: 'c-lord', characterName: '甲君', factionName: '甲朝' },
        ai: { key: 'k-initial', url: 'https://example.invalid/v1', model: 'm-1' },
        conf: { refereeModeEnabled: true, gameMode: 'yanyi' }
      },
      addEB(type, text) { gm.evtLog.push({ turn: gm.turn, type, text }); },
      SettlementPipeline: { register() {} },
      EndTurnHooks: { register() {}, registerFragment() {} },
      GameHooks: { on() {}, emit() {} },
      checkPersonalityEvolution() {},
      findCharByName(n) { return gm.chars.find((x) => x.name === n) || null; },
      saveP() {},
      toast() {},
      _dbg() {},
      _$(id) { return id === 'launch' ? { style: {} } : null; },
      escHtml(text) { return String(text).replaceAll('<', '&lt;'); },
      deepClone: structuredClone,
      ChronicleSystem: { addMonthDraft() {} },
      generateMemorials() {},
      getTSText(t) { return '第' + t + '回合'; },
      fetch() { throw new Error('测试禁止真实网络请求'); },
      document: doc,
      matchMedia: () => ({ matches: false }),
      showLoading: (label, pct) => loadingCalls.push({ label: String(label || ''), pct }),
      hideLoading: () => {},
      setLoadingCrawlCeil: () => {},
      dispatchEvent: (ev) => {
        if (ev && ev.type === 'tm-referee-session') events.push(ev.detail);
        const list = (listeners[ev && ev.type] || []).slice();
        list.forEach((fn) => fn(ev));
      },
      addEventListener: (type, fn) => {
        (listeners[type] = listeners[type] || []).push(fn);
      },
      removeEventListener: (type, fn) => {
        const list = listeners[type] || [];
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      CustomEvent: class CustomEvent {
        constructor(type, init) { this.type = type; this.detail = init && init.detail; }
      },
      crypto: globalThis.crypto,
      TextEncoder
    }
  });
  return { c, doc, events, loadingCalls };
}

function replyOf(calls, text) {
  const toolCalls = calls.map((pair, idx) => ({ id: 'tc_' + idx + '_' + Math.random().toString(36).slice(2, 6), name: pair[0], input: pair[1] }));
  return {
    ok: true,
    stop: toolCalls.length ? 'tool_use' : 'end',
    text: text || '',
    thinking: '',
    toolCalls,
    assistant: { role: 'assistant', text: text || '', toolCalls, thinking: '' },
    usage: { input: 200, output: 40, cacheRead: 100, cacheWrite: 0, context: 300 },
    wire: 'openai',
    transport: 'native'
  };
}

function makeCtx(edicts, txnGmSnapshot) {
  const ctx = {
    input: { edicts: edicts || [{ id: 'ed1', category: '政务', text: '赈济河东灾民' }], xinglu: '' },
    results: {},
    meta: {}
  };
  if (txnGmSnapshot) {
    ctx.meta.transaction = {
      transactionId: 'txn-1',
      gm: { data: JSON.parse(JSON.stringify(txnGmSnapshot)) }
    };
  }
  return ctx;
}

(async () => {
  await test('1. REFEREE_BEATS 拍表按裁判开关自动切换，且运行期进度严格脱敏（未知暗事折叠为「诸方动向」）', async () => {
    const { c, events, loadingCalls } = makeEnv(['tm-endturn-progress.js']);
    const started = [];
    c.TM.Endturn.Progress.on((type, payload) => { if (type === 'start') started.push(payload.beats.map((b) => b.id)); });

    // Referee ON -> selects REFEREE_BEATS
    c.showLoading('时移事去', 10);
    assert.ok(started[0].includes('referee-assemble') && started[0].includes('referee-loop') && started[0].includes('referee-history'));
    assert.equal(started[0].includes('ai-stream'), false);
    c.GM._endTurnBusy = false; c.GM.busy = false;
    c.hideLoading();

    // Referee OFF -> preserves legacy BEATS
    c.P.conf.refereeModeEnabled = false;
    c.showLoading('时移事去', 10);
    assert.ok(started[1].includes('ai-stream'));
    assert.equal(started[1].includes('referee-loop'), false);
    c.hideLoading();

    // Run real Harness with a known player edict + an unknown secret matter -> secret title MUST NEVER leak!
    c.P.conf.refereeModeEnabled = true;
    loadingCalls.length = 0;
    events.length = 0;
    const secretTitle = '暗刺秘谋·绝不可露';
    let round = 0;
    const ctx = makeCtx([{ id: 'ed1', category: '政务', text: '赈济河东灾民' }]);
    await c.TM.Referee.Harness.run(ctx, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      disableJournal: true,
      extraItems: [{ id: 'sec-1', title: secretTitle, from: '暗事', kind: 'secret', known: false, required: true }],
      call: async () => {
        round++;
        if (round === 1) return replyOf([['openMatter', { matter: 'm1' }], ['openMatter', { matter: 'm2' }]]);
        if (round === 2) return replyOf([
          ['closeMatter', { matter: 'm1', account: '已复核赈济河东诏令，本期暂不另动钱粮。', result: '已办' }],
          ['closeMatter', { matter: 'm2', account: '暗事已核办归卷。', result: '已办' }]
        ]);
        return replyOf([], '全部办妥，收工。');
      }
    });

    assert.ok(events.some((e) => e.state === 'running' && e.doing.includes('诸方动向')), 'active secret matter collapses to 诸方动向');
    assert.ok(events.every((e) => !JSON.stringify(e).includes(secretTitle)), 'tm-referee-session must NEVER expose secret matter title');
    assert.ok(loadingCalls.every((x) => !x.label.includes(secretTitle)), 'showLoading label must NEVER expose secret matter title');
    assert.ok(loadingCalls.some((x) => x.label.includes('⟨裁判⟩立卷核案')));
    assert.ok(loadingCalls.some((x) => x.label.includes('⟨裁判⟩推演核办') && x.label.includes('诸方动向')));
    assert.ok(loadingCalls.some((x) => x.label.includes('⟨裁判⟩史官成文')));
    assert.equal(events[events.length - 1].state, 'idle', 'session cleans up to idle in finally');
    assert.equal(c.TM.Referee.Harness.activeSession(), null);
  });

  await test('2. 暂停推演（stopActive）→ 选择继续（continue）零重复落账并正常收官', async () => {
    const { c } = makeEnv();
    const store = c.TM.Referee.Journal.memoryStore();
    let calls = 0;
    let pausedCount = 0;
    const ctx = makeCtx([{ id: 'ed1', category: '政务', text: '限期查核边城仓粮' }]);

    await c.TM.Referee.Harness.run(ctx, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      journalStore: store,
      onPause: async (info) => {
        pausedCount++;
        assert.equal(info.reason, 'aborted');
        assert.equal(info.hasJournal, true);
        assert.ok(info.progress && typeof info.progress.text === 'string');
        return 'continue';
      },
      call: async (_conv, opts) => {
        calls++;
        if (calls === 1) {
          return replyOf([
            ['openMatter', { matter: 'm1' }],
            ['timeline', { action: 'schedule', afterDays: 10, kind: 'due', visibility: 'public', title: '限期十日查核边城仓粮', matter: 'm1' }]
          ]);
        }
        if (calls === 2) {
          // Simulate player pressing 「暂停推演」 while Round 2 is in flight
          assert.equal(c.TM.Referee.Harness.stopActive('player-stop'), true);
          assert.equal(opts.signal.aborted, true);
          return { ok: false, error: { code: 'aborted', message: '已取消' } };
        }
        if (calls === 3) {
          return replyOf([['closeMatter', { matter: 'm1', account: '已排定十日后核验边城仓粮。', result: '已办' }]]);
        }
        return replyOf([], '收工。');
      }
    });

    assert.equal(pausedCount, 1);
    assert.equal(c.TM.Timeline.listPending(c.GM).length, 1, 'timeline write must land exactly once without duplication');
    assert.equal(ctx.results.refereeCloseout.wrapped, false);
    assert.equal(await store.load(), null, 'standalone completion clears journal cleanly');
  });

  await test('3. 触发调用上限（limit）→ 放宽上限并继续（raise-limit）顺利完结', async () => {
    const { c } = makeEnv();
    let calls = 0;
    let sawLimit = null;
    const ctx = makeCtx([{ id: 'ed1', category: '政务', text: '巡查边城' }]);

    await c.TM.Referee.Harness.run(ctx, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      disableJournal: true,
      limits: { calls: 1, tokens: 600000, ms: 600000 },
      onPause: async (info) => {
        sawLimit = info;
        return 'raise-limit';
      },
      call: async () => {
        calls++;
        if (calls === 1) return replyOf([['openMatter', { matter: 'm1' }]]);
        if (calls === 2) return replyOf([['closeMatter', { matter: 'm1', account: '边城巡查无异，本期结案。', result: '已办' }]]);
        return replyOf([], '收工。');
      }
    });

    assert.ok(sawLimit && sawLimit.reason === 'limit' && sawLimit.limit && sawLimit.limit.kind === 'calls');
    assert.equal(calls, 3);
    assert.equal(ctx.results.refereeCloseout.docketSummary.closed, 1);
  });

  await test('4. 暂停后选「就此收束（wrap-up）」：已结照常成史、未结自动留案、未核必审面不冒充核验且过提交校验', async () => {
    const { c } = makeEnv();
    let calls = 0;
    const ctx = makeCtx([
      { id: 'ed1', category: '政务', text: '公开立限清查盐引' }
    ]);

    await c.TM.Referee.Harness.run(ctx, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: true, // keep mandatory facets to prove unclosed facets are truthfully marked unverified
      disableJournal: true,
      extraItems: [{ title: '筹议西陲屯田', from: '边务', kind: 'order', known: true, keys: ['west-tuntian'] }],
      onPause: async () => 'wrap-up',
      call: async (_conv, opts) => {
        calls++;
        if (calls === 1) {
          return replyOf([
            ['openMatter', { matter: 'm1' }],
            ['timeline', { action: 'schedule', afterDays: 8, kind: 'due', visibility: 'public', title: '公开立限八日清查盐引', matter: 'm1' }],
            ['closeMatter', { matter: 'm1', account: '已排定公开期限清查盐引。', result: '已办' }]
          ]);
        }
        c.TM.Referee.Harness.stopActive('player-stop');
        assert.equal(opts.signal.aborted, true);
        return { ok: false, error: { code: 'aborted', message: '已取消' } };
      }
    });

    assert.equal(ctx.results.refereeCloseout.wrapped, true);
    assert.equal(c.TM.Timeline.listPending(c.GM).length, 1);
    assert.match(ctx.results.aiResult.shizhengji, /公开排期/, 'already-settled public receipt enters chronicle');
    assert.ok(c.GM._refereeDeferred.some((d) => d.title.includes('筹议西陲屯田') && d.reason === '玩家就此收束'), 'unfinished edict deferred for next turn');
    assert.ok(ctx.results.refereeCloseout.unverifiedFacets.length > 0, 'unclosed mandatory facets truthfully recorded as unverified');
    const validity = c.TM.Endturn.Validity.validateBeforeCommit(ctx);
    assert.equal(validity.ok, true, 'wrapped closeout satisfies commit validity contract');
  });

  await test('5. 遇 403 选「先退回（保留进度）」→ 回滚世界并更换 API 密钥 → 重跑自动命中指纹从断点续办（0 重调已完成轮次）→ 提交后清日志', async () => {
    const { c } = makeEnv();
    const store = c.TM.Referee.Journal.memoryStore();
    const snapS0 = JSON.parse(JSON.stringify(c.GM));
    const edicts = [{ id: 'ed1', category: '政务', text: '公开传谕边城修缮城垣' }];

    // Run 1: Round 1 lands a public timeline write; Round 2 hits HTTP 403 quota -> player chooses keep-journal
    let run1Calls = 0;
    const ctx1 = makeCtx(edicts, snapS0);
    let caught1 = null;
    try {
      await c.TM.Referee.Harness.run(ctx1, {
        skipPoliticalAdvance: true,
        skipHistorianModel: true,
        includeFacets: false,
        journalStore: store,
        onPause: async (info) => {
          assert.equal(info.reason, 'http');
          assert.equal(info.status, 403);
          assert.equal(info.hasJournal, true);
          return 'keep-journal';
        },
        call: async () => {
          run1Calls++;
          if (run1Calls === 1) {
            return replyOf([
              ['openMatter', { matter: 'm1' }],
              ['timeline', { action: 'schedule', afterDays: 15, kind: 'due', visibility: 'public', title: '公开传谕边城修缮城垣', matter: 'm1' }]
            ]);
          }
          return { ok: false, error: { code: 'http', status: 403, quotaExhausted: true, message: 'AI 账户额度不足或欠费' } };
        }
      });
    } catch (e) { caught1 = e; }

    assert.ok(caught1, 'keep-journal exits turn cleanly via rollback error');
    assert.equal(caught1.meta && caught1.meta.journalKept, true);
    assert.equal(caught1.meta && caught1.meta.undone, false);
    assert.equal(run1Calls, 2);
    assert.ok(await store.load(), 'journal MUST remain persisted in store after keep-journal');

    // Simulate _tmRollbackEndTurnTransaction restoring GM to S0 + stamping _lastEndTurnRollback, AND player changing API key/model in Settings!
    c.GM = JSON.parse(JSON.stringify(snapS0));
    c.GM._lastEndTurnRollback = { at: Date.now(), turn: 4, reason: 'paused-for-settings' };
    c.P.ai.key = 'k-recharged-new-key';
    c.P.ai.model = 'm-upgraded';
    c.P.ai.url = 'https://other-relay.invalid/v1';

    // Run 2: starts on restored S0 with new API key -> MUST replay Round 1 from journal (0 API calls for Round 1!) and only call live model for Round 2+!
    let run2LiveCalls = 0;
    const ctx2 = makeCtx(edicts, c.GM);
    await c.TM.Referee.Harness.run(ctx2, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      journalStore: store,
      call: async () => {
        run2LiveCalls++;
        if (run2LiveCalls === 1) {
          return replyOf([['closeMatter', { matter: 'm1', account: '已排定公开修缮城垣日程。', result: '已办' }]]);
        }
        return replyOf([], '收工。');
      }
    });

    assert.equal(ctx2.results.refereeCloseout.resumedFromJournal, true, 'Run 2 automatically resumed from journal despite API key/model change');
    assert.equal(run2LiveCalls, 2, 'Round 1 was replayed with 0 live API calls; only Round 2 (close) + Round 3 (done) hit live API');
    assert.equal(c.TM.Timeline.listPending(c.GM).length, 1, 'replayed timeline write landed cleanly once with 0 duplicates');
    // Because ctx2 had a transaction, journal MUST stay until post-commit clearCommittedJournal(ctx2)
    assert.ok(await store.load(), 'deferred journal stays intact until formal transaction commit');
    await c.TM.Referee.Harness.clearCommittedJournal(ctx2);
    assert.equal(await store.load(), null, 'clearCommittedJournal clears journal after formal commit');
  });

  await test('6. 改动诏令导致世界指纹变化（绝不误放旧日志）；选择「撤回整次（undo）」立刻清空日志', async () => {
    const { c } = makeEnv();
    const store = c.TM.Referee.Journal.memoryStore();
    const snapS0 = JSON.parse(JSON.stringify(c.GM));
    const edictsA = [{ id: 'ed1', category: '政务', text: '赈济河东' }];

    // Run 1 pauses and keeps journal for edictsA
    const ctx1 = makeCtx(edictsA, snapS0);
    await assert.rejects(
      c.TM.Referee.Harness.run(ctx1, {
        skipPoliticalAdvance: true,
        skipHistorianModel: true,
        includeFacets: false,
        journalStore: store,
        onPause: async () => 'keep-journal',
        call: async () => {
          c.TM.Referee.Harness.stopActive('player-stop');
          return replyOf([['openMatter', { matter: 'm1' }]]);
        }
      })
    );
    assert.ok(await store.load(), 'journal saved for edictsA');

    // Rollback to S0, then player edits the edict text -> fingerprint MUST change so stale journal is NOT replayed!
    c.GM = JSON.parse(JSON.stringify(snapS0));
    const edictsB = [{ id: 'ed1', category: '政务', text: '改拨河西军饷' }];
    let freshCalls = 0;
    const ctx2 = makeCtx(edictsB, c.GM);
    await c.TM.Referee.Harness.run(ctx2, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      journalStore: store,
      call: async () => {
        freshCalls++;
        if (freshCalls === 1) return replyOf([['openMatter', { matter: 'm1' }], ['closeMatter', { matter: 'm1', account: '已核办河西军饷。', result: '已办' }]]);
        return replyOf([], '收工。');
      }
    });
    assert.equal(ctx2.results.refereeCloseout.resumedFromJournal, false, 'edited edict MUST invalidate stale journal');
    assert.equal(freshCalls, 2);
    await c.TM.Referee.Harness.clearCommittedJournal(ctx2);

    // Part B: explicit 'undo' MUST immediately clear saved journal and mark err.meta.undone = true
    c.GM = JSON.parse(JSON.stringify(snapS0));
    const ctx3 = makeCtx(edictsA, c.GM);
    let undoErr = null;
    try {
      await c.TM.Referee.Harness.run(ctx3, {
        skipPoliticalAdvance: true,
        skipHistorianModel: true,
        includeFacets: false,
        journalStore: store,
        onPause: async () => 'undo',
        call: async () => {
          c.TM.Referee.Harness.stopActive('player-stop');
          return replyOf([['openMatter', { matter: 'm1' }]]);
        }
      });
    } catch (e) { undoErr = e; }
    assert.ok(undoErr && undoErr.meta && undoErr.meta.undone === true && undoErr.meta.journalKept === false);
    assert.equal(await store.load(), null, 'explicit undo MUST immediately clear journal from store');
  });

  await test('7. 旧 UI 暂停窗真实 DOM 按钮与 abort 拆窗 + 新 UI 优先接管与 bus 桥接', async () => {
    // 7A. Old UI standalone: tm-endturn-loading.js registers priority-1 pause modal & injects style
    const oldEnv = makeEnv(['tm-endturn-progress.js', 'tm-endturn-loading.js']);
    const ctxOld = makeCtx([{ id: 'ed1', category: '政务', text: '旧界面暂停验证' }]);
    let oldCalls = 0;
    const oldRunP = oldEnv.c.TM.Referee.Harness.run(ctxOld, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      disableJournal: true,
      call: async () => {
        oldCalls++;
        if (oldCalls === 1) {
          return replyOf([['openMatter', { matter: 'm1' }]]);
        }
        if (oldCalls === 2) {
          oldEnv.c.TM.Referee.Harness.stopActive('player-stop');
          return { ok: false, error: { code: 'aborted', message: '已叫停' } };
        }
        return replyOf([], '收工');
      }
    });
    // Wait a tick for Old UI modal to mount in document.body
    await new Promise((r) => setTimeout(r, 20));
    const oldModal = oldEnv.doc.getElementById('tm-referee-pause-modal');
    assert.ok(oldModal, 'Old UI mounted #tm-referee-pause-modal into document.body');
    assert.ok(oldEnv.doc.getElementById('tm-etl-style'), 'Old UI ensured #tm-etl-style is injected');
    const btns = oldModal.querySelectorAll('button');
    const wrapBtn = btns.find((b) => b.textContent === '就此收束');
    assert.ok(wrapBtn, 'Old UI pause modal offers 就此收束 button');
    wrapBtn.click();
    await oldRunP;
    assert.equal(oldEnv.doc.getElementById('tm-referee-pause-modal'), null, 'Old UI modal removed after click');
    assert.equal(ctxOld.results.refereeCloseout.wrapped, true);

    // 7B. Old UI modal auto-removes on external signal abort
    const abortOld = new AbortController();
    const ctxOld2 = makeCtx([{ id: 'ed1', category: '政务', text: '旧界面切档关窗' }]);
    const oldRun2P = oldEnv.c.TM.Referee.Harness.run(ctxOld2, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      disableJournal: true,
      signal: abortOld.signal,
      call: async () => ({ ok: false, error: { code: 'http', status: 403, message: '额度不足' } })
    });
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(oldEnv.doc.getElementById('tm-referee-pause-modal'), 'Old UI modal mounted on 403 pause');
    abortOld.abort('world-switched');
    await assert.rejects(oldRun2P);
    assert.equal(oldEnv.doc.getElementById('tm-referee-pause-modal'), null, 'Old UI modal auto-removed when signal aborts');

    // 7C. New UI adapter supersedes Old UI (priority 10 > 1), stopReferee works, abort emits turn:referee-paused
    const { c } = makeEnv(['tm-endturn-progress.js', 'tm-endturn-loading.js']);
    const prevWin = global.window;
    global.window = c;
    try {
      const busMod = await import(pathToFileURL(path.join(WEB, 'ui', 'core', 'bus.js')).href);
      const turnMod = await import(pathToFileURL(path.join(WEB, 'ui', 'adapter', 'turn.js')).href);

      const seenSessions = [];
      const offSess = busMod.bus.on('turn:referee', (d) => seenSessions.push(d));

      let pauseReq = null;
      let closedCount = 0;
      const offPause = busMod.bus.on('turn:referee-pause', (q) => {
        pauseReq = q;
        q.answer('wrap-up');
      });
      const offPaused = busMod.bus.on('turn:referee-paused', () => { closedCount++; });

      const ctx = makeCtx([{ id: 'ed1', category: '政务', text: '巡阅六部' }]);
      let rCalls = 0;
      await c.TM.Referee.Harness.run(ctx, {
        skipPoliticalAdvance: true,
        skipHistorianModel: true,
        includeFacets: false,
        disableJournal: true,
        call: async () => {
          rCalls++;
          if (rCalls === 1) {
            assert.equal(turnMod.stopReferee(), true, 'New UI adapter stopReferee() stops active runner');
            return { ok: false, error: { code: 'aborted', message: '已叫停' } };
          }
          return replyOf([], '收工。');
        }
      });

      assert.ok(pauseReq && pauseReq.reason === 'aborted', 'New UI priority-10 pause handler superseded Old UI priority-1 handler');
      assert.equal(closedCount, 1, 'turn:referee-paused emitted cleanly');
      assert.equal(ctx.results.refereeCloseout.wrapped, true);
      assert.ok(seenSessions.some((s) => s.state === 'stopping' && s.canStop === false), 'stopReferee immediately broadcasts stopping state with canStop=false');
      assert.equal(seenSessions[seenSessions.length - 1].state, 'idle');

      // Abort signal while pause dialog is open -> auto-closes modal & resolves keep-journal (no leaked modal on world switch)
      offPause();
      let danglingPause = null;
      const offPause2 = busMod.bus.on('turn:referee-pause', (q) => { danglingPause = q; });
      const abortCtrl = new AbortController();
      const ctx2 = makeCtx([{ id: 'ed1', category: '政务', text: '切档测试' }]);
      const pRun = c.TM.Referee.Harness.run(ctx2, {
        skipPoliticalAdvance: true,
        skipHistorianModel: true,
        includeFacets: false,
        disableJournal: true,
        signal: abortCtrl.signal,
        call: async () => {
          setTimeout(() => abortCtrl.abort('world-switched'), 15);
          return { ok: false, error: { code: 'http', status: 403, message: '额度不足' } };
        }
      });
      await assert.rejects(pRun);
      assert.ok(danglingPause, 'pause prompt opened before world switch');
      assert.equal(closedCount, 2, 'aborting signal while paused emits turn:referee-paused to auto-close dialog');

      offSess();
      offPaused();
      offPause2();
    } finally {
      global.window = prevWin;
    }
  });

  await test('8. 首轮即遇 403（0 轮完成）不保留空日志，也不谎报「保留进度」或「续办」；全部完成后提交失败再重试零重调', async () => {
    const { c } = makeEnv();
    const store = c.TM.Referee.Journal.memoryStore();
    const snapS0 = JSON.parse(JSON.stringify(c.GM));
    const edicts = [{ id: 'ed1', category: '政务', text: '清核屯田册籍' }];

    // 8A. Round 1 immediately fails with HTTP 403 -> 0 rounds saved -> hasJournal=false, journalKept=false, store cleaned
    let seenHasJournal = null;
    let err0 = null;
    try {
      await c.TM.Referee.Harness.run(makeCtx(edicts, snapS0), {
        skipPoliticalAdvance: true,
        skipHistorianModel: true,
        includeFacets: false,
        journalStore: store,
        onPause: async (info) => {
          seenHasJournal = info.hasJournal;
          return 'keep-journal';
        },
        call: async () => ({ ok: false, error: { code: 'http', status: 403, quotaExhausted: true, message: '额度不足' } })
      });
    } catch (e) { err0 = e; }
    assert.equal(seenHasJournal, false, '0 completed rounds MUST report hasJournal=false');
    assert.ok(err0 && err0.meta && err0.meta.journalKept === false, '0 completed rounds MUST NOT claim journalKept=true');
    assert.equal(await store.load(), null, 'empty 0-round journal cleaned from store');

    // 8B. Run completes ALL rounds, then outer commit fails (simulated by NOT calling clearCommittedJournal + rolling back GM to S0) -> retry replays ALL rounds with 0 live API calls!
    c.GM = JSON.parse(JSON.stringify(snapS0));
    let callsA = 0;
    const ctxA = makeCtx(edicts, snapS0);
    await c.TM.Referee.Harness.run(ctxA, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      journalStore: store,
      call: async () => {
        callsA++;
        if (callsA === 1) return replyOf([
          ['openMatter', { matter: 'm1' }],
          ['timeline', { action: 'schedule', afterDays: 9, kind: 'due', visibility: 'public', title: '公开核验屯田册籍', matter: 'm1' }],
          ['closeMatter', { matter: 'm1', account: '已排定公开核验屯田册籍。', result: '已办' }]
        ]);
        return replyOf([], '全部办妥，收工。');
      }
    });
    assert.equal(callsA, 2);
    assert.ok(await store.load(), 'journal kept before outer commit');

    // Simulate final save failure rolling back GM to S0
    c.GM = JSON.parse(JSON.stringify(snapS0));
    let callsB = 0;
    const ctxB = makeCtx(edicts, c.GM);
    await c.TM.Referee.Harness.run(ctxB, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      journalStore: store,
      call: async () => { callsB++; return replyOf([], '不应被调用'); }
    });
    assert.equal(callsB, 0, 'retry after post-referee save failure replays entire run with ZERO live API calls');
    assert.equal(ctxB.results.refereeCloseout.resumedFromJournal, true);
    assert.equal(c.TM.Timeline.listPending(c.GM).length, 1);
    await c.TM.Referee.Harness.clearCommittedJournal(ctxB);
    assert.equal(await store.load(), null);
  });

  await test('9. 正式事务最终化（_tmFinalizeEndTurnTransaction）：保存失败保留日志；提交成功同步采纳基线后再清日志', async () => {
    const { c } = makeEnv(['tm-endturn-core.js']);
    const store = c.TM.Referee.Journal.memoryStore();
    const snapS0 = JSON.parse(JSON.stringify(c.GM));
    const edicts = [{ id: 'ed1', category: '政务', text: '核查边城税赋' }];

    // Run referee turn with a real captured transaction
    const txn1 = c._tmCaptureEndTurnTransaction();
    const ctx1 = makeCtx(edicts);
    ctx1.meta.transaction = txn1;
    let calls1 = 0;
    await c.TM.Referee.Harness.run(ctx1, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      journalStore: store,
      call: async () => {
        calls1++;
        if (calls1 === 1) return replyOf([
          ['openMatter', { matter: 'm1' }],
          ['closeMatter', { matter: 'm1', account: '已核查边城税赋无异。', result: '已办' }]
        ]);
        return replyOf([], '收工');
      }
    });
    assert.ok(await store.load(), 'journal retained until formal transaction commit');

    // Case 9A: _endTurn_saveSnapshot fails -> _tmFinalizeEndTurnTransaction throws and journal MUST stay intact
    c._endTurn_finalizeRecords = () => ({ shijiIndex: -1 });
    ctx1.meta.turnRenderArgs = [];
    c._endTurn_saveSnapshot = async () => false;
    await assert.rejects(c._tmFinalizeEndTurnTransaction(ctx1, txn1));
    assert.ok(await store.load(), 'failed final save MUST preserve journal for 0-call replay');

    // Case 9B: rollback to S0, retry -> 0 live calls -> _tmFinalizeEndTurnTransaction succeeds -> adopts baseline synchronously before clearing journal
    c.GM = JSON.parse(JSON.stringify(snapS0));
    const txn2 = c._tmCaptureEndTurnTransaction();
    const ctx2 = makeCtx(edicts);
    ctx2.meta.transaction = txn2;
    ctx2.meta.turnRenderArgs = [];
    ctx2.meta.canonicalWorldSnapshot = { GM: c.GM, P: c.P };
    let calls2 = 0;
    await c.TM.Referee.Harness.run(ctx2, {
      skipPoliticalAdvance: true,
      skipHistorianModel: true,
      includeFacets: false,
      journalStore: store,
      call: async () => { calls2++; return replyOf([], '不应调用'); }
    });
    assert.equal(calls2, 0, 'real transaction retry replayed 100% from journal');

    const order = [];
    const origClear = c.TM.Referee.Harness.clearCommittedJournal;
    c._tmAdoptCommittedWorldSnapshot = () => { order.push('adopt-baseline'); return true; };
    c.TM.Referee.Harness.clearCommittedJournal = async (x) => {
      order.push('clear-journal');
      return origClear(x);
    };
    c._endTurn_saveSnapshot = async () => true;
    await c._tmFinalizeEndTurnTransaction(ctx2, txn2);
    assert.deepEqual(order, ['adopt-baseline', 'clear-journal'], 'desktop baseline adopted synchronously before async journal clear');
    assert.equal(await store.load(), null, 'journal cleared cleanly after formal commit');
  });

  console.log('[smoke-referee-runtime-ux] ' + pass + ' pass / ' + fail + ' fail');
  if (fail) process.exit(1);
})();
