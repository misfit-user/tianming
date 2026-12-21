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
    if (typeof conf.refereeModeEnabled === 'boolean') return conf.refereeModeEnabled;
    return ai.refereeModeEnabled === true;
  }

  function setEnabled(on, cfg) {
    cfg = cfg || global.P;
    if (!cfg || typeof cfg !== 'object') return false;
    if (!cfg.conf || typeof cfg.conf !== 'object') cfg.conf = {}; // arch-ok TM.Referee.Harness owns refereeModeEnabled toggle
    cfg.conf.refereeModeEnabled = !!on; // arch-ok TM.Referee.Harness owns refereeModeEnabled toggle
    if (cfg.ai && typeof cfg.ai === 'object' && Object.prototype.hasOwnProperty.call(cfg.ai, 'refereeModeEnabled')) {
      cfg.ai.refereeModeEnabled = !!on; // arch-ok TM.Referee.Harness clears legacy ai.refereeModeEnabled flag
    }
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

  function findLiveFactionStrict(game, ref) {
    var list = arr(game && game.facs);
    if (!ref || typeof ref !== 'object') return null;
    var id = str(ref.id);
    var name = str(ref.name);
    if (!id) return null;
    var hits = list.filter(function(f) { return f && str(f.id) === id; });
    if (hits.length !== 1) return null;
    if (name && str(hits[0].name) !== name) return null;
    return hits[0];
  }

  function hasPublicEvt(game, turn, types, fragments) {
    var allow = Array.isArray(types) ? types : [types];
    var parts = Array.isArray(fragments) ? fragments.filter(Boolean) : [fragments].filter(Boolean);
    return arr(game && game.evtLog).some(function(e) {
      if (!e || typeof e !== 'object') return false;
      if (Number(e.turn) !== turn) return false;
      var tp = str(e.type || e.category);
      if (allow.indexOf(tp) < 0) return false;
      var txt = str(e.text || e.msg || e.content);
      return !!txt && parts.every(function(p) { return txt.indexOf(p) >= 0; });
    });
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

  function partyMatchesFaction(p, fac) {
    if (!p || !fac) return false;
    var fid = str(fac.id), fname = str(fac.name);
    if (typeof p === 'object') {
      var pid = str(p.id), pname = str(p.name);
      if (pid && fid) return pid === fid && (!pname || pname === fname);
      return !!pname && pname === fname;
    }
    var ps = str(p);
    return ps === fname || (!!fid && ps === fid);
  }

  function treatyMatchesPair(t, fa, fb) {
    if (!t || t.status === 'broken' || t.status === 'expired' || t.active === false) return false;
    var parties = Array.isArray(t.parties) ? t.parties : [t.a || t.from || t.factionA, t.b || t.to || t.factionB];
    return parties.some(function(p) { return partyMatchesFaction(p, fa); }) &&
      parties.some(function(p) { return partyMatchesFaction(p, fb); });
  }

  function activeTreatiesOf(game, fa, fb) {
    var aName = str(fa && fa.name), bName = str(fb && fb.name);
    var ts = global.TreatySystem;
    var raw = null;
    if (ts && typeof ts.between === 'function') {
      try { raw = arr(ts.between(fa, fb)); } catch (_e) { raw = null; }
      if ((!raw || !raw.length) && aName && bName) {
        try { raw = arr(ts.between(aName, bName)); } catch (_e2) { raw = null; }
      }
    }
    var source = raw && raw.length ? raw : arr(game && game.treaties);
    return source.filter(function(t) { return treatyMatchesPair(t, fa, fb); });
  }

  function samePairNames(x, y, aName, bName) {
    return (x === aName && y === bName) || (x === bName && y === aName);
  }

  function samePairIds(x, y, aId, bId) {
    return (x === aId && y === bId) || (x === bId && y === aId);
  }

  function rowPayloadMatches(row, fa, fb, directed) {
    var r = row && row.row;
    if (!r || typeof r !== 'object') return true;
    var aName = str(fa.name), bName = str(fb.name), aId = str(fa.id), bId = str(fb.id);
    if (r.attacker != null || r.defender != null) {
      return str(r.attacker) === aName && str(r.defender) === bName;
    }
    if (r.from != null || r.to != null) {
      var rf = str(r.from), rt = str(r.to);
      var okName = directed ? (rf === aName && rt === bName) : samePairNames(rf, rt, aName, bName);
      if (!okName) return false;
      var rfId = str(r.fromId), rtId = str(r.toId);
      if (rfId || rtId) {
        if (!rfId || !rtId) return false;
        return directed ? (rfId === aId && rtId === bId) : samePairIds(rfId, rtId, aId, bId);
      }
      return true;
    }
    if (r.vassal != null || r.liege != null) {
      return samePairNames(str(r.vassal), str(r.liege), aName, bName);
    }
    return true;
  }

  function treatyTurn(t) {
    if (!t || typeof t !== 'object') return NaN;
    var v = t.signedTurn != null ? t.signedTurn : (t.startTurn != null ? t.startTurn : t.turn);
    return Number(v);
  }

  function publicDiplomaticFact(game, row, turn) {
    var kind = str(row.kind);
    if (['宣战', '讲和', '立约', '毁约', '称臣', '脱离', '改贡'].indexOf(kind) < 0) return '';
    if (!Array.isArray(row.sides) || row.sides.length !== 2) return '';
    var fa = findLiveFactionStrict(game, row.sides[0]);
    var fb = findLiveFactionStrict(game, row.sides[1]);
    var aName = fa ? safeLabel(fa.name, 40) : '';
    var bName = fb ? safeLabel(fb.name, 40) : '';
    if (!aName || !bName || aName === bName || isFactionFallen(fa) || isFactionFallen(fb)) return '';

    if (kind === '宣战') {
      if (row.field && str(row.field) !== 'faction_war_declare') return '';
      if (!rowPayloadMatches(row, fa, fb, true)) return '';
      var declared = arr(game && game.activeWars).some(function(w) {
        return w && w.status !== 'ended' && str(w.attacker) === aName && str(w.defender) === bName &&
          (w.startTurn == null || Number(w.startTurn) === turn);
      });
      if (!declared || !hasPublicEvt(game, turn, ['外交'], [aName, '向' + bName + '宣战'])) return '';
      return aName + '向' + bName + '正式宣战。';
    }
    if (kind === '讲和') {
      // 须将同一笔落账、两方、已结主战、现态无战、本期停战之约与公开停战/缔约事件簿全部绑定互证
      if (row.field && str(row.field) !== 'faction_war_peace') return '';
      if (!rowPayloadMatches(row, fa, fb, false)) return '';
      if (!Array.isArray(row.ended) || row.ended.length === 0) return '';
      if (!row.pact || typeof row.pact !== 'object') return '';
      var pactType = str(row.pact.type);
      var pactName = str(row.pact.typeName);
      if (pactType && pactType !== 'truce') return '';
      if (!pactType && pactName !== '停战' && pactName !== '停战之约') return '';
      var liveWars = arr(game && game.activeWars).filter(function(w) { return w && w.status !== 'ended'; });
      var anyEndedStillActive = row.ended.some(function(w) {
        var wid = str(w && w.id);
        return wid && liveWars.some(function(lw) { return str(lw.id) === wid; });
      });
      if (anyEndedStillActive || activeWarsOf(game, aName, bName).length !== 0) return '';
      var matchedPrimaryWar = row.ended.find(function(w) {
        if (!w || typeof w !== 'object') return false;
        var at = str(w.attacker), df = str(w.defender);
        if (!at || !df || !samePairNames(at, df, aName, bName)) return false;
        return hasPublicEvt(game, turn, ['外交'], [at + '与' + df + '停战']);
      });
      if (!matchedPrimaryWar) return '';
      var truce = activeTreatiesOf(game, fa, fb).find(function(t) {
        var isTruce = str(t.type) === 'truce' || (global.TreatySystem && typeof global.TreatySystem.isTruce === 'function' && global.TreatySystem.isTruce(t));
        if (!isTruce || treatyTurn(t) !== turn) return false;
        if (row.pact.expiryTurn != null && Number(t.expiryTurn || 0) !== Number(row.pact.expiryTurn)) return false;
        return true;
      });
      if (!truce) return '';
      var truceLabel = safeLabel((global.TreatySystem && typeof global.TreatySystem.nameOf === 'function' ? global.TreatySystem.nameOf(truce) : (truce.typeName || truce.type)), 32);
      var hasTruceEvt = hasPublicEvt(game, turn, ['外交'], [aName + '与' + bName + '缔结' + truceLabel]) ||
        hasPublicEvt(game, turn, ['外交'], [bName + '与' + aName + '缔结' + truceLabel]);
      if (!truceLabel || !hasTruceEvt) return '';
      return aName + '与' + bName + '正式讲和息兵。';
    }
    if (kind === '立约') {
      if (row.field && str(row.field) !== 'faction_pact_make') return '';
      if (!rowPayloadMatches(row, fa, fb, false)) return '';
      var wantType = str(row.pact && row.pact.type);
      var wantName = str(row.pact && row.pact.typeName);
      if (!wantType && !wantName) return '';
      var hit = activeTreatiesOf(game, fa, fb).find(function(t) {
        var tn = global.TreatySystem && typeof global.TreatySystem.nameOf === 'function' ? str(global.TreatySystem.nameOf(t)) : str(t.typeName || t.type);
        var typeMatch = (wantType && str(t.type) === wantType) || (wantName && tn === wantName);
        return typeMatch && treatyTurn(t) === turn;
      });
      if (!hit) return '';
      var pactLabel = safeLabel((global.TreatySystem && typeof global.TreatySystem.nameOf === 'function' ? global.TreatySystem.nameOf(hit) : (hit.typeName || hit.type)), 32);
      var hasMakeEvt = hasPublicEvt(game, turn, ['外交'], [aName + '与' + bName + '缔结' + pactLabel]) ||
        hasPublicEvt(game, turn, ['外交'], [bName + '与' + aName + '缔结' + pactLabel]);
      if (!pactLabel || !hasMakeEvt) return '';
      return aName + '与' + bName + '正式订立「' + pactLabel + '」。';
    }
    if (kind === '毁约') {
      if (row.field && str(row.field) !== 'faction_pact_break') return '';
      if (!rowPayloadMatches(row, fa, fb, true)) return '';
      var broken = arr(row.broke);
      if (!broken.length) return '';
      var stillActive = activeTreatiesOf(game, fa, fb);
      var brokenStillLive = broken.some(function(b) {
        var bid = str(b && b.id);
        return bid && stillActive.some(function(t) { return str(t && t.id) === bid; });
      });
      if (brokenStillLive) return '';
      var hasBreakEvt = hasPublicEvt(game, turn, ['外交'], [aName + '废除了与' + bName]) ||
        hasPublicEvt(game, turn, ['违约'], [aName + '背弃与' + bName]);
      return hasBreakEvt ? (aName + '废止与' + bName + '之既有盟约。') : '';
    }
    if (kind === '称臣') {
      if (row.field && str(row.field) !== 'vassal_changes') return '';
      if (!rowPayloadMatches(row, fa, fb, false)) return '';
      if (str(fa.liege) !== bName) return '';
      return hasPublicEvt(game, turn, ['封臣'], [aName, '奉' + bName + '为宗主']) ? (aName + '奉' + bName + '为宗主。') : '';
    }
    if (kind === '脱离') {
      if (row.field && str(row.field) !== 'vassal_changes') return '';
      if (!rowPayloadMatches(row, fa, fb, false)) return '';
      var wasV = str(row.was && row.was.vassal);
      var wasL = str(row.was && row.was.liege);
      var vFac = wasV === aName ? fa : (wasV === bName ? fb : null);
      var lName = wasL === aName ? aName : (wasL === bName ? bName : '');
      if (!vFac || !lName || str(vFac.liege) === lName) return '';
      var vName = safeLabel(vFac.name, 40);
      if (!vName || !hasPublicEvt(game, turn, ['封臣'], [vName + '不再奉' + lName + '为宗主'])) return '';
      return vName + '与' + lName + '解除宗藩之属。';
    }
    if (kind === '改贡') {
      if (row.field && str(row.field) !== 'vassal_changes') return '';
      if (!rowPayloadMatches(row, fa, fb, false)) return '';
      var vassalFac = str(fa.liege) === bName ? fa : (str(fb.liege) === aName ? fb : null);
      var liegeName = vassalFac === fa ? bName : (vassalFac === fb ? aName : '');
      var changed = !!(row.was && row.bond && (row.was.tribute !== row.bond.tribute || row.was.type !== row.bond.type));
      if (!vassalFac || !liegeName || !changed) return '';
      var vfName = safeLabel(vassalFac.name, 40);
      if (!vfName || !hasPublicEvt(game, turn, ['封臣'], [vfName + '奉' + liegeName + '为宗主'])) return '';
      return vfName + '与' + liegeName + '更定朝贡之制。';
    }
    return '';
  }

  function publicRegimeFact(game, row, turn) {
    if (row.tool === 'succession') {
      var fac = findLiveFactionStrict(game, row.faction);
      var facName = fac && !isFactionFallen(fac) ? safeLabel(fac.name, 40) : '';
      var heirId = str(row.heir && row.heir.id);
      if (!fac || !facName || !heirId) return '';
      var heirHits = arr(game && game.chars).filter(function(c) { return c && str(c.id) === heirId; });
      if (heirHits.length !== 1) return '';
      var heir = heirHits[0];
      if (heir.alive === false || heir.dead === true) return '';
      var heirName = safeLabel(heir.name, 40);
      if (!heirName || (row.heir && str(row.heir.name) && str(row.heir.name) !== heirName)) return '';
      if (str(row.was) && str(row.was) === heirName) return '';
      // 严格按稳定 ID 核对现任首领：有 leaderId/leaderCharacterId 须逐字相等；无编号时仅允许全局无同名歧义
      var liveLeaderId = str(fac.leaderId || fac.leaderCharacterId);
      var matched = liveLeaderId
        ? (liveLeaderId === heirId && (!str(fac.leader) || str(fac.leader) === heirName))
        : (str(fac.leader) === heirName && arr(game && game.chars).filter(function(c) { return c && str(c.name) === heirName; }).length === 1);
      if (!matched) return '';
      if (!hasPublicEvt(game, turn, ['继承'], ['【' + facName + '】', '→' + heirName])) return '';
      return facName + '更易首领，由' + heirName + '继位掌政。';
    }
    if (row.tool === 'establish') {
      var created = findLiveFactionStrict(game, row.faction);
      var cName = created && !isFactionFallen(created) ? safeLabel(created.name, 40) : '';
      if (!cName || !hasPublicEvt(game, turn, ['势力'], ['【新势力竖起】' + cName])) return '';
      return '天下新立势力「' + cName + '」。';
    }
    if (row.tool === 'fall') {
      var ref = row.faction;
      var refId = ref && typeof ref === 'object' ? str(ref.id) : '';
      var fName = ref && typeof ref === 'object' ? safeLabel(ref.name, 40) : '';
      if (!refId || !fName) return '';
      var live = arr(game && game.facs).find(function(f) { return f && str(f.id) === refId; }) || null;
      if (!isFactionFallen(live)) return '';
      if (!hasPublicEvt(game, turn, ['势力'], ['【势力覆灭】' + fName])) return '';
      return '势力「' + fName + '」覆亡。';
    }
    return '';
  }

  // The shared record writer also publishes history into memory, yearbooks and
  // desktop exports. A landed write is not proof that its details are public.
  // Only facts backed by explicit public delivery (evtLog / public timeline) AND
  // strict live-ledger verification enter publicMaterial(); internal/silent writes
  // (regionStatus, postRoute, silent territory transfers, local/secret news, drifts
  // and free-form model prose) stay in their owner ledgers.
  function publicMaterial(game, asm) {
    var turn = Number(game && game.turn) || 1;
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
        fact = publicDiplomaticFact(game, row, turn);
      } else if (row.tool === 'succession' || row.tool === 'establish' || row.tool === 'fall') {
        fact = publicRegimeFact(game, row, turn);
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
