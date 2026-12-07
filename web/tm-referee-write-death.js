// tm-referee-write-death.js — 裁判的写口「生死」（推演两分·推2-1）
//
// 死、诈死（明面上死、实则藏匿），各方的人都认。折成 character_deaths 的一条，经 applyAITurnChanges 在一次原子写里落：
//   1. 严格预检：只认名册里的全名或编号，要有死因；病故、寿终、自尽这类没有这回合起因的死要有出处（「无源孤立死亡」闸照旧）；
//   2. 唯一的死亡落账 applyOneDeath（tm-ai-apply-deaths.js）：出缺、记忆、家族、军中主帅、丁忧、首领继承、头衔。主写回是
//      事后由 applyCharacterDeaths(p1) 落，这里设 _landCharacterDeaths 让它在同一次原子写里落，没死成的整批回滚；
//   3. 墓志铭；诈死记诈死的标记。
// 同名的不落：现有的死亡落账和墓志铭按名字认人，分不清是哪一位。
// 认人、同名、已殁、死因在 look 里查清，写前闸照认出的这个人先看后写（推2-4）。认人用写口工具箱的认对象（推2b-2）；
// 不收「哪一方」：落账按名字认人，同名的写明了是哪一方也分不清，照样不落。
// 结案核（推2-5）：结一件时，经过里写了谁死了、世上他还在的，退回这一件（check）。
// 新人入册不在这里（挪到推2b 的「人物」，要过生事闸）。
(function(global) {
  'use strict';
  var Referee = global.TM && global.TM.Referee;
  if (!Referee || !Referee.Writes) throw new Error('TM.Referee.Writes 未加载');

  var FAKE = '诈死';

  // 预检、落账给的原因，换成模型看得懂的话
  var SAID = { 'death pipeline did not apply': '死亡落账没有落下' };
  function whyNot(failed, cause) {
    var r = failed.map(function(f) { var why = String(f && (f.reason || f.code) || ''); return SAID[why] || why; }).join('；');
    if (/无源孤立结构化死亡/.test(r)) return '死因「' + cause + '」是没有这回合起因的那类（病故、寿终、自尽、伏诛……），要有出处才落：这回合玩家的诏令点了他、他已下狱或在逃、或这回合别的账动过他。现在都没有，不落。若确是这回合的事，死因写明起因（谁所杀、因何而死）；若是史书里他日后的结局，这回合不写';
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
    var landed = kit.applyField('character_deaths', JSON.parse(JSON.stringify(row)), { _landCharacterDeaths: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed, cause) };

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

  // 结案核（推2-5）：经过里写了谁死了、世上他还在的，一人一条。扫法是主写回人事校验器的那份（受事锚定：「斩获甚众」不算他死；
  // 只扫在世的，死了的、诈死的不在里面），各方的人一起扫。只管死：下狱、流放、罢官这些归人事（推2-3）
  function check(account, rows, kit) {
    var str = kit.str, done = Object.create(null), out = [];
    kit.personnelMentions(account).forEach(function(m) {
      var ch = m.character;
      if (m.action !== 'execute' || !ch || done[str(ch.name)]) return;
      done[str(ch.name)] = true;
      // 同名的都列出来：扫法按名字认，分不清写的是哪一位
      var same = (kit.world().chars || []).filter(function(c) { return c && c.alive !== false && str(c.name) === str(ch.name); });
      var who = same.length > 1 ? same.map(function(c) { return kit.label(c, true); }).join('、') + '都' : kit.label(ch);
      out.push({ text: '经过写了「' + str(m.raw).slice(0, 30) + '」，账上没有这条死讯，世上' + who + '仍在' });
    });
    return out;
  }

  Referee.Writes.define({
    name: 'death',
    field: 'character_deaths',
    description: '生死：让一个人死，或诈死（明面上死、实则藏匿）。各方的人都认，写他的全名或编号；认不出、同名的不落，回执给候选。' +
      '死因写这回合怎么死的（谁所杀、因何而死）；病故、寿终、自尽这类没有这回合起因的，要有出处才落。' +
      '落了记在调卷开着的那件下，或 matter 写明的那件。死者的官职出缺、所统的军、所领的势力由落账代码照规矩办，回执里写明。',
    parameters: {
      type: 'object',
      properties: {
        who: { type: 'string', description: '谁：全名或编号' },
        kind: { type: 'string', enum: ['死', FAKE], description: '死；诈死是明面上死、实则藏匿' },
        cause: { type: 'string', description: '死因：这回合怎么死的' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['who', 'kind', 'cause'],
      additionalProperties: false
    },
    look: look,
    run: run,
    check: check
  });
})(typeof window !== 'undefined' ? window : globalThis);
