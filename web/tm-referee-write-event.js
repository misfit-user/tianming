// tm-referee-write-event.js — 裁判的写口：剧本埋的事发生了（推演两分·推2b，规矩和材料）
//
// 剧本作者埋了事（御史劾权臣、边镇哗变……），各有条件。旧推演由模型报名字、过回合的回写去点着；裁判模式里没有这一步，那些事就永远不会来。
// 条件到没到由裁判判。头一次调只把作者写的底细给他看，照着判了再调一次才算发生。点着走旧推演同一个函数：
// 记在那件事上；带选项、要玩家定的，按设置收进要务；别的上邸报。它牵动的人、钱、兵照样要用各自的写口落。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-event.js 要装在 tm-referee-writes.js 之后');

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function idOf(e) { return str(e.id) || str(e.name); }
  function row(kit, ref) {
    var rows = Referee.World.waiting(kit.world()), hit = rows.filter(function(e) { return idOf(e) === ref || str(e.name) === ref; });
    if (!hit.length) hit = rows.filter(function(e) { return ref.length >= 2 && str(e.name).indexOf(ref) >= 0; });
    return hit.length === 1 ? { it: hit[0] } : { near: hit.length ? hit : rows };
  }
  function ways(e) { return arr(e.choices).concat(arr(e.playerChoices)).map(function(c) { return str(c && (c.text || c.label)); }).filter(Boolean); }

  Referee.Writes.defineThing('event', function(ref, kit) {
    var e = row(kit, ref).it;
    return e ? { key: 'event:' + idOf(e), text: '「' + str(e.name) + '」还没有发生。条件：' + Referee.World.when(e) + '。作者写的经过：' + (str(e.narrative || e.description) || '没写') +
      (str(e.effect) ? '。作者设想的后果：' + str(e.effect) : '') + (ways(e).length ? '。要玩家自己选的路：' + ways(e).join('；') + '（不替他选）' : '') +
      (arr(e.linkedChars).length ? '。牵涉的人：' + e.linkedChars.map(str).join('、') : '') } : null;
  });

  function look(input, kit) {
    var at = row(kit, str(input.event)), result = str(input.result);
    if (!at.it) return { stop: { ok: false, reason: '剧本伏着的事里认不准「' + str(input.event) + '」。' + (at.near.length ? '还没发生的有：' + at.near.slice(0, 30).map(function(e) { return str(e.name); }).join('、') : '没有伏着的事了') } };
    if (result.length < 6 || result.length > 300) return { stop: { ok: false, reason: 'result 写这一回是怎么发生的，6 到 300 字' } };
    return { keys: ['event:' + idOf(at.it)], it: at.it, result: result };
  }
  function run(_input, kit, how) {
    var e = how.look.it, r = kit.fireEvent(e, how.look.result);
    if (!r.ok) return { ok: false, reason: r.reason };
    var name = str(e.name);
    return { ok: true, changed: true, entry: { event: { id: idOf(e), name: name }, as: r.as, result: how.look.result }, text: name + '：' + how.look.result.replace(/[。.]?$/, '。') };
  }

  Referee.Writes.define({
    name: 'fireEvent', field: 'timeline_triggers',
    description: '剧本伏着的事发生了：event 写事名。头一次调只给底细（条件、作者写的经过和后果、要玩家选的路），不算发生；条件确实到了，照着再调一次。它牵动的人、钱、兵另用各自的写口落；要玩家选的路留给玩家。',
    parameters: { type: 'object', additionalProperties: false, required: ['event', 'result'], properties: {
      event: { type: 'string', description: '事名或编号，照「剧本伏着的事」抄。' },
      result: { type: 'string', description: '这一回怎么发生的：谁、在哪里、做了什么（6 到 300 字，玩家看得见）。' },
      matter: { type: 'string', description: '记在哪一件下，可省。' }
    } },
    look: look, run: run
  });
})(typeof window !== 'undefined' ? window : globalThis);
