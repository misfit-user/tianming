/* tm-clock.js — 即时时钟与统一月结执行器（时钟 · 时 1，2026-12-05）
 *
 * 设计口径（同志 12-05 拍板）：
 *  - 一日十二时辰，子初换日，五档同速，旧档从当日子时续走；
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
  var SHICHEN = '子丑寅卯辰巳午未申酉戌亥';
  var SPEED_MS = Object.freeze({ 0: 0, 1: 24000, 2: 12000, 3: 6000, 4: 3000, 5: 1000 }); // 每日毫秒
  var _nextTick = 0;
  var _pendingDecisions = new Map(); // 仅记录模型尚未交卷的排期，答案和世界变化仍经时间线兑现
  var _waiting = false;
  var AUTO_PAUSE_KEYS = Object.freeze(['battle', 'interaction', 'monthly', 'modal', 'deadline', 'invalidated']);
  var DEFAULT_AUTO_PAUSE = Object.freeze({ battle: true, interaction: true, monthly: true, modal: true, deadline: true, invalidated: true });

  // 运行态控制（不写进存档，读档一律从暂停态 0 起步）
  var _speed = 0;
  var _lastNonZeroSpeed = 1;
  var _timer = null;
  var _stepOwner = null; // 一次请求独占所有日内时辰、日界和月结后的暂停判定
  var _monthlyOwner = null;
  var _monthlyPaint = null; // 新前端登记短暂让帧，非浏览器保持原路径
  var _lastPauseReason = null;
  var _modalLocks = Object.create(null);
  var _speedBeforeModal = 0;
  var _listeners = Object.create(null);

  function _gm(G) { return G || global.GM || null; }
  function _loadGen() { return (typeof global._tmLoadGen === 'number') ? global._tmLoadGen : 0; }
  function _loadInProgress() {
    return !!(global._tmActiveLoadTransaction || global._tmWorldRollbackActive || global.GM?._loadHydrationPending);
  }
  function _sameWorld(owner) {
    return owner.gen === _loadGen() && owner.world === _gm();
  }
  function _ownsStep(step) {
    return _stepOwner === step && _sameWorld(step);
  }
  function isAdvancing(G) {
    return !!(_stepOwner && _stepOwner.world === _gm(G) && _ownsStep(_stepOwner));
  }
  function _releaseMonthly(owner) {
    if (_monthlyOwner !== owner) return false;
    delete owner.game._clockMonthlyBusy; // arch-ok TM.Clock clears only the matching month's barrier lock
    _monthlyOwner = null;
    return true;
  }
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
        shichen: 0,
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
      if (!Number.isInteger(c.shichen) || c.shichen < 0 || c.shichen >= SHICHEN.length) c.shichen = 0; // arch-ok TM.Clock migrates legacy saves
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

  // 回合制推进过的时间已结算。重新走钟只补齐落后的起点，保留此后已走的零头。
  // 即时月结的 monthly 回执不能充当上次推演，缺原回执也不按回合数猜日期。
  function _alignAfterTurn(G, c, day) {
    var st = TM.SimTime && TM.SimTime.read && TM.SimTime.read(G);
    var p = st && st.pending;
    if (!p || p.status !== 'committed' || p.kind != null || p.id !== 'time:' + p.fromTurn ||
        !Number.isSafeInteger(p.fromTurn) || p.fromTurn < 1 || p.toTurn !== p.fromTurn + 1 ||
        p.toTurn !== G.turn || st.turn !== G.turn ||
        !Number.isFinite(p.fromDay) || p.fromDay < 0 || !Number.isFinite(p.toDay) ||
        p.toDay <= p.fromDay || p.toDay > day || p.days !== p.toDay - p.fromDay ||
        st.cycleStartDay !== p.toDay) return;
    var receipt = st.receipts && st.receipts[p.id];
    if (!receipt || receipt.id !== p.id || receipt.fromTurn !== p.fromTurn || receipt.toTurn !== p.toTurn ||
        receipt.fromDay !== p.fromDay || receipt.toDay !== p.toDay || receipt.days !== p.days) return;
    if (c.lastMonthlyDay < p.toDay) c.lastMonthlyDay = p.toDay; // arch-ok TM.Clock aligns the monthly window to a settled turn
    if (c.lastInferenceDay < p.toDay) {
      c.lastInferenceDay = p.toDay; // arch-ok TM.Clock aligns the inference window to a settled turn
      c.remindedSeq = -1; // arch-ok TM.Clock clears only the previous interval reminder
      c.maxWarnedSeq = -1; // arch-ok TM.Clock clears only the previous interval warning
    }
  }

  function enable(G, opts) {
    if (_gm(G) === global.GM && TM.Referee?.Rehearsal?.partition?.()) return getState(G);
    G = _gm(G);
    if (!G) return null;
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
    _alignAfterTurn(G, c, day);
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
    stopTimer();
    _speed = 0;
    _waiting = false;
    _pendingDecisions.clear();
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
      speed: _speed,
      shichen: c ? c.shichen : 0,
      shichenName: SHICHEN.charAt(c ? c.shichen : 0) + '时',
      paused: _speed === 0,
      waitingForDecision: _waiting,
      busy: !!_stepOwner || !!_monthlyOwner || _loadInProgress() || !!(G && (G.busy || G._endTurnBusy)),
      settling: !!(_monthlyOwner && !_monthlyOwner.finished),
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
      lastPauseReason: _lastPauseReason
    };
  }

  // 仅供需要等答复的定时事项。普通事项可用已有常例，不登记等待。
  // 调用方交卷、取消或转交本地处理时 release；旧局的 release 不能碰新局。
  function _liveDecision(G, t) {
    var e = t.entry;
    return t.world === G && t.gen === _loadGen() && e.status === 'pending' && e.awaitingDecision === true &&
      e.payload === t.payload && e.basis === t.basis && e.day === t.day && e.shichen === t.shichen &&
      G.timeline?.entries?.includes(e) && TM.Timeline.checkBasis(G, e.basis).ok;
  }

  function holdDecision(G, id) {
    var entries = G && G.timeline && G.timeline.entries;
    var entry = entries && entries.find(function (e) {
      return e && e.id === id && e.kind === 'due' && e.status === 'pending' && Number.isInteger(e.shichen);
    });
    if (!entry || G !== _gm() || entry.shichen < 0 || entry.shichen >= SHICHEN.length) return null;
    ensure(G);
    entry.awaitingDecision = true; // arch-ok TM.Clock latches pending timeline work across save/load
    var ticket = { world: G, entry: entry, payload: entry.payload, basis: entry.basis,
      day: entry.day, shichen: entry.shichen, gen: _loadGen() };
    _pendingDecisions.set(id, ticket);
    return function release() {
      if (_pendingDecisions.get(id) !== ticket) return false;
      _pendingDecisions.delete(id);
      if (G !== _gm() || !_liveDecision(G, ticket)) return false;
      delete entry.awaitingDecision; // arch-ok TM.Clock clears the wait only after revalidation
      return true;
    };
  }

  function _decisionDistance(G) {
    var nearest = Infinity;
    if (!_pendingDecisions.size) return nearest;
    var now = _nowDay(G) * SHICHEN.length + G.clock.shichen;
    _pendingDecisions.forEach(function (t, id) {
      var e = t.entry;
      if (!_liveDecision(G, t)) {
        _pendingDecisions.delete(id);
        return;
      }
      nearest = Math.min(nearest, e.day * SHICHEN.length + e.shichen - now);
    });
    return nearest;
  }

  function _scheduleNext(expectedGen, expectedGM, continueCadence) {
    stopTimer();
    if (_speed <= 0 || _hasModalLocks()) return;
    // 按绝对截止时刻补偿取整误差。长时间挂起、忙碌、调速后重新起算，不补跑积压时辰。
    var period = SPEED_MS[_speed] / SHICHEN.length;
    if (_waiting) period = 100; // 只复查结果，不推进日历
    else if (_decisionDistance(expectedGM) <= 2) period = Math.max(period, 500);
    var now = Date.now();
    _nextTick = continueCadence && _nextTick <= now + period && _nextTick + period > now
      ? _nextTick + period : now + period;
    var delay = Math.max(1, Math.round(_nextTick - now));
    _timer = setTimeout(function () {
      _timer = null;
      var curG = _gm();
      if (_speed <= 0 || _hasModalLocks() || !curG || curG !== expectedGM || _loadGen() !== expectedGen) {
        if (curG !== expectedGM || _loadGen() !== expectedGen) {
          _resetRuntimeForWorldChange();
          _emit('clock:state', getState(curG));
        }
        return;
      }
      if (curG.busy || curG._endTurnBusy || _stepOwner || _monthlyOwner || _loadInProgress()) {
        _scheduleNext(expectedGen, expectedGM);
        return;
      }
      stepShichen(curG, { fromTimer: true }).then(function (res) {
        if (_gm() !== expectedGM || _loadGen() !== expectedGen) return;
        if (res && res.reason === 'decision-pending') {
          if (!_waiting) {
            _waiting = true;
            _emit('clock:state', getState(curG));
          }
          if (_timer == null) _scheduleNext(expectedGen, expectedGM);
          return;
        }
        if (_waiting) {
          _waiting = false;
          _emit('clock:state', getState(curG));
        }
        if (!res || !res.ok) {
          pause(res && res.reason ? res.reason : 'step-error');
          return;
        }
        if (_speed > 0 && !_hasModalLocks() && _gm() === expectedGM && _loadGen() === expectedGen) {
          if (_timer == null) _scheduleNext(expectedGen, expectedGM, true);
        }
      }, function (err) {
        if (_gm() !== expectedGM || _loadGen() !== expectedGen) return;
        pause('error');
        _emit('clock:error', { phase: 'day', error: err });
      });
    }, delay);
  }

  function setSpeed(speed, reason) {
    if (TM.Referee?.Rehearsal?.partition?.()) return getState(global.GM);
    var sp = Number(speed);
    if (!Number.isInteger(sp) || sp < 0 || sp > 5) sp = 0;
    var G = _gm();
    if (sp > 0) {
      if (!G) return getState(null);
      ensure(G);
      if (!G.clock.enabled) enable(G);
      if (G.busy || G._endTurnBusy || _monthlyOwner || _loadInProgress()) return getState(G);
      if (TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.pendingPlayerChoice === 'function' && TM.NPC.Meetings.pendingPlayerChoice()) {
        _lastPauseReason = { kind: 'interaction', detail: 'pending-meeting' };
        _emit('clock:pause', { reason: _lastPauseReason, state: getState(G) });
        return getState(G);
      }
      var curSpan = Math.max(0, _nowDay(G) - G.clock.lastInferenceDay);
      if (curSpan >= MAX_INTERVAL_DAYS && hasInferenceKey()) {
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
    _waiting = false;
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
      _waiting = false;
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
      if (G && G.clock && G.clock.enabled && !G.busy && !G._endTurnBusy && !_monthlyOwner) {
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
  var SKIP_GM_KEYS = { _indices: 1, _listeners: 1, _postTurnJobs: 1, _postTurnDetachedJobs: 1, _clockMonthlyBusy: 1 };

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

  function _restoreMonthlySnapshot(G, snap, detached) {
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
    if (detached) return; // 旧局回滚不得用全局入口重建新局索引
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

  function _countUnreadLetters(G) {
    var arr = (G && Array.isArray(G.letters)) ? G.letters : [];
    var route = arr.length && typeof _ltPlayerRoute === 'function' && _ltPlayerRoute(G);
    var n = 0;
    for (var i = 0; i < arr.length; i++) {
      var l = arr[i];
      if (!l || l._deliveryOutcome === 'recipient_unavailable') continue;
      var dir = route ? route.readable(l) : (l._npcInitiated && l.status !== 'traveling' ? 'in' : '');
      if (dir === 'in' && l._playerRead === false) n++;
      else if (dir === 'out' && l.status === 'returned' && l.reply && !l._replySeen && !l._replyRead) n++;
    }
    return n;
  }

  // ── 统一 30 日月结（无密钥可跑、节首→节尾、失败整月原子回滚）──
  async function _runMonthlySettlement(G, opts, step) {
    G = _gm(G);
    opts = opts || {};
    if (!G) return { ok: false, reason: 'no-game' };
    if (_monthlyOwner) return { ok: false, reason: 'monthly-busy' };
    // 已取得日拍所有权的月结是同一次推进；读档标志只挡新请求。
    if ((!step && _loadInProgress()) || (_stepOwner && _stepOwner !== step)) return { ok: false, reason: 'busy' };
    var c = ensure(G);
    var days = MONTHLY_DAYS;
    var t0 = Date.now();
    var snap = null;
    var paint = _monthlyPaint;
    var owner = _monthlyOwner = { gen: _loadGen(), world: _gm(), game: G, paint: paint };
    var lastPaint = 0;
    function ownsMonthly() { return _monthlyOwner === owner && _sameWorld(owner); }
    function assertWorld() { if (!ownsMonthly()) throw new Error('月结期间已切换存档'); }
    // 世界校验不依赖界面或让帧节流；无界面、甚至两次让帧之间也不能续跑旧局。
    async function checkpoint(label, force) {
      assertWorld();
      if (!paint || (!force && Date.now() - lastPaint < 48)) return;
      await paint(label);
      assertWorld();
      lastPaint = Date.now();
    }
    var interval = null;
    G._clockMonthlyBusy = true; // arch-ok TM.Clock monthly barrier lock
    _emit('clock:monthly:start', { day: _nowDay(G), turn: G.turn, monthlySeq: c.monthlySeq + 1, days: days });

    try {
      if (paint) await checkpoint('封存月初账目', true);
      assertWorld();
      snap = _captureMonthlySnapshot(G);
      if (paint) await checkpoint('核收钱粮');
      assertWorld();
      if (TM.SimTime && typeof TM.SimTime.prepareMonthly === 'function') {
        interval = TM.SimTime.prepareMonthly(G, days);
      }

      // 节首：统一按 30 日征收 + 固定支出 + 军源/区划汇总（不依赖 AI / 密钥）
      if (global.CascadeTax && typeof global.CascadeTax.collect === 'function') {
        global.CascadeTax.collect({ game: G, turnDays: days });
      }
      if (global.FixedExpense && typeof global.FixedExpense.collect === 'function') {
        global.FixedExpense.collect({ game: G, turnDays: days });
      }
      if (typeof global.syncMilitarySources === 'function') {
        global.syncMilitarySources(G);
      }
      if (global.IntegrationBridge && typeof global.IntegrationBridge.aggregateRegionsToVariables === 'function') {
        global.IntegrationBridge.aggregateRegionsToVariables();
      }
      if (typeof opts._faultInjector === 'function') opts._faultInjector('after-head', G);

      // 节尾：完整确定性系统管线（跳过已在日拍逐日推进的 regionMarch；精力平滑回复不重跳）
      if (paint) await checkpoint('核对各司簿册');
      assertWorld();
      if (typeof global._endTurn_updateSystems === 'function') {
        await global._endTurn_updateSystems(days / 360, '', {
          clockMonthly: true,
          monthlyCheckpoint: checkpoint,
          monthlyAssertWorld: assertWorld,
          days: days,
          silent: opts.silent !== false,
          skipSteps: { regionMarch: true }
        });
      } else {
        G.turn = (Number(G.turn) || 1) + 1; // arch-ok TM.Clock fallback monthly cycle increment when systems runner absent
        if (TM.SimTime && interval) TM.SimTime.commit(G, interval);
        if (typeof global._tmSyncGMCalendar === 'function') global._tmSyncGMCalendar(G, G.turn);
      }
      if (paint) await checkpoint('核定营造与人力');
      assertWorld();
      // 军工供应链 + 月末确定性尾步（营造/人才/州府状态/管线/人力/道官/总聚合/将领对账）
      if (global.TMArmory && typeof global.TMArmory.runTurn === 'function') {
        await Promise.resolve(global.TMArmory.runTurn(G, {}));
        assertWorld();
      }
      if (typeof global._tmRunEndTurnDeterministicTail === 'function') {
        await global._tmRunEndTurnDeterministicTail();
        assertWorld();
      }
      if (typeof opts._faultInjector === 'function') opts._faultInjector('after-tail', G);

      if (paint) await checkpoint('汇总本月变动');
      assertWorld();
      var curClock = ensure(G);
      curClock.lastMonthlyDay = _nowDay(G); // arch-ok TM.Clock commits completed monthly boundary
      curClock.monthlySeq = (Number(curClock.monthlySeq) || 0) + 1; // arch-ok TM.Clock increments monthly sequence
      curClock.lastMonthlyMs = Math.max(0, Date.now() - t0); // arch-ok TM.Clock records monthly duration

      owner.finished = true;

      var result = {
        ok: true,
        day: _nowDay(G),
        turn: G.turn,
        days: days,
        monthlySeq: curClock.monthlySeq,
        ms: curClock.lastMonthlyMs
      };
      _emit('clock:month', result);
      return result;
    } catch (err) {
      if (!ownsMonthly()) {
        if (snap && _gm() !== G) _restoreMonthlySnapshot(G, snap, true);
        return { ok: false, reason: 'world-changed' };
      }
      if (TM.SimTime && interval && typeof TM.SimTime.discardPrepared === 'function') {
        try { TM.SimTime.discardPrepared(G, interval); } catch (_dErr) { /* 回滚将覆写 _tmTime */ }
      }
      _restoreMonthlySnapshot(G, snap);
      owner.finished = true;
      _speed = 0;
      stopTimer();
      _lastPauseReason = { kind: 'error', detail: String((err && err.message) || err) };
      _emit('clock:error', { phase: 'monthly', error: err, state: getState(G) });
      if (opts.throwOnError !== false) throw err;
      return { ok: false, reason: 'monthly-failed', error: err };
    } finally {
      var notify = ownsMonthly();
      if (_releaseMonthly(owner)) {
        // 仍持有月结才收自己的进度；旧局不能替新局发状态。
        if (paint && paint === _monthlyPaint) paint(null);
        if (notify && _sameWorld(owner)) _emit('clock:state', getState(G));
      }
    }
  }

  // ── 日拍（每日推进 1 天）──
  function _collectTimelinePauses(ap, timelineResult, G, prevUnread, pauseReasons) {
    if (ap.invalidated && timelineResult.invalidated && timelineResult.invalidated.length > 0) {
      pauseReasons.push({ kind: 'invalidated', detail: timelineResult.invalidated });
    }
    if (ap.deadline && timelineResult.deadlines && timelineResult.deadlines.length > 0) {
      var dlHits = timelineResult.deadlines.filter(function (d) { return d && d.autoPause !== false; });
      if (dlHits.length > 0) pauseReasons.push({ kind: 'deadline', detail: dlHits });
    }
    if (ap.interaction) {
      var pendingMeet = !!(TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.pendingPlayerChoice === 'function' && TM.NPC.Meetings.pendingPlayerChoice());
      var importantArrivals = (timelineResult.arrivals || []).filter(function (a) { return a && a.autoPause; });
      if (pendingMeet) {
        pauseReasons.push({ kind: 'interaction', detail: 'pending-meeting' });
      } else if (importantArrivals.length > 0) {
        pauseReasons.push({ kind: 'interaction', detail: 'timeline-arrival', items: importantArrivals });
      } else if (_countUnreadLetters(G) > prevUnread) {
        pauseReasons.push({ kind: 'interaction', detail: 'new-letter' });
      }
    }
  }

  // 日内只处理到点的时间线项。普通时辰不读全局统计、不扫描人物。
  function _intraday(G, c, opts, step) {
    c.shichen += 1; // arch-ok TM.Clock owns time within the current day
    var day = _nowDay(G);
    var tick = { ok: true, day: day, shichen: c.shichen, shichenName: SHICHEN.charAt(c.shichen) + '时' };
    var entries = G.timeline && G.timeline.entries;
    if (entries && entries.length && entries[0] && entries[0].day <= day && TM.Timeline && TM.Timeline.advanceToDay &&
        entries.some(function (e) { return e && e.day <= day && e.shichen !== undefined && e.shichen <= c.shichen; })) {
      var before = _countUnreadLetters(G);
      var timeline = TM.Timeline.advanceToDay(G, day, { shichen: c.shichen, silent: !!opts.silent });
      if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };
      if (timeline && timeline.dueCount) {
        var reasons = [];
        _collectTimelinePauses(getAutoPause(G), timeline, G, before, reasons);
        if (reasons.length && (_speed > 0 || _speedBeforeModal > 0)) pause(reasons[0]);
        tick.timeline = timeline;
        tick.pauseReasons = reasons;
      }
    }
    if (_ownsStep(step)) _emit('clock:shichen', { day: day, shichen: tick.shichen, shichenName: tick.shichenName });
    return tick;
  }

  function stepShichen(G, opts) {
    return _step(G, opts, true);
  }

  function stepDay(G, opts) {
    return _step(G, opts, false);
  }

  async function _step(G, opts, singleSlot) {
    G = _gm(G);
    opts = opts || {};
    if (!G) return { ok: false, reason: 'no-game' };
    if (G === global.GM && TM.Referee?.Rehearsal?.partition?.()) return { ok: false, reason: 'rehearsal' };
    if (_stepOwner || _monthlyOwner || _loadInProgress() || G.busy || G._endTurnBusy) return { ok: false, reason: 'busy' };

    var step = _stepOwner = { gen: _loadGen(), world: _gm() };
    var result, taped = !!(TM.Actors && TM.Actors.on(G) && TM.TurnRecorder && TM.TurnRecorder.beat(true));   // 日拍里掷的骰进录制（演3）
    try {
      // 人物拿的主意（演2）：回来了的先记上账，读档、月结回滚后还没回来的重新等着
      if (TM.Actors) TM.Actors.resume(G);
      // 整日调用在同一把锁内兑现今日定时项；重入请求不排队，不得越过暂停点。
      if (!singleSlot && G.timeline && G.timeline.entries && G.timeline.entries.some(function (e) {
        return e && e.day === _nowDay(G) && e.shichen !== undefined;
      })) {
        var c = ensure(G);
        while (c.shichen < SHICHEN.length - 1) {
          var tick = await _advance(G, opts, true, step);
          if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };
          if (!tick.ok || (tick.pauseReasons && tick.pauseReasons.length)) return tick;
        }
      }
      result = await _advance(G, opts, singleSlot, step);
      return _ownsStep(step) ? result : { ok: false, reason: 'world-changed' };
    } finally {
      if (taped) TM.TurnRecorder.beat(false);
      if (_stepOwner === step) {
        var completedDay = _ownsStep(step) && result && result.ok && typeof result.toDay === 'number';
        _stepOwner = null;
        if (completedDay) {
          _kickCourierDecisions(G, opts, step, result);
          if (TM.Actors) TM.Actors.launch(G, { call: opts.call });   // 今天起算的，放锁以后才调模型
          if (_sameWorld(step)) _emit('clock:state', getState(G));
          // 让已就绪的回信继续落账；不等待模型或整个驿递任务。
          await Promise.resolve();
        }
      }
    }
  }

  // 正式日拍先投递、再结算时间线；决策在日拍解锁后异步发起。
  function _kickCourierDecisions(G, opts, step, result) {
    var courier = result.courier;
    var engine = TM.CourierLetters;
    if (!_sameWorld(step) || !courier || !Array.isArray(courier.pendingNpcDecisions) ||
        !courier.pendingNpcDecisions.length || opts.skipNpcDecisions === true ||
        !engine || typeof engine.kickPendingNpcDecisions !== 'function') return;
    try {
      var kicked = engine.kickPendingNpcDecisions(G, result.toDay, {
        P: opts.P || global.P,
        call: opts.call,
        worldCheck: function () { return _sameWorld(step); }
      });
      courier.npcDecisionKick = { started: !!(kicked && kicked.started), count: (kicked && kicked.count) || 0 };
    } catch (_decErr) {
      if (global.console && console.warn) console.warn('[TM.Clock] courier npc decision:', _decErr);
    }
  }

  async function _advance(G, opts, singleSlot, step) {
    if (G === global.GM && TM.Referee?.Rehearsal?.partition?.()) return { ok: false, reason: 'rehearsal' };
    if (G.busy || G._endTurnBusy) return { ok: false, reason: 'busy' };

    var c = ensure(G);
    if (!c.enabled) enable(G);
    if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };

    // 若现场约见正在等玩家作答，立即停钟并提示
    if (TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.pendingPlayerChoice === 'function' && TM.NPC.Meetings.pendingPlayerChoice()) {
      pause({ kind: 'interaction', detail: 'pending-meeting' });
      return { ok: false, reason: 'pending-meeting' };
    }
    var preSpan = Math.max(0, _nowDay(G) - c.lastInferenceDay);
    var enforceMax = preSpan >= MAX_INTERVAL_DAYS - 1 && (typeof opts.enforceMaxInterval === 'boolean' ? opts.enforceMaxInterval : hasInferenceKey());
    if (preSpan >= MAX_INTERVAL_DAYS && enforceMax) {
      pause({ kind: 'max-interval', detail: 'max-interval', daysSinceInference: preSpan });
      return { ok: false, reason: 'max-interval' };
    }

    if (_decisionDistance(G) <= 1) return { ok: false, reason: 'decision-pending' };
    if (singleSlot && c.shichen < SHICHEN.length - 1) return _intraday(G, c, opts, step);

    var t0 = Date.now();
    try {
      var prevBlocked = _snapshotBlockedMap(G);
      var prevUnread = _countUnreadLetters(G);

      // 1. 累计日序 +1（不加 GM.turn）
      var adv = (TM.SimTime && typeof TM.SimTime.advanceDay === 'function')
        ? TM.SimTime.advanceDay(G, 1)
        : { ok: true, fromDay: _nowDay(G), toDay: _nowDay(G) + 1, days: 1, turn: G.turn || 1 };
      var fromDay = adv.fromDay;
      var toDay = adv.toDay;
      c.shichen = 0; // arch-ok TM.Clock crosses the day boundary once at 子初

      if (typeof global._tmSyncGMCalendar === 'function') {
        try { global._tmSyncGMCalendar(G, G.turn); }
        catch (_calErr) { /* 历法镜像同步异常记告警不中断日拍 */ if (global.console && console.warn) console.warn('[TM.Clock] calendar sync:', _calErr); }
      }
      c.totalDaysWalked = (Number(c.totalDaysWalked) || 0) + 1; // arch-ok TM.Clock tracks walked days

      // 1b. 按日投信（演0：先于时间线到期投递今日到期信件；远端 NPC 酌覆在本拍释放锁后非阻塞触发，绝不卡死当日时间线）
      var courierResult = null;
      if (TM.CourierLetters && typeof TM.CourierLetters.stepDay === 'function') {
        try {
          courierResult = TM.CourierLetters.stepDay(G, toDay, { silent: opts.silent === true });
        } catch (_crErr) {
          if (global.console && console.warn) console.warn('[TM.Clock] courier:', _crErr);
        }
      }

      // 2. 时间线今日到期（5.3 第 2 步：到达 / 带日子的账兑现与依据核验 / 期限到期 / 地方状态按日到期）
      var timelineResult = { dueCount: 0, executed: [], arrivals: [], deadlines: [], invalidated: [] };
      if (TM.Timeline && typeof TM.Timeline.advanceToDay === 'function') {
        try {
          timelineResult = TM.Timeline.advanceToDay(G, toDay, { shichen: 0, silent: opts.silent === true }) || timelineResult;
        } catch (_tlErr) {
          if (global.console && console.warn) console.warn('[TM.Clock] timeline:', _tlErr);
        }
      }
      // 2b. 人物自己动（演2）：今天有什么到了谁手里，谁起算、谁照例应。只做账，不等模型
      if (TM.Actors) {
        try { TM.Actors.day(G, toDay, { timeline: timelineResult, call: opts.call }); }
        catch (_acErr) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(_acErr, 'clock:actors'); if (global.console && console.warn) console.warn('[TM.Clock] actors:', _acErr); }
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

      // 3. 人物赶路 / 官职赴任任期 / 科举倒计时（按 1 日推进）
      if (TM.NPC && TM.NPC.Meetings && typeof TM.NPC.Meetings.beforeTravelAdvance === 'function') {
        try { TM.NPC.Meetings.beforeTravelAdvance(); }
        catch (_mbErr) { /* 约见前置钩子异常不阻断赶路 */ }
      }
      if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };
      if (typeof global.advanceCharTravelByDays === 'function') {
        try { await Promise.resolve(global.advanceCharTravelByDays(1)); }
        catch (_trErr) { /* 人物赶路异常记录告警 */ if (global.console && console.warn) console.warn('[TM.Clock] travel:', _trErr); }
      }
      if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };
      if (TM.OfficeTenure && typeof TM.OfficeTenure.tick === 'function') {
        try { TM.OfficeTenure.tick(G, { toDay: toDay }); }
        catch (_otErr) { /* 任期推进异常记录告警 */ if (global.console && console.warn) console.warn('[TM.Clock] tenure:', _otErr); }
      }
      if (typeof global.advanceKejuByDays === 'function') {
        try { await Promise.resolve(global.advanceKejuByDays(1)); }
        catch (_kjErr) { /* 科举日推异常记录告警 */ if (global.console && console.warn) console.warn('[TM.Clock] keju:', _kjErr); }
      }

      if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };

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
      _collectTimelinePauses(ap, timelineResult, G, prevUnread, pauseReasons);

      // 7. 走满 30 日 → 自动执行统一月结
      var monthlyRan = false;
      var monthlyResult = null;
      var monthlyDue = (toDay - c.lastMonthlyDay) >= c.monthlyDays;
      if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };

      var autoInferTriggered = false;
      if (monthlyDue && !opts.skipMonthly) {
        monthlyResult = await _runMonthlySettlement(G, { silent: opts.silent !== false, throwOnError: !opts.fromTimer }, step);
        if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };
        if (monthlyResult && monthlyResult.reason === 'world-changed') return monthlyResult;
        monthlyRan = !!(monthlyResult && monthlyResult.ok);
        if (monthlyRan) {
          var mMode = getMonthlyMode(G);
          if (mMode === 'auto_infer') {
            var keyOk = typeof opts.hasKey === 'boolean' ? opts.hasKey : hasInferenceKey();
            if (keyOk) {
              autoInferTriggered = true;
              pauseReasons.push({ kind: 'auto-infer', detail: 'monthly-auto-infer' });
            } else {
              pauseReasons.push({ kind: 'monthly', detail: 'monthly-auto-infer-nokey' });
            }
          } else if (mMode === 'pause' && ap.monthly) {
            pauseReasons.push({ kind: 'monthly', detail: 'monthly-complete' });
          }
        }
      }

      // 8. 满三节（90 日）温和提醒与 180 日上限强制停钟（总纲 5.7）
      var postDay = _nowDay(G);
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

      if (pauseReasons.length > 0 && (_speed > 0 || _speedBeforeModal > 0)) {
        pause(pauseReasons[0]);
      }

      if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };
      var dayResult = {
        ok: true,
        fromDay: fromDay,
        toDay: postDay,
        turn: G.turn,
        courier: courierResult,
        timeline: timelineResult,
        armiesMoved: armiesMoved,
        marchMoved: marchMoved,
        newBlocked: newBlocked,
        monthlyRan: monthlyRan,
        monthlyResult: monthlyResult,
        autoInferTriggered: autoInferTriggered,
        reminder: reminderHit,
        pauseReasons: pauseReasons,
        ms: Math.max(0, Date.now() - t0)
      };
      _emit('clock:shichen', { day: postDay, shichen: 0, shichenName: '子时' });
      if (_ownsStep(step)) _emit('clock:day', dayResult);
      if (_ownsStep(step) && autoInferTriggered) _emit('clock:auto-infer', { day: postDay, monthlySeq: c.monthlySeq, scale: estimateInferenceScale(G) });
      return dayResult;
    } catch (err) {
      if (!_ownsStep(step)) return { ok: false, reason: 'world-changed' };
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
      shichen: c.shichen,
      shichenName: SHICHEN.charAt(c.shichen) + '时',
      fromDay: c.lastInferenceDay,
      toDay: day,
      elapsedDays: Math.max(0, day - c.lastInferenceDay),
      inferenceSeq: c.inferenceSeq,
      monthlySeq: c.monthlySeq,
      scale: estimateInferenceScale(G)
    };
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
    _waiting = false;
    _pendingDecisions.clear();
    _stepOwner = null;
    var monthly = _monthlyOwner;
    if (monthly) _releaseMonthly(monthly);
    _lastPauseReason = null;
    _modalLocks = Object.create(null);
    _speedBeforeModal = 0;
    if (monthly && monthly.paint && monthly.paint === _monthlyPaint) monthly.paint(null);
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
    stepShichen: stepShichen,
    isAdvancing: isAdvancing,
    holdDecision: holdDecision,
    runMonthlySettlement: function (G, opts) { return _runMonthlySettlement(G, opts); },
    setMonthlyPaint: function (fn) { _monthlyPaint = typeof fn === 'function' ? fn : null; },
    getInferenceWindow: getInferenceWindow,
    markInferenceDone: markInferenceDone,
    on: on,
    off: off,
    _resetRuntimeForWorldChange: _resetRuntimeForWorldChange
  };
})(typeof window !== 'undefined' ? window : globalThis);
