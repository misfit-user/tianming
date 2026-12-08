// tm-referee-write-faction.js — 裁判的写口：势力（推演两分·推2b-3）
//
// 势力一组拆成五个写口：继承、立国、灭亡、消长、和战（规划稿推2b-3「势力怎么拆」），一刀一个，这里先有继承。
// 几样要的参数各不一样，并成一个就定不死；一件事仍只有一个写法：首领只经继承改，两方之间的事只经和战。
// 各方的势力一样对待，玩家那一方也照这几个写口办。
//
// 继承（succession）：一个势力换首领。折成 faction_succession 的一条，经 applyAITurnChanges 在一次原子写里落：
//   1. 严格预检（落账器 reconcile.js 的继统闸）：势力、新首领都照稳定编号认，新首领要在世；
//   2. 落账：回写里继统那段（tm-endturn-apply.js 的 landFactionSuccession，过回合的回写照旧逐条调它）——首领经唯一的
//      首领落账改（AIChange.Narrative.setFactionLeader，连带各处的首领镜像），继统稳定增减，势力史事、事件簿、起居注各记一笔。
//      主写回事后落；这里设 _landFactionSuccession 让它在同一次原子写里落，没落成的整批回滚。
// 认势力、认人用写口工具箱的认对象（推2b-2）。新首领各方的人都认：剧本里本有别的方的人当首领的（绍宋西军、八字军的
// 首领是大宋的人，契丹反金的首领是大金的人）；落账只改首领、不动他归哪一方，回执写明。已经是首领的回没有改动。
// 继统之后稳不稳写方向和轻重，照推演稿 5.5 的基数折成继统稳定的增减（写口工具箱的 degree）。
// 结案核不做：校验器现在的扫法扫不到继位。
(function(global) {
  'use strict';
  var Referee = global.TM && global.TM.Referee;
  if (!Referee || !Referee.Writes) throw new Error('TM.Referee.Writes 未加载');

  // ─── 继承 ───
  // 怎么继的：回写那段认得的六种（disputeType）
  var HOW = { '平稳承袭': 'peaceful', '逼宫禅位': 'forced_abdication', '争立': 'contested_succession', '篡位': 'usurpation', '政变夺位': 'coup', '摄政': 'regency' };
  var STEADY = { '更稳': 1, '更乱': -1 };

  // 落账给的原因，换成模型看得懂的话
  var SAID = { 'faction succession did not apply': '继统落账没有落下', 'faction succession pipeline unavailable': '继统落账没装上' };
  function whyNot(failed) {
    return '落账没收，整笔没落：' + failed.map(function(f) { var why = String(f && (f.reason || f.code) || ''); return SAID[why] || why; }).join('；').slice(0, 200);
  }

  // 写的是哪个势力、谁继：认势力、认人、已殁、已是首领、编号、稳不稳，落之前都查清。回 keys（这个势力、这个人，写前闸照它们先看后写），或 stop
  function lookSuccession(input, kit) {
    var str = kit.str;
    var at = kit.find('fac', input.faction);
    if (!at.it) return { stop: { ok: false, reason: kit.missText('fac', input.faction, at) + '。这笔不落' } };
    var fac = at.it;
    var found = kit.find('char', input.heir);
    if (!found.it) return { stop: { ok: false, reason: kit.missText('char', input.heir, found) + '。这笔不落' } };
    var ch = found.it;
    if (kit.dead(ch)) return { stop: { ok: false, reason: kit.label(ch, true) + '已殁，继不了位。这笔不落' } };
    if (kit.leaderOf(fac) === ch) return { stop: { ok: true, changed: false, text: kit.label(ch) + '已是' + str(fac.name) + '的首领，没有改动' } };
    // 继统落账照稳定编号认势力和人（落账器的继统闸），没编号的认不准
    if (fac.id == null || !str(fac.id)) return { stop: { ok: false, reason: str(fac.name) + '在势力册里没有编号，继统落账认不准，这笔不落' } };
    if (ch.id == null || !str(ch.id)) return { stop: { ok: false, reason: kit.label(ch) + '在名册里没有编号，继统落账认不准，这笔不落' } };
    var how = HOW[str(input.how)];
    if (!how) return { stop: { ok: false, reason: '怎么继的要写' + Object.keys(HOW).join('、') + '之一，这笔不落' } };
    var dir = str(input.stability), by = 0;
    if (dir) {
      if (!STEADY[dir]) return { stop: { ok: false, reason: '稳不稳写「更稳」或「更乱」，这笔不落' } };
      var n = kit.degree(input.degree);
      if (n == null) return { stop: { ok: false, reason: '写了' + dir + '，要写动多少：' + Referee.Writes.DEGREES.join('、') + '之一，这笔不落' } };
      by = STEADY[dir] * n;
    } else if (str(input.degree)) {
      return { stop: { ok: false, reason: '写了轻重，没写往哪边动（更稳、更乱），这笔不落' } };
    }
    var reason = str(input.reason);
    if (!reason) return { stop: { ok: false, reason: '缺缘由，这笔不落' } };
    return { keys: [kit.facKey(fac), kit.keyOf(ch)], fac: fac, ch: ch, how: how, by: by, reason: reason };
  }

  function runSuccession(input, kit, how) {
    var str = kit.str, L = how.look, fac = L.fac, ch = L.ch;
    var before = kit.leaderOf(fac), was = str(before ? before.name : fac.leader);
    var st0 = fac.succession && fac.succession.stability;
    var row = { factionId: String(fac.id), faction: str(fac.name), newLeaderId: String(ch.id), newLeader: str(ch.name),
      disputeType: L.how, stability_delta: L.by, narrative: L.reason };
    var landed = kit.applyField('faction_succession', JSON.parse(JSON.stringify(row)), { _landFactionSuccession: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    // 落了以后照编号再认一遍，读实数
    var after = kit.find('fac', String(fac.id)).it || fac, now = kit.leaderOf(after), st1 = after.succession && after.succession.stability;
    var lines = [kit.facLabel(after) + '·首领：' + (was || '出缺') + ' → ' + str(now ? now.name : after.leader) + '（' + str(input.how) + '）' +
      '；继统稳定 ' + (typeof st0 === 'number' ? st0 : '未记') + ' → ' + st1 + (L.by ? '（' + str(input.stability) + '·' + str(input.degree) + '）' : '') + '。'];
    var own = kit.sideOf(ch);
    if (own !== str(after.name)) lines.push(str(ch.name) + '是' + own + '那一方的人，归属不动。');
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: { faction: { id: fac.id, name: str(fac.name) }, heir: { id: ch.id, name: str(ch.name), side: own }, was: was, how: str(input.how),
        stability: { from: typeof st0 === 'number' ? st0 : null, to: st1 }, row: row }
    };
  }

  Referee.Writes.define({
    name: 'succession',
    field: 'faction_succession',
    description: '继承：一个势力换首领——谁继、怎么继的、继统之后稳不稳。各方的势力都认，写编号或全名；继位的人写编号或全名，要在世，' +
      '各方的人都认（不是那一方的，归属不动，回执写明）。认不出、同名的不落，回执给候选；已经是首领的不动。' +
      '首领死了的，生死落账照规矩办继承（回执写明谁继），不用再写这个。落了记在调卷开着的那件下，或 matter 写明的那件。',
    parameters: {
      type: 'object',
      properties: {
        faction: { type: 'string', description: '哪个势力：编号或全名' },
        heir: { type: 'string', description: '谁继：编号或全名，要在世' },
        how: { type: 'string', enum: Object.keys(HOW), description: '怎么继的' },
        stability: { type: 'string', enum: Object.keys(STEADY), description: '继统之后稳不稳，往哪边动；不写就不动' },
        degree: { type: 'string', enum: Referee.Writes.DEGREES, description: '动多少：轻、中、重、极，折成继统稳定增减 2、5、10、18' },
        reason: { type: 'string', description: '缘由：这回合怎么继的，前因后果' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['faction', 'heir', 'how', 'reason'],
      additionalProperties: false
    },
    look: lookSuccession,
    run: runSuccession
  });
})(typeof window !== 'undefined' ? window : globalThis);
