// tm-referee-write-message.js — 裁判的写口：发消息（推演两分·M1）
//
// 按三层消息口径投递风闻与邸报消息：
//   · world（天下公开）：落公开事件簿（addEB），若给发端人同步进风闻扩散；
//   · local（地方风闻）：落地方风闻事件簿，若给发端人同步进风闻扩散；
//   · rumor（暗事风声）：只进既有风闻队列（TM.Gossip.enqueue），绝不写入公开事件簿，
//     且至少须有一位在世实名发端人（无发端者不凭空造谣）。
// 预留 Writes.setMessageSink 接缝，待消息子系统（消1）独立落账后平滑承接。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-message.js 要装在 tm-referee-writes.js 之后');

  var W = Referee.Writes;
  var LAYERS = ['world', 'local', 'rumor'];
  var LAYER_LABEL = { world: '天下公开', local: '地方风闻', rumor: '暗事风声' };
  var TEXT_MIN = 4;
  var TEXT_MAX = 300;
  var ORIGIN_MAX = 40;
  var SUBJECT_MAX = 40;
  var EVIDENCE_MAX = 160;
  var MAX_SEEDS = 5;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }

  function resolveOrigin(kit, raw) {
    var s = str(raw);
    if (!s) return { name: '', id: '' };
    var p = kit.find('place', s);
    if (p && p.it) {
      return {
        name: str(p.it.name) || s,
        id: str(p.it.mapRegionId || p.it.regionId || p.it.id)
      };
    }
    var f = kit.find('fac', s);
    if (f && f.it) {
      return {
        name: str(f.it.name) || s,
        id: str(f.it.capitalRegionId || f.it.capital || f.it.id)
      };
    }
    return { name: s, id: '' };
  }

  function lookMessage(input, kit) {
    var layer = str(input.layer);
    if (LAYERS.indexOf(layer) < 0) return stop('layer 只能是：' + LAYERS.join('、'));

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
    var originResolved = resolveOrigin(kit, originRaw);
    var origin = originResolved.name;
    var originId = originResolved.id;

    var subject = str(input.subject);
    if (subject.length > SUBJECT_MAX) return stop('subject 不可超过 ' + SUBJECT_MAX + ' 字');

    var size = input.size === undefined ? 2 : input.size;
    if (!Number.isInteger(size) || size < 1 || size > 5) {
      return stop('size 须为 1 至 5 的整数（波及烈度）');
    }

    var seedNames = [];
    var seedIds = [];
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
        var sid = str(found.it.id != null ? found.it.id : name);
        if (seedNames.indexOf(name) < 0) seedNames.push(name);
        if (sid && seedIds.indexOf(sid) < 0) seedIds.push(sid);
      }
    }

    if (layer === 'rumor' && !seedIds.length) {
      return stop('暗事风声（rumor）须至少写明一位在世发端人（seeds），不可无源造谣');
    }

    return {
      keys: [],
      spec: {
        layer: layer,
        text: text,
        origin: origin,
        originId: originId,
        subject: subject,
        size: size,
        seeds: seedNames,
        seedIds: seedIds,
        evidence: evidence
      }
    };
  }

  function runMessage(input, kit, how) {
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
      return c === 'evtLog' ? '公开事件簿' : c === 'gossip' ? '风闻扩散队列' : c === 'news' ? '消息册' : c === 'knows' ? '知情账' : c;
    }).join('、');
    var entry = { layer: s.layer, origin: s.origin, subject: s.subject, size: s.size, seeds: s.seeds, delivered: r.delivered, text: s.text };
    if (s.seedIds && s.seedIds.length) entry.seedIds = s.seedIds;
    if (r.evtRef) entry.evtRef = r.evtRef;
    if (r.newsId) entry.newsId = r.newsId;
    if (r.knowsId) entry.knowsId = r.knowsId;
    return {
      ok: true,
      changed: true,
      text: '已发出' + LAYER_LABEL[s.layer] + (s.origin ? '（源起' + s.origin + '）' : '') + '：「' + s.text + '」；已入' + channelText +
        (r.evtRef ? '（凭据：' + r.evtRef + '）' : '') +
        (s.seeds.length ? '（发端：' + s.seeds.join('、') + '）' : '') + '。',
      entry: entry
    };
  }

  W.define({
    name: 'message',
    field: 'fengwen_snippets',
    description: '发消息：按知情层级投递消息。world 天下公开、local 地方风闻（进公开事件簿，带发端人时同步扩散）、rumor 暗事风声（仅进风闻队列、不泄入公开事件簿，须给在世发端人 seeds）。不可借发消息改动实体账本。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        layer: { type: 'string', enum: LAYERS, description: 'world 天下公开；local 地方风闻；rumor 暗事风声（仅私下扩散，须有 seeds）。' },
        text: { type: 'string', description: '消息正文（4 至 300 字）。' },
        origin: { type: 'string', description: '发源地点或势力（编号或名称，40 字以内，可省）。' },
        subject: { type: 'string', description: '所涉人物、势力或议题（40 字以内，可省）。' },
        size: { type: 'integer', description: '波及烈度（1 至 5，缺省 2）。' },
        seeds: { type: 'array', description: '消息发端人物编号或全名列表（至多 5 位；layer=rumor 时必填且须在世）。' },
        evidence: { type: 'string', description: '事实依据或出处（2 至 160 字，必填）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['layer', 'text', 'evidence']
    },
    look: lookMessage,
    run: runMessage
  });
})(typeof window !== 'undefined' ? window : globalThis);
