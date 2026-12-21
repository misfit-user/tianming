// tm-referee-harness.js — 新裁判线正式回合运行器与收口成史桥（推演两分·M3）
//
// 职责（tuiyan-liangfen.md §3.13～§3.19）：
//   1. 显式开关（P.conf.refereeModeEnabled，缺省关）：绝不静默影响传统 LLM、Agent 或隔离预演（TM.Referee.Turn）。
//   2. 新旧界面同接：支持传统回合与即时时钟推演窗口（ctx.meta.clockDriven），失败显式中止，绝不穿越回旧式 LLM。
//   3. 写回拆头尾：开工仅走一次性政治/行动账推进，全程由裁判写口逐笔原子落账，不跑旧主写回批与三处叙事补录。
//   4. 独立成史（收口不连坐裁决）：另开无工具单轮对话，只给能证实已公开的实账，模型仅编次，不写新事实；
//      若史官模型出错或格式异常，不回滚已核验落账，确定性按实账回执拼出兜底史录并记可延后提醒。
//   5. 跨期承接：落盘留案索引（GM._refereeDeferred）与收工记要（TM.Referee.Prompt.saveMemo），
//      产出 closeoutSummary 供过渡期 NPC 子调用与界面成果栏（「结 X 件，落账 Y 条，未成 Z 条」）消费。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var attested = new WeakMap();
  var recordProofs = new WeakMap();
  var RECORD_SOURCE = 'referee-formal-receipts';
  var MAX_HISTORIAN_ROWS = 64;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function isEnabled(cfg) {
    cfg = cfg || global.P || {};
    var conf = cfg.conf || {};
    var ai = cfg.ai || {};
    return conf.refereeModeEnabled === true || ai.refereeModeEnabled === true;
  }

  function setEnabled(on, cfg) {
    cfg = cfg || global.P;
    if (!cfg || typeof cfg !== 'object') return false;
    if (!cfg.conf || typeof cfg.conf !== 'object') cfg.conf = {}; // arch-ok TM.Referee.Harness owns refereeModeEnabled toggle
    cfg.conf.refereeModeEnabled = !!on; // arch-ok TM.Referee.Harness owns refereeModeEnabled toggle
    if (typeof global.saveP === 'function') {
      try { global.saveP({ light: true }); } catch (_e) { /* 离线或测试态无存储时跳过 */ }
    }
    return cfg.conf.refereeModeEnabled;
  }

  function isHarnessCtx(ctx) {
    if (!ctx || typeof ctx !== 'object') return false;
    if (Referee.Turn && typeof Referee.Turn.isTrial === 'function' && Referee.Turn.isTrial(ctx)) return false;
    return !!(ctx.meta && ctx.meta.aiMode === 'referee') || attested.has(ctx);
  }

  function assertWorldOwner(ctx) {
    var txn = ctx && ctx.meta && ctx.meta.transaction;
    if (!txn) return;
    if (ctx.signal && ctx.signal.aborted || (ctx.meta && ctx.meta.signal && ctx.meta.signal.aborted)) {
      throw Object.assign(new Error('裁判推演已取消'), { code: 'AI_ABORTED' });
    }
    if (typeof global._tmEndTurnTransactionCurrent === 'function' && !global._tmEndTurnTransactionCurrent(txn)) {
      throw Object.assign(new Error('裁判推演期间世界已切换'), { code: 'AI_STALE_WORLD' });
    }
  }

  // The shared record writer also publishes history into memory, yearbooks and
  // desktop exports. A landed write is not proof that its details are public.
  // Unknown receipt kinds, local/secret news and model prose stay in their owner ledgers.
  function publicMaterial(game, asm) {
    var pending = TM.Timeline && typeof TM.Timeline.listPending === 'function'
      ? TM.Timeline.listPending(game, { visibility: 'public' }) : [];
    var scheduleDays = new Map(pending.map(function(entry) { return [str(entry.id), entry.day]; }));
    var receipts = [];
    var used = new Set();
    asm.writes.book.list().forEach(function(row) {
      var id = str(row && row.receipt);
      if (!/^(?:[sj]\d+\.)?r[1-9]\d*$/.test(id) || used.has(id) || row.slip) return;
      var fact = '';
      if (row.tool === 'message' && row.layer === 'world' && arr(row.delivered).indexOf('evtLog') >= 0) {
        // Delivery is a proved fact. The contents are a report, not proof that it happened.
        fact = '本期有一条公开消息登记入簿。';
      } else if (row.tool === 'timeline' && row.action === 'schedule' && row.visibility === 'public' &&
                 Number.isSafeInteger(row.day) && row.day > 0 && scheduleDays.get(str(row.id)) === row.day) {
        fact = '本期登记一项公开排期，拟定第 ' + row.day + ' 日；未记为既成事实。';
      } else if (row.tool === 'case_review' && typeof row.caseId === 'string' &&
                 row.timelineId === 'case-review:' + row.caseId && Number.isSafeInteger(row.after) &&
                 row.after > 0 && scheduleDays.get(row.timelineId) === row.after) {
        // listPending has already cross-checked the original public corruption case and event notice.
        fact = '本期为公开待决弹章议定第 ' + row.after + ' 日复核，未处置原案。';
      }
      if (!fact) return;
      used.add(id);
      receipts.push({ id: id, tool: row.tool, fact: fact });
    });
    return receipts;
  }

  function historianOrder(reply, receipts) {
    var text = reply && (reply.text || (reply.assistant && reply.assistant.text));
    if (!reply || !reply.ok || typeof text !== 'string' || text.length > 4000 ||
        arr(reply.toolCalls).length || arr(reply.assistant && reply.assistant.toolCalls).length) return null;
    var out;
    try { out = JSON.parse(text); } catch (_e) { return null; }
    if (!out || Object.keys(out).length !== 2 || ['annal', 'plain'].indexOf(out.style) < 0 ||
        !Array.isArray(out.order) || out.order.length !== receipts.length || new Set(out.order).size !== receipts.length) return null;
    var byId = new Map(receipts.map(function(r) { return [r.id, r]; }));
    return out.order.every(function(id) { return byId.has(id); })
      ? { style: out.style, ordered: out.order.map(function(id) { return byId.get(id); }) } : null;
  }

  function historyTitle(game, turn) {
    var sovereign = false;
    try {
      if (TM.PerspectiveInfer && typeof TM.PerspectiveInfer.isSovereignMode === 'function') {
        sovereign = TM.PerspectiveInfer.isSovereignMode(game) === true;
      } else if (TM.Seat && typeof TM.Seat.of === 'function') {
        var seat = TM.Seat.of(game);
        sovereign = !!seat && seat.ruler === true;
      }
    } catch (_e) { /* Unknown viewpoint gets the more limited chronicle. */ }
    return '第' + turn + '回合·' + (sovereign ? '时政纪要' : '见闻纪事');
  }

  async function compileHistory(game, ctx, asm, opts, unverifiedFacets) {
    var receipts = publicMaterial(game, asm);
    var callFn = opts.historianCall || opts.call || global.callAIConversation;
    var selected = null;
    var historianError = '';
    var turn = Number(game && game.turn) || 1;

    if (typeof callFn === 'function' && opts.skipHistorianModel !== true && receipts.length > 1 && receipts.length <= MAX_HISTORIAN_ROWS) {
      var conv = {
        system: '你是独立史官，只给公开实账编次。返回 {"order":["原编号"],"style":"annal"}；每个编号恰出现一次，无编号则给空数组。style 只能为 annal 或 plain。不得添加事实、正文或其他字段，不调用工具。',
        tools: [],
        transport: 'native',
        messages: [{ role: 'user', text: JSON.stringify({ turn: turn, rows: receipts }) }]
      };
      var callOpts = Object.assign({
        id: 'referee-historian', maxTokens: 800, temperature: 0,
        signal: (ctx && ctx.signal) || (ctx && ctx.meta && ctx.meta.signal) || opts.signal
      }, opts.historianCallOptions || {});
      try {
        selected = historianOrder(await callFn(conv, callOpts), receipts);
        if (!selected) historianError = '史官未返回有效的公开回执编次';
      } catch (_e) {
        historianError = '史官调用失败，已按公开回执成史';
      }
    }

    if (historianError && TM.Endturn && TM.Endturn.Validity && typeof TM.Endturn.Validity.defer === 'function' && ctx) {
      TM.Endturn.Validity.defer(ctx, 'referee-historian', historianError);
    }
    var ordered = selected ? selected.ordered : receipts;
    var summary = ordered.length ? '本期有 ' + ordered.length + ' 条公开实账可录。' : '本期无可公开入史的核验回执。';
    var warning = unverifiedFacets ? '有 ' + unverifiedFacets + ' 个必审面未获核验。' : '';
    var body = ordered.length ? ordered.map(function(r) { return '〔' + r.id + '〕' + r.fact; })
      .join(selected && selected.style === 'annal' ? '\n\n' : '\n') + (warning ? '\n' + warning : '') : summary + warning;
    summary += warning;
    var MC = TM.Endturn && TM.Endturn.ModeContract;
    var rawOut = {
      szjTitle: historyTitle(game, turn), szjSummary: summary,
      shizhengji: body, zhengwen: body, shiluText: body, turnSummary: summary,
      playerStatus: '', playerInner: '', hourenXishuo: '',
      basis_refs: Object.freeze(ordered.map(function(r) { return r.id; })),
      personnelChanges: [], suggestions: []
    };
    var out = MC && typeof MC.normalizeResult === 'function' ? MC.normalizeResult(rawOut, 'referee') : Object.assign({ mode: 'referee', agentMode: false }, rawOut);
    if (MC && typeof MC.validateResult === 'function') {
      var proof = MC.validateResult(out, 'referee');
      if (!proof.ok) throw new Error('裁判成史契约校验失败：' + proof.problems.join('；'));
    }
    return { result: out, visibleReceipts: ordered, historianFallback: !selected, historianError: historianError };
  }

  function formatOutcomeBadge(closeout) {
    if (!closeout || !closeout.docketSummary) return '';
    var s = closeout.docketSummary;
    return '已核结 ' + (Number(s.closed) || 0) + '/' + (Number(s.total) || 0) + ' 件，落账 ' + (Number(closeout.landedCount) || 0) + ' 条' +
      (s.failed ? '，未成 ' + s.failed + ' 条' : '') +
      (s.deferred ? '，留案 ' + s.deferred + ' 件' : '') +
      (closeout.gapCount ? '，缺口 ' + closeout.gapCount + ' 条' : '');
  }

  // The generic runner can automatically defer a matter after repeated early
  // exits, not just through the controlled deferMatter tool. In formal mode
  // a missing mandatory review is an unverified result, never a successful
  // review; replaying an already-landed matter would repeat those writes.
  function verifyCloseout(asm) {
    var unverifiedFacets = [];
    var landedUnclosed = new Set();
    asm.docket.items().forEach(function(item) {
      if (item.kind === 'facet' && item.status !== 'closed') unverifiedFacets.push(item.id);
      if (item.status === 'deferred' && asm.writes.book.of(item.id).length > 0) landedUnclosed.add(item.id);
    });
    var summary = asm.docket.summary();
    asm.docket.items().forEach(function(item) {
      if (item.status !== 'deferred' ||
          (item.kind !== 'facet' && !landedUnclosed.has(item.id))) return;
      summary.deferred--;
      summary.failed++;
    });
    return { summary: summary, unverifiedFacets: unverifiedFacets, landedUnclosed: landedUnclosed };
  }

  /**
   * 正式裁判模式主入口（由 tm-endturn-pipeline-steps.js ai 步调用，或独立集成测试直调）
   */
  async function run(ctx, opts) {
    ctx = ctx || { input: {}, results: {}, meta: {} };
    opts = opts || {};
    var game = opts.GM || global.GM;
    var cfg = opts.P || global.P || {};
    if (!game) throw new Error('当前世界未就绪（GM 缺失）');
    if (!Referee.Casebook || typeof Referee.Casebook.assemble !== 'function') {
      throw new Error('裁判案单装配器未加载（TM.Referee.Casebook）');
    }

    assertWorldOwner(ctx);

    // 1. 共用确定性账头：不跑旧模型写回，仍须结算普通 NPC 原队列。
    // 正式模式不持隔离试验的分区；既有 flush 会保护已接管的凭据。
    var apply = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply;
    if (opts.skipPoliticalAdvance !== true) {
      var hasPrelude = apply && typeof apply.advancePoliticalLedger === 'function' &&
        typeof apply.settlePoliticalLedger === 'function';
      if (hasPrelude && game === global.GM) {
        apply.advancePoliticalLedger(true);
        apply.settlePoliticalLedger();
      } else if (ctx.meta && ctx.meta.transaction) {
        throw new Error('原政治账结算入口未装载或不属于本期世界');
      }
    }

    // 2. 装配通用裁判会话并运行多轮循环
    var clockWindow = ctx.meta && ctx.meta.clockWindow;
    var simTime = !clockWindow && TM.SimTime && typeof TM.SimTime.read === 'function' ? TM.SimTime.read(game) : null;
    var turnWindow = simTime && simTime.pending;
    if (!turnWindow || turnWindow.status !== 'prepared' || turnWindow.fromTurn !== Number(game.turn)) turnWindow = null;
    var asm = Referee.Casebook.assemble(game, cfg, {
      edicts: ctx.input && ctx.input.edicts,
      xinglu: ctx.input && ctx.input.xinglu,
      clockWindow: clockWindow,
      turnWindow: turnWindow,
      previousDeferred: Array.isArray(game._refereeDeferred) ? game._refereeDeferred : [],
      extraItems: opts.extraItems,
      closed: opts.closed,
      delegate: opts.delegate,
      includeFacets: opts.includeFacets
    });

    var runOpts = {
      call: opts.call,
      callOptions: Object.assign({ id: 'referee-harness', maxTokens: 4096 }, opts.callOptions || {}),
      limits: opts.limits || { calls: 60, tokens: 120000, ms: 12 * 60 * 1000 },
      signal: (ctx && ctx.signal) || (ctx && ctx.meta && ctx.meta.signal) || opts.signal,
      journal: opts.journal,
      resume: opts.resume,
      onEvent: opts.onEvent,
      rollback: opts.rollback,
      gate: function() { assertWorldOwner(ctx); return ''; }
    };

    var runner = asm.createRun(runOpts);
    var got = await runner.go();
    assertWorldOwner(ctx);

    if (!got || !got.stop || got.stop.reason !== 'done') {
      var why = str(got && got.stop && (got.stop.message || got.stop.reason)) || '裁判未能完成全部必办案单';
      var MC = TM.Endturn && TM.Endturn.ModeContract;
      if (MC && typeof MC.ModeExecutionError === 'function') {
        throw new MC.ModeExecutionError('referee', 'referee-incomplete', why, { stop: got && got.stop });
      }
      throw Object.assign(new Error(why), { code: 'REFEREE_INCOMPLETE' });
    }

    // 3. 独立成史不连坐已落账；收工自动留案不能冒作已经核验。
    var close = verifyCloseout(asm);
    var hist = await compileHistory(game, ctx, asm, opts, close.unverifiedFacets.length);
    assertWorldOwner(ctx);

    // 4. 跨期承接：保存留案索引与收工记要（专有字段，不碰普通旧账）
    var deferred = asm.extractDeferred().filter(function(row) { return !close.landedUnclosed.has(row.id); });
    game._refereeDeferred = clone(deferred); // arch-ok TM.Referee.Harness persists deferred referee matters for next turn
    if (Referee.Prompt && typeof Referee.Prompt.saveMemo === 'function') {
      var openThreads = deferred.map(function(d) { return d.title + (d.reason ? '（' + d.reason + '）' : ''); });
      var memoSummary = str(hist.result.turnSummary) || str(hist.result.szjSummary);
      if (memoSummary || openThreads.length) {
        Referee.Prompt.saveMemo(game, {
          summary: memoSummary,
          openThreads: openThreads
        });
      }
    }

    // 即时时钟由同一个正式事务在存盘前作唯一进位，裁判办案不自行进位。

    var closeout = {
      turn: Number(game.turn) || 1,
      mode: 'referee',
      docketSummary: close.summary,
      unverifiedFacets: close.unverifiedFacets,
      landedUnclosedCount: close.landedUnclosed.size,
      landedCount: asm.writes.book.size(),
      gapCount: asm.writes.gaps.list().length,
      deferredCount: deferred.length,
      receiptIds: hist.visibleReceipts.map(function(r) { return r.id; }),
      closedAccounts: [], // 原案经过没有逐项公开凭据，不进入共享成果。
      historianFallback: hist.historianFallback,
      historianError: hist.historianError,
      badge: ''
    };
    closeout.badge = formatOutcomeBadge(closeout);

    var frozenResult = Object.freeze(hist.result);
    ctx.results = ctx.results || {};
    ctx.meta = ctx.meta || {};
    ctx.input = ctx.input || {};
    ctx.results.aiResult = frozenResult;
    ctx.results.refereeCloseout = closeout;
    ctx.meta.aiMode = 'referee';
    ctx.meta.aiModeContract = { ok: true, mode: 'referee', problems: [] };
    ctx.input._aiInferRan = true;

    attested.set(ctx, { result: frozenResult, publicRefs: hist.visibleReceipts });

    return ctx;
  }

  function mainResult(ctx) {
    var a = attested.get(ctx);
    return a && ctx && ctx.results && ctx.results.aiResult === a.result
      ? { referee: a.result, narrative: a.result.shizhengji }
      : null;
  }

  function publicRefs(ctx) {
    var a = attested.get(ctx);
    return a ? clone(a.publicRefs) : [];
  }

  function recordLineage(ctx) {
    var a = attested.get(ctx);
    var lineage = Object.freeze({ source: RECORD_SOURCE });
    if (a && mainResult(ctx)) recordProofs.set(lineage, a);
    return lineage;
  }

  function recordProof(lineage) {
    var a = recordProofs.get(lineage);
    return a ? { result: a.result, publicRefs: clone(a.publicRefs) } : null;
  }

  Referee.Harness = {
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    isHarnessCtx: isHarnessCtx,
    run: run,
    compileHistory: compileHistory,
    mainResult: mainResult,
    publicRefs: publicRefs,
    recordLineage: recordLineage,
    recordProof: recordProof,
    formatOutcomeBadge: formatOutcomeBadge
  };
})(typeof window !== 'undefined' ? window : globalThis);
