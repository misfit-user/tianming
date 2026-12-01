// @ts-check
// ============================================================
// tm-world-identity.js — campaign / timeline identity
//
// campaignId identifies one playthrough family. timelineId identifies one
// concrete branch inside that family. Loading a saved snapshot hydrates its
// parent branch first, then forks before gameplay is enabled.
// ============================================================

(function(global) {
  'use strict';

  function _validId(value, prefix) {
    value = typeof value === 'string' ? value.trim() : '';
    return value.length >= prefix.length + 8 && value.length <= 128 && value.indexOf(prefix) === 0
      && /^[A-Za-z0-9_-]+$/.test(value);
  }

  function _newId(prefix) {
    try {
      if (global.crypto && typeof global.crypto.randomUUID === 'function') {
        return prefix + global.crypto.randomUUID().replace(/-/g, '_');
      }
    } catch (_) {}
    return prefix + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 14)
      + '_' + Math.random().toString(36).slice(2, 10);
  }

  function newTimelineId() {
    return _newId('tml_');
  }

  // v8 以前的存档、编年 checkpoint 与时间快照只有 campaignId。升级时必须
  // 将它们稳定地汇入同一条 legacy 时间线；若每次读档随机补 timelineId，
  // 物理上仍在 IndexedDB 的旧记录会永远无法重新关联。
  function legacyTimelineId(campaignId) {
    var source = String(campaignId || '').trim();
    var hash = 2166136261;
    for (var i = 0; i < source.length; i++) {
      hash ^= source.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    var tail = source.replace(/[^A-Za-z0-9_-]/g, '_').slice(-40) || 'campaign';
    return 'tml_legacy_' + (hash >>> 0).toString(16).padStart(8, '0') + '_' + tail;
  }

  function ensureTimelineId(gm) {
    if (!gm || typeof gm !== 'object') return '';
    var id = gm._timelineId;
    if (!_validId(id, 'tml_')) {
      id = gm._campaignId ? legacyTimelineId(gm._campaignId) : newTimelineId();
    }
    gm._timelineId = id;
    return id;
  }

  function forkTimeline(gm, reason) {
    if (!gm || typeof gm !== 'object') return '';
    var parent = ensureTimelineId(gm);
    var next = newTimelineId();
    gm._parentTimelineId = parent;
    gm._timelineId = next;
    gm._forkTurn = Number.isSafeInteger(Number(gm.turn)) ? Number(gm.turn) : 0;
    gm._timelineForkReason = String(reason || 'load').slice(0, 80);
    return next;
  }

  // ── 存档的写入版本（2026-12-01）────────────────────────────────────
  // 每次存档在 GM._saveWriter 记三样：最近写它的游戏版本 last、写过它的最高版本 max、
  // 比 max 旧的版本推演过哪几回合 olderRuns。读档时只据此提示，从不因为版本拦档：
  //   · 本机比存档旧：照常读、照常玩，提示一次「新版加入的内容在本机不会推演」，本机推演的回合记进存档；
  //   · 存档在旧版上推演过、回到不旧于它的本机：提示一次是哪几回合；
  //   · 本机比存档旧、又读不出来：报错改成「此卷出自较新的版本，请先更新」，原来的原因附在后面。
  // 本机版本取正在运行的 web 的 <meta name="tm-version">（热更换包时随之更新）。
  // 这里出任何错都只记诊断、不往外抛：存读档本身不能因为它失败。
  var SAVE_WRITER_RUN_CAP = 20;
  // 本机比存档旧时，这一局从哪回合起由本机推演：GM → { version, fromTurn }。
  // 用 WeakMap 按对象认局，换局后旧 GM 照常被回收。
  var _olderRuns = typeof WeakMap === 'function' ? new WeakMap() : null;

  function _olderRunOf(gm) {
    return gm && typeof gm === 'object' && _olderRuns ? _olderRuns.get(gm) || null : null;
  }

  function _startOlderRun(gm, version, fromTurn) {
    if (gm && typeof gm === 'object' && _olderRuns) _olderRuns.set(gm, { version: version, fromTurn: fromTurn });
    return _olderRunOf(gm);
  }

  // 同一局在这次运行里只提示一次：重推本回合、读自动存档都会再读一遍同一局，不必每次都弹
  var _noticed = typeof Set === 'function' ? new Set() : null;

  function _firstNotice(kind, check, gm) {
    var key = kind + '|' + String((gm && gm._campaignId) || '') + '|' + check.record.max;
    if (!_noticed) return true;
    if (_noticed.has(key)) return false;
    _noticed.add(key);
    return true;
  }

  function _captureSaveWriterError(error, where) {
    try {
      if (global.TM && global.TM.errors && typeof global.TM.errors.captureSilent === 'function') {
        global.TM.errors.captureSilent(error, 'save-writer·' + where);
      } else if (global.console && typeof global.console.warn === 'function') {
        global.console.warn('[save-writer] ' + where, error);
      }
    } catch (_reportError) { /* 诊断上报本身坏了也不能拖垮存读档 */ }
  }

  function _parseAppVersion(value) {
    var m = /^\s*(\d+(?:\.\d+){0,5})/.exec(String(value == null ? '' : value));
    return m ? m[1].split('.').map(Number) : null;
  }

  // 1 / 0 / -1；任一方认不出时返回 null（认不出就不比，不提示）
  function compareAppVersions(a, b) {
    var x = _parseAppVersion(a), y = _parseAppVersion(b);
    if (!x || !y) return null;
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  function _cleanVersion(value) {
    var v = typeof value === 'string' ? value.trim().slice(0, 32) : '';
    return _parseAppVersion(v) ? v : '';
  }

  function runningAppVersion() {
    try {
      var doc = global.document;
      var meta = doc && typeof doc.querySelector === 'function' ? doc.querySelector('meta[name="tm-version"]') : null;
      if (!meta) return '';
      return _cleanVersion(meta.content || (typeof meta.getAttribute === 'function' ? meta.getAttribute('content') : ''));
    } catch (error) {
      _captureSaveWriterError(error, 'running-version');
      return '';
    }
  }

  function _turnOf(gm) {
    var t = gm ? Number(gm.turn) : NaN;
    return Number.isSafeInteger(t) && t >= 0 ? t : 0;
  }

  function _copyRun(run) {
    return { version: run.version, fromTurn: run.fromTurn, toTurn: run.toTurn, seen: run.seen === true };
  }

  // 读 GM 上的记录；形状不对的条目丢掉，旧档没有记录时返回 null
  function readSaveWriter(gm) {
    var raw = gm && typeof gm === 'object' ? gm._saveWriter : null;
    if (!raw || typeof raw !== 'object') return null;
    var max = _cleanVersion(raw.max);
    if (!max) return null;
    var olderRuns = [];
    (Array.isArray(raw.olderRuns) ? raw.olderRuns : []).forEach(function(run) {
      if (!run || typeof run !== 'object') return;
      var version = _cleanVersion(run.version);
      var from = Number(run.fromTurn), to = Number(run.toTurn);
      if (!version || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) return;
      olderRuns.push({ version: version, fromTurn: Math.min(from, to), toTurn: Math.max(from, to), seen: run.seen === true });
    });
    return { last: _cleanVersion(raw.last) || max, max: max, olderRuns: olderRuns.slice(-SAVE_WRITER_RUN_CAP) };
  }

  // 存档时调：只写快照 snapshotGM，不动正在玩的 sourceGM
  function stampSaveWriter(snapshotGM, sourceGM) {
    try {
      if (!snapshotGM || typeof snapshotGM !== 'object') return null;
      var prev = readSaveWriter(sourceGM);
      var client = runningAppVersion();
      if (!client) {
        // 不知道本机版本就不编造，原样带上已有的记录
        if (prev) snapshotGM._saveWriter = { last: prev.last, max: prev.max, olderRuns: prev.olderRuns.map(_copyRun) };
        else delete snapshotGM._saveWriter;
        return snapshotGM._saveWriter || null;
      }
      var max = prev && compareAppVersions(prev.max, client) > 0 ? prev.max : client;
      var clientIsOlder = compareAppVersions(client, max) < 0;
      var runs = prev ? prev.olderRuns.map(_copyRun) : [];
      if (clientIsOlder) {
        // 一般读档时就已开始记；不经读档换进来的世界（如回溯快照）从此刻起记
        var now = _turnOf(sourceGM);
        var run = _olderRunOf(sourceGM) || _startOlderRun(sourceGM, client, now);
        var from = run ? run.fromTurn : now;
        runs.push({ version: client, fromTurn: Math.min(from, now), toTurn: Math.max(from, now), seen: false });
      } else {
        // 不旧于 max 的本机写过：之前那些旧版回合都已告知过玩家
        runs.forEach(function(run) { run.seen = true; });
      }
      snapshotGM._saveWriter = { last: client, max: max, olderRuns: runs.slice(-SAVE_WRITER_RUN_CAP) };
      return snapshotGM._saveWriter;
    } catch (error) {
      _captureSaveWriterError(error, 'stamp');
      return null;
    }
  }

  function _gmOfSaveData(data) {
    if (!data || typeof data !== 'object' || !data.gameState || typeof data.gameState !== 'object') return null;
    // 格式 B：{ gameState: { GM, P } }；格式 A：P 外壳，gameState 即 GM
    return data.gameState.GM && typeof data.gameState.GM === 'object' ? data.gameState.GM : data.gameState;
  }

  // 读档前调：看存档出自哪个版本，与本机比
  function inspectSaveWriter(data) {
    var out = { client: '', record: null, newer: false, returned: null };
    try {
      out.client = runningAppVersion();
      out.record = readSaveWriter(_gmOfSaveData(data));
      if (!out.record || !out.client) return out;
      var cmp = compareAppVersions(out.record.max, out.client);
      if (cmp === null) return out;
      if (cmp > 0) {
        out.newer = true;
        return out;
      }
      var unseen = out.record.olderRuns.filter(function(run) { return !run.seen; });
      if (unseen.length) out.returned = unseen;
    } catch (error) {
      _captureSaveWriterError(error, 'inspect');
    }
    return out;
  }

  function _notify(kind, title, detail) {
    var ns = global.NotificationSystem;
    var text = detail ? title + '：' + detail : title;
    try {
      if (kind === 'urgent' && ns && typeof ns.urgent === 'function') ns.urgent(title, detail);
      else if (ns && typeof ns.persist === 'function') ns.persist(text);
      else if (typeof global.toast === 'function') global.toast(text);
    } catch (error) {
      _captureSaveWriterError(error, 'notice');
    }
  }

  function _runsText(runs) {
    return runs.map(function(run) {
      var span = run.fromTurn === run.toTurn ? '第 ' + run.fromTurn + ' 回合' : '第 ' + run.fromTurn + '–' + run.toTurn + ' 回合';
      return span + '（' + run.version + '）';
    }).join('、');
  }

  // 读档成功后调：liveGM 是读进来、正在玩的世界。提示文字避开「失败」一类字眼——新前端读档时据此判断读档出错
  function acceptSaveWriter(check, liveGM) {
    try {
      if (!check || !check.record || !check.client) return;
      if (check.newer) {
        _startOlderRun(liveGM, check.client, _turnOf(liveGM));
        if (_firstNotice('newer', check, liveGM)) {
          _notify('urgent', '此卷出自较新的版本',
            '存档版本 ' + check.record.max + '，本机版本 ' + check.client + '。可以接着玩，但新版加入的内容在本机不会推演，'
            + '结果可能与新版有出入；建议更新后再玩。本机推演的回合会记在存档里。');
        }
      } else if (check.returned && check.returned.length && _firstNotice('returned', check, liveGM)) {
        _notify('persist', '此卷' + _runsText(check.returned) + '是在旧版本上推演的，那几回合里新版加入的内容没有跟着推演。');
      }
    } catch (error) {
      _captureSaveWriterError(error, 'accept');
    }
  }

  // 读档出错后调：存档出自比本机新的版本时，把原因说成「请先更新」，原错误信息附在后面
  function explainNewerSaveFailure(error, check) {
    if (!error || typeof error !== 'object' || !check || !check.newer || !check.record || error._tmSaveFromNewerVersion) return error;
    try {
      var original = String(error.message || '');
      error._tmSaveFromNewerVersion = { saveVersion: check.record.max, clientVersion: check.client };
      error.message = '此卷出自较新的版本 ' + check.record.max + '（本机 ' + check.client + '），本机读不出来，请先更新游戏再读'
        + (original ? '。原因：' + original : '');
    } catch (explainError) {
      _captureSaveWriterError(explainError, 'explain');
    }
    return error;
  }

  global.TMWorldIdentity = {
    newTimelineId: newTimelineId,
    legacyTimelineId: legacyTimelineId,
    ensureTimelineId: ensureTimelineId,
    forkTimeline: forkTimeline,
    isValidTimelineId: function(value) { return _validId(value, 'tml_'); },
    compareAppVersions: compareAppVersions,
    runningAppVersion: runningAppVersion,
    saveWriter: {
      read: readSaveWriter,
      stamp: stampSaveWriter,
      inspect: inspectSaveWriter,
      accept: acceptSaveWriter,
      explainFailure: explainNewerSaveFailure
    }
  };
  global._tmNewTimelineId = newTimelineId;
  global._tmLegacyTimelineId = legacyTimelineId;
  global._tmEnsureTimelineId = ensureTimelineId;
  global._tmForkTimeline = forkTimeline;
})(typeof window !== 'undefined' ? window : this);
