// Cumulative simulation time. GM keeps the clock; this module owns its writes.
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  var eventRead = null;
  function fail(reason) { var e = new Error(reason); e.code = 'WORLD_TIME_INVALID'; throw e; }
  function configuredDays() {
    var t = root.P && root.P.time || {}, d = Number(t.daysPerTurn);
    if (!(d > 0)) d = t.perTurn === 'custom' ? Number(t.customDays) : ({ '1d': 1, '1w': 7, '1m': 30, '1s': 90, '1y': 365 })[t.perTurn] || parseInt(t.perTurn, 10) || 30;
    return Number.isFinite(d) && d > 0 ? d : 30;
  }
  function read(g) {
    g = g || root.GM; var s = g && g._tmTime;
    if (s && (s.version !== 1 || !Number.isFinite(s.currentDay) || !Array.isArray(s.segments))) fail('unsupported_or_invalid_simulation_clock');
    return s || null;
  }
  function ensure(g) {
    g = g || root.GM; if (!g) fail('simulation_world_missing');
    var s = read(g); if (s) return s;
    var t = Number(g.turn || 1), d = configuredDays();
    // Missing historical steps remain explicitly approximate. No past effects run.
    s = { version: 1, currentDay: Math.max(0, t - 1) * d, turn: t,
      legacy: { throughTurn: t, daysPerTurn: d, source: 'legacy_turn_contract', historyQuality: t > 1 ? 'unknown_step_history' : 'opening' },
      segments: [{ startTurn: t, startDay: Math.max(0, t - 1) * d, daysPerTurn: d }], receipts: {} };
    g._tmTime = s; return s;
  }
  function now(g) {
    g = g || root.GM; var s = read(g);
    if (eventRead && eventRead.world === g) return eventRead.day;
    return s ? s.currentDay : Math.max(0, Number(g && g.turn || 1) - 1) * configuredDays();
  }
  // A synchronous read scope for an event inside an already committed interval.
  // It never rewinds the world clock or grants permission to write an action.
  function atCommittedEvent(g, day, fn) {
    var s = read(g), p = s && s.pending;
    if (!p || p.status !== 'committed' || !Number.isFinite(day) || day < p.fromDay || day > p.toDay || typeof fn !== 'function') return false;
    var previous = eventRead; eventRead = { world: g, day: day };
    try { var value = fn(); if (value && typeof value.then === 'function') fail('async_simulation_event_forbidden'); return value; }
    finally { eventRead = previous; }
  }
  function dayAtTurn(g, turn) {
    g = g || root.GM; var s = read(g), t = Number(turn || 1);
    if (!s) return Math.max(0, t - 1) * configuredDays();
    if (t === s.turn) return s.currentDay;
    if (t < s.legacy.throughTurn) return Math.max(0, t - 1) * s.legacy.daysPerTurn;
    var segment = s.segments[0];
    s.segments.forEach(function (v) { if (v.startTurn <= t) segment = v; });
    var forecastStep = (g && g.clock && g.clock.enabled) ? (Number(g.clock.monthlyDays) || 30) : configuredDays();
    if (t > s.turn) return s.currentDay + (t - s.turn) * forecastStep; // Explicit forecast only.
    return segment.startDay + (t - segment.startTurn) * segment.daysPerTurn;
  }
  function lockedDays(g) {
    g = g || root.GM; var s = read(g), p = s && s.pending;
    if (!p) return null;
    if (p.status === 'prepared' && Number(g.turn) === p.fromTurn) return p.days;
    if (p.status === 'committed' && Number(g.turn) === p.toTurn && (g._endTurnBusy || g._endTurnCommitPending || g._clockMonthlyBusy)) return p.days;
    return null;
  }
  function monthlyLockedDays(g) {
    g = g || root.GM; var s = read(g), p = s && s.pending;
    if (!p || p.kind !== 'monthly') return null;
    if (p.status === 'prepared' && Number(g.turn) === p.fromTurn) return p.days;
    if (p.status === 'committed' && Number(g.turn) === p.toTurn && g._clockMonthlyBusy) return p.days;
    return null;
  }
  function isMonthlyLocked(g) {
    return monthlyLockedDays(g) != null;
  }
  function advanceDay(g, deltaDays) {
    g = g || root.GM; var s = ensure(g);
    var d = deltaDays == null ? 1 : Number(deltaDays);
    if (!Number.isFinite(d) || d <= 0) fail('invalid_day_advance');
    if (s.pending && s.pending.status === 'prepared') fail('cannot_advance_day_during_prepared_interval');
    if (typeof s.cycleStartDay !== 'number' || !Number.isFinite(s.cycleStartDay)) s.cycleStartDay = s.currentDay;
    var fromDay = s.currentDay;
    s.currentDay = fromDay + d;
    return { ok: true, fromDay: fromDay, toDay: s.currentDay, days: d, turn: s.turn };
  }
  function prepareMonthly(g, monthlyDays) {
    g = g || root.GM; var s = ensure(g), t = Number(g.turn || 1);
    if (s.turn !== t) fail('simulation_turn_clock_mismatch');
    if (s.pending && s.pending.status === 'prepared') return s.pending;
    var d = (Number(monthlyDays) > 0 && Number.isFinite(Number(monthlyDays))) ? Number(monthlyDays) : 30;
    var cycleStart = (typeof s.cycleStartDay === 'number' && Number.isFinite(s.cycleStartDay))
      ? s.cycleStartDay : Math.max(0, s.currentDay - d);
    s.pending = {
      id: 'monthly:' + t + ':' + s.currentDay,
      kind: 'monthly',
      fromTurn: t,
      toTurn: t + 1,
      fromDay: s.currentDay,
      toDay: s.currentDay,
      cycleStartDay: cycleStart,
      days: d,
      status: 'prepared',
      requestedEndDay: s.currentDay,
      choiceBoundary: null
    };
    return s.pending;
  }
  function prepare(g) {
    g = g || root.GM; var s = ensure(g), t = Number(g.turn || 1);
    if (s.turn !== t) fail('simulation_turn_clock_mismatch');
    if (s.pending && s.pending.status === 'prepared') return s.pending;
    var requestedEnd = s.continuationEndDay > s.currentDay ? s.continuationEndDay : s.currentDay + configuredDays();
    var meetings = TM.NPC && TM.NPC.Meetings;
    var boundary = meetings && meetings.nextPlayerBoundary ? meetings.nextPlayerBoundary(s.currentDay, requestedEnd) : null;
    var toDay = boundary ? boundary.day : requestedEnd, days = toDay - s.currentDay;
    s.pending = { id: 'time:' + t, fromTurn: t, toTurn: t + 1, fromDay: s.currentDay, toDay: toDay, days: days, status: 'prepared', requestedEndDay: requestedEnd, choiceBoundary: boundary };
    return s.pending;
  }
  function commit(g, interval) {
    g = g || root.GM; var s = ensure(g), p = s.pending;
    if (!interval || !p || interval.id !== p.id || interval.fromDay !== p.fromDay || interval.toDay !== p.toDay) fail('simulation_interval_mismatch');
    if (s.receipts[p.id]) return { ok: true, duplicate: true, interval: s.receipts[p.id] };
    if (s.currentDay !== p.fromDay || s.turn !== p.fromTurn || (Number(g.turn) !== p.fromTurn && Number(g.turn) !== p.toTurn)) fail('simulation_interval_stale');
    var last = s.segments[s.segments.length - 1];
    if (p.kind === 'monthly') {
      var segStart = (typeof p.cycleStartDay === 'number' && Number.isFinite(p.cycleStartDay)) ? p.cycleStartDay : p.fromDay;
      var projected = last.startDay + (p.fromTurn - last.startTurn) * last.daysPerTurn;
      if (last.daysPerTurn !== p.days || projected !== segStart) {
        s.segments.push({ startTurn: p.fromTurn, startDay: segStart, daysPerTurn: p.days });
      }
      s.currentDay = p.toDay; s.turn = p.toTurn; s.cycleStartDay = p.toDay; p.status = 'committed';
      var afterLast = s.segments[s.segments.length - 1];
      var projectedNext = afterLast.startDay + (p.toTurn - afterLast.startTurn) * afterLast.daysPerTurn;
      if (projectedNext !== p.toDay) {
        s.segments.push({ startTurn: p.toTurn, startDay: p.toDay, daysPerTurn: p.days });
      }
      delete s.continuationEndDay;
    } else {
      if (last.daysPerTurn !== p.days) s.segments.push({ startTurn: p.fromTurn, startDay: p.fromDay, daysPerTurn: p.days });
      s.currentDay = p.toDay; s.turn = p.toTurn; s.cycleStartDay = p.toDay; p.status = 'committed';
      if (p.requestedEndDay > p.toDay) s.continuationEndDay = p.requestedEndDay;
      else delete s.continuationEndDay;
    }
    s.receipts[p.id] = { id: p.id, fromTurn: p.fromTurn, toTurn: p.toTurn, fromDay: p.fromDay, toDay: p.toDay, days: p.days };
    return { ok: true, interval: s.receipts[p.id] };
  }
  function discardPrepared(g, interval) {
    g = g || root.GM; var s = read(g), p = s && s.pending;
    if (!p || !interval || p.id !== interval.id || p.status !== 'prepared') return false;
    delete s.pending; return true;
  }
  TM.SimTime = { version: 1, read: read, ensure: ensure, now: now, dayAtTurn: dayAtTurn, prepare: prepare, prepareMonthly: prepareMonthly,
    advanceDay: advanceDay, commit: commit, discardPrepared: discardPrepared, lockedDays: lockedDays,
    monthlyLockedDays: monthlyLockedDays, isMonthlyLocked: isMonthlyLocked, configuredDays: configuredDays, atCommittedEvent: atCommittedEvent };
  if (root.GameHooks) root.GameHooks.on('enterGame:after', function () { if (root.GM) ensure(root.GM); }, 5);
})(typeof window !== 'undefined' ? window : globalThis);
