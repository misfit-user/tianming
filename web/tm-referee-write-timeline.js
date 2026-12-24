// tm-referee-write-timeline.js — 裁判的写口：排未来（推演两分·M1）
//
// 通用未来排期、改判与撤销：经 TM.Timeline.applyInferenceDirectives 落账（recordUnapplied: false，
// 拒绝理由当场回到回执，不污染旧式落空表）。
// 约束：
//   · 只排未来（至多 MAX_HORIZON_DAYS=30 日），路程由 TM.Timeline 按舆图自动兜底；
//   · 保留 case-review:* 前缀专归 case_review，禁止通用排期代立、改判或撤销待决弹章复核；
//   · 禁止塞入裸 aiChanges 绕过裁判写口，只收展示/回案说明（eventText、overdueNote）与合法前提（basis）；
//   · 改判与撤销走先看后写（timeline:编号）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-timeline.js 要装在 tm-referee-writes.js 之后');

  var W = Referee.Writes;
  var VALID_ACTIONS = ['schedule', 'reschedule', 'cancel'];
  var VALID_KINDS = ['due', 'deadline', 'arrival'];
  var VALID_VIS = ['public', 'hidden'];
  var CASE_REVIEW_PREFIX = 'case-review:';
  var TITLE_MAX = 80;
  var SUMMARY_MAX = 300;
  var NOTE_MAX = 200;
  var BASIS_MAX = 10;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  function isReservedId(id) { return str(id).indexOf(CASE_REVIEW_PREFIX) === 0; }

  function nowDay(game) {
    if (TM.SimTime && typeof TM.SimTime.now === 'function') return Number(TM.SimTime.now(game)) || 0;
    if (typeof global.getCurrentGameDay === 'function') return Number(global.getCurrentGameDay()) || 0;
    return Math.max(0, (Number(game && game.turn) || 1) - 1) * 30;
  }

  function findPending(game, id) {
    var api = TM.Timeline;
    if (!api || typeof api.listPending !== 'function') return null;
    var key = str(id);
    if (!key || isReservedId(key)) return null;
    var list = api.listPending(game);
    for (var i = 0; i < list.length; i++) {
      if (list[i] && str(list[i].id) === key) return list[i];
    }
    return null;
  }

  function view(ref) {
    var id = str(ref);
    if (!id || isReservedId(id)) return null;
    var entry = findPending(global.GM, id);
    if (!entry) return null;
    var visText = entry.visibility === 'public' ? '公开' : '隐秘';
    var text = '排期〔' + entry.id + '〕第 ' + entry.day + ' 日（' + entry.kind + '/' + visText + '）：' +
      str(entry.title) + (str(entry.summary) && str(entry.summary) !== str(entry.title) ? '——' + str(entry.summary) : '');
    var signature = JSON.stringify([entry.id, entry.day, entry.kind, entry.visibility, entry.title, entry.summary, !!entry.autoPause, entry.basis || []]);
    return { key: 'timeline:' + entry.id, id: entry.id, entry: entry, text: text, signature: signature };
  }

  function validateBasis(basis) {
    if (basis === undefined) return { ok: true, list: undefined };
    if (!Array.isArray(basis)) return { ok: false, reason: 'basis 须为前提条件列表' };
    if (basis.length > BASIS_MAX) return { ok: false, reason: '前提条件至多 ' + BASIS_MAX + ' 条' };
    var clean = [];
    for (var i = 0; i < basis.length; i++) {
      var b = basis[i];
      if (!b || typeof b !== 'object' || Array.isArray(b)) {
        return { ok: false, reason: '第 ' + (i + 1) + ' 条前提须为对象' };
      }
      if (!str(b.type)) return { ok: false, reason: '第 ' + (i + 1) + ' 条前提缺 type' };
      var keys = Object.keys(b);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        if (k.charAt(0) === '_' || /^(?:__proto__|prototype|constructor)$/i.test(k)) {
          return { ok: false, reason: '前提字段不合法：' + k };
        }
        var v = b[k];
        if (v !== null && typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
          return { ok: false, reason: '前提「' + k + '」只收标量值' };
        }
      }
      clean.push(JSON.parse(JSON.stringify(b)));
    }
    return { ok: true, list: clean };
  }

  function lookTimeline(input, kit, how) {
    var api = TM.Timeline;
    if (!api || typeof api.applyInferenceDirectives !== 'function') {
      return stop('时间线落账器未装上（TM.Timeline），这笔不落');
    }
    var action = str(input.action);
    if (VALID_ACTIONS.indexOf(action) < 0) {
      return stop('action 只能是：' + VALID_ACTIONS.join('、'));
    }
    var g = kit.world();
    var curDay = nowDay(g);
    var horizon = Number(api.MAX_HORIZON_DAYS) || 30;
    var id = str(input.id);

    if (id && isReservedId(id)) {
      return stop('「' + id + '」属待决弹章专用复核期限，不可经通用排期写入、改判或撤销（请用 case_review）');
    }

    if (action === 'cancel') {
      if (!id) return stop('撤销排期须写明原排期编号（id）');
      var reason = str(input.reason);
      if (!reason || reason.length > NOTE_MAX) return stop('撤销须写明缘由（1 至 ' + NOTE_MAX + ' 字）');
      var target = view(id);
      if (!target) return stop('未找到待兑现的排期「' + id + '」（可能已兑现、已撤销或不存在），不能撤销');
      return {
        keys: [target.key],
        action: 'cancel',
        target: target,
        directive: { action: 'cancel', id: id, reason: reason }
      };
    }

    var hasDay = input.day !== undefined;
    var hasAfter = input.afterDays !== undefined;
    if (hasDay && hasAfter) return stop('day 与 afterDays 只写一样，免生歧义');

    var basisCheck = validateBasis(input.basis);
    if (!basisCheck.ok) return stop(basisCheck.reason);

    if (input.kind !== undefined && VALID_KINDS.indexOf(str(input.kind)) < 0) {
      return stop('kind 只能是：' + VALID_KINDS.join('、'));
    }
    if (input.visibility !== undefined && VALID_VIS.indexOf(str(input.visibility)) < 0) {
      return stop('visibility 只能是：' + VALID_VIS.join('、'));
    }
    if (input.minTravelDays !== undefined && (!Number.isInteger(input.minTravelDays) || input.minTravelDays < 0 || input.minTravelDays > horizon)) {
      return stop('minTravelDays 须为 0 至 ' + horizon + ' 的整数');
    }
    if (input.title !== undefined && (!str(input.title) || str(input.title).length > TITLE_MAX)) {
      return stop('title 须为 1 至 ' + TITLE_MAX + ' 字');
    }
    if (input.summary !== undefined && str(input.summary).length > SUMMARY_MAX) {
      return stop('summary 不可超过 ' + SUMMARY_MAX + ' 字');
    }
    if (input.eventText !== undefined && str(input.eventText).length > NOTE_MAX) {
      return stop('eventText 不可超过 ' + NOTE_MAX + ' 字');
    }
    if (input.overdueNote !== undefined && str(input.overdueNote).length > 120) {
      return stop('overdueNote 不可超过 120 字');
    }

    var targetDay = NaN;
    if (hasDay) {
      if (!Number.isInteger(input.day)) return stop('day 须为整数游戏日');
      targetDay = input.day;
    } else if (hasAfter) {
      if (!Number.isInteger(input.afterDays)) return stop('afterDays 须为整数');
      targetDay = curDay + input.afterDays;
    }

    if (action === 'schedule') {
      if (!hasDay && !hasAfter) return stop('新增排期须写明 afterDays 或 day');
      if (targetDay < curDay + 1) return stop('排未来只排未来之日（须至少在当前第 ' + curDay + ' 日之后，即第 ' + (curDay + 1) + ' 日起）');
      if (targetDay > curDay + horizon) return stop('超出排演期上限（当前第 ' + curDay + ' 日，至多排至第 ' + (curDay + horizon) + ' 日），留待下次推演');
      var title = str(input.title);
      if (!title) return stop('新增排期须写明 title');
      var payload = null;
      if (str(input.eventText) || str(input.overdueNote)) {
        payload = {};
        if (str(input.eventText)) payload.eventText = str(input.eventText);
        if (str(input.overdueNote)) payload.overdueNote = str(input.overdueNote);
      }
      var dir = {
        action: 'schedule',
        day: targetDay,
        kind: str(input.kind) || 'due',
        title: title,
        summary: str(input.summary) || title,
        visibility: str(input.visibility) || 'hidden',
        source: {
          matterId: how.matter.id,
          matterOrigin: str(how.matter.originId),
          volume: 'referee-timeline',
          quote: str(input.reason).slice(0, 120)
        }
      };
      if (id) dir.id = id;
      if (typeof input.autoPause === 'boolean') dir.autoPause = input.autoPause;
      if (basisCheck.list) dir.basis = basisCheck.list;
      if (payload) dir.payload = payload;
      if (str(input.fromRegion)) dir.fromRegion = str(input.fromRegion);
      if (str(input.toRegion)) dir.toRegion = str(input.toRegion);
      if (typeof input.urgent === 'boolean') dir.urgent = input.urgent;
      if (input.minTravelDays !== undefined) dir.minTravelDays = input.minTravelDays;
      return { keys: [], action: 'schedule', requestedDay: targetDay, curDay: curDay, directive: dir };
    }

    // reschedule
    if (!id) return stop('改判排期须写明原排期编号（id）');
    var prev = view(id);
    if (!prev) return stop('未找到待兑现的排期「' + id + '」（可能已兑现、已撤销或不存在），不能改判');
    if (hasDay || hasAfter) {
      if (targetDay < curDay) return stop('改判日期不能早于当前第 ' + curDay + ' 日');
      if (targetDay > curDay + horizon) return stop('改判日期超出排演期上限（至多第 ' + (curDay + horizon) + ' 日），留待下次推演');
    }
    var rDir = { action: 'reschedule', id: id };
    var hasField = false;
    if (hasDay || hasAfter) { rDir.day = targetDay; hasField = true; }
    if (input.title !== undefined) { rDir.title = str(input.title); hasField = true; }
    if (input.summary !== undefined) { rDir.summary = str(input.summary); hasField = true; }
    if (input.visibility !== undefined) { rDir.visibility = str(input.visibility); hasField = true; }
    if (typeof input.autoPause === 'boolean') { rDir.autoPause = input.autoPause; hasField = true; }
    if (basisCheck.list !== undefined) { rDir.basis = basisCheck.list; hasField = true; }
    if (str(input.eventText) || str(input.overdueNote)) {
      var nextPayload = prev.entry.payload && typeof prev.entry.payload === 'object' ? JSON.parse(JSON.stringify(prev.entry.payload)) : {};
      // 只合并本次允许提交的两段记事文字；旧条目已登记的兑现动作原样保留。
      if (str(input.eventText)) nextPayload.eventText = str(input.eventText);
      if (str(input.overdueNote)) nextPayload.overdueNote = str(input.overdueNote);
      rDir.payload = nextPayload;
      hasField = true;
    }
    if (str(input.fromRegion)) rDir.fromRegion = str(input.fromRegion);
    if (str(input.toRegion)) rDir.toRegion = str(input.toRegion);
    if (typeof input.urgent === 'boolean') rDir.urgent = input.urgent;
    if (input.minTravelDays !== undefined) rDir.minTravelDays = input.minTravelDays;
    if (!hasField) return stop('改判须至少给出一项变更（day/afterDays、title、summary、visibility、autoPause、basis 或 eventText）');
    return {
      keys: [prev.key],
      action: 'reschedule',
      previousDay: prev.entry.day,
      previousTitle: prev.entry.title,
      requestedDay: isFinite(targetDay) ? targetDay : prev.entry.day,
      directive: rDir
    };
  }

  function runTimeline(input, kit, how) {
    var lk = how.look;
    var r = kit.applyTimelineDirective(lk.directive, { recordUnapplied: false });
    if (!r.ok) return { ok: false, reason: r.reason };
    var ap = r.applied;

    if (lk.action === 'cancel') {
      return {
        ok: true,
        changed: true,
        text: '已撤销排期〔' + ap.id + '〕（原定第 ' + lk.target.entry.day + ' 日「' + lk.target.entry.title + '」），缘由：「' + lk.directive.reason + '」。',
        entry: { action: 'cancel', id: ap.id, title: lk.target.entry.title, oldDay: lk.target.entry.day, reason: lk.directive.reason }
      };
    }

    if (lk.action === 'schedule') {
      var shifted = ap.day > lk.requestedDay ? '（按路程顺延自第 ' + lk.requestedDay + ' 日）' : '';
      var visLabel = lk.directive.visibility === 'public' ? '公开·入公开时间线' : '隐秘·不入公开史录';
      return {
        ok: true,
        changed: true,
        text: '已排定未来事项〔' + ap.id + '〕「' + ap.title + '」：定于第 ' + ap.day + ' 日' + shifted +
          '（' + lk.directive.kind + '/' + visLabel + '）。',
        entry: { action: 'schedule', id: ap.id, day: ap.day, kind: lk.directive.kind, title: ap.title, visibility: lk.directive.visibility }
      };
    }

    var after = view(ap.id);
    var shiftNote = ap.day > lk.requestedDay ? '（按路程顺延自第 ' + lk.requestedDay + ' 日）' : '';
    return {
      ok: true,
      changed: true,
      text: '已改判排期〔' + ap.id + '〕：第 ' + lk.previousDay + ' 日 → 第 ' + ap.day + ' 日' + shiftNote +
        (after ? '；现为「' + after.entry.title + '」。' : '。'),
      entry: { action: 'reschedule', id: ap.id, oldDay: lk.previousDay, day: ap.day, title: after ? after.entry.title : lk.previousTitle }
    };
  }

  W.define({
    name: 'timeline',
    field: 'timeline_schedules',
    description: '排未来：安排未来 1 至 30 日内的待兑现事项（schedule）、改判未到日排期（reschedule）或撤销未到日排期（cancel）。按路程自动校核最早到达日；改判与撤销须先看该排期（timeline:编号）。明颁朝廷令旨的期限或公开调运应明写 visibility="public" 以便入公开时间线与史录；暗查密谋用 hidden（缺省）。不可代立或改动待决弹章复核（case-review:*）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: VALID_ACTIONS, description: 'schedule 新增排期；reschedule 改判；cancel 撤销。' },
        id: { type: 'string', description: '排期编号：reschedule/cancel 必填；schedule 可省（自动生成），禁以 case-review: 开头。' },
        afterDays: { type: 'integer', description: '几日后兑现（与 day 二选一）。' },
        day: { type: 'integer', description: '目标游戏日（与 afterDays 二选一）。' },
        kind: { type: 'string', enum: VALID_KINDS, description: '排期类型：due 到期事件（缺省）、deadline 期限回案、arrival 人物/文书到达。' },
        title: { type: 'string', description: '标题（80 字以内；schedule 必填）。' },
        summary: { type: 'string', description: '概要（300 字以内）。' },
        visibility: { type: 'string', enum: VALID_VIS, description: '公开（public：朝廷明令、公文回报期限、公开行军/调运等天下或当事方可知事项，入公开时间线与公开史录）或隐秘（hidden，缺省：暗查、密谋、私下动向，绝不泄入公开史录）。' },
        autoPause: { type: 'boolean', description: '到日是否自动暂停日拍。' },
        fromRegion: { type: 'string', description: '起运地块编号或名称（用于按路程校核最早到达日）。' },
        toRegion: { type: 'string', description: '目的地块编号或名称（与 fromRegion 配对）。' },
        urgent: { type: 'boolean', description: '是否急递（用于路程算日）。' },
        minTravelDays: { type: 'integer', description: '最少在途日数。' },
        basis: { type: 'array', description: '兑现前提条件列表（至多 10 条对象，每条须含 type）。' },
        eventText: { type: 'string', description: '到日兑现时的简洁记事（200 字以内）。' },
        overdueNote: { type: 'string', description: '期限到期的回案说明（120 字以内）。' },
        reason: { type: 'string', description: '撤销或排期依据说明（cancel 必填）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['action']
    },
    look: lookTimeline,
    run: runTimeline
  });

  Referee.TimelineWrite = { view: view };
})(typeof window !== 'undefined' ? window : globalThis);
