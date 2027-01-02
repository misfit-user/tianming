// tm-referee-write-exam.js — 裁判的写口：开科、停办（推演两分，规划稿 0.7）
//
// 从前到没到期、该不该开，收尾时另问一次模型；武举、童子科照骰子请开。裁判开着时程序只摆条件（kejuSigns），开不开由他判、在这里落。
// 开了以后的考程（县试到放榜）照旧按日子走，主考、题目、名次照旧由玩家或主考定；中了的人授什么官，用 office。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {}, W = Referee.Writes;
  if (!W) throw new Error('tm-referee-write-exam.js 要装在 tm-referee-writes.js 之后');

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  var SLOT = { 正科: 'currentExam', 恩科: 'currentEnke' };
  function open(name) { var e = (global.P.keju || {})[SLOT[name]]; return e && e.stage !== 'finished' ? e : null; }

  function standing(g) { var rows = typeof global.kejuSigns === 'function' && global.P && global.P.keju ? global.kejuSigns(g) : []; return rows.length ? { key: 'examination:' + rows[0], text: rows.join('；') } : null; }

  W.defineThing('examination', function(_ref, kit) { return standing(kit.world()); });
  W.define({
    name: 'examination', field: 'examination', census: false,
    description: '开科（正科、恩科）和停办。先看 examination:now。开了，考程从头一级按日子自己走到放榜，派主考、出题、定名次归玩家；科举停着的，开正科就是复科。' +
      '花多少钱用 treasury，士林怎么看用 edit，各落各的。武举、童子科不在这里：要开，用 message 让该管的衙门上本请旨。',
    parameters: { type: 'object', additionalProperties: false, required: ['kind', 'exam', 'reason'], properties: {
      kind: { type: 'string', enum: ['开科', '停办'] }, exam: { type: 'string', enum: Object.keys(SLOT) },
      reason: { type: 'string', description: '奉谁的令、为什么，4 到 120 字' }, matter: W.MATTER
    } },
    look: function(input, kit) {
      var kind = str(input.kind), name = str(input.exam), why = str(input.reason), now = SLOT[name] && open(name), seen = standing(kit.world());
      if (!global.P || !global.P.keju || typeof global.startKejuExam !== 'function') return stop('这一局没有科举');
      if (!SLOT[name]) return stop('exam 写正科或恩科');
      if (why.length < 4 || why.length > 120) return stop('reason 写奉谁的令、为什么，4 到 120 字');
      if (kind === '开科') return now ? stop(name + '已经在办，办到「' + global._kejuStageName(now, now.stage) + '」') : { keys: seen ? [seen.key] : [], kind: kind, name: name, why: why };
      if (kind === '停办') return now ? { keys: seen ? [seen.key] : [], kind: kind, name: name, why: why } : stop(name + '眼下没有在办');
      return stop('kind 写开科或停办');
    },
    run: function(input, kit, how) {
      var q = how.look, K = global.P.keju, text = '', entry = { kind: q.kind, exam: q.name, reason: q.why };
      var done = kit.land([{ field: 'examination', row: { kind: q.kind, exam: q.name, reason: q.why } }], function() {
        if (q.kind === '停办') {
          var was = K[SLOT[q.name]]; entry.stage = global._kejuStageName(was, was.stage); K[SLOT[q.name]] = null;
          text = q.name + '停办，办到「' + entry.stage + '」为止';
          return '';
        }
        var back = !K.enabled; K.enabled = true;
        global.startKejuExam({ type: q.name === '恩科' ? 'enke' : 'zhengke', launchMethod: 'edict' });
        var e = open(q.name);
        if (!e) return '没开成';
        entry.id = e.id; entry.resumed = back;
        text = (back ? '复科举，' : '') + '开' + q.name + '，从「' + global._kejuStageName(e, e.stage) + '」办起';
        return '';
      });
      return done.ok ? { ok: true, changed: true, text: text + '。' + q.why, entry: entry } : { ok: false, reason: done.reason };
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
