// 裁判 W08：只为真实的公开待决弹章立复核期限；时间线到日再核，只回案、不处置。
(function(global) {
  'use strict';
  var TM = global.TM;
  var W = TM.Referee.Writes;

  function stop(reason) { return { stop: { ok: false, reason: reason } }; }

  W.define({
    name: 'case_review',
    field: 'timeline_schedules',
    description: '给吏治·待决弹章中的一件已公开且未决的案子立限期复核，须先看该案（caseReview:原案编号）。只进到期回案，不审结、不处置；每件只排一次。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        caseId: { type: 'string', description: '待决弹章的原案编号，不是裁判案单编号。' },
        afterDays: { type: 'integer', minimum: 1, maximum: 30, description: '几日后复核。' },
        matter: { type: 'string', description: '归入哪个正在办理的案单条目，可缺省为调卷中的条目。' }
      },
      required: ['caseId', 'afterDays']
    },
    look: function(input, kit) {
      if (Object.keys(input).some(function(k) { return k !== 'caseId' && k !== 'afterDays' && k !== 'matter'; })) {
        return stop('复核只收原案编号、日限和案单编号，不收处置、条件或自定义排期字段');
      }
      var api = TM.Timeline;
      if (!api || typeof api.caseReviewView !== 'function') return stop('复核期限落账器未装上');
      if (!Number.isSafeInteger(input.afterDays) || input.afterDays < 1 || input.afterDays > api.MAX_HORIZON_DAYS) {
        return stop('复核日期须在 1 至 ' + api.MAX_HORIZON_DAYS + ' 日后');
      }
      var row = api.caseReviewView(kit.world(), input.caseId);
      if (!row) return stop('未找到可核验的公开待决弹章，不能立复核期限');
      return { keys: ['caseReview:' + row.id], row: row };
    },
    run: function(input, kit, how) {
      var row = how.look.row;
      var r = kit.scheduleCaseReview(row.id, row.signature, input.afterDays, how.matter.id);
      if (!r.ok) return { ok: false, reason: r.reason };
      return { ok: true, changed: true, text: '已为「' + row.title + '」立第 ' + r.entry.day + ' 日复核期限〔' + r.id + '〕，只交回案，未处置原案。',
        entry: { caseId: row.id, timelineId: r.id, after: r.entry.day } };
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
