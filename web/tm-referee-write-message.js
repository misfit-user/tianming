// tm-referee-write-message.js — 裁判的写口：发消息（推演两分·M1）
//
// 按三层消息口径投递风闻与邸报消息：
//   · world（天下公开）、local（一地的事）：落公开事件簿（addEB），同时进消息册（TM.Knowing），各地照路程听到；
//   · rumor（暗事风声）：只进知情账（TM.Knowing），写明的那几位知道，绝不写入公开事件簿，
//     且至少须有一位在世实名的人（无发端者不凭空造谣）；
//   · edict（发旨）：把玩家这道令的原文发给外地的人，走驿信，路上按日子走。发给谁由裁判定，字句只能是玩家的原文。
// 消息册没装上时退回风闻队列（TM.Gossip.enqueue）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-message.js 要装在 tm-referee-writes.js 之后');

  var W = Referee.Writes;
  var LAYERS = ['world', 'local', 'rumor', 'edict'];
  var REACH = ['县', '省', '国'];
  var LAYER_LABEL = { world: '天下公开', local: '地方风闻', rumor: '暗事风声' };
  var TEXT_MIN = 4;
  var TEXT_MAX = 300;
  var ORIGIN_MAX = 40;
  var SUBJECT_MAX = 40;
  var EVIDENCE_MAX = 160;
  var MAX_SEEDS = 5, MAX_TO = 20;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }

  function resolveOrigin(kit, raw) {
    var s = str(raw);
    if (!s) return '';
    var p = kit.find('place', s);
    if (p && p.it) return str(p.it.name) || s;
    var f = kit.find('fac', s);
    if (f && f.it) return str(f.it.name) || s;
    var c = kit.find('char', s);               // 从某个人嘴里传出的
    if (c && c.it) return str(c.it.name) || s;
    return s;
  }

  function plain(t) { return str(t).replace(/\s+/g, ''); }
  function lookEdict(input, kit, how) {
    var item = how && how.matter, whole = item ? (item.orders || []).join('\n') : '', text = str(input.text) || whole, to = Array.isArray(input.seeds) ? input.seeds : [];
    if (!whole) return stop('edict 只发玩家的令：这一件不是令，要传话用 world、local、rumor');
    if (plain(whole).indexOf(plain(text)) < 0) return stop('旨是玩家的话，text 只能照抄这道令的原文（或其中一段），不写就发整道');
    if (!to.length || to.length > MAX_TO) return stop('seeds 写发给谁，1 到 ' + MAX_TO + ' 位');
    var here = typeof global._ltHerePlace === 'function' ? global._ltHerePlace() : str(kit.world()._capital), chars = [], near = [];
    for (var i = 0; i < to.length; i++) {
      var found = kit.find('char', to[i]);
      if (!found.it) return stop('发给谁认不出：' + kit.missText('char', to[i], found) + '。这笔不落');
      if (kit.dead(found.it)) return stop(kit.label(found.it, true) + ' 已殁，旨送不到');
      if (typeof global._isSameLocation === 'function' && global._isSameLocation(str(found.it.location) || here, here)) near.push(found.it); else if (chars.indexOf(found.it) < 0) chars.push(found.it);
    }
    if (!chars.length) return { stop: { ok: true, changed: false, text: near.map(function(c) { return str(c.name); }).join('、') + '就在' + here + '，当面领旨，不必发信。' } };
    return { keys: [], edict: { text: text, to: chars.map(function(c) { return c.id == null ? c.name : c.id; }), near: near.map(function(c) { return str(c.name); }) } };
  }
  function runEdict(kit, how) {
    var E = how.look.edict, sent = [], had = [];
    for (var i = 0; i < E.to.length; i++) {
      var ch = kit.find('char', E.to[i]).it, r = kit.sendEdict(how.matter, ch, E.text);
      if (!r.ok) return { ok: false, reason: r.reason };
      (r.duplicate ? had : sent).push({ name: str(ch.name), place: str(r.letter.toLocation), days: Math.ceil(Number(r.letter._travelDays) || 0) });
    }
    function say(x) { return x.name + '（' + x.place + '，路上约 ' + x.days + ' 日）'; }
    var tail = (had.length ? '早先已发过：' + had.map(say).join('、') + '。' : '') + (E.near.length ? E.near.join('、') + '就在身边，当面领旨。' : '');
    if (!sent.length) return { ok: true, changed: false, text: tail };
    return { ok: true, changed: true, text: '旨已发出，送往 ' + sent.map(say).join('、') + '。' + tail, entry: { layer: 'edict', to: sent.map(function(x) { return x.name; }), text: E.text, delivered: ['letters'], seeds: [], size: 0 } };
  }

  function lookMessage(input, kit, how) {
    var layer = str(input.layer);
    if (LAYERS.indexOf(layer) < 0) return stop('layer 只能是：' + LAYERS.join('、'));
    if (layer === 'edict') return lookEdict(input, kit, how);

    var text = str(input.text);
    if (text.length < TEXT_MIN || text.length > TEXT_MAX) {
      return stop('消息正文（text）须为 ' + TEXT_MIN + ' 至 ' + TEXT_MAX + ' 字');
    }

    var evidence = str(input.evidence);
    if (evidence.length < 2 || evidence.length > EVIDENCE_MAX) {
      return stop('须写明消息出处或事实依据（evidence，2 至 ' + EVIDENCE_MAX + ' 字），不可凭空放风');
    }

    var originRaw = str(input.origin);
    if (originRaw.length > ORIGIN_MAX) return stop('origin 不可超过 ' + ORIGIN_MAX + ' 字');
    var origin = resolveOrigin(kit, originRaw);

    var subject = str(input.subject);
    if (subject.length > SUBJECT_MAX) return stop('subject 不可超过 ' + SUBJECT_MAX + ' 字');

    var size = input.size === undefined ? 2 : input.size;
    if (!Number.isInteger(size) || size < 1 || size > 5) {
      return stop('size 须为 1 至 5 的整数（波及烈度）');
    }

    var reach = str(input.reach);
    if (reach && (layer !== 'local' || REACH.indexOf(reach) < 0)) return stop('reach 只在 local 里写，是县、省、国之一');

    var seedNames = [];
    if (input.seeds !== undefined) {
      if (!Array.isArray(input.seeds)) return stop('seeds 须为人物编号或姓名列表');
      if (input.seeds.length > MAX_SEEDS) return stop('发端人（seeds）至多 ' + MAX_SEEDS + ' 位');
      for (var i = 0; i < input.seeds.length; i++) {
        var ref = str(input.seeds[i]);
        if (!ref) return stop('seeds 中不可含空项');
        var found = kit.find('char', ref);
        if (!found.it) return stop('发端人认不出：' + kit.missText('char', ref, found) + '。这笔不落');
        if (kit.dead(found.it) && !found.it._fakeDeath) {
          return stop('发端人 ' + kit.label(found.it, true) + ' 已殁，不可充作消息发端者');
        }
        var name = str(found.it.name);
        if (seedNames.indexOf(name) < 0) seedNames.push(name);
      }
    }

    if (layer === 'rumor' && !seedNames.length) {
      return stop('暗事风声（rumor）须至少写明一位在世发端人（seeds），不可无源造谣');
    }

    return {
      keys: [],
      spec: {
        layer: layer,
        text: text,
        origin: origin,
        subject: subject,
        size: size,
        reach: reach,
        seeds: seedNames,
        evidence: evidence
      }
    };
  }

  function runMessage(input, kit, how) {
    if (how.look.edict) return runEdict(kit, how);
    var s = Object.assign({}, how.look.spec, {
      matter: how.matter.id,
      matterOrigin: str(how.matter.originId),
      receipt: str(how.ctx && how.ctx.receiptId)
    });
    var r = kit.publishMessage(s);
    if (!r.ok) return { ok: false, reason: r.reason };
    if (r.duplicate) {
      return { ok: true, changed: false, text: '同源同文的' + LAYER_LABEL[s.layer] + '已在传播队列中，未重复投递。' };
    }
    var channelText = r.delivered.map(function(c) {
      return c === 'evtLog' ? '公开事件簿' : c === 'gossip' ? '风闻扩散队列' : c === 'news' ? '消息账' : c;
    }).join('、');
    var entry = { layer: s.layer, origin: s.origin, subject: s.subject, size: s.size, seeds: s.seeds, delivered: r.delivered, text: s.text };
    if (r.evtRef) entry.evtRef = r.evtRef;
    return {
      ok: true,
      changed: true,
      text: '已发出' + LAYER_LABEL[s.layer] + (s.origin ? '（源起' + s.origin + '）' : '') + '：「' + s.text + '」；已入' + channelText +
        (r.evtRef ? '（凭据：' + r.evtRef + '）' : '') +
        (r.note ? '（' + r.note + '）' : s.seeds.length ? '（发端：' + s.seeds.join('、') + '）' : '') + '。',
      entry: entry
    };
  }

  W.define({
    name: 'message',
    field: 'fengwen_snippets',
    description: '发消息，不动账。world 天下公开；local 一地的事，各处照路程听到；rumor 暗事被谁知道了，只有 seeds 里写的人知道，别处查不到。edict 把玩家这道令发给外地的人：走驿信，到了他才知道，要写 seeds。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        layer: { type: 'string', enum: LAYERS },
        text: { type: 'string', description: '正文，4 到 300 字；edict 照抄令的原文，不写就发整道' },
        origin: { type: 'string', description: '从哪里、哪一方传出；rumor 写是谁说出去的，没人说就不写' },
        subject: { type: 'string', description: '说的是谁、什么事' },
        reach: { type: 'string', enum: REACH, description: 'local 传到多远：县是只在当地，省是一省，国是一国；不写按 size' },
        size: { type: 'integer', description: '波及多大，1 到 5，不写是 2' },
        seeds: { type: 'array', description: '最先知道的人，至多 5 位；rumor 是谁知道了这件暗事；edict 写发给谁，至多 20 位' },
        evidence: { type: 'string', description: '凭什么说，2 到 160 字，edict 不用写' },
        matter: Referee.Writes.MATTER
      },
      required: ['layer']
    },
    look: lookMessage,
    run: runMessage
  });
})(typeof window !== 'undefined' ? window : globalThis);
