// tm-referee-write-death.js — 裁判的写口「生死」（推演两分·推2-1）
//
// 死、诈死（明面上死、实则藏匿），各方的人都认。折成 character_deaths 的一条，经 applyAITurnChanges 在一次原子写里落：
//   1. 严格预检：只认名册里的全名或编号，要有死因。旧模式防模型凭空写死人，照死因的字眼分「要不要出处」；这里谁死由裁判判，
//      这一笔就是出处（折进去时带上 npc_actions 点名这个人），不再看死因里写了什么字；
//   2. 唯一的死亡落账 applyOneDeath（tm-ai-apply-deaths.js）：出缺、记忆、家族、军中主帅、丁忧、首领继承、头衔。主写回是
//      事后由 applyCharacterDeaths(p1) 落，这里设 _landCharacterDeaths 让它在同一次原子写里落，没死成的整批回滚；
//   3. 墓志铭；诈死记诈死的标记。
// 同名的不落：现有的死亡落账和墓志铭按名字认人，分不清是哪一位。
// 认人、同名、已殁、死因在 look 里查清，写前闸照认出的这个人先看后写（推2-4）。认人用写口工具箱的认对象（推2b-2）；
// 不收「哪一方」：落账按名字认人，同名的写明了是哪一方也分不清，照样不落。
// 新人入册不在这里（挪到推2b 的「人物」，要过生事闸）。
(function(global) {
  'use strict';
  var Referee = global.TM && global.TM.Referee;
  if (!Referee || !Referee.Writes) throw new Error('TM.Referee.Writes 未加载');

  var FAKE = '诈死';

  // 预检、落账给的原因，换成模型看得懂的话
  var SAID = { 'death pipeline did not apply': '死亡落账没有落下' };
  function whyNot(failed) {
    var r = failed.map(function(f) { var why = String(f && (f.reason || f.code) || ''); return SAID[why] || why; }).join('；');
    return '落账没收，整笔没落：' + r.slice(0, 200);
  }

  // 写的是谁：认人、同名、已殁、死因，落之前都查清。回 keys（这个人，写前闸照它先看后写），或 stop（不写就回的话）
  function look(input, kit) {
    var str = kit.str, cause = str(input.cause);
    var found = kit.find('char', input.who);
    if (!found.it) return { stop: { ok: false, reason: kit.missText('char', input.who, found) + '。这笔不落' } };
    var ch = found.it;
    if (found.namesakes.length) {
      return { stop: { ok: false, reason: '名册里还有同名的 ' + found.namesakes.map(function(c) { return kit.label(c, true); }).join('；') +
        '。现有的死亡落账按名字认人，分不清是哪一位，这笔不落' } };
    }
    if (kit.dead(ch)) {
      var was = ch._fakeDeath ? '已诈死' : '早已殁';
      return { stop: { ok: true, changed: false, text: ch.name + '（' + kit.sideOf(ch) + '）' + was + (ch.deathTurn != null ? '（第 ' + ch.deathTurn + ' 回合' + (ch.deathReason ? '，' + ch.deathReason : '') + '）' : '') + '，没有改动' } };
    }
    if (!cause) return { stop: { ok: false, reason: '缺死因，这笔不落' } };
    return { keys: [kit.keyOf(ch)], ch: ch, cause: cause };
  }

  function run(input, kit, how) {
    var str = kit.str, ch = how.look.ch, cause = how.look.cause, fake = input.kind === FAKE;
    var g = kit.world(), side = kit.sideOf(ch), head = kit.label(ch), title = kit.titleOf(ch);
    // 落之前记下他领着的势力、统着的军，落完照实报后来怎样
    function leads(f) { return f && (f.leader === ch.name || (ch.id != null && (f.leaderId === ch.id || f.leaderCharacterId === ch.id))); }
    function commands(a) { return a && (a.commander === ch.name || (ch.id != null && a.commanderId === ch.id)); }
    var facs = (g.facs || []).map(function(f, i) { return leads(f) ? i : -1; }).filter(function(i) { return i >= 0; });
    var armies = (g.armies || []).map(function(a, i) { return commands(a) ? { i: i, morale: a.morale } : null; }).filter(Boolean);

    var row = { name: ch.name, reason: cause };
    if (fake) row.type = 'fake';
    if (ch.id != null) row.characterId = ch.id;
    var landed = kit.applyField('character_deaths', JSON.parse(JSON.stringify(row)), { _landCharacterDeaths: true, npc_actions: [{ target: ch.name }] });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };

    var lines = [head + '·生死：存 → ' + (fake ? '诈死（明面上殁，实则藏匿）' : '殁') + '，死因「' + cause + '」。'];
    if (title) lines.push('原任' + title + '，已出缺。');
    facs.forEach(function(i) {
      var f = g.facs[i], now = str(f && f.leader);
      if (f) lines.push(now && now !== ch.name ? f.name + '首领由' + now + '继。' : f.name + '首领出缺。');
    });
    armies.forEach(function(a) {
      var army = g.armies[a.i];
      if (army) lines.push(str(army.name) + '主帅出缺' + (a.morale != null && army.morale != null ? '，士气 ' + a.morale + ' → ' + army.morale : '') + '。');
    });
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: { who: { id: ch.id == null ? null : ch.id, name: ch.name, side: side }, kind: fake ? FAKE : '死', cause: cause, row: row }
    };
  }

  Referee.Writes.define({
    name: 'death',
    field: 'character_deaths',
    description: '生死：让一个人死，或诈死（明面上死、实则藏匿）。谁死、怎么死由你判；史书里他日后的结局不等于这回合的事。cause 写这回合怎么死的、谁所杀。官职出缺、所统的军、所领的势力照规矩办，回执写明。',
    parameters: {
      type: 'object',
      properties: {
        who: { type: 'string', description: '谁' },
        kind: { type: 'string', enum: ['死', FAKE] },
        cause: { type: 'string', description: '这回合怎么死的' },
        matter: Referee.Writes.MATTER
      },
      required: ['who', 'kind', 'cause'],
      additionalProperties: false
    },
    look: look,
    run: run
  });
})(typeof window !== 'undefined' ? window : globalThis);
