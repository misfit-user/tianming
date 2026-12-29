// tm-referee-write-faction.js — 裁判的写口：势力（推演两分·推2b-3）
//
// 势力一组拆成四个写口：继承、立国、灭亡、和战（规划稿推2b-3「势力怎么拆」），一刀一个，这里有继承、立国、灭亡，
// 和战有关系（交好、交恶）、宣战讲和、盟约（立约、毁约）、封臣（称臣、脱离、改贡）。
// 几样要的参数各不一样，并成一个就定不死；一件事仍只有一个写法：首领只经继承改，两方之间的事只经和战；实力、财力的消长走通用改账（tm-referee-write-edit.js）。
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
//
// 立国（establish）：立一个新势力。折成 faction_create 的一条，经 applyAITurnChanges 在一次原子写里落：
//   1. 严格预检（落账器 reconcile.js 的立国闸）：名号没被占、有缘由、首领是在世的人（照名字认）；
//   2. 落账：回写里势力新建那段（tm-endturn-apply.js 的 landFactionCreate，过回合的回写照旧逐条调它）——立进势力册走
//      FactionMembership.createFaction（缺省、首领经首领落账、入索引、首领入籍），从哪一方分出的那一方政治统一、实力照规矩掉，
//      事件簿、起居注各记一笔。设 _landFactionCreate 让它在同一次原子写里落，没落成的整批回滚。
// 新势力的编号、颜色照回合和名号定，不掷骰：续办重办出同一个，日志里模型后来照编号写的那几笔照样认得（createFaction 现掷的
// 每次不同）。落账照名字认首领，名册里有同名的分不清，不落；首领眼下领着别的势力的不立（一人领不了两个势力：那个势力改号的
// 不是立国，他另立门户的先经继承换了那边的首领）。兵马照 0 记：兵归哪方以军为准，另写（不照 createFaction 缺省的一万凭空记）。
// 地盘、与各方的关系也不在这一笔里。结案核不做：校验器现在的扫法扫不到立国。
//
// 灭亡（fall）：一个势力亡了。折成 faction_dissolve 的一条，经 applyAITurnChanges 在一次原子写里落：
//   1. 严格预检（落账器 reconcile.js 的灭亡闸）：势力在册、不是玩家那一方、有缘由，亡于谁认得出；
//   2. 落账：回写里势力覆灭那段（tm-endturn-apply.js 的 landFactionDissolve，过回合的回写照旧逐条调它）——亡于谁的涨实力、兵马，
//      这一方的人经 FactionMembership 改归属（被征服、被并入的归亡于的那一方，掉忠诚、添压力），出逃的记下，最后经势力唯一的
//      注销入口（TM.Factions.removeFaction）把势力连同它的军、战事、盟约、关系、地盘归属一并清算，事件簿、起居注各记一笔。
//      设 _landFactionDissolve 让它在同一次原子写里落，没落成的整批回滚。
// 落账照名号认势力、亡于谁，照名字认出逃的人，同名的分不清，不落；势力没编号的注销不了，不落。亡了的势力从势力册除去，世上
// 不留底：再写一次认不出，照认不出回（不会落两次）。首领下落只进事件簿。结案核不做：校验器现在的扫法扫不到灭亡。
//
// 和战（diplomacy）：两方之间的事，一个写口，参数的样子各种一样（两方、哪种，轻重、条款看哪种要，写口查），几种按刀加。
//   关系（交好、交恶）：折成 faction_relation_shift 的一条，经 applyAITurnChanges 在一次原子写里落：回写里两方关系那段
//   （tm-endturn-apply.js 的 landFactionRelationShift，过回合的回写也用），按两向各自现值增减，到 −100、100 为止。
//   一方是玩家那一方的，另一方对它的数即对应方向的读数，不再另记一行。回执保留 player / row 形状；无第二行，row 为 null。
//   两向都到头则没有改动。轻重照推演稿 5.5 的基数折成增减（写口工具箱的 degree）。
//   不给新的关系种类（type 照旧，剧本各写各的；开战、结盟、称臣各归往后那几种）。
//   宣战、讲和：战事那本（tm-feudal-warfare.js），回写里没有现成的一段，落法新写在回写那个文件（landFactionWarDeclare、
//   landFactionWarPeace，各一个字段 faction_war_declare、faction_war_peace，设 _landFactionWarDeclare、_landFactionWarPeace；
//   过回合的回写不调它们）。宣战照 CasusBelliSystem.declareWar（守方的同盟应约参战照它），由头照本局的理由表认；讲和把两方之间的
//   战事都了结（上停战期）、立一份停战之约。停战期内、还有约的宣战是背约：旧规矩一律宣不了，和「人物照性情办事」不合，改成
//   breach 写明缘由才落，落时毁约（记在攻方名下）、撤停战期，都记进事件簿。战事、约的编号是现掷的，回执、账上不写。
//   立约、毁约：盟约那本（tm-feudal-warfare.js 的 TreatySystem），落法也新写在回写那个文件（landFactionPactMake、landFactionPactBreak，
//   字段 faction_pact_make、faction_pact_break，设 _landFactionPactMake、_landFactionPactBreak）。立约的种类照本局的条约表认，约期不写
//   照条约表；两方在交战的不立（先讲和），同种的约已在的没有改动；朝贡是宗藩之间的事，归封臣那本，不立成两方的约。毁约照约名认
//   （两方现值里列的那个），叫这个名字的都毁，记在毁约那一方名下（事件簿记一笔）；最后一份停战约解除后才撤禁战。
//   称臣、脱离、改贡：封臣那本（tm-feudal.js，宗主只记藩属上的 liege 一处），回写里那段抽成 landFactionVassal（字段 vassal_changes，
//   设 _landFactionVassal；过回合的回写照旧逐条调它）。称臣是 faction 奉 other 为宗主，样子（bond：封臣、朝贡、羁縻、藩镇）、贡率
//   （tribute，百分之几）都要写——封臣那本缺省的贡率照玩家那一朝的集权算，不合「各方一样」，写口不用它；两方在交战的不落（先讲和），
//   faction 已奉别家的不落（先脱离，两件事两笔写），成环的不落；已奉 other 的，样子、贡率要改写改贡。脱离是两方之间的宗藩解了，
//   faction 是断的那一方（藩属自去、宗主不认都写脱离，事件簿照谁断的记）。改贡改两方之间宗藩的贡率，样子要一并改的写 bond。
//   剧本写在势力关系种类里的宗藩（晚唐、绍宋的 vassal、tributary、suzerain，方向各剧本不一）不进封臣那本，写口不认，关系种类照旧只是名目。
// 两方照名号认（关系表照名号记，同名的分不清，不落）；已覆灭的（标了覆灭的，或实力已是 0）、两方写成同一个的不落。各方一样，玩家那一方也照办。
// 先看后写看的是「两方」（写口框架的 pair:编号|编号，现值写关系、对玩家那一方的关系，交战、停战期、还在的约）。同件同向先不落
// （交好、交恶）：两方不分先后，报一笔「两方·关系」的增减。结案核不做：校验器扫不到和战。
(function(global) {
  'use strict';
  var Referee = global.TM && global.TM.Referee;
  if (!Referee || !Referee.Writes) throw new Error('TM.Referee.Writes 未加载');

  // ─── 继承 ───
  // 怎么继的：回写那段认得的六种（disputeType）
  var HOW = { '平稳承袭': 'peaceful', '逼宫禅位': 'forced_abdication', '争立': 'contested_succession', '篡位': 'usurpation', '政变夺位': 'coup', '摄政': 'regency' };
  var STEADY = { '更稳': 1, '更乱': -1 };

  // 落账给的原因，换成模型看得懂的话
  var SAID = { 'faction succession did not apply': '继统落账没有落下', 'faction succession pipeline unavailable': '继统落账没装上',
    'faction create did not apply': '立国落账没有落下', 'faction create pipeline unavailable': '立国落账没装上',
    'faction dissolve did not apply': '灭亡落账没有落下', 'faction dissolve pipeline unavailable': '灭亡落账没装上',
    'faction relation shift did not apply': '关系落账没有落下', 'faction relation shift pipeline unavailable': '关系落账没装上',
    'faction war declare did not apply': '宣战落账没有落下', 'faction war declare pipeline unavailable': '宣战落账没装上',
    'faction war peace did not apply': '讲和落账没有落下', 'faction war peace pipeline unavailable': '讲和落账没装上',
    'faction pact make did not apply': '立约落账没有落下', 'faction pact make pipeline unavailable': '立约落账没装上',
    'faction pact break did not apply': '毁约落账没有落下', 'faction pact break pipeline unavailable': '毁约落账没装上',
    'vassal changes did not apply': '封臣落账没有落下', 'vassal changes pipeline unavailable': '封臣落账没装上',
    // 落账回的为什么没落（「…did not apply: 为什么」冒号后那段）
    'missing sides': '缺两方', 'war system unavailable': '战事、盟约那本没装上', 'breach not declared': '有约、在停战期内，没写背约',
    'declare war failed': '宣战没落下', 'no war between them': '两方之间没有战事', 'truce pact not made': '停战之约没立成',
    'missing pact': '缺约', 'treaty system unavailable': '盟约那本没装上', 'at war': '两方在交战', 'bad months': '约期不对',
    'pact type unknown': '约的种类认不出', 'no such pact': '两方之间没有这份约',
    'missing action': '缺哪件', 'missing vassal': '缺藩属', 'vassal system unavailable': '封臣那本没装上', 'vassal unknown': '藩属认不出',
    'missing liege': '缺宗主', 'liege unknown': '宗主认不出', 'already vassal': '已奉这家为宗主', 'establish failed': '封臣那本没立（成环、样子认不出）',
    'tribute not set': '贡率没改成', 'unknown action': '认不出哪件', 'no liege': '没有宗主', 'liege mismatch': '宗主不是这家',
    'break failed': '没脱离成', 'missing terms': '缺条款', 'terms not set': '条款没改成' };
  function whyNot(failed) {
    return '落账没收，整笔没落：' + failed.map(function(f) {
      var why = String(f && (f.reason || f.code) || ''), at = why.indexOf(': ');
      if (at < 0) return SAID[why] || why;
      var head = why.slice(0, at), tail = why.slice(at + 2);
      return (SAID[head] || head) + '（' + (SAID[tail] || tail) + '）';
    }).join('；').slice(0, 200);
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
    description: '继承：一个势力换首领。heir 写谁继，要在世；是别方的人也行，归属不动。首领死了的，death 落账时已照规矩办了继承，看它的回执，不用再写。',
    parameters: {
      type: 'object',
      properties: {
        faction: { type: 'string', description: '哪个势力' },
        heir: { type: 'string', description: '谁继' },
        how: { type: 'string', enum: Object.keys(HOW) },
        stability: { type: 'string', enum: Object.keys(STEADY), description: '继统之后稳不稳，不写不动' },
        degree: { type: 'string', enum: Referee.Writes.DEGREES, description: '动多少' },
        reason: { type: 'string', description: '前因后果' },
        matter: Referee.Writes.MATTER
      },
      required: ['faction', 'heir', 'how', 'reason'],
      additionalProperties: false
    },
    look: lookSuccession,
    run: runSuccession
  });

  // ─── 立国 ───
  // 新势力的编号：回合加名号的散列，编号被占了往后加序号。同一世界、同一名号回回一样（续办重办出同一个）
  function hashOf(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }
  function madeFor(kit, name) {
    var g = kit.world(), h = hashOf(name), base = 'fac_' + ((g && g.turn) || 0) + '_' + h.toString(36), id = base, n = 1;
    var taken = function(x) { return (g.facs || []).some(function(f) { return f && f.id != null && kit.str(f.id) === x; }); };
    while (taken(id)) id = base + '_' + (++n);
    return { id: id, color: '#' + ('00000' + (h & 0xffffff).toString(16)).slice(-6) };
  }
  // 某人眼下领着的势力（照首领认法）
  function ledBy(kit, ch) {
    var g = kit.world();
    return ((g && g.facs) || []).filter(function(f) { return f && kit.leaderOf(f) === ch; });
  }

  function lookEstablish(input, kit) {
    var str = kit.str, name = str(input.name);
    if (!name) return { stop: { ok: false, reason: '缺名号，这笔不落' } };
    var ch = null, found = null;
    if (str(input.leader)) {
      found = kit.find('char', input.leader);
      if (!found.it) return { stop: { ok: false, reason: kit.missText('char', input.leader, found) + '。这笔不落' } };
      ch = found.it;
    }
    // 名号已有：首领也对得上的是已立过，没有改动；对不上的是名号重了
    var same = kit.find('fac', name);
    if (same.many) return { stop: { ok: false, reason: '势力册里已有' + same.many.length + '个「' + name + '」，名号重了，这笔不落。要另立的换个名号' } };
    if (same.it) {
      var lead = kit.leaderOf(same.it), was = kit.facLabel(same.it, true) + '（首领' + str(lead ? lead.name : same.it.leader || '出缺') + '）';
      if (lead === ch || (!ch && !lead && !str(same.it.leader))) return { stop: { ok: true, changed: false, text: was + '已立，没有改动' } };
      return { stop: { ok: false, reason: '势力册里已有' + was + '，名号重了，这笔不落。要另立的换个名号' } };
    }
    if (ch) {
      if (found.namesakes.length) {
        return { stop: { ok: false, reason: '名册里还有同名的 ' + found.namesakes.map(function(c) { return kit.label(c, true); }).join('；') +
          '。立国落账照名字认首领，分不清是哪一位，这笔不落' } };
      }
      if (kit.dead(ch)) return { stop: { ok: false, reason: kit.label(ch, true) + '已殁，立不了国。这笔不落' } };
      var led = ledBy(kit, ch);
      if (led.length) {
        var them = led.map(function(f) { return kit.facLabel(f, true); }).join('、');
        return { stop: { ok: false, reason: kit.label(ch) + '眼下是' + them + '的首领，一人领不了两个势力，这笔不落。' +
          them + '改号的不是立国；他另立门户的，先调 succession 给' + them + '换了首领再立' } };
      }
    }
    var type = str(input.type);
    if (!type) return { stop: { ok: false, reason: '缺类型（如起义军、割据、藩镇、王国、部落），这笔不落' } };
    var from = null;
    if (str(input.from)) {
      var at = kit.find('fac', input.from);
      if (!at.it) return { stop: { ok: false, reason: '从哪一方分出：' + kit.missText('fac', input.from, at) + '。这笔不落' } };
      from = at.it;
    }
    var reason = str(input.reason);
    if (!reason) return { stop: { ok: false, reason: '缺缘由，这笔不落' } };
    var keys = [];
    if (ch) keys.push(kit.keyOf(ch));
    if (from) keys.push(kit.facKey(from));
    return { keys: keys, name: name, type: type, ch: ch, from: from, reason: reason };
  }

  function runEstablish(input, kit, how) {
    var str = kit.str, L = how.look, ch = L.ch, from = L.from;
    var made = madeFor(kit, L.name), side = ch ? kit.sideOf(ch) : '';
    var fromRef = from ? (from.id != null ? str(from.id) : str(from.name)) : '';
    var before = from ? { political: from.cohesion && from.cohesion.political, strength: from.strength } : null;
    var row = { name: L.name, factionId: made.id, color: made.color, type: L.type, militaryStrength: 0, reason: L.reason };
    if (ch) row.leader = str(ch.name);
    if (from) row.parentFaction = str(from.name);
    var landed = kit.applyField('faction_create', JSON.parse(JSON.stringify(row)), { _landFactionCreate: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    // 落了以后照编号再认一遍，读实数
    var fac = kit.find('fac', made.id).it;
    if (!fac) throw new Error('立国落了，势力册里照编号认不出 ' + made.id);
    var now = kit.leaderOf(fac), num = function(v) { return typeof v === 'number' ? String(v) : '未记'; };
    var lines = ['立了' + kit.facLabel(fac, true) + '：' + L.type + '，' +
      (now ? '首领' + str(now.name) + '（原属' + side + '，入了' + str(fac.name) + '）' : '首领出缺') + '。'];
    var parent = null;
    if (from) {
      var after = kit.find('fac', fromRef).it || from;
      parent = { id: from.id, name: str(from.name),
        political: { from: typeof before.political === 'number' ? before.political : null, to: after.cohesion ? after.cohesion.political : null },
        strength: { from: typeof before.strength === 'number' ? before.strength : null, to: after.strength } };
      lines.push('从' + str(from.name) + '分出：' + str(from.name) + (after.cohesion ? '政治统一 ' + num(before.political) + ' → ' + num(after.cohesion.political) + '，' : '') +
        '实力 ' + num(before.strength) + ' → ' + num(after.strength) + '。');
    }
    lines.push('缺省记的：实力 ' + num(fac.strength) + '、财力 ' + num(fac.economy) + '、对玩家那一方' + str(fac.attitude) + '（' + num(fac.playerRelation) + '）；' +
      '兵马照 0 记，地盘、兵马、与各方的关系不在这一笔里，另写。');
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: { faction: { id: fac.id, name: str(fac.name) }, type: L.type, leader: now ? { id: now.id, name: str(now.name), was: side } : null,
        from: parent, row: row }
    };
  }

  Referee.Writes.define({
    name: 'establish',
    field: 'faction_create',
    description: '立国：立一个新势力。首领要在世、眼下不领别的势力，立了就入新势力；一时没有的不写。写了 from 的，那一方的实力、政治统一往下掉。地盘、兵马、和各方的关系不在这一笔里，另写。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '名号' },
        type: { type: 'string', description: '起义军、割据、藩镇、王国、部落、教门之类' },
        leader: { type: 'string', description: '首领' },
        from: { type: 'string', description: '从哪一方分出，不是分出来的不写' },
        reason: { type: 'string', description: '前因后果' },
        matter: Referee.Writes.MATTER
      },
      required: ['name', 'type', 'reason'],
      additionalProperties: false
    },
    look: lookEstablish,
    run: runEstablish
  });

  // ─── 灭亡 ───
  // 怎么亡的：回写那段认得的五种（cause）。被征服、被并入的，人、地盘归亡于的那一方；内部崩解、分崩离析没有亡于谁；
  // 被取代的亡于谁只记进事件簿，人、地盘不随它走
  var FALL = { '被征服': 'conquered', '被并入': 'absorbed', '内部崩解': 'collapsed', '分崩离析': 'seceded_all', '被取代': 'replaced' };
  var TAKEN = { conquered: true, absorbed: true }, ALONE = { collapsed: true, seceded_all: true };
  var SHOWN = 12; // 回执里列名的人数，多了写「等几位」（账簿里记全）

  // 认一个势力：照名号认势力的落账（灭亡落账认势力、亡于谁，关系落账认两方），势力册里同名的分不清，不落。by 是哪个落账
  function oneFac(kit, ref, what, by) {
    var at = kit.find('fac', ref);
    if (!at.it) return { reason: what + kit.missText('fac', ref, at) + '。这笔不落' };
    if (at.namesakes.length) {
      return { reason: what + '势力册里还有同名的 ' + at.namesakes.map(function(f) { return kit.facLabel(f, true); }).join('；') +
        '。' + by + '照名号认势力，分不清是哪一个，这笔不落' };
    }
    return { it: at.it };
  }

  function lookFall(input, kit) {
    var str = kit.str;
    var got = oneFac(kit, input.faction, '', '灭亡落账');
    if (!got.it) return { stop: { ok: false, reason: got.reason } };
    var fac = got.it, name = str(fac.name);
    if (kit.isPlayerFac(fac)) return { stop: { ok: false, reason: kit.facLabel(fac, true) + '是玩家那一方，不许灭：玩家那一方亡了照终局办，不经写口。这笔不落' } };
    if (fac.id == null || !str(fac.id)) return { stop: { ok: false, reason: name + '在势力册里没有编号，灭亡落账注销不了，这笔不落' } };
    var how = FALL[str(input.how)];
    if (!how) return { stop: { ok: false, reason: '怎么亡的要写' + Object.keys(FALL).join('、') + '之一，这笔不落' } };
    var by = null;
    if (str(input.by)) {
      if (ALONE[how]) {
        return { stop: { ok: false, reason: str(input.how) + '的不写亡于谁：被别的势力打下来的写被征服，并进去的写被并入，叫别的势力取而代之的写被取代。这笔不落' } };
      }
      var won = oneFac(kit, input.by, '亡于谁：', '灭亡落账');
      if (!won.it) return { stop: { ok: false, reason: won.reason } };
      by = won.it;
      if (by === fac) return { stop: { ok: false, reason: '亡于谁写的就是' + name + '自己，这笔不落' } };
    } else if (TAKEN[how]) {
      return { stop: { ok: false, reason: str(input.how) + '的要写亡于谁（编号或全名），这笔不落' } };
    }
    // 出逃的人：落账照名字认（findCharByName），同名的分不清；要是亡了的那一方在世的人，写两遍的会扣两回忠诚
    var fled = [];
    if (input.fled != null) {
      if (!Array.isArray(input.fled)) return { stop: { ok: false, reason: '出逃的人写成一列（编号或全名），这笔不落' } };
      for (var i = 0; i < input.fled.length; i++) {
        var f = kit.find('char', input.fled[i]);
        if (!f.it) return { stop: { ok: false, reason: '出逃的人：' + kit.missText('char', input.fled[i], f) + '。这笔不落' } };
        var ch = f.it;
        if (f.namesakes.length) {
          return { stop: { ok: false, reason: '出逃的人：名册里还有同名的 ' + f.namesakes.map(function(c) { return kit.label(c, true); }).join('；') +
            '。落账照名字认出逃的人，分不清是哪一位，这笔不落' } };
        }
        if (fled.indexOf(ch) >= 0) return { stop: { ok: false, reason: '出逃的人里' + kit.label(ch) + '写了两遍，这笔不落' } };
        if (kit.dead(ch)) return { stop: { ok: false, reason: kit.label(ch, true) + '已殁，逃不了。这笔不落' } };
        if (kit.sideOf(ch) !== name) return { stop: { ok: false, reason: kit.label(ch) + '不是' + name + '的人，出逃的人写亡了的那一方的。这笔不落' } };
        fled.push(ch);
      }
    }
    var reason = str(input.reason);
    if (!reason) return { stop: { ok: false, reason: '缺缘由，这笔不落' } };
    var keys = [kit.facKey(fac)];
    if (by) keys.push(kit.facKey(by));
    fled.forEach(function(c) { keys.push(kit.keyOf(c)); });
    return { keys: keys, fac: fac, how: how, by: by, fate: str(input.fate), fled: fled, reason: reason };
  }

  function runFall(input, kit, how) {
    var str = kit.str, L = how.look, fac = L.fac, by = L.by, g = kit.world();
    var name = str(fac.name), id = str(fac.id), taken = !!(by && TAKEN[L.how]);
    var num = function(v) { return typeof v === 'number' ? String(v) : '未记'; };
    var n0 = function(v) { return typeof v === 'number' ? v : null; };
    var mine = function(list) { return (list || []).filter(function(x) { return x && kit.sideOf(x) === name; }); };
    // 落之前记下：这一方的人（落了以后各归哪里、忠诚掉多少照它比）、首领、亡于谁的实力兵马、军、战事、盟约各有几样（落了少了的就是随之除去的）、这一方的地盘
    var folk = mine(g.chars).map(function(c) { return { c: c, loyalty: c.loyalty }; });
    var lead = kit.leaderOf(fac), won = by ? { strength: by.strength, military: by.militaryStrength } : null;
    var armies = (g.armies || []).length, wars = (g.activeWars || []).length, pacts = (g.treaties || []).length;
    var owned = g._provinceToFaction || {};
    var lands = Object.keys(owned).filter(function(k) { var v = str(owned[k]); return v === name || v === id; });
    var row = { name: name, factionId: id, cause: L.how, reason: L.reason };
    if (by) row.conqueror = str(by.name);
    if (L.fate) row.leaderFate = L.fate;
    if (L.fled.length) row.refugees = L.fled.map(function(c) { return str(c.name); });
    var landed = kit.applyField('faction_dissolve', JSON.parse(JSON.stringify(row)), { _landFactionDissolve: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    // 落了以后读实数
    g = kit.world();
    var winner = by ? (kit.find('fac', by.id != null ? str(by.id) : str(by.name)).it || by) : null;
    var lines = [kit.facLabel(fac, true) + '亡了：' + str(input.how) + (by ? '，亡于' + str(by.name) : '') + '。'];
    if (taken) {
      lines.push(str(winner.name) + '实力 ' + num(won.strength) + ' → ' + num(winner.strength) +
        (winner.militaryStrength !== won.military ? '，兵马 ' + num(won.military) + ' → ' + num(winner.militaryStrength) : '') + '。');
    } else if (by) {
      lines.push(str(by.name) + '只记进事件簿，人、地盘不随它走，要归它的另写。');
    }
    // 人：各归哪里，忠诚掉了的写实数；出逃的标出来
    var living = folk.filter(function(p) { return !kit.dead(p.c); }), groups = {}, order = [];
    living.forEach(function(p) {
      var to = kit.sideOf(p.c);
      if (!groups[to]) { groups[to] = []; order.push(to); }
      groups[to].push(p);
    });
    var who = function(p) {
      var bits = [];
      if (L.fled.indexOf(p.c) >= 0) bits.push('出逃');
      if (p.c.loyalty !== p.loyalty) bits.push('忠诚 ' + num(p.loyalty) + ' → ' + num(p.c.loyalty));
      return str(p.c.name) + (bits.length ? '（' + bits.join('，') + '）' : '');
    };
    if (!living.length) lines.push(name + '名下没有在世的人。');
    order.forEach(function(to) {
      var ps = groups[to];
      lines.push(name + '的人' + (to === name ? '仍记在' + name + '名下：' : to === '无所属' ? '散了，归无所属：' : '归了' + to + '：') +
        ps.slice(0, SHOWN).map(who).join('、') + (ps.length > SHOWN ? '等 ' + ps.length + ' 位' : '（' + ps.length + ' 位）') +
        (taken && to === str(winner.name) ? '，归过去的照规矩掉忠诚、添压力' : '') + '。');
    });
    var dead = folk.filter(function(p) { return kit.dead(p.c); }), deadTo = {};
    dead.forEach(function(p) { var to = kit.sideOf(p.c); deadTo[to] = (deadTo[to] || 0) + 1; });
    Object.keys(deadTo).forEach(function(to) {
      lines.push('已殁的 ' + deadTo[to] + ' 位' + (to === name ? '仍记在' + name + '名下' : to === '无所属' ? '改记成无所属' : '也改记到了' + to) + '。');
    });
    if (lead) {
      var side = kit.sideOf(lead);
      lines.push('首领' + str(lead.name) + '：' + (L.fate ? '下落记「' + L.fate + '」，只进事件簿（人怎样以名册为准，死了的另调生死）；' : '') +
        '眼下' + (kit.dead(lead) ? '已殁' : '在世，' + (side === '无所属' ? '无所属' : '归' + side)) + '。');
    } else if (L.fate) {
      lines.push('首领出缺，写的下落「' + L.fate + '」只进事件簿。');
    }
    var cut = [], a = armies - (g.armies || []).length, w = wars - (g.activeWars || []).length, t = pacts - (g.treaties || []).length;
    if (a) cut.push('军 ' + a + ' 支' + (taken ? '（不归' + str(winner.name) + '）' : ''));
    if (w) cut.push('战事 ' + w + ' 起');
    if (t) cut.push('盟约 ' + t + ' 条');
    if (cut.length) lines.push('随之除去：' + cut.join('、') + '。');
    if (lands.length) {
      var now = g._provinceToFaction || {}, bits = [];
      var to = taken ? lands.filter(function(k) { var v = str(now[k]); return v === str(winner.name) || (winner.id != null && v === str(winner.id)); }).length : 0;
      var empty = lands.filter(function(k) { return !str(now[k]); }).length, rest = lands.length - to - empty;
      if (to) bits.push([to, '归了' + str(winner.name)]);
      if (empty) bits.push([empty, '空出，归谁另写']);
      if (rest) bits.push([rest, '另有归属']);
      lines.push('地盘 ' + lands.length + ' 处' + (bits.length === 1 ? bits[0][1] : '：' + bits.map(function(b) { return b[0] + ' 处' + b[1]; }).join('，')) + '。');
    }
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: {
        faction: { id: fac.id, name: name }, how: str(input.how),
        by: by ? { id: by.id, name: str(by.name), taken: taken,
          strength: { from: n0(won.strength), to: n0(winner.strength) }, military: { from: n0(won.military), to: n0(winner.militaryStrength) } } : null,
        leader: lead ? { id: lead.id, name: str(lead.name), fate: L.fate || null, dead: kit.dead(lead), side: kit.sideOf(lead) } : null,
        people: living.map(function(p) {
          return { id: p.c.id, name: str(p.c.name), to: kit.sideOf(p.c), fled: L.fled.indexOf(p.c) >= 0, loyalty: { from: n0(p.loyalty), to: n0(p.c.loyalty) } };
        }),
        dead: dead.length, armies: a, wars: w, treaties: t, lands: lands.length, row: row
      }
    };
  }

  Referee.Writes.define({
    name: 'fall',
    field: 'faction_dissolve',
    description: '灭亡：一个势力亡了；玩家那一方不收，亡了照终局办。被征服、被并入的写 by 亡于谁：人和地盘归它，它的实力涨亡国的四成、兵马涨三成。内部崩解、分崩离析、被取代的，人归无所属，地盘空出。亡国的军一并除去，战事、盟约了结。首领若死了另写 death。',
    parameters: {
      type: 'object',
      properties: {
        faction: { type: 'string', description: '哪个势力' },
        how: { type: 'string', enum: Object.keys(FALL) },
        by: { type: 'string', description: '亡于谁' },
        fate: { type: 'string', description: '首领下落：降、被擒、出奔……' },
        fled: { type: 'array', items: { type: 'string' }, description: '出逃的人，忠诚再掉一截'},
        reason: { type: 'string', description: '前因后果' },
        matter: Referee.Writes.MATTER
      },
      required: ['faction', 'how', 'reason'],
      additionalProperties: false
    },
    look: lookFall,
    run: runFall
  });

  // ─── 和战 ───
  // 记的是数的照数；没记、不是数的回 null（落账照缺省起算）
  function numOf(v) { return v != null && v !== '' && isFinite(Number(v)) ? Number(v) : null; }
  function said(v) { return v == null ? '未记' : String(v); }
  // 已覆灭的：标了覆灭的，和实力已是 0 的（游戏别处都当它已灭：给模型的世界写它已覆灭，封臣、宗主也不认它）；玩家那一方实力 0 不当已灭
  function fallenWhy(fac, kit) {
    var s = numOf(fac.strength);
    return fac.destroyed ? '已覆灭' : !kit.isPlayerFac(fac) && s != null && s <= 0 ? '实力已是 0，照规矩算已覆灭' : '';
  }
  // 哪种：关系往哪边动（交好、交恶），宣战、讲和（战事那本），立约、毁约（盟约那本），称臣、脱离、改贡（封臣那本）
  var MOOD = { '交好': 1, '交恶': -1 };
  var KINDS = Object.keys(MOOD).concat(['宣战', '讲和', '立约', '毁约', '称臣', '脱离', '改贡']);
  // 哪个落账照名号认两方（回话里说是哪个落账分不清同名的）
  var BY = { '交好': '关系落账', '交恶': '关系落账', '宣战': '宣战落账', '讲和': '讲和落账', '立约': '立约落账', '毁约': '毁约落账',
    '称臣': '封臣落账', '脱离': '封臣落账', '改贡': '封臣落账' };
  // 几个参数各是哪几种写的：别几种的参数写了的不落（写错了种，或把两件事写成一笔）
  var OWN = { degree: ['交好', '交恶'], casusBelli: ['宣战'], breach: ['宣战'], pact: ['立约', '毁约'], months: ['立约'],
    bond: ['称臣', '改贡'], tribute: ['称臣', '改贡'] };
  // 宗藩的样子：封臣那本的四种（tm-feudal.js 的 VASSAL_RELATION_TYPES）
  var BOND = { '封臣': 'vassal', '朝贡': 'tributary', '羁縻': 'jimi', '藩镇': 'fanzhen' };
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  // 写了的几个参数（写的是空白的不算）
  function given(input, names) { return names.filter(function(n) { return input[n] != null && String(input[n]).trim() !== ''; }); }
  function oddOf(input, kind) {
    var odd = given(input, Object.keys(OWN)).filter(function(n) { return OWN[n].indexOf(kind) < 0; }), whose = {};
    if (!odd.length) return '';
    odd.forEach(function(n) { var k = OWN[n].join('、'); (whose[k] = whose[k] || []).push(n); });
    return kind + '不写 ' + odd.join('、') + '（' + Object.keys(whose).map(function(k) { return whose[k].join('、') + ' 是' + k + '写的'; }).join('，') + '），这笔不落';
  }

  function lookDiplomacy(input, kit) {
    var kind = kit.str(input.kind), by = BY[kind] || '和战落账';
    var one = oneFac(kit, input.faction, '', by);
    if (!one.it) return stop(one.reason);
    var two = oneFac(kit, input.other, '另一方：', by);
    if (!two.it) return stop(two.reason);
    var a = one.it, b = two.it;
    if (a === b) return stop('两方写的都是' + kit.facLabel(a, true) + '，自己对自己没有和战可言，这笔不落');
    for (var i = 0; i < 2; i++) {
      var gone = fallenWhy([a, b][i], kit);
      if (gone) return stop(kit.facLabel([a, b][i], true) + gone + '，和战不落');
    }
    var reason = kit.str(input.reason);
    if (KINDS.indexOf(kind) < 0) return stop('哪种要写' + KINDS.join('、') + '之一，这笔不落');
    var odd = oddOf(input, kind);
    if (odd) return stop(odd);
    var look = { '宣战': lookDeclare, '讲和': lookPeace, '立约': lookMake, '毁约': lookBreak, '称臣': lookSubmit, '脱离': lookLeave, '改贡': lookTerms }[kind];
    return look ? look(input, kit, a, b, reason) : lookMood(input, kit, a, b, kind, reason);
  }

  // 交好、交恶：两方之间的关系往哪边动
  function lookMood(input, kit, a, b, kind, reason) {
    var str = kit.str, dir = MOOD[kind];
    var deg = str(input.degree), n = kit.degree(deg);
    if (n == null) return stop('写了' + kind + '，要写动多少：' + Referee.Writes.DEGREES.join('、') + '之一，这笔不落');
    if (!reason) return stop('缺缘由，这笔不落');
    // 只有两向都已到头才无需落账。
    var edge = dir > 0 ? 100 : -100, ab = kit.relationOf(a, b), ba = kit.relationOf(b, a);
    var me = kit.playerFac(), side = me === a ? b : me === b ? a : null;
    var pr = side ? (side === a ? ab : ba).value : null;
    if (ab.value === edge && ba.value === edge) {
      return { stop: { ok: true, changed: false, text: kit.facLabel(a) + '与' + kit.facLabel(b) + '关系已是 ' + edge +
        (side ? '，' + str(side.name) + '对玩家那一方已是 ' + pr : '') + '，没有改动' } };
    }
    var key = kit.pairKey(a, b);
    return {
      keys: [key], a: a, b: b, kind: kind, deg: deg, by: dir * n, reason: reason, ab: ab, ba: ba,
      side: side, pr: pr,
      moves: [{ what: key + '·关系', dir: dir, text: str(a.name) + '与' + str(b.name) + kind + '（' + deg + '）' }]
    };
  }

  // 宣战：faction 是攻方，other 是守方。由头照本局的理由表认（名字、编号都认，不写照无端开衅）。已在交战的不落；
  // 两方之间还有约、还在停战期内的是背约，breach 写明缘由才落（没有可背的约，breach 不写）
  function lookDeclare(input, kit, a, b, reason) {
    var str = kit.str, CB = global.CasusBelliSystem, both = kit.facLabel(a, true) + '与' + kit.facLabel(b, true);
    if (!reason) return stop('缺缘由，这笔不落');
    if (!CB || typeof CB.findCB !== 'function' || !global.TreatySystem || !global.WarWeightSystem) return stop('战事那本没装上，宣战不落');
    var wars = kit.warsBetween(a, b);
    if (wars.length) return stop(both + '已在交战：' + wars.map(kit.warText).join('，') + '。宣战不落');
    var cbIn = str(input.casusBelli), cb = CB.findCB(cbIn || 'none');
    if (!cb) {
      var names = (typeof CB.types === 'function' ? CB.types() : []).map(function(t) { return str(t.name); }).filter(Boolean);
      return stop('由头「' + cbIn + '」认不出：写本局的宣战理由之一（名字或编号）' + (names.length ? '：' + names.join('、') : '') +
        '；不写照「无端开衅」。这笔不落');
    }
    var until = kit.truceUntil(a, b), pacts = kit.pactsBetween(a, b), breach = str(input.breach);
    var held = (until ? ['还在停战期内（' + global.WarWeightSystem.truceLabel(until) + '）'] : []).concat(pacts.length ? ['之间还有约：' + pacts.map(kit.pactText).join('、')] : []);
    if (held.length && !breach) {
      return stop(both + held.join('，') + '。宣战就是背约：真要背约开战，在 breach 写明缘由（谁不顾约、为何）；不背约就不落');
    }
    if (breach && !held.length) return stop(both + '之间没有约、不在停战期内，宣战不是背约，breach 不写，这笔不落');
    return {
      keys: [kit.pairKey(a, b)], a: a, b: b, kind: '宣战', reason: reason,
      cb: { id: str(cb.id), name: str(cb.name) }, cbGiven: !!cbIn, until: until, breach: breach, pacts: pacts.map(function(t) { return pactRow(kit, t); })
    };
  }

  // 讲和：两方之间的战事都了结，立一份停战之约。两方之间没有战事的不落
  function lookPeace(input, kit, a, b, reason) {
    if (!reason) return stop('缺缘由，这笔不落');
    if (!global.CasusBelliSystem || !global.TreatySystem || !global.WarWeightSystem) return stop('战事那本没装上，讲和不落');
    var wars = kit.warsBetween(a, b);
    if (!wars.length) return stop(kit.facLabel(a, true) + '与' + kit.facLabel(b, true) + '之间没有战事，讲和不落（关系要动写交好）');
    // 会随主战一起了结的应盟战也要先看后写。不把无关联的旧战算进本次回执。
    var keys = [kit.pairKey(a, b)], linked = [];
    wars.forEach(function(main) {
      global.CasusBelliSystem.linkedDefenses(main).forEach(function(w) {
        var ally = kit.world().facs.find(function(f) { return f && f.name === w.defender; });
        var key = kit.pairKey(main.attacker === a.name ? a : b, ally);
        if (keys.indexOf(key) < 0) keys.push(key);
        linked.push(w);
      });
    });
    wars = wars.concat(linked);
    return {
      keys: keys, a: a, b: b, kind: '讲和', reason: reason,
      wars: wars.map(function(w) { return { attacker: kit.str(w.attacker), defender: kit.str(w.defender), text: kit.warText(w) }; })
    };
  }

  // 一份约记进账、回话里的样子：哪种、叫什么、到哪一回合
  function pactRow(kit, t) { return { type: kit.str(t.type), typeName: kit.pactName(t), expiryTurn: kit.pactEnd(t), text: kit.pactText(t) }; }

  // 立约：两方立一份约，种类照本局的条约表认（名字、编号都认），约期不写照条约表。两方在交战的不落（先讲和，讲和自会立停战之约）；
  // 同种的约已在的没有改动。朝贡是宗藩之间的事，归封臣那本（称臣），不立成两方的约
  function lookMake(input, kit, a, b, reason) {
    var str = kit.str, T = global.TreatySystem, both = kit.facLabel(a, true) + '与' + kit.facLabel(b, true);
    if (!reason) return stop('缺缘由，这笔不落');
    if (!T || typeof T.typeOf !== 'function' || typeof T.types !== 'function') return stop('盟约那本没装上，立约不落');
    var pactIn = str(input.pact), tpl = pactIn ? T.typeOf(pactIn) : null, tribute = T.typeOf('tribute');
    var isTribute = function(t) { return !!tribute && str(t.id) === str(tribute.id); };
    if (!tpl) {
      var names = T.types().filter(function(t) { return !isTribute(t); }).map(function(t) { return str(t.name); }).filter(Boolean);
      return stop((pactIn ? '约「' + pactIn + '」认不出' : '立约要写 pact') + '：写本局条约表里的一种（名字或编号）：' + names.join('、') + '。这笔不落');
    }
    if (isTribute(tpl)) return stop('朝贡是宗藩之间的事，记在封臣那本：写称臣（bond 写朝贡），不立成两方的约，这笔不落');
    var months = input.months == null || input.months === '' ? null : Number(input.months);
    if (months != null && !(Number.isInteger(months) && months >= 0)) return stop('约期 months 写几个月（整数，0 是不限期），这笔不落');
    var wars = kit.warsBetween(a, b);
    if (wars.length) return stop(both + '正在交战：' + wars.map(kit.warText).join('，') + '。交战中不立约，先讲和（讲和自会立停战之约），这笔不落');
    var same = kit.pactsBetween(a, b).filter(function(t) { return t.typeName != null && str(t.type) === str(tpl.id) || kit.pactName(t) === str(tpl.name); });
    if (same.length) return { stop: { ok: true, changed: false, text: both + '已有' + same.map(kit.pactText).join('、') + '，没有改动' } };
    return { keys: [kit.pairKey(a, b)], a: a, b: b, kind: '立约', reason: reason, pact: { id: str(tpl.id), name: str(tpl.name) }, months: months };
  }

  // 毁约：faction 毁了与 other 之间的约，pact 写约名（两方现值里列的那个），两方之间还在的约里叫这个名字的都毁，记在 faction 名下
  function lookBreak(input, kit, a, b, reason) {
    var str = kit.str, T = global.TreatySystem, both = kit.facLabel(a, true) + '与' + kit.facLabel(b, true);
    if (!reason) return stop('缺缘由，这笔不落');
    if (!T || typeof T.breakTreaty !== 'function') return stop('盟约那本没装上，毁约不落');
    var held = kit.pactsBetween(a, b), pactIn = str(input.pact);
    if (!held.length) return stop(both + '之间没有约，毁约不落');
    var hit = held.filter(function(t) { return kit.pactName(t) === pactIn; });
    if (!hit.length) {
      return stop((pactIn ? both + '之间没有「' + pactIn + '」' : '毁约要写 pact：毁哪份约（约名）') + '。还在的约：' + held.map(kit.pactText).join('、') + '。这笔不落');
    }
    return { keys: [kit.pairKey(a, b)], a: a, b: b, kind: '毁约', reason: reason, until: kit.truceUntil(a,b), pact: pactIn, pacts: hit.map(function(t) { return pactRow(kit, t); }) };
  }

  // 宗藩的条款：bond（样子，称臣要写）、tribute（贡率百分之几，5 到 80 的整数，称臣、改贡都要写）。回 { type, tribute } 或 { stop }
  function termsOf(input, kind) {
    var bondIn = input.bond == null ? '' : String(input.bond).trim(), type = '';
    if (bondIn) {
      type = BOND[bondIn];
      if (!type) return { stop: stop('宗藩的样子 bond 写' + Object.keys(BOND).join('、') + '之一，这笔不落') };
    } else if (kind === '称臣') {
      return { stop: stop('称臣要写 bond：宗藩的样子，' + Object.keys(BOND).join('、') + '之一，这笔不落') };
    }
    if (input.tribute == null || input.tribute === '') return { stop: stop(kind + '要写 tribute：贡率，百分之几（5 到 80 的整数），这笔不落') };
    var t = Number(input.tribute);
    if (!(Number.isInteger(t) && t >= 5 && t <= 80)) return { stop: stop('贡率 tribute 写百分之几：5 到 80 的整数，这笔不落') };
    return { type: type, tribute: t };
  }
  // 一方的宗主怎么说（两方之间没有宗藩时，回话里各说一句）
  function liegeSaid(kit, f) { var l = kit.str(f.liege); return kit.str(f.name) + (l ? '奉' + l + '为宗主' : '没有宗主'); }
  // 宗藩记进账、回话里的样子
  function bondRow(kit, d) { return { vassal: kit.str(d.vassal.name), liege: kit.str(d.liege.name), type: d.type, label: d.label, named: d.named, tribute: d.tribute }; }
  function vassalBook() { return typeof global.establishVassalage === 'function' && typeof global.breakVassalage === 'function' && typeof global.setVassalTerms === 'function' && typeof global.liegeChainOf === 'function'; }

  // 称臣：faction 奉 other 为宗主，bond 写样子，tribute 写贡率。两方在交战的不落（先讲和）；faction 已奉别家的不落（先脱离）；
  // 成环的（other 往上数本是 faction 的藩属）不落；已奉 other 的，样子、贡率一样的没有改动，不一样的写改贡
  function lookSubmit(input, kit, a, b, reason) {
    var str = kit.str, both = kit.facLabel(a, true) + '与' + kit.facLabel(b, true);
    if (!reason) return stop('缺缘由，这笔不落');
    if (!vassalBook()) return stop('封臣那本没装上，称臣不落');
    var terms = termsOf(input, '称臣');
    if (terms.stop) return terms.stop;
    var wars = kit.warsBetween(a, b);
    if (wars.length) return stop(both + '正在交战：' + wars.map(kit.warText).join('，') + '。交战中不称臣，先讲和（讲和自会立停战之约），这笔不落');
    var had = str(a.liege);
    if (had === str(b.name)) {
      var d = kit.bondOf(a, b);
      if (d.type === terms.type && d.tribute === terms.tribute) return { stop: { ok: true, changed: false, text: kit.bondText(d) + '，没有改动' } };
      return stop(kit.bondText(d) + '。要改宗藩的样子、贡率写改贡，这笔不落');
    }
    if (had) return stop(str(a.name) + '现奉' + had + '为宗主。改奉' + str(b.name) + '先写脱离（' + str(a.name) + '与' + had + '），这笔不落');
    var up = global.liegeChainOf(str(b.name)), at = up.indexOf(str(a.name));
    if (at >= 0) {
      return stop(str(b.name) + '本是' + str(a.name) + '的藩属（往上数：' + [str(b.name)].concat(up.slice(0, at + 1)).join('→') + '），' +
        str(a.name) + '再奉它为宗主就成了环。要倒过来的，先写脱离，这笔不落');
    }
    return { keys: [kit.pairKey(a, b)], a: a, b: b, kind: '称臣', reason: reason, type: terms.type, tribute: terms.tribute };
  }

  // 脱离：两方之间的宗藩解了，faction 是断的那一方（藩属自去、宗主不认都写脱离）。两方之间没有宗藩的不落
  function lookLeave(input, kit, a, b, reason) {
    if (!reason) return stop('缺缘由，这笔不落');
    if (!vassalBook()) return stop('封臣那本没装上，脱离不落');
    var d = kit.bondOf(a, b);
    if (!d) return stop(kit.facLabel(a, true) + '与' + kit.facLabel(b, true) + '之间没有宗藩（' + liegeSaid(kit, a) + '，' + liegeSaid(kit, b) + '），脱离不落');
    return { keys: [kit.pairKey(a, b)], a: a, b: b, kind: '脱离', reason: reason, bond: d, was: bondRow(kit, d), text: kit.bondTerms(d) };
  }

  // 改贡：两方之间宗藩的贡率改成 tribute，样子要一并改的写 bond。两方之间没有宗藩的不落（立宗藩写称臣）；样子、贡率都一样的没有改动
  function lookTerms(input, kit, a, b, reason) {
    if (!reason) return stop('缺缘由，这笔不落');
    if (!vassalBook()) return stop('封臣那本没装上，改贡不落');
    var d = kit.bondOf(a, b);
    if (!d) return stop(kit.facLabel(a, true) + '与' + kit.facLabel(b, true) + '之间没有宗藩（' + liegeSaid(kit, a) + '，' + liegeSaid(kit, b) + '），改贡不落（立宗藩写称臣）');
    var terms = termsOf(input, '改贡');
    if (terms.stop) return terms.stop;
    var type = terms.type || d.type;
    if (type === d.type && terms.tribute === d.tribute) return { stop: { ok: true, changed: false, text: kit.bondText(d) + '，没有改动' } };
    return { keys: [kit.pairKey(a, b)], a: a, b: b, kind: '改贡', reason: reason, bond: d, was: bondRow(kit, d), type: type, tribute: terms.tribute };
  }

  function runDiplomacy(input, kit, how) {
    var run = { '宣战': runDeclare, '讲和': runPeace, '立约': runMake, '毁约': runBreak, '称臣': runSubmit, '脱离': runLeave, '改贡': runTerms }[how.look.kind] || runMood;
    return run(input, kit, how);
  }
  // 落了以后照编号再认一遍，读实数
  function againOf(kit, f) { return (f.id != null ? kit.find('fac', String(f.id)).it : null) || f; }
  function sidesOf(kit, a, b) { return [{ id: a.id, name: kit.str(a.name) }, { id: b.id, name: kit.str(b.name) }]; }

  function runMood(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b, side = L.side;
    var row = { from: str(a.name), to: str(b.name), relation_delta: L.by, event: L.reason };
    var landed = kit.applyField('faction_relation_shift', JSON.parse(JSON.stringify(row)), { _landFactionRelationShift: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var a2 = againOf(kit, a), b2 = againOf(kit, b), ab = kit.relationOf(a2, b2), tag = '（' + L.kind + '·' + L.deg + '）';
    var ba = kit.relationOf(b2, a2);
    var way = function(x, y, was, now) {
      return str(x.name) + '→' + str(y.name) + (was === now ? '已是 ' + now : ' ' + said(was) + ' → ' + said(now));
    };
    var head = kit.facLabel(a2) + '与' + kit.facLabel(b2) + '·关系 ';
    var lines = [head + (L.ba.value === L.ab.value && ba.value === ab.value ?
      said(L.ab.value) + ' → ' + said(ab.value) :
      way(a,b,L.ab.value,ab.value) + '，' + way(b,a,L.ba.value,ba.value)) + tag + '。'];
    var prTo = side === a ? ab.value : ba.value;
    if (side) {
      lines.push(str(side.name) + '对玩家那一方' + (L.pr === prTo ? '已是 ' + prTo + '，这一样没有改动。' :
        ' ' + said(L.pr) + ' → ' + said(prTo) + '。'));
    }
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: {
        sides: sidesOf(kit, a, b), kind: L.kind, degree: L.deg,
        relation: { from: L.ab.value, to: ab.value, reverse: L.ba.value },
        player: side ? { faction: { id: side.id, name: str(side.name) }, from: L.pr, to: prTo, row: null } : null,
        row: row
      }
    };
  }

  // 宣战落了：回执写谁向谁宣战、由头（照落下的那场战事读），背约毁了什么，守方的同盟谁应约参战。战事、约的编号是现掷的
  // （续办重办出的不同），回执和账上都不写，照两方认；新落的照落之前没有的编号认出来
  function runDeclare(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b;
    var wars = function() { var g = kit.world(); return g && Array.isArray(g.activeWars) ? g.activeWars : []; };
    var had = wars().map(function(w) { return w && w.id; });
    var row = { attacker: str(a.name), defender: str(b.name), casusBelli: L.cb.id, reason: L.reason };
    if (L.breach) row.breach = L.breach;
    var landed = kit.applyField('faction_war_declare', JSON.parse(JSON.stringify(row)), { _landFactionWarDeclare: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var fresh = wars().filter(function(w) { return w && had.indexOf(w.id) < 0; });
    var main = fresh.filter(function(w) { return !w._alliedWar && w.attacker === row.attacker && w.defender === row.defender; })[0];
    var allies = fresh.filter(function(w) { return w._alliedWar; }).map(function(w) { return str(w.defender); });
    var cbName = str(main.casusBelliName), a2 = againOf(kit, a), b2 = againOf(kit, b);
    var lines = [kit.facLabel(a2) + '向' + kit.facLabel(b2) + '宣战，由头「' + cbName + '」' + (L.cbGiven ? '' : '（没写由头，照无端开衅）') + '。'];
    if (L.breach) {
      var broke = (L.until && !L.pacts.some(global.TreatySystem.isTruce) ? ['停战之期（本' + global.WarWeightSystem.truceLabel(L.until) + '）作废'] : []).concat(L.pacts.length ? ['毁了' + L.pacts.map(function(p) { return p.text; }).join('、')] : []);
      lines.push('背约：' + broke.join('，') + '，记在' + str(a.name) + '名下。');
    }
    if (allies.length) lines.push(str(b.name) + '的同盟应约参战：' + allies.join('、') + '，各与' + str(a.name) + '开战。');
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: {
        sides: sidesOf(kit, a, b), kind: '宣战', casusBelli: { id: L.cb.id, name: cbName },
        war: { attacker: str(main.attacker), defender: str(main.defender), startTurn: main.startTurn, truceMonths: main.truceMonths },
        allies: allies, breach: L.breach || '', broke: L.breach ? { truceUntil: L.until, pacts: L.pacts } : null, row: row
      }
    };
  }

  // 讲和落了：回执写了结了哪几场、停战期到哪一回合、立的停战之约到哪一回合（落账了结战事必上停战期、立不成约整批不落，两样落了必在）
  function runPeace(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b;
    var row = { from: str(a.name), to: str(b.name), reason: L.reason };
    if (a.id != null && str(a.id)) row.fromId = a.id;
    if (b.id != null && str(b.id)) row.toId = b.id;
    var landed = kit.applyField('faction_war_peace', JSON.parse(JSON.stringify(row)), { _landFactionWarPeace: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var a2 = againOf(kit, a), b2 = againOf(kit, b), until = kit.truceUntil(a2, b2);
    var pact = kit.pactsBetween(a2, b2).filter(function(t) { return t.type === 'truce'; }).pop();
    var lines = [kit.facLabel(a2) + '与' + kit.facLabel(b2) + '讲和，了结战事' + (L.wars.length > 1 ? L.wars.length + '场' : '') + '：' +
      L.wars.map(function(w) { return w.text; }).join('，') + '。'];
    var pn = kit.pactName(pact), pe = kit.pactEnd(pact);
    lines.push('停战期' + global.WarWeightSystem.truceLabel(until) + '；立' + pactSaid(pn, pe) + '。');
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: {
        sides: sidesOf(kit, a, b), kind: '讲和', ended: L.wars, truceUntil: until,
        pact: { type: str(pact.type), typeName: pn, expiryTurn: pe }, row: row
      }
    };
  }

  // 立的一份约在回执里怎么写：「名」之约，到哪一回合（剧本的条约表自定名字的「罢兵之约」不再缀之约）
  function pactSaid(name, end) { return '「' + name + '」' + (/约$/.test(name) ? '' : '之约') + (end ? '，至第' + end + '回合' : '，不限期'); }

  // 立约落了：回执写两方立了什么约、到哪一回合（照落下的那份读：落之前两方之间没有的编号；约的编号是现掷的，回执、账上不写）
  function runMake(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b;
    var had = kit.pactsBetween(a, b).map(function(t) { return t.id; });
    var row = { from: str(a.name), to: str(b.name), pact: L.pact.id, reason: L.reason };
    if (a.id != null && str(a.id)) row.fromId = a.id;
    if (b.id != null && str(b.id)) row.toId = b.id;
    if (L.months != null) row.months = L.months;
    var landed = kit.applyField('faction_pact_make', JSON.parse(JSON.stringify(row)), { _landFactionPactMake: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var a2 = againOf(kit, a), b2 = againOf(kit, b);
    var pact = kit.pactsBetween(a2, b2).filter(function(t) { return had.indexOf(t.id) < 0; }).pop();
    var pn = kit.pactName(pact), pe = kit.pactEnd(pact);
    return {
      ok: true, changed: true, text: kit.facLabel(a2) + '与' + kit.facLabel(b2) + '立' + pactSaid(pn, pe) + '。',
      entry: { sides: sidesOf(kit, a, b), kind: '立约', pact: { type: str(pact.type), typeName: pn, expiryTurn: pe }, months: L.months, row: row }
    };
  }

  // 毁约落了：回执写谁毁了与谁的哪几份约、记在谁名下；写明停战期是否随之解除，还剩哪几份约
  function runBreak(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b;
    var row = { from: str(a.name), to: str(b.name), pact: L.pact, reason: L.reason };
    var landed = kit.applyField('faction_pact_break', JSON.parse(JSON.stringify(row)), { _landFactionPactBreak: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var a2 = againOf(kit, a), b2 = againOf(kit, b), until = kit.truceUntil(a2, b2), left = kit.pactsBetween(a2, b2);
    var lines = [kit.facLabel(a2) + '毁了与' + kit.facLabel(b2) + '的' + L.pacts.map(function(p) { return p.text; }).join('、') + '，记在' + str(a.name) + '名下。'];
    if (until) lines.push('两方仍在停战期内（' + global.WarWeightSystem.truceLabel(until) + '）。');
    else if (L.until) lines.push('两方停战期解除。');
    if (left.length) lines.push('还在的约：' + left.map(kit.pactText).join('、') + '。');
    return {
      ok: true, changed: true, text: lines.join(''),
      entry: { sides: sidesOf(kit, a, b), kind: '毁约', broke: L.pacts, truceUntil: until, row: row }
    };
  }

  // 称臣落了：回执写谁奉谁为宗主、样子、贡率（照落下的读）
  function runSubmit(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b;
    var row = { action: 'establish', vassal: str(a.name), liege: str(b.name), relationType: L.type, tributeRate: L.tribute / 100, reason: L.reason };
    var landed = kit.applyField('vassal_changes', JSON.parse(JSON.stringify(row)), { _landFactionVassal: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var d = kit.bondOf(againOf(kit, a), againOf(kit, b));
    return {
      ok: true, changed: true, text: kit.bondText(d) + '。',
      entry: { sides: sidesOf(kit, a, b), kind: '称臣', bond: bondRow(kit, d), row: row }
    };
  }

  // 脱离落了：回执写谁断的、原先的宗藩样子和贡率
  function runLeave(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b, v = L.bond.vassal, l = L.bond.liege;
    var row = { action: 'break', vassal: str(v.name), liege: str(l.name), by: str(a.name), reason: L.reason };
    var landed = kit.applyField('vassal_changes', JSON.parse(JSON.stringify(row)), { _landFactionVassal: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var v2 = againOf(kit, v), l2 = againOf(kit, l);
    var head = a === v ? kit.facLabel(v2) + '脱离' + kit.facLabel(l2) + '，' : kit.facLabel(l2) + '与' + kit.facLabel(v2) + '断了宗藩，';
    return {
      ok: true, changed: true, text: head + str(v.name) + '不再奉' + str(l.name) + '为宗主（原是' + L.text + '）。',
      entry: { sides: sidesOf(kit, a, b), kind: '脱离', by: { id: a.id, name: str(a.name) }, was: L.was, row: row }
    };
  }

  // 改贡落了：回执写宗藩的样子、贡率前后（照落下的读）
  function runTerms(input, kit, how) {
    var str = kit.str, L = how.look, a = L.a, b = L.b, was = L.was;
    var row = { action: 'change_tribute', vassal: was.vassal, liege: was.liege, tributeRate: L.tribute / 100, reason: L.reason };
    if (L.type !== was.type) row.relationType = L.type;
    var landed = kit.applyField('vassal_changes', JSON.parse(JSON.stringify(row)), { _landFactionVassal: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var d = kit.bondOf(againOf(kit, a), againOf(kit, b)), now = bondRow(kit, d);
    var parts = (now.type !== was.type ? ['样子由' + was.label + '改为' + now.label] : []).concat(now.tribute !== was.tribute ?
      ['贡率 ' + (was.tribute != null ? was.tribute + '%' : '未记') + ' → ' + now.tribute + '%'] : ['贡率照旧 ' + now.tribute + '%']);
    return {
      ok: true, changed: true, text: kit.facLabel(d.vassal) + '奉' + kit.facLabel(d.liege) + '为宗主，' + parts.join('，') + '。',
      entry: { sides: sidesOf(kit, a, b), kind: '改贡', was: was, bond: now, row: row }
    };
  }

  Referee.Writes.define({
    name: 'diplomacy',
    field: 'faction_relation_shift',
    description: '两方之间的事，kind 写哪种，别的几样只写那一种用得着的。各方都认，玩家那一方也照办。\n交好、交恶：关系升降，写 degree。下面几种都不动关系，要动另写一笔。\n宣战：faction 攻 other。两方还有约、还在停战期的就是背约，breach 写了缘由才落；守方的盟友会参战，回执写明。讲和：了结战事，立停战之约。\n立约、毁约：pact。交战中的先讲和。\n称臣：faction 奉 other 为宗主，写 bond、tribute；已奉别家的先脱离。脱离：faction 是断的那一方。改贡：改 tribute，bond 要改的也写。',
    parameters: {
      type: 'object',
      properties: {
        faction: { type: 'string', description: '一方：攻方、毁约的、称臣的、断宗藩的' },
        other: { type: 'string', description: '另一方：守方、宗主' },
        kind: { type: 'string', enum: KINDS },
        degree: { type: 'string', enum: Referee.Writes.DEGREES, description: '交好、交恶动多少' },
        casusBelli: { type: 'string', description: '宣战的由头，照本局的宣战理由写；不写是「无端开衅」' },
        breach: { type: 'string', description: '谁不顾约、为何' },
        pact: { type: 'string', description: '立约写本局条约表里的一种，毁约写两方现值里那份的名字' },
        months: { type: 'integer', description: '约期几个月，0 不限期；不写照条约表' },
        bond: { type: 'string', enum: Object.keys(BOND) },
        tribute: { type: 'integer', description: '贡率，百分之几' },
        reason: { type: 'string', description: '前因后果' },
        again: { type: 'string', description: '同一件里又来一笔时，为什么不是重复' },
        matter: Referee.Writes.MATTER
      },
      required: ['faction', 'other', 'kind', 'reason'],
      additionalProperties: false
    },
    look: lookDiplomacy,
    run: runDiplomacy
  });
})(typeof window !== 'undefined' ? window : globalThis);
