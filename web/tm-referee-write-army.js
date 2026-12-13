// tm-referee-write-army.js — 裁判的写口：军（推演两分·推2b-3）
//
// 军一组两个写口：army（一支军的事）、battle（一场仗，往后那刀）（规划稿推2b-3「军怎么拆」）。army 一个写口，几种按刀加，同和战：
// 参数的样子各种一样（哪支军、哪种、缘由），其余看哪种要，写口查；别几种的参数写了的不落。这里有军务一：调往、换帅、改隶；
// 军务三：整顿；军令回报：回报。
// 各方的军一样对待，玩家那一方也照这个写口办。
//
// 落法：折成 army_changes 的一条，经 applyAITurnChanges 在一次原子写里落。落账器那段 army_changes（诏令、奏疏、问对、朝会的输出
// 本来就走它）逐条调 TM.AIChange.Army.applyAIArmyChange；过回合的回写那段也只是逐条调它，所以不抽回写段、不加开关。
// 一条只写一样。军照编号认：编号写进 name，落账照名、编号一起认（findArmyForAIChange），写之前先拿落账的认法认一遍，认到的
// 不是这一支的不落。
//   调往：去处写进 destination。有地块的剧本照行军那本（TM.ArmyMarch）立行军令，从现在所在逐块走；去处照舆图认（认出几处的
//     取离此军路程最近的一处，同行军那本），先照行军那本算一遍路（plan，只算不写）：已驻那里、已在开往那里的没有改动；去处认不出、
//     无路可达、此军驻在哪认不出、散驻各地的不落。原有在途的令作废，从现在所在重走（行军那本的规矩），回执写明。
//     没有地块的剧本，去处照各方区划认（认对象·地块），落账照旧式只记去处的字。
//   换帅：新主帅写进 commander。落账照名字认人（编号也认，可换上主帅时又照名字认一遍补编号）：名册里同名的不落；要在世，
//     下狱、被俘的不落（军令承接那本也这样认能不能到军）。别的方的人也认，落账只改主帅、不动他归哪一方，回执写明；
//     他原已统领别的军的，照旧兼领，回执写明。已是主帅的没有改动。
//   改隶：改归的势力写进 faction，落账经 TM.FactionMembership.assignArmy，照名号认势力：势力册里同名的不落；已覆灭的不落。
//     主帅照旧记原来那一方，回执写明（人归哪一方另写）。已归那一方的没有改动。
//   整顿：士气、训练、补给、军心几样（items），各写往哪边动（升、降）、动多少（轻、中、重、极，照推演稿 5.5 的基数折成增减
//     2、5、10、18），写进 morale_delta 这几个增减，落账照增减落、到 0、100 为止；记的已到顶、到底的那一样没有改动。同一件下
//     同一支军同一样同方向已落过一笔的，再写先不落（疑似重复），真是另一笔在 again 写明。掌控先不开：剧本里掌控、私兵度两份
//     各写各的，落账一改掌控就照补数改写私兵度，等军的旧账那边归一（docs/jun-jiuzhang-20261213/prompt.md A4）。
// 没了的军（覆没、溃散、降、兵数记成 0 的）不落。
// 军令承接的军（晚唐，commandChain.mode 是 receipt：调兵、换帅、改隶要发令、候军中回报；tm-command-authority.js）：
//   调往、换帅、改隶照上面认过以后，落账那段不调不换，立一道候复的令（GM.commandOrders），回执写令号、经谁传达、第几回合起
//     才有回书（照军上记的使程折回合）。同样的令已在候复的没有改动；有一道没写明要办什么的（诏书里只说调某军），照这笔定明
//     （军令承接那本的规矩）。掌兵的人都不在了（殁、被俘、改投别方）的不落：令传不到，要先另定承命之人（写口眼下还不办）。
//   回报：军中对一道令怎么回，照掌兵的人的性情、利害定——奉行（照令办：落账那段调、换、改隶，令记作已奉行）、请缓（令仍候复，
//     可再回报）、拒绝（令记作未奉行，回心转意可再回报）；回书写进令里。经落账那段的 commandReceipt 落，掌兵的人全数具名。
//     回书之期没到的不落；奉行的照现状再认一遍，办不成的不落（军中不办就回拒绝）；令发出以后掌兵的人、主帅、去处、驻地、所属
//     变了的，回报时令作废（军令承接那本的规矩），回执写明、要办就重发。没写明要办什么的令、要交出军籍的令、几样并在一道的令
//     写口眼下不回；拟任的主将殁了、下狱、被俘的令，军令承接那本怎么回都落不下、也作废不了（军的旧账），写口拦下。
//   下令的人（by）：要经军令的军调往、换帅、改隶要写（谁下的令，定了照办还是立令候复），别的军可缺（写了记进明细）。认得准、
//     在世、没下狱被俘、是此军那一方的人才认：别方要动这支军，写此军那一方自己的人下令。掌兵的人只一位、他本人下令的调往、换帅，
//     落账那段带上下令的人（批开关 _armyActor），军令承接那本照「掌兵的人独掌、亲自下令」那条路照办、不立候复的令；落了以后核一遍
//     真照办了没有，没照办的报写口的毛病（以账为准）。改隶不走这条路（军令承接的规矩：改归别方要立令、候回报），掌兵的不止一位的
//     他本人下令也立令、候众人回报，回执写明。
//   整顿不经军令（军令承接那本只管主帅、去处、驻地、所属），照落。
// 先看后写的现值是「军」一类（键照编号）：驻地、去处、整顿那几样、要经军令的写传令经谁和候复的令，所属、主帅在称呼里；
// 换帅另看新主帅。
// 落账器那段不传本回合的变动表（recordChange），过回合的回写那段传；裁判接进管线（推3）时再看要不要补。
// 结案核不做：校验器现在的扫法扫不到调兵、换帅。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-army.js 要装在 tm-referee-writes.js 之后');

  var KINDS = ['调往', '换帅', '改隶', '整顿', '回报'];
  // 要经军令承接的几种（tm-command-authority.js 的 FIELDS：主帅、去处、驻地、所属）
  var ORDERED = ['调往', '换帅', '改隶'];
  // 几个参数各是哪几种写的：别几种的参数写了的不落（写错了种，或把两件事写成一笔）
  var OWN = { destination: ['调往'], commander: ['换帅'], to: ['改隶'], by: ORDERED, items: ['整顿'], again: ['整顿'], order: ['回报'], decision: ['回报'], report: ['回报'] };
  var WAY = { '升': 1, '降': -1 };
  // 回报：军中怎么回，折成军令承接那本 commandReceipt.decision 的三样
  var DECIDE = { '奉行': 'accepted', '请缓': 'delayed', '拒绝': 'refused' };
  // 令里记的那一样（军令承接那本 requested 的键）是哪种、照哪个参数再认一遍
  var ASKS = { destination: { kind: '调往', input: 'destination' }, commander: { kind: '换帅', input: 'commander' }, faction: { kind: '改隶', input: 'to' } };
  // 落账回的为什么没落（applyAIArmyChange 回的 reason，「…: 名字」冒号前那段），说成中文；认不得的照原样
  var SAID = { 'army not found': '认不出这支军', 'missing army name': '缺军名', 'commander not found': '认不出新主帅', 'commander is dead': '新主帅已殁',
    'army change rejected': '改军没落下', 'conflicting commander mirrors': '主帅写了几个不一样的' };

  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  function same(text) { return { stop: { ok: true, changed: false, text: text } }; }
  // 写了的几个参数（写的是空白的、空的单子不算）
  function given(input, names) {
    return names.filter(function(n) { var v = input[n]; return Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== ''; });
  }
  function oddOf(input, kind) {
    var odd = given(input, Object.keys(OWN)).filter(function(n) { return OWN[n].indexOf(kind) < 0; });
    if (!odd.length) return '';
    return kind + '不写 ' + odd.join('、') + '（' + odd.map(function(n) { return n + ' 是' + OWN[n].join('、') + '写的'; }).join('，') + '），这笔不落';
  }
  function whyNot(failed) {
    return '落账没收，整笔没落：' + failed.map(function(f) {
      var why = String(f && (f.reason || f.code) || ''), at = why.indexOf(': ');
      if (at < 0) return SAID[why] || why;
      var head = why.slice(0, at);
      return (SAID[head] || head) + '（' + why.slice(at + 2) + '）';
    }).join('；').slice(0, 200);
  }
  // 下狱、被俘的统不了军（军令承接那本 tm-command-authority.js 认能不能到军也看这几样）
  function held(ch) { return !!(ch.imprisoned || ch._imprisoned || ch.captured || ch._captured); }
  // 已覆灭的势力：标了覆灭的，和实力已是 0 的（同势力那几个写口：游戏别处都当它已灭）；玩家那一方实力 0 不当已灭
  function fallenWhy(f, kit) {
    var s = f.strength != null && f.strength !== '' && isFinite(Number(f.strength)) ? Number(f.strength) : null;
    return f.destroyed ? '已覆灭' : !kit.isPlayerFac(f) && s != null && s <= 0 ? '实力已是 0，照规矩算已覆灭' : '';
  }
  function armyApi() { return global.TM && global.TM.AIChange && global.TM.AIChange.Army; }
  // 军令承接那本（tm-command-authority.js）；没装上回 null（落账那段碰上要经军令的军就不收，回执照它说）
  function commandApi() {
    var CA = global.TM && global.TM.CommandAuthority;
    return CA && typeof CA.enabled === 'function' && typeof CA.holders === 'function' && typeof CA.basis === 'function' ? CA : null;
  }
  // 落账了以后再认一遍（落账器在一次原子写里落，认对象照编号认回来）
  function againOf(kit, a) { var at = kit.find('army', a.id != null ? a.id : a.name); return at.it || a; }

  // 写的是哪支军、哪种：认军、没了没、军令承接、落账认不认得准，落之前都查清。回 keys（写前闸照它们先看后写），或 stop
  function lookArmy(input, kit) {
    var str = kit.str, kind = str(input.kind);
    if (KINDS.indexOf(kind) < 0) return stop('哪种要写' + KINDS.join('、') + '之一，这笔不落');
    var odd = oddOf(input, kind);
    if (odd) return stop(odd);
    var at = kit.find('army', input.army, input.side);
    if (!at.it) return stop(kit.missText('army', input.army, at) + '。这笔不落');
    var a = at.it, g = kit.world(), Army = armyApi();
    if (!Army || typeof Army.applyAIArmyChange !== 'function') return stop('改军的落账没装上，这笔不落');
    // 落账照名、编号一起认，名重了认头一个：拿它的认法认一遍，认到的不是这一支就分不清
    var ref = a.id != null && str(a.id) ? str(a.id) : str(a.name), hit = Army.findArmyForAIChange(g, ref);
    if (hit !== a) {
      return stop(kit.armyLabel(a, true) + (a.id != null && str(a.id) ? '' : '没有编号，') + '改军落账照名、编号一起认军，照「' + ref + '」认到的是' +
        (hit ? kit.armyLabel(hit, true) : '别的') + '，分不清，这笔不落');
    }
    var gone = kit.armyGone(a);
    if (gone) return stop(kit.armyLabel(a, true) + gone + '，' + kind + '不落');
    var CA = commandApi(), ordered = !!CA && CA.enabled(a);
    if (kind === '回报' && !ordered) return stop(kit.armyLabel(a, true) + '不经军令承接，没有候复的令，回报不落');
    if (ordered && (kind === '回报' || ORDERED.indexOf(kind) >= 0) && !CA.holders(a).length) {
      return stop(kit.armyLabel(a, true) + '掌兵的人都已不在（殁、被俘或改投别方），军令传不到、也没人回报；要先另定承命之人（写口眼下还不办），这笔不落');
    }
    var reason = str(input.reason);
    if (!reason) return stop('缺缘由，这笔不落');
    var look = { keys: [kit.armyKey(a)], a: a, ref: ref, kind: kind, reason: reason };
    if (kind === '回报') return lookReply(input, kit, look, CA);
    var by = lookBy(input, kit, look, ordered ? CA : null);
    if (by) return by;
    var out = kind === '调往' ? lookMarch(input, kit, look) : kind === '换帅' ? lookCommander(input, kit, look) :
      kind === '改隶' ? lookOwner(input, kit, look) : lookDrill(input, kit, look);
    return !out.stop && ordered && ORDERED.indexOf(kind) >= 0 && !out.actor ? lookIssue(kit, out, CA) : out;
  }

  // 下令的人（by）：要经军令的军调往、换帅、改隶要写，别的军可缺。认得准、在世、没下狱被俘、是此军那一方的人才认；照编号认到
  // 有同名的，回执带编号。掌兵的人只一位、他本人下令的调往、换帅照办（军令承接那本「掌兵的人独掌、亲自下令」那条路）：落账那段
  // 带上他，所属照此军记的原样传（军令承接那本照原样比，势力写成编号、名号不一样的就认不上）。改隶不走这条路，照样立令。回 stop 或 null
  function lookBy(input, kit, look, CA) {
    var str = kit.str, a = look.a, label = kit.armyLabel(a, true), need = !!CA && ORDERED.indexOf(look.kind) >= 0;
    if (!str(input.by)) {
      return need ? stop(label + '要经军令，' + look.kind + '要写 by：下令的人（编号或全名）——掌兵的人只一位、他本人下令的照办，别人下令的立候复的令。这笔不落') : null;
    }
    var at = kit.find('char', input.by);
    if (!at.it) return stop('下令的人：' + kit.missText('char', input.by, at) + '。这笔不落');
    var p = at.it, side = kit.facOf(a);
    if (kit.dead(p)) return stop(kit.label(p, true) + '，下不了令。这笔不落');
    if (held(p)) return stop(kit.label(p, true) + '下狱、被俘，下不了令。这笔不落');
    if (kit.facOf(p) !== side) {
      return stop(kit.label(p, true) + '不是' + (side ? str(side.name) : '此军') + '那一方的人，下不了' + label + '的令（别方要动这支军，写此军那一方自己的人下令）。这笔不落');
    }
    look.by = p; look.byName = str(p.name) + (at.namesakes.length ? '〔' + p.id + '〕' : '');
    if (!need) return null;
    var hs = CA.holders(a), id = p.id != null && str(p.id) ? p.id : p.name;
    look.holder = hs.some(function(h) { return h.id === id || h.name === id; });
    if (look.holder && hs.length === 1 && look.kind !== '改隶') look.actor = { actorId: id, factionId: a.faction || a.factionId };
    return null;
  }

  // 调往：有地块的先照行军那本算一遍路（只算不写），没有地块的照各方区划认去处
  function lookMarch(input, kit, look) {
    var str = kit.str, a = look.a, g = kit.world(), M = global.TM && global.TM.ArmyMarch, to = str(input.destination);
    if (!to) return stop('调往要写 destination：去处（舆图上的地名）。这笔不落');
    if (M && typeof M.usable === 'function' && M.usable(g)) {
      var p = M.plan(a, to, g);
      if (p.here) return same(kit.armyLabel(a, true) + '已驻' + str(p.toName) + '，没有改动');
      if (!p.ok) return stop(kit.armyLabel(a, true) + '调往「' + to + '」不成：' + str(p.reason) + '。这笔不落');
      var o = M.activeOrder(a, g);
      if (o && String(o.toRegionId) === String(p.toRegionId)) {
        return same(kit.armyLabel(a, true) + '已在开往' + str(p.toName) + '途中（约 ' + M.daysLeft(o) + ' 日到），没有改动');
      }
      look.to = to; look.plan = p; look.was = o ? str(o.toName) : '';
      return look;
    }
    var at = kit.find('place', to);
    if (!at.it) return stop('去处：' + kit.missText('place', to, at) + '。这笔不落');
    var name = str(at.it.name);
    if (at.namesakes.length) return stop('各方区划里叫「' + name + '」的不止一处，此局舆图没有地块，落账只记去处的字，分不清是哪一处，这笔不落');
    if (str(a.destination) === name) return same(kit.armyLabel(a, true) + '已在开往' + name + '途中，没有改动');
    if (str(a.location || a.garrison) === name) return same(kit.armyLabel(a, true) + '已驻' + name + '，没有改动');
    look.to = name;
    return look;
  }

  // 换帅：新主帅照名册认，同名的、已殁的、下狱被俘的不落；已是主帅的没有改动。他眼下统领的别的军、归哪一方，回执写
  function lookCommander(input, kit, look) {
    var str = kit.str, a = look.a;
    if (!str(input.commander)) return stop('换帅要写 commander：新主帅（编号或全名）。这笔不落');
    var at = kit.find('char', input.commander);
    if (!at.it) return stop('新主帅：' + kit.missText('char', input.commander, at) + '。这笔不落');
    var who = at.it, name = str(who.name);
    if (at.namesakes.length) {
      return stop('名册里还有同名的 ' + at.namesakes.map(function(x) { return kit.label(x, true); }).join('；') + '。改军落账照名字认人，分不清是哪一位，这笔不落');
    }
    if (kit.dead(who)) return stop(kit.label(who, true) + '，统不了军。这笔不落');
    if (held(who)) return stop(kit.label(who, true) + '下狱、被俘，到不了军。这笔不落');
    var was = kit.commanderOf(a);
    if (was === name) return same(kit.armyLabel(a, true) + '的主帅已是' + name + '，没有改动');
    look.keys.push(kit.keyOf(who));
    look.who = who; look.was = was;
    look.also = (kit.world().armies || []).filter(function(x) { return x && x !== a && !kit.armyGone(x) && kit.commanderOf(x) === name; });
    return look;
  }

  // 改隶：改归的势力照势力册认，同名的、已覆灭的不落；已归那一方的没有改动
  function lookOwner(input, kit, look) {
    var str = kit.str, a = look.a;
    if (!str(input.to)) return stop('改隶要写 to：改归哪个势力（编号或全名）。这笔不落');
    var at = kit.find('fac', input.to);
    if (!at.it) return stop('改归的势力：' + kit.missText('fac', input.to, at) + '。这笔不落');
    var f = at.it;
    if (at.namesakes.length) {
      return stop('势力册里还有同名的 ' + at.namesakes.map(function(x) { return kit.facLabel(x, true); }).join('；') + '。改隶落账照名号认势力，分不清是哪一个，这笔不落');
    }
    var gone = fallenWhy(f, kit);
    if (gone) return stop(kit.facLabel(f, true) + gone + '，改隶不落');
    var now = kit.facOf(a);
    if (now === f) return same(kit.armyLabel(a, true) + '已归' + str(f.name) + '，没有改动');
    look.fac = f; look.from = now;
    return look;
  }

  // 整顿：哪几样往哪边动、动多少，轻重照推演稿 5.5 的基数折成增减；记的已到顶、到底的那一样没有改动。报增减（moves）：
  // 同一件下同一支军同一样同方向已落过一笔的，框架先不落（疑似重复）
  function lookDrill(input, kit, look) {
    var str = kit.str, a = look.a, list = input.items, names = kit.armyStats.map(function(s) { return s.label; });
    if (!Array.isArray(list) || !list.length) return stop('整顿要写 items：哪几样（' + names.join('、') + '）往哪边动、动多少。这笔不落');
    var items = [], stuck = [], got = {};
    for (var i = 0; i < list.length; i++) {
      var x = list[i] || {}, what = str(x.what), dir = str(x.dir), deg = str(x.degree);
      var st = kit.armyStats.filter(function(s) { return s.label === what; })[0];
      if (!st) return stop('items 第 ' + (i + 1) + ' 样写的是「' + what + '」：整顿只写' + names.join('、') + '，这笔不落');
      if (got[what]) return stop(what + '写了两样，一样只写一回，这笔不落');
      got[what] = true;
      if (!WAY[dir]) return stop(what + '往哪边动写「升」或「降」，这笔不落');
      var n = kit.degree(deg);
      if (n == null) return stop('写了' + what + dir + '，要写动多少：' + Referee.Writes.DEGREES.join('、') + '之一，这笔不落');
      var v = kit.num(a[st.key]);
      if (v != null && (WAY[dir] > 0 ? v >= 100 : v <= 0)) { stuck.push(what + '已是 ' + v); continue; } // 到顶、到底的这一样不动
      items.push({ st: st, dir: dir, deg: deg, by: WAY[dir] * n, from: v });
    }
    if (!items.length) return same(kit.armyLabel(a, true) + stuck.join('，') + '，没有改动');
    look.items = items; look.stuck = stuck;
    look.moves = items.map(function(x) { return { what: kit.armyKey(a) + '·' + x.st.label, dir: WAY[x.dir], text: str(a.name) + x.st.label + x.dir + '（' + x.deg + '）' }; });
    return look;
  }

  // 发令要办的那一样，照军令承接那本记 requested 的样子（主帅、所属照名字记）
  function wantOf(look, str) {
    return look.kind === '调往' ? { destination: look.to } : look.kind === '换帅' ? { commander: str(look.who.name) } : { faction: str(look.fac.name) };
  }
  // 要经军令的军：调往、换帅、改隶照常认过以后，落账那段不调不换，立一道候复的令。同样的令已在候复的（发令以后掌兵的人、主帅、
  // 去处、驻地、所属都没变）没有改动；有一道没写明要办什么的，落账那段照这笔定明它（军令承接那本的规矩：头一道没写明的）
  function lookIssue(kit, look, CA) {
    var a = look.a, want = wantOf(look, kit.str), w = JSON.stringify(want), basis = CA.basis(a);
    var open = kit.ordersOf(a).filter(kit.openOrder), now = open.filter(function(o) { return o.basis === basis; });
    var dup = now.filter(function(o) { return JSON.stringify(o.requested || {}) === w; })[0];
    if (dup) return same(kit.armyLabel(a, true) + '已发过同样的令' + kit.orderText(dup, a) + '，没有改动');
    var blank = now.filter(function(o) { return !Object.keys(o.requested || {}).length; })[0];
    look.want = want; look.blank = blank ? kit.str(blank.id) : '';
    return look;
  }

  // 回报：军中对一道候复的令怎么回。认令（写了令号照令号，没写的要只有一道候复的）、回书之期、令里要办的是不是写口回得了的；
  // 奉行的照现状再认一遍（照那一种的认法），办不成的不落。令发出以后掌兵的人、主帅、去处、驻地、所属变了的照落，落账那段把令作废
  function lookReply(input, kit, look, CA) {
    var str = kit.str, a = look.a, g = kit.world(), label = kit.armyLabel(a, true);
    var said = str(input.decision), decision = DECIDE[said];
    if (!decision) return stop('回报要写 decision：' + Object.keys(DECIDE).join('、') + '之一，这笔不落');
    var report = str(input.report);
    if (report.length < 4) return stop('回报要写 report：军中回书的话（四个字以上），这笔不落');
    var all = kit.ordersOf(a), open = all.filter(kit.openOrder), id = str(input.order), o;
    var listed = function() { return open.length ? '候复的令：' + open.map(function(x) { return kit.orderText(x, a); }).join('；') : '眼下没有候复的令'; };
    if (id) {
      o = all.filter(function(x) { return str(x.id) === id; })[0];
      if (!o) return stop(label + '没有〔' + id + '〕这道令；' + listed() + '。这笔不落');
    } else {
      if (!open.length) return stop(label + '眼下没有候复的令，回报不落（先发令：调往、换帅、改隶）');
      if (open.length > 1) return stop(label + '有 ' + open.length + ' 道' + listed() + '。order 写回的是哪一道，这笔不落');
      o = open[0];
    }
    var head = '〔' + str(o.id) + '〕', ask = kit.askOf(o.requested);
    if (o.status === 'executed') return stop(head + '已奉行' + (o.executedTurn ? '（第 ' + o.executedTurn + ' 回合）' : '') + '，回报不落');
    if (o.status === 'superseded') return stop(head + '已作废（' + str(o.report).replace(/。$/, '') + '），回报不落；要办就照现状重发');
    if (!kit.openOrder(o)) return stop(head + '记的是「' + str(o.status) + '」，认不得，回报不落');
    var keys = Object.keys(o.requested || {});
    if (!keys.length) {
      return stop(head + '没写明要办什么（' + str(o.text).slice(0, 60) + '）：先照它发一道写明的令（调往、换帅、改隶，落账那段照它定明这道令），再回报。这笔不落');
    }
    var field = keys[0], value = str(o.requested[field]);
    // 旧回写给要经军令的军写改驻（location）、交出军籍、另员领军（主帅写成空的），也立候复的令；写口眼下不回
    if (keys.length > 1 || !ASKS[field] || !value) return stop(head + ask + '：写口眼下只回写明了的调往、换帅、改隶（一道令一样），这笔不落');
    var turn = Number(g.turn || 1), at = Number(o.replyNotBeforeTurn) || turn;
    if (turn < at) return stop(head + '使者尚在途中，第 ' + at + ' 回合起才有回书（眼下第 ' + turn + ' 回合）。这笔不落');
    if (field === 'commander') {
      // 军令承接那本：拟任的主将殁了、下狱、被俘的，这道令怎么回都落不下（照旧候复，也不作废）
      var c = (g.chars || []).filter(function(x) { return x && (x.id === value || x.name === value); })[0];
      if (!c || kit.dead(c) || held(c)) {
        return stop(head + ask + '，' + (c ? kit.label(c, true) + (kit.dead(c) ? '' : '下狱、被俘') : '名册里认不出' + value) +
          '，这道令办不成；军令承接那本眼下怎么回都落不下、也作废不了它（军的旧账），回报不落');
      }
    }
    if (decision !== 'accepted' && o.status === decision && str(o.report) === report) return same(head + '军中已这样回过：「' + report + '」，没有改动');
    look.order = o; look.said = said; look.decision = decision; look.report = report; look.field = field; look.value = value;
    look.holders = CA.holders(a);
    if (o.basis !== CA.basis(a) || decision !== 'accepted') return look; // 令已不合现状的，落账那段作废它
    // 奉行：照令办之前照现状再认一遍（去处认不认得、路通不通，新主帅在不在、到得了军，改归的势力还在不在）
    var cur = field === 'commander' ? a.commander : a[field];
    if (str(cur) === value) return stop(head + ask + '：记的已是' + value + '，没有可办的；军中不办就回拒绝');
    var sub = { keys: [kit.armyKey(a)], a: a, ref: look.ref, kind: ASKS[field].kind, reason: look.reason }, given = {};
    given[ASKS[field].input] = value;
    var act = sub.kind === '调往' ? lookMarch(given, kit, sub) : sub.kind === '换帅' ? lookCommander(given, kit, sub) : lookOwner(given, kit, sub);
    if (act.stop) return stop(head + ask + '，照现状办不成：' + str(act.stop.text || act.stop.reason).replace(/[。，]?这笔不落$/, '') + '。军中不办就回拒绝');
    look.keys = act.keys; look.act = act;
    return look;
  }

  function runArmy(input, kit, how) {
    var L = how.look, str = kit.str, a = L.a, row = { name: L.ref, reason: L.reason };
    var before = { label: kit.armyLabel(a, true), side: kit.facOf(a), orders: kit.ordersOf(a).length };
    if (L.kind === '回报') { // 照令里的那一样写，连军中的回书（掌兵的人全数具名）
      row[L.field] = L.value;
      row.commandReceipt = { orderId: str(L.order.id), decision: L.decision, by: L.holders.map(function(h) { return h.id; }), report: L.report };
    } else if (L.kind === '调往') row.destination = L.to;
    else if (L.kind === '换帅') row.commander = str(L.who.name);
    else if (L.kind === '改隶') row.faction = str(L.fac.name);
    else L.items.forEach(function(x) { row[x.st.key + '_delta'] = x.by; });
    // 亲自下令的带上下令的人（落账那段交给军令承接那本）
    var landed = kit.applyField('army_changes', JSON.parse(JSON.stringify(row)), L.actor ? { _armyActor: L.actor } : undefined);
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, a), entry = { army: { id: b.id != null ? b.id : null, name: str(b.name) }, kind: L.kind, row: row };
    if (L.by) entry.by = { id: L.by.id != null ? L.by.id : null, name: str(L.by.name) };
    if (L.kind === '回报') return replied(kit, L, b, before, entry);
    if (L.actor) return acting(kit, L, b, before, entry);
    var o = L.want ? issued(kit, b, L.want) : null; // 要经军令的军：落账那段立了（或定明了）候复的令
    return { ok: true, changed: true, text: o ? issueText(kit, L, b, o, entry) : actText(kit, L, b, before, entry) + (L.by ? L.byName + '下令。' : ''), entry: entry };
  }

  // 亲自下令：落账那段照办了的，回执照办了的写，此军另有候复的令的列出来（发令以后军情变了的，回报即作废）。落了以后核一遍真照办了
  // 没有：没照办的（军令承接那本没走这条路，立了令或没动），报写口的毛病、以账为准
  function acting(kit, L, b, before, entry) {
    var fresh = kit.ordersOf(b).slice(before.orders), others = kit.ordersOf(b).filter(kit.openOrder);
    var list = function(os) { return os.map(function(o) { return kit.orderText(o, b); }).join('；'); };
    entry.acting = true;
    if (!acted(kit, L, b)) {
      return { ok: false, entry: entry, reason: L.byName + '是' + before.label + '掌兵的人、只他一位，亲自下令，落账那段却没照办' +
        (fresh.length ? '，立了候复的令' + list(fresh) : '') + '（以账为准）' };
    }
    return { ok: true, changed: true, entry: entry, text: actText(kit, L, b, before, entry) + L.byName + '掌兵（只他一位），亲自下令，照办，不立候复的令。' +
      (others.length ? '此军另有候复的令：' + list(others) + '。' : '') };
  }
  // 照办了没有：换帅看主帅换了没有；调往看行军令开往那里没有（没有地块的看去处记的字）
  function acted(kit, L, b) {
    if (L.kind === '换帅') return kit.commanderOf(b) === kit.str(L.who.name);
    var M = global.TM && global.TM.ArmyMarch, o = L.plan && M ? M.activeOrder(b, kit.world()) : null;
    return L.plan ? !!o && String(o.toRegionId) === String(L.plan.toRegionId) : kit.str(b.destination) === L.to;
  }

  // 落了以后此军这道要办那一样的候复的令（同样的头一道已在候复的写口先拦下了，这里是新立的、或照这笔定明的）
  function issued(kit, b, want) {
    var w = JSON.stringify(want);
    return kit.ordersOf(b).filter(function(o) { return kit.openOrder(o) && JSON.stringify(o.requested || {}) === w; }).slice(-1)[0] || null;
  }
  // 发令的回执：谁下的令、令号、要办什么、经谁传达、第几回合起才有回书；下令的人自己掌兵却照样立令的写明为什么；此军另有候复的令的
  // 列出来（各道照各自的回报办）
  function issueText(kit, L, b, o, entry) {
    var str = kit.str, CA = commandApi(), hs = CA ? CA.holders(b) : [], turn = Number(kit.world().turn || 1), at = Number(o.replyNotBeforeTurn) || turn;
    var days = Math.max(0, Number(b.commandChain && b.commandChain.dispatchDays) || 0), id = str(o.id), filled = !!L.blank && L.blank === id;
    var others = kit.ordersOf(b).filter(function(x) { return kit.openOrder(x) && str(x.id) !== id; });
    entry.order = id; entry.requested = JSON.parse(JSON.stringify(o.requested || {})); entry.replyFrom = at; entry.via = hs.map(function(h) { return str(h.name); });
    if (filled) entry.filled = true;
    var why = !L.holder ? '' : hs.length > 1 ? L.byName + '虽掌兵，此军掌兵的不止他一位，照样立令、候众人回报。' :
      '改归别方不走亲自下令那条路（军令承接的规矩），' + L.byName + '本人掌兵也照样立令、候回报。';
    return kit.armyLabel(b, true) + '：' + (filled ? '候复的令〔' + id + '〕原没写明要办什么，照' + L.byName + '这道令定明：' : L.byName + '发令〔' + id + '〕，') +
      kit.askOf(o.requested) + '。军令经' + hs.map(function(h) { return str(h.name) + (h.title ? '（' + str(h.title) + '）' : ''); }).join('、') + '传达，' +
      (turn < at ? '使程约 ' + days + ' 日，第 ' + at + ' 回合起才有回书' : '本回合就能回书') + '；军中回了写 kind 回报（奉行、请缓、拒绝）。' + why +
      (others.length ? '此军另有候复的令：' + others.map(function(x) { return kit.orderText(x, b); }).join('；') + '（各道照各自的回报办）。' : '');
  }
  // 回报的回执：照落了以后令记的样子说——奉行的连照办的回执，请缓、拒绝的写回书，作废的写明要重发
  function replied(kit, L, b, before, entry) {
    var str = kit.str, o = L.order, id = str(o.id), now = kit.ordersOf(b).filter(function(x) { return str(x.id) === id; })[0] || {};
    var head = '〔' + id + '〕', ask = kit.askOf(now.requested || o.requested), quote = '「' + L.report + '」', text;
    entry.order = id; entry.decision = L.said; entry.status = str(now.status); entry.report = L.report;
    if (now.status === 'executed') {
      entry.act = {};
      text = (L.act ? actText(kit, L.act, b, before, entry.act) : before.label + '：' + ask + '。') + '奉令' + head + '，军中回报：' + quote + '。';
    } else if (now.status === 'superseded') {
      text = before.label + '：' + head + ask + '作废了：发令以后掌兵的人、主帅、去处、驻地或所属有变，旧令不能照办（军令承接的规矩）；要办就照现状重发。';
    } else if (now.status === 'delayed') text = before.label + '：' + head + ask + '，军中请缓：' + quote + '。令仍候复，可再回报。';
    else if (now.status === 'refused') text = before.label + '：' + head + ask + '，军中拒不奉行：' + quote + '。令记作未奉行（回心转意可再回报）。';
    else return { ok: false, reason: head + '回报落了以后，令记的是「' + str(now.status) + '」，不知落成了什么' };
    return { ok: true, changed: true, text: text, entry: entry };
  }

  // 照办了的回执（调往、换帅、改隶、整顿）：读落了以后的实数，明细记进 entry
  function actText(kit, L, b, before, entry) {
    var str = kit.str, text;
    if (L.kind === '调往') {
      var M = global.TM && global.TM.ArmyMarch, o = L.plan && M ? M.activeOrder(b, kit.world()) : null;
      if (o) {
        var slow = L.plan.pace && L.plan.pace.why && L.plan.pace.why.length ? '；' + L.plan.pace.why.join('、') + '行迟' : '';
        text = kit.armyLabel(b, true) + '自' + str(o.from) + '开拔，往' + str(o.toName) + '，' + str(o.routeDescription) + '，约 ' + o.totalDays + ' 日（' +
          o.totalTurns + ' 回合）到' + slow + (L.was ? '；原往' + L.was + '的令作废' : '') + '。';
        entry.to = str(o.toName); entry.days = o.totalDays; entry.path = o.path;
      } else {
        text = kit.armyLabel(b, true) + '接令调往' + L.to + '（此局舆图没有地块，不逐块行军，只记去处）。';
        entry.to = L.to;
      }
    } else if (L.kind === '换帅') {
      var who = L.who, name = str(who.name), whoSide = kit.facOf(who), armySide = kit.facOf(b);
      text = before.label + '：主帅' + (L.was ? ' ' + L.was : '出缺') + ' → ' + name + '。';
      if (whoSide !== armySide) text += name + '是' + kit.sideOf(who) + '那一方的人，落账只改主帅、不动他归哪一方。';
      if (L.also.length) text += name + '原已统领' + L.also.map(function(x) { return kit.armyLabel(x, true); }).join('、') + '，照旧兼领。';
      entry.from = L.was; entry.to = { id: who.id != null ? who.id : null, name: name };
    } else if (L.kind === '整顿') {
      // 落了以后读实数：动得比轻重少的是到了 0、100 为止（落账钳在 0～100）
      var moved = L.items.map(function(x) {
        var to = kit.num(b[x.st.key]), edge = x.from != null && to != null && Math.abs(to - x.from) < Math.abs(x.by) ? '，到 ' + (x.by > 0 ? 100 : 0) + ' 为止' : '';
        return { x: x, to: to, text: x.st.label + ' ' + (x.from == null ? '未记' : x.from) + ' → ' + (to == null ? '未记' : to) + '（' + x.dir + '·' + x.deg + edge + '）' };
      });
      text = kit.armyLabel(b, true) + '·' + moved.map(function(m) { return m.text; }).join('；') + '。' +
        (L.stuck.length ? L.stuck.join('，') + '，' + (L.stuck.length > 1 ? '这几样' : '这一样') + '没有改动。' : '');
      entry.items = moved.map(function(m) { return { what: m.x.st.label, dir: m.x.dir, degree: m.x.deg, from: m.x.from, to: m.to }; });
      entry.unchanged = L.stuck.slice();
    } else {
      var c = kit.commanderOf(b), cm = c ? kit.find('char', c) : null;
      text = before.label + '：由' + (before.side ? str(before.side.name) : '无所属') + '改隶' + str(L.fac.name) + '。';
      if (cm && cm.it && kit.facOf(cm.it) !== L.fac) text += '主帅' + c + '仍记' + kit.sideOf(cm.it) + '那一方（人归哪一方另写）。';
      entry.from = before.side ? str(before.side.name) : ''; entry.to = str(L.fac.name);
    }
    return text;
  }

  Referee.Writes.define({
    name: 'army',
    field: 'army_changes',
    description: '一支军的事，kind 写哪种。调往：destination 写去处（舆图上的地名）；有地块的剧本立行军令，从现在所在逐块走，' +
      '日行一舍（约 17 公里），骑军加倍，炮械兵占两成以上的减半，冬季与五万以上大军更迟，回执写路线、约几日到；' +
      '去处认出几处的取离此军最近的一处；原有在途的令作废，从现在所在重走；已驻那里、已在开往那里的没有改动；去处认不出、无路可达的不落。' +
      '换帅：commander 写新主帅（编号或全名），要在世，下狱、被俘的不落，名册里同名的分不清，不落；别的方的人也认，只改主帅、' +
      '不动他归哪一方；他原已统领别的军的照旧兼领，回执写明。' +
      '改隶：to 写改归的势力（编号或全名），已覆灭的不落，势力册里同名的分不清，不落；主帅照旧记原来那一方（人归哪一方另写）。' +
      '整顿：items 写几样，每样写哪样（' + Referee.Writes.ARMY_STATS.join('、') + '）、往哪边动（升、降）、动多少（轻、中、重、极，折成增减 2、5、10、18），' +
      '到 0、100 为止，已到顶、到底的那一样没有改动；同一件下同一支军同一样同方向已落过一笔的，再写先不落（疑似重复），' +
      '真是另一笔在 again 写明缘由。掌控眼下不在这里改。' +
      '调往、换帅、改隶的 by 写下令的人（编号或全名），要在世、没下狱被俘、是此军那一方的人（别方要动这支军，写此军那一方自己的人下令）；' +
      '别的军可缺，写了记进明细。' +
      '要经军令的军（现值写「要经军令」：调兵、换帅、改隶要发令、候军中回报）by 必写：掌兵的人只一位、他本人下令的调往、换帅照办，不立候复的令；' +
      '别人下令的，照上面认过以后不调不换，立一道候复的令，回执写令号、经谁传达、第几回合起才有回书；改隶谁下令都立令，' +
      '掌兵的不止一位的他本人下令也立令、候众人回报；同样的令已在候复的没有改动；整顿不经军令，照落。' +
      '回报：回书之期到了，照掌兵的人的性情、利害定军中怎么回——decision 写奉行、请缓、拒绝，report 写军中回书的话（四个字以上），' +
      'order 写令号（只有一道候复的可缺）；奉行的照令办（照现状办不成的不落，军中不办就回拒绝），请缓的令仍候复、可再回报，拒绝的记作未奉行；' +
      '发令以后掌兵的人、主帅、去处、驻地或所属变了的，回报时令作废，要办就照现状重发。' +
      'army 写编号或全名，side 写哪一方（可缺，写了只在那一方里认），各方的军都认，玩家那一方也照办；' +
      '没了的军（覆没、溃散、降、兵已打光）不落。回执写实数。落了记在调卷开着的那件下，或 matter 写明的那件。',
    parameters: {
      type: 'object',
      properties: {
        army: { type: 'string', description: '哪支军：编号或全名' },
        side: { type: 'string', description: '哪一方的军（势力编号或全名）；可缺，写了只在那一方里认' },
        kind: { type: 'string', enum: KINDS, description: '哪种：' + KINDS.join('、') },
        destination: { type: 'string', description: '调往的去处：舆图上的地名。只有调往写' },
        commander: { type: 'string', description: '新主帅：编号或全名。只有换帅写' },
        to: { type: 'string', description: '改归哪个势力：编号或全名。只有改隶写' },
        by: { type: 'string', description: '下令的人：编号或全名，要是此军那一方的人。要经军令的军必写（掌兵的人只一位、他本人下令的调往、换帅照办，' +
          '别人下令的立候复的令），别的军可缺。只有调往、换帅、改隶写' },
        items: {
          type: 'array', minItems: 1, maxItems: 4, description: '整顿哪几样，一样一条。只有整顿写',
          items: {
            type: 'object',
            properties: {
              what: { type: 'string', enum: Referee.Writes.ARMY_STATS, description: '哪样' },
              dir: { type: 'string', enum: Object.keys(WAY), description: '往哪边动' },
              degree: { type: 'string', enum: Referee.Writes.DEGREES, description: '动多少：轻、中、重、极，折成 2、5、10、18' }
            },
            required: ['what', 'dir', 'degree'],
            additionalProperties: false
          }
        },
        order: { type: 'string', description: '回的是哪道令：令号（现值里〔〕中那串）；只有一道候复的可缺。只有回报写' },
        decision: { type: 'string', enum: Object.keys(DECIDE), description: '军中怎么回：奉行、请缓、拒绝。只有回报写' },
        report: { type: 'string', description: '军中回书的话（四个字以上）。只有回报写' },
        reason: { type: 'string', description: '缘由：这回合为什么调、换、改隶、整顿，前因后果；回报写军中为什么这样回' },
        again: { type: 'string', description: '整顿：这件下已落过同一支军同一样同方向的一笔、这笔真是另一笔的，写明缘由（又一次犒赏、又一场败仗……）' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['army', 'kind', 'reason'],
      additionalProperties: false
    },
    look: lookArmy,
    run: runArmy
  });
})(typeof window !== 'undefined' ? window : globalThis);
