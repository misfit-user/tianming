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

  function safeLabel(s, maxLen) {
    var v = str(s);
    if (!v || v.length > (maxLen || 48) || /[\r\n<>〔〕\u0000-\u001f]/.test(v)) return '';
    return v;
  }

  function findLiveFaction(game, ref) {
    var list = arr(game && game.facs);
    var id = ref && typeof ref === 'object' ? str(ref.id) : '';
    var name = ref && typeof ref === 'object' ? str(ref.name) : str(ref);
    if (id) {
      var byId = list.find(function(f) { return f && str(f.id) === id; });
      if (byId) return byId;
    }
    if (name) {
      var byName = list.find(function(f) { return f && str(f.name) === name; });
      if (byName) return byName;
    }
    return null;
  }

  function isFactionFallen(f) {
    return !f || !!(f.dissolved || f.extinct || f.destroyed || f._extinct || f.status === 'extinct' || f.status === 'dissolved');
  }

  function activeWarsOf(game, aName, bName) {
    return arr(game && game.activeWars).filter(function(w) {
      if (!w || w.status === 'ended') return false;
      var at = str(w.attacker), df = str(w.defender);
      return (at === aName && df === bName) || (at === bName && df === aName);
    });
  }

  function activeTreatiesOf(game, aName, bName) {
    var ts = global.TreatySystem;
    if (ts && typeof ts.between === 'function') {
      try { return arr(ts.between(aName, bName)); } catch (_e) { /* 回退直读 treaties */ }
    }
    return arr(game && game.treaties).filter(function(t) {
      if (!t || t.status === 'broken' || t.status === 'expired' || t.active === false) return false;
      var parties = Array.isArray(t.parties) ? t.parties.map(str) : [str(t.a || t.from || t.factionA), str(t.b || t.to || t.factionB)];
      return parties.indexOf(aName) >= 0 && parties.indexOf(bName) >= 0;
    });
  }

  function publicDiplomaticFact(game, row) {
    var kind = str(row.kind);
    if (['宣战', '讲和', '立约', '毁约', '称臣', '脱离', '改贡'].indexOf(kind) < 0) return '';
    if (!Array.isArray(row.sides) || row.sides.length !== 2) return '';
    var fa = findLiveFaction(game, row.sides[0]);
    var fb = findLiveFaction(game, row.sides[1]);
    var aName = fa ? safeLabel(fa.name, 40) : '';
    var bName = fb ? safeLabel(fb.name, 40) : '';
    if (!aName || !bName || aName === bName) return '';

    if (kind === '宣战') {
      var declared = arr(game && game.activeWars).some(function(w) {
        return w && w.status !== 'ended' && str(w.attacker) === aName && str(w.defender) === bName;
      });
      return declared ? (aName + '向' + bName + '正式宣战。') : '';
    }
    if (kind === '讲和') {
      return activeWarsOf(game, aName, bName).length === 0 ? (aName + '与' + bName + '正式讲和息兵。') : '';
    }
    if (kind === '立约') {
      var wantType = str(row.pact && row.pact.type);
      var wantName = str(row.pact && row.pact.typeName);
      var hit = activeTreatiesOf(game, aName, bName).find(function(t) {
        var tn = global.TreatySystem && typeof global.TreatySystem.nameOf === 'function' ? str(global.TreatySystem.nameOf(t)) : str(t.typeName || t.type);
        return (wantType && str(t.type) === wantType) || (wantName && tn === wantName);
      });
      if (!hit) return '';
      var pactLabel = safeLabel((global.TreatySystem && typeof global.TreatySystem.nameOf === 'function' ? global.TreatySystem.nameOf(hit) : (hit.typeName || hit.type)), 32) || '盟约';
      return aName + '与' + bName + '正式订立「' + pactLabel + '」。';
    }
    if (kind === '毁约') {
      var broken = arr(row.broke);
      if (!broken.length) return '';
      var stillActive = activeTreatiesOf(game, aName, bName);
      var brokenStillLive = broken.some(function(b) {
        var bid = str(b && b.id);
        return bid && stillActive.some(function(t) { return str(t && t.id) === bid; });
      });
      return brokenStillLive ? '' : (aName + '废止与' + bName + '之既有盟约。');
    }
    if (kind === '称臣') {
      return str(fa.liege) === bName ? (aName + '奉' + bName + '为宗主。') : '';
    }
    if (kind === '脱离') {
      var wasV = str(row.was && row.was.vassal);
      var wasL = str(row.was && row.was.liege);
      var vFac = wasV === aName ? fa : (wasV === bName ? fb : null);
      var lName = wasL === aName ? aName : (wasL === bName ? bName : '');
      if (!vFac || !lName || str(vFac.liege) === lName) return '';
      return safeLabel(vFac.name, 40) + '与' + lName + '解除宗藩之属。';
    }
    if (kind === '改贡') {
      var vassalFac = str(fa.liege) === bName ? fa : (str(fb.liege) === aName ? fb : null);
      var liegeName = vassalFac === fa ? bName : (vassalFac === fb ? aName : '');
      return vassalFac && liegeName ? (safeLabel(vassalFac.name, 40) + '与' + liegeName + '更定朝贡之制。') : '';
    }
    return '';
  }

  function publicRegimeFact(game, row) {
    if (row.tool === 'succession') {
      var fac = findLiveFaction(game, row.faction);
      var facName = fac ? safeLabel(fac.name, 40) : '';
      var heirName = safeLabel(row.heir && row.heir.name, 40);
      var heirId = str(row.heir && row.heir.id);
      if (!fac || !facName || !heirName) return '';
      var matched = str(fac.leader) === heirName || (heirId && str(fac.leaderId) === heirId);
      return matched ? (facName + '更易首领，由' + heirName + '继位掌政。') : '';
    }
    if (row.tool === 'establish') {
      var created = findLiveFaction(game, row.faction);
      var cName = created && !isFactionFallen(created) ? safeLabel(created.name, 40) : '';
      return cName ? ('天下新立势力「' + cName + '」。') : '';
    }
    if (row.tool === 'fall') {
      var ref = row.faction;
      var fName = safeLabel(ref && ref.name, 40);
      if (!fName) return '';
      var live = findLiveFaction(game, ref);
      return isFactionFallen(live) ? ('势力「' + fName + '」覆亡。') : '';
    }
    return '';
  }

  function findLivePlace(game, divId) {
    var ah = game && game.adminHierarchy;
    if (!ah || !divId) return null;
    var facs = arr(game && game.facs);
    var playerFac = (typeof global._tmPlayerFaction === 'function' ? global._tmPlayerFaction(game, global.P) : null) ||
      facs.find(function(f) { return f && f.isPlayer; }) || null;
    var treeFac = function(key, tree) {
      var id = tree && tree.factionId;
      var name = tree && str(tree.factionName || tree.faction || tree.name);
      return (id != null && facs.find(function(f) { return f && f.id === id; })) ||
        (name && facs.find(function(f) { return f && (f.name === name || f.id === name); })) ||
        (key === 'player' ? playerFac : facs.find(function(f) { return f && (f.id === key || f.name === key); })) || null;
    };
    var found = null;
    var seen = new Set();
    function walk(list, fac) {
      if (!Array.isArray(list) || found) return;
      for (var i = 0; i < list.length && !found; i++) {
        var d = list[i];
        if (!d || typeof d !== 'object' || seen.has(d)) continue;
        seen.add(d);
        if (str(d.id) === divId) { found = { div: d, owner: fac }; return; }
        walk(d.children, fac);
        walk(d.divisions, fac);
        walk(d.subRegions, fac);
      }
    }
    if (Array.isArray(ah)) walk(ah, playerFac);
    else if (typeof ah === 'object') {
      Object.keys(ah).forEach(function(k) {
        if (!found && ah[k]) walk(ah[k].divisions, treeFac(k, ah[k]));
      });
    }
    return found;
  }

  function publicTerritoryFact(game, row) {
    var divId = str(row.division);
    var toRef = str(row.to);
    if (!divId || !toRef) return '';
    var hit = findLivePlace(game, divId);
    if (!hit || !hit.div || !hit.owner) return '';
    if (str(hit.owner.id) !== toRef && str(hit.owner.name) !== toRef) return '';
    var placeName = safeLabel(hit.div.name, 40);
    var ownerName = safeLabel(hit.owner.name, 40);
    return placeName && ownerName ? ('「' + placeName + '」归属易主，改隶' + ownerName + '。') : '';
  }

  function publicPostRouteFact(game, row) {
    var action = str(row.action);
    var recId = str(row.id);
    var regionId = str(row.region);
    var sideId = str(row.side);
    if ((action !== 'block' && action !== 'restore') || !recId || !regionId || !sideId) return '';
    var hit = arr(game && game._routeDisruptions).find(function(r) {
      return r && str(r.id) === recId && str(r.divisionId) === regionId && str(r.side) === sideId &&
        Boolean(r.resolved) === (action === 'restore');
    });
    if (!hit) return '';
    var placed = findLivePlace(game, regionId);
    var placeName = safeLabel((placed && placed.div && placed.div.name) || hit.from, 40);
    return placeName ? (placeName + '驿路' + (action === 'block' ? '受阻。' : '复通。')) : '';
  }

  function publicRegionStatusFact(game, row) {
    var RS = TM.RegionStatus;
    var action = str(row.action);
    var regionId = str(row.region);
    var st = row.status;
    if ((action !== 'add' && action !== 'remove') || !regionId || !st || typeof st !== 'object') return '';
    var kind = str(st.kind);
    if (kind !== 'disaster' && kind !== 'event') return '';
    var statusId = str(st.id);
    if (!RS || typeof RS.list !== 'function' || !statusId) return '';
    var placed = findLivePlace(game, regionId);
    if (!placed || !placed.div) return '';
    var liveList = arr(RS.list(placed.div));
    var liveHit = liveList.find(function(fx) { return fx && fx.source === 'ai' && str(fx.id) === statusId; });
    if (action === 'add' && !liveHit) return '';
    if (action === 'remove' && liveHit) return '';
    var placeName = safeLabel(placed.div.name, 40);
    var statusName = safeLabel((liveHit && liveHit.name) || st.name, 24);
    var kindLabel = kind === 'disaster' ? '灾异' : '风云';
    if (!placeName || !statusName) return '';
    return action === 'add'
      ? (placeName + '录得地方' + kindLabel + '「' + statusName + '」。')
      : (placeName + '地方' + kindLabel + '「' + statusName + '」解除。');
  }

  // The shared record writer also publishes history into memory, yearbooks and
  // desktop exports. A landed write is not proof that its details are public.
  // Unknown receipt kinds, local/secret news, internal character/faction drifts
  // and free-form model prose stay in their owner ledgers.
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
      } else if (row.tool === 'diplomacy') {
        fact = publicDiplomaticFact(game, row);
      } else if (row.tool === 'succession' || row.tool === 'establish' || row.tool === 'fall') {
        fact = publicRegimeFact(game, row);
      } else if (row.tool === 'territory') {
        fact = publicTerritoryFact(game, row);
      } else if (row.tool === 'postRoute') {
        fact = publicPostRouteFact(game, row);
      } else if (row.tool === 'regionStatus') {
        fact = publicRegionStatusFact(game, row);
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
    var trimmed = text.trim();
    var fenced = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/i.exec(trimmed);
    var jsonText = fenced ? fenced[1].trim() : trimmed;
    var out;
    try { out = JSON.parse(jsonText); } catch (_e) { return null; }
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

  async function compileHistory(game, ctx, asm, opts, closeOrUnverified) {
    var unverifiedFacets = typeof closeOrUnverified === 'number'
      ? closeOrUnverified
      : (closeOrUnverified && Array.isArray(closeOrUnverified.unverifiedFacets) ? closeOrUnverified.unverifiedFacets.length : 0);
    var docketSummary = closeOrUnverified && typeof closeOrUnverified === 'object' ? closeOrUnverified.summary : null;
    var landedCount = asm && asm.writes && asm.writes.book && typeof asm.writes.book.size === 'function' ? asm.writes.book.size() : 0;
    var receipts = publicMaterial(game, asm);
    var callFn = opts.historianCall || opts.call || global.callAIConversation;
    var selected = null;
    var historianError = '';
    var historianUsage = null;
    var turn = Number(game && game.turn) || 1;

    if (typeof callFn === 'function' && opts.skipHistorianModel !== true && receipts.length > 1 && receipts.length <= MAX_HISTORIAN_ROWS) {
      var conv = {
        system: '你是独立史官，只给公开实账编次。返回 {"order":["原编号"],"style":"annal"}；每个编号恰出现一次，无编号则给空数组。style 只能为 annal 或 plain。不得添加事实、正文或其他字段，不调用工具。',
        tools: [],
        transport: 'native',
        messages: [{ role: 'user', text: JSON.stringify({ turn: turn, rows: receipts }) }]
      };
      var callOpts = Object.assign({
        id: 'referee-historian', maxTokens: 2048, temperature: 0,
        signal: (ctx && ctx.signal) || (ctx && ctx.meta && ctx.meta.signal) || opts.signal
      }, opts.historianCallOptions || {});
      try {
        var hReply = await callFn(conv, callOpts);
        if (hReply && hReply.usage) historianUsage = clone(hReply.usage);
        selected = historianOrder(hReply, receipts);
        if (!selected) historianError = '史官未返回有效的公开回执编次';
      } catch (_e) {
        historianError = '史官调用失败，已按公开回执成史';
      }
    }

    if (historianError && TM.Endturn && TM.Endturn.Validity && typeof TM.Endturn.Validity.defer === 'function' && ctx) {
      TM.Endturn.Validity.defer(ctx, 'referee-historian', historianError);
    }
    var ordered = selected ? selected.ordered : receipts;
    var closedPart = docketSummary ? ('已核结 ' + (Number(docketSummary.closed) || 0) + '/' + (Number(docketSummary.total) || 0) + ' 件') : '';
    var summary = ordered.length
      ? ('本期有 ' + ordered.length + ' 条公开实账可录。')
      : (landedCount > 0
        ? ('本期朝野暂无公开大事入史；内账核办已落归原簿（' + (closedPart ? closedPart + '，' : '') + '落账 ' + landedCount + ' 条），详情可依现时权限查各专项账册。')
        : ('本期朝野平安无公开大事入史' + (closedPart ? '（' + closedPart + '）' : '') + '。'));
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
    return { result: out, visibleReceipts: ordered, historianFallback: !selected, historianError: historianError, usage: historianUsage };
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

    var cacheKey = ('tm-ref-' + str(game._campaignId || game.sid || 'default')).slice(0, 64);
    var runOpts = {
      call: opts.call,
      callOptions: Object.assign({ id: 'referee-harness', maxTokens: 8192, cacheKey: cacheKey }, opts.callOptions || {}),
      limits: opts.limits || { calls: 60, tokens: 600000, ms: 12 * 60 * 1000 },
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
    var hist = await compileHistory(game, ctx, asm, opts, close);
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

    var runUsage = got && got.usage ? got.usage : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    var promptTotal = (Number(runUsage.input) || 0) + (Number(runUsage.cacheRead) || 0) + (Number(runUsage.cacheWrite) || 0);
    var cacheHitRate = promptTotal > 0 ? Math.round(((Number(runUsage.cacheRead) || 0) / promptTotal) * 1000) / 1000 : 0;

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
      usage: {
        input: Number(runUsage.input) || 0,
        output: Number(runUsage.output) || 0,
        cacheRead: Number(runUsage.cacheRead) || 0,
        cacheWrite: Number(runUsage.cacheWrite) || 0,
        promptTotal: promptTotal,
        cacheHitRate: cacheHitRate,
        rounds: Number(got && got.rounds) || 0,
        historian: hist.usage || null
      },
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
