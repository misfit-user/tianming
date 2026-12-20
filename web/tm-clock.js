/* tm-clock.js — 即时时钟与统一月结执行器（时钟 · 时 1，2026-12-05）
 *
 * 设计口径（同志 12-05 拍板）：
 *  - 全游戏统一一、二、三三档时速（停 / 一速 2.0s·日 / 二速 0.8s·日 / 三速 0.25s·日），三剧本同速无差异；
 *  - 废除剧本步长（daysPerTurn）残余：启用时钟后，全游戏统一每走满 30 日执行一次月结（月结固定按 30 日口径，无密钥也可运行）；
 *  - 日拍（stepDay）：累计日序 +1、同步历日、逐块行军、人物赶路/任期/科举倒计时、NPC 日常往来、精力按日平滑回复、自动暂停判定；
 *  - 月结（runMonthlySettlement）：原子快照→节首（征税/固定支出/军源/区划汇总）→节尾（_endTurn_updateSystems，跳过日拍已走的 regionMarch）→失败完整回滚停钟；
 *  - 推演（AI）：由玩家在任意一天随时按键，跳过已跑的月结与日拍，只按自上次推演以来实际经过的天数进行 AI 演绎。
 */
(function (global) {
  'use strict';

  var TM = global.TM = global.TM || {};
  var MONTHLY_DAYS = 30;
  var REMINDER_DAYS = 90;
  var MAX_INTERVAL_DAYS = 180;
  var MONTHLY_MODES = Object.freeze({ pause: 1, continue: 1, auto_infer: 1 });
  var SPEED_MS = Object.freeze({ 0: 0, 1: 2000, 2: 800, 3: 250 });
  var AUTO_PAUSE_KEYS = Object.freeze(['battle', 'interaction', 'monthly', 'modal', 'deadline', 'invalidated']);
  var DEFAULT_AUTO_PAUSE = Object.freeze({ battle: true, interaction: true, monthly: true, modal: true, deadline: true, invalidated: true });

  // 运行态控制（不写进存档，读档一律从暂停态 0 起步）
  var _speed = 0;
  var _lastNonZeroSpeed = 1;
  var _timer = null;
  var _tickBusy = false;
  var _monthlyBusy = false;
  var _lastPauseReason = null;
  var _modalLocks = Object.create(null);
  var _speedBeforeModal = 0;
  var _listeners = Object.create(null);
  var _inferenceWindows = new WeakMap(), _recentRollovers = new WeakMap(), _rolloverTickets = new WeakMap();

  function _gm(G) { return G || global.GM || null; }
  // A contradictory legacy/imported record is not a request to switch an enabled clock.
  function _traditional(G) { return G?._tmTurnTiming === 'traditional' && G.clock?.enabled !== true; }
  function _loadGen() { return (typeof global._tmLoadGen === 'number') ? global._tmLoadGen : 0; }
  function _nowDay(G) {
    if (TM.SimTime && typeof TM.SimTime.now === 'function') return TM.SimTime.now(G);
    if (typeof global.getCurrentGameDay === 'function') return Number(global.getCurrentGameDay()) || 0;
    return Math.max(0, (Number(G && G.turn) || 1) - 1) * MONTHLY_DAYS;
  }

  function _readPrefAutoPause() {
    var conf = global.P && global.P.conf && global.P.conf.clockAutoPause;
    var out = {};
    for (var i = 0; i < AUTO_PAUSE_KEYS.length; i++) {
      var k = AUTO_PAUSE_KEYS[i];
      out[k] = (conf && typeof conf === 'object' && typeof conf[k] === 'boolean') ? conf[k] : DEFAULT_AUTO_PAUSE[k];
    }
    return out;
  }

  function _readPrefMonthlyMode(ap) {
    var m = global.P && global.P.conf && global.P.conf.clockMonthlyMode;
    if (m && MONTHLY_MODES[String(m)]) return String(m);
    return (ap && ap.monthly === false) ? 'continue' : 'pause';
  }

  function hasInferenceKey() {
    if (TM.RefereeRehearsalStorage?.name) return false;
    var api = global.P && global.P.api;
    if (api && typeof api === 'object') {
      if (String(api.key || api.apiKey || '').trim() && String(api.url || api.endpoint || api.baseUrl || '').trim()) return true;
      if (String(api.key || api.apiKey || '').trim()) return true;
    }
    try {
      if (global.localStorage && typeof global.localStorage.getItem === 'function') {
        var raw = global.localStorage.getItem('tm_api_primary') || global.localStorage.getItem('tm_api');
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && String(parsed.key || parsed.apiKey || '').trim()) return true;
        }
      }
    } catch (_lsErr) { /* 无 localStorage 时按未配密钥处理 */ }
    return false;
  }

  function _emit(eventName, payload) {
    var list = _listeners[eventName];
    if (Array.isArray(list)) {
      for (var i = 0; i < list.length; i++) {
        try { list[i](payload); }
        catch (err) { /* 单个监听器异常不阻断时钟事件分发 */ if (global.console && console.warn) console.warn('[TM.Clock:' + eventName + ']', err); }
      }
    }
    if (global.GameEventBus && typeof global.GameEventBus.emit === 'function') {
      try { global.GameEventBus.emit(eventName, payload); }
      catch (_busErr) { /* 总线通知失败不阻断时钟主流程 */ }
    }
  }

  function on(eventName, fn) {
    if (!eventName || typeof fn !== 'function') return function () {};
    if (!_listeners[eventName]) _listeners[eventName] = [];
    _listeners[eventName].push(fn);
    return function () { off(eventName, fn); };
  }

  function off(eventName, fn) {
    var list = _listeners[eventName];
    if (!Array.isArray(list)) return;
    var idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  }

  function ensure(G) {
    G = _gm(G);
    if (!G) return null;
    if (TM.SimTime && typeof TM.SimTime.ensure === 'function') TM.SimTime.ensure(G);
    if (TM.Timeline && typeof TM.Timeline.ensure === 'function') TM.Timeline.ensure(G);
    var day = _nowDay(G);
    if (!G.clock || typeof G.clock !== 'object') {
      G.clock = { // arch-ok TM.Clock owns GM.clock persisted state
        version: 1,
        enabled: false,
        monthlyDays: MONTHLY_DAYS,
        lastMonthlyDay: day,
        monthlySeq: 0,
        lastInferenceDay: day,
        inferenceSeq: 0,
        totalDaysWalked: 0,
        energyFrac: 0,
        monthlyMode: _readPrefMonthlyMode(_readPrefAutoPause()),
        remindedSeq: -1,
        maxWarnedSeq: -1,
        autoPause: _readPrefAutoPause()
      };
    } else {
      var c = G.clock;
      if (c.version !== 1) c.version = 1; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.enabled !== 'boolean') c.enabled = false; // arch-ok TM.Clock normalizes GM.clock schema
      if (!(Number(c.monthlyDays) > 0)) c.monthlyDays = MONTHLY_DAYS; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.lastMonthlyDay !== 'number' || !isFinite(c.lastMonthlyDay)) c.lastMonthlyDay = day; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.monthlySeq !== 'number' || !isFinite(c.monthlySeq)) c.monthlySeq = 0; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.lastInferenceDay !== 'number' || !isFinite(c.lastInferenceDay)) c.lastInferenceDay = day; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.inferenceSeq !== 'number' || !isFinite(c.inferenceSeq)) c.inferenceSeq = 0; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.totalDaysWalked !== 'number' || !isFinite(c.totalDaysWalked)) c.totalDaysWalked = 0; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.energyFrac !== 'number' || !isFinite(c.energyFrac)) c.energyFrac = 0; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.remindedSeq !== 'number' || !isFinite(c.remindedSeq)) c.remindedSeq = -1; // arch-ok TM.Clock normalizes GM.clock schema
      if (typeof c.maxWarnedSeq !== 'number' || !isFinite(c.maxWarnedSeq)) c.maxWarnedSeq = -1; // arch-ok TM.Clock normalizes GM.clock schema
      if (!c.autoPause || typeof c.autoPause !== 'object') {
        c.autoPause = _readPrefAutoPause(); // arch-ok TM.Clock normalizes GM.clock schema
      } else {
        var def = _readPrefAutoPause();
        AUTO_PAUSE_KEYS.forEach(function (k) {
          if (typeof c.autoPause[k] !== 'boolean') c.autoPause[k] = def[k]; // arch-ok TM.Clock normalizes GM.clock schema
        });
      }
      if (!c.monthlyMode || !MONTHLY_MODES[String(c.monthlyMode)]) {
        c.monthlyMode = _readPrefMonthlyMode(c.autoPause); // arch-ok TM.Clock normalizes GM.clock monthlyMode
      }
    }
    return G.clock;
  }

  function enable(G, opts) {
    if (_gm(G) === global.GM && TM.Referee?.Rehearsal?.partition?.()) return getState(G);
    G = _gm(G);
    if (!G) return null;
    if (_traditional(G)) return getState(G);
    var c = ensure(G);
    var day = _nowDay(G);
    if (!c.enabled) {
      c.enabled = true; // arch-ok TM.Clock owns GM.clock.enabled
      c.monthlyDays = MONTHLY_DAYS; // arch-ok TM.Clock locks uniform 30-day monthly cycle
      if (opts && opts.resetCycle) {
        c.lastMonthlyDay = day; // arch-ok TM.Clock aligns monthly cycle start
        c.lastInferenceDay = day; // arch-ok TM.Clock aligns inference start
      }
      if (TM.SimTime && TM.SimTime.ensure) {
        var st = TM.SimTime.ensure(G);
        if (typeof st.cycleStartDay !== 'number' || !isFinite(st.cycleStartDay)) st.cycleStartDay = c.lastMonthlyDay;
      }
    }
    if (opts && opts.autoPause && typeof opts.autoPause === 'object') {
      setAutoPause(opts.autoPause, G);
    }
    if (opts && opts.monthlyMode && MONTHLY_MODES[String(opts.monthlyMode)]) {
      setMonthlyMode(opts.monthlyMode, G);
    }
    _emit('clock:state', getState(G));
    return c;
  }

  function disable(G) {
    G = _gm(G);
    if(nativeMonthPending(G))return getState(G);
    stopTimer();
    _speed = 0;
    _speedBeforeModal = 0;
    _modalLocks = Object.create(null);
    if (G && G.clock) G.clock.enabled = false; // arch-ok TM.Clock owns GM.clock.enabled
    _emit('clock:state', getState(G));
  }

  function getAutoPause(G) {
    G = _gm(G);
    var c = G ? ensure(G) : null;
    var src = c ? c.autoPause : _readPrefAutoPause();
    var out = {};
    for (var i = 0; i < AUTO_PAUSE_KEYS.length; i++) {
      var k = AUTO_PAUSE_KEYS[i];
      out[k] = !!src[k];
    }
    return out;
  }

  function setAutoPause(patch, G) {
    if (!patch || typeof patch !== 'object') return getAutoPause(G);
    G = _gm(G);
    if (G) {
      var c = ensure(G);
      AUTO_PAUSE_KEYS.forEach(function (k) {
        if (typeof patch[k] === 'boolean') c.autoPause[k] = patch[k]; // arch-ok TM.Clock owns GM.clock.autoPause
      });
      if (typeof patch.monthly === 'boolean') {
        if (!patch.monthly) c.monthlyMode = 'continue'; // arch-ok TM.Clock syncs monthlyMode with autoPause.monthly
        else if (c.monthlyMode === 'continue') c.monthlyMode = 'pause'; // arch-ok TM.Clock syncs monthlyMode with autoPause.monthly
      }
    }
    var next = getAutoPause(G);
    _emit('clock:state', getState(G));
    return next;
  }

  function getMonthlyMode(G) {
    G = _gm(G);
    var c = G ? ensure(G) : null;
    if (c && c.monthlyMode && MONTHLY_MODES[String(c.monthlyMode)]) return String(c.monthlyMode);
    return _readPrefMonthlyMode(_readPrefAutoPause());
  }

  function setMonthlyMode(mode, G) {
    var m = String(mode || '').trim();
    if (!MONTHLY_MODES[m]) return getMonthlyMode(G);
    G = _gm(G);
    if (G) {
      var c = ensure(G);
      c.monthlyMode = m; // arch-ok TM.Clock owns GM.clock.monthlyMode
      c.autoPause.monthly = (m !== 'continue'); // arch-ok TM.Clock syncs autoPause.monthly with monthlyMode
    }
    _emit('clock:state', getState(G));
    return m;
  }

  // 总纲 5.7：推演大小跟着时段走，估算距上次日数、待办回案、调用规模
  function estimateInferenceScale(G) {
    G = _gm(G);
    var c = G ? ensure(G) : null;
    var day = G ? _nowDay(G) : 0;
    var elapsed = c ? Math.max(0, day - c.lastInferenceDay) : 0;
    var tl = (TM.Timeline && typeof TM.Timeline.stats === 'function' && G)
      ? TM.Timeline.stats(G)
      : { pending: 0, pendingPublic: 0, pendingReview: 0 };
    var marches = (G && Array.isArray(G.marchOrders))
      ? G.marchOrders.filter(function (o) { return o && o.status === 'marching'; }).length
      : 0;
    var depth = String((global.P && global.P.conf && global.P.conf.aiCallDepth) || 'full');
    var fullCalls = depth === 'lite' ? 10 : depth === 'standard' ? 14 : 18;
    var scale, label, estCalls;
    if (elapsed <= 5 && tl.pendingReview === 0) {
      scale = 'light';
      label = '轻推';
      estCalls = Math.min(4, fullCalls);
    } else if (elapsed < 21 && tl.pendingReview <= 2) {
      scale = 'medium';
      label = '中推';
      estCalls = Math.max(4, Math.round(fullCalls * 0.6));
    } else {
      scale = 'full';
      label = '全推';
      estCalls = fullCalls;
    }
    return {
      elapsedDays: elapsed,
      monthlySinceInference: Math.floor(elapsed / MONTHLY_DAYS),
      pendingReviews: tl.pendingReview || 0,
      pendingTimeline: tl.pending || 0,
      activeMarches: marches,
      scale: scale,
      label: label,
      estCalls: estCalls
    };
  }

  function _hasModalLocks() {
    for (var k in _modalLocks) {
      if (Object.prototype.hasOwnProperty.call(_modalLocks, k) && _modalLocks[k]) return true;
    }
    return false;
  }

  function stopTimer() {
    if (_timer != null) {
      clearTimeout(_timer);
      _timer = null;
    }
  }

  function getState(G) {
    G = _gm(G);
    var c = G ? ensure(G) : null;
    var day = G ? _nowDay(G) : 0;
    var monthlyDays = c ? c.monthlyDays : MONTHLY_DAYS;
    var sinceMonthly = c ? Math.max(0, day - c.lastMonthlyDay) : 0;
    var sinceInference = c ? Math.max(0, day - c.lastInferenceDay) : 0;
    var tlStats = (TM.Timeline && typeof TM.Timeline.stats === 'function' && G)
      ? TM.Timeline.stats(G)
      : { pending: 0, pendingPublic: 0, pendingReview: 0, history: 0 };
    return {
      enabled: !!(c && c.enabled),
      traditional: _traditional(G),
      speed: _traditional(G) ? 0 : _speed,
      paused: _traditional(G) || _speed === 0,
      busy: _tickBusy || _monthlyBusy || !!(G && (G.busy || G._endTurnBusy)),
      settling: _monthlyBusy,
      modalSuspended: _hasModalLocks(),
      day: day,
      turn: G ? (Number(G.turn) || 1) : 1,
      monthlyDays: monthlyDays,
      daysSinceMonthly: sinceMonthly,
      daysUntilMonthly: Math.max(0, monthlyDays - sinceMonthly),
      monthlySeq: c ? c.monthlySeq : 0,
      daysSinceInference: sinceInference,
      inferenceSeq: c ? c.inferenceSeq : 0,
      totalDaysWalked: c ? c.totalDaysWalked : 0,
      timelinePending: tlStats.pending,
      timelinePendingPublic: tlStats.pendingPublic,
      timelineReview: tlStats.pendingReview,
      monthlyMode: getMonthlyMode(G),
      inferenceScale: estimateInferenceScale(G),
      maxIntervalReached: sinceInference >= MAX_INTERVAL_DAYS,
      autoPause: getAutoPause(G),
      monthlyRetryPending: nativeMonthPending(G),
      lastPauseReason: _lastPauseReason
    };
  }

  function _scheduleNext(expectedGen, expectedGM) {
    stopTimer();
    if (_speed <= 0 || _hasModalLocks()) return;
    var delay = SPEED_MS[_speed] || 1000;
    _timer = setTimeout(function () {
      _timer = null;
      var curG = _gm();
      if (_speed <= 0 || _hasModalLocks() || !curG || curG !== expectedGM || _loadGen() !== expectedGen) {
        if (curG !== expectedGM || _loadGen() !== expectedGen) {
          _speed = 0;
          _emit('clock:state', getState(curG));
        }
        return;
      }
      if (curG.busy || curG._endTurnBusy || _tickBusy || _monthlyBusy) {
        _scheduleNext(expectedGen, expectedGM);
        return;
      }
      stepDay(curG, { fromTimer: true }).then(function (res) {
        if (!res || !res.ok) {
          pause(res && res.reason ? res.reason : 'step-error');
          return;
        }
        if (_speed > 0 && !_hasModalLocks() && _gm() === expectedGM && _loadGen() === expectedGen) {
          _scheduleNext(expectedGen, expectedGM);
        }
      }, function (err) {
        pause('error');
        _emit('clock:error', { phase: 'day', error: err });
      });
    }, delay);
  }

  function setSpeed(speed, reason) {
    if (_traditional(global.GM) || TM.Referee?.Rehearsal?.partition?.()) return getState(global.GM);
    var sp = Number(speed);
    if (sp !== 0 && sp !== 1 && sp !== 2 && sp !== 3) sp = 0;
    var G = _gm();
    if (sp > 0) {
      if (!G) return getState(null);
      ensure(G);
      if (!G.clock.enabled) enable(G);
      if (G.busy || G._endTurnBusy || _monthlyBusy) return getState(G);
      if (!nativeMonthPending(G) && TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.pendingPlayerChoice === 'function' && TM.NPC.Meetings.pendingPlayerChoice()) {
        _lastPauseReason = { kind: 'interaction', detail: 'pending-meeting' };
        _emit('clock:pause', { reason: _lastPauseReason, state: getState(G) });
        return getState(G);
      }
      var curSpan = Math.max(0, _nowDay(G) - G.clock.lastInferenceDay);
      if (!nativeMonthPending(G) && curSpan >= MAX_INTERVAL_DAYS && hasInferenceKey()) {
        _lastPauseReason = { kind: 'max-interval', detail: 'max-interval', daysSinceInference: curSpan };
        _emit('clock:pause', { reason: _lastPauseReason, state: getState(G) });
        return getState(G);
      }
      _lastNonZeroSpeed = sp;
      _lastPauseReason = null;
      if (_hasModalLocks()) {
        _speedBeforeModal = sp;
        return getState(G);
      }
    }
    var prev = _speed;
    _speed = sp;
    if (sp === 0) _speedBeforeModal = 0;
    stopTimer();
    if (sp === 0 && reason) {
      _lastPauseReason = typeof reason === 'string' ? { kind: reason, detail: reason } : reason;
    }
    if (sp > 0 && G) _scheduleNext(_loadGen(), G);
    var st = getState(G);
    if (prev !== sp) {
      _emit('clock:speed', { from: prev, to: sp, reason: _lastPauseReason, state: st });
      if (sp === 0 && reason) _emit('clock:pause', { reason: _lastPauseReason, state: st });
    }
    _emit('clock:state', st);
    return st;
  }

  function pause(reason) {
    return setSpeed(0, reason || 'manual');
  }

  function togglePause() {
    if (_speed > 0) return pause('manual');
    return setSpeed(_lastNonZeroSpeed || 1);
  }

  function suspendForModal(key) {
    var k = String(key || 'modal');
    var G = _gm();
    if (G && G.clock && !getAutoPause(G).modal) return false;
    var had = _hasModalLocks();
    _modalLocks[k] = true;
    if (!had && _speed > 0) {
      _speedBeforeModal = _speed;
      _speed = 0;
      stopTimer();
      _emit('clock:state', getState(G));
    }
    return true;
  }

  function resumeFromModal(key) {
    var k = String(key || 'modal');
    delete _modalLocks[k];
    var G = _gm();
    if (!_hasModalLocks() && _speedBeforeModal > 0) {
      var restore = _speedBeforeModal;
      _speedBeforeModal = 0;
      if (G && G.clock && G.clock.enabled && !G.busy && !G._endTurnBusy && !_monthlyBusy) {
        setSpeed(restore);
      }
    }
  }

  // ── 原子快照与回滚（专供无密钥月结：跳过 49MB 静态地图几何/底图，保留键序与 P.map 别名）──
  var STATIC_MAP_KEYS = {
    geometry: 1, polygon: 1, polygons: 1, rings: 1, coords: 1, coordinates: 1,
    path: 1, svgPath: 1, d: 1, points: 1, baseImage: 1, backgroundImage: 1,
    tiles: 1, elevationGrid: 1, heightmap: 1
  };
  var SKIP_GM_KEYS = { _indices: 1, _listeners: 1, _postTurnJobs: 1, _postTurnDetachedJobs: 1 };

  function _cloneVal(v) {
    if (v === null || v === undefined || typeof v !== 'object') return v;
    if (global.FiscalStatement && typeof global.FiscalStatement.fastClone === 'function') {
      try { return global.FiscalStatement.fastClone(v); } catch (_e) { /* 回退到深拷贝 */ }
    }
    if (typeof global.deepClone === 'function') {
      try { return global.deepClone(v); } catch (_e2) { /* 回退到 JSON 克隆 */ }
    }
    return JSON.parse(JSON.stringify(v));
  }

  function _captureMapDynamic(mapObj) {
    if (!mapObj || typeof mapObj !== 'object') return null;
    var top = {};
    var ks = Object.keys(mapObj);
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i];
      if (STATIC_MAP_KEYS[k] || k === 'regions' || k === 'items') continue;
      top[k] = _cloneVal(mapObj[k]);
    }
    var regSnaps = null;
    if (Array.isArray(mapObj.regions)) {
      regSnaps = new Array(mapObj.regions.length);
      for (var r = 0; r < mapObj.regions.length; r++) {
        var reg = mapObj.regions[r];
        if (!reg || typeof reg !== 'object') { regSnaps[r] = reg; continue; }
        var rs = {}, rks = Object.keys(reg);
        for (var j = 0; j < rks.length; j++) {
          var rk = rks[j];
          rs[rk] = STATIC_MAP_KEYS[rk] ? reg[rk] : _cloneVal(reg[rk]);
        }
        regSnaps[r] = { ref: reg, saved: rs };
      }
    }
    return { ref: mapObj, top: top, regions: regSnaps };
  }

  function _restoreMapDynamic(snap) {
    if (!snap || !snap.ref) return;
    var mapObj = snap.ref;
    var curKeys = Object.keys(mapObj);
    for (var i = 0; i < curKeys.length; i++) {
      var ck = curKeys[i];
      if (STATIC_MAP_KEYS[ck] || ck === 'regions' || ck === 'items') continue;
      if (!Object.prototype.hasOwnProperty.call(snap.top, ck)) delete mapObj[ck];
    }
    var tks = Object.keys(snap.top);
    for (var j = 0; j < tks.length; j++) mapObj[tks[j]] = snap.top[tks[j]];
    if (Array.isArray(snap.regions) && Array.isArray(mapObj.regions)) {
      mapObj.regions.length = snap.regions.length;
      for (var r = 0; r < snap.regions.length; r++) {
        var entry = snap.regions[r];
        if (!entry || !entry.ref) { mapObj.regions[r] = entry; continue; }
        var target = entry.ref, saved = entry.saved;
        var eKeys = Object.keys(target);
        for (var a = 0; a < eKeys.length; a++) {
          if (!Object.prototype.hasOwnProperty.call(saved, eKeys[a])) delete target[eKeys[a]];
        }
        var sKeys = Object.keys(saved);
        for (var b = 0; b < sKeys.length; b++) target[sKeys[b]] = saved[sKeys[b]];
        mapObj.regions[r] = target;
      }
    }
  }

  function _captureMonthlySnapshot(G) {
    var keys = Object.keys(G);
    var values = Object.create(null);
    var mapSnap = G.mapData ? _captureMapDynamic(G.mapData) : null;
    var mapSame = !!(G.map && G.map === G.mapData);
    var altMapSnap = (!mapSame && G.map) ? _captureMapDynamic(G.map) : null;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (SKIP_GM_KEYS[k]) continue;
      if (k === 'mapData' || k === 'map') {
        values[k] = G[k];
      } else {
        values[k] = _cloneVal(G[k]);
      }
    }
    return {
      keyOrder: keys,
      values: values,
      mapSnap: mapSnap,
      altMapSnap: altMapSnap
    };
  }

  function _restoreMonthlySnapshot(G, snap) {
    if (!G || !snap) return;
    if (snap.mapSnap) _restoreMapDynamic(snap.mapSnap);
    if (snap.altMapSnap) _restoreMapDynamic(snap.altMapSnap);
    var curKeys = Object.keys(G);
    for (var i = 0; i < curKeys.length; i++) {
      var ck = curKeys[i];
      if (SKIP_GM_KEYS[ck]) continue;
      delete G[ck]; // arch-ok TM.Clock atomic monthly rollback restores exact pre-settlement keys
    }
    for (var j = 0; j < snap.keyOrder.length; j++) {
      var k = snap.keyOrder[j];
      if (SKIP_GM_KEYS[k]) continue;
      G[k] = snap.values[k]; // arch-ok TM.Clock atomic monthly rollback restores pre-settlement snapshot
    }
    try {
      if (typeof global.buildIndices === 'function') global.buildIndices();
      else if (TM.Indices && typeof TM.Indices.invalidate === 'function') TM.Indices.invalidate(G, global.P);
    } catch (_idxErr) { /* 索引重建失败不掩盖原始月结错误 */ }
  }

  function _snapshotBlockedMap(G) {
    var out = Object.create(null);
    var list = (G && Array.isArray(G.marchOrders)) ? G.marchOrders : [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!o || o.status !== 'marching') continue;
      var k = String(o.armyId || o.armyName || i);
      out[k] = o.blocked ? String(o.blocked.armyId || o.blocked.regionId || '1') : '';
    }
    return out;
  }

  function _collectNewBlocked(G, prevMap) {
    var out = [];
    var list = (G && Array.isArray(G.marchOrders)) ? G.marchOrders : [];
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (!o || o.status !== 'marching' || !o.blocked) continue;
      var k = String(o.armyId || o.armyName || i);
      var cur = String(o.blocked.armyId || o.blocked.regionId || '1');
      if (prevMap[k] !== cur) {
        out.push({
          armyId: o.armyId || '',
          armyName: o.armyName || '某军',
          regionName: o.blocked.regionName || '',
          foe: o.blocked.armyName || o.blocked.faction || '敌军'
        });
      }
    }
    return out;
  }

  function _unreadMail(G) {
    var arr = Array.isArray(G?.letters) ? G.letters : [];
    var route = typeof _ltPlayerRoute === 'function' && _ltPlayerRoute(G);
    var ids = new Set(), legacy = 0;
    for (var l of arr) {
      if (!l || !l._npcInitiated || l._playerRead !== false || l.status === 'traveling' ||
          (route && route.readable(l) !== 'in')) continue;
      // Match stable letters independently; legacy ID-less entries keep the old count fallback.
      if ((typeof l.id === 'string' && l.id) || Number.isSafeInteger(l.id)) ids.add(String(l.id));
      else legacy++;
    }
    return { ids: ids, legacy: legacy, owner: (route && route.playerId) || G.playerCharacterId || '' };
  }
  function _newUnreadMail(G,before,loadGen) {
    if (G !== _gm() || loadGen !== global._tmLoadGen) return false;
    var after = _unreadMail(G);
    if (after.owner !== before.owner) return false;
    if (after.legacy > before.legacy) return true;
    for (var id of after.ids) if (!before.ids.has(id)) return true;
    return false;
  }

  // ── 统一 30 日月结（无密钥可跑、节首→节尾、失败整月原子回滚）──
  var _nativeOfficeArrivalTickets=new WeakMap(), _nativeMonthDebts=new WeakMap();
  const _nativeLetterDays=new WeakMap();
  function ownsNativeLetterDay(G,day,token){
    const x=token&&_nativeLetterDays.get(token);
    return !!(x&&_tickBusy&&G===_gm()&&x.game===G&&x.day===day&&day===_nowDay(G)&&x.gen===_loadGen());
  }
  // This evidence lives only during the original synchronous levy write.
  const _nativeTaxRequests=new WeakMap(),_nativeCourtFollowCloses=new WeakMap(),_nativeDiplomacyCloses=new WeakMap();
  function ownsNativeDiplomacyMonth(G,token){
    const x=token&&_nativeDiplomacyCloses.get(token);
    return !!(x&&x.G===G&&G===_gm()&&_monthlyBusy&&G._clockMonthlyBusy&&
      x.month===configuredMonthlyReceipt(G)&&G.turn===x.turn+1);
  }
  function isClosingNativeCourtFollow(G,prior,day,month){
    const x=_nativeCourtFollowCloses.get(G);
    return !!(x&&G===_gm()&&_monthlyBusy&&G._clockMonthlyBusy&&x.prior===prior&&x.day===day&&x.month===month&&
      configuredMonthlyReceipt(G)===month);
  }
  function nativeTaxAssessmentStart(G,request) {
    const proof=request&&_nativeTaxRequests.get(request);
    if(!proof||G!==proof.game||G!==_gm()||proof.generation!==_loadGen()||
       !_monthlyBusy||!G._clockMonthlyBusy||G._tmTime?.pending!==proof.interval)return null;
    return proof.start;
  }
  function nativeMonthPending(G) {
    return !!(G&&_nativeMonthDebts.has(G));
  }
  function nativeMonthMatches(G,debt) {
    var c=G?.clock,t=TM.SimTime?.read?.(G),prior=debt?.prior;
    return !!(debt&&prior&&G===_gm()&&debt.generation===_loadGen()&&global.P===prior.p&&
      !G._loadHydrationPending&&!global._tmActiveLoadTransaction&&!global._tmWorldRollbackActive&&
      G.sid===prior.sid&&G._campaignId===prior.campaign&&G._timelineId===prior.timeline&&
      !TM.RefereeRehearsalStorage?.name&&!TM.Referee?.Rehearsal?.partition?.()&&
      G.turn===prior.turn&&t?.turn===prior.turn&&t.pending?.status!=='prepared'&&
      t.currentDay===debt.day&&t.cycleStartDay===prior.day&&
      c?.enabled===true&&c.monthlyDays===MONTHLY_DAYS&&c.lastMonthlyDay===prior.day&&
      debt.day===prior.day+MONTHLY_DAYS&&c.monthlySeq===prior.month&&c.totalDaysWalked===debt.walked&&
      c.lastInferenceDay===prior.fromDay&&c.inferenceSeq===prior.sequence&&
      !Object.hasOwn(t.receipts||{},'monthly:'+prior.turn+':'+debt.day));
  }
  function nativeArrivalTicket(G,debt) {
    if(!nativeMonthMatches(G,debt))return null;
    var p=debt.prior,token=Object.freeze({});
    _nativeOfficeArrivalTickets.set(token,{G,P:p.p,gen:debt.generation,campaign:p.campaign,timeline:p.timeline,
      actor:G.playerCharacterId,turn:p.turn,month:p.month,to:debt.day,debt});
    return token;
  }
  function takeNativeOfficeArrival(G,token) {
    var q=_nativeOfficeArrivalTickets.get(token);
    _nativeOfficeArrivalTickets.delete(token);
    if(!q||!_monthlyBusy||!G?._clockMonthlyBusy||G!==_gm()||q.G!==G||q.P!==global.P||q.gen!==_loadGen()||
       q.actor!==G.playerCharacterId||q.campaign!==G._campaignId||q.timeline!==G._timelineId||
       q.turn+1!==G.turn||G.clock?.monthlySeq!==q.month+1||G.clock.lastMonthlyDay!==q.to||
       _nowDay(G)!==q.to||!configuredMonthlyReceipt(G))return null;
    return Object.freeze({day:q.to,priorTurn:q.turn,turn:G.turn});
  }

  const _nativeSongCouncilBoundaries=new WeakMap();
  async function prepareNativeSongCouncil(G,route){
    const debt=route?.debt,p=debt?.prior,db=global.TM_SaveDB;
    if(!p||p.sid!=='sc-jianyan1-1127-shaosong'||p.actor!=='char_jianyan1_01'||p.turn!==2||
       p.day!==30||route.to!==60||p.fromDay<30||p.fromDay>=60||
       TM.Endturn?.ModeContract?.selectedMode?.(p.p)!=='llm'||TM.RefereeRehearsalStorage?.name||
       TM.Referee?.Rehearsal?.partition?.()||global.__newui?.game?.perspective?.()?.previewing===true)return null;
    const seat=TM.Referee?.Pending?.playerSeat?.(G),prior=global.SaveManager?.configuredPhysicalParent?.(G);
    if(!seat?.ruler||seat.f.id!=='fac_song'||!prior?.token)return null;
    const live=()=>db===global.TM_SaveDB&&nativeMonthMatches(G,debt)&&G._clockMonthlyBusy===true;
    const version=await db?.verifyConfiguredSongClockSource?.(prior.token,{sid:p.sid,actor:p.actor,campaignId:p.campaign,
      timeline:prior.timeline,turn:p.turn,day:p.fromDay,sequence:p.sequence,boundary:p.day,month:p.month},live);
    return version&&live()?{gen:route.gen,G,P:p.p,claimed:false,mark:Object.freeze({day:60,prior:2,sequence:p.sequence,
      version,campaign:p.campaign,timeline:p.timeline,month:'["monthly:2:60",2,3,60,60,30,30]'})}:null;
  }
  function takeNativeSongCouncil(G,event){
    const x=_nativeSongCouncilBoundaries.get(G);
    if(!x||x.claimed||G!==_gm()||global.P!==x.P||x.gen!==_loadGen()||!_monthlyBusy||!G._clockMonthlyBusy||
       G.playerCharacterId!=='char_jianyan1_01'||G.turn!==3||_nowDay(G)!==60||event?.id!=='rh_che_jia_nanxing'||
       G._campaignId!==x.mark.campaign||G._timelineId!==x.mark.timeline)return null;
    x.claimed=true;
    return x.mark;
  }

  async function runMonthlySettlement(G, opts) {
    G = _gm(G);
    opts = opts || {};
    if (!G) return { ok: false, reason: 'no-game' };
    if (_traditional(G)) return { ok: false, reason: 'traditional-turns' };
    if (_monthlyBusy) return { ok: false, reason: 'monthly-busy' };
    var debt=_nativeMonthDebts.get(G),route=_nativeOfficeArrivalTickets.get(opts.nativeOfficeArrival);
    if(debt&&(!route||route.debt!==debt||!nativeMonthMatches(G,debt)))
      return {ok:false,reason:'monthly-retry-required'};
    var c = ensure(G);
    var days = MONTHLY_DAYS;
    var t0 = Date.now();
    var snap = _captureMonthlySnapshot(G);
    var interval = null,nativeCouncil=null,mintMonth=null,landMonth=null,levied=null;

    _monthlyBusy = true;
    G._clockMonthlyBusy = true; // arch-ok TM.Clock monthly barrier lock
    _emit('clock:monthly:start', { day: _nowDay(G), turn: G.turn, monthlySeq: c.monthlySeq + 1, days: days });

    try {
      if(route?.debt?.prior?.sid==='sc-jianyan1-1127-shaosong'&&route.turn===2){
        nativeCouncil=await prepareNativeSongCouncil(G,route);
        if(!nativeMonthMatches(G,route.debt))throw Error('原日拍展卷期间已变，未开始月结。');
        if(nativeCouncil)_nativeSongCouncilBoundaries.set(G,nativeCouncil);
      }
      const reliefCredit=route&&TM.Referee?.ReliefGrant?.collectNativeFirstCredit?.(G,route.turn,route.to);
      const construction=route&&TM.BuildingOrders?.collectNativeGranaryCompletion?.(G,route.turn,route.to);
      let salary,central;
      try { salary=route&&TM.Referee?.PublicHistory?.collectNativeSalary?.(G,route.turn,route.to); }
      catch (_) { /* Private history is optional; it cannot decide payroll. */ }
      try { central=route&&TM.Referee?.PublicHistory?.collectNativeCentralMonth?.(G,route.turn,route.to); }
      catch (_) { /* The fiscal history witness cannot change the payment or receipt route. */ }
      try { mintMonth=route&&TM.Referee?.PublicHistory?.collectNativeMintMonth?.(G,route.turn,route.to); }
      catch (_) { /* Preserve the ordinary close if no declared mint proof is available. */ }
      try { landMonth=route&&TM.Referee?.PublicHistory?.collectNativeLandLevy?.(G,route.turn,route.to); }
      catch (_) { /* No provincial reading can decide the ordinary levy. */ }
      if (TM.SimTime && typeof TM.SimTime.prepareMonthly === 'function') {
        interval = TM.SimTime.prepareMonthly(G, days);
      }

      // 节首：统一按 30 日征收 + 固定支出 + 军源/区划汇总（不依赖 AI / 密钥）
      if (global.CascadeTax && typeof global.CascadeTax.collect === 'function') {
        const taxes={game:G,turnDays:days,...(landMonth?{nativeLandLevy:landMonth.assess}:{})};
        if(debt&&route?.debt===debt&&interval?.kind==='monthly'&&interval.status==='prepared'&&
           interval.fromTurn===route.turn&&interval.cycleStartDay===debt.prior.day&&
           interval.toDay===route.to&&interval.days===days&&route.to-interval.cycleStartDay===days)
          _nativeTaxRequests.set(taxes,{game:G,generation:_loadGen(),interval,start:interval.cycleStartDay+1});
        try { levied=global.CascadeTax.collect(taxes); }
        finally { _nativeTaxRequests.delete(taxes); }
      }
      if (global.FixedExpense && typeof global.FixedExpense.collect === 'function') {
        global.FixedExpense.collect({ game: G, turnDays: days });
        try { salary?.paid(); }
        catch (_) { /* The original paid amounts are owned by FixedExpense. */ }
      }
      if (typeof global.syncMilitarySources === 'function') {
        global.syncMilitarySources(G);
      }
      if (global.IntegrationBridge && typeof global.IntegrationBridge.aggregateRegionsToVariables === 'function') {
        global.IntegrationBridge.aggregateRegionsToVariables();
      }
      if (typeof opts._faultInjector === 'function') opts._faultInjector('after-head', G);

      // 节尾：完整确定性系统管线（跳过已在日拍逐日推进的 regionMarch；精力平滑回复不重跳）
      if (typeof global._endTurn_updateSystems === 'function') {
        await global._endTurn_updateSystems(days / 360, '', {
          clockMonthly: true,
          days: days,
          silent: opts.silent !== false,
          skipSteps: { regionMarch: true },
          nativeReliefCredit: reliefCredit?.note
        });
      } else {
        G.turn = (Number(G.turn) || 1) + 1; // arch-ok TM.Clock fallback monthly cycle increment when systems runner absent
        if (TM.SimTime && interval) TM.SimTime.commit(G, interval);
        if (typeof global._tmSyncGMCalendar === 'function') global._tmSyncGMCalendar(G, G.turn);
      }
      // 军工供应链 + 月末确定性尾步（营造/人才/州府状态/管线/人力/道官/总聚合/将领对账）
      if (global.TMArmory && typeof global.TMArmory.runTurn === 'function') {
        await Promise.resolve(global.TMArmory.runTurn(G, {}));
      }
      if (typeof global._tmRunEndTurnDeterministicTail === 'function') {
        await global._tmRunEndTurnDeterministicTail({nativeBuildingCompletion:construction?.note});
      }
      if (typeof opts._faultInjector === 'function') opts._faultInjector('after-tail', G);

      var curClock = ensure(G);
      curClock.lastMonthlyDay = _nowDay(G); // arch-ok TM.Clock commits completed monthly boundary
      curClock.monthlySeq = (Number(curClock.monthlySeq) || 0) + 1; // arch-ok TM.Clock increments monthly sequence
      curClock.lastMonthlyMs = Math.max(0, Date.now() - t0); // arch-ok TM.Clock records monthly duration
      if(nativeCouncil?.claimed&&configuredMonthlyReceipt(G)!==nativeCouncil.mark.month)
        throw Error('绍宋原议须随真正的第六十日月结呈达。');
      _nativeSongCouncilBoundaries.delete(G);
      var nativeOfficeMail=opts.nativeOfficeArrival&&TM.NPC?.ActionLedger?.deliverNativeOfficeRequests?.(G,opts.nativeOfficeArrival)===true;
      if(debt){
        if(G!==_gm()||debt.generation!==_loadGen()||global.P!==debt.prior.p||
           G._campaignId!==debt.prior.campaign||G._timelineId!==debt.prior.timeline||
           G._loadHydrationPending||global._tmActiveLoadTransaction||global._tmWorldRollbackActive||
           !configuredMonthlyReceipt(G))throw Error('原日拍月结没有确认同一原卷回执。');
        try { reliefCredit?.seal(configuredMonthlyReceipt(G)); }
        catch (_) { /* An optional historical witness never decides whether the real month balanced. */ }
        try { construction?.seal(configuredMonthlyReceipt(G)); }
        catch (_) { /* Keep authentic native work even when its optional historical witness is unavailable. */ }
        try { salary?.seal(configuredMonthlyReceipt(G)); }
        catch (_) { /* This local reader must not hold the monthly boundary. */ }
        try { central?.seal(configuredMonthlyReceipt(G)); }
        catch (_) { /* Keep the original monthly entries; a missing witness is not another settlement. */ }
        try { mintMonth?.seal(configuredMonthlyReceipt(G)); }
        catch (_) { /* The witness is not another mint or cash movement. */ }
        try { landMonth?.seal(configuredMonthlyReceipt(G),levied); }
        catch (_) { /* No estimated or partial local receipt; keep the ordinary month. */ }
        _nativeMonthDebts.delete(G); // Only a successful original boundary may release the in-memory fallback guard.
        const diplomacy={};
        _nativeDiplomacyCloses.set(diplomacy,{G,turn:debt.prior.turn,month:configuredMonthlyReceipt(G)});
        try { TM.FactionDiplomacy?.advanceNativeMonth?.(G,diplomacy); }
        catch (_) { /* Only actual original delivery inserts a notice; it cannot undo the month. */ }
        finally { _nativeDiplomacyCloses.delete(diplomacy); }
        // Source readers can now inspect the completed original world. There
        // is no await here; the native month still owns its synchronous lock.
        if(G.sid==='sc-jianyan1-1127-shaosong'){
          const month=configuredMonthlyReceipt(G),idx={prior:debt.prior.turn,day:debt.day,month};
          _nativeCourtFollowCloses.set(G,idx);
          try { global._ty3RecordNativeOriginalCourtDue?.(G,idx.prior,idx.day,month); }
          catch (_) { /* The original month never treats attendance as implementation. */ }
          finally { _nativeCourtFollowCloses.delete(G); }
        }
      }

      delete G._clockMonthlyBusy; // arch-ok TM.Clock clears monthly barrier lock
      _monthlyBusy = false;

      var result = {
        ok: true,
        day: _nowDay(G),
        turn: G.turn,
        days: days,
        monthlySeq: curClock.monthlySeq,
        ms: curClock.lastMonthlyMs,
        ...(nativeOfficeMail?{nativeOfficeMail:true}:{})
      };
      _emit('clock:month', result);
      _emit('clock:state', getState(G));
      return result;
    } catch (err) {
      if (TM.SimTime && interval && typeof TM.SimTime.discardPrepared === 'function') {
        try { TM.SimTime.discardPrepared(G, interval); } catch (_dErr) { /* 回滚将覆写 _tmTime */ }
      }
      _nativeSongCouncilBoundaries.delete(G);
      mintMonth?.clear();
      _restoreMonthlySnapshot(G, snap);
      try { delete G._clockMonthlyBusy; } catch (_delErr) { /* 清理月结锁 */ } // arch-ok TM.Clock clears monthly barrier lock
      _monthlyBusy = false;
      _speed = 0;
      stopTimer();
      _lastPauseReason = { kind: 'error', detail: String((err && err.message) || err) };
      _emit('clock:error', { phase: 'monthly', error: err, state: getState(G) });
      _emit('clock:state', getState(G));
      if (opts.throwOnError !== false) throw err;
      return { ok: false, reason: 'monthly-failed', error: err };
    }
  }

  // This reads only the native monthly receipt, not a face or report's
  // claimed date. It also works on the exact detached canonical GM.
  function configuredMonthlyReceipt(G) {
    var t=G?._tmTime, pending=t?.pending,c=G?.clock, day=c?.lastMonthlyDay;
    if(!c||!Number.isFinite(day)||pending?.kind!=='monthly'||pending.status!=='committed'||
       !Number.isSafeInteger(pending.fromTurn)||pending.toTurn!==pending.fromTurn+1||
       G.turn!==pending.toTurn||t.turn!==G.turn||pending.id!=='monthly:'+pending.fromTurn+':'+day||
       pending.days!==MONTHLY_DAYS||pending.fromDay!==day||pending.toDay!==day||pending.cycleStartDay!==day-MONTHLY_DAYS)
      return null;
    var r=t.receipts?.[pending.id];
    if(!r||['id','fromTurn','toTurn','days','fromDay','toDay'].some(key=>r[key]!==pending[key]))return null;
    return JSON.stringify([r.id,r.fromTurn,r.toTurn,r.fromDay,r.toDay,r.days,pending.cycleStartDay]);
  }
  function captureNaturalRollover(G,prior,result) {
    if(!prior||result?.ok!==true||G!==_gm()||global.P!==prior.p||G.sid!==prior.sid||
       G.playerCharacterId!==prior.actor||G._campaignId!==prior.campaign||G._timelineId!==prior.timeline||
       result.day!==prior.day+MONTHLY_DAYS||result.turn!==prior.turn+1||
       result.monthlySeq!==prior.month+1||G.clock?.inferenceSeq!==prior.sequence||G.clock.lastInferenceDay!==prior.fromDay)return;
    var receipt=configuredMonthlyReceipt(G);
    if(!receipt)return;
    var ticket=Object.freeze({}),basis=Object.freeze({sid:prior.sid,actor:prior.actor,campaign:prior.campaign,timeline:prior.timeline,
      previousTurn:prior.turn,previousDay:prior.day,previousMonth:prior.month,turn:result.turn,day:result.day,
      month:result.monthlySeq,fromDay:prior.fromDay,sequence:prior.sequence,receipt});
    _rolloverTickets.set(ticket,{g:G,p:prior.p,basis});
    _recentRollovers.set(G,ticket);
  }
  function configuredRolloverBasis(G,win,ticket,completed=false) {
    var held=_rolloverTickets.get(ticket), b=held?.basis;
    return held&&_recentRollovers.get(G)===ticket&&held.g===G&&held.p===global.P&&
      G.sid===b.sid&&G.playerCharacterId===b.actor&&G._campaignId===b.campaign&&G._timelineId===b.timeline&&
      matchesInferenceWindow(G,win,completed)&&win.turn===b.turn&&win.monthlySeq===b.month&&win.lastMonthlyDay===b.day&&
      win.inferenceSeq===b.sequence&&win.fromDay===b.fromDay&&win.toDay<b.day+MONTHLY_DAYS&&configuredMonthlyReceipt(G)===b.receipt?
      b:null;
  }
  function captureConfiguredRollover(G,win) {
    var ticket=_recentRollovers.get(G);
    return configuredRolloverBasis(G,win,ticket)?ticket:null;
  }

  function monthlyPause(G,opts,ap,reasons) {
    if(global.refereeSongDailyPending?.(G)){
      reasons.push({kind:'interaction',detail:'referee-song-council'});
      return false;
    }
    var mode=getMonthlyMode(G);
    if(mode==='auto_infer'){
      var key=typeof opts.hasKey==='boolean'?opts.hasKey:hasInferenceKey();
      reasons.push(key?{kind:'auto-infer',detail:'monthly-auto-infer'}:{kind:'monthly',detail:'monthly-auto-infer-nokey'});
      return key;
    }
    if(mode==='pause'&&ap.monthly)reasons.push({kind:'monthly',detail:'monthly-complete'});
    return false;
  }

  function dayReminders(c,pauseReasons,postDay,enforceMax) {
    var postSpan = Math.max(0, postDay - c.lastInferenceDay);
    var reminderHit = null;
    if (postSpan >= REMINDER_DAYS && c.remindedSeq !== c.inferenceSeq) {
      c.remindedSeq = c.inferenceSeq; // arch-ok TM.Clock marks 90-day reminder shown for current inference cycle
      reminderHit = { kind: 'three-months', daysSinceInference: postSpan, monthlySinceInference: Math.floor(postSpan / MONTHLY_DAYS) };
      _emit('clock:reminder', reminderHit);
    }
    if (postSpan >= MAX_INTERVAL_DAYS && (enforceMax || c.maxWarnedSeq !== c.inferenceSeq)) {
      c.maxWarnedSeq = c.inferenceSeq; // arch-ok TM.Clock marks 180-day ceiling reached for current inference cycle
      pauseReasons.unshift({ kind: 'max-interval', detail: 'max-interval', daysSinceInference: postSpan, keyless: !enforceMax });
    }
    return reminderHit;
  }

  function _continueNativeDailyWork(G,today,gen) {
    if(G!==_gm()||global._tmLoadGen!==gen||_nowDay(G)!==today)return false;
    try { return TM.NPC?.LocalAI?.continueAcceptedAssistance?.(G,today)>0; }
    catch (_) { return false; } // Optional local work never rolls back a real day/month.
  }

  // ── 日拍（每日推进 1 天）──
  async function stepDay(G, opts) {
    G = _gm(G);
    opts = opts || {};
    if (!G) return { ok: false, reason: 'no-game' };
    if (_traditional(G)) return { ok: false, reason: 'traditional-turns' };
    if (_tickBusy || _monthlyBusy || G.busy || G._endTurnBusy) return { ok: false, reason: 'busy' };

    var c = ensure(G);
    if (!c.enabled) enable(G);

    var debt=_nativeMonthDebts.get(G);
    if(debt){
      // All day work through this boundary already happened. Retry before
      // advanceDay, so dates, movements and daily energy cannot run twice.
      if(opts.skipMonthly||!nativeMonthMatches(G,debt)){
        pause({kind:'error',detail:'原日拍月结尚待重试，不能跳过。'});
        return {ok:false,reason:'monthly-retry-required'};
      }
      var ticket=nativeArrivalTicket(G,debt),unread=_unreadMail(G),gen=global._tmLoadGen;
      var resumed=await runMonthlySettlement(G,{silent:opts.silent!==false,throwOnError:false,nativeOfficeArrival:ticket});
      if(!resumed.ok)return resumed;
      if(G!==_gm()||gen!==global._tmLoadGen)return {ok:false,reason:'world-changed'};
      var after=ensure(G),pauses=[],ap=getAutoPause(G);
      captureNaturalRollover(G,debt.prior,resumed);
      var localWork=_continueNativeDailyWork(G,debt.day,gen);
      var arrived=(resumed.nativeOfficeMail===true||localWork)&&_newUnreadMail(G,unread,gen);
      if(ap.interaction&&arrived)pauses.push({kind:'interaction',detail:'new-letter'});
      var autoInfer=monthlyPause(G,opts,ap,pauses);
      var enforce=typeof opts.enforceMaxInterval==='boolean'?opts.enforceMaxInterval:hasInferenceKey();
      var reminder=dayReminders(after,pauses,debt.day,enforce);
      if(pauses.length&&_speed>0)pause(pauses[0]);
      var sameDay={ok:true,fromDay:debt.day,toDay:debt.day,turn:G.turn,timeline:{dueCount:0,executed:[],arrivals:[],deadlines:[],invalidated:[]},
        armiesMoved:false,marchMoved:[],newBlocked:[],newMailArrived:arrived,monthlyRan:true,monthlyRetried:true,
        monthlyResult:resumed,autoInferTriggered:autoInfer,reminder:reminder,pauseReasons:pauses,ms:resumed.ms};
      _emit('clock:day',sameDay); // NewUI only refreshes; no day simulation was repeated.
      if(autoInfer)_emit('clock:auto-infer',{day:debt.day,monthlySeq:after.monthlySeq,scale:estimateInferenceScale(G)});
      _emit('clock:state',getState(G));
      return sameDay;
    }

    if(global.refereeSongDailyPending?.(G)){
      pause({kind:'interaction',detail:'referee-song-council'});
      return {ok:false,reason:'referee-song-council'};
    }
    // 若现场约见正在等玩家作答，立即停钟并提示
    if (TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.pendingPlayerChoice === 'function' && TM.NPC.Meetings.pendingPlayerChoice()) {
      pause({ kind: 'interaction', detail: 'pending-meeting' });
      return { ok: false, reason: 'pending-meeting' };
    }
    var preSpan = Math.max(0, _nowDay(G) - c.lastInferenceDay);
    var enforceMax = typeof opts.enforceMaxInterval === 'boolean' ? opts.enforceMaxInterval : hasInferenceKey();
    if (preSpan >= MAX_INTERVAL_DAYS && enforceMax) {
      pause({ kind: 'max-interval', detail: 'max-interval', daysSinceInference: preSpan });
      return { ok: false, reason: 'max-interval' };
    }

    _tickBusy = true;
    var t0 = Date.now();
    try {
      var prevBlocked = _snapshotBlockedMap(G);
      var prevUnread = _unreadMail(G), mailLoadGen = global._tmLoadGen;

      // 1. 累计日序 +1（不加 GM.turn）
      var adv = (TM.SimTime && typeof TM.SimTime.advanceDay === 'function')
        ? TM.SimTime.advanceDay(G, 1)
        : { ok: true, fromDay: _nowDay(G), toDay: _nowDay(G) + 1, days: 1, turn: G.turn || 1 };
      var fromDay = adv.fromDay;
      var toDay = adv.toDay;

      if (typeof global._tmSyncGMCalendar === 'function') {
        try { global._tmSyncGMCalendar(G, G.turn); }
        catch (_calErr) { /* 历法镜像同步异常记告警不中断日拍 */ if (global.console && console.warn) console.warn('[TM.Clock] calendar sync:', _calErr); }
      }
      c.totalDaysWalked = (Number(c.totalDaysWalked) || 0) + 1; // arch-ok TM.Clock tracks walked days

      // 2. 时间线今日到期（5.3 第 2 步：到达 / 带日子的账兑现与依据核验 / 期限到期 / 地方状态按日到期）
      var timelineResult = { dueCount: 0, executed: [], arrivals: [], deadlines: [], invalidated: [] };
      if (TM.Timeline && typeof TM.Timeline.advanceToDay === 'function') {
        try {
          timelineResult = TM.Timeline.advanceToDay(G, toDay, { silent: opts.silent === true }) || timelineResult;
        } catch (_tlErr) {
          if (global.console && console.warn) console.warn('[TM.Clock] timeline:', _tlErr);
        }
      }
      if (TM.RegionStatus && typeof TM.RegionStatus.expireByDay === 'function') {
        try {
          TM.RegionStatus.expireByDay(G, toDay);
        } catch (_rsErr) {
          if (global.console && console.warn) console.warn('[TM.Clock] regionStatus expire:', _rsErr);
        }
      }

      // 3. 逐块行军（日行一舍；日拍模式仅记开拔/受阻/抵达）
      var marchMoved = [];
      var armiesMoved = false;
      if (TM.ArmyMarch && typeof TM.ArmyMarch.advance === 'function') {
        marchMoved = TM.ArmyMarch.advance(G, 1, { dailyTick: true }) || [];
        for (var mi = 0; mi < marchMoved.length; mi++) {
          if (marchMoved[mi] && ((marchMoved[mi].passed && marchMoved[mi].passed.length) || marchMoved[mi].arrived)) {
            armiesMoved = true;
            break;
          }
        }
      }
      var newBlocked = _collectNewBlocked(G, prevBlocked);

      let onlyLetterArrived=0;
      const nativeMail=[];
      if(typeof global._ltDeliverOnlyLetterOnDay==='function'){
        const token=Object.freeze({});
        _nativeLetterDays.set(token,{game:G,day:toDay,gen:_loadGen()});
        try { onlyLetterArrived=global._ltDeliverOnlyLetterOnDay(G,toDay,token,letter=>nativeMail.push(letter)); }
        catch (_) { /* An unverified private letter remains pending. */ }
        finally { _nativeLetterDays.delete(token); }
      }
      // 3. 人物赶路 / 官职赴任任期 / 科举倒计时（按 1 日推进）
      if (TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.beforeTravelAdvance === 'function') {
        try { TM.NPC.Meetings.beforeTravelAdvance(); }
        catch (_mbErr) { /* 约见前置钩子异常不阻断赶路 */ }
      }
      let peopleArrived=0;
      if (typeof global.advanceCharTravelByDays === 'function') {
        let provedArrival;
        try { provedArrival=global._offCaptureSongJourneyTick?.(G,toDay); }
        catch (_) { /* An optional arrival receipt cannot stop a journey. */ }
        try {
          const actualTravel=await Promise.resolve(global.advanceCharTravelByDays(1));
          peopleArrived=Number.isSafeInteger(actualTravel?.arrived)?actualTravel.arrived:0;
          provedArrival?.();
        }
        catch (_trErr) { /* 人物赶路异常记录告警 */ if (global.console && console.warn) console.warn('[TM.Clock] travel:', _trErr); }
      }
      if (TM.OfficeTenure && typeof TM.OfficeTenure.tick === 'function') {
        try { TM.OfficeTenure.tick(G, { toDay: toDay }); }
        catch (_otErr) { /* 任期推进异常记录告警 */ if (global.console && console.warn) console.warn('[TM.Clock] tenure:', _otErr); }
      }
      if (typeof global.advanceKejuByDays === 'function') {
        try { await Promise.resolve(global.advanceKejuByDays(1)); }
        catch (_kjErr) { /* 科举日推异常记录告警 */ if (global.console && console.warn) console.warn('[TM.Clock] keju:', _kjErr); }
      }

      // 4. NPC 日常往来（按日推进，仅在有待办时执行）
      if (TM.NPC && TM.NPC.ActionLedger && typeof TM.NPC.ActionLedger.advance === 'function' &&
          TM.NPC.DailyActivities && typeof TM.NPC.DailyActivities.needsAdvance === 'function' &&
          TM.NPC.DailyActivities.needsAdvance(G)) {
        try { TM.NPC.ActionLedger.advance(G, { localOnly: true, fromDay: fromDay, toDay: toDay }); }
        catch (_daErr) { /* 日常往来局部异常记录告警 */ if (global.console && console.warn) console.warn('[TM.Clock] daily activities:', _daErr); }
      }

      // 5. 精力按日平滑回复（30 日回满上限；当前附身角色 + 其余暂存精力角色同步回复）
      if (typeof G._energy === 'number' && isFinite(G._energy)) {
        var eMax = Number(G._energyMax) || 100;
        if (G._energy < eMax) {
          var nextFrac = (Number(c.energyFrac) || 0) + (eMax / MONTHLY_DAYS);
          var whole = Math.floor(nextFrac + 1e-9);
          c.energyFrac = nextFrac - whole; // arch-ok TM.Clock tracks sub-integer daily energy accrual
          if (whole > 0) {
            G._energy = Math.min(eMax, G._energy + whole); // arch-ok TM.Clock daily energy recovery
            if (G._energy >= eMax) c.energyFrac = 0; // arch-ok TM.Clock resets energy remainder at cap
          }
        } else {
          c.energyFrac = 0; // arch-ok TM.Clock resets energy remainder at cap
        }
      }
      if (TM.Player && typeof TM.Player.tickPersonEnergies === 'function') {
        TM.Player.tickPersonEnergies(G, 1);
      }

      // 6. 自动暂停判定（战事受阻 / 依据失效回案 / 期限到期 / 交互待答）
      var ap = getAutoPause(G);
      var pauseReasons = [];
      if (ap.battle && newBlocked.length > 0) {
        pauseReasons.push({ kind: 'battle', detail: newBlocked });
      }
      if (ap.invalidated && timelineResult.invalidated && timelineResult.invalidated.length > 0) {
        pauseReasons.push({ kind: 'invalidated', detail: timelineResult.invalidated });
      }
      if (ap.deadline && timelineResult.deadlines && timelineResult.deadlines.length > 0) {
        var dlHits = timelineResult.deadlines.filter(function (d) { return d && d.autoPause !== false; });
        if (dlHits.length > 0) pauseReasons.push({ kind: 'deadline', detail: dlHits });
      }
      const nativeMailHere=()=>G===_gm()&&global._tmLoadGen===mailLoadGen&&
        nativeMail.some(letter=>global._ltNativeLetterReceivedInView?.(G,letter,toDay,prevUnread.owner)===true);
      var ordinaryMailArrived=_newUnreadMail(G,prevUnread,mailLoadGen);
      var newMailArrived=ordinaryMailArrived||nativeMailHere(),nativeMailPause=null;
      if (ap.interaction) {
        var pendingMeet = !!(TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.pendingPlayerChoice === 'function' && TM.NPC.Meetings.pendingPlayerChoice());
        var importantArrivals = (timelineResult.arrivals || []).filter(function (a) { return a && a.autoPause; });
        if (pendingMeet) {
          pauseReasons.push({ kind: 'interaction', detail: 'pending-meeting' });
        } else if (importantArrivals.length > 0) {
          pauseReasons.push({ kind: 'interaction', detail: 'timeline-arrival', items: importantArrivals });
        } else if (newMailArrived) {
          const reason={kind:'interaction',detail:'new-letter'};
          if(!ordinaryMailArrived)nativeMailPause=reason;
          pauseReasons.push(reason);
        }
      }

      // 7. 走满 30 日 → 自动执行统一月结
      var monthlyRan = false;
      var monthlyResult = null;
      var monthlyDue = (toDay - c.lastMonthlyDay) >= c.monthlyDays;
      _tickBusy = false;

      var autoInferTriggered = false;
      if (monthlyDue && !opts.skipMonthly) {
        var trueBoundary=fromDay===c.lastMonthlyDay+MONTHLY_DAYS-1&&toDay===fromDay+1&&c.monthlyDays===MONTHLY_DAYS;
        var prior=trueBoundary?{p:global.P,sid:G.sid,actor:G.playerCharacterId,campaign:G._campaignId,timeline:G._timelineId,
          turn:G.turn,day:c.lastMonthlyDay,month:c.monthlySeq,sequence:c.inferenceSeq,fromDay:c.lastInferenceDay}:null;
        var officeTicket=null;
        if(prior&&prior.campaign&&prior.timeline&&prior.actor){
          var staged={prior,day:toDay,generation:_loadGen(),walked:c.totalDaysWalked};
          officeTicket=nativeArrivalTicket(G,staged);
          if(officeTicket)_nativeMonthDebts.set(G,staged);
        }
        monthlyResult = await runMonthlySettlement(G, { silent: opts.silent !== false, throwOnError: !opts.fromTimer,nativeOfficeArrival:officeTicket });
        monthlyRan = !!(monthlyResult && monthlyResult.ok);
        c=ensure(G); // The rollback may have restored the clock object.
        if (monthlyRan) {
          captureNaturalRollover(G,prior,monthlyResult);
          if(monthlyResult.nativeOfficeMail&&_newUnreadMail(G,prevUnread,mailLoadGen)){
            ordinaryMailArrived=true;
            if(ap.interaction&&!pauseReasons.some(q=>q.kind==='interaction'))
              pauseReasons.push({kind:'interaction',detail:'new-letter'});
          }
        }
        // A real delivery survives the month. Its notification does not
        // survive an intervening seat, document or visible-scope change.
        newMailArrived=ordinaryMailArrived||nativeMailHere();
        if(!newMailArrived&&nativeMailPause)pauseReasons=pauseReasons.filter(row=>row!==nativeMailPause);
      }
      if((!monthlyDue||monthlyRan)&&_continueNativeDailyWork(G,toDay,mailLoadGen)&&_newUnreadMail(G,prevUnread,mailLoadGen)){
        newMailArrived=true;
        if(ap.interaction&&!pauseReasons.some(q=>q.kind==='interaction'))
          pauseReasons.push({kind:'interaction',detail:'new-letter'});
      }
      if(monthlyRan)autoInferTriggered=monthlyPause(G,opts,ap,pauseReasons);

      // 8. 满三节（90 日）温和提醒与 180 日上限强制停钟（总纲 5.7）
      var postDay = _nowDay(G);
      var reminderHit=dayReminders(c,pauseReasons,postDay,enforceMax);

      if (pauseReasons.length > 0 && _speed > 0) {
        pause(pauseReasons[0]);
      }

      var dayResult = {
        ok: true,
        fromDay: fromDay,
        toDay: postDay,
        turn: G.turn,
        timeline: timelineResult,
        armiesMoved: armiesMoved,
        marchMoved: marchMoved,
        peopleArrived: peopleArrived,
        onlyLetterArrived: onlyLetterArrived,
        newBlocked: newBlocked,
        newMailArrived: newMailArrived && G === _gm() && mailLoadGen === global._tmLoadGen,
        monthlyRan: monthlyRan,
        monthlyResult: monthlyResult,
        autoInferTriggered: autoInferTriggered,
        reminder: reminderHit,
        pauseReasons: pauseReasons,
        ms: Math.max(0, Date.now() - t0)
      };
      _emit('clock:day', dayResult);
      if (autoInferTriggered) _emit('clock:auto-infer', { day: postDay, monthlySeq: c.monthlySeq, scale: estimateInferenceScale(G) });
      _emit('clock:state', getState(G));
      return dayResult;
    } catch (err) {
      _tickBusy = false;
      pause({ kind: 'error', detail: String((err && err.message) || err) });
      _emit('clock:error', { phase: 'day', error: err });
      throw err;
    }
  }

  // 供 Slice 1b 推演按钮读取「自上次推演以来的实际天数」并落标
  function getInferenceWindow(G) {
    G = _gm(G);
    if (!G) return { clockDriven: false, fromDay: 0, toDay: 0, elapsedDays: 0, inferenceSeq: 0, monthlySeq: 0 };
    var c = ensure(G);
    var day = _nowDay(G);
    return {
      clockDriven: !!c.enabled,
      fromDay: c.lastInferenceDay,
      toDay: day,
      elapsedDays: Math.max(0, day - c.lastInferenceDay),
      inferenceSeq: c.inferenceSeq,
      monthlySeq: c.monthlySeq,
      scale: estimateInferenceScale(G)
    };
  }

  // A clock inference consumes an already advanced interval. Unlike a traditional
  // turn it must not advance the day/month/turn or claim a different interval.
  // The token points to the native clock and is only live in the owning document.
  // A human, paused-day action may read the actual day without opening,
  // normalizing or consuming anything in the date and reminder ledgers.
  function humanScheduleDay(G) {
    if (!G || G!==_gm() || G.clock?.enabled!==true ||
        (G._tmTurnTiming!==undefined&&G._tmTurnTiming!=='daily') ||
        _speed!==0 || _tickBusy || _monthlyBusy || G._clockMonthlyBusy) return null;
    try {
      var t=TM.SimTime?.read(G);
      return t?.turn===G.turn && t.pending?.status!=='prepared' &&
        Number.isSafeInteger(t.currentDay) && t.currentDay>=0 && _nowDay(G)===t.currentDay ? t.currentDay:null;
    } catch (_) { return null; }
  }

  function captureInferenceWindow(G) {
    G = _gm(G);
    if (!G || G !== _gm() || _tickBusy || _monthlyBusy || G._clockMonthlyBusy || nativeMonthPending(G) || _speed !== 0) return null;
    var info = getInferenceWindow(G), c = G.clock, t = TM.SimTime?.read(G);
    if (!info.clockDriven || !t || t.pending?.status === 'prepared' ||
        !Number.isSafeInteger(G.turn) || G.turn < 1 || t.turn !== G.turn ||
        !Number.isSafeInteger(info.monthlySeq) || info.monthlySeq < 0 ||
        !Number.isSafeInteger(info.inferenceSeq) || info.inferenceSeq < 0 || info.inferenceSeq >= Number.MAX_SAFE_INTEGER ||
        !Number.isFinite(info.fromDay) || info.fromDay < 0 || info.fromDay > info.toDay ||
        t.currentDay !== info.toDay || !Number.isFinite(c.lastMonthlyDay) || c.lastMonthlyDay > info.toDay) return null;
    var win = Object.freeze({...info, scale:Object.freeze(info.scale), turn:G.turn, lastMonthlyDay:c.lastMonthlyDay});
    _inferenceWindows.set(win, {g:G,clock:c,time:t,generation:_loadGen(),staged:false});
    return win;
  }
  function matchesInferenceWindow(G,win,completed,saved) {
    var own = _inferenceWindows.get(win);
    if (!own || own.staged !== completed || !G || G !== _gm() || own.g !== G || own.generation !== _loadGen() ||
        G.clock !== own.clock || G._tmTime !== own.time || _speed !== 0 || _tickBusy || _monthlyBusy || G._clockMonthlyBusy) return false;
    function matches(g) {
      var c = g && g.clock, t = g && g._tmTime;
      return c?.enabled === true && g.turn === win.turn && t?.turn === win.turn &&
        t.currentDay === win.toDay && t.pending?.status !== 'prepared' &&
        c.lastMonthlyDay === win.lastMonthlyDay && c.monthlySeq === win.monthlySeq &&
        c.lastInferenceDay === (completed ? win.toDay : win.fromDay) &&
        c.inferenceSeq === win.inferenceSeq + (completed ? 1 : 0);
    }
    return matches(G) && (saved === undefined || matches(saved));
  }
  function stageInferenceCompletion(G,win) {
    if (!matchesInferenceWindow(G,win,false)) return false;
    _inferenceWindows.get(win).staged = true; // one token cannot consume the same reviews or marches twice
    markInferenceDone(G);
    return matchesInferenceWindow(G,win,true);
  }

  function markInferenceDone(G) {
    G = _gm(G);
    if (!G) return null;
    var c = ensure(G);
    var day = _nowDay(G);
    c.lastInferenceDay = day; // arch-ok TM.Clock marks completed inference day
    c.inferenceSeq = (Number(c.inferenceSeq) || 0) + 1; // arch-ok TM.Clock increments inference sequence
    if (TM.Timeline && typeof TM.Timeline.consumePendingReview === 'function') {
      TM.Timeline.consumePendingReview(G, { upToDay: day });
    }
    if (TM.ArmyMarch && typeof TM.ArmyMarch.markInferenceDone === 'function') {
      TM.ArmyMarch.markInferenceDone(G, day);
    }
    var st = getState(G);
    _emit('clock:state', st);
    return st;
  }

  function _resetRuntimeForWorldChange() {
    stopTimer();
    _speed = 0;
    _tickBusy = false;
    _monthlyBusy = false;
    _lastPauseReason = null;
    _modalLocks = Object.create(null);
    _speedBeforeModal = 0;
  }

  if (global.GameHooks && typeof global.GameHooks.on === 'function') {
    global.GameHooks.on('enterGame:after', function () {
      _resetRuntimeForWorldChange();
      if (global.GM) ensure(global.GM);
    }, 10);
  }

  TM.Clock = {
    version: 1,
    MONTHLY_DAYS: MONTHLY_DAYS,
    REMINDER_DAYS: REMINDER_DAYS,
    MAX_INTERVAL_DAYS: MAX_INTERVAL_DAYS,
    SPEED_MS: SPEED_MS,
    DEFAULT_AUTO_PAUSE: DEFAULT_AUTO_PAUSE,
    ensure: ensure,
    enable: enable,
    disable: disable,
    getState: getState,
    getAutoPause: getAutoPause,
    setAutoPause: setAutoPause,
    getMonthlyMode: getMonthlyMode,
    setMonthlyMode: setMonthlyMode,
    hasInferenceKey: hasInferenceKey,
    estimateInferenceScale: estimateInferenceScale,
    setSpeed: setSpeed,
    pause: pause,
    togglePause: togglePause,
    suspendForModal: suspendForModal,
    resumeFromModal: resumeFromModal,
    stepDay: stepDay,
    runMonthlySettlement: runMonthlySettlement,
    takeNativeOfficeArrival: takeNativeOfficeArrival,
    nativeMonthPending: nativeMonthPending,nativeTaxAssessmentStart:nativeTaxAssessmentStart,ownsNativeLetterDay:ownsNativeLetterDay,
    ownsNativeDiplomacyMonth:ownsNativeDiplomacyMonth,
    isClosingNativeCourtFollow:isClosingNativeCourtFollow,
    getInferenceWindow: getInferenceWindow,
    captureInferenceWindow: captureInferenceWindow,
    humanScheduleDay: humanScheduleDay,
    captureConfiguredRollover: captureConfiguredRollover,
    configuredRolloverBasis: configuredRolloverBasis,
    configuredMonthlyReceipt: configuredMonthlyReceipt,takeNativeSongCouncil:takeNativeSongCouncil,
    matchesInferenceWindow: matchesInferenceWindow,
    stageInferenceCompletion: stageInferenceCompletion,
    markInferenceDone: markInferenceDone,
    on: on,
    off: off,
    _resetRuntimeForWorldChange: _resetRuntimeForWorldChange
  };
})(typeof window !== 'undefined' ? window : globalThis);
