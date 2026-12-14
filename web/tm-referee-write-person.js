// tm-referee-write-person.js — 裁判的写口：人物（推演两分·推2b-3）
//
// 人物一组一个写口 person（一个人的事），几种按刀加（规划稿推2b-3「人物怎么拆」）：参数的样子各种一样（谁、哪种、缘由），
// 其余看哪种要，写口查；别几种的参数写了的不落。这里有人物一：心性；人物二：立场（特质等特质两处记归一了再接，规划稿人物二）；
// 人物三：行止；人物四：改投。
// 各方的人一样对待，玩家那一方的人也照这个写口办。
//
// 落法：折成 char_updates 的一条，设落账开关 _landCharUpdates，经 applyAITurnChanges 在一次原子写里落：落账器照开关调回写里抽出的
// 那段 landCharUpdate（tm-endturn-apply.js，过回合的回写照旧逐条调它；web/modules/ai-change-applier/reconcile.js 的 FLAGGED），
// 写口认过的人照编号认（没编号的照全名，要只有一个叫这个的），不照名字模糊找（开关 referee）。落账器本有的那段 char_updates（updates、仕途、走位）
// 各批都走，也照编号认人；这一行不带那几样，它不动。
//   心性：忠诚、野心、压力、智力、武勇、军事、政务、管理、魅力、外交、仁厚、正统几样（items），各写往哪边动（升、降）、动多少（轻、中、重、极，
//     照推演稿 5.5 的基数折成增减 2、5、10、18），写进 loyalty_delta 这几个增减。落账照增减落，一笔有上限：忠诚看推演模式（严格史实 10、
//     轻度史实 15、演义 20），经忠诚那本 adjustCharacterLoyalty 落，那本自己记变动和一条忠诚变化的记忆；野心和八样才具 15；压力、正统 20。
//     到 0、100 为止；记的已到顶、到底的那一样没有改动。同一件下同一人同一样同方向已落过一笔的，再写先不落（疑似重复），真是另一笔
//     在 again 写明。玩家所扮的人（照名字认、或标了 isPlayer，同回写）忠诚、正统落账不改（回写的规矩），写了不落；压力那本（StressSystem）
//     没装上的，压力落账不改，写了不落。
//     回写落完还拿缘由给这人记一条记忆，写口不记：人物各自的记忆裁判不写（规划稿 3.19）。
//   立场：改成什么写进 new_stance（一句短的称谓或主张，30 字以内，同剧本里记的样子：「主战」「阉党文臣」「牛党魁首」），落账照写。
//     过回合的回写先过来源闸（本回合没有诏令、司法、朝议这些出处的不落），写口这条路不过：这一笔有它办的那件，写前先看、结案核管着。
//     玩家所扮的人立场落账不改（回写的规矩：玩家自己定），写了不落。已是这个立场的没有改动。
//   行止：去哪写进 new_location（舆图上的地名），落账照行路那本（tm-hongyan-office.js 的 _tmMoveCharToward）走：两头都在舆图上的
//     上路，路上逐日一块块过去、到期才到（过回合走日子，到了另有播报）；同一块地、玩家定了调动即刻抵达的直接到。落之前先照行路那本
//     算一遍（_tmPlanCharMove，只算不写）：已在那里、已在赴那里途中的没有改动；在途的人去处就在脚下的不落（落账止不住原来那一程）。
//     舆图开着的，去处要认得出（认不出的落账即刻到，等于瞬移），不落。玩家所扮的人所在由玩家自己定（回写的规矩），不落；
//     赴任、约见途中的那一程归任官、约见那本管，不落（改任、召回归人事）。下狱、被俘的照写（押送），放还、出狱另有写法。
//     回写落了还记一条本回合变动、一条大事记；本回合变动到没到都记成「到了」（旧毛病，交人物旧账 D1），回执照落了以后的实况写。
//   改投：投哪一方（join，照认对象·势力认）、怎么改投的（how）。不经 char_updates：折成 allegiance_changes 的一条，经落账器那段
//     （core.js 的 applyAllegianceChange）落——改所属（FactionMembership.assignChar），对新主的忠诚照怎么改投的重置（反正、获救 62，
//     投奔 42，兵败降、被俘降、胁从 30，「初投待考」）。过回合的回写先过来源闸（缘由里没有战败、策反这些字眼、又查不到出处的不落），
//     写口这条路设批开关 _refereeAllegiance 不过：这一笔有它办的那件，写前先看、结案核管着。玩家所扮的人改投由玩家自己定，不落
//     （过回合的回写这里没拦，旧毛病，交人物旧账）；一方之主改投不落（先写继承立新主；举国归附的写称臣、灭亡）；已是那一方的人没有改动。
//     落账那段只改所属和忠诚：别方树上还挂着的官位（离任归各方的官那本）、掌的军（还归原来那一方）、下狱被俘这些都不跟着动，回执列出来。
// 已殁的不落；诈死的照落（明面上殁，人还在）。没编号的旧档人物、名册里有同名的，落账分不清，不落。
// 先看后写的现值：心性、立场是「心性」一类（键 mind:编号）：这几样的现值和立场；行止是「所在」一类（键 where:编号）：在哪、在途往哪、
// 约剩几日，下狱、被俘这些。都不并进「人」那一类：常动，并进去的话别的写口写这人也要先看一遍。改投看「人」那一类（键 char:编号，
// 写着哪一方、官衔、生死）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-person.js 要装在 tm-referee-writes.js 之后');

  var KINDS = ['心性', '立场', '行止', '改投'];
  // 几个参数各是哪几种写的：别几种的参数写了的不落（写错了种，或把两件事写成一笔）
  var OWN = { items: ['心性'], again: ['心性'], stance: ['立场'], to: ['行止'], join: ['改投'], how: ['改投'] };
  // 怎么改投的 → 落账那段的 type（照它重置对新主的忠诚：反正、获救 62，投奔 42，兵败降、被俘降、胁从 30）
  var JOIN_HOW = { '投奔': 'defect', '兵败降': 'surrender', '被俘降': 'capture', '胁从': 'coerced', '反正': 'return', '获救': 'rescue' };
  var STANCE_MAX = 30, TO_MAX = 30;
  // 行路那本算的直接到、不走路的缘故（_tmPlanCharMove 回的 why）
  var NO_WALK = { instant: '玩家定了调动即刻抵达', same: '同在一块地，不算路程', nomap: '此局没有舆图，不算路程',
    unmapped: '舆图上算不出这段路', nowhere: '原无所在，算不了路程', post: '赴任途中' };
  var WAY = { '升': 1, '降': -1 };
  // 落账回的为什么没落（「…: 名字」冒号前那段），说成中文；认不得的照原样
  var SAID = { 'char not found': '认不出这个人', 'char updates did not apply': '心性没落下', 'char updates pipeline unavailable': '人物落账没装上',
    'same_faction': '已是那一方的人', 'no-source-faction(write-gate)': '来源闸拦了' };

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
  // 玩家所扮的人：照回写的认法（名字对上 P.playerInfo.characterName，或标了 isPlayer）
  function played(kit, ch) {
    var P = global.P, name = kit.str(P && P.playerInfo && P.playerInfo.characterName);
    return !!ch.isPlayer || (!!name && kit.str(ch.name) === name);
  }
  // 落账了以后再认一遍（落账器在一次原子写里落，认对象照编号认回来；没编号的照全名，写之前查过只有一个）
  function againOf(kit, ch) { var at = kit.find('char', ch.id != null ? ch.id : ch.name); return at.it || ch; }

  // 写的是谁、哪种：认人、已殁、同名，落之前都查清。回 keys（写前闸照它们先看后写），或 stop
  function lookPerson(input, kit) {
    var str = kit.str, kind = str(input.kind);
    if (KINDS.indexOf(kind) < 0) return stop('哪种要写' + KINDS.join('、') + '之一，这笔不落');
    var odd = oddOf(input, kind);
    if (odd) return stop(odd);
    var at = kit.find('char', input.who, input.side);
    if (!at.it) return stop(kit.missText('char', input.who, at) + '。这笔不落');
    var ch = at.it;
    if (kit.dead(ch) && !ch._fakeDeath) return stop(kit.label(ch, true) + '已殁，' + kind + '不落');
    if ((ch.id == null || str(ch.id) === '') && at.namesakes.length) {
      return stop(kit.label(ch) + '没有编号，名册里还有同名的 ' + at.namesakes.map(function(c) { return kit.label(c, true); }).join('；') +
        '。落账照编号认人，没编号的照全名认，分不清是哪一位，这笔不落');
    }
    var reason = str(input.reason);
    if (!reason) return stop('缺缘由，这笔不落');
    var look = { keys: [kind === '行止' ? kit.whereKey(ch) : kind === '改投' ? kit.keyOf(ch) : kit.mindKey(ch)], ch: ch, kind: kind, reason: reason };
    return kind === '立场' ? lookStance(input, kit, look) : kind === '行止' ? lookWhere(input, kit, look) :
      kind === '改投' ? lookJoin(input, kit, look) : lookMind(input, kit, look);
  }

  // 心性：哪几样往哪边动、动多少，轻重照推演稿 5.5 的基数折成增减；记的已到顶、到底的那一样没有改动。报增减（moves）：
  // 同一件下同一人同一样同方向已落过一笔的，框架先不落（疑似重复）
  function lookMind(input, kit, look) {
    var str = kit.str, ch = look.ch, list = input.items, names = kit.personStats.map(function(s) { return s.label; });
    if (!Array.isArray(list) || !list.length) return stop('心性要写 items：哪几样（' + names.join('、') + '）往哪边动、动多少。这笔不落');
    var items = [], stuck = [], got = {};
    for (var i = 0; i < list.length; i++) {
      var x = list[i] || {}, what = str(x.what), dir = str(x.dir), deg = str(x.degree);
      var st = kit.personStats.filter(function(s) { return s.label === what; })[0];
      if (!st) return stop('items 第 ' + (i + 1) + ' 样写的是「' + what + '」：心性只写' + names.join('、') + '，这笔不落');
      if (got[what]) return stop(what + '写了两样，一样只写一回，这笔不落');
      got[what] = true;
      if (!WAY[dir]) return stop(what + '往哪边动写「升」或「降」，这笔不落');
      var n = kit.degree(deg);
      if (n == null) return stop('写了' + what + dir + '，要写动多少：' + Referee.Writes.DEGREES.join('、') + '之一，这笔不落');
      if ((st.key === 'loyalty' || st.key === 'legitimacy') && played(kit, ch)) {
        return stop(kit.label(ch, true) + '是玩家所扮的人，忠诚、正统落账不改（回写的规矩），这笔不落；别的几样另写一笔');
      }
      if (st.key === 'stress' && !global.StressSystem) return stop('压力那本没装上，落账不改压力，这笔不落');
      var v = kit.num(ch[st.key]);
      if (v != null && (WAY[dir] > 0 ? v >= 100 : v <= 0)) { stuck.push(what + '已是 ' + v); continue; } // 到顶、到底的这一样不动
      items.push({ st: st, dir: dir, deg: deg, by: WAY[dir] * n, from: v });
    }
    if (!items.length) return same(kit.label(ch, true) + stuck.join('，') + '，没有改动');
    look.items = items; look.stuck = stuck;
    look.moves = items.map(function(x) { return { what: kit.mindKey(ch) + '·' + x.st.label, dir: WAY[x.dir], text: str(ch.name) + x.st.label + x.dir + '（' + x.deg + '）' }; });
    return look;
  }

  // 立场：改成什么。玩家所扮的人不改（回写的规矩），已是这个立场的没有改动
  function lookStance(input, kit, look) {
    var str = kit.str, ch = look.ch, to = str(input.stance);
    if (!to) return stop('立场要写 stance：改成什么立场（一句短的称谓或主张，' + STANCE_MAX + ' 字以内）。这笔不落');
    if (to.length > STANCE_MAX) return stop('立场写一句短的称谓或主张（' + STANCE_MAX + ' 字以内），前因后果写进缘由。这笔不落');
    if (played(kit, ch)) return stop(kit.label(ch, true) + '是玩家所扮的人，立场落账不改（回写的规矩：玩家自己定），这笔不落');
    if (str(ch.stance) === to) return same(kit.label(ch, true) + '立场已是「' + to + '」，没有改动');
    look.to = to; look.was = str(ch.stance);
    return look;
  }

  // 行止：去哪。玩家所扮的人不动（回写的规矩：玩家自己定）；赴任、约见那一程归各自那本管，不改；舆图开着的，去处要认得出
  // （认不出的落账即刻到，等于瞬移）。落之前照行路那本先算一遍（只算不写）：已在赴那里途中、已在那里的没有改动；
  // 在途的人去处就在脚下的，落账只改所在、止不住原来那一程，不落
  function lookWhere(input, kit, look) {
    var str = kit.str, ch = look.ch, to = str(input.to), g = kit.world(), who = kit.label(ch, true);
    if (!to) return stop('行止要写 to：去哪（舆图上的地名）。这笔不落');
    if (to.length > TO_MAX) return stop('去处写地名（' + TO_MAX + ' 字以内），为什么去写进缘由。这笔不落');
    if (played(kit, ch)) return stop(who + '是玩家所扮的人，所在由玩家自己定（回写的规矩），这笔不落');
    var going = str(ch._travelTo), post = str(ch._travelAssignPost);
    if (post) return stop(who + '正赴任' + post.replace('/', '') + '（往' + going + '），这一程归任官那本管，到了就任；改任、召回归人事。这笔不落');
    if (ch._localTravelRef) return stop(who + '正往' + going + '（' + (ch._localTravelRef.role === 'external' ? '赴任' : '赴约见') + '），这一程归约见、任官那本管。这笔不落');
    var plan = global._tmPlanCharMove;
    if (typeof plan !== 'function') return stop('行路那本没装上（_tmPlanCharMove），这笔不落');
    var L = global.TMMapLocations, map = g && (g.mapData || g.map);
    if (L && typeof L.enabled === 'function' && L.enabled(map) && !L.placeRegionIds(to, g).length) {
      return stop('舆图上认不出「' + to + '」：写舆图上的地名（府、州、县、关隘……）。认不出的落账即刻到、不走路，这笔不落');
    }
    var p = plan(ch, to);
    if (p.how === 'onway') return same(who + '已在赴' + going + '途中' + (kit.num(ch._travelRemainingDays) > 0 ? '（约剩 ' + kit.num(ch._travelRemainingDays) + ' 日）' : '') + '，没有改动');
    if (p.how === 'arrived' && going) {
      return stop(who + '正往' + going + '，「' + to + '」就在脚下：落账只改所在、止不住往' + going + '那一程，止步还没有写法。这笔不落');
    }
    if (p.how === 'arrived' && str(p.landing) === str(ch.location)) return same(who + '已在' + str(ch.location) + '，没有改动');
    if (p.how !== 'traveling' && p.how !== 'arrived') return stop('行路那本算不出怎么去「' + to + '」，这笔不落');
    look.to = to; look.plan = p; look.was = { at: str(ch.location), go: going };
    return look;
  }

  // 改投：投哪一方、怎么改投的。玩家所扮的人不改（玩家自己定）；一方之主不改（先写继承立新主）；已是那一方的人没有改动
  function lookJoin(input, kit, look) {
    var str = kit.str, ch = look.ch, who = kit.label(ch, true), how = str(input.how);
    if (!str(input.join)) return stop('改投要写 join：投哪一方（势力编号或全名）。这笔不落');
    if (!JOIN_HOW[how]) return stop('改投要写 how：怎么改投的（' + Object.keys(JOIN_HOW).join('、') + '之一），落账照它定对新主的忠诚。这笔不落');
    var at = kit.find('fac', input.join);
    if (!at.it) return stop(kit.missText('fac', input.join, at) + '。这笔不落');
    var to = at.it, from = kit.facOf(ch);
    if (played(kit, ch)) return stop(who + '是玩家所扮的人，改投由玩家自己定，这笔不落');
    if (from === to) return same(who + '已是' + kit.facLabel(to, true) + '的人，没有改动');
    var heads = (kit.world().facs || []).filter(function(f) { return f && kit.leaderOf(f) === ch; });
    if (heads.length) {
      return stop(who + '是' + heads.map(function(f) { return kit.facLabel(f, true); }).join('、') + '之主：一方之主改投，先写继承（succession）立新主；' +
        '举国归附的写称臣或灭亡。这笔不落');
    }
    look.join = to; look.how = how; look.was = { side: from, loyalty: kit.num(ch.loyalty) };
    return look;
  }

  // 改投落了以后没跟着动的几样（落账那段只改所属和忠诚）：别方树上还挂着的官位（离任归各方的官那本，写口还没有写法）、
  // 掌的军还归别方（写 army 改隶或换帅）、下狱被俘这些（放还、出狱的写法还没有）
  function looseOf(kit, b, side) {
    var str = kit.str, out = [], FO = global.TM && global.TM.FactionOffices, sid = side && side.id != null ? str(side.id) : '';
    if (FO && typeof FO.assignments === 'function' && b.id != null && str(b.id) !== '') {
      var r = FO.assignments(kit.world(), b.id);
      var posts = r && r.ok ? r.assignments.filter(function(a) { return !sid || str(a.faction) !== sid; }) : [];
      if (posts.length) {
        out.push('还挂着' + posts.map(function(a) { var f = kit.find('fac', a.faction).it; return (f ? str(f.name) + '的' : '') + str(a.position); }).join('、') +
          '（离任归各方的官那本，写口还没有写法）');
      }
    }
    var mine = (kit.world().armies || []).filter(function(a) {
      if (!a || kit.armyGone(a) || kit.facOf(a) === side) return false;
      return a.commanderId != null && a.commanderId !== '' ? str(a.commanderId) === str(b.id) : kit.commanderOf(a) === str(b.name);
    });
    if (mine.length) {
      out.push('掌的' + mine.map(function(a) { return kit.armyLabel(a, true); }).join('、') + '还归原来那一方（带兵投过去的写 army 改隶，独自走的写换帅）');
    }
    var st = kit.states(b);
    if (st.length) out.push('还记着' + st.join('、') + '（放还、出狱的写法还没有）');
    return out;
  }

  // 改投：折成 allegiance_changes 的一条，设批开关 _refereeAllegiance（不过来源闸），经落账器那段落。落了以后读回来写回执
  function runJoin(kit, L) {
    var str = kit.str, ch = L.ch, to = L.join, was = L.was;
    var row = { character: ch.id != null && str(ch.id) !== '' ? ch.id : str(ch.name), newFaction: to.id != null && str(to.id) !== '' ? to.id : str(to.name),
      reason: L.reason, type: JOIN_HOW[L.how] };
    var landed = kit.applyField('allegiance_changes', JSON.parse(JSON.stringify(row)), { _refereeAllegiance: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), side = kit.facOf(b), now = kit.num(b.loyalty), loose = looseOf(kit, b, side);
    var text = kit.label(b, true) + '·自' + (was.side ? kit.facLabel(was.side, true) : '无所属') + '改投' + (side ? kit.facLabel(side, true) : kit.sideOf(b)) +
      '（' + L.how + '），忠诚 ' + (was.loyalty == null ? '未记' : was.loyalty) + ' → ' + (now == null ? '未记' : now) + '（对新主初投待考）。' +
      (loose.length ? '没跟着动的：' + loose.join('；') + '。' : '');
    return { ok: true, changed: true, text: text,
      entry: { who: { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) }, kind: L.kind, row: row,
        from: { side: was.side ? str(was.side.name) : '', loyalty: was.loyalty }, to: { side: kit.sideOf(b), loyalty: now }, loose: loose } };
  }

  function runPerson(input, kit, how) {
    if (how.look.kind === '改投') return runJoin(kit, how.look);
    var L = how.look, str = kit.str, ch = L.ch, row = { name: str(ch.name), reason: L.reason };
    if (ch.id != null && str(ch.id) !== '') row.characterId = ch.id;
    if (L.kind === '立场') row.new_stance = L.to;
    else if (L.kind === '行止') row.new_location = L.to;
    else L.items.forEach(function(x) { row[x.st.key + '_delta'] = x.by; });
    var landed = kit.applyField('char_updates', JSON.parse(JSON.stringify(row)), { _landCharUpdates: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), who = { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) };
    if (L.kind === '立场') { // 落了以后读记的立场
      var now = str(b.stance);
      return { ok: true, changed: true, text: kit.label(b, true) + '·立场 ' + (L.was || '未记') + ' → ' + (now || '未记') + '。',
        entry: { who: who, kind: L.kind, row: row, from: L.was, to: now } };
    }
    if (L.kind === '行止') { // 落了以后读所在、在途：上路的写约几日到，直接到的写为什么不走路
      var at = str(b.location), go = str(b._travelTo), days = kit.num(b._travelRemainingDays), was = L.was;
      var said = go ? kit.label(b, true) + '·自' + (was.at || '原处') + '动身赴' + go + (days > 0 ? '，约 ' + days + ' 日到' : '') +
          (was.go ? '（原往' + was.go + '那一程作罢）' : '') + '；路上逐日走，到了另有播报。'
        : kit.label(b, true) + '·' + (was.at ? '自' + was.at + '即刻到' : '即刻记在') + at + '（' + (NO_WALK[L.plan.why] || '不走路') + '）。';
      return { ok: true, changed: true, text: said,
        entry: { who: who, kind: L.kind, row: row, from: { at: was.at, go: was.go }, to: { at: at, go: go, days: go ? days : null } } };
    }
    // 落了以后读实数：动得比轻重少的，是到了 0、100 为止，或是落账一笔的上限
    var moved = L.items.map(function(x) {
      var to = kit.num(b[x.st.key]), short = x.from != null && to != null && Math.abs(to - x.from) < Math.abs(x.by);
      var edge = !short ? '' : to === (x.by > 0 ? 100 : 0) ? '，到 ' + to + ' 为止' : '，落账一笔最多动 ' + Math.abs(to - x.from);
      return { x: x, to: to, text: x.st.label + ' ' + (x.from == null ? '未记' : x.from) + ' → ' + (to == null ? '未记' : to) + '（' + x.dir + '·' + x.deg + edge + '）' };
    });
    var text = kit.label(b, true) + '·' + moved.map(function(m) { return m.text; }).join('；') + '。' +
      (L.stuck.length ? L.stuck.join('，') + '，' + (L.stuck.length > 1 ? '这几样' : '这一样') + '没有改动。' : '');
    return {
      ok: true, changed: true, text: text,
      entry: { who: who, kind: L.kind, row: row,
        items: moved.map(function(m) { return { what: m.x.st.label, dir: m.x.dir, degree: m.x.deg, from: m.x.from, to: m.to }; }), unchanged: L.stuck.slice() }
    };
  }

  Referee.Writes.define({
    name: 'person',
    field: 'char_updates',
    description: '一个人的事，kind 写哪种。心性：items 写几样，每样写哪样（' + Referee.Writes.PERSON_STATS.join('、') + '）、往哪边动（升、降）、' +
      '动多少（轻、中、重、极，折成增减 2、5、10、18）；落账一笔有上限：忠诚看推演模式（严格史实 10、轻度史实 15、演义 20），' +
      '野心和智力、武勇、军事、政务、管理、魅力、外交、仁厚 15，压力、正统 20；到 0、100 为止，已到顶、到底的那一样没有改动。' +
      '同一件下同一人同一样同方向已落过一笔的，再写先不落（疑似重复），真是另一笔在 again 写明缘由。' +
      '玩家所扮的人忠诚、正统落账不改，写了不落（别的几样另写一笔）。' +
      '立场：stance 写改成什么（一句短的称谓或主张，' + STANCE_MAX + ' 字以内，如「主战」「阉党文臣」「牛党魁首」），前因后果写进缘由；' +
      '已是这个立场的没有改动；玩家所扮的人的立场不改（玩家自己定），写了不落。' +
      '行止：to 写去哪（舆图上的地名，' + TO_MAX + ' 字以内），为什么去写进缘由；两头都在舆图上的上路，路上逐日走、到期才到，回执写约几日到；' +
      '同一块地、玩家定了调动即刻抵达的直接到。已在那里、已在赴那里途中的没有改动；在途的人去处就在脚下的不落（止步还没有写法）；' +
      '舆图上认不出的去处不落。玩家所扮的人所在由玩家自己定，不落；赴任、约见途中的那一程归任官、约见管，不落。下狱、被俘的人押送照写。' +
      '改投：join 写投哪一方（势力编号或全名），how 写怎么改投的（' + Object.keys(JOIN_HOW).join('、') + '），落账照它重置对新主的忠诚' +
      '（反正、获救 62，投奔 42，兵败降、被俘降、胁从 30）。已是那一方的人没有改动；玩家所扮的人改投由玩家自己定，不落；一方之主改投不落' +
      '（先写继承立新主，举国归附的写称臣或灭亡）。落账只改所属和忠诚，原任的官位、掌的军、下狱被俘不跟着动，回执列出来：军带不带过去另写 army。' +
      'who 写编号或全名，side 写哪一方（可缺，写了只在那一方里认），各方的人都认，玩家那一方也照办；已殁的不落（诈死的照落）；' +
      '没编号又有同名的分不清，不落。回执写实数。落了记在调卷开着的那件下，或 matter 写明的那件。',
    parameters: {
      type: 'object',
      properties: {
        who: { type: 'string', description: '谁：编号或全名' },
        side: { type: 'string', description: '哪一方的人（势力编号或全名）；可缺，写了只在那一方里认' },
        kind: { type: 'string', enum: KINDS, description: '哪种：' + KINDS.join('、') },
        items: {
          type: 'array', minItems: 1, maxItems: Referee.Writes.PERSON_STATS.length, description: '心性哪几样，一样一条。只有心性写',
          items: {
            type: 'object',
            properties: {
              what: { type: 'string', enum: Referee.Writes.PERSON_STATS, description: '哪样' },
              dir: { type: 'string', enum: Object.keys(WAY), description: '往哪边动' },
              degree: { type: 'string', enum: Referee.Writes.DEGREES, description: '动多少：轻、中、重、极，折成 2、5、10、18' }
            },
            required: ['what', 'dir', 'degree'],
            additionalProperties: false
          }
        },
        stance: { type: 'string', description: '立场改成什么：一句短的称谓或主张（' + STANCE_MAX + ' 字以内）。只有立场写' },
        to: { type: 'string', description: '去哪：舆图上的地名（' + TO_MAX + ' 字以内）。只有行止写' },
        join: { type: 'string', description: '投哪一方：势力编号或全名。只有改投写' },
        how: { type: 'string', enum: Object.keys(JOIN_HOW), description: '怎么改投的。只有改投写' },
        reason: { type: 'string', description: '缘由：这回合为什么动、为什么改，前因后果' },
        again: { type: 'string', description: '心性：这件下已落过同一人同一样同方向的一笔、这笔真是另一笔的，写明缘由（又一次受赏、又一回遭贬……）' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['who', 'kind', 'reason'],
      additionalProperties: false
    },
    look: lookPerson,
    run: runPerson
  });
})(typeof window !== 'undefined' ? window : globalThis);
