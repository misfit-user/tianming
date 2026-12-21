#!/usr/bin/env node
// scripts/smoke-office-diplomacy-keju-hardening.js
// 覆盖 4 项主干加固的可执行回归冒烟（零源码字符串断言）：
//   1. 官职任期防歧义清理与单调递增 _appointmentEpisode（tm-office-holder-state / tm-office-system）
//   2. AI 会话 URL 安全边界（拒账密/片段/非HTTP协议，放行局域网 HTTP）与拒答/截断/畸形不误切文字重试
//   3. 科举殿试租约（回合/题目变更失效）、清 meta 夹带 fullAnswer、考官建议与答卷同步落盘
//   4. 外交回告投递原发件人（全条约类型、不误开求见）与延期次月复议闭环（复用会话、可续批）
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const assert = require('node:assert/strict');
const { politicalFixture } = require('./lib-political-action-fixture');

const WEB = path.resolve(__dirname, '..');

function loadFile(ctx, name) {
  vm.runInContext(fs.readFileSync(path.join(WEB, name), 'utf8'), ctx, { filename: name });
}

let passed = 0;
let failed = 0;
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
// 1. 官职任期防歧义清理与 _appointmentEpisode
// =========================================================================
function makeOfficeCtx() {
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    Math, JSON, Object, Array, String, Number, Boolean, RegExp, Date, Map, Set,
    parseInt, parseFloat, isNaN, isFinite,
    P: {
      playerInfo: { factionId: 'f_player', factionName: '本朝' },
      scenarios: []
    },
    GM: {
      turn: 3,
      sid: 'test_sc',
      playerFaction: '本朝',
      playerInfo: { factionId: 'f_player', factionName: '本朝' },
      chars: [
        { id: 'c1', name: '张清', faction: '本朝', factionId: 'f_player', alive: true, officialTitle: '户部尚书' },
        { id: 'c2', name: '李明', faction: '本朝', factionId: 'f_player', alive: true, officialTitle: '户部侍郎' },
        { id: 'c3', name: '王衡', faction: '本朝', factionId: 'f_player', alive: true, officialTitle: '兵部尚书' }
      ],
      facs: [{ id: 'f_player', name: '本朝', isPlayer: true }],
      officeTree: []
    },
    addEB() {},
    toast() {}
  };
  ctx.window = ctx;
  ctx.global = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  loadFile(ctx, 'tm-office-holder-state.js');
  loadFile(ctx, 'tm-office-system.js');
  return ctx;
}

// =========================================================================
// 2. AI 会话安全边界与终态防误切文字重试
// =========================================================================
function makeConvCtx(ai) {
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    AbortController, AbortSignal, TextDecoder, TextEncoder, Response, Headers, URL, performance, fetch,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem() { return null; }, setItem() {} },
    P: { ai: Object.assign({ key: 'synthetic-key', temp: 0.6 }, ai), conf: {} },
    GM: { turn: 3, _campaignId: 'camp', _timelineId: 'tl' }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['tm-ai-request-options.js', 'tm-ai-infra-json.js', 'tm-ai-infra-retry.js', 'tm-ai-infra.js', 'tm-ai-infra-conversation.js']) {
    loadFile(ctx, f);
  }
  return ctx;
}

function startStubServer(handler) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(raw); } catch (_) { body = null; }
      seen.push({ url: req.url, body });
      const out = handler(seen.length, body);
      res.writeHead(out.status || 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out.json));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        seen,
        base: 'http://127.0.0.1:' + server.address().port,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

// =========================================================================
// 3. 科举殿试夹具
// =========================================================================
function makeKejuCtx(onPrompt) {
  const calls = { prompts: [], costs: [], notices: [] };
  const c = {
    console: { log() {}, info() {}, warn() {}, error() {} },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    _tmLoadGen: 1,
    P: {
      ai: { key: 'fixture' },
      conf: { maxOutputTokens: 16000 },
      dynasty: '某朝',
      time: { year: 840, daysPerTurn: 30 },
      keju: {
        enabled: true,
        tiers: [
          { name: '州学举送', level: 'province', interactive: false, daysCost: 12 },
          { name: '礼部省试', level: 'national', interactive: true, daysCost: 18 },
          { name: '御前亲试', level: 'imperial', interactive: true, daysCost: 9 }
        ],
        history: [],
        quotaPerExam: 3,
        paradigmOverrides: { graduateTitle: '及第出身', ceremony: { palaceTest: true } },
        stageDurationDays: { examiner_select: 2, huishi_draft: 3, huishi: 18, dianshi: 9, dianshi_draft: 2 },
        examSubjects: '策论',
        specialRules: '依例取士'
      }
    },
    GM: {
      turn: 5, year: 840, month: 1, day: 1, vars: {},
      chars: [
        { id: 'ex1', name: '主考甲', alive: true, location: '京师', officialTitle: '礼部尚书', party: '清流', intelligence: 85 }
      ],
      allCharacters: [], classes: [], parties: [], facs: [],
      _capital: '京师',
      eraState: { bureaucracyStrength: 0.5 },
      officeTree: []
    },
    document: { getElementById() { return null; } },
    toast: (m) => calls.notices.push(m),
    showLoading() {},
    hideLoading() {},
    _dbg() {},
    addEB() {},
    extractJSON: JSON.parse,
    escHtml: (s) => String(s || ''),
    renderGameState() {},
    _isAtCapital: () => true,
    _kejuWriteJishi() {},
    _kejuSettleLocalCosts() {},
    _kejuSettleProvincialCosts() {},
    _kejuSettleCentralCost: (e, stage) => { calls.costs.push(stage); },
    _kejuNotifyUrgentStage() {},
    findCharByName: (name) => c.GM.chars.find((ch) => ch.name === name) || null,
    pickHistoricalCandidates: async () => [],
    randInt: (a) => a,
    callAISmart: async (prompt) => {
      calls.prompts.push(prompt);
      return onPrompt(prompt, c, calls);
    }
  };
  c.window = c;
  c.globalThis = c;
  vm.createContext(c);
  loadFile(c, 'tm-keju-runtime.js');
  loadFile(c, 'tm-keju-runtime-keyi.js');
  c.startKejuExam({ type: 'zhengke' });
  const exam = c.P.keju.currentExam;
  exam.chiefExaminer = '主考甲';
  exam.huishiTopic = '原会试题';
  return { c, exam, calls };
}

async function run() {
  // ── Suite 1: 官职任期防歧义与 _appointmentEpisode ──
  await test('office: duplicate raw holders drop ambiguous appointment proofs without hurting unique holders', () => {
    const c = makeOfficeCtx();
    const pos = {
      id: 'pos_hubu_sh',
      name: '户部尚书',
      establishedCount: 2,
      actualHolders: [
        { characterId: 'c1', name: '张清', generated: true, _appointmentEpisode: 4, appointmentId: 'ap1' },
        { characterId: 'c1', name: '张清', generated: true, _appointmentEpisode: 4, appointmentId: 'ap1' },
        { characterId: 'c2', name: '李明', generated: true, _appointmentEpisode: 7, appointmentId: 'ap2' }
      ]
    };
    const grouped = c.TM.OfficeHolderState.rawHoldersByCharacterId(pos);
    assert.equal(grouped.get('c1').length, 2);
    assert.equal(grouped.get('c2').length, 1);

    c._offMigratePosition(pos, c.GM);
    const c1Rows = pos.actualHolders.filter((h) => h.characterId === 'c1');
    const c2Rows = pos.actualHolders.filter((h) => h.characterId === 'c2');
    assert.equal(c1Rows.length, 2, 'normal holder rows retained before dedup');
    assert.ok(c1Rows.every((h) => !Object.hasOwn(h, '_appointmentEpisode') && !Object.hasOwn(h, 'appointmentId')),
      'duplicate raw rows for same characterId lose appointment proofs');
    assert.equal(c2Rows[0]._appointmentEpisode, 7, 'unrelated unique holder keeps _appointmentEpisode');
    assert.equal(c2Rows[0].appointmentId, 'ap2', 'unrelated unique holder keeps appointmentId');
  });

  await test('office: legacy name migration strips untrusted proof and clears newly colliding IDs', () => {
    const c = makeOfficeCtx();
    const pos = {
      id: 'pos_hubu_sl',
      name: '户部侍郎',
      establishedCount: 2,
      actualHolders: [
        { characterId: 'c1', name: '张清', generated: true, _appointmentEpisode: 2, appointmentId: 'ap_real' },
        { name: '张清', generated: true, _appointmentEpisode: 9, appointmentId: 'ap_forged' },
        { name: '李明', generated: true, _appointmentEpisode: 5, appointmentId: 'ap_legacy' }
      ]
    };
    c._offMigratePositionHolderIdentities(pos, c.GM);
    assert.equal(pos.actualHolders[1].characterId, 'c1');
    assert.equal(pos.actualHolders[2].characterId, 'c2');
    assert.equal(Object.hasOwn(pos.actualHolders[0], '_appointmentEpisode'), false, 'collision after name migration strips both c1 rows');
    assert.equal(Object.hasOwn(pos.actualHolders[1], '_appointmentEpisode'), false);
    assert.equal(Object.hasOwn(pos.actualHolders[2], '_appointmentEpisode'), false, 'legacy name-only row loses untrusted episode');
    assert.equal(Object.hasOwn(pos.actualHolders[2], 'appointmentId'), false, 'legacy name-only row loses untrusted appointmentId');
  });

  await test('office: _offAppointCharacter mints monotonic _appointmentEpisode on real terms, idempotent on duplicate, bumps on reappoint', () => {
    const c = makeOfficeCtx();
    const pos = { id: 'pos_bb', name: '兵部尚书', establishedCount: 1, actualHolders: [] };
    const r1 = c._offAppointCharacter(pos, 'c3', { world: c.GM });
    assert.equal(r1.ok, true);
    assert.equal(r1.holder._appointmentEpisode, 1);
    assert.equal(c.GM._officeAppointmentSequence, 1);

    // Idempotent repeat appoint must NOT bump episode
    const r2 = c._offAppointCharacter(pos, 'c3', { world: c.GM });
    assert.equal(r2.ok, true);
    assert.equal(pos.actualHolders[0]._appointmentEpisode, 1);
    assert.equal(c.GM._officeAppointmentSequence, 1);

    // Same-turn dismiss + reappoint MUST mint a new episode
    const d1 = c._offDismissCharacter(pos, 'c3', { world: c.GM });
    assert.equal(d1.ok, true);
    const r3 = c._offAppointCharacter(pos, 'c3', { world: c.GM });
    assert.equal(r3.ok, true);
    assert.equal(r3.holder._appointmentEpisode, 2);
    assert.equal(c.GM._officeAppointmentSequence, 2);
  });

  await test('office: a detached appointment uses its own world turn and episode counter', () => {
    const c = makeOfficeCtx();
    const detached = JSON.parse(JSON.stringify(c.GM));
    detached.turn = 11;
    const pos = { id: 'detached', name: '外局实缺', establishedCount: 1, actualHolders: [] };
    const r = c._offAppointCharacter(pos, 'c3', { world: detached });
    assert.equal(r.ok, true);
    assert.equal(r.holder.appointedTurn, 11);
    assert.equal(r.holder._appointmentEpisode, 1);
    assert.equal(detached._officeAppointmentSequence, 1);
    assert.equal(c.GM._officeAppointmentSequence, undefined);
  });

  await test('office: filling a vacant former row does not inherit its previous appointment identity or dates', () => {
    const c = makeOfficeCtx();
    const pos = { id: 'former', name: '前官已不在册的空缺', establishedCount: 1,
      actualHolders: [{ characterId: 'removed', name: '旧任', generated: true,
        appointmentId: 'former-action', appointedTurn: 1, expiresTurn: 3, endedTurn: 3, _appointmentEpisode: 9 }] };
    const r = c._offAppointCharacter(pos, 'c3', { world: c.GM });
    assert.equal(r.ok, true);
    assert.equal(r.holder.characterId, 'c3');
    for (const key of ['appointmentId', 'expiresTurn', 'endedTurn']) assert.equal(Object.hasOwn(r.holder, key), false, key);
  });

  await test('office: _offSyncHoldersFromChars preserves proofs only for Pass 1 locked continuous incumbents', () => {
    const c = makeOfficeCtx();
    const posLocked = {
      id: 'pos_hubu_sh',
      name: '户部尚书',
      establishedCount: 1,
      actualHolders: [{ characterId: 'c1', name: '张清', generated: true, appointedTurn: 1, expiresTurn: 20, _appointmentEpisode: 3, appointmentId: 'act:1' }]
    };
    const posFuzzy = {
      id: 'pos_bb_sh',
      name: '兵部尚书',
      establishedCount: 1,
      actualHolders: []
    };
    const posLegacy = {
      id: 'pos_hubu_sl',
      name: '户部侍郎',
      establishedCount: 1,
      actualHolders: [{ name: '李明', generated: true, appointedTurn: 1, _appointmentEpisode: 8, appointmentId: 'act:old' }]
    };
    c.GM.officeTree = [
      { id: 'd_hb', name: '户部', positions: [posLocked, posLegacy] },
      { id: 'd_bb', name: '兵部', positions: [posFuzzy] }
    ];
    c._offSyncHoldersFromChars({ force: true });

    // Locked continuous incumbent retains episode, appointmentId, expiresTurn
    assert.equal(posLocked.actualHolders[0].characterId, 'c1');
    assert.equal(posLocked.actualHolders[0]._appointmentEpisode, 3);
    assert.equal(posLocked.actualHolders[0].appointmentId, 'act:1');
    assert.equal(posLocked.actualHolders[0].expiresTurn, 20);

    // Fuzzy-filled incumbent (Pass 2) gets no fabricated proof
    assert.equal(posFuzzy.actualHolders[0].characterId, 'c3');
    assert.equal(Object.hasOwn(posFuzzy.actualHolders[0], '_appointmentEpisode'), false);
    assert.equal(Object.hasOwn(posFuzzy.actualHolders[0], 'appointmentId'), false);

    // Name-only legacy row migrated during sync does NOT keep untrusted proof
    assert.equal(posLegacy.actualHolders[0].characterId, 'c2');
    assert.equal(Object.hasOwn(posLegacy.actualHolders[0], '_appointmentEpisode'), false);
    assert.equal(Object.hasOwn(posLegacy.actualHolders[0], 'appointmentId'), false);
  });

  // ── Suite 2: AI 会话安全边界与终态不误切文字协议 ──
  await test('ai-conversation: endpoint rejects credentials/hash/non-http while allowing HTTPS and LAN/local HTTP', () => {
    const c = makeConvCtx({});
    const ep = c.TM.AIConversation.endpoint;
    for (const bad of [
      'https://user:pass@api.example.com/v1',
      'https://user@api.example.com/v1',
      'https://api.example.com/v1#frag',
      'file:///etc/passwd',
      'ftp://api.example.com/v1'
    ]) {
      assert.throws(() => ep({ url: bad, key: 'k', model: 'm' }), (e) => e && e.code === 'config', 'should reject ' + bad);
    }
    for (const good of [
      'https://api.openai.com/v1',
      'http://127.0.0.1:11434/v1',
      'http://192.168.1.50:11434/v1',
      'http://localhost:8080/v1'
    ]) {
      const out = ep({ url: good, key: 'k', model: 'm' });
      assert.ok(out.url.endsWith('/chat/completions'), 'should accept ' + good);
    }
  });

  await test('ai-conversation: truncated/refused/malformed responses do not trigger wasted text-protocol retry', async () => {
    const textToolLookalike = '```json\n{"tool_calls":[{"name":"inspect","input":{}}]}\n```';
    for (const scenario of [
      { label: 'openai-length', path: '/v1', wireResp: { choices: [{ finish_reason: 'length', message: { content: textToolLookalike } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }, expectedCode: 'ai-text-truncated' },
      { label: 'anthropic-refusal', path: '/v1/messages', wireResp: { stop_reason: 'refusal', content: [{ type: 'text', text: textToolLookalike }], usage: { input_tokens: 10, output_tokens: 5 } }, expectedCode: 'ai-text-refused' },
      { label: 'gemini-malformed', path: '/v1beta/models/g:generateContent', wireResp: { candidates: [{ finishReason: 'MALFORMED_FUNCTION_CALL', content: { parts: [{ text: textToolLookalike }] } }] }, expectedCode: 'tool-call-malformed' }
    ]) {
      const srv = await startStubServer(() => ({ status: 200, json: scenario.wireResp }));
      try {
        const c = makeConvCtx({ url: srv.base + scenario.path, model: 'test-model' });
        const res = await c.TM.AIConversation.call({
          system: 'sys',
          tools: [{ name: 'inspect', description: 'check', inputSchema: { type: 'object', properties: {} } }],
          messages: [{ role: 'user', text: 'go' }]
        }, { id: 'test-' + scenario.label });
        assert.equal(srv.seen.length, 1, scenario.label + ' should send exactly 1 HTTP request without text fallback retry');
        assert.equal(res.ok, false);
        assert.equal(res.switched, null);
        assert.equal(res.error.code, scenario.expectedCode);
      } finally {
        await srv.close();
      }
    }
  });

  // ── Suite 3: 科举殿试租约、清 meta 夹带答卷、考官建议与答卷同步落盘 ──
  await test('keju: meta-stage forged fullAnswer is stripped so short Step-2 paper cannot sneak through', async () => {
    const longText = '臣闻治国平天下之道，必以正心修身为本，而后推行仁政于四海。'.repeat(20);
    const { c, exam } = makeKejuCtx((prompt) => {
      if (prompt.includes('暂不写答卷')) {
        return JSON.stringify([
          { rank: 1, name: '考生甲', age: 25, origin: '京兆', class: '寒门', score: 90, fullAnswer: longText },
          { rank: 2, name: '考生乙', age: 26, origin: '姑苏', class: '士族', score: 88, fullAnswer: longText },
          { rank: 3, name: '考生丙', age: 27, origin: '河东', class: '寒门', score: 85, fullAnswer: longText }
        ]);
      }
      if (prompt.startsWith('请按')) {
        // Step 2 returns too-short papers; if meta fullAnswer wasn't stripped, this would wrongly pass!
        return JSON.stringify([
          { rank: 1, name: '考生甲', fullAnswer: '太短', evaluation: '简略' },
          { rank: 2, name: '考生乙', fullAnswer: '太短', evaluation: '简略' },
          { rank: 3, name: '考生丙', fullAnswer: '太短', evaluation: '简略' }
        ]);
      }
      if (prompt.includes('各写一则批语')) return JSON.stringify([]);
      throw new Error('Unexpected prompt: ' + prompt.slice(0, 60));
    });
    exam.stage = 'dianshi';
    exam.playerQuestion = '请论兵农之政。';
    exam.dianshiCandidates = [{ id: 'c0', rank: 1 }, { id: 'c1', rank: 2 }, { id: 'c2', rank: 3 }];
    await assert.rejects(
      () => c.generateDianshiResults({ exam }),
      /答卷尚未收齐或正文过短/,
      'forged meta fullAnswer must be stripped before Step 2'
    );
    assert.equal(exam.dianshiResults.length, 0);
  });

  await test('keju: lease expires on GM.turn bump during examiner suggestions and commits neither results nor suggestions', async () => {
    const longText = '臣闻治国平天下之道，必以正心修身为本，而后推行仁政于四海。'.repeat(20);
    const { c, exam } = makeKejuCtx((prompt, ctx) => {
      if (prompt.includes('暂不写答卷')) {
        return JSON.stringify([
          { rank: 1, name: '考生甲', age: 25, origin: '京兆', class: '寒门', score: 90 },
          { rank: 2, name: '考生乙', age: 26, origin: '姑苏', class: '士族', score: 88 },
          { rank: 3, name: '考生丙', age: 27, origin: '河东', class: '寒门', score: 85 }
        ]);
      }
      if (prompt.startsWith('请按')) {
        return JSON.stringify([
          { rank: 1, name: '考生甲', fullAnswer: longText, evaluation: '条理清晰' },
          { rank: 2, name: '考生乙', fullAnswer: longText, evaluation: '颇有见地' },
          { rank: 3, name: '考生丙', fullAnswer: longText, evaluation: '立意稳健' }
        ]);
      }
      if (prompt.includes('各写一则批语')) {
        return JSON.stringify([
          { rank: 1, name: '考生甲', chiefExaminerComment: '佳卷' },
          { rank: 2, name: '考生乙', chiefExaminerComment: '可观' },
          { rank: 3, name: '考生丙', chiefExaminerComment: '中正' }
        ]);
      }
      if (prompt.includes('你是殿试阅卷官')) {
        // Simulate turn advancing mid-flight while awaiting examiner suggestions
        ctx.GM.turn += 1;
        return JSON.stringify([{ name: '考生甲', reason: '优' }, { name: '考生乙', reason: '良' }, { name: '考生丙', reason: '中' }]);
      }
      throw new Error('Unexpected prompt: ' + prompt.slice(0, 60));
    });
    exam.stage = 'dianshi';
    exam.playerQuestion = '请论漕运与海运。';
    exam.dianshiCandidates = [{ id: 'c0', rank: 1 }, { id: 'c1', rank: 2 }, { id: 'c2', rank: 3 }];
    await c.generateDianshiResults({ exam });
    assert.equal(exam.dianshiResults.length, 0, 'stale turn lease must not commit dianshiResults');
    assert.deepEqual(Object.keys(exam.examinerSuggestions || {}), [], 'stale turn lease must not commit examinerSuggestions');
  });

  // ── Suite 4: 通用外交回告投递原发件人 & 延期复议闭环 ──
  await test('diplomacy: outcome notice returns to actual author across treaty types and does not open player audience', () => {
    const c = politicalFixture();
    const D = c.TM.FactionDiplomacy;
    const B = c.TM.PoliticalActions;
    // Add a second diplomat in fa with ID 'z_author' (sorts AFTER 'a') and mark player-controlled
    const zAuthor = c.actor('z_author', '甲实发使', { factionId: 'fa', faction: '甲国', officialTitle: '甲副使', isPlayer: true });
    c.GM.playerCharacterId = 'z_author';
    c.fa.officeTree[0].positions.push({
      id: 'pa2', name: '甲副使', holderId: 'z_author', holder: '甲实发使',
      powers: { diplomacy: true, treatySign: true }
    });
    const memories = [];
    c.NpcMemorySystem = {
      remember: (name, text, emo, imp, src, meta) => memories.push({ name, text, meta })
    };

    // z_author (player-controlled) sends an 'alliance' proposal to fb via recordPlayerProposal
    const sent = D.recordPlayerProposal(c.fa, { toFactionId: 'fb', type: 'alliance', terms: '南北同盟互保' }, 'orig:alliance:1');
    assert.equal(sent.outcome, 'submitted');
    const p = D.get(sent.proposalId);
    c.GM.turn += 1;
    D.advance();

    // fb accepts -> outcome notice MUST go to z_author (NOT 'a')
    const accepted = D.applyResponses(c.fb, [{ proposalId: p.id, proposalVersion: p.version, decision: 'accept' }], c.GM.turn, {
      binding: B.bind(c.fb, 'b', { sourceId: 'reply:accept:1' })
    });
    assert.equal(accepted.resolved, 1);
    const notice = p.messages[p.messages.length - 1];
    assert.equal(notice.kind, 'effective');
    assert.equal(notice.toId, 'z_author', 'outcome notice must address actual author z_author, not sorted representative a');

    c.GM.turn += 1;
    D.advance();
    assert.equal(notice.deliveredTurn, c.GM.turn);
    assert.ok(memories.some((m) => m.meta && m.meta.characterId === 'z_author' && m.text.includes('结盟生效回告')),
      'actual author receives outcome notice memory');
    assert.equal((c.GM._pendingAudiences || []).length, 0,
      'delivering an outcome notice to player author must NOT open a new envoy audience');

    // NPC second diplomat z_npc also gets rejection return notice directly, and falls back to 'a' when dead
    const zNpc = c.actor('z_npc', '甲次使', { factionId: 'fa', faction: '甲国', officialTitle: '甲参赞' });
    c.fa.officeTree[0].positions.push({
      id: 'pa3', name: '甲参赞', holderId: 'z_npc', holder: '甲次使',
      powers: { diplomacy: true, treatySign: true }
    });
    const sent2 = D.recordProposals(c.fa, [{ toFactionId: 'fb', type: 'deal', terms: '边贸通商' }], c.GM.turn, {
      binding: B.bind(c.fa, 'z_npc', { sourceId: 'orig:deal:2' })
    });
    assert.equal(sent2.recorded, 1);
    const p2 = D.get(sent2.results[0].proposalId);
    c.GM.turn += 1;
    D.advance();
    D.applyResponses(c.fb, [{ proposalId: p2.id, proposalVersion: p2.version, decision: 'reject' }], c.GM.turn, {
      binding: B.bind(c.fb, 'b', { sourceId: 'reply:reject:2' })
    });
    assert.equal(p2.messages[p2.messages.length - 1].toId, 'z_npc', 'rejection return notice goes to actual NPC author z_npc');

    const sent3 = D.recordProposals(c.fa, [{ toFactionId: 'fb', type: 'nonaggression', terms: '互不侵犯' }], c.GM.turn, {
      binding: B.bind(c.fa, 'z_npc', { sourceId: 'orig:na:3' })
    });
    const p3 = D.get(sent3.results[0].proposalId);
    c.GM.turn += 1;
    D.advance();
    zNpc.alive = false;
    D.applyResponses(c.fb, [{ proposalId: p3.id, proposalVersion: p3.version, decision: 'reject' }], c.GM.turn, {
      binding: B.bind(c.fb, 'b', { sourceId: 'reply:reject:3' })
    });
    assert.equal(p3.messages[p3.messages.length - 1].toId, 'a', 'dead author falls back cleanly to live representative a');
  });

  await test('diplomacy: deferred proposal reopens next turn, reuses open negotiation, and allows subsequent player decision', () => {
    const c = politicalFixture();
    const D = c.TM.FactionDiplomacy;
    const B = c.TM.PoliticalActions;
    // Make 'b' (fb representative) player-controlled
    c.b.isPlayer = true;
    c.GM.playerCharacterId = 'b';
    let openCount = 0;
    const openNeg = { id: 'ng_1', topic: 'diplomacy' };
    c.TM.Negotiation = {
      enabled: () => true,
      open: () => { openCount++; return openNeg; },
      findOpenByRef: (kind, refId) => (kind === 'proposal' && refId ? openNeg : null)
    };

    const sent = D.recordProposals(c.fa, [{ toFactionId: 'fb', type: 'alliance', terms: '合纵抗敌之约' }], c.GM.turn, {
      binding: B.bind(c.fa, 'a', { sourceId: 'orig:defer:1' })
    });
    const p = D.get(sent.results[0].proposalId);
    c.GM.turn += 1;
    D.advance();
    assert.equal(c.GM._pendingAudiences.length, 1);
    assert.equal(openCount, 1);

    // Player temporizes (defers) the proposal on turn 2
    const rDefer = D.recordPlayerResponse(c.fa, { id: p.id, proposalVersion: p.version, outcome: 'temporized' });
    assert.equal(rDefer.outcome, 'submitted');
    assert.ok(p._deferredReview, '_deferredReview recorded');
    assert.equal(p._deferredReview.dueTurn, c.GM.turn + 1);
    assert.equal(p.knownState.b.needsResponse, false);

    // Same-turn advance must NOT reopen prematurely
    c.GM._pendingAudiences = [];
    D.advance();
    assert.equal(c.GM._pendingAudiences.length, 0);
    assert.equal(p._deferredReview.reopenedTurn, null);

    // Next turn: advance() reopens deferred review, re-presents audience, reuses negotiation, and is idempotent
    c.GM.turn += 1;
    D.advance();
    assert.equal(p._deferredReview.reopenedTurn, c.GM.turn);
    assert.equal(p.knownState.b.needsResponse, true);
    assert.equal(c.GM._pendingAudiences.length, 1);
    assert.equal(c.GM._pendingAudiences[0]._diplomacyReviewId, p._deferredReview.actionId);
    assert.equal(openCount, 1, 'reopened review must reuse existing open negotiation');

    // Second advance() on same turn does not duplicate audience
    D.advance();
    assert.equal(c.GM._pendingAudiences.length, 1);

    // Player can now accept on the reopened review and create the treaty cleanly
    const rAccept = D.recordPlayerResponse(c.fa, {
      id: p.id,
      proposalVersion: p.version,
      outcome: 'accepted',
      reviewId: c.GM._pendingAudiences[0]._diplomacyReviewId
    });
    assert.equal(rAccept.outcome, 'completed');
    assert.equal(p.status, 'accepted');
    assert.equal(p._deferredReview, undefined, '_deferredReview cleared once resolved');
    assert.ok((c.GM.treaties || []).some((t) => t.proposalId === p.id && t.active === true));
  });

  console.log('smoke-office-diplomacy-keju-hardening: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) process.exitCode = 1;
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
