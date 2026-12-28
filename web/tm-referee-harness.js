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
  var JOURNAL_HASH_LIMIT = 32000000;
  var _sessionSeq = 0;
  var _activeSession = null;
  var _pauseHandler = null;
  var _pauseHandlerPriority = 0;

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

  // 任免、拨款进史：朝廷的事件簿里已经公开登了，官册、账目上又确实是这样的，才写（推2-2、推2-3）
  function publicOfficeFact(game, row, turn) {
    var id = str(row.who && row.who.id), hits = arr(game && game.chars).filter(function(c) { return c && str(c.id) === id; });
    var name = hits.length === 1 ? safeLabel(hits[0].name, 24) : '', post = safeLabel(row.post, 40), API = Referee.Office;
    if (!row.court || !name || !API) return '';
    if (row.kind === '罢免') {
      var off = arr(row.off).map(function(t) { return safeLabel(t, 60); }).filter(Boolean), left = API.seatsOf(game, hits[0]);
      if (!hasPublicEvt(game, turn, ['人事'], [name + '免']) || off.some(function(t) { return left.indexOf(t) >= 0; })) return '';
      return name + '罢去' + (off.length ? off.join('、') : '官职') + (row.after ? '，' + row.after : '') + '。';
    }
    if (!post || !hasPublicEvt(game, turn, ['人事'], [name + (row.kind === '兼任' ? '兼' : '任') + post]) || !API.holdsPost(game, hits[0], post)) return '';
    var gone = row.replaced ? safeLabel(row.replaced.name, 24) : '';
    return name + (row.kind === '兼任' ? '兼' : '任') + post + (gone ? '，代' + gone : '') + '。';
  }
  function publicTreasuryFact(game, row, turn, item) {
    var leg = arr(row.legs)[0], name = safeLabel(row.name, 24);
    // 只写玩家自己那道诏令拨的：别的收支留在账上，不替它张扬
    if (!item || !arr(item.orders).length || item.hasHiddenSource || !leg || !/^(guoku|neitang|province:)/.test(str(leg.target))) return '';
    if (!name || !hasPublicEvt(game, turn, ['财政'], [name])) return '';
    var what = ({ money: '银', grain: '粮', cloth: '布' })[row.resource];
    return what ? safeLabel(leg.label, 40) + (row.kind === '收入' ? '收' : '支') + what + ' ' + row.amount + ' ' + str(row.unit) + '（' + name + '）。' : '';
  }
  // 改账进史：只写玩家自己那道诏令改的，原来多少、现在多少都是账上的实数；叫不出名目的留在账上
  function publicEditFacts(row, item) {
    if (!item || !arr(item.orders).length || item.hasHiddenSource) return '';
    function n(v) { return typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : ''; }
    return arr(row.edits).map(function(x) {
      var name = safeLabel(x.label, 40);
      if (!name) return '';
      if (x.op === 'push') return '新立「' + name + '」' + (x.after && n(x.after.amount) ? '，每年 ' + n(x.after.amount) : x.after && n(x.after.soldiers) ? '，' + n(x.after.soldiers) + ' 人' : '') + '。';
      if (x.op === 'remove') return '革去「' + name + '」。';
      return x.count === 1 && n(x.before) && n(x.after) ? name + '由 ' + n(x.before) + ' 改为 ' + n(x.after) + '。' : '';
    }).filter(Boolean).slice(0, 6).join('');
  }
  // 玩家的诏令没办成、只办成一部分的，照实写给他看：令是他自己下的，没落的是哪几样由代码照令核出来，不是裁判的话
  function orderShortfalls(asm) {
    function landed(it) { return asm.writes.book.of(it.id).length > 0; }
    return asm.docket.items().filter(function(it) {
      // 退回以后再没结、被收工闸收走而账上已经动了的，也算没办全（没动账的留案另有「尚无回奏」）
      return arr(it.orders).length && it.known && (it.status === 'failed' || (it.status === 'closed' && it.outcome) ||
        (it.status === 'deferred' && landed(it) && arr(it.unmet).length));
    }).map(function(it) {
      var text = arr(it.orders).join('；').replace(/\s+/g, ' '), missing = arr(it.unmet).map(str).filter(Boolean);
      var head = '诏令「' + (text.length > 40 ? text.slice(0, 40) + '……' : text) + '」';
      if (it.status === 'closed' && it.outcome === 'paper') return head + '已议结，本期没有动任何实账。';
      return head + (it.status === 'failed' ? '未办成' : it.status === 'deferred' ? '没有办完' : '只办成一部分') +
        (missing.length ? '，没有落实的：' + missing.join('、') : '') + '。';
    });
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
      } else if (row.tool === 'office') {
        fact = publicOfficeFact(game, row, turn);
      } else if (row.tool === 'treasury') {
        fact = publicTreasuryFact(game, row, turn, asm.docket && asm.docket.get(row.matter));
      } else if (row.tool === 'edit') {
        fact = publicEditFacts(row, asm.docket && asm.docket.get(row.matter));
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
    var owed = asm && asm.docket ? orderShortfalls(asm) : [];
    if (owed.length) {
      body += '\n' + owed.join('\n');
      summary += '有 ' + owed.length + ' 道诏令没有办成、没有办全，或没有动账。';
    }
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

  function safeShowLoading(label, pct) {
    if (typeof global.showLoading !== 'function') return;
    try { global.showLoading(label, pct); } catch (_e) { /* 离线或无加载遮罩时跳过 */ }
  }

  function dispatchSessionEvent(detail) {
    if (typeof global.dispatchEvent !== 'function') return;
    try {
      var evt = typeof global.CustomEvent === 'function'
        ? new global.CustomEvent('tm-referee-session', { detail: detail })
        : { type: 'tm-referee-session', detail: detail };
      global.dispatchEvent(evt);
    } catch (_e) { /* 运行期进度事件派发失败不阻断推演 */ }
  }

  function fallbackHashHex(text) {
    var h1 = 0x811c9dc5, h2 = 0x9e3779b9;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193);
      h2 ^= (c + i); h2 = Math.imul(h2, 0x85ebca6b);
    }
    return 'fnv-' + (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0') + '-' + text.length.toString(16);
  }

  async function digestString(text) {
    try {
      if (global.crypto && global.crypto.subtle && typeof global.TextEncoder === 'function') {
        var bytes = new global.TextEncoder().encode(text);
        var timer = null;
        var buf = await Promise.race([
          global.crypto.subtle.digest('SHA-256', bytes),
          new Promise(function(_, reject) { timer = setTimeout(function() { reject(new Error('digest-timeout')); }, 3000); })
        ]);
        if (timer) clearTimeout(timer);
        return Array.from(new Uint8Array(buf), function(b) { return b.toString(16).padStart(2, '0'); }).join('');
      }
    } catch (_e) { /* WebCrypto 不可用或超时，降级至确定性 FNV 指纹 */ }
    return fallbackHashHex(text);
  }

  /**
   * 计算本次正式裁判回合的世界指纹（用于 IndexedDB 推演日志精准续办）。
   * 故意排除 P.ai（密钥/地址/模型）与瞬态锁字段：玩家遇 401/403 换密钥或充值后仍可从断点续办；
   * 一旦修改诏令、行止、世界实账或切换存档，指纹即变，绝不误放旧日志。
   */
  function hasResumableEntries(entries) {
    return Array.isArray(entries) && entries.some(function(e) { return !!(e && e.res && e.res.ok); });
  }

  async function computeJournalIdentity(game, cfg, ctx) {
    if (!game || typeof game !== 'object') return null;
    if (TM.RefereeRehearsalStorage && TM.RefereeRehearsalStorage.name) return null;
    var txn = ctx && ctx.meta && ctx.meta.transaction;
    var rawGm = (txn && txn.gm && txn.gm.data) ? txn.gm.data : game;
    var gmClean = Object.assign({}, rawGm);
    ['busy', '_endTurnBusy', '_endTurnCommitPending', '_lastEndTurnRollback', '_tmLoadGen', 'mapData', 'map'].forEach(function(k) {
      delete gmClean[k];
    });
    var conf = (cfg && cfg.conf) || {};
    var payloadObj = {
      version: 1,
      turn: Number(gmClean.turn) || 0,
      gm: gmClean,
      edicts: (ctx && ctx.input && ctx.input.edicts) || null,
      xinglu: (ctx && ctx.input && ctx.input.xinglu) || null,
      clockWindow: (ctx && ctx.meta && ctx.meta.clockWindow) || null,
      p: {
        dynasty: cfg && cfg.dynasty || '',
        time: cfg && cfg.time || null,
        playerInfo: cfg && cfg.playerInfo || null,
        gameMode: conf.gameMode || '',
        refText: conf.refText || '',
        refereeInsightCap: conf.refereeInsightCap || null,
        refereeMeasureCap: conf.refereeMeasureCap || null
      }
    };
    var minChars = 0;
    var tooBig = {};
    var serialized;
    try {
      serialized = JSON.stringify(payloadObj, function(_k, v) {
        if (v === null) minChars += 4;
        else if (typeof v === 'string') minChars += v.length + 2;
        else if (typeof v === 'number') minChars += isFinite(v) ? String(v).length : 4;
        else if (typeof v === 'boolean') minChars += v ? 4 : 5;
        if (minChars > JOURNAL_HASH_LIMIT) throw tooBig;
        return v;
      });
    } catch (_serErr) {
      return null;
    }
    if (!serialized || serialized.length > JOURNAL_HASH_LIMIT) return null;
    var fp = await digestString(serialized);
    if (!fp) return null;
    var world = [str(gmClean._campaignId || game._campaignId), str(gmClean._timelineId || game._timelineId)].join('|');
    return { fingerprint: fp, world: world };
  }

  function setPauseHandler(fn, opts) {
    var prio = (opts && Number(opts.priority)) || 1;
    if (fn == null) {
      if (!opts || prio >= _pauseHandlerPriority) {
        _pauseHandler = null;
        _pauseHandlerPriority = 0;
      }
      return true;
    }
    if (typeof fn !== 'function') return false;
    if (_pauseHandler && prio < _pauseHandlerPriority) return false;
    _pauseHandler = fn;
    _pauseHandlerPriority = prio;
    return true;
  }

  function isResumableJournal(row) {
    if (Referee.Journal && typeof Referee.Journal.isResumable === 'function') return Referee.Journal.isResumable(row);
    if (!row || typeof row !== 'object') return false;
    if (hasResumableEntries(row.entries)) return true;
    return !!(row.stop && row.stop.reason === 'wrapped');
  }

  async function inspectPersistedCheckpoint(target) {
    if (!target || !target.fingerprint) return { state: 'absent', row: null, resumable: false, canClear: false, error: '' };
    if (!Referee.Journal) return { state: 'absent', row: null, resumable: false, canClear: false, error: '' };
    var match = { fingerprint: target.fingerprint, world: target.world };
    if (typeof Referee.Journal.inspect === 'function') {
      try {
        var res = await Referee.Journal.inspect(target.store || null, match);
        if (!res || res.state === 'unavailable') return { state: 'unavailable', row: null, resumable: false, canClear: false, error: str(res && res.error) };
        if (res.state === 'unreadable') return { state: 'unreadable', row: null, resumable: false, canClear: false, error: str(res.error) };
        if (res.state === 'found') {
          var ok = isResumableJournal(res.row);
          return { state: ok ? 'present' : 'empty', row: ok ? res.row : null, resumable: ok, canClear: !ok, error: '' };
        }
        return { state: 'absent', row: null, resumable: false, canClear: !!res.sameOwner, error: '' };
      } catch (_ie) {
        return { state: 'unreadable', row: null, resumable: false, canClear: false, error: str(_ie && _ie.message || _ie) };
      }
    }
    if (typeof Referee.Journal.find !== 'function') return { state: 'absent', row: null, resumable: false, canClear: false, error: '' };
    try {
      var persisted = await Referee.Journal.find(target.store || null, match);
      var okLegacy = isResumableJournal(persisted);
      return { state: okLegacy ? 'present' : 'absent', row: okLegacy ? persisted : null, resumable: okLegacy, canClear: false, error: '' };
    } catch (_e) {
      return { state: 'unreadable', row: null, resumable: false, canClear: false, error: str(_e && _e.message || _e) };
    }
  }

  function activeSession() {
    if (!_activeSession) return null;
    return clone(_activeSession.snapshot);
  }

  function stopActive(reason) {
    if (!_activeSession || !_activeSession.runner) return false;
    try {
      _activeSession.stopping = true;
      _activeSession.runner.stop(reason || 'player-stop');
      if (typeof _activeSession.publish === 'function') {
        _activeSession.publish({ state: 'stopping', canStop: false, waiting: '正在暂停推演…' });
      }
      return true;
    } catch (_e) { return false; }
  }

  async function clearCommittedJournal(ctx) {
    var meta = ctx && ctx.meta && ctx.meta.refereeJournal;
    if (!meta || !meta.fingerprint) return false;
    if (!Referee.Journal || typeof Referee.Journal.clear !== 'function') return false;
    try {
      var cleared = await Referee.Journal.clear(meta.store || null, meta.fingerprint);
      if (!cleared) return false;
      meta.cleared = true;
      return true;
    } catch (_e) { return false; }
  }

  function makeModeError(code, message, meta) {
    var MC = TM.Endturn && TM.Endturn.ModeContract;
    if (MC && typeof MC.ModeExecutionError === 'function') {
      return new MC.ModeExecutionError('referee', code, message, meta || {});
    }
    var err = new Error(message);
    err.code = code === 'referee-undone' ? 'REFEREE_UNDONE' : 'REFEREE_INCOMPLETE';
    err.meta = meta || {};
    return err;
  }

  // The generic runner can automatically defer a matter after repeated early
  // exits, not just through the controlled deferMatter tool. In formal mode
  // a missing mandatory review is an unverified result, never a successful
  // review; replaying an already-landed matter would repeat those writes.
  function verifyCloseout(asm) {
    var unverifiedFacets = [];
    var unverifiedFacetDetails = [];
    var landedUnclosed = new Set();
    asm.docket.items().forEach(function(item) {
      if (item.kind === 'facet' && item.status !== 'closed') {
        unverifiedFacets.push(item.id);
        unverifiedFacetDetails.push({ id: item.id, title: str(item.title) || item.id });
      }
      if (item.status === 'deferred' && asm.writes.book.of(item.id).length > 0) landedUnclosed.add(item.id);
    });
    var summary = asm.docket.summary();
    asm.docket.items().forEach(function(item) {
      if (item.status !== 'deferred' ||
          (item.kind !== 'facet' && !landedUnclosed.has(item.id))) return;
      summary.deferred--;
      summary.failed++;
    });
    return { summary: summary, unverifiedFacets: unverifiedFacets, unverifiedFacetDetails: unverifiedFacetDetails, landedUnclosed: landedUnclosed };
  }

  var PUBLIC_DEFER_NOTICES = {
    pending_reply: '尚无回奏，留待下期续办',
    awaiting_schedule: '尚待排期兑现，留待下期续办',
    awaiting_prerequisite: '前事未决，留待下期续办',
    pending_review: '尚待覆核，留待下期续办'
  };
  var PUBLIC_DEFER_ALLOWED_FIXED = {
    '尚无回奏，留待下期续办': true,
    '玩家就此收束，留待下期续办': true,
    '本期尚未核结，留待下期续办': true,
    '本期暂未成裁，留待下期续办': true,
    '尚待排期兑现，留待下期续办': true,
    '前事未决，留待下期续办': true,
    '尚待覆核，留待下期续办': true,
    '已记公开排期回案，留待下期续办': true
  };
  var PUBLIC_DEFER_SCHEDULE_RE = /^待第\s*\d+\s*日公开排期兑现后继办$/;
  var PUBLIC_DEFER_RECEIPT_RE = /^已记公开回执（(?:[sj]\d+\.)?r[1-9]\d*），留待下期续办$/;

  function sanitizePublicDeferReason(rawReason) {
    var s = str(rawReason);
    if (!s) return '';
    if (PUBLIC_DEFER_ALLOWED_FIXED[s] || PUBLIC_DEFER_SCHEDULE_RE.test(s) || PUBLIC_DEFER_RECEIPT_RE.test(s)) {
      return s;
    }
    return PUBLIC_DEFER_NOTICES.pending_reply;
  }

  function resolvePublicDeferReason(row, game, visibleReceipts) {
    if (!row || typeof row !== 'object') return PUBLIC_DEFER_NOTICES.pending_reply;
    var by = str(row.by);
    if (by === 'player') return '玩家就此收束，留待下期续办';
    if (by === 'gate') return '本期尚未核结，留待下期续办';
    if (by === 'refusal') return '本期暂未成裁，留待下期续办';
    var ref = str(row.publicRef);
    if (ref) {
      if (ref.indexOf('timeline:') === 0 && TM.Timeline) {
        var tid = str(ref.slice(9));
        if (tid && typeof TM.Timeline.listPending === 'function') {
          var pend = TM.Timeline.listPending(game, { visibility: 'public' }) || [];
          var hit = pend.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public' && Number.isSafeInteger(e.day) && e.day > 0; });
          if (hit) return '待第 ' + hit.day + ' 日公开排期兑现后继办';
        }
        if (tid && typeof TM.Timeline.listPendingReview === 'function') {
          var revs = TM.Timeline.listPendingReview(game) || [];
          var hitRev = revs.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public'; });
          if (hitRev) return '已记公开排期回案，留待下期续办';
        }
      } else if (/^(?:[sj]\d+\.)?r[1-9]\d*$/.test(ref) && Array.isArray(visibleReceipts)) {
        var rec = visibleReceipts.find(function(r) { return r && str(r.id) === ref; });
        if (rec) return '已记公开回执（' + rec.id + '），留待下期续办';
      }
    }
    var noticeKey = str(row.publicNotice);
    if (noticeKey && Object.prototype.hasOwnProperty.call(PUBLIC_DEFER_NOTICES, noticeKey)) {
      return PUBLIC_DEFER_NOTICES[noticeKey];
    }
    return PUBLIC_DEFER_NOTICES.pending_reply;
  }

  function sanitizePublicCloseout(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var s = raw.docketSummary && typeof raw.docketSummary === 'object' ? raw.docketSummary : {};
    var docketSummary = {
      total: Number(s.total) || 0,
      closed: Number(s.closed) || 0,
      failed: Number(s.failed) || 0,
      deferred: Number(s.deferred) || 0
    };
    var rawFacets = Array.isArray(raw.unverifiedFacetDetails) ? raw.unverifiedFacetDetails
      : (Array.isArray(raw.unverifiedFacets) ? raw.unverifiedFacets : []);
    var unverifiedFacets = rawFacets.map(function(f) {
      if (typeof f === 'string') {
        var id = str(f);
        return id ? { id: id, title: id } : null;
      }
      if (!f || typeof f !== 'object') return null;
      var fid = str(f.id);
      var ftitle = str(f.title) || fid;
      return ftitle ? { id: fid || ftitle, title: ftitle.slice(0, 60) } : null;
    }).filter(Boolean);
    // 严格只保留显式已知（known !== false）的留案题名与封闭/核验过的公开留案提示；裁判自由内部缘由与暗线留案不得外泄。
    var rawDeferred = Array.isArray(raw.deferredVisible) ? raw.deferredVisible : [];
    var deferredVisible = rawDeferred.filter(function(d) {
      return d && typeof d === 'object' && d.known !== false && str(d.title);
    }).map(function(d) {
      var cleanTitle = str(d.title).replace(/（并\s*\d+\s*件）\s*$/, '').trim() || str(d.title);
      return { title: cleanTitle.slice(0, 80), reason: sanitizePublicDeferReason(d.reason) };
    });
    var out = {
      badge: str(raw.badge),
      docketSummary: docketSummary,
      landedCount: Number(raw.landedCount) || 0,
      landedUnclosedCount: Number(raw.landedUnclosedCount) || 0,
      gapCount: Number(raw.gapCount) || 0,
      deferredCount: Number(raw.deferredCount) || 0,
      unverifiedFacets: unverifiedFacets,
      deferredVisible: deferredVisible,
      wrapped: !!raw.wrapped,
      resumedFromJournal: !!raw.resumedFromJournal,
      historianFallback: !!raw.historianFallback
    };
    if (!out.badge) out.badge = formatOutcomeBadge(out);
    return out;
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

    // 0. 在任何政治账推进或写口动世界之前计算本次回合世界指纹并查找未完推演日志
    var journalStore = opts.journalStore || null;
    var journalIdentity = null;
    var foundResumeLog = null;
    var journalOpt = opts.journal;
    var resumeOpt = opts.resume;
    var useAutoJournal = !journalOpt && !resumeOpt && opts.disableJournal !== true &&
      !(TM.RefereeRehearsalStorage && TM.RefereeRehearsalStorage.name) &&
      !!(Referee.Journal && typeof Referee.Journal.find === 'function' && typeof Referee.Journal.writer === 'function');
    if (useAutoJournal) {
      journalIdentity = opts.journalIdentity || await computeJournalIdentity(game, cfg, ctx);
      assertWorldOwner(ctx);
      if (journalIdentity && journalIdentity.fingerprint) {
        var startupCheck = await inspectPersistedCheckpoint({
          store: journalStore,
          fingerprint: journalIdentity.fingerprint,
          world: journalIdentity.world
        });
        assertWorldOwner(ctx);
        if (startupCheck.state === 'unreadable') {
          var readWhy = '推演日志存储暂时无法读取，为避免覆盖已有进度或重复请求已暂停本次启动，请稍后重试' +
            (startupCheck.error ? '（' + startupCheck.error + '）' : '');
          throw makeModeError('referee-incomplete', readWhy, {
            stop: { reason: 'journal-unreadable', message: readWhy },
            undone: false,
            journalKept: false,
            journalUnverified: true
          });
        }
        if (startupCheck.state !== 'unavailable') {
          foundResumeLog = startupCheck.state === 'present' ? startupCheck.row : null;
          journalOpt = { store: journalStore, fingerprint: journalIdentity.fingerprint, world: journalIdentity.world };
          if (foundResumeLog) resumeOpt = foundResumeLog;
          ctx.meta = ctx.meta || {};
          ctx.meta.refereeJournal = { fingerprint: journalIdentity.fingerprint, world: journalIdentity.world, store: journalStore, resumed: !!foundResumeLog };
        }
      }
    }
    var journalTarget = (journalOpt && journalOpt.fingerprint)
      ? { store: journalOpt.store || journalStore, fingerprint: journalOpt.fingerprint, world: journalOpt.world }
      : (journalIdentity && journalIdentity.fingerprint
        ? { store: journalStore, fingerprint: journalIdentity.fingerprint, world: journalIdentity.world }
        : null);

    safeShowLoading(foundResumeLog ? '⟨裁判⟩立卷核案（续办进度）' : '⟨裁判⟩立卷核案', 36);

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
      includeFacets: opts.includeFacets,
      requireMemo: opts.requireMemo,
      insightAuditCall: opts.insightAuditCall,
      skipInsightAuditModel: opts.skipInsightAuditModel,
      call: opts.call
    });

    var sessionId = 'ref-' + (++_sessionSeq);
    var runner = null;
    var sessionRec = {
      id: sessionId,
      runner: null,
      stopping: false,
      publish: null,
      snapshot: {
        id: sessionId,
        state: 'running',
        round: 0,
        settled: 0,
        total: asm.docket ? asm.docket.items().length : 0,
        doing: [],
        text: '',
        waiting: '',
        replaying: !!resumeOpt,
        resumedFromJournal: !!resumeOpt,
        canStop: true,
        stopReason: '',
        stopMessage: '',
        stopStatus: 0,
        limit: null,
        hasJournal: !!foundResumeLog
      }
    };
    function publishSession(patch) {
      var prog = runner && typeof runner.progress === 'function' ? runner.progress() : null;
      if (prog) {
        sessionRec.snapshot.settled = prog.settled;
        sessionRec.snapshot.total = prog.total;
        sessionRec.snapshot.doing = prog.doing.slice();
        sessionRec.snapshot.text = prog.text;
      }
      if (patch) Object.keys(patch).forEach(function(k) { sessionRec.snapshot[k] = patch[k]; });
      dispatchSessionEvent(clone(sessionRec.snapshot));
      if (sessionRec.snapshot.state === 'running' && sessionRec.snapshot.text) {
        var frac = sessionRec.snapshot.total > 0 ? (sessionRec.snapshot.settled / sessionRec.snapshot.total) : 0;
        var pct = Math.min(84, Math.round(42 + frac * 40));
        var suffix = sessionRec.snapshot.waiting ? (' · ' + sessionRec.snapshot.waiting)
          : (sessionRec.snapshot.replaying ? ' · 续办重放中' : '');
        safeShowLoading('⟨裁判⟩推演核办 · ' + sessionRec.snapshot.text + suffix, pct);
      }
    }
    sessionRec.publish = publishSession;

    var cacheKey = ('tm-ref-' + str(game._campaignId || game.sid || 'default')).slice(0, 64);
    var parentSignal = (ctx && ctx.signal) || (ctx && ctx.meta && ctx.meta.signal) || opts.signal || null;
    var runOpts = {
      call: opts.call,
      callOptions: Object.assign({ id: 'referee-harness', maxTokens: 8192, cacheKey: cacheKey }, opts.callOptions || {}),
      limits: opts.limits || { calls: 60, tokens: 600000, ms: 12 * 60 * 1000 },
      signal: parentSignal,
      journal: journalOpt,
      resume: resumeOpt,
      deferJournalClear: !!(useAutoJournal || opts.deferJournalClear === true),
      onEvent: function(ev) {
        if (typeof opts.onEvent === 'function') {
          try { opts.onEvent(ev); } catch (_oe) { /* 外部监听回调异常不阻断推演 */ }
        }
        if (!ev) return;
        if (ev.type === 'request') {
          publishSession({
            state: sessionRec.stopping ? 'stopping' : 'running',
            round: Number(ev.data && ev.data.round) || sessionRec.snapshot.round,
            replaying: !!(ev.data && ev.data.replay),
            waiting: sessionRec.stopping ? '正在暂停推演…' : '',
            canStop: !sessionRec.stopping
          });
        } else if (ev.type === 'progress') {
          publishSession({ state: sessionRec.stopping ? 'stopping' : 'running', canStop: !sessionRec.stopping });
        } else if (ev.type === 'wait') {
          var sec = Math.max(1, Math.round((Number(ev.data && ev.data.ms) || 0) / 1000));
          publishSession({ state: sessionRec.stopping ? 'stopping' : 'running', waiting: sessionRec.stopping ? '正在暂停推演…' : ('等待重试（约 ' + sec + ' 秒）'), canStop: !sessionRec.stopping });
        } else if (ev.type === 'resume') {
          publishSession({ state: sessionRec.stopping ? 'stopping' : 'running', replaying: false, waiting: sessionRec.stopping ? '正在暂停推演…' : '', canStop: !sessionRec.stopping });
        }
      },
      rollback: opts.rollback,
      gate: function() { assertWorldOwner(ctx); return ''; }
    };

    runner = asm.createRun(runOpts);
    sessionRec.runner = runner;
    _activeSession = sessionRec;
    publishSession({ state: 'running', canStop: true });

    var got;
    var close;
    var hist;
    try {
      got = await runner.go();
      assertWorldOwner(ctx);

      while (got && got.stop && got.stop.reason !== 'done' && got.stop.reason !== 'wrapped') {
        assertWorldOwner(ctx);
        if (parentSignal && parentSignal.aborted) break;
        if (got.stop.reason === 'stale-world' || got.stop.reason === 'undone') break;
        var pauseHandler = typeof opts.onPause === 'function' ? opts.onPause : _pauseHandler;
        if (typeof pauseHandler !== 'function') break;

        sessionRec.stopping = false;
        var pauseCheck = await inspectPersistedCheckpoint(journalTarget);
        assertWorldOwner(ctx);
        if (parentSignal && parentSignal.aborted) break;
        var hasSavedProgress = pauseCheck.state === 'present' ||
          (pauseCheck.state === 'unreadable' && !!(foundResumeLog || (runner && typeof runner.journalSaved === 'function' && runner.journalSaved())));
        publishSession({
          state: 'paused',
          canStop: false,
          waiting: '',
          replaying: false,
          hasJournal: hasSavedProgress,
          stopReason: got.stop.reason,
          stopMessage: str(got.stop.message),
          stopStatus: Number(got.stop.status) || 0,
          limit: got.stop.limit ? clone(got.stop.limit) : null
        });

        // 暂停等待期间监听世界切换或外部取消，防止换档后弹窗残留
        var pauseCtrl = typeof global.AbortController === 'function' ? new global.AbortController() : null;
        var pauseWatch = null;
        var onParentAbort = function() { if (pauseCtrl && !pauseCtrl.signal.aborted) pauseCtrl.abort('parent-aborted'); };
        if (parentSignal && pauseCtrl) {
          if (parentSignal.aborted) onParentAbort();
          else parentSignal.addEventListener('abort', onParentAbort, { once: true });
        }
        if (pauseCtrl && ctx && ctx.meta && ctx.meta.transaction && typeof global._tmEndTurnTransactionCurrent === 'function') {
          pauseWatch = setInterval(function() {
            if (!global._tmEndTurnTransactionCurrent(ctx.meta.transaction) && !pauseCtrl.signal.aborted) {
              pauseCtrl.abort('stale-world');
            }
          }, 300);
        }

        var choice = null;
        try {
          choice = await pauseHandler({
            id: sessionId,
            reason: got.stop.reason,
            message: str(got.stop.message),
            status: Number(got.stop.status) || 0,
            limit: got.stop.limit ? clone(got.stop.limit) : null,
            progress: runner.progress(),
            docket: runner.docket.summary(),
            rounds: Number(got.rounds) || 0,
            hasJournal: hasSavedProgress
          }, pauseCtrl ? pauseCtrl.signal : parentSignal);
        } catch (_pauseErr) {
          choice = 'keep-journal';
        } finally {
          if (pauseWatch) clearInterval(pauseWatch);
          if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
        }

        assertWorldOwner(ctx);
        if (parentSignal && parentSignal.aborted) break;

        var action = (choice && typeof choice === 'object') ? str(choice.action) : str(choice);
        if (action === 'continue' || action === 'raise-limit') {
          if (action === 'raise-limit' && got.stop.limit && runner.limits) {
            var lk = got.stop.limit.kind;
            var curCap = Number(runner.limits[lk]);
            if (isFinite(curCap) && curCap > 0) {
              var requestedCap = choice && typeof choice === 'object' ? Number(choice.newLimit) : NaN;
              runner.limits[lk] = (isFinite(requestedCap) && requestedCap > curCap)
                ? requestedCap
                : (lk === 'calls' ? curCap + 30 : lk === 'tokens' ? Math.round(curCap * 1.5) : curCap + 5 * 60 * 1000);
            }
          }
          sessionRec.stopping = false;
          publishSession({ state: 'running', canStop: true, stopReason: '', stopMessage: '', stopStatus: 0, limit: null });
          got = await runner.go();
          continue;
        }
        if (action === 'wrap-up') {
          sessionRec.stopping = false;
          publishSession({ state: 'running', canStop: false, stopReason: '', stopMessage: '' });
          got = await runner.wrapUp();
          break;
        }
        if (action === 'undo') {
          if (typeof opts.rollback === 'function') {
            got = await runner.undo();
          } else {
            var jTarget = (journalOpt && journalOpt.fingerprint) ? journalOpt : journalIdentity;
            if (jTarget && jTarget.fingerprint && Referee.Journal && typeof Referee.Journal.clear === 'function') {
              var undoCleared = false;
              try { undoCleared = await Referee.Journal.clear(jTarget.store || journalStore, jTarget.fingerprint); } catch (_ce) { /* 撤回清日志失败不阻断回滚 */ }
              if (undoCleared && ctx && ctx.meta && ctx.meta.refereeJournal) ctx.meta.refereeJournal.cleared = true;
            }
            got = Object.assign({}, got, { stop: Object.assign({}, got.stop, { reason: 'undone', message: '已撤回整次推演，回到按键之前' }) });
          }
          break;
        }
        break;
      }

      assertWorldOwner(ctx);

      if (!got || !got.stop || (got.stop.reason !== 'done' && got.stop.reason !== 'wrapped')) {
        var stopReason = str(got && got.stop && got.stop.reason) || 'failed';
        var why = str(got && got.stop && (got.stop.message || got.stop.reason)) || '裁判未能完成全部必办案单';
        var isUndone = stopReason === 'undone';
        var exitCheck = (!isUndone && stopReason !== 'stale-world')
          ? await inspectPersistedCheckpoint(journalTarget)
          : { state: 'skipped', resumable: false, canClear: false };
        assertWorldOwner(ctx);
        var confirmedWrite = !!(foundResumeLog || (runner && typeof runner.journalSaved === 'function' && runner.journalSaved()));
        var journalUnverified = !isUndone && stopReason !== 'stale-world' && exitCheck.state === 'unreadable';
        var journalKept = !isUndone && stopReason !== 'stale-world' &&
          (exitCheck.state === 'present' || (journalUnverified && confirmedWrite));
        if (!isUndone && stopReason !== 'stale-world' && exitCheck.canClear && journalTarget && Referee.Journal && typeof Referee.Journal.clear === 'function') {
          try { await Referee.Journal.clear(journalTarget.store || journalStore, journalTarget.fingerprint); } catch (_ece) { /* 清理空日志失败不阻断中止 */ }
        }
        publishSession({ state: 'stopped', canStop: false, stopReason: stopReason, stopMessage: why });
        throw makeModeError(isUndone ? 'referee-undone' : 'referee-incomplete', why, {
          stop: got && got.stop,
          undone: isUndone,
          journalKept: journalKept,
          journalUnverified: journalUnverified
        });
      }

      // 3. 独立成史不连坐已落账；收工自动留案（含玩家就此收束）不能冒作已经核验。
      publishSession({ state: 'historian', canStop: false, waiting: '', replaying: false });
      safeShowLoading('⟨裁判⟩史官成文', 86);
      close = verifyCloseout(asm);
      hist = await compileHistory(game, ctx, asm, opts, close);
      assertWorldOwner(ctx);
      if (!(ctx && ctx.meta && ctx.meta.transaction) && opts.deferJournalClear !== true) {
        await clearCommittedJournal(ctx);
      }
      publishSession({ state: 'done', canStop: false });
    } finally {
      if (_activeSession === sessionRec) _activeSession = null;
      dispatchSessionEvent({ id: sessionId, state: 'idle', canStop: false });
    }

    // 4. 跨期承接：保存留案索引、增量落盘已核心得与收工记要（并双向同步至旧记忆账以便切回旧式可读）
    var deferred = asm.extractDeferred().filter(function(row) { return !close.landedUnclosed.has(row.id); });
    game._refereeDeferred = clone(deferred); // arch-ok TM.Referee.Harness persists deferred referee matters for next turn
    var deferredVisible = deferred.filter(function(row) {
      return row && row.known === true && str(row.publicTitle || row.title);
    }).map(function(row) {
      var pubT = str(row.publicTitle) || '前期留案';
      return {
        title: pubT.slice(0, 80),
        reason: resolvePublicDeferReason(row, game, hist.visibleReceipts)
      };
    });
    var memoSummary = str(hist.result.turnSummary) || str(hist.result.szjSummary);
    var openThreads = deferred.map(function(d) { return d.title + (d.reason ? '（' + d.reason + '）' : ''); });
    var visibleOpenThreads = deferredVisible.map(function(d) { return d.title + (d.reason ? '（' + d.reason + '）' : ''); });
    var closingCommitted = asm.closing && typeof asm.closing.commit === 'function'
      ? asm.closing.commit(game, cfg, {
        fallbackSummary: memoSummary,
        fallbackDeferred: openThreads,
        fallbackVisibleSummary: memoSummary,
        fallbackVisibleThreads: visibleOpenThreads,
        watermarks: opts.memoryWatermarks
      })
      : { memoByModel: false, insightsCommitted: 0, insightsSkipped: 0, insightCount: 0, legacyCompacted: { aiMemory: false, foreshadows: false, conv: false }, auditUsage: null };

    // 即时时钟由同一个正式事务在存盘前作唯一进位，裁判办案不自行进位。

    var runUsage = got && got.usage ? got.usage : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    var promptTotal = (Number(runUsage.input) || 0) + (Number(runUsage.cacheRead) || 0) + (Number(runUsage.cacheWrite) || 0);
    var cacheHitRate = promptTotal > 0 ? Math.round(((Number(runUsage.cacheRead) || 0) / promptTotal) * 1000) / 1000 : 0;

    var closeout = {
      turn: Number(game.turn) || 1,
      mode: 'referee',
      docketSummary: close.summary,
      unverifiedFacets: close.unverifiedFacets,
      unverifiedFacetDetails: close.unverifiedFacetDetails,
      landedUnclosedCount: close.landedUnclosed.size,
      landedCount: asm.writes.book.size(),
      gapCount: asm.writes.gaps.list().length,
      deferredCount: deferred.length,
      deferredVisible: deferredVisible,
      receiptIds: hist.visibleReceipts.map(function(r) { return r.id; }),
      closedAccounts: [], // 原案经过没有逐项公开凭据，不进入共享成果。
      historianFallback: hist.historianFallback,
      historianError: hist.historianError,
      memoByModel: !!closingCommitted.memoByModel,
      insightsCommitted: Number(closingCommitted.insightsCommitted) || 0,
      legacyCompacted: closingCommitted.legacyCompacted || { aiMemory: false, foreshadows: false, conv: false },
      wrapped: !!(got && got.stop && got.stop.reason === 'wrapped'),
      resumedFromJournal: !!resumeOpt,
      usage: {
        input: Number(runUsage.input) || 0,
        output: Number(runUsage.output) || 0,
        cacheRead: Number(runUsage.cacheRead) || 0,
        cacheWrite: Number(runUsage.cacheWrite) || 0,
        promptTotal: promptTotal,
        cacheHitRate: cacheHitRate,
        rounds: Number(got && got.rounds) || 0,
        historian: hist.usage || null,
        insightAudit: closingCommitted.auditUsage || null
      },
      badge: ''
    };
    closeout.badge = formatOutcomeBadge(closeout);
    var publicCloseout = sanitizePublicCloseout(closeout);

    var frozenResult = Object.freeze(hist.result);
    ctx.results = ctx.results || {};
    ctx.meta = ctx.meta || {};
    ctx.input = ctx.input || {};
    ctx.results.aiResult = frozenResult;
    ctx.results.refereeCloseout = closeout;
    ctx.meta.aiMode = 'referee';
    ctx.meta.aiModeContract = { ok: true, mode: 'referee', problems: [] };
    ctx.input._aiInferRan = true;

    attested.set(ctx, { result: frozenResult, publicRefs: hist.visibleReceipts, closeout: publicCloseout });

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
    return a ? { result: a.result, publicRefs: clone(a.publicRefs), closeout: a.closeout ? clone(a.closeout) : null } : null;
  }

  Referee.Harness = {
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    isHarnessCtx: isHarnessCtx,
    run: run,
    compileHistory: compileHistory,
    computeJournalIdentity: computeJournalIdentity,
    clearCommittedJournal: clearCommittedJournal,
    activeSession: activeSession,
    stopActive: stopActive,
    setPauseHandler: setPauseHandler,
    mainResult: mainResult,
    publicRefs: publicRefs,
    recordLineage: recordLineage,
    recordProof: recordProof,
    formatOutcomeBadge: formatOutcomeBadge,
    sanitizePublicCloseout: sanitizePublicCloseout,
    sanitizePublicDeferReason: sanitizePublicDeferReason
  };
})(typeof window !== 'undefined' ? window : globalThis);
