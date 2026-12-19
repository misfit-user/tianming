/* tm-timeline.js — 绝对日序时间线容器（时钟 · 时 2，2026-12-06）
 *
 * 设计口径（总纲 zonggang.md 第 5.3 / 5.5 / 5.11 节与第八章「时2」）：
 *  - 统一管理三类按绝对日序到期的事项：
 *      1) arrival（到达）：文书到站、人到任、信到、回报到；
 *      2) due（兑现）：推演排好的带日子的账，到日先验依据（人活着/在任/军在/库够/在地），成立才落账，依据失效则作废回案；
 *      3) deadline（期限）：事的限期到点，标逾期并进入回案供下次推演处置。
 *  - 没兑现的事项在下次推演前可改判或撤销（reschedule / cancel）；已兑现的是既成事实，不再改动。
 *  - 日子不能快于路程（schedule / reschedule 传 minTravelDays 时强制不早于 currentDay + minTravelDays）。
 *  - 全部状态纯 JSON 存在 GM.timeline，随存档持久化并随 TM.Clock 原子快照回滚；旧档缺 GM.timeline 时自动补空，零副作用。
 */
(function (global) {
  'use strict';

  var TM = global.TM = global.TM || {};
  if (TM.Timeline) return;

  var VERSION = 1;
  var HISTORY_LIMIT = 200;
  var REVIEW_LIMIT = 100;
  var PROMPT_CAP = 30;
  var MAX_HORIZON_DAYS = 30;
  var CASE_REVIEW_PREFIX = 'case-review:';
  var ORDINARY_REVIEW_MATTER_PREFIX = 'player-day-case-review:';
  var CASE_REVIEW_INVALID_TITLE = '待决弹章复核排期';
  var CASE_REVIEW_INVALID_REASON = '待决弹章或公开案源已变，原复核排期无效';
  var ROUTE_KM_STANDARD = 100;
  var ROUTE_KM_URGENT = 300;
  var VALID_KINDS = { arrival: 1, due: 1, deadline: 1 };
  var FORBIDDEN_PATH_SEG = { __proto__: 1, constructor: 1, prototype: 1 };

  var _handlers = Object.create(null);

  function _gm(G) { return G || global.GM || null; }

  function _nowDay(G) {
    if (TM.SimTime && typeof TM.SimTime.now === 'function') return TM.SimTime.now(G);
    if (typeof global.getCurrentGameDay === 'function') return Number(global.getCurrentGameDay()) || 0;
    return Math.max(0, (Number(G && G.turn) || 1) - 1) * 30;
  }

  function _clone(v) {
    if (v === null || v === undefined || typeof v !== 'object') return v;
    if (global.FiscalStatement && typeof global.FiscalStatement.fastClone === 'function') {
      try { return global.FiscalStatement.fastClone(v); } catch (_e) { /* 回退到 JSON 拷贝 */ }
    }
    return JSON.parse(JSON.stringify(v));
  }

  function _clip(s, maxLen) {
    var text = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return text.length > maxLen ? text.slice(0, maxLen) : text;
  }

  function _note(text, opts) {
    if (opts && opts.silent) return;
    if (typeof global.addEB === 'function') {
      try { global.addEB('时序', text); }
      catch (_e) { /* 事件簿写入失败不中断时间线推进 */ }
    }
  }

  function _emit(eventName, payload) {
    if (global.GameEventBus && typeof global.GameEventBus.emit === 'function') {
      try { global.GameEventBus.emit(eventName, payload); }
      catch (_e) { /* 事件总线通知异常不阻断时间线主流程 */ }
    }
  }

  function ensure(G) {
    G = _gm(G);
    if (!G) return null;
    if (!G.timeline || typeof G.timeline !== 'object') {
      G.timeline = { // arch-ok TM.Timeline owns GM.timeline persisted state
        version: VERSION,
        seq: 0,
        entries: [],
        history: [],
        pendingReview: []
      };
    } else {
      var tl = G.timeline;
      if (tl.version !== VERSION) tl.version = VERSION; // arch-ok TM.Timeline normalizes GM.timeline schema
      if (typeof tl.seq !== 'number' || !isFinite(tl.seq) || tl.seq < 0) tl.seq = 0; // arch-ok TM.Timeline normalizes GM.timeline schema
      if (!Array.isArray(tl.entries)) tl.entries = []; // arch-ok TM.Timeline normalizes GM.timeline schema
      if (!Array.isArray(tl.history)) tl.history = []; // arch-ok TM.Timeline normalizes GM.timeline schema
      if (!Array.isArray(tl.pendingReview)) tl.pendingReview = []; // arch-ok TM.Timeline normalizes GM.timeline schema
    }
    return G.timeline;
  }

  function _sortEntries(entries) {
    entries.sort(function (a, b) {
      var da = Number(a && a.day) || 0;
      var db = Number(b && b.day) || 0;
      if (da !== db) return da - db;
      var sa = Number(a && a.seq) || 0;
      var sb = Number(b && b.seq) || 0;
      if (sa !== sb) return sa - sb;
      return String((a && a.id) || '').localeCompare(String((b && b.id) || ''));
    });
  }

  function _pushBounded(arr, item, limit, beforeTrim) {
    arr.push(item);
    var trim=arr.length-limit;
    if(trim<=0)return;
    if(beforeTrim)beforeTrim(trim);
    arr.splice(0,trim);
  }

  function _pushTimelineHistory(G,tl,item) {
    var retire=new Set();
    _pushBounded(tl.history,item,HISTORY_LIMIT,function(trim) {
      // Evaluate within the normal retention boundary, before the source
      // record is lost. An already orphaned shadow is deliberately not examined.
      if(G!==global.GM||!Array.isArray(tl.pendingReview)||!tl.pendingReview.length||!_reviewStoreIntact(tl))return;
      var expired=tl.history.slice(0,trim).filter(h=>_reservedReviewId(h?.id)&&
        h.status==='invalidated'&&_ordinaryReviewMatter(h.source?.matterId));
      if(!expired.length)return;
      try {
        var t=TM.SimTime?.read(G),owner=_ordinaryReviewOwner(G,global.P);
        if(!t||t.turn!==G.turn||!Number.isSafeInteger(t.currentDay))return;
        for(var h of expired){
          var shadow=_oneReviewRow(tl.pendingReview,h.id);
          if(shadow&&_terminalOrdinaryReview(G,tl,shadow,t,owner))retire.add(shadow);
        }
      } catch (_) { retire.clear(); } // unproved records follow ordinary retention, without retiring a shadow
    });
    if(retire.size)tl.pendingReview=tl.pendingReview.filter(row=>!retire.has(row)); // arch-ok TM.Timeline retires only the matched terminal shadow
  }

  // ───────────────────────── 实体查找与依据核验（5.5 节）─────────────────────────

  function _findChar(G, spec) {
    var list = (G && Array.isArray(G.chars)) ? G.chars : [];
    var cid = spec.charId != null ? String(spec.charId) : (spec.id != null ? String(spec.id) : '');
    var name = spec.name != null ? String(spec.name).trim() : '';
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c) continue;
      if (cid && (String(c.id || '') === cid || String(c.stableId || '') === cid)) return c;
    }
    if (name) {
      for (var j = 0; j < list.length; j++) {
        var c2 = list[j];
        if (c2 && String(c2.name || '').trim() === name) return c2;
      }
    }
    return null;
  }

  function _findArmy(G, spec) {
    var list = (G && Array.isArray(G.armies)) ? G.armies : [];
    var aid = spec.armyId != null ? String(spec.armyId) : (spec.id != null ? String(spec.id) : '');
    var name = spec.armyName != null ? String(spec.armyName).trim() : (spec.name != null ? String(spec.name).trim() : '');
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      if (!a) continue;
      if (aid && (String(a.id || '') === aid || String(a.stableId || '') === aid)) return a;
    }
    if (name) {
      for (var j = 0; j < list.length; j++) {
        var a2 = list[j];
        if (a2 && String(a2.name || '').trim() === name) return a2;
      }
    }
    return null;
  }

  function _regionNameOf(G, rid) {
    if (rid == null || rid === '') return '';
    var target = String(rid);
    var mapRegions = G && G.mapData && Array.isArray(G.mapData.regions) ? G.mapData.regions : [];
    for (var i = 0; i < mapRegions.length; i++) {
      var mr = mapRegions[i];
      if (mr && String(mr.id || '') === target) return String(mr.name || target);
    }
    var regs = G && Array.isArray(G.regions) ? G.regions : [];
    for (var j = 0; j < regs.length; j++) {
      var r = regs[j];
      if (r && String(r.id || '') === target) return String(r.name || target);
    }
    return '';
  }

  function _walkDivisions(divs, fn) {
    if (!Array.isArray(divs)) return;
    for (var i = 0; i < divs.length; i++) {
      var d = divs[i];
      if (!d) continue;
      if (fn(d) === true) return;
      if (Array.isArray(d.children)) _walkDivisions(d.children, fn);
      if (Array.isArray(d.subdivisions)) _walkDivisions(d.subdivisions, fn);
    }
  }

  function _findDivision(G, regionId) {
    var target = String(regionId || '');
    if (!target || !G) return null;
    var found = null;
    var ah = G.adminHierarchy;
    if (ah && typeof ah === 'object') {
      var keys = Object.keys(ah);
      for (var k = 0; k < keys.length && !found; k++) {
        var tree = ah[keys[k]];
        var list = Array.isArray(tree) ? tree : (tree && Array.isArray(tree.divisions) ? tree.divisions : []);
        _walkDivisions(list, function (d) {
          if (String(d.id || '') === target || String(d.name || '') === target) { found = d; return true; }
          return false;
        });
      }
    }
    return found;
  }

  function _charHoldsOffice(G, ch, spec) {
    var wantPos = spec.position != null ? String(spec.position).trim() : '';
    var wantId = spec.officeId != null ? String(spec.officeId).trim() : '';
    var curPos = String(ch.position || '').trim();
    var curTitle = String(ch.officialTitle || '').trim();
    var curOfficeId = String(ch.officeId || '').trim();
    if (wantId) {
      if (curOfficeId && curOfficeId === wantId) return true;
    }
    if (wantPos) {
      if (curPos === wantPos || curTitle === wantPos) return true;
    }
    if (!wantId && !wantPos) {
      if (curPos || curTitle || curOfficeId) return true;
    }
    // 也复查官树（officeTree / facs[].officeTree）在任席位
    var trees = [];
    if (Array.isArray(G && G.officeTree)) trees.push(G.officeTree);
    if (Array.isArray(G && G.facs)) {
      for (var fi = 0; fi < G.facs.length; fi++) {
        if (G.facs[fi] && Array.isArray(G.facs[fi].officeTree)) trees.push(G.facs[fi].officeTree);
      }
    }
    var charId = String(ch.id || '');
    var charName = String(ch.name || '').trim();
    var matched = false;
    function scanOffices(nodes) {
      if (!Array.isArray(nodes) || matched) return;
      for (var i = 0; i < nodes.length && !matched; i++) {
        var n = nodes[i];
        if (!n) continue;
        var holderMatch = (charId && String(n.holderId || '') === charId) ||
          (charName && (String(n.holder || '').trim() === charName || String(n.holderName || '').trim() === charName));
        if (holderMatch) {
          if (!wantId && !wantPos) { matched = true; return; }
          if (wantId && String(n.id || '') === wantId) { matched = true; return; }
          if (wantPos && (String(n.name || '').trim() === wantPos || String(n.title || '').trim() === wantPos)) { matched = true; return; }
        }
        if (Array.isArray(n.positions)) scanOffices(n.positions);
        if (Array.isArray(n.children)) scanOffices(n.children);
      }
    }
    for (var ti = 0; ti < trees.length && !matched; ti++) scanOffices(trees[ti]);
    return matched;
  }

  function _readAccountStock(G, account, resource) {
    var acc = String(account || 'guoku').trim();
    var res = String(resource || 'money').trim();
    var box = null;
    if (acc === 'guoku' || acc === 'central') {
      box = G && G.guoku;
    } else if (acc === 'neitang' || acc === 'palace') {
      box = G && G.neitang;
    } else if (acc.indexOf('region:') === 0 || acc.indexOf('province:') === 0) {
      var rid = acc.slice(acc.indexOf(':') + 1);
      var div = _findDivision(G, rid);
      if (div) {
        if (div.publicTreasury && div.publicTreasury[res] && typeof div.publicTreasury[res].stock === 'number') {
          return div.publicTreasury[res].stock;
        }
        if (div.fiscal && div.fiscal.ledgers && div.fiscal.ledgers[res] && typeof div.fiscal.ledgers[res].stock === 'number') {
          return div.fiscal.ledgers[res].stock;
        }
      }
      var fReg = G && G.fiscal && G.fiscal.regions && G.fiscal.regions[rid];
      if (fReg && fReg.ledgers && typeof fReg.ledgers[res] === 'number') return fReg.ledgers[res];
      if (fReg && fReg.ledgers && fReg.ledgers[res] && typeof fReg.ledgers[res].stock === 'number') return fReg.ledgers[res].stock;
      return null;
    }
    if (!box || typeof box !== 'object') {
      if ((acc === 'guoku' || acc === 'central') && res === 'money' && G && G.fiscal && typeof G.fiscal.treasury === 'number' && isFinite(G.fiscal.treasury)) {
        return G.fiscal.treasury;
      }
      return null;
    }
    if (box.ledgers && box.ledgers[res] && typeof box.ledgers[res].stock === 'number' && isFinite(box.ledgers[res].stock)) {
      return box.ledgers[res].stock;
    }
    if (typeof box[res] === 'number' && isFinite(box[res])) return box[res];
    if (res === 'money' && typeof box.balance === 'number' && isFinite(box.balance)) return box.balance;
    if ((acc === 'guoku' || acc === 'central') && res === 'money' && G && G.fiscal && typeof G.fiscal.treasury === 'number' && isFinite(G.fiscal.treasury)) {
      return G.fiscal.treasury;
    }
    return null;
  }

  function _isCharDead(ch) {
    if (!ch) return true;
    if (ch.alive === false || ch.dead === true || ch.executed === true) return true;
    var st = String(ch.status || '').toLowerCase();
    return st === 'dead' || st === 'executed' || st === 'deceased';
  }

  function _armyTroops(a) {
    if (!a) return 0;
    var raw = a.soldiers != null ? a.soldiers : (a.size != null ? a.size : a.strength);
    var n = Number(raw);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function _readSafePath(obj, pathStr) {
    var parts = String(pathStr || '').split('.').filter(Boolean);
    if (!parts.length) return undefined;
    var cur = obj;
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (FORBIDDEN_PATH_SEG[seg] || cur == null || typeof cur !== 'object') return undefined;
      cur = cur[seg];
    }
    return cur;
  }

  function _checkOneBasis(G, b) {
    if (!b || typeof b !== 'object' || !b.type) {
      return { ok: false, reason: '依据条项格式无效', failedBasis: b };
    }
    var type = String(b.type);
    if (type === 'char_alive') {
      var ch = _findChar(G, b);
      var label = b.name || b.charId || b.id || '相关人物';
      if (!ch) return { ok: false, reason: label + '已不在册', failedBasis: b };
      if (_isCharDead(ch)) return { ok: false, reason: (ch.name || label) + '已身故', failedBasis: b };
      return { ok: true };
    }
    if (type === 'char_in_office') {
      var ch2 = _findChar(G, b);
      var label2 = b.name || b.charId || b.id || '相关官员';
      if (!ch2) return { ok: false, reason: label2 + '已不在册', failedBasis: b };
      if (_isCharDead(ch2)) return { ok: false, reason: (ch2.name || label2) + '已身故，不在其任', failedBasis: b };
      if (!_charHoldsOffice(G, ch2, b)) {
        var posLabel = b.position || b.officeId || '原职';
        return { ok: false, reason: (ch2.name || label2) + '已离任（不再任' + posLabel + '）', failedBasis: b };
      }
      return { ok: true };
    }
    if (type === 'army_present') {
      var army = _findArmy(G, b);
      var aLabel = b.armyName || b.name || b.armyId || b.id || '相关军队';
      if (!army || army.destroyed || army.disbanded || _armyTroops(army) <= 0) {
        return { ok: false, reason: aLabel + '已溃散或裁撤', failedBasis: b };
      }
      if (b.regionId || b.regionName) {
        var curRid = '';
        if (global.TMMapLocations && typeof global.TMMapLocations.read === 'function') {
          var locInfo = global.TMMapLocations.read(army, 'army', G);
          if (locInfo && locInfo.regionId != null) curRid = String(locInfo.regionId);
        }
        if (!curRid && army.regionId != null) curRid = String(army.regionId);
        var curName = (curRid && _regionNameOf(G, curRid)) || String(army.location || '').trim();
        var matchRid = b.regionId ? curRid === String(b.regionId) : false;
        var matchName = b.regionName ? (curName === String(b.regionName).trim() || String(army.location || '').trim() === String(b.regionName).trim()) : false;
        if (!matchRid && !matchName) {
          var wantPlace = b.regionName || _regionNameOf(G, b.regionId) || b.regionId;
          return { ok: false, reason: (army.name || aLabel) + '已离开' + wantPlace + '（现驻' + (curName || '他处') + '）', failedBasis: b };
        }
      }
      return { ok: true };
    }
    if (type === 'treasury_enough') {
      var acc = String(b.account || 'guoku');
      var res = String(b.resource || 'money');
      var need = Number(b.amount) || 0;
      var stock = _readAccountStock(G, acc, res);
      var accLabel = acc === 'guoku' ? '国库' : acc === 'neitang' ? '内帑' : acc;
      var resLabel = res === 'grain' ? '粮秣' : res === 'cloth' ? '布帛' : '银两';
      if (stock === null || !isFinite(stock)) {
        return { ok: false, reason: accLabel + '账目不可查，无法核验' + resLabel, failedBasis: b };
      }
      if (stock < need) {
        return { ok: false, reason: accLabel + resLabel + '不足（现存 ' + Math.round(stock) + '，需 ' + Math.round(need) + '）', failedBasis: b };
      }
      return { ok: true };
    }
    if (type === 'char_at_region') {
      var ch3 = _findChar(G, b);
      var label3 = b.name || b.charId || b.id || '相关人物';
      if (!ch3) return { ok: false, reason: label3 + '已不在册', failedBasis: b };
      if (_isCharDead(ch3)) return { ok: false, reason: (ch3.name || label3) + '已身故', failedBasis: b };
      var cRid = String(ch3.regionId || ch3.currentRegionId || '');
      var cLoc = String(ch3.location || ch3.station || _regionNameOf(G, cRid) || '').trim();
      var okRid = b.regionId ? cRid === String(b.regionId) : false;
      var okLoc = b.regionName ? cLoc === String(b.regionName).trim() : false;
      if (!okRid && !okLoc) {
        var wantLoc = b.regionName || _regionNameOf(G, b.regionId) || b.regionId;
        return { ok: false, reason: (ch3.name || label3) + '已不在' + wantLoc + '（现于' + (cLoc || '他处') + '）', failedBasis: b };
      }
      return { ok: true };
    }
    if (type === 'custom_flag') {
      var val = _readSafePath(G, b.path);
      if (val !== b.expected) {
        return { ok: false, reason: b.failReason || ('前置条件 ' + String(b.path || '') + ' 已变'), failedBasis: b };
      }
      return { ok: true };
    }
    return { ok: false, reason: '未知依据类型：' + type, failedBasis: b };
  }

  function checkBasis(G, basisList) {
    G = _gm(G);
    if (!Array.isArray(basisList) || basisList.length === 0) return { ok: true };
    for (var i = 0; i < basisList.length; i++) {
      var r = _checkOneBasis(G, basisList[i]);
      if (!r.ok) return r;
    }
    return { ok: true };
  }

  // ───────────────────────── 排期 / 改判 / 撤销 / 查询 ─────────────────────────

  function _reservedReviewId(id) {
    return typeof id === 'string' && id.trim().indexOf(CASE_REVIEW_PREFIX) === 0;
  }

  function _privateCaseRecord(row) {
    return !row || TM.Referee?.PublicHistory?.sourceIsUnrestricted?.(row)===false ||
      ['private','_private','secret','hidden','_hidden','isHidden','_secret','screened'].some(function(k) { return !!row[k]; }) ||
      row.public === false || (row.audience !== undefined && row.audience !== 'public') ||
      (row.visibility !== undefined && row.visibility !== 'public');
  }

  // A linked notice cannot make a hidden case public, or vice versa. The
  // ordinary display may still show genuine unlinked public rumors; the
  // official review/writes separately require both unique original rows.
  function publicCorruptionSource(G,row,kind) {
    if (!G||_privateCaseRecord(row)) return false;
    if (kind==='case') {
      return typeof row.id!=='string'||!row.id||!Array.isArray(G.evtLog)||!G.evtLog.some(function(e) {
        return e?.type==='告状'&&e.ref===row.id&&_privateCaseRecord(e);
      });
    }
    if (kind!=='event') return false;
    if (!row.ref||(row.type!=='告状'&&row.type!=='朝代')) return true;
    var active=G.corruption?.activeCases, archived=G.corruption?.history?.exposedCases;
    return ![active,archived].some(function(rows){
      return Array.isArray(rows)&&rows.some(function(c){return c?.id===row.ref&&_privateCaseRecord(c);});
    });
  }

  // 「待决弹章」的正式案源是吏治系统的 activeCases，不认风闻、标题或模型补的案。
  // 还须在玩家看得见的录事里找同编号、同回合的「告状」；案文润色可改录事正文，
  // 无须正文逐字等于原案，但任一边发生变化都要重新看，旧的依据不可兑现。
  function caseReviewView(G, caseId) {
    G = _gm(G);
    if (!G || typeof caseId !== 'string' || !/^[A-Za-z0-9_-]{1,96}$/.test(caseId)) return null;
    var row = _oneReviewRow(G.corruption?.activeCases,caseId);
    return row?.status==='pending'?_caseReviewVersion(G,row,Number(G.turn)):null;
  }
  function _caseReviewVersion(G,row,turn) {
    var caseId=row.id;
    if (!publicCorruptionSource(G,row,'case') ||
        !Number.isSafeInteger(row.turn) || !Number.isSafeInteger(row.expireTurn) ||
        !Number.isSafeInteger(turn) || row.expireTurn < row.turn || turn < row.turn || turn > row.expireTurn ||
        typeof row.text !== 'string' || !row.text.trim()) return null;
    var library = global.CorruptionEngine && global.CorruptionEngine.EXPOSURE_CASES;
    var template = Array.isArray(library) && library.find(function(t) { return t && t.id === row.templateId; });
    if (!template || !row.name || template.name !== row.name || template.dept !== row.dept || template.severity !== row.severity) return null;
    var notices = Array.isArray(G.evtLog) ? G.evtLog.filter(function(e) { return e && e.type === '告状' && e.ref === caseId; }) : [];
    var notice = notices[0];
    if (notices.length !== 1 || notice.turn !== row.turn || !publicCorruptionSource(G,notice,'event') ||
        typeof notice.text !== 'string' || !notice.text.trim()) return null;
    // 比对同号变动用完整事实；可见文字另取（不透出案底或处置选项）。
    var signature;
    try {
      signature = JSON.stringify([row.templateId, row.name, row.dept, row.severity, row.turn, row.expireTurn,
        row.amount, row.text, row.evidence, row.suspects, row.options, notice.turn, notice.text, notice.credibility, notice.subject, notice.source]);
    } catch (_e) {
      return null; // 不可存档的数据不能作为事实依据，日拍仍可推进别的期限。
    }
    var origin = JSON.stringify([caseId, row.templateId, row.turn, row.expireTurn]);
    return { id: caseId, title: _clip(row.name, 68), text: _clip(notice.text, 300), publicText:notice.text, signature: signature, expireTurn: row.expireTurn, origin: origin };
  }

  // Attest against the original that was eligible when it was read. The
  // final transaction check runs after advancing the clock; the native
  // expiry tick may have moved that exact same public case into its history.
  // This is not permission to sign again or to expose an archived case anew.
  function _caseReviewAtSeal(G,caseId,readTurn) {
    if (!Number.isSafeInteger(readTurn)||G.turn!==readTurn+1) return null;
    var active=G.corruption?.activeCases, archived=G.corruption?.history?.exposedCases;
    if (!Array.isArray(active)||(archived!=null&&!Array.isArray(archived))) return null;
    var live=active.filter(function(r){return r?.id===caseId;});
    var past=(archived||[]).filter(function(r){return r?.id===caseId;});
    if (live.length===1&&!past.length&&live[0].status==='pending')
      return _caseReviewVersion(G,live[0],readTurn);
    var expired=past.length===1&&past[0];
    if (!live.length&&expired?.status==='expired'&&expired.expireTurn===readTurn&&
        expired.resolvedTurn===G.turn&&!expired.resolvedAction&&!expired._refereePlayerRuling)
      return _caseReviewVersion(G,expired,readTurn);
    return null;
  }

  // The native disposition has already occurred. The sealed original, its
  // previously public complaint and its separate stock disposition report
  // all have to remain true. An older mark without this shelf/source proof
  // does not authorize a reconstruction, even if the old gameplay stays.
  function playerCaseRulingFacts(G, witness, onlyId) {
    var bank=G?.corruption?.history?.exposedCases, active=G?.corruption?.activeCases, log=G?.evtLog;
    var shelves=TM.RefereeRehearsalStorage;
    if (!Array.isArray(bank)||!Array.isArray(active)||!Array.isArray(log)||!witness?.ruler||
        !witness.actor||!witness.faction||!shelves?.name||G._campaignId!==witness.campaign||
        G._timelineId!==witness.timeline||![witness.turn,witness.turn+1].includes(G.turn)) return [];
    var library=global.CorruptionEngine?.EXPOSURE_CASES, facts=[];
    for (var row of bank) {
      var mark=row?._refereePlayerRuling,id=row?.id;
      if ((onlyId&&id!==onlyId)||mark?.turn!==witness.turn||mark.schema!==1||mark.shelf!==shelves.name||mark.campaign!==witness.campaign||
          mark.timeline!==witness.timeline||mark.actor!==witness.actor||mark.faction!==witness.faction||
          _privateCaseRecord(row)||_privateCaseRecord(mark)||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,96}$/.test(id)||
          mark.case!==id||_oneReviewRow(bank,id)!==row||active.some(function(a){return a?.id===id;})||
          row.status!=='resolved'||row.resolvedTurn!==mark.turn||row.resolvedAction!==mark.choice||
          !Number.isSafeInteger(row.turn)||!Number.isSafeInteger(row.expireTurn)||mark.turn<row.turn||mark.turn>row.expireTurn||
          !Number.isSafeInteger(mark.day)||mark.day<0||mark.day>_nowDay(G)||
          mark.origin!==JSON.stringify([id,row.templateId,row.turn,row.expireTurn])) continue;
      var templates=Array.isArray(library)&&library.filter(function(t){return t?.id===row.templateId;});
      var template=templates?.length===1&&templates[0];
      var choices=Array.isArray(row.options)&&row.options.filter(function(o){return o?.id===mark.choice;});
      var originals=template&&template.options.filter(function(o){return o?.id===mark.choice;});
      var option=choices?.length===1&&choices[0];
      if (!template||row.name!==template.name||row.dept!==template.dept||row.severity!==template.severity||
          originals?.length!==1) continue;
      try {
        if (!global.CorruptionEngine.boundedPlayerCaseOption(option)||JSON.stringify(option)!==JSON.stringify(originals[0])) continue;
      } catch (_e) { continue; }
      var notices=log.filter(function(e){return e?.type==='告状'&&e.ref===id;});
      var results=log.filter(function(e){return e?.type==='朝代'&&e.ref===id;});
      var notice=notices[0], result=results[0];
      if (notices.length!==1||results.length!==1||!publicCorruptionSource(G,notice,'event')||!publicCorruptionSource(G,result,'event')||notice.turn!==row.turn||
          typeof notice.text!=='string'||!mark.notice||notice.text!==mark.notice||
          result.turn!==mark.turn||result.credibility!=='high'||result.text!=='「'+template.name+'」：'+option.label) continue;
      facts.push({id:id, text:'已由本位真人亲批：'+result.text+'。原公开告状：'+_clip(mark.notice,300)+
        '。第 '+mark.day+' 日记入原吏治簿；只核原批，不重作处置。',
        proof:JSON.stringify([mark.origin,mark.case,mark.shelf,mark.campaign,mark.timeline,mark.actor,mark.faction,
          mark.turn,mark.day,mark.choice,mark.notice,result.text])});
      if(facts.length===12)break;
    }
    return facts;
  }

  function _ordinaryReviewMatter(id) {
    return typeof id==='string'&&id.startsWith(ORDINARY_REVIEW_MATTER_PREFIX);
  }

  function _ordinaryReviewScoped(record, source) {
    return Object.hasOwn(record||{},'ordinaryScope')||_ordinaryReviewMatter(record?.matterId)||_ordinaryReviewMatter(source?.matterId);
  }

  function _ordinaryReviewSource(G,id,faction,allowExpired) {
    var active=G.corruption?.activeCases, bank=G.corruption?.history?.exposedCases, log=G.evtLog;
    var cases=Array.isArray(active)?active.filter(row=>row?.id===id):[];
    var archived=Array.isArray(bank)?bank.filter(row=>row?.id===id):[];
    var row=cases.length===1&&!archived.length?cases[0]:
      allowExpired&&!cases.length&&archived.length===1&&archived[0].status==='expired'?archived[0]:null;
    var notices=Array.isArray(log)?log.filter(e=>e?.type==='告状'&&e.ref===id):[];
    var notice=notices.length===1?notices[0]:null;
    return row&&notice&&[row,notice].every(r=>['factionId','ownerFactionId','sourceFactionId'].every(key=>
      r[key]==null||r[key]===''||r[key]===faction))?{row,notice}:null;
  }

  function _ordinaryReviewScopeMatches(G,ref,source,id,allowExpired,view) {
    if(!_ordinaryReviewScoped(ref,source))return true; // grandfather the original isolated review contract
    var a=ref?.ordinaryScope, R=TM.Referee, p=global.P, owner=G&&p&&_ordinaryReviewOwner(G,p);
    if(!a||a.schema!==1||!a.actor||!a.faction||a.case!==id||a.sid!==G?.sid||a.campaign!==G?._campaignId||
       !_ordinaryReviewMatter(source?.matterId)||a.actor!==owner?.[0]||a.faction!==owner[1]||
       (view&&global.__newui?.game?.perspective?.()?.previewing===true)||
       !_ordinaryReviewSource(G,id,a.faction,allowExpired))return false;
    var seat=R?.Pending?.playerSeat?.(G);
    return seat?.ruler===true&&seat.a.id===a.actor&&seat.f.id===a.faction&&R.Writes?.localLedgerOwner?.()===seat.f;
  }

  function _caseStillPublic(G,entry) {
    var settled = G.timeline.caseReviewOnce && G.timeline.caseReviewOnce[entry.id];
    var id=entry.id.slice(CASE_REVIEW_PREFIX.length);
    var curCase = caseReviewView(G,id);
    return settled && !Object.hasOwn(settled,'arrivedDay') && !_privateCaseRecord(settled) &&
      !_privateCaseRecord(entry) && settled.day === entry.day && entry.source && settled.matterId === entry.source.matterId &&
      curCase && settled.signature === curCase.signature &&
      _ordinaryReviewScopeMatches(G,settled,entry.source,id,false,false) && entry.kind === 'deadline' &&
      entry.visibility === 'public' && entry.payload === null && entry.autoPause === true &&
      Array.isArray(entry.basis) && entry.basis.length === 0 &&
      entry.title === '限期复核·' + curCase.title && entry.summary === curCase.text && entry.source.volume === 'corruption.activeCases';
  }

  // An arrival is the recorded original version, not the existence of a
  // same-number row. Keep the internal comparison material off every public
  // history/pending projection. A legacy boolean is only a one-use tombstone.
  function _caseReviewArrival(tl,history) {
    var p=tl?.caseReviewOnce?.[history?.id];
    return p?.schema===1&&!_privateCaseRecord(p)&&typeof p.signature==='string'&&p.signature&&
      p.day===history.day&&p.createdDay===history.createdDay&&p.arrivedDay===history.resolvedDay&&
      p.matterId===history.source?.matterId?p:null;
  }

  // Only the authoritative public history and live official notice may
  // substantiate the deadline. Callers still have to prove either a current
  // reminder or a committed receipt; this projection grants neither.
  function _publicCaseDeadline(G, history, readTurn) {
    var arrival=_caseReviewArrival(G?.timeline,history);
    if (!G || !_reviewStoreIntact(G.timeline) || !history || !_reservedReviewId(history.id) ||
        history.kind !== 'deadline' || history.status !== 'executed' ||
        history.visibility !== 'public' || _privateCaseRecord(history) ||
        !Number.isSafeInteger(history.day) || !Number.isSafeInteger(history.resolvedDay) ||
        !Number.isFinite(history.createdDay) || history.day <= Math.floor(history.createdDay) ||
        history.resolvedDay < history.day || history.resolvedDay > _nowDay(G) ||
        history.payload !== null || history.receipt !== null || history.autoPause !== true ||
        !Array.isArray(history.basis) || history.basis.length !== 0 ||
        history.source?.volume !== 'corruption.activeCases' || history.source.createdDay !== history.createdDay ||
        !history.source.matterId || _oneReviewRow(G.timeline.history,history.id)!==history ||
        !arrival ||
        G.timeline?.entries?.some(function(e) { return e && e.id === history.id; })) return null;
    var id=history.id.slice(CASE_REVIEW_PREFIX.length);
    var view = readTurn===undefined ? caseReviewView(G,id) : _caseReviewAtSeal(G,id,readTurn);
    return view && arrival.signature===view.signature &&
      _ordinaryReviewScopeMatches(G,arrival,history.source,id,readTurn!==undefined,true) &&
      history.title === '限期复核·' + view.title && history.summary === view.text ? view : null;
  }

  // Before the signature, the actual due reminder must also be on file.
  function dueCaseReviewView(G, review, history) {
    G = _gm(G);
    if (!review || !history || history.id !== review.id || review.kind !== 'deadline' ||
        review.status !== 'overdue' || _privateCaseRecord(review) ||
        _oneReviewRow(G?.timeline?.pendingReview,review.id)!==review ||
        ['day','resolvedDay','title','summary'].some(function(k) { return review[k] !== history[k]; }) ||
        JSON.stringify(review.source) !== JSON.stringify(history.source) ||
        Object.hasOwn(history,'refereeReviewRead') || review.autoPause !== true ||
        review.reason !== '限期已至，待复核；未作原案处置') return null;
    return _publicCaseDeadline(G,history);
  }

  // A real player disposition supersedes a known old reminder. Snapshot
  // only this original while it still exists in the pending corruption book;
  // require the native disposition and unchanged time records afterwards.
  var caseReviewRetirements = new WeakMap();
  function _caseReviewRetirementRecords(tl,id) {
    if (!tl||!_reviewStoreIntact(tl)) return null;
    var matches=['entries','history','pendingReview'].map(function(k) {
      return (tl[k]||[]).filter(function(e){return e?.id===id;});
    });
    if (matches.some(function(rows){return rows.length>1;})) return null;
    return {entry:matches[0][0],history:matches[1][0],notice:matches[2][0],order:tl.caseReviewOnce?.[id]};
  }
  function prepareCaseReviewRetirement(G,caseId,signature) {
    var view=caseReviewView(G,caseId),tl=G?.timeline,id=CASE_REVIEW_PREFIX+caseId;
    if (!view||view.signature!==signature) return null;
    var rows=_caseReviewRetirementRecords(tl,id);
    if (!rows) return null;
    var mode='';
    if (rows.entry?.status==='pending'&&!rows.history&&!rows.notice&&
        rows.entry.source?.createdDay===rows.entry.createdDay&&Number.isSafeInteger(rows.entry.day)&&
        !_privateCaseRecord(rows.entry)&&_caseStillPublic(G,rows.entry)&&
        (tl.history||[]).length<HISTORY_LIMIT) mode='scheduled';
    else if (!rows.entry&&rows.history&&rows.notice&&
        dueCaseReviewView(G,rows.notice,rows.history)?.signature===signature&&
        !Object.hasOwn(rows.history,'refereeRulingClose')) mode='reminder';
    if (!mode) return null; // already read, absent, or too uncertain to clear
    var token=Object.freeze({});
    caseReviewRetirements.set(token,{G,id,caseId,mode,turn:G.turn,day:_nowDay(G),proof:JSON.stringify(rows)});
    return token;
  }
  function finishCaseReviewRetirement(G,token,witness,choice) {
    var q=caseReviewRetirements.get(token);
    caseReviewRetirements.delete(token);
    if (!q||q.G!==G||q.turn!==G.turn||q.day!==_nowDay(G)||witness?.turn!==q.turn) return false;
    var tl=G.timeline,rows=_caseReviewRetirementRecords(tl,q.id);
    var fact=playerCaseRulingFacts(G,witness,q.caseId)[0],record=_oneReviewRow(G.corruption.history.exposedCases,q.caseId);
    if (!rows||JSON.stringify(rows)!==q.proof||!fact||record?._refereePlayerRuling?.choice!==choice) return false;
    var closure={case:q.caseId,turn:q.turn,day:q.day,choice:choice};
    if (q.mode==='scheduled') {
      if ((tl.history||[]).length>=HISTORY_LIMIT) return false;
      tl.entries=tl.entries.filter(function(e){return e?.id!==q.id;});
      rows.entry.status='cancelled';
      rows.entry.resolvedDay=q.day;
      rows.entry.invalidReason='真人已处置原案，未登记提醒到期';
      rows.entry.refereeRulingClose=closure;
      if(!Array.isArray(tl.history))tl.history=[];
      tl.history.push(rows.entry); // preserve older records and the original proposed date
      tl.caseReviewOnce[q.id]=true;
    } else {
      // The reminder really was delivered: retain its original dates and
      // never write refereeReviewRead or pretend it was acknowledged.
      rows.history.refereeRulingClose=closure;
      if(consumePendingReview(G,{ids:[q.id]})!==1) return false;
    }
    return q.mode;
  }

  function _reviewStoreIntact(tl) {
    if (tl==null) return true;
    if (typeof tl!=='object'||Array.isArray(tl)||
        ('version' in tl&&tl.version!==VERSION)||
        ('seq' in tl&&(!Number.isSafeInteger(tl.seq)||tl.seq<0||tl.seq===Number.MAX_SAFE_INTEGER))) return false;
    if (['entries','history','pendingReview'].some(function(k){return k in tl&&!Array.isArray(tl[k]);})) return false;
    return !('caseReviewOnce' in tl)||(!!tl.caseReviewOnce&&typeof tl.caseReviewOnce==='object'&&!Array.isArray(tl.caseReviewOnce));
  }

  function _oneReviewRow(rows,id) {
    var hits=Array.isArray(rows)?rows.filter(function(e){return e&&e.id===id;}):[];
    return hits.length===1?hits[0]:null;
  }

  // One existing reminder is consumed, never the impeachment or its schedule.
  // First validate the whole batch; the caller commits it with the original paired slots.
  function acknowledgeCaseReviews(G, requests) {
    var tl=G&&G.timeline, writes=[],ids=new Set();
    if (!Array.isArray(requests)||!Number.isSafeInteger(G?.turn)) return null;
    if (!requests.length) return writes;
    if (!tl||!_reviewStoreIntact(tl)) return null;
    for (var r of requests) {
      if (!r||!_reservedReviewId(r.id)||ids.has(r.id)||!/^r[1-9]\d{0,9}$/.test(r.receipt)||
          r.matter!=='p/'+G.turn+'/review/'+encodeURIComponent('timeline:'+r.id)) return null;
      var review=_oneReviewRow(tl.pendingReview,r.id), history=_oneReviewRow(tl.history,r.id);
      var current=dueCaseReviewView(G,review,history);
      if (!current||current.signature!==r.signature||history.day!==r.day||history.resolvedDay!==r.resolvedDay) return null;
      var stamp={schema:1,turn:G.turn,matter:r.matter,receipt:r.receipt};
      ids.add(r.id);
      writes.push({history:history,stamp:stamp,proof:{id:r.id,original:_reviewHistoryProof(history),
        arrival:JSON.stringify(_caseReviewArrival(tl,history)),stamp:stamp,day:history.day,resolvedDay:history.resolvedDay,publicOrigin:current.origin}});
    }
    for (var w of writes) w.history.refereeReviewRead=w.stamp; // arch-ok TM.Timeline notes this original reminder's read receipt
    consumePendingReview(G,{ids:Array.from(ids)});
    return writes.map(function(w){return _clone(w.proof);});
  }

  // Configured day windows acknowledge one known ordinary arrival without
  // advancing a round. Never reinterpret a legacy/missing origin as this lane.
  function _configuredDayReviewOriginal(G,id,line=G?._timelineId) {
    var tl=G?.timeline,h=_oneReviewRow(tl?.history,id),arrival=h&&_caseReviewArrival(tl,h);
    var scope=arrival?.ordinaryScope,caseId=id.slice(CASE_REVIEW_PREFIX.length);
    if(!_reviewStoreIntact(tl)||scope?.schema!==1||scope.case!==caseId||scope.sid!==G.sid||
       scope.campaign!==G._campaignId||scope.actor!==G.playerCharacterId||
       !_ordinaryReviewMatter(h?.source?.matterId)||!Array.isArray(tl?.entries)||!Array.isArray(tl?.pendingReview)||
       tl.entries.some(e=>e?.id===id))return null;
    var orig=_ordinaryReviewSource(G,caseId,scope.faction,false);
    if(!orig)return null;
    var {refereeReviewRead,...body}=h;
    try{return {h,proof:JSON.stringify([G._campaignId,line,G.turn,body,arrival,orig.row,orig.notice])};}
    catch(_){return null;}
  }
  function configuredDayReview(G,win,id) {
    var tl=G?.timeline,reviews=tl?.pendingReview;
    if(G!==global.GM||!win||win.turn!==G.turn||!Array.isArray(reviews))return null;
    var offers=[];
    for(var r of reviews){
      if(!_reservedReviewId(r?.id)||(id&&r.id!==id)||r.resolvedDay<=win.fromDay||r.resolvedDay>win.toDay)continue;
      var orig=_configuredDayReviewOriginal(G,r.id);
      var view=orig&&dueCaseReviewView(G,r,orig.h);
      if(!view)continue;
      offers.push(Object.freeze({id:r.id,title:view.title,text:view.text,day:r.day,resolvedDay:r.resolvedDay,
        proof:orig.proof,pending:JSON.stringify(r)}));
    }
    return offers.length===1?offers[0]:null;
  }
  function configuredDayReviewRetained(G,offer,stamp,saved) {
    if(G!==global.GM||!offer||stamp?.schema!==2||stamp.turn!==G.turn)return false;
    var retained=function(world,live){
      var x=_configuredDayReviewOriginal(world,offer.id);
      return !!x&&x.proof===offer.proof&&!world.timeline.pendingReview.some(r=>r?.id===offer.id)&&
        JSON.stringify(x.h.refereeReviewRead)===JSON.stringify(stamp)&&
        (!live||!!_publicCaseDeadline(world,x.h));
    };
    return retained(G,true)&&(saved===undefined||retained(saved,false));
  }
  // Recover a comparison-only basis from the actual preceding saved
  // configured day pair. This is not a new refusal rule or an action ticket.
  var configuredReviewArchives=new WeakMap();
  function configuredDayReviewArchiveOrigin(G,seal) {
    var history=G?.timeline?.history;
    if(!Array.isArray(history)||!seal||!Number.isSafeInteger(seal.sequence)||seal.sequence<1)return null;
    var rows=history.filter(h=>h?.refereeReviewRead?.schema===2&&h.refereeReviewRead.sequence===seal.sequence);
    if(rows.length!==1)return null;
    var h=rows[0],stamp=h.refereeReviewRead;
    if(!_reservedReviewId(h.id)||!G.playerCharacterId||Object.keys(stamp).length!==6||
       stamp.turn!==G.turn||stamp.day!==seal.to||_privateCaseRecord(stamp)||_privateCaseRecord(h)||
       stamp.matter!=='p/'+G.turn+'/review/'+encodeURIComponent('timeline:'+h.id)||
       typeof stamp.receipt!=='string'||!/^r[1-9]\d{0,9}$/.test(stamp.receipt)||
       h.status!=='executed'||h.visibility!=='public'||h.kind!=='deadline'||!Number.isSafeInteger(h.day)||
       !Number.isSafeInteger(h.resolvedDay)||h.resolvedDay<h.day||h.resolvedDay<=seal.from||h.resolvedDay>seal.to||
       G.timeline.pendingReview?.some(r=>r?.id===h.id))return null;
    var original=_configuredDayReviewOriginal(G,h.id);
    if(!original)return null;
    var token=Object.freeze({});
    configuredReviewArchives.set(token,{id:h.id,turn:G.turn,campaign:G._campaignId,timeline:G._timelineId,actor:G.playerCharacterId,
      to:seal.to,proof:original.proof,receipt:JSON.stringify(stamp),
      arrival:JSON.stringify(_caseReviewArrival(G.timeline,h)),history:_reviewHistoryProof(h),sequence:seal.sequence});
    return token;
  }
  function configuredDayReviewMemory(G,token,saved,onlyId) {
    var earlier=configuredReviewArchives.get(token);
    if(G!==global.GM||!earlier||(onlyId!==undefined&&earlier.id!==onlyId)||G._campaignId!==earlier.campaign||G.turn!==earlier.turn||
       G._timelineId!==earlier.timeline&&(G._parentTimelineId!==earlier.timeline||G._forkTurn!==earlier.turn)||
       G.playerCharacterId!==earlier.actor)return null;
    var unchanged=function(world){
      var original=_configuredDayReviewOriginal(world,earlier.id,earlier.timeline);
      return original&&original.proof===earlier.proof&&
        !world.timeline.pendingReview.some(r=>r?.id===earlier.id)&&
        JSON.stringify(original.h.refereeReviewRead)===earlier.receipt?original.h:null;
    };
    var h=unchanged(G),view=h&&_publicCaseDeadline(G,h);
    if(!view||saved!==undefined&&(!saved||saved._timelineId!==G._timelineId||
       saved.playerCharacterId!==earlier.actor||!unchanged(saved)))return null;
    return '此前已核第 '+earlier.to+' 日：「'+view.title+'」的到期提醒已签收（原定第 '+h.day+' 日，实到第 '+h.resolvedDay+
      ' 日）。原案仍待处置，不是本日窗的新事实；不要重签、判案或记入本次成史。';
  }

  // A disposition and a deadline read are separate native facts. The
  // original complaint remains the comparison source, not historian input.
  function _configuredRulingAnnalBasis(G,id) {
    var R=TM.Referee,live=global.GM,seat=R?.Pending?.playerSeat?.(live);
    var owner=_ordinaryReviewOwner(G,global.P),projection=G===live?seat?.seat:TM.Seat?.of(null,G);
    if(!seat?.ruler||seat.a.id!==owner?.[0]||seat.f.id!==owner[1]||G.playerCharacterId!==seat.a.id||
       !projection?.ruler||projection.character?.id!==seat.a.id||projection.faction?.id!==seat.f.id||
       R?.Writes?.localLedgerOwner?.()?.id!==seat.f.id||
       global.__newui?.game?.perspective?.()?.previewing!==false||
       TM.RefereeRehearsalStorage?.name||R?.Rehearsal?.partition?.())return null;
    var tl=G.timeline, h=_oneReviewRow(tl?.history,id),a=h&&_caseReviewArrival(tl,h),source=a?.ordinaryScope;
    var caseId=id.slice(CASE_REVIEW_PREFIX.length),bank=G.corruption?.history?.exposedCases,active=G.corruption?.activeCases;
    var row=_oneReviewRow(bank,caseId),mark=row?._ordinaryDayCaseRuling,stamp=h?.refereeReviewRead;
    if(!_reservedReviewId(id)||!_reviewStoreIntact(tl)||!Array.isArray(active)||active.some(e=>e?.id===caseId)||
       tl.entries.some(e=>e?.id===id)||tl.pendingReview.some(e=>e?.id===id)||
       h?.kind!=='deadline'||h.visibility!=='public'||h.status!=='executed'||_privateCaseRecord(h)||
       source?.schema!==1||source.case!==caseId||source.sid!==G.sid||source.campaign!==G._campaignId||
       source.actor!==seat.a.id||source.faction!==seat.f.id||!_ordinaryReviewMatter(h.source?.matterId)||
       _privateCaseRecord(row)||_privateCaseRecord(mark)||_privateCaseRecord(stamp)||
       mark?.schema!==1||mark.case!==caseId||mark.campaign!==G._campaignId||mark.actor!==seat.a.id||mark.faction!==seat.f.id||
       row.status!=='resolved'||row.resolvedTurn!==mark.turn||row.resolvedAction!==mark.choice||
       !['moderate','leave'].includes(mark.choice)||!Number.isSafeInteger(mark.day)||mark.day>_nowDay(G)||
       stamp.schema!==2||stamp.turn!==mark.turn||stamp.sequence!==mark.readSequence||stamp.day>mark.day||
       stamp.matter!=='p/'+mark.turn+'/review/'+encodeURIComponent('timeline:'+id)||stamp.receipt!==mark.receipt||
       typeof stamp.receipt!=='string'||!/^r[1-9]\d{0,9}$/.test(stamp.receipt)||
       !Number.isSafeInteger(stamp.day)||!Number.isSafeInteger(stamp.sequence))return null;
    var ver=_caseReviewVersion(G,row,mark.turn);
    if(!ver||ver.signature!==a.signature||h.title!=='限期复核·'+ver.title||h.summary!==ver.text)return null;
    var log=G.evtLog,notice=log.find(e=>e?.type==='告状'&&e.ref===caseId);
    var results=log.filter(e=>e?.type==='朝代'&&e.ref===caseId),result=results[0];
    var template=global.CorruptionEngine?.EXPOSURE_CASES?.filter(t=>t?.id===row.templateId);
    var choice=template?.length===1&&template[0].options.filter(o=>o?.id===mark.choice);
    var option=Array.isArray(row.options)?row.options.filter(o=>o?.id===mark.choice):[];
    var owned=r=>['factionId','ownerFactionId','sourceFactionId'].every(k=>r?.[k]==null||r[k]===''||r[k]===seat.f.id);
    if(results.length!==1||!publicCorruptionSource(G,result,'event')||!owned(notice)||!owned(row)||!owned(result)||
       choice?.length!==1||option.length!==1||!global.CorruptionEngine.boundedPlayerCaseOption(option[0])||
       JSON.stringify(choice[0])!==JSON.stringify(option[0])||result.turn!==mark.turn||
       result.credibility!=='high'||result.text!=='「'+ver.title+'」：'+choice[0].label)return null;
    var history=_reviewHistoryProof(h),arrival=JSON.stringify(a),receipt=JSON.stringify(stamp);
    return {row,mark,stamp,history,arrival,receipt,
      proof:JSON.stringify([history,arrival,receipt,mark,result]),
      text:'第 '+mark.day+' 日，本位真人亲批：'+result.text+'。据原处置入史，不重判。'};
  }
  function configuredDayRulingAnnalCandidate(G,token,win) {
    var prior=configuredReviewArchives.get(token);
    if(!prior||G!==global.GM||!win||win.turn!==prior.turn||win.fromDay!==prior.to||win.inferenceSeq!==prior.sequence||
       G._campaignId!==prior.campaign||G.playerCharacterId!==prior.actor||
       !(G._timelineId===prior.timeline||G._parentTimelineId===prior.timeline&&G._forkTurn===prior.turn))return null;
    var x=_configuredRulingAnnalBasis(G,prior.id);
    if(!x||x.row._refereeDayCaseAnnal||x.history!==prior.history||x.arrival!==prior.arrival||x.receipt!==prior.receipt||
       x.mark.turn!==win.turn||x.mark.timeline!==G._timelineId||x.mark.day<win.fromDay||x.mark.day>win.toDay)return null;
    return Object.freeze({id:prior.id,proof:x.proof,receipt:x.stamp.receipt,text:x.text});
  }
  function stageConfiguredDayRulingAnnal(G,token,win,candidate) {
    var live=configuredDayRulingAnnalCandidate(G,token,win);
    if(!live||JSON.stringify(live)!==JSON.stringify(candidate))return null;
    var x=_configuredRulingAnnalBasis(G,live.id);
    var stamp=Object.freeze({schema:1,campaign:G._campaignId,actor:x.mark.actor,faction:x.mark.faction,
      day:x.mark.day,turn:x.mark.turn,case:x.mark.case,choice:x.mark.choice,receipt:x.mark.receipt,
      readSequence:x.stamp.sequence,sequence:win.inferenceSeq+1,recordedDay:win.toDay});
    x.row._refereeDayCaseAnnal=stamp; // arch-ok existing native case row, rolled back with original configured seal
    return stamp;
  }
  function configuredDayRulingAnnalRetained(G,candidate,seal,saved) {
    var same=function(world){
      var x=_configuredRulingAnnalBasis(world,candidate.id);
      return x?.proof===candidate.proof&&JSON.stringify(x.row._refereeDayCaseAnnal)===JSON.stringify(seal);
    };
    return G===global.GM&&same(G)&&(saved===undefined||same(saved));
  }
  function readConfiguredDayRulingAnnals(G) {
    if(!G||G!==global.GM||!G.running||G.busy||G._endTurnBusy||G._endTurnCommitPending||G._loadHydrationPending||
       G._clockMonthlyBusy||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
       TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||!Number.isSafeInteger(G.clock?.inferenceSeq))return [];
    var out=[],bank=G.corruption?.history?.exposedCases;
    for(var row of Array.isArray(bank)?bank:[]){
      var seal=row?._refereeDayCaseAnnal;
      if(seal?.schema!==1||seal.campaign!==G._campaignId||_privateCaseRecord(seal)||
         typeof row.id!=='string'||seal.case!==row.id||
         !Number.isSafeInteger(seal.recordedDay)||seal.recordedDay<seal.day||
         seal.recordedDay>_nowDay(G)||!Number.isSafeInteger(seal.sequence)||seal.sequence>G.clock?.inferenceSeq)continue;
      var x=_configuredRulingAnnalBasis(G,CASE_REVIEW_PREFIX+row.id),mark=x?.mark;
      if(x?.row!==row||seal.actor!==mark.actor||seal.faction!==mark.faction||
         seal.turn!==mark.turn||seal.day!==mark.day||seal.choice!==mark.choice||seal.receipt!==mark.receipt||
         seal.readSequence!==x.stamp.sequence||seal.sequence!==seal.readSequence+1)continue;
      out.push({id:'native-case-annal:'+row.id,day:seal.day,turn:seal.turn,text:x.text});
    }
    return out.sort((a,b)=>b.day-a.day).slice(0,20);
  }

  function acknowledgeConfiguredDayReview(G,win,offer,receipt) {
    if(!offer||!/^r[1-9]\d{0,9}$/.test(receipt)||TM.Clock?.matchesInferenceWindow?.(G,win,false)!==true)return null;
    var live=configuredDayReview(G,win,offer.id);
    if(!live||live.proof!==offer.proof||live.pending!==offer.pending||blocksConfiguredDayReview(G,live,win))return null;
    var h=_oneReviewRow(G.timeline.history,offer.id);
    var stamp=Object.freeze({schema:2,turn:win.turn,day:win.toDay,sequence:win.inferenceSeq+1,
      matter:'p/'+win.turn+'/review/'+encodeURIComponent('timeline:'+offer.id),receipt:receipt});
    h.refereeReviewRead=stamp; // arch-ok TM.Timeline acknowledges this exact reached original in the native day window
    if(consumePendingReview(G,{ids:[offer.id]})===1&&configuredDayReviewRetained(G,offer,stamp))return stamp;
    delete h.refereeReviewRead;
    return null;
  }

  function _reviewHistoryProof(h) {
    return JSON.stringify([h.id,h.day,h.resolvedDay,h.title,h.summary,h.source,h.kind,h.status,
      h.visibility,h.createdDay,h.autoPause,h.payload,h.basis,h.receipt]);
  }
  function caseReviewReadsRetained(G, reads) {
    var tl=G&&G.timeline;
    return reads.length===0||!!(tl&&_reviewStoreIntact(tl)&&reads.every(function(r){
      var h=_oneReviewRow(tl.history,r.id);
      var current=h&&Number.isSafeInteger(r.stamp?.turn)&&_publicCaseDeadline(G,h,r.stamp.turn);
      return current&&current.origin===r.publicOrigin&&_reviewHistoryProof(h)===r.original&&
        JSON.stringify(h.refereeReviewRead)===JSON.stringify(r.stamp)&&
        JSON.stringify(_caseReviewArrival(tl,h))===r.arrival&&
        !tl.pendingReview?.some(function(e){return e&&e.id===r.id;})&&!tl.entries?.some(function(e){return e&&e.id===r.id;});
    }));
  }

  // Public receipt side-note: re-derive from the existing timeline and
  // current public notice, never from a model's report or the original case file.
  function readPublicCaseReview(G, turn, archived) {
    var tl=G?.timeline, id=archived?.id;
    if (!tl || !_reservedReviewId(id) || !Number.isSafeInteger(turn) || turn<1 || turn>=G.turn ||
        typeof archived.receipt!=='string' || !/^r[1-9]\d{0,9}$/.test(archived.receipt) ||
        tl.pendingReview?.some(function(e) { return e && e.id===id; })) return null;
    var history=_oneReviewRow(tl.history,id), stamp=history?.refereeReviewRead;
    if (!stamp || _privateCaseRecord(archived) || _privateCaseRecord(stamp) || stamp.schema!==1 || stamp.turn!==turn ||
        stamp.matter!=='p/'+turn+'/review/'+encodeURIComponent('timeline:'+id) || stamp.receipt!==archived.receipt ||
        history.day!==archived.day || history.resolvedDay!==archived.resolvedDay ||
        !_publicCaseDeadline(G,history)) return null;
    return {title:history.title,day:history.day,resolvedDay:history.resolvedDay};
  }

  function readPublicCaseFollowUp(G, turn, archived) {
    if (turn!==G?.turn-1 || typeof archived?.publicOrigin!=='string' || !readPublicCaseReview(G,turn,archived)) return null;
    var history=_oneReviewRow(G.timeline.history,archived.id), view=_publicCaseDeadline(G,history);
    // A reminder on file is not a disposition. Match the already attested
    // original complaint episode but never expose private case facts.
    if (!view || view.origin!==archived.publicOrigin) return null;
    return {id:view.id, title:view.title, text:view.text, filedDay:history.resolvedDay,
      proof:JSON.stringify([_reviewHistoryProof(history),history.refereeReviewRead,view.signature])};
  }

  function _caseReviewSlotError(G, id) {
    var tl = G.timeline;
    if (!_reviewStoreIntact(tl)) return '旧时间线结构不明，不以立限覆盖旧账';
    if (tl && ((tl.caseReviewOnce && Object.prototype.hasOwnProperty.call(tl.caseReviewOnce, id)) ||
        [tl.entries, tl.history, tl.pendingReview].some(function(rows) {
          return Array.isArray(rows) && rows.some(function(e) { return e && e.id === id; });
        }))) return '此弹章已有复核排期记录，不重复立限';
    return '';
  }
  function openCaseReviewView(G, caseId) {
    G = _gm(G);
    var view = caseReviewView(G, caseId);
    return view && !_caseReviewSlotError(G, CASE_REVIEW_PREFIX + caseId) ? view : null;
  }

  function scheduleCaseReview(G, caseId, signature, afterDays, matterId) {
    if(_ordinaryReviewMatter(matterId))return {ok:false,reason:'普通日拍复核须由本位本人签署'};
    return _scheduleCaseReview(G,caseId,signature,afterDays,matterId,null);
  }

  function _scheduleCaseReview(G, caseId, signature, afterDays, matterId, ordinaryScope) {
    G = _gm(G);
    if (!Number.isSafeInteger(afterDays) || afterDays < 1 || afterDays > MAX_HORIZON_DAYS ||
        typeof matterId !== 'string' || !matterId.trim()) return { ok: false, reason: '复核须归入案单，并定在 1 至 ' + MAX_HORIZON_DAYS + ' 日后' };
    var cur = caseReviewView(G, caseId);
    if (!cur || cur.signature !== signature) return { ok: false, reason: '待决弹章或公开案源已变，须重新核对' };
    var id = CASE_REVIEW_PREFIX + cur.id;
    var blocked = _caseReviewSlotError(G, id);
    if (blocked) return { ok: false, reason: blocked };
    return _schedule(G, {
      id: id, kind: 'deadline', afterDays: afterDays, title: '限期复核·' + cur.title, summary: cur.text,
      source: { matterId: matterId, volume: 'corruption.activeCases' }, visibility: 'public'
    }, cur.signature,ordinaryScope);
  }

  // The legacy corruption book is a singleton, not projected to another
  // realm's ruler. Offer this human action only for the explicitly authored
  // original role and mutually verified ordinary home ledger.
  var playerReviewTickets=new WeakMap(),playerReviewDates=Object.freeze([5,15,30]);
  function _ordinaryReviewOwner(G,P) {
    var ctx=G.startContext;
    if (ctx!=null) return ctx.schemaVersion==='tm-start-context/1' &&
      (ctx.currentPlayerCharacterId==null||ctx.currentPlayerCharacterId===ctx.playerCharacterId) ?
      [ctx.playerCharacterId,ctx.playerFactionId] : null;
    var source=Array.isArray(P?.scenarios)?P.scenarios.filter(s=>s?.id===G.sid):[];
    var old=source.length===1?source[0].playerInfo:null;
    return old?[old.characterId,old.factionId]:null;
  }
  function _ordinaryPlayerReview(id,requireUnscheduled=true) {
    var G=global.GM,P=global.P,R=TM.Referee;
    if (G?.running!==true||!P||!G._campaignId||!G._timelineId||
        TM.RefereeRehearsalStorage?.name||R?.Rehearsal?.partition?.()||
        G.busy||G._endTurnBusy||G._endTurnCommitPending||G._loadHydrationPending||global._tmActiveLoadTransaction||
        global._tmWorldRollbackActive||
        TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.()||
        global.__newui?.game?.perspective?.()?.previewing!==false||
        typeof R?.PublicHistory?.sourceIsUnrestricted!=='function') return null;
    var day=TM.Clock?.humanScheduleDay?.(G),seat=R.Pending?.playerSeat?.(G),owner=_ordinaryReviewOwner(G,P);
    if(!Number.isSafeInteger(day)||!Number.isSafeInteger(day+30)||!seat?.ruler||!owner?.[0]||!owner[1]||
       seat.a.id!==owner[0]||seat.f.id!==owner[1]||R.Writes?.localLedgerOwner?.()!==seat.f) return null;
    var view=requireUnscheduled?openCaseReviewView(G,id):caseReviewView(G,id);
    if(!view)return null;
    var original=_ordinaryReviewSource(G,id,seat.f.id,false);
    if(!original)return null;
    return {G,P,gen:global._tmLoadGen||0,campaign:G._campaignId,line:G._timelineId,
      sid:G.sid,turn:G.turn,time:G._tmTime,clock:G.clock,day,actor:seat.a,side:seat.f,
      caseRow:original.row,notice:original.notice,view};
  }
  var dayRulingTickets=new WeakMap();
  function _ordinaryDayRuling(id) {
    var q=_ordinaryPlayerReview(id,false);
    if(!q)return null;
    var {G,view}=q,rec=_configuredDayReviewOriginal(G,CASE_REVIEW_PREFIX+id);
    var h=rec?.h,stamp=h?.refereeReviewRead,c=G.clock;
    var source=global.SaveManager?.configuredPhysicalParent?.(G),engine=global.CorruptionEngine;
    if(!source?.token||!h||stamp?.schema!==2||stamp.turn!==G.turn||stamp.day!==c.lastInferenceDay||
       stamp.sequence!==c.inferenceSeq||!_publicCaseDeadline(G,h)||G.timeline.pendingReview.some(x=>x?.id===h.id)||
       !Array.isArray(G.corruption.history?.exposedCases)||G.corruption.history.exposedCases.some(x=>x?.id===id)||
       G.evtLog.some(x=>x?.type==='朝代'&&x.ref===id)||q.caseRow._ordinaryDayCaseRuling||q.caseRow._refereePlayerRuling||
       typeof engine?.applyCaseHandling!=='function'||typeof TM.AIChange?.WriteGuards?.runAtomicMutation!=='function')return null;
    var template=engine.EXPOSURE_CASES.filter(x=>x?.id===q.caseRow.templateId);
    var stock=template.length===1&&template[0].options,picks=[];
    if(!Array.isArray(stock)||!Array.isArray(q.caseRow.options))return null;
    for(var name of ['moderate','leave']){
      var expected=stock.filter(x=>x?.id===name),option=q.caseRow.options.filter(x=>x?.id===name);
      if(option.length===1&&expected.length===1&&engine.boundedPlayerCaseOption?.(option[0])===true&&
         JSON.stringify(option[0])===JSON.stringify(expected[0]))picks.push({id:name,label:option[0].label});
    }
    return picks.length?{...q,engine,source,stamp,rawStamp:JSON.stringify(stamp),history:h,
      original:rec.proof,month:c.monthlySeq,picks}:null;
  }
  async function confirmDayCaseRuling(token,choice,inView) {
    var q=dayRulingTickets.get(token);dayRulingTickets.delete(token);
    var picked=q?.picks.find(o=>o.id===choice);
    var fail=reason=>({ok:false,reason});
    if(!picked||typeof inView!=='function')return fail('没有本位真人确认的原案。');
    var fields=['G','P','gen','campaign','line','sid','turn','time','clock','day','actor','side','caseRow','notice',
      'engine','rawStamp','history','original','month'];
    var current=()=>{
      if(inView()!==true)return false;
      var cur=_ordinaryDayRuling(q.view.id);
      return !!cur&&fields.every(k=>cur[k]===q[k])&&cur.source.token===q.source.token&&
        cur.picks.some(o=>o.id===choice&&o.label===picked.label);
    };
    if(!current())return fail('原案、原选项、日序或职掌已变，须重新核对。');
    var proof=await global.TM_SaveDB?.verifyConfiguredDayReviewArchive?.(q.source.token,{
      sid:q.sid,campaignId:q.campaign,timeline:q.source.timeline,turn:q.turn,actor:q.actor.id,
      inferenceDay:q.stamp.day,sequence:q.stamp.sequence,monthlySeq:q.month
    },current);
    if(!proof||!current()||!configuredDayReviewMemory(q.G,proof,undefined,q.history.id))
      return fail('最新自动封存无法核明此原签收，未处置；请核对主、镜原槽。');
    var {G,view,turn,day}=q,id=view.id;
    var result=TM.AIChange.WriteGuards.runAtomicMutation(()=>{
      if(!current())return fail('原案已变，未处置。');
      var landed=q.engine.applyCaseHandling(id,choice);
      var found=_oneReviewRow(G.corruption.history.exposedCases,id);
      var notes=G.evtLog.filter(x=>x?.type==='朝代'&&x.ref===id),note=notes[0];
      if(!landed?.success||landed.case!==found||landed.option?.id!==choice||found?.status!=='resolved'||
         found.resolvedTurn!==turn||found.resolvedAction!==choice||
         notes.length!==1||note.turn!==turn||note.credibility!=='high'||note.text!=='「'+q.caseRow.name+'」：'+picked.label||
         G.corruption.activeCases.some(x=>x?.id===id)||
         _oneReviewRow(G.timeline.history,q.history.id)!==q.history||JSON.stringify(q.history.refereeReviewRead)!==q.rawStamp)
        return fail('原吏治簿和签收未能同时核明；原处置未落。');
      found._ordinaryDayCaseRuling={schema:1,campaign:q.campaign,timeline:q.line,actor:q.actor.id,faction:q.side.id,
        case:id,turn,day,choice,receipt:q.stamp.receipt,readSequence:q.stamp.sequence};
      return {ok:true,label:picked.label};
    });
    return result.ok?result:fail('未核明原处置；没有改动原案与账目。');
  }
  var PlayerCaseReview={
    canScheduleCaseReview:id=>!!_ordinaryPlayerReview(id),
    prepareCaseReview(id) {
      var q=_ordinaryPlayerReview(id);
      if(!q)return null;
      var token=Object.freeze({});
      playerReviewTickets.set(token,q);
      return {token,title:q.view.title,text:q.view.text,dates:playerReviewDates.map(days=>({days,day:q.day+days}))};
    },
    confirmCaseReview(token,days) {
      var q=playerReviewTickets.get(token);
      playerReviewTickets.delete(token);
      var cur=q&&_ordinaryPlayerReview(q.view.id);
      var fields=['G','P','gen','campaign','line','sid','turn','time','clock','day','actor','side','caseRow','notice'];
      if(!cur||fields.some(key=>q[key]!==cur[key])||q.view.signature!==cur.view.signature||!playerReviewDates.includes(days))
        return {ok:false,reason:'原案、职掌或日序已变，请重阅当下公开原件。'};
      // Same-campaign archive forks can retain the original paper. A new
      // faction or unproved old scope cannot inherit its scheduled reminder.
      var scope=Object.freeze({schema:1,campaign:q.campaign,sid:q.sid,actor:q.actor.id,faction:q.side.id,case:q.view.id});
      var result=_scheduleCaseReview(q.G,q.view.id,q.view.signature,days,
        ORDINARY_REVIEW_MATTER_PREFIX+q.turn+':'+q.actor.id+':'+q.view.id,scope);
      return result.ok?{ok:true,day:result.entry.day}:{ok:false,reason:result.reason};
    },
    cancelCaseReview:token=>playerReviewTickets.delete(token),
    canRuleDayCase:id=>!!_ordinaryDayRuling(id),
    prepareDayCaseRuling(id) {
      var q=_ordinaryDayRuling(id);
      if(!q)return null;
      var token=Object.freeze({});
      dayRulingTickets.set(token,q);
      return {token,title:q.view.title,text:q.view.text,options:q.picks.map(x=>({...x}))};
    },
    confirmDayCaseRuling:confirmDayCaseRuling,
    cancelDayCaseRuling:token=>dayRulingTickets.delete(token)
  };

  function schedule(G, spec) {
    return _schedule(G, spec, null);
  }

  function _schedule(G, spec, caseEvidence, ordinaryScope) {
    G = _gm(G);
    if (!G || !spec || typeof spec !== 'object') return { ok: false, reason: 'invalid-spec' };
    var requestedId = (spec.id && String(spec.id).trim()) || '';
    if (_reservedReviewId(requestedId) && caseEvidence === null) return { ok: false, reason: '待决弹章的复核期限不可由普通排期写入' };
    var tl = ensure(G);
    var kind = String(spec.kind || 'due');
    if (!VALID_KINDS[kind]) return { ok: false, reason: 'invalid-kind:' + kind };

    var curDay = _nowDay(G);
    var targetDay = Math.floor(Number(spec.day));
    if (!isFinite(targetDay)) {
      var afterDays = Math.max(0, Math.ceil(Number(spec.afterDays) || 0));
      targetDay = curDay + afterDays;
    }
    if (targetDay < curDay) targetDay = curDay;
    if (caseEvidence !== null) targetDay = Math.floor(targetDay); // 日拍按绝对整日比较；有小数的存档也按约定拍数到期
    // 总纲 5.5：日子不能比路程快
    var minTravel = Number(spec.minTravelDays);
    if (isFinite(minTravel) && minTravel > 0) {
      var earliest = curDay + Math.ceil(minTravel);
      if (targetDay < earliest) targetDay = earliest;
    }

    tl.seq += 1; // arch-ok TM.Timeline advances monotonic entry sequence
    var id = requestedId || ('tl-' + tl.seq);
    for (var i = 0; i < tl.entries.length; i++) {
      if (tl.entries[i] && tl.entries[i].id === id) {
        id = id + '-' + tl.seq;
        break;
      }
    }

    var src = spec.source && typeof spec.source === 'object' ? spec.source : {};
    var entry = {
      id: id,
      seq: tl.seq,
      day: targetDay,
      kind: kind,
      title: _clip(spec.title || spec.summary || kind, 80),
      summary: _clip(spec.summary || spec.title || '', 300),
      basis: Array.isArray(spec.basis) ? _clone(spec.basis) : [],
      payload: spec.payload != null ? _clone(spec.payload) : null,
      source: {
        matterId: src.matterId != null ? String(src.matterId) : '',
        volume: src.volume != null ? String(src.volume) : '',
        quote: _clip(src.quote || '', 120),
        inferenceSeq: Number(src.inferenceSeq) || (G.clock ? Number(G.clock.inferenceSeq) || 0 : 0),
        createdDay: curDay
      },
      visibility: spec.visibility === 'public' ? 'public' : 'hidden',
      autoPause: typeof spec.autoPause === 'boolean' ? spec.autoPause : (kind === 'deadline'),
      status: 'pending',
      createdDay: curDay,
      resolvedDay: null,
      invalidReason: null,
      failedBasis: null,
      receipt: null
    };

    if (caseEvidence !== null) {
      // 一案只排一次，滚动裁判案单、回案、历史都不是真相。存档内保留不随它们淘汰的标记；
      // 到期保留原版本供实际到限和再核对；无效才缩为禁止复用的占位。先登记再发总线消息。
      if (!tl.caseReviewOnce || typeof tl.caseReviewOnce !== 'object' || Array.isArray(tl.caseReviewOnce)) tl.caseReviewOnce = {};
      tl.caseReviewOnce[id] = { day: entry.day, matterId: entry.source.matterId, signature: caseEvidence,
        ...(ordinaryScope?{ordinaryScope}: {}) };
    }
    tl.entries.push(entry);
    _sortEntries(tl.entries);
    _emit('timeline:scheduled', { entry: _clone(entry) });
    return { ok: true, id: entry.id, entry: caseEvidence !== null ? _clone(entry) : entry };
  }

  function _findPendingIndex(tl, id) {
    var key = String(id || '');
    for (var i = 0; i < tl.entries.length; i++) {
      if (tl.entries[i] && tl.entries[i].id === key) return i;
    }
    return -1;
  }

  function reschedule(G, id, patch) {
    G = _gm(G);
    if (!G || !patch || typeof patch !== 'object') return { ok: false, reason: 'invalid-args' };
    if (_reservedReviewId(String(id || ''))) return { ok: false, reason: '待决弹章的复核期限不可由普通排期改判' };
    var tl = ensure(G);
    var idx = _findPendingIndex(tl, id);
    if (idx < 0) return { ok: false, reason: 'not-pending' };
    var entry = tl.entries[idx];
    var curDay = _nowDay(G);
    if (patch.day !== undefined) {
      var nextDay = Math.floor(Number(patch.day));
      if (!isFinite(nextDay) || nextDay < curDay) nextDay = curDay;
      var minTravel = Number(patch.minTravelDays);
      if (isFinite(minTravel) && minTravel > 0) {
        var earliest = curDay + Math.ceil(minTravel);
        if (nextDay < earliest) nextDay = earliest;
      }
      entry.day = nextDay;
    }
    if (patch.title !== undefined) entry.title = _clip(patch.title, 80);
    if (patch.summary !== undefined) entry.summary = _clip(patch.summary, 300);
    if (Array.isArray(patch.basis)) entry.basis = _clone(patch.basis);
    if (patch.payload !== undefined) entry.payload = patch.payload != null ? _clone(patch.payload) : null;
    if (patch.visibility === 'public' || patch.visibility === 'hidden') entry.visibility = patch.visibility;
    if (typeof patch.autoPause === 'boolean') entry.autoPause = patch.autoPause;
    _sortEntries(tl.entries);
    return { ok: true, entry: entry };
  }

  function cancel(G, id, reason) {
    G = _gm(G);
    if (!G) return { ok: false, reason: 'no-game' };
    if (_reservedReviewId(String(id || ''))) return { ok: false, reason: '待决弹章的复核期限不可由普通排期撤销' };
    var tl = ensure(G);
    var idx = _findPendingIndex(tl, id);
    if (idx < 0) return { ok: false, reason: 'not-pending' };
    var entry = tl.entries.splice(idx, 1)[0];
    entry.status = 'cancelled';
    entry.resolvedDay = _nowDay(G);
    entry.invalidReason = _clip(reason || '已撤销', 120);
    _pushTimelineHistory(G,tl,entry);
    return { ok: true, entry: entry };
  }

  function registerHandler(name, fn) {
    if (!name || typeof fn !== 'function') return;
    _handlers[String(name)] = fn;
  }

  function unregisterHandler(name) {
    if (!name) return;
    delete _handlers[String(name)];
  }

  // ───────────────────────── 日拍推进（5.3 第 2 步）─────────────────────────

  function _slimReceipt(r) {
    if (!r || typeof r !== 'object') return r == null ? null : { value: _clip(r, 120) };
    var out = { applied: r.applied !== false };
    if (r.applierOk != null) out.applierOk = !!r.applierOk;
    if (r.summary) out.summary = _clip(r.summary, 160);
    if (typeof r.count === 'number') out.count = r.count;
    return out;
  }

  function _executeEntry(G, entry, toDay, opts) {
    var payload = entry.payload && typeof entry.payload === 'object' ? entry.payload : {};
    var customName = payload.handler ? String(payload.handler) : '';
    var handler = (customName && _handlers[customName]) || _handlers[entry.kind] || null;

    if (entry.kind === 'due') {
      if (handler) {
        var hRes = handler(G, entry, toDay, opts);
        if (hRes && hRes.ok === false) {
          return { ok: false, reason: hRes.reason || '兑现处理器拒绝执行' };
        }
        return { ok: true, receipt: _slimReceipt(hRes || { applied: true }) };
      }
      if (payload.aiChanges && typeof global.applyAITurnChanges === 'function') {
        // 排未来的这份是模型写的：落账器的批开关（下划线开头：_armyActor、_land…、_strictValidation、_commitMode）只由裁判的
        // 写口、过回合的主写回设，模型写了也不作数，免得冒充写口落账、冒充掌兵的人亲自下令
        var aiChanges = _clone(payload.aiChanges);
        if (aiChanges && typeof aiChanges === 'object' && !Array.isArray(aiChanges)) {
          Object.keys(aiChanges).forEach(function(k) { if (k.charAt(0) === '_') delete aiChanges[k]; });
        }
        var apRes = global.applyAITurnChanges(aiChanges);
        if (apRes && (apRes.ok === false || (Array.isArray(apRes.errors) && apRes.errors.length > 0 && apRes.applied === 0))) {
          var errMsg = apRes.reason || (Array.isArray(apRes.errors) && apRes.errors[0] ? String(apRes.errors[0]) : '写口落账未通过');
          return { ok: false, reason: errMsg };
        }
        return { ok: true, receipt: { applied: true, applierOk: true } };
      }
      return { ok: true, receipt: { applied: true } };
    }

    if (handler) {
      var r2 = handler(G, entry, toDay, opts);
      if (r2 && r2.ok === false) {
        return { ok: false, reason: r2.reason || '处理器执行失败' };
      }
      return { ok: true, receipt: _slimReceipt(r2 || { applied: true }) };
    }
    return { ok: true, receipt: { applied: true } };
  }

  function advanceToDay(G, toDay, opts) { return _advanceToDay(G,toDay,opts,null); }

  function _advanceToDay(G, toDay, opts, originalReviews) {
    G = _gm(G);
    opts = opts || {};
    var empty = { dueCount: 0, executed: [], arrivals: [], deadlines: [], invalidated: [] };
    if (!G) return empty;
    var tl = ensure(G);
    var day = isFinite(Number(toDay)) ? Math.floor(Number(toDay)) : _nowDay(G);
    if (!tl.entries.length) return empty;

    if (!originalReviews) _sortEntries(tl.entries);
    var emit = originalReviews ? function() {} : _emit;
    var dueEntries = [];
    var remaining = [];
    for (var i = 0; i < tl.entries.length; i++) {
      var e = tl.entries[i];
      if (originalReviews && !originalReviews.has(e?.id)) { remaining.push(e); continue; }
      if (!e || e.status !== 'pending') continue;
      if ((Number(e.day) || 0) <= day) dueEntries.push(e);
      else remaining.push(e);
    }
    if (!dueEntries.length) return empty;
    if (originalReviews) _sortEntries(dueEntries);
    tl.entries = remaining; // arch-ok TM.Timeline dequeues due entries atomically

    var out = { dueCount: dueEntries.length, executed: [], arrivals: [], deadlines: [], invalidated: [] };

    for (var j = 0; j < dueEntries.length; j++) {
      var entry = dueEntries[j];
      var isCaseReview = _reservedReviewId(entry.id);
      var basisRes;
      if (isCaseReview) {
        var settled = tl.caseReviewOnce && tl.caseReviewOnce[entry.id];
        var valid = _caseStillPublic(G,entry);
        if (valid) tl.caseReviewOnce[entry.id] = {schema:1,day:entry.day,createdDay:entry.createdDay,
          arrivedDay:day,matterId:settled.matterId,signature:settled.signature,
          ...(settled.ordinaryScope?{ordinaryScope:settled.ordinaryScope}: {})};
        else if (settled&&!Object.hasOwn(settled,'arrivedDay')) tl.caseReviewOnce[entry.id] = true;
        basisRes = valid ? { ok: true } : { ok: false, reason: CASE_REVIEW_INVALID_REASON };
        if (!valid) {
          // 失效只留通用的作废回案，不复制可能已改密的案文或无凭据的预埋负载。
          entry.title = CASE_REVIEW_INVALID_TITLE;
          entry.summary = '';
          entry.payload = null;
          entry.basis = [];
          entry.source = settled && typeof settled.matterId === 'string' ? { matterId: settled.matterId } : null;
          entry.visibility = 'hidden';
        }
      } else {
        basisRes = checkBasis(G, entry.basis);
      }

      if (!basisRes.ok) {
        entry.status = 'invalidated';
        entry.resolvedDay = day;
        entry.invalidReason = basisRes.reason;
        entry.failedBasis = basisRes.failedBasis || null;
        _pushTimelineHistory(G,tl,entry);
        var revInv = {
          id: entry.id,
          day: entry.day,
          resolvedDay: day,
          kind: entry.kind,
          visibility: entry.visibility,
          status: 'invalidated',
          title: entry.title,
          summary: entry.summary,
          reason: entry.invalidReason,
          failedBasis: entry.failedBasis,
          source: entry.source
        };
        _pushBounded(tl.pendingReview, revInv, REVIEW_LIMIT);
        out.invalidated.push(revInv);
        if (entry.visibility === 'public') {
          _note('【作废回案】' + entry.title + '（原定第' + entry.day + '日）：' + entry.invalidReason + '，留待下次推演重判。', opts);
        }
        emit('timeline:invalidated', revInv);
        continue;
      }

      var execRes;
      try {
        // 复核只是进入待办，连注册到 deadline 的旧处理器也不调用。
        execRes = isCaseReview ? { ok: true, receipt: null } : _executeEntry(G, entry, day, opts);
      } catch (err) {
        execRes = { ok: false, reason: String((err && err.message) || err) };
      }

      if (!execRes || !execRes.ok) {
        entry.status = 'invalidated';
        entry.resolvedDay = day;
        entry.invalidReason = (execRes && execRes.reason) || '兑现失败';
        _pushTimelineHistory(G,tl,entry);
        var revErr = {
          id: entry.id,
          day: entry.day,
          resolvedDay: day,
          kind: entry.kind,
          visibility: entry.visibility,
          status: 'invalidated',
          title: entry.title,
          summary: entry.summary,
          reason: entry.invalidReason,
          failedBasis: null,
          source: entry.source
        };
        _pushBounded(tl.pendingReview, revErr, REVIEW_LIMIT);
        out.invalidated.push(revErr);
        if (entry.visibility === 'public') {
          _note('【作废回案】' + entry.title + '（第' + day + '日）：' + entry.invalidReason + '，留待下次推演重判。', opts);
        }
        emit('timeline:invalidated', revErr);
        continue;
      }

      entry.status = 'executed';
      entry.resolvedDay = day;
      entry.receipt = execRes.receipt || null;
      _pushTimelineHistory(G,tl,entry);
      out.executed.push(entry);

      var evText = entry.payload && entry.payload.eventText ? String(entry.payload.eventText) : '';
      if (entry.kind === 'deadline') {
        var revDl = {
          id: entry.id,
          day: entry.day,
          resolvedDay: day,
          kind: 'deadline',
          status: 'overdue',
          title: entry.title,
          summary: entry.summary,
          reason: isCaseReview ? '限期已至，待复核；未作原案处置' : ((entry.payload && entry.payload.overdueNote) || '期限已至'),
          autoPause: !!entry.autoPause,
          source: entry.source
        };
        _pushBounded(tl.pendingReview, revDl, REVIEW_LIMIT);
        out.deadlines.push(revDl);
        // Ordinary case-specific wording must remain behind the revocable
        // original-authority projection, not in a generic permanent note.
        if(!isCaseReview||!_ordinaryReviewMatter(entry.source?.matterId))
          _note(evText || ('【期限到期】' + entry.title + '（第' + day + '日）：' + revDl.reason + '。'), opts);
        emit('timeline:deadline', revDl);
      } else if (entry.kind === 'arrival') {
        var arrInfo = {
          id: entry.id,
          day: entry.day,
          resolvedDay: day,
          title: entry.title,
          summary: entry.summary,
          autoPause: !!entry.autoPause,
          visibility: entry.visibility,
          payload: entry.payload,
          source: entry.source
        };
        out.arrivals.push(arrInfo);
        if (evText || entry.visibility === 'public') {
          _note(evText || ('【到达】' + entry.title + (entry.summary && entry.summary !== entry.title ? '：' + entry.summary : '')), opts);
        }
        emit('timeline:arrival', arrInfo);
      } else {
        if (evText) _note(evText, opts);
        emit('timeline:due', { id: entry.id, day: day, title: entry.title, receipt: entry.receipt });
      }
    }

    return out;
  }

  // Traditional offline play has no day-step UI clock. Only its genuine
  // completed SimTime interval can deliver these already registered notices.
  // Keep both the original target day and the actual check day (the end of
  // this interval). Do not start other timelines, fire legacy hooks or publish
  // a public note before the parent transaction durably commits.
  function settleCaseReviewInterval(G, turn) {
    var tl=G?.timeline, entries=tl?.entries;
    if (!Array.isArray(entries) || !entries.some(function(e) { return _reservedReviewId(e?.id) && e.status==='pending'; })) return [];
    var clock=TM.SimTime, time=clock?.read?.(G), p=time?.pending, r=p&&time.receipts?.[p.id];
    if (!_reviewStoreIntact(tl) || !p || p.status!=='committed' || p.kind==='monthly' || G.clock?.enabled===true ||
        p.fromTurn!==turn || p.toTurn!==G.turn || p.toTurn!==turn+1 || p.toDay!==time.currentDay ||
        !Number.isFinite(p.fromDay) || !Number.isFinite(p.toDay) || p.toDay<=p.fromDay ||
        !r || ['id','fromTurn','toTurn','fromDay','toDay','days'].some(function(k) { return r[k]!==p[k]; }))
      throw new Error('原弹章回案缺少已兑现的本回合日序');
    var ids=new Set();
    for (var e of entries) {
      if (!_reservedReviewId(e?.id) || e.status!=='pending' || !Number.isSafeInteger(e.day) ||
          e.day>p.toDay || _oneReviewRow(entries,e.id)!==e ||
          tl.history?.some(function(x) { return x?.id===e.id; }) || tl.pendingReview?.some(function(x) { return x?.id===e.id; })) continue;
      var order=tl.caseReviewOnce?.[e.id];
      if (typeof order?.signature==='string' && order.signature && !Object.hasOwn(order,'arrivedDay') && order.day===e.day &&
          typeof order.matterId==='string' && order.matterId && order.matterId===e.source?.matterId) ids.add(e.id);
    }
    if (!ids.size) return [];
    var result=_advanceToDay(G,p.toDay,{silent:true},ids);
    return result.executed.concat(result.invalidated).map(function(row) {
      var h=_oneReviewRow(tl.history,row.id), n=_oneReviewRow(tl.pendingReview,row.id);
      if (!h || !n) throw new Error('原弹章复核形成的回案不唯一');
      return {id:row.id,history:JSON.stringify(h),notice:JSON.stringify(n),
        origin:JSON.stringify(tl.caseReviewOnce?.[row.id]),public:h.status==='executed'};
    });
  }

  function caseReviewArrivalsRetained(G, proofs) {
    var tl=G?.timeline;
    return proofs.length===0 || !!(tl && _reviewStoreIntact(tl) && proofs.every(function(p) {
      var h=_oneReviewRow(tl.history,p.id),n=_oneReviewRow(tl.pendingReview,p.id);
      return h && n && JSON.stringify(h)===p.history && JSON.stringify(n)===p.notice &&
        JSON.stringify(tl.caseReviewOnce?.[p.id])===p.origin && !tl.entries?.some(function(e) { return e?.id===p.id; }) &&
        (p.public ? !!dueCaseReviewView(G,n,h) : tl.caseReviewOnce?.[p.id]===true);
    }));
  }

  // ───────────────────────── 查询 / 推演提示词 / 消费 ─────────────────────────

  function listPending(G, filter) {
    G = _gm(G);
    if (!G || !G.timeline || !Array.isArray(G.timeline.entries)) return [];
    var f = filter && typeof filter === 'object' ? filter : null;
    var out = [];
    for (var i = 0; i < G.timeline.entries.length; i++) {
      var e = G.timeline.entries[i];
      if (!e || e.status !== 'pending') continue;
      if (_reservedReviewId(e.id) && !_caseStillPublic(G,e)) continue;
      if (f) {
        if (f.kind && e.kind !== f.kind) continue;
        if (f.visibility && e.visibility !== f.visibility) continue;
        if (f.matterId && (!e.source || e.source.matterId !== String(f.matterId))) continue;
        if (typeof f.maxDay === 'number' && (Number(e.day) || 0) > f.maxDay) continue;
      }
      out.push(_reservedReviewId(e.id) ? _clone(e) : e);
    }
    return out;
  }

  function listPendingReview(G) {
    G = _gm(G);
    if (!G || !G.timeline || !Array.isArray(G.timeline.pendingReview)) return [];
    var tl=G.timeline;
    return tl.pendingReview.filter(r=>!_reservedReviewId(r?.id)||!_ordinaryReviewScoped(tl.caseReviewOnce?.[r.id],r.source)||
      !!dueCaseReviewView(G,r,_oneReviewRow(tl.history,r?.id)));
  }

  // Visibility is not authority to skip work. Only the native expiry branch's
  // terminal ordinary tombstone, with BOTH unchanged terminal projections and
  // without a live entry, is not a pending action for the configured day lane.
  function _terminalOrdinaryReview(G,tl,review,t,owner) {
    var key=review?.id, source=review?.source, matter=source?.matterId;
    if(typeof key!=='string'||!key.startsWith(CASE_REVIEW_PREFIX)||!_ordinaryReviewMatter(matter)||
       !owner?.[0]||!owner[1]||!Object.hasOwn(tl.caseReviewOnce||{},key)||tl.caseReviewOnce[key]!==true||
       _oneReviewRow(tl.pendingReview,key)!==review||tl.entries.some(e=>e?.id===key))return false;
    var id=key.slice(CASE_REVIEW_PREFIX.length),ending=':'+owner[0]+':'+id;
    if(!/^[A-Za-z0-9_-]{1,96}$/.test(id)||!matter.endsWith(ending))return false;
    var filed=matter.slice(ORDINARY_REVIEW_MATTER_PREFIX.length,-ending.length);
    if(!/^[1-9]\d*$/.test(filed)||!Number.isSafeInteger(Number(filed))||Number(filed)>G.turn)return false;
    var h=_oneReviewRow(tl.history,key);
    return !!h&&[review,h].every(r=>r.kind==='deadline'&&r.status==='invalidated'&&r.visibility==='hidden'&&
      r.title===CASE_REVIEW_INVALID_TITLE&&r.summary===''&&r.failedBasis===null&&
      r.source?.matterId===matter&&Object.keys(r.source).length===1&&
      !Object.hasOwn(r,'refereeReviewRead')&&!Object.hasOwn(r,'refereeRulingClose'))&&
      review.reason===CASE_REVIEW_INVALID_REASON&&h.invalidReason===CASE_REVIEW_INVALID_REASON&&
      h.autoPause===true&&h.payload===null&&h.receipt===null&&Array.isArray(h.basis)&&h.basis.length===0&&
      Number.isSafeInteger(h.seq)&&h.seq>=1&&h.seq<=tl.seq&&
      Number.isSafeInteger(h.createdDay)&&h.createdDay>=0&&Number.isSafeInteger(h.day)&&
      h.createdDay<h.day&&h.day===review.day&&Number.isSafeInteger(h.resolvedDay)&&
      h.resolvedDay>=h.day&&h.resolvedDay===review.resolvedDay&&h.resolvedDay<=t.currentDay;
  }

  function blocksConfiguredDayReview(G,offer,win) {
    var tl=G?.timeline, reviews=tl?.pendingReview;
    if(reviews==null)return false;
    if(!Array.isArray(reviews))return true;
    if(!reviews.length)return false;
    if(G!==global.GM||!_reviewStoreIntact(tl)||!Array.isArray(tl.entries)||!Array.isArray(tl.history))return true;
    try {
      var t=TM.SimTime?.read(G),owner=_ordinaryReviewOwner(G,global.P);
      var selected=offer&&configuredDayReview(G,win,offer.id);
      return !t||t.turn!==G.turn||!Number.isSafeInteger(t.currentDay)||reviews.some(r=>
        !(selected&&selected.proof===offer.proof&&selected.pending===offer.pending&&r?.id===selected.id) &&
        !_terminalOrdinaryReview(G,tl,r,t,owner));
    } catch (_) { return true; }
  }

  function consumePendingReview(G, opts) {
    G = _gm(G);
    if (!G || !G.timeline || !Array.isArray(G.timeline.pendingReview)) return 0;
    var tl = G.timeline;
    if (opts && Array.isArray(opts.ids)) {
      var idSet = Object.create(null);
      for (var i = 0; i < opts.ids.length; i++) idSet[String(opts.ids[i])] = 1;
      var before = tl.pendingReview.length;
      tl.pendingReview = tl.pendingReview.filter(function (x) {
        return x&&(!idSet[String(x.id)]||_reservedReviewId(x.id)&&_ordinaryReviewScoped(tl.caseReviewOnce?.[x.id],x.source)&&
          !_publicCaseDeadline(G,_oneReviewRow(tl.history,x.id)));
      }); // arch-ok TM.Timeline consumes reviewed entries whose ordinary source still holds
      return before - tl.pendingReview.length;
    }
    var maxDay = opts && typeof opts.upToDay === 'number' ? opts.upToDay : Infinity;
    var prev = tl.pendingReview.length;
    tl.pendingReview = tl.pendingReview.filter(function (x) {
      return x && ((Number(x.resolvedDay) || 0) > maxDay ||
        (_reservedReviewId(x.id) && !dueCaseReviewView(G,x,_oneReviewRow(tl.history,x.id))));
    }); // arch-ok TM.Timeline consumes reviewed entries, except unproven original notices
    return prev - tl.pendingReview.length;
  }

  function stats(G) {
    G = _gm(G);
    if (!G || !G.timeline) return { pending: 0, pendingPublic: 0, pendingReview: 0, history: 0 };
    var tl = G.timeline;
    var pending = 0, pub = 0;
    var entries = Array.isArray(tl.entries) ? tl.entries : [];
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].status === 'pending') {
        pending++;
        if (entries[i].visibility === 'public' && (!_reservedReviewId(entries[i].id)||_caseStillPublic(G,entries[i]))) pub++;
      }
    }
    return {
      pending: pending,
      pendingPublic: pub,
      pendingReview: listPendingReview(G).length,
      history: Array.isArray(tl.history) ? tl.history.length : 0
    };
  }

  function promptText(G) {
    G = _gm(G);
    if (!G || !G.timeline) return '';
    var reviews = listPendingReview(G).filter(function(r) {
      return !_reservedReviewId(r?.id)||!!dueCaseReviewView(G,r,_oneReviewRow(G.timeline.history,r.id));
    });
    var pending = listPending(G);
    if (!reviews.length && !pending.length) return '';

    var lines = [];
    if (reviews.length) {
      lines.push('【时间线回案与到期期限（请在本轮推演中重判或处置）】');
      reviews.slice(0, PROMPT_CAP).forEach(function (r) {
        var tag = r.status === 'invalidated' ? '作废回案' : '期限已至';
        lines.push('  [' + tag + '] ' + r.title + '（第 ' + r.resolvedDay + ' 日；原定第 ' + r.day + ' 日）：' + r.reason +
          (r.source && r.source.matterId ? '〔事:' + r.source.matterId + '〕' : ''));
      });
      if (reviews.length > PROMPT_CAP) lines.push('  （另有 ' + (reviews.length - PROMPT_CAP) + ' 条回案，从略）');
    }
    if (pending.length) {
      lines.push('【已排未兑现的后续事项（未到日者可留、可改、可撤；已兑现者不再改动）】');
      pending.slice(0, PROMPT_CAP).forEach(function (e) {
        lines.push('  [' + e.id + ' · 第 ' + e.day + ' 日 · ' + e.kind + '] ' + e.title +
        (_reservedReviewId(e.id) ? '（只候复核，不可改判或撤销）' : '') +
          (e.summary && e.summary !== e.title ? '：' + e.summary : ''));
      });
      if (pending.length > PROMPT_CAP) lines.push('  （另有 ' + (pending.length - PROMPT_CAP) + ' 条待兑现，从略）');
    }
    return lines.join('\n');
  }

  function _resolveRouteMinDays(G, d) {
    if (!G || !d || (!d.fromRegion && !d.fromRegionId) || (!d.toRegion && !d.toRegionId)) return 0;
    var map = G.mapData || G.map;
    var R = TM.MapRouteDays;
    if (!map || !R || typeof R.planRoute !== 'function') return 0;
    var fromRef = d.fromRegionId != null ? String(d.fromRegionId) : String(d.fromRegion || '').trim();
    var toRef = d.toRegionId != null ? String(d.toRegionId) : String(d.toRegion || '').trim();
    if (!fromRef || !toRef) return 0;
    var resolveId = function (ref) {
      var regs = Array.isArray(map.regions) ? map.regions : [];
      for (var i = 0; i < regs.length; i++) {
        var r = regs[i];
        if (!r) continue;
        if (String(r.id || '') === ref || String(r.name || '').trim() === ref) return String(r.id);
      }
      return ref;
    };
    var fromId = resolveId(fromRef), toId = resolveId(toRef);
    if (fromId === toId) return 0;
    var route;
    try { route = R.planRoute(map, fromId, toId, { mode: 'land' }); }
    catch (_e) { return 0; }
    if (!route || route.status !== 'reachable' || !(Number(route.km) > 0)) return 0;
    var kmPerDay = d.urgent ? ROUTE_KM_URGENT : ROUTE_KM_STANDARD;
    return Math.max(1, Math.ceil(Number(route.km) / kmPerDay));
  }

  // 推演结果写回未来排期/改判/撤销（总纲 5.5 节，时钟·时3）
  function applyInferenceDirectives(G, directives, opts) {
    G = _gm(G);
    opts = opts || {};
    var out = { ok: true, applied: [], rejected: [] };
    if (!G || !Array.isArray(directives) || !directives.length) return out;
    ensure(G);
    var curDay = _nowDay(G);
    var horizon = isFinite(Number(opts.maxHorizonDays)) && Number(opts.maxHorizonDays) > 0
      ? Math.floor(Number(opts.maxHorizonDays))
      : MAX_HORIZON_DAYS;
    var infSeq = Number(opts.inferenceSeq) || (G.clock ? Number(G.clock.inferenceSeq) || 0 : 0);

    for (var i = 0; i < directives.length; i++) {
      var d = directives[i];
      if (!d || typeof d !== 'object') {
        out.rejected.push({ index: i, reason: '排期指令格式无效' });
        continue;
      }
      var act = String(d.action || 'schedule').toLowerCase().trim();
      if (act === 'cancel') {
        var cRes = cancel(G, d.id, d.reason || '推演改判撤销');
        if (cRes.ok) out.applied.push({ index: i, action: 'cancel', id: d.id });
        else out.rejected.push({ index: i, action: 'cancel', id: d.id || '', reason: cRes.reason === 'not-pending' ? '条目已兑现或不存在，不可撤销' : cRes.reason });
        continue;
      }
      var targetDay = isFinite(Number(d.day)) ? Math.floor(Number(d.day))
        : (isFinite(Number(d.afterDays)) ? curDay + Math.max(0, Math.ceil(Number(d.afterDays))) : NaN);
      var routeMin = _resolveRouteMinDays(G, d);
      var minTravel = Math.max(Number(d.minTravelDays) || 0, routeMin);

      if (act === 'reschedule' || act === 'update') {
        if (isFinite(targetDay) && targetDay > curDay + horizon) {
          out.rejected.push({ index: i, action: 'reschedule', id: d.id || '', reason: '改判日期超出排演期上限（至多 ' + horizon + ' 日），留待下次推演' });
          continue;
        }
        var patch = { minTravelDays: minTravel > 0 ? minTravel : undefined };
        if (isFinite(targetDay)) patch.day = targetDay;
        if (d.title !== undefined) patch.title = d.title;
        if (d.summary !== undefined) patch.summary = d.summary;
        if (Array.isArray(d.basis)) patch.basis = d.basis;
        if (d.payload !== undefined) patch.payload = d.payload;
        if (d.visibility !== undefined) patch.visibility = d.visibility;
        if (typeof d.autoPause === 'boolean') patch.autoPause = d.autoPause;
        var rRes = reschedule(G, d.id, patch);
        if (rRes.ok) out.applied.push({ index: i, action: 'reschedule', id: rRes.entry.id, day: rRes.entry.day });
        else out.rejected.push({ index: i, action: 'reschedule', id: d.id || '', reason: rRes.reason === 'not-pending' ? '条目已兑现或不存在，不可改判' : rRes.reason });
        continue;
      }

      if (act !== 'schedule' && act !== 'add') {
        out.rejected.push({ index: i, action: act, reason: '未知排期动作：' + act });
        continue;
      }
      if (!isFinite(targetDay)) {
        out.rejected.push({ index: i, action: 'schedule', title: d.title || '', reason: '缺少目标日期（day 或 afterDays）' });
        continue;
      }
      var effDay = targetDay;
      if (minTravel > 0 && effDay < curDay + minTravel) effDay = curDay + minTravel;
      if (effDay > curDay + horizon) {
        out.rejected.push({ index: i, action: 'schedule', title: d.title || '', day: effDay, reason: '超出排演期上限（至多 ' + horizon + ' 日），留待下次推演' });
        continue;
      }
      var sRes = schedule(G, {
        id: d.id,
        day: effDay,
        minTravelDays: minTravel,
        kind: d.kind || 'due',
        title: d.title || d.summary || '推演排期',
        summary: d.summary || d.title || '',
        basis: Array.isArray(d.basis) ? d.basis : [],
        payload: d.payload != null ? d.payload : null,
        source: Object.assign({ inferenceSeq: infSeq }, d.source && typeof d.source === 'object' ? d.source : {}),
        visibility: d.visibility,
        autoPause: d.autoPause
      });
      if (sRes.ok) out.applied.push({ index: i, action: 'schedule', id: sRes.id, day: sRes.entry.day, title: sRes.entry.title });
      else out.rejected.push({ index: i, action: 'schedule', title: d.title || '', reason: sRes.reason || '排期失败' });
    }

    if (out.rejected.length && opts.recordUnapplied !== false && typeof global.recordUnappliedChange === 'function') {
      for (var ri = 0; ri < out.rejected.length; ri++) {
        try {
          global.recordUnappliedChange('timeline_schedules', out.rejected[ri], out.rejected[ri].reason, 'timeline');
        } catch (_ruErr) { /* 回执记账异常不阻断排期结果返回 */ }
      }
    }
    return out;
  }

  TM.Timeline = {
    version: VERSION,
    MAX_HORIZON_DAYS: MAX_HORIZON_DAYS,
    ensure: ensure,
    schedule: schedule,
    publicCorruptionSource: publicCorruptionSource,
    caseReviewView: caseReviewView,
    PlayerCaseReview: PlayerCaseReview,
    openCaseReviewView: openCaseReviewView,
    playerCaseRulingFacts: playerCaseRulingFacts,
    prepareCaseReviewRetirement: prepareCaseReviewRetirement,
    finishCaseReviewRetirement: finishCaseReviewRetirement,
    dueCaseReviewView: dueCaseReviewView,
    acknowledgeCaseReviews: acknowledgeCaseReviews,
    caseReviewReadsRetained: caseReviewReadsRetained,
    configuredDayReview: configuredDayReview,
    acknowledgeConfiguredDayReview: acknowledgeConfiguredDayReview,
    configuredDayReviewRetained: configuredDayReviewRetained,
    configuredDayReviewArchiveOrigin: configuredDayReviewArchiveOrigin,
    configuredDayReviewMemory: configuredDayReviewMemory,
    configuredDayRulingAnnalCandidate:configuredDayRulingAnnalCandidate,
    stageConfiguredDayRulingAnnal:stageConfiguredDayRulingAnnal,
    configuredDayRulingAnnalRetained:configuredDayRulingAnnalRetained,
    readConfiguredDayRulingAnnals:readConfiguredDayRulingAnnals,
    settleCaseReviewInterval: settleCaseReviewInterval,
    caseReviewArrivalsRetained: caseReviewArrivalsRetained,
    readPublicCaseReview: readPublicCaseReview,
    readPublicCaseFollowUp: readPublicCaseFollowUp,
    scheduleCaseReview: scheduleCaseReview,
    reschedule: reschedule,
    cancel: cancel,
    checkBasis: checkBasis,
    advanceToDay: advanceToDay,
    applyInferenceDirectives: applyInferenceDirectives,
    registerHandler: registerHandler,
    unregisterHandler: unregisterHandler,
    listPending: listPending,
    listPendingReview: listPendingReview,
    blocksConfiguredDayReview: blocksConfiguredDayReview,
    consumePendingReview: consumePendingReview,
    stats: stats,
    promptText: promptText
  };
})(typeof window !== 'undefined' ? window : globalThis);
