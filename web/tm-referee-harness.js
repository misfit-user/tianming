// tm-referee-harness.js — 新裁判线正式回合运行器与收口成史桥（推演两分·M3）
//
// 职责（tuiyan-liangfen.md §3.13～§3.19）：
//   1. 显式开关（P.conf.refereeModeEnabled，缺省关）：绝不静默影响传统 LLM、Agent 或隔离预演（TM.Referee.Turn）。
//   2. 新旧界面同接：支持传统回合与即时时钟推演窗口（ctx.meta.clockDriven），失败显式中止，绝不穿越回旧式 LLM。
//   3. 写回拆头尾：开工仅走一次性政治/行动账推进，全程由裁判写口逐笔原子落账，不跑旧主写回批与三处叙事补录。
//   4. 独立成史（收口不连坐裁决）：另开无工具单轮对话，只喂经视角过滤与暗事脱敏的实账回执、已结案摘要与账目实变；
//      若史官模型出错或格式异常，不回滚已核验落账，确定性按实账回执拼出兜底史录并记可延后提醒。
//   5. 跨期承接：落盘留案索引（GM._refereeDeferred）与收工记要（TM.Referee.Prompt.saveMemo），
//      产出 closeoutSummary 供过渡期 NPC 子调用与界面成果栏（「结 X 件，落账 Y 条，未成 Z 条」）消费。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var attested = new WeakMap();

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function clip(s, n) {
    s = str(s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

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

  function summarizeReceiptRow(row) {
    if (!row || typeof row !== 'object') return '';
    if (str(row.summary)) return str(row.summary);
    var parts = [str(row.tool) || str(row.field) || '变动'];
    if (str(row.who)) parts.push(str(row.who));
    if (str(row.kind)) parts.push(str(row.kind));
    if (str(row.title)) parts.push(str(row.title));
    if (str(row.path)) parts.push(str(row.path));
    if (str(row.key)) parts.push(str(row.key));
    if (row.before !== undefined && row.after !== undefined) {
      parts.push(String(row.before) + '→' + String(row.after));
    } else if (str(row.cause)) {
      parts.push(str(row.cause));
    } else if (str(row.text)) {
      parts.push(clip(row.text, 80));
    } else if (str(row.reason)) {
      parts.push(clip(row.reason, 80));
    }
    return parts.join(' · ');
  }

  function isReceiptVisibleToSeat(game, row, seat) {
    if (!row || typeof row !== 'object') return false;
    // 暗事风声与隐秘排期绝不泄入公开成史输入
    if (row.tool === 'message' && row.layer === 'rumor') return false;
    if (row.tool === 'timeline' && row.visibility === 'hidden') return false;
    if (row.tool === 'reportGap') return false;
    if (seat && TM.PerspectiveInfer && typeof TM.PerspectiveInfer.isKnownToSeat === 'function') {
      try {
        var entityRef = str(row.who || row.target || row.faction || row.region || '');
        if (entityRef && row.visibility === 'hidden') {
          return !!TM.PerspectiveInfer.isKnownToSeat(game, seat, { subject: entityRef, visibility: 'hidden' });
        }
      } catch (_e) { /* 视角判断缺字段时按公开实账保底 */ }
    }
    return true;
  }

  function filterVisibleMaterial(game, ctx, asm) {
    var seat = null;
    if (TM.Seat && typeof TM.Seat.of === 'function' && game) {
      try { seat = TM.Seat.of(game); } catch (_e) { seat = null; }
    }
    var landedAll = asm.writes.book.list();
    var visibleReceipts = [];
    landedAll.forEach(function(r) {
      if (!isReceiptVisibleToSeat(game, r, seat)) return;
      visibleReceipts.push({
        id: str(r.receipt),
        matter: str(r.matter),
        tool: str(r.tool),
        field: str(r.field),
        fact: summarizeReceiptRow(r)
      });
    });

    var visibleAccounts = [];
    var hiddenClosedCount = 0;
    asm.docket.items().forEach(function(it) {
      if (!it || (it.status !== 'closed' && it.status !== 'failed')) return;
      if (it.known || it.kind === 'facet') {
        visibleAccounts.push({
          matter: it.id,
          title: it.title,
          status: it.status,
          result: str(it.result),
          account: clip(it.account || it.reason || '', 320)
        });
      } else {
        hiddenClosedCount++;
      }
    });

    var ledgerFacts = '';
    if (TM.TurnLedgerFacts && typeof TM.TurnLedgerFacts.block === 'function') {
      try { ledgerFacts = clip(TM.TurnLedgerFacts.block(game, ctx) || '', 2000); }
      catch (_e) { ledgerFacts = ''; }
    }

    var lastShijiTail = '';
    var hist = game && Array.isArray(game.shijiHistory) ? game.shijiHistory : [];
    if (hist.length) {
      var prev = hist[hist.length - 1];
      var prevTxt = str(prev && (prev.shizhengji || prev.zhengwen || prev.turnSummary));
      if (prevTxt) lastShijiTail = prevTxt.slice(-240);
    }

    var isSovereign = !seat || seat.ruler !== false;
    return {
      isSovereign: isSovereign,
      visibleReceipts: visibleReceipts,
      visibleAccounts: visibleAccounts,
      hiddenClosedCount: hiddenClosedCount,
      ledgerFacts: ledgerFacts,
      lastShijiTail: lastShijiTail
    };
  }

  function extractJsonObject(text) {
    var s = str(text);
    if (!s) return null;
    try { return JSON.parse(s); } catch (_e) { /* 尝试剥除 Markdown 代码块 */ }
    var fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) {
      try { return JSON.parse(fence[1].trim()); } catch (_e2) { /* 继续首尾括号提取 */ }
    }
    var a = s.indexOf('{');
    var b = s.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try { return JSON.parse(s.slice(a, b + 1)); } catch (_e3) { return null; }
    }
    return null;
  }

  function buildDeterministicFallbackHistory(game, mat, docketSum) {
    var turn = Number(game && game.turn) || 1;
    var parts = [];
    mat.visibleAccounts.forEach(function(a) {
      if (a.account) parts.push('【' + a.title + '】' + a.account);
    });
    if (!parts.length && mat.visibleReceipts.length) {
      mat.visibleReceipts.forEach(function(r) {
        parts.push('〔' + r.id + '〕' + r.fact);
      });
    }
    var body = parts.length
      ? parts.join('\n')
      : ('第 ' + turn + ' 回合朝野平稳，诸案均已核结（结 ' + docketSum.closed + ' 件，落账 ' + mat.visibleReceipts.length + ' 条）。');
    var title = mat.isSovereign ? ('第' + turn + '回合·时政纪要') : ('第' + turn + '回合·见闻纪事');
    var summary = '结 ' + docketSum.closed + ' 件、落账 ' + mat.visibleReceipts.length + ' 条' +
      (docketSum.failed ? '、未成 ' + docketSum.failed + ' 条' : '') + '。';
    return {
      szjTitle: title,
      szjSummary: summary,
      shizhengji: body,
      zhengwen: body,
      shiluText: body,
      turnSummary: summary,
      playerStatus: '',
      playerInner: '',
      hourenXishuo: ''
    };
  }

  async function compileHistory(game, cfg, ctx, asm, opts) {
    var mat = filterVisibleMaterial(game, ctx, asm);
    var docketSum = asm.docket.summary();
    var callFn = opts.historianCall || opts.call || global.callAIConversation;
    var parsed = null;
    var historianFallback = false;
    var historianError = null;

    if (typeof callFn === 'function' && opts.skipHistorianModel !== true) {
      var turn = Number(game && game.turn) || 1;
      var perspectiveNote = mat.isSovereign
        ? '当前为元首视角：按国史实录与时政记体例行文。'
        : '当前为非元首视角：按当事人年谱见闻行文，严禁写其无法知晓的宫廷或敌国秘事，禁用「陛下」「朕」等错位称谓。';
      var system = [
        '你是独立史官，只根据下方经核验的实账回执与已结案摘要撰写本期史录。',
        perspectiveNote,
        '铁律：绝不编造回执之外的死亡、任免、拨款、战果或条约；暗事与未披露事项不写入正文。',
        '请仅返回单个 JSON 对象（不调用工具）：',
        '{"szjTitle":"10至24字标题","szjSummary":"30至80字提要","shizhengji":"主史记正文","shiluText":"文言实录","turnSummary":"一句话本回总结","playerStatus":"当前处境简述","playerInner":"心境简述","hourenXishuo":"后人评述（可空）"}'
      ].join('\n');

      var payload = {
        turn: turn,
        docketSummary: docketSum,
        visibleAccounts: mat.visibleAccounts,
        visibleReceipts: mat.visibleReceipts,
        ledgerFacts: mat.ledgerFacts || undefined,
        previousEnding: mat.lastShijiTail || undefined
      };
      var conv = {
        system: system,
        tools: [],
        transport: 'native',
        messages: [{ role: 'user', text: JSON.stringify(payload) }]
      };
      var callOpts = Object.assign({
        id: 'referee-historian',
        maxTokens: 2400,
        temperature: 0.4,
        signal: (ctx && ctx.signal) || (ctx && ctx.meta && ctx.meta.signal) || opts.signal
      }, opts.historianCallOptions || {});

      try {
        var reply = await callFn(conv, callOpts);
        var txt = reply && (reply.text || (reply.assistant && reply.assistant.text));
        if (reply && reply.ok && typeof txt === 'string') {
          var obj = extractJsonObject(txt);
          if (obj && typeof obj === 'object' && !Array.isArray(obj) && (str(obj.shizhengji) || str(obj.zhengwen) || str(obj.shiluText))) {
            parsed = obj;
          } else {
            historianError = new Error('史官返回 JSON 缺少有效正文');
          }
        } else {
          historianError = new Error(str(reply && reply.error && reply.error.message) || '史官模型未返回有效回答');
        }
      } catch (e) {
        historianError = e;
      }
    }

    var base;
    if (parsed) {
      var mainText = str(parsed.shizhengji) || str(parsed.zhengwen) || str(parsed.shiluText);
      base = {
        szjTitle: str(parsed.szjTitle) || ('第' + (Number(game && game.turn) || 1) + '回合纪事'),
        szjSummary: str(parsed.szjSummary) || clip(mainText, 80),
        shizhengji: mainText,
        zhengwen: str(parsed.zhengwen) || mainText,
        shiluText: str(parsed.shiluText) || mainText,
        turnSummary: str(parsed.turnSummary) || clip(mainText, 80),
        playerStatus: str(parsed.playerStatus),
        playerInner: str(parsed.playerInner),
        hourenXishuo: str(parsed.hourenXishuo)
      };
    } else {
      historianFallback = true;
      base = buildDeterministicFallbackHistory(game, mat, docketSum);
      // 成史失败不连坐已核验落账：登记可延后告警，继续完成回合提交
      if (historianError && TM.Endturn && TM.Endturn.Validity && typeof TM.Endturn.Validity.defer === 'function' && ctx) {
        try { TM.Endturn.Validity.defer(ctx, 'referee-historian', historianError); }
        catch (_e) { /* 登记告警异常不阻断兜底成史 */ }
      }
    }

    var basisRefs = mat.visibleReceipts.map(function(r) { return r.id; }).filter(Boolean);
    var MC = TM.Endturn && TM.Endturn.ModeContract;
    var rawOut = Object.assign({}, base, {
      basis_refs: basisRefs,
      personnelChanges: [],
      suggestions: []
    });
    var out = MC && typeof MC.normalizeResult === 'function' ? MC.normalizeResult(rawOut, 'referee') : Object.assign({ mode: 'referee', agentMode: false }, rawOut);
    if (MC && typeof MC.validateResult === 'function') {
      var proof = MC.validateResult(out, 'referee');
      if (!proof.ok) throw new Error('裁判成史契约校验失败：' + proof.problems.join('；'));
    }
    return {
      result: out,
      visibleReceipts: mat.visibleReceipts,
      visibleAccounts: mat.visibleAccounts,
      historianFallback: historianFallback,
      historianError: historianError ? str(historianError.message || historianError) : ''
    };
  }

  function formatOutcomeBadge(closeout) {
    if (!closeout || !closeout.docketSummary) return '';
    var s = closeout.docketSummary;
    var settled = (Number(s.closed) || 0) + (Number(s.failed) || 0) + (Number(s.deferred) || 0);
    return '结 ' + settled + '/' + (Number(s.total) || 0) + ' 件，落账 ' + (Number(closeout.landedCount) || 0) + ' 条' +
      (s.failed ? '，未成 ' + s.failed + ' 条' : '') +
      (closeout.gapCount ? '，缺口 ' + closeout.gapCount + ' 条' : '');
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

    // 1. 写回头部（每回合只跑一次的确定性准备）
    var apply = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply;
    if (apply && typeof apply.advancePoliticalLedger === 'function' && opts.skipPoliticalAdvance !== true) {
      try { apply.advancePoliticalLedger(true); }
      catch (_e) { /* 最小世界无政治行动账时跳过 */ }
    }

    // 2. 装配通用裁判会话并运行多轮循环
    var asm = Referee.Casebook.assemble(game, cfg, {
      edicts: ctx.input && ctx.input.edicts,
      xinglu: ctx.input && ctx.input.xinglu,
      clockWindow: ctx.meta && ctx.meta.clockWindow,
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

    // 3. 独立史官成史（只读回执与可见结案摘要；史官失败不连坐回滚裁决）
    var hist = await compileHistory(game, cfg, ctx, asm, opts);
    assertWorldOwner(ctx);

    // 4. 跨期承接：保存留案索引与收工记要（专有字段，不碰普通旧账）
    var deferred = asm.extractDeferred();
    game._refereeDeferred = clone(deferred); // arch-ok TM.Referee.Harness persists deferred referee matters for next turn
    if (Referee.Prompt && typeof Referee.Prompt.saveMemo === 'function') {
      var openThreads = deferred.map(function(d) { return d.title + (d.reason ? '（' + d.reason + '）' : ''); });
      var memoSummary = str(hist.result.turnSummary) || str(hist.result.szjSummary);
      if (memoSummary || openThreads.length) {
        Referee.Prompt.saveMemo(game, {
          summary: memoSummary,
          openThreads: openThreads,
          trends: hist.visibleAccounts.filter(function(a) { return a.result && a.result !== '本期无事'; }).map(function(a) { return a.title + '：' + a.result; }).slice(0, 6)
        });
      }
    }

    // 时钟推演窗口收尾
    if (ctx.meta && ctx.meta.clockDriven && TM.Clock && typeof TM.Clock.markInferenceDone === 'function') {
      try { TM.Clock.markInferenceDone(game); } catch (_e) { /* 时钟未开启时跳过 */ }
    }

    var closeout = {
      turn: Number(game.turn) || 1,
      mode: 'referee',
      docketSummary: asm.docket.summary(),
      landedCount: asm.writes.book.size(),
      gapCount: asm.writes.gaps.list().length,
      deferredCount: deferred.length,
      receiptIds: hist.visibleReceipts.map(function(r) { return r.id; }),
      closedAccounts: hist.visibleAccounts,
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

    var pubRefs = hist.visibleReceipts.map(function(r) { return { id: r.id, tool: r.tool, fact: r.fact }; });
    attested.set(ctx, { result: frozenResult, publicRefs: pubRefs, closeout: closeout });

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

  Referee.Harness = {
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    isHarnessCtx: isHarnessCtx,
    run: run,
    compileHistory: compileHistory,
    mainResult: mainResult,
    publicRefs: publicRefs,
    formatOutcomeBadge: formatOutcomeBadge
  };
})(typeof window !== 'undefined' ? window : globalThis);
