// tm-referee-writes.js — 裁判的写口：架子（推演两分·推2-1）
//
// 一类事一个工具（tuiyan-liangfen.md 3.6）。每个写口参数定死；一次调用折成那一类字段的一条，经现有的落账代码
// 单独落（过严格预检的 applyAITurnChanges，各字段原来的落法），落账代码不重写。applyAITurnChanges 本身是一次原子写：
// 预检不过不落，半路出错整批回滚，一笔坏不连累同一轮别的笔。写口别在外面再包一层原子写（runAtomicMutation）：两层套着
// 拍快照，里层要把外层懒拷的整张地图先深拷一遍——推2-1 压测，天启剧本拼长历史的大世界，套着一笔 0.29 秒，不套 0.05 秒。
// 回执写谁（哪一方的）、哪一项、原来、现在；认不出的名字不落，给近似候选。
// 落了的那笔记进账簿（book），归在它办的那件下：写明件号就归那件，没写就归调卷开着的那件；都没有不落。结案核用（推2-5）。
// 裁判管天下，不限一方（第三章开头）：人、势力、军、党派、阶层、地块从各方一起认，写明了哪一方就只在那一方里认（认对象，推2b-2），回执写明是哪一方的。
//
// 写前闸（推2-4，3.7），落之前依次过：
//   按来处开关：这一件的来处（案单上的 from）关了这个写口，不落。过渡期全开（3.17）；演员接手一块，关一块（第八章）。
//   数得是有限数：参数里哪儿有数都得是有限数。
//   同件同向先不落：写加减多少的（消长、钱粮……），这一件下已落过同一样、同一方向的，没写明是另一笔（again）先不落，
//     回执说疑似重复、列出已落的那笔；写明了照落。截断重发、结案退回后重写的，多是模型以为没落，落两次比多问一次贵（3.12）。
//   先看后写：写口先认清要写的是哪几样（look），每样都要是这条对话前几轮看过的、那张回执还在眼前、看到的就是现值；
//     不然这笔先不落，回执给现值，记作看过了，下一轮照现值再写就落。查的工具、调卷（推3）用 show 记下给模型看了什么。
//     自己落了的照原来那次看过的算（回执写了落了以后的实数），同一轮接着写同一样不用再看；别处改了的要再看。
//
// 结案核（推2-5，3.7）：结一件时，登记了结案核的写口各拿这件的经过去比它那一类的账和世上，写了没落的当场退回这一件，
//   回执列出哪几样、叫模型补账或者改经过；同一件退回到上限还不符，标未成，以回执为准。扫经过用的是主写回校验器的那份扫法。
//
// 用法：var w = TM.Referee.Writes.create(); TM.Referee.createRun({ tools: 别的工具.concat(w.tools), … }); w.book.of('m1')；
//   结案的工具（推3）调 w.closeMatter(ctx, 件号, { account: 经过 })
// 分办时子裁判拿到的是主裁判同一份工具，记进同一本账簿。
// 各写口在 tm-referee-write-*.js 里登记（define）。推2 只用桩模型测，不接管线：游戏里还没有地方调它（推3 接）。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var TM = global.TM;
  var Referee = TM.Referee = TM.Referee || {};

  var KINDS = []; // 登记的写口，create 照登记的先后出工具
  var NEAR = 5;   // 近似候选至多几个
  var messageSink = null; // 消1 预留消息账落账回调，由消息子系统接入时经 setMessageSink 注册

  function str(v) { return v == null ? '' : String(v).trim(); }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function world() { return global.GM; }

  // ─── 认对象（推2b-2）：人、势力、军、党派、阶层、地块共用一套认法，各方的一起认 ───
  // 有编号认编号；按名字只在写明的那一方里认，没写哪一方就各方一起认；重名的列候选，带哪一方和编号；认不出的写明，给近似候选。
  // 又名、近似的不猜。一类东西在 SORTS 登记：名册、挂在哪一方、怎么称呼。
  function people() { var g = world(); return g && Array.isArray(g.chars) ? g.chars.filter(Boolean) : []; }
  function factions() { var g = world(); return g && Array.isArray(g.facs) ? g.facs.filter(Boolean) : []; }
  function armies() { var g = world(); return g && Array.isArray(g.armies) ? g.armies.filter(Boolean) : []; }
  function parties() { var g = world(); return g && Array.isArray(g.parties) ? g.parties.filter(Boolean) : []; }
  function classes() { var g = world(); return g && Array.isArray(g.classes) ? g.classes.filter(Boolean) : []; }
  // 物品只有一本（GM.items），不分哪一方：持有者 owner 记的是字（人名、官署、处所、「为金所掠」这样的去向）
  function items() { var g = world(); return g && Array.isArray(g.items) ? g.items.filter(Boolean) : []; }
  function dead(ch) { return ch.alive === false || ch.dead === true; }
  // 挂在哪个势力：势力编号（原生开局）或势力名（旧式）。认不出回 null
  function facOf(x) {
    var all = factions();
    return (x.factionId != null && all.find(function(f) { return f.id === x.factionId; })) ||
      (x.faction && all.find(function(f) { return f.name === x.faction || f.id === x.faction; })) || null;
  }
  // 玩家那一方的势力：照 _tmPlayerFaction 认（tm-utils.js：当前所属回执优先，无所属不套开局模板），同过回合落账那几段
  function playerFac() { return global._tmPlayerFaction(world(), global.P) || null; }
  function isPlayerFac(f) { return global._tmIsPlayerFaction(f, world(), global.P); }
  // 党派、阶层局中只记玩家那一方的（开局只留那一方的，web/tm-patches-start.js），剧本没写势力的就是那一方的
  function ledgerSide(x) { return x.factionId != null || x.faction ? facOf(x) : playerFac(); }
  // 地块：各方一棵区划树（GM.adminHierarchy，键是 player、势力编号或势力名），一个节点一块地；子节点照 children、divisions、
  // subRegions 走（同 tm-fiscal-engine.js 的 walkAdminDivisions）。哪一方照那棵树写的势力，上级照树上的路径，每次认时现算
  var placeInfo = new WeakMap();
  function treeFac(key, tree) {
    var all = factions(), id = tree && tree.factionId, name = tree && str(tree.factionName || tree.name);
    return (id != null && all.find(function(f) { return f.id === id; })) || (name && all.find(function(f) { return f.name === name; })) ||
      (key === 'player' ? playerFac() : all.find(function(f) { return f.id === key || f.name === key; })) || null;
  }
  function places() {
    var g = world(), ah = g && g.adminHierarchy, out = [], seen = new Set();
    function walk(list, fac, path) {
      (Array.isArray(list) ? list : []).forEach(function(d) {
        if (!d || typeof d !== 'object' || seen.has(d)) return;
        seen.add(d); out.push(d); placeInfo.set(d, { fac: fac, path: path });
        var under = path.concat(str(d.name));
        walk(d.children, fac, under); walk(d.divisions, fac, under); walk(d.subRegions, fac, under);
      });
    }
    if (Array.isArray(ah)) walk(ah, playerFac(), []); // 旧档只有一棵树，不分方：是玩家那一方的
    else if (ah && typeof ah === 'object') Object.keys(ah).forEach(function(k) { walk(ah[k] && ah[k].divisions, treeFac(k, ah[k]), []); });
    return out;
  }
  function placeOf(d) { return placeInfo.get(d) || (places(), placeInfo.get(d)) || { fac: null, path: [] }; }
  // 哪一方的（势力名）
  function sideOf(ch) {
    var fac = facOf(ch);
    return str(fac && fac.name || ch.faction || ch.factionName) || '无所属';
  }
  function titleOf(ch) { return str(ch.officialTitle || ch.title || ch.position); }
  // 人身上记的爵（ch.titles：世袭的爵、不世袭的荣衔都记在这里，一个爵一个名字）；titleText 写成「宁远伯（世袭）」
  function titlesOf(ch) { return (Array.isArray(ch.titles) ? ch.titles : []).filter(function(t) { return t && typeof t === 'object' && str(t.name); }); }
  function titleText(t) { return str(t.name) + '（' + (t.hereditary ? '世袭' : '不世袭') + '）'; }
  // 「乙（后金·总兵）」；同名的带编号
  function label(ch, withId) {
    var bits = [sideOf(ch)], t = titleOf(ch);
    if (t) bits.push(t);
    if (dead(ch)) bits.push('已殁');
    return str(ch.name) + '（' + bits.join('·') + '）' + (withId && ch.id != null ? '〔' + ch.id + '〕' : '');
  }
  // 势力：「后金」；同名的带编号
  function facLabel(f, withId) { return str(f.name) + (withId && f.id != null ? '〔' + f.id + '〕' : ''); }
  // 军的主帅：编号在名册里认得出就用名册上的名字，不然照军里记的
  function commanderOf(a) {
    var id = a.commanderId, ch = id != null && id !== '' ? people().find(function(c) { return c.id === id; }) : null;
    return str(ch ? ch.name : a.commander);
  }
  // 军：「东江军（明·主帅毛文龙）」；同名的带编号
  function armyLabel(a, withId) {
    var bits = [sideOf(a)], c = commanderOf(a);
    if (c) bits.push('主帅' + c);
    return str(a.name) + '（' + bits.join('·') + '）' + (withId && a.id != null ? '〔' + a.id + '〕' : '');
  }
  // 党派、阶层：「东林党（明）」；同名的带编号
  function ledgerLabel(x, withId) {
    var fac = ledgerSide(x);
    return str(x.name) + '（' + (str(fac && fac.name || x.faction) || '无所属') + '）' + (withId && x.id != null ? '〔' + x.id + '〕' : '');
  }
  function nothing() { return ''; }
  // 物品：「尚方剑（持有者：田尔耕）」；持有者照记的字写，没记的不写；同名的带编号
  function itemLabel(it, withId) {
    var who = str(it.owner);
    return str(it.name) + (who ? '（持有者：' + who + '）' : '') + (withId && it.id != null ? '〔' + it.id + '〕' : '');
  }
  // 地块：「太平府（明，属南直隶）」；名字里常带「·」，上级之间用「／」隔开
  function placeLabel(d, withId) {
    var at = placeOf(d);
    return str(d.name) + '（' + (str(at.fac && at.fac.name) || '无所属') + (at.path.length ? '，属' + at.path.join('／') : '') + '）' +
      (withId && d.id != null ? '〔' + d.id + '〕' : '');
  }
  // 「代善」「代善部」「代善所部」说的多半是代善统的那支（落账代码认不出军名时也照主帅找，tm-ai-change-army.js 的 _findArmyForAIChange）。
  // 这里不猜，排进近似候选的最前头
  function byCommander(a, key) {
    var c = commanderOf(a), k = str(key).replace(/(?:所部|部队|部众|所统|麾下|部)$/, '');
    return c && k === c ? '主帅' + c : '';
  }
  function aliasesOf(ch) { return [].concat(ch.aliases || [], ch.formerNames || [], ch._aliases || [], ch.zi || []).map(str).filter(Boolean); }
  // who 没写时问的，what 认不出时那句里的类名，where 不限一方时在哪儿找，unit 几个的量词；side 挂在哪个势力（势力回它本身）；
  // also 近似候选里排最前的那种对上了没有（人是又名，军是主帅），对上了回候选后面的那句注；
  // ledger 局中只记玩家那一方的账（党派、阶层）：写了别的一方、那一方一个也没有的，直说那一方局中没有这本账
  var SORTS = {
    char: { who: '谁', what: '', where: '名册里', unit: '位', list: people, side: facOf, label: label,
      also: function(ch, key) { return aliasesOf(ch).indexOf(key) >= 0 ? '又名「' + key + '」' : ''; } },
    fac: { who: '哪个势力', what: '势力', where: '各势力里', unit: '个', list: factions, side: function(f) { return f; }, label: facLabel,
      also: nothing },
    army: { who: '哪支军', what: '军', where: '各军里', unit: '支', list: armies, side: facOf, label: armyLabel, also: byCommander },
    party: { who: '哪个党派', what: '党派', where: '各党派里', unit: '个', list: parties, side: ledgerSide, label: ledgerLabel, also: nothing, ledger: true },
    'class': { who: '哪个阶层', what: '阶层', where: '各阶层里', unit: '个', list: classes, side: ledgerSide, label: ledgerLabel, also: nothing, ledger: true },
    place: { who: '哪块地', what: '地块', where: '各方区划里', unit: '处', list: places, side: function(d) { return placeOf(d).fac; }, label: placeLabel, also: nothing },
    // 物品不挂在哪一方（持有者记的是字），认的时候不写哪一方
    item: { who: '哪件物品', what: '物品', where: '物品册里', unit: '件', list: items, side: function() { return null; }, label: itemLabel, also: nothing }
  };
  function sortOf(sort) {
    if (!Object.prototype.hasOwnProperty.call(SORTS, sort)) throw new Error('认不出要认的是哪类东西：' + sort);
    return SORTS[sort];
  }
  function bare(s) { return str(s).replace(/[\s·\-—、，。（）()]/g, ''); }
  function oneOff(a, b) {
    if (a.length !== b.length || a.length < 2) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i] && ++diff > 1) return false;
    return diff === 1;
  }
  // 各方里和它同名的别的
  function twinsOf(x, all) { return all.filter(function(o) { return o !== x && str(o.name) === str(x.name); }); }
  // 近似候选：also 对上的（人是又名）> 差一个字 > 互相包含（去了空格标点比）；同分照名册先后，至多 NEAR 个。死了的照列，标「已殁」
  // pool 是在哪些里找（写明了哪一方就只那一方的），all 是各方全部：各方有同名的就带编号
  function nearOf(S, key, pool, all) {
    var k = bare(key), rows = [];
    pool.forEach(function(x, i) {
      var name = bare(x.name), score = -1, note = '';
      if (!name) return;
      if ((note = S.also(x, key))) score = 0;
      else if (oneOff(name, k)) score = 1;
      else if (k.length >= 2 && (name.indexOf(k) >= 0 || k.indexOf(name) >= 0)) score = 2;
      if (score >= 0) rows.push({ x: x, score: score, i: i, note: note });
    });
    rows.sort(function(a, b) { return a.score - b.score || a.i - b.i; });
    return rows.slice(0, NEAR).map(function(r) { return S.label(r.x, twinsOf(r.x, all).length > 0) + (r.note ? '，' + r.note : ''); });
  }
  /**
   * 认一样东西：编号，或全名（只有一个叫这个的）。写了哪一方，按名字只在那一方里认；编号不在写明的那一方的不认。
   * @param {string} sort 哪一类：char 人，fac 势力，army 军，party 党派，class 阶层，place 地块（区划树上的节点），item 物品（不分哪一方，不写 side）
   * @param {string} ref 编号或全名
   * @param {string} [side] 哪一方：势力的编号或全名。不写就各方一起认
   * @returns {{it?:object, namesakes?:object[], many?:object[], near?:string[], elsewhere?:object[], side:object|null, error?:string}}
   *   it 认出的；namesakes 各方和它同名的别的；many 全名（或编号）对上好几个；near 认不出时的近似候选；
   *   elsewhere 写明的那一方没有、别的方有叫这个的；side 写明的那一方（认出的势力），没写是 null
   */
  function find(sort, ref, side) {
    var S = sortOf(sort), key = str(ref), all = S.list(), fac = null;
    if (!key) return { error: '没写是' + S.who, side: null };
    if (str(side)) {
      var at = find('fac', side);
      if (!at.it) return { error: '认不出写明的那一方：' + missText('fac', side, at), side: null };
      fac = at.it;
    }
    var byId = all.filter(function(x) { return x.id != null && str(x.id) === key; });
    if (byId.length > 1) return { many: byId, side: fac }; // 编号重了（坏档）：列候选，不猜
    if (byId.length === 1) {
      if (fac && S.side(byId[0]) !== fac) return { error: '「' + key + '」是' + S.label(byId[0], true) + '，不在写明的' + fac.name + '那一方', side: fac };
      return { it: byId[0], namesakes: twinsOf(byId[0], all), side: fac };
    }
    var pool = fac ? all.filter(function(x) { return S.side(x) === fac; }) : all;
    if (fac && S.ledger && !pool.length) {
      return { error: str(fac.name) + '那一方局中没有' + S.what + '的账' + (fac === playerFac() ? '' : '（局中只记玩家那一方的' + S.what + '）'), side: fac };
    }
    var byName = pool.filter(function(x) { return str(x.name) === key; });
    if (byName.length === 1) return { it: byName[0], namesakes: twinsOf(byName[0], all), side: fac };
    if (byName.length > 1) return { many: byName, side: fac };
    var out = { near: nearOf(S, key, pool, all), side: fac };
    if (fac) out.elsewhere = all.filter(function(x) { return str(x.name) === key; });
    return out;
  }
  // 认不出、认不准时回执里的那句（find 回的照原样给）
  function missText(sort, ref, found) {
    var S = sortOf(sort), key = str(ref), where = found.side ? str(found.side.name) + '那一方' : '';
    if (found.error) return found.error;
    if (found.many) return (where || S.where) + '有' + found.many.length + S.unit + '「' + key + '」：' + found.many.map(function(x) { return S.label(x, true); }).join('；');
    var text = where + '未找到' + S.what + '「' + key + '」', away = found.elsewhere || [];
    if (away.length) text += '；别的方有：' + away.map(function(x) { return S.label(x, true); }).join('；');
    if (found.near && found.near.length) return text + '；近似：' + found.near.join('；');
    return away.length ? text : text + '；' + (where ? '那一方' : S.where) + '没有相近的名字';
  }

  // ─── 现值：先看后写比的就是它（3.7） ───
  // 一样东西一个键：人是「char:编号」（没编号的旧档人物用全名），势力是「fac:编号」（没编号的用名字），两方是「pair:编号|编号」（排了序），
  // 军是「army:编号」（没编号的用名字）。
  // 现值写写口关心的几样：人是哪一方、官职、生死、身上的爵（人物五）；势力是首领、继统稳定（继承，推2b-3）、实力、财力（消长）；两方是关系（和战）；
  // 军是驻地、去处（军务一），士气、训练、补给、军心（军务三）；人的心性、立场另是一类「mind:编号」（人物一、二），所在另是一类「where:编号」（人物三），
  // 功名另是一类「merit:编号」（人物六：出身、功名、近期功绩），目标另是一类「goal:编号」（人物七）；物品是「item:编号」（人物九：持有者、
  // 玩家已得没有）；往后各写口照用到的加
  function keyOf(ch) { return 'char:' + str(ch.id != null ? ch.id : ch.name); }
  function nowOfPerson(ch) {
    var t = titleOf(ch), held = titlesOf(ch);
    return str(ch.name) + '（' + sideOf(ch) + (t ? '·' + t : '') + '）' + (ch.id != null ? '〔' + ch.id + '〕' : '') + '：' +
      (dead(ch) ? (ch._fakeDeath ? '诈死' : '已殁') : '在世') + (held.length ? '；爵：' + held.map(titleText).join('、') : '');
  }
  var THINGS = Object.create(null); // 类别 → 认这一类、给现值
  THINGS.char = function(ref) { var f = find('char', ref); return f.it ? { key: keyOf(f.it), text: nowOfPerson(f.it) } : null; };
  function keyOfFac(f) { return 'fac:' + str(f.id != null ? f.id : f.name); }
  // 势力的首领：首领编号在名册里认得出就是那位（原生开局只记编号），不然照势力上记的名字，名册里正好一位才算。认不出回 null
  function leaderOf(f) {
    var id = f.leaderId != null && f.leaderId !== '' ? f.leaderId : f.leaderCharacterId;
    var byId = id != null && id !== '' ? people().find(function(c) { return c.id === id; }) : null;
    if (byId) return byId;
    var name = str(f.leader), same = name ? people().filter(function(c) { return str(c.name) === name; }) : [];
    return same.length === 1 ? same[0] : null;
  }
  function nowOfFaction(f) {
    var ch = leaderOf(f), lead = str(ch ? ch.name : f.leader), st = f.succession && f.succession.stability;
    var num = function(v) { return typeof v === 'number' ? ' ' + v : '未记'; };
    return facLabel(f, true) + '：' + (lead ? '首领' + lead + (ch && dead(ch) ? '（已殁）' : '') : '首领出缺') +
      '，继统稳定' + num(st) + '，实力' + num(f.strength) + '，财力' + num(f.economy);
  }
  THINGS.fac = function(ref) { var f = find('fac', ref); return f.it ? { key: keyOfFac(f.it), text: nowOfFaction(f.it) } : null; };
  // 军（军务一，推2b-3）：「army:编号」（没编号的用名字）。现值写驻地、去处（在途的写往哪、约几日到，受阻的写为敌所阻），
  // 整顿那几样（军务三），要经军令的写传令经谁、候复的令（军令回报），所属、主帅在称呼里；没了的写怎么没的。兵数等军务二加
  function keyOfArmy(a) { return 'army:' + str(a.id != null ? a.id : a.name); }
  // 军没了：「军没了」现有五种记法（覆没 destroyed，溃散 disbanded 或 state 记 disbanded，降 state 记 surrendered，从册里删掉的
  // 认不出），兵数记成 0、什么也没标的（电脑自算的仗打光了）也算没了。没了回一句，没没回空串
  function armyGone(a) {
    if (a.destroyed === true) return '已覆没';
    if (a.state === 'surrendered') return '已降';
    if (a.disbanded === true || a.state === 'disbanded') return '已溃散';
    return typeof a.soldiers === 'number' && a.soldiers <= 0 ? '兵已打光' : '';
  }
  // 驻地：有地块的照舆图上认的那一块（逐块行军照它走），没有地块的照军上记的字。散驻各地的照写
  function whereOf(a) {
    if (a.dispersed === true) return '散驻各地';
    var g = world(), L = global.TMMapLocations, map = g && (g.mapData || g.map);
    var b = L && typeof L.enabled === 'function' && L.enabled(map) ? L.read(a, 'army', g) : null;
    var at = b && b.regionId ? str(b.regionName || b.regionId) : str(a.garrisonRegionName || a.location || a.garrison);
    return at ? '驻' + at : '驻地未记';
  }
  // 在途的：往哪、约几日到（照行军那本的行军令），受阻的写为敌所阻。没有地块的剧本照军上记的去处。没在途回空串
  function marchOf(a) {
    var M = global.TM && global.TM.ArmyMarch, o = M && typeof M.activeOrder === 'function' ? M.activeOrder(a, world()) : null;
    if (o) return '正往' + str(o.toName) + (o.blocked ? '，为敌所阻（敌驻' + str(o.blocked.regionName) + '），止步待命' : '，约 ' + M.daysLeft(o) + ' 日到');
    return str(a.destination) ? '正往' + str(a.destination) : '';
  }
  // 军令承接（军令回报那刀）：晚唐那样的军（commandChain.mode 是 receipt）调兵、换帅、改隶要发令、候军中回报。令记在军令承接那本
  // （tm-command-authority.js，GM.commandOrders），照 armyId（军的编号，没编号的用名字）认是哪支军的；候复的是 pending、delayed、refused
  // （请缓、拒绝了的还能再回报）
  function ordersOf(a) {
    var id = a.id || a.name;
    return (world().commandOrders || []).filter(function(o) { return o && o.armyId === id; });
  }
  function openOrder(o) { return !!o && ['pending', 'delayed', 'refused'].indexOf(o.status) >= 0; }
  // 令里要办的事（requested，照军令承接那本记的键）说成一句；没写明的回空串
  function askOf(req) {
    req = req || {};
    var out = [];
    if (req.destination) out.push('拟调往' + str(req.destination));
    if (req.commander !== undefined) out.push('拟以' + (str(req.commander) || '另员') + '领军');
    if (req.location || req.garrison) out.push('拟改驻' + str(req.location || req.garrison));
    if (req.commandHandoverTo) out.push('拟向' + str(req.commandHandoverTo) + '交出军令、籍簿');
    if (req.faction) out.push('拟改隶' + str(req.faction));
    return out.join('，');
  }
  // 一道令：「〔令号〕拟调往甲城（第 6 回合起才有回书）」；请缓、拒绝的写军中回书。给了军（a）的，发令以后掌兵的人、主帅、去处、
  // 驻地或所属变了的（军令承接那本照发令时记的 basis 比），写明回报即作废
  function orderText(o, a) {
    var ask = askOf(o.requested) || '没写明要办什么（' + str(o.text).slice(0, 40) + '）', turn = Number(world().turn || 1), at = Number(o.replyNotBeforeTurn) || turn;
    var how = o.status === 'delayed' ? '军中请缓：「' + str(o.report).slice(0, 60) + '」' : o.status === 'refused' ? '军中拒不奉行：「' + str(o.report).slice(0, 60) + '」' :
      turn < at ? '使者在途，第 ' + at + ' 回合起才有回书' : '候军中回报';
    var CA = global.TM && global.TM.CommandAuthority;
    if (a && openOrder(o) && CA && typeof CA.basis === 'function' && o.basis !== CA.basis(a)) how += '；发令以后掌兵的人、主帅、去处、驻地或所属有变，回报即作废';
    return '〔' + str(o.id) + '〕' + ask + '（' + how + '）';
  }
  // 现值里写：传令经谁（掌兵的人），候复的令。不经军令的军回空串
  function commandOf(a) {
    var CA = global.TM && global.TM.CommandAuthority;
    if (!CA || typeof CA.enabled !== 'function' || !CA.enabled(a)) return '';
    var hs = CA.holders(a), open = ordersOf(a).filter(openOrder);
    return '；要经军令：' + (hs.length ? '传令掌兵 ' + hs.map(function(h) { return str(h.name) + (h.title ? '（' + str(h.title) + '）' : ''); }).join('、') : '掌兵的人都已不在，军令传不到') +
      (open.length ? '；候复的令 ' + open.map(function(o) { return orderText(o, a); }).join('；') : '');
  }
  // 整顿那几样（军务三）：士气、训练、补给、军心。掌控先不写：剧本里掌控、私兵度两份各写各的，落账一改掌控就照补数改写私兵度，
  // 等军的旧账那边归一（docs/jun-jiuzhang-20261213/prompt.md A4）。没记的写未记（落账照它自己的缺省起算）
  var ARMY_STATS = [{ key: 'morale', label: '士气' }, { key: 'training', label: '训练' }, { key: 'supply', label: '补给' }, { key: 'loyalty', label: '军心' }];
  // 记的是数的照数；没记、不是数的回 null
  function numOf(v) { return v != null && v !== '' && isFinite(Number(v)) ? Number(v) : null; }
  function statsOf(a) { return ARMY_STATS.map(function(s) { var v = numOf(a[s.key]); return s.label + (v == null ? '未记' : ' ' + v); }).join('，'); }
  function nowOfArmy(a) {
    var gone = armyGone(a), go = gone ? '' : marchOf(a);
    return armyLabel(a, true) + '：' + (gone || whereOf(a) + (go ? '，' + go : '') + '；' + statsOf(a) + commandOf(a));
  }
  THINGS.army = function(ref) { var f = find('army', ref); return f.it ? { key: keyOfArmy(f.it), text: nowOfArmy(f.it) } : null; };
  // 心性（人物一，推2b-3）：忠诚、野心、压力、八才、正统，记在人物上的 0～100 的数，叫法照人物档（tm-char-full-schema.js）。
  // 「心性」一类（键 mind:编号，没编号的旧档人物用全名）：现值写这几样，没记的写未记（落账照它自己的缺省起算），再写立场（人物二，
  // 随手写的称谓）。另立一类、不并进「人」：
  // 心性常动，并进去的话心性一动，别的写口写这人（如生死）也要先看一遍
  var PERSON_STATS = [{ key: 'loyalty', label: '忠诚' }, { key: 'ambition', label: '野心' }, { key: 'stress', label: '压力' },
    { key: 'intelligence', label: '智力' }, { key: 'valor', label: '武勇' }, { key: 'military', label: '军事' }, { key: 'administration', label: '政务' },
    { key: 'management', label: '管理' }, { key: 'charisma', label: '魅力' }, { key: 'diplomacy', label: '外交' }, { key: 'benevolence', label: '仁厚' },
    { key: 'legitimacy', label: '正统' }];
  function keyOfMind(ch) { return 'mind:' + str(ch.id != null ? ch.id : ch.name); }
  function nowOfMind(ch) {
    return label(ch, true) + '心性：' + PERSON_STATS.map(function(s) { var v = numOf(ch[s.key]); return s.label + (v == null ? '未记' : ' ' + v); }).join('，') +
      '；立场：' + (str(ch.stance) || '未记');
  }
  THINGS.mind = function(ref) { var f = find('char', ref); return f.it ? { key: keyOfMind(f.it), text: nowOfMind(f.it) } : null; };
  // 所在（人物三 行止，推2b-3）：「where:编号」（没编号的旧档人物用全名）。现值写在哪；在途的写往哪、约剩几日，赴任、约见那一程写明
  // （那一程归任官、约见那本管）；下狱、被俘、流放、致仕、逃亡的写上（押送照写；被俘的回来写俘还，出狱还没有写法，裁判照它写）。
  // 执于谁：记的是势力编号的（御驾亲征被俘、阵上被俘记得胜那家的编号）照名号写，认不出是哪一方的照记的写。
  // 另立一类、不并进「人」：所在常动，并进去的话人一挪，别的写口写这人也要先看一遍
  function keyOfWhere(ch) { return 'where:' + str(ch.id != null ? ch.id : ch.name); }
  function statesOf(ch) {
    var out = [], by = str(ch._capturedBy || ch.capturedBy), byFac = by ? find('fac', by).it : null;
    if (ch._imprisoned === true) out.push('下狱');
    if (ch._captured === true || by) out.push('被俘' + (by ? '（执于' + (byFac ? str(byFac.name) : by) + '）' : ''));
    if (ch._exiled === true) out.push('流放');
    if (ch._retired === true || ch.retired === true) out.push('致仕');
    if (ch._fled === true) out.push('逃亡');
    return out;
  }
  function nowOfWhere(ch) {
    if (dead(ch) && !ch._fakeDeath) return label(ch, true) + '：已殁';
    var at = str(ch.location), go = str(ch._travelTo), left = numOf(ch._travelRemainingDays), turn = numOf(ch._travelArrival);
    var post = str(ch._travelAssignPost), ref = ch._localTravelRef;
    var text = label(ch, true) + '：' + (at ? '在' + at : '所在未记');
    if (go) {
      text += '，正往' + go + (left != null && left > 0 ? '，约剩 ' + left + ' 日' : turn != null ? '，约第 ' + turn + ' 回合到' : '') +
        (post ? '（赴任' + post.replace('/', '') + '）' : ref ? (ref.role === 'external' ? '（赴任）' : '（赴约见）') : '');
    }
    var st = statesOf(ch);
    return st.length ? text + '；' + st.join('、') : text;
  }
  THINGS.where = function(ref) { var f = find('char', ref); return f.it ? { key: keyOfWhere(f.it), text: nowOfWhere(f.it) } : null; };
  // 功名（人物六 授出身、加衔、记功、记过，推2b-3）：「merit:编号」（没编号的旧档人物用全名）。现值写出身（出身那本 TMGongming 的一行：路径·等第
  // （荣衔）·正途异途·清浊·仕途天花板；照官职推定的写明「推定」）、功名（升迁照它）与几阶、近期功绩（记功先进这里，往后按月化进功名）。
  // 另立一类、不并进「人」：功名每回合照月涨，记功、记过也常动，并进去的话别的写口写这人也要先看一遍。
  // 出身那本读的时候会给没记出身的人补记一份（照学问、官职推定）：这里照一份副本推，不改世界
  function keyOfMerit(ch) { return 'merit:' + str(ch.id != null ? ch.id : ch.name); }
  function gongmingOf(ch) {
    var GG = global.TMGongming;
    if (!GG || typeof GG.ensureGongming !== 'function') return null;
    var r = ch.resources && typeof ch.resources === 'object' ? ch.resources : {}, g = r.gongming;
    var copy = Object.assign({}, ch, { resources: Object.assign({}, r, { gongming: g && typeof g === 'object' ? JSON.parse(JSON.stringify(g)) : undefined }) });
    var it = GG.ensureGongming(copy, world());
    var line = typeof GG.summaryLine === 'function' ? GG.summaryLine(copy, world()) : str(it.tier) || str(it.path);
    return { path: str(it.path), tier: str(it.tier), honors: (it.honors || []).slice(), source: str(it.source), text: line + (it.source === 'inferred' ? '（推定）' : '') };
  }
  function meritStage(m) {
    var TP = global.TMPromotion;
    return m != null && TP && typeof TP.stageForMerit === 'function' && typeof TP.stageName === 'function' ? TP.stageName(TP.stageForMerit(m)) : '';
  }
  function meritText(m) { var st = meritStage(m); return m == null ? '未记' : Math.round(m) + (st ? '（' + st + '）' : ''); }
  function nowOfMerit(ch) {
    var gm = gongmingOf(ch), r = ch.resources && typeof ch.resources === 'object' ? ch.resources : {}, buf = numOf(ch._recentAchievements);
    return label(ch, true) + '功名：出身 ' + (gm ? gm.text : '未记（出身那本没装上）') + '；功名 ' + meritText(numOf(r.virtueMerit)) +
      (buf > 0 ? '；近期功绩 ' + Math.round(buf * 10) / 10 : '');
  }
  THINGS.merit = function(ref) { var f = find('char', ref); return f.it ? { key: keyOfMerit(f.it), text: nowOfMerit(f.it) } : null; };
  // 目标（人物七 立志、进展、遂志、弃志，推2b-3）：「goal:编号」（没编号的旧档人物用全名）。现值写这人记着的目标（至多三个），各写编号、哪类、
  // 长志、近步、进展（0～100）、要紧（1～10，读的地方没记的照 5）；只记一句目标的旧档写那一句，编号 goal_0（写口落的时候落账先把它记成
  // 一个目标，不抹）。另立一类、不并进「心性」：进展常动，并进去的话写心性也要先看一遍
  var GOAL_TYPES = { power: '权位', wealth: '财货', revenge: '复仇', protect: '守护', knowledge: '学问', faith: '信仰', custom: '其他', war: '征战', rescue: '救援' };
  function keyOfGoal(ch) { return 'goal:' + str(ch.id != null ? ch.id : ch.name); }
  // 这人记着的目标，照记的先后（原样，不抄）；只记一句的旧档当成一个编号 goal_0 的目标（legacy，落账照这个样子先记上）
  function goalsOf(ch) {
    var list = Array.isArray(ch.personalGoals) ? ch.personalGoals.filter(function(g) { return g && typeof g === 'object'; }) : [];
    if (list.length || typeof ch.personalGoal !== 'string' || !ch.personalGoal.trim()) return list;
    return [{ id: 'goal_0', type: 'custom', longTerm: ch.personalGoal, shortTerm: '', progress: 0, priority: 5, legacy: true }];
  }
  // 只在读旧档时接收十进制数字串；缺字段沿用默认值，有字段但值坏了不猜。
  // 展示、写前、落账和回执共用。新写入照工具约定只收数，进退到边界的截断由写口算。
  function goalNumbers(g, writing) {
    if (!g) return null;
    function read(key, fallback) {
      if (!Object.prototype.hasOwnProperty.call(g, key)) return fallback;
      var v = g[key];
      if (!writing && typeof v === 'string' && /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())) return Number(v);
      return v;
    }
    var progress = read('progress', 0), priority = read('priority', 5);
    if (!Number.isFinite(progress) || progress < 0 || progress > 100 || !Number.isInteger(priority) || priority < 1 || priority > 10) return null;
    return { progress: progress, priority: priority };
  }
  function goalLine(g) {
    var id = str(g.id), t = str(g.type), head = '〔' + (id || '无编号') + '〕';
    var values = goalNumbers(g);
    if (!values) return head + '「' + str(g.longTerm) + '」（进展或要紧无效）';
    if (g.legacy) return head + '「' + str(g.longTerm) + '」（旧档只记了这一句：没分类，没记近步、进展、要紧）';
    return head + (GOAL_TYPES[t] || t || '未分类') + '「' + str(g.longTerm) + '」' + (str(g.shortTerm) ? '，近步「' + str(g.shortTerm) + '」' : '') +
      '，进展 ' + values.progress + '，要紧 ' + values.priority;
  }
  function nowOfGoal(ch) {
    var list = goalsOf(ch);
    return label(ch, true) + '目标：' + (list.length ? list.map(goalLine).join('；') : '未记');
  }
  THINGS.goal = function(ref) { var f = find('char', ref); return f.it ? { key: keyOfGoal(f.it), text: nowOfGoal(f.it) } : null; };
  // 物品（人物九 易手，推2b-3）：「item:编号」（没编号的用全名）。现值写持有者、玩家已得没有。持有者记的是字：名册里正好一位叫这个的
  // 写成那人的称呼（哪一方、官衔、生死），不然照字写（官署、处所、「为金所掠」、写成「兵部尚书崔呈秀」这样的也照字写）。
  // 玩家已得（acquired）照记的写：开局一概记成未得，持有者是玩家所扮的人的也一样（旧毛病交人物旧账 D2）
  function keyOfItem(it) { return 'item:' + str(it.id != null ? it.id : it.name); }
  function holderOf(it) {
    var who = str(it.owner), same = who ? people().filter(function(c) { return str(c.name) === who; }) : [];
    return same.length === 1 ? same[0] : null;
  }
  function holderText(it) { var ch = holderOf(it), who = str(it.owner); return ch ? label(ch) : who ? '「' + who + '」' : '未记'; }
  function nowOfItem(it) {
    return str(it.name) + (it.id != null ? '〔' + it.id + '〕' : '') + '：持有者 ' + holderText(it) + '；' + (it.acquired === true ? '玩家已得' : '玩家未得');
  }
  THINGS.item = function(ref) { var f = find('item', ref); return f.it ? { key: keyOfItem(f.it), text: nowOfItem(f.it) } : null; };
  // 两方（和战，推2b-3）：「pair:编号|编号」，不分先后（两方的编号排了序）。现值写两方之间的关系；一方是玩家那一方的，
  // 另写另一方对玩家那一方的关系（势力上的 playerRelation，和战连它一起动）；两方之间的战事、停战期、还在的约（宣战、讲和动它们）；
  // 一方奉另一方为宗主的，写宗藩（称臣、脱离、改贡动它）
  function sideKey(f) { return str(f.id != null ? f.id : f.name); }
  function keyOfPair(a, b) { return 'pair:' + [sideKey(a), sideKey(b)].sort().join('|'); }
  // 先看、回执与落账共用本向的数和种类读口。传已辨认的两方，不再凭名号另查或猜反向。
  function relationOf(a, b) {
    var g = world();
    return { value: global.factionRelationValue(a, b, g), type: str(global.factionRelationType(a, b, g)) };
  }
  function nowOfPair(a, b) {
    var two = [a, b].sort(function(x, y) { return sideKey(x) < sideKey(y) ? -1 : sideKey(x) > sideKey(y) ? 1 : 0; });
    var x = two[0], y = two[1], xy = relationOf(x, y), yx = relationOf(y, x);
    var said = function(r) { return (r.value == null ? '未记' : ' ' + r.value) + (r.type ? '（' + r.type + '）' : ''); };
    var text = facLabel(x, true) + '与' + facLabel(y, true) + '：关系' + (xy.value === yx.value && xy.type === yx.type ? said(xy) :
      ' ' + str(x.name) + '→' + str(y.name) + said(xy) + '，' + str(y.name) + '→' + str(x.name) + said(yx));
    var me = playerFac(), other = me === x ? y : me === y ? x : null;
    if (other) {
      var pr = other === x ? xy.value : yx.value;
      text += '；' + str(other.name) + '对玩家那一方' + (pr == null ? '未记' : ' ' + pr);
    }
    var wars = warsBetween(x, y), until = truceUntil(x, y), pacts = pactsBetween(x, y);
    if (wars.length) text += '；交战：' + wars.map(warText).join('，');
    if (until) text += '；停战期' + global.WarWeightSystem.truceLabel(until);
    if (pacts.length) text += '；约：' + pacts.map(pactText).join('、');
    var bond = bondOf(x, y);
    if (bond) text += '；宗藩：' + bondText(bond);
    return text;
  }
  // 两方之间的宗藩（封臣那本，tm-feudal.js）：一方奉另一方为宗主（宗主只记藩属上的 liege 一处，照名号记）。没有的回 null。
  // type 是管辖关系的样子（没记的照封臣那本当封臣），named 是剧本给的宗藩名目（天启的「朝贡藩国·一等」），tribute 是贡率百分之几（没记的 null）
  var BOND = { vassal: '封臣', tributary: '朝贡', chaogong: '朝贡', jimi: '羁縻', tusi: '羁縻', fanzhen: '藩镇' };
  function bondOf(a, b) {
    var an = str(a.name), bn = str(b.name);
    var v = bn && str(a.liege) === bn ? a : an && str(b.liege) === an ? b : null;
    if (!v) return null;
    var type = str(v.relationType) || 'vassal', rate = v.tributeRate != null && v.tributeRate !== '' ? Number(v.tributeRate) : NaN;
    return { vassal: v, liege: v === a ? b : a, type: type, label: BOND[type] || type, named: str(v.vassalType), tribute: isFinite(rate) ? Math.round(rate * 100) : null };
  }
  function bondTerms(d) { return d.label + (d.named ? '「' + d.named + '」' : '') + '，' + (d.tribute != null ? '贡' + d.tribute + '%' : '贡率未记'); }
  function bondText(d) { return str(d.vassal.name) + '奉' + str(d.liege.name) + '为宗主（' + bondTerms(d) + '）'; }
  // 两方之间的战事（战事那本 GM.activeWars，攻守两方照名号记），不分先后
  function warsBetween(a, b) {
    var g = world(), an = str(a.name), bn = str(b.name);
    return (g && Array.isArray(g.activeWars) ? g.activeWars : []).filter(function(w) {
      return w && (w.attacker === an && w.defender === bn || w.attacker === bn && w.defender === an);
    });
  }
  // 一场战事一句：谁以什么由头向谁宣战、第几回合起。应盟参战的那条记的守方是应盟的那一方（它对攻方开战），照实写
  function warText(w) {
    var since = w.startTurn != null ? '（第' + w.startTurn + '回合起）' : '';
    if (w._alliedWar) return str(w.defender) + '应盟与' + str(w.attacker) + '开战' + since;
    return str(w.attacker) + '以「' + str(w.casusBelliName || w.casusBelli || '无端开衅') + '」为由向' + str(w.defender) + '宣战' + since;
  }
  // 两方在停战期内的，停到第几回合（停战那本，tm-feudal-warfare.js 的 WarWeightSystem）；不在、没装上的回 0，不限期回 -1
  function truceUntil(a, b) {
    var W = global.WarWeightSystem;
    return W && global.TreatySystem && typeof W.truceUntil === 'function' ? W.truceUntil(str(a.name), str(b.name)) || 0 : 0;
  }
  // 两方之间还在的约（盟约那本，TreatySystem.between）；没装上的回空
  function pactsBetween(a, b) {
    var T = global.TreatySystem;
    return T && typeof T.between === 'function' ? T.between(str(a.name), str(b.name)) : [];
  }
  // 一份约一句：叫什么、到哪一回合（约有三处写进来、样子不一，名字、到期照约那本的 nameOf、endOf 认）
  function pactName(t) { var T = global.TreatySystem; return str(T && typeof T.nameOf === 'function' ? T.nameOf(t) : t.typeName || t.type) || '约'; }
  function pactEnd(t) { var T = global.TreatySystem, end = T && typeof T.endOf === 'function' ? T.endOf(t) : t.expiryTurn; return end > 0 ? end : 0; }
  function pactText(t) { var end = pactEnd(t); return pactName(t) + (end ? '（至第' + end + '回合）' : '（不限期）'); }
  THINGS.pair = function(ref) {
    var two = str(ref).split('|');
    if (two.length !== 2) return null;
    var a = find('fac', two[0]).it, b = find('fac', two[1]).it;
    return a && b && a !== b ? { key: keyOfPair(a, b), text: nowOfPair(a, b) } : null;
  };
  // 双人亲疏按真实 AffinityMap 的姓名对存：编号只用于先看后写与认对象，不会凭空修好旧账里的歧义。
  function affinityRef(ch) { return str(ch.id == null || str(ch.id) === '' ? ch.name : ch.id); }
  function affinityKey(a, b) { return 'affinity:' + [affinityRef(a), affinityRef(b)].sort().join('|'); }
  function affinityPair(a, b) {
    var g = world(), map = global.AffinityMap, canon = global.canonicalizeCharName, clean = global._tmCleanCharLookupName;
    if (!a || !b || a === b) return { error: '亲疏须是不同的两人' };
    if (!g || !map || typeof map.get !== 'function' || typeof map.add !== 'function' ||
        typeof canon !== 'function' || typeof clean !== 'function' || typeof global._tmFindPlayerCharRaw !== 'function' ||
        typeof global._tmPlayerCharAliases !== 'function') {
      return { error: '亲疏账或认人入口没装上' };
    }
    if (dead(a) || dead(b)) return { error: '已有一人身故（含名册仍标为已殁），这笔不落' };
    var player = global._tmFindPlayerCharRaw();
    if (player === a || player === b || (!player && (a.isPlayer || b.isPlayer))) {
      return { error: '这本亲疏是双向同一格，其中一位是玩家所扮的人，不能代定私心' };
    }
    var names = [a.name, b.name], refs = [affinityRef(a), affinityRef(b)];
    if (names.some(function(n) { return typeof n !== 'string' || !n || n.includes('|'); }) ||
        refs.some(function(r) { return !r || r.includes('|'); }) ||
        find('char', refs[0]).it !== a || find('char', refs[1]).it !== b) return { error: '人物姓名键或编号分不清' };
    try {
      // 认名会优先匹配 NPC 真名；但索引的玩家旧称迁账照别名表搬 AffinityMap 两端，不用认名优先级。
      if (player && player.name) {
        var aliases = global._tmPlayerCharAliases();
        if (names.some(function(n) { return aliases.indexOf(n) >= 0 || Object.prototype.hasOwnProperty.call(Object.prototype,n); })) {
          return { error: '有人名撞上玩家别名或称衔，归一会把亲疏迁给玩家' };
        }
      }
      if (names.some(function(n) { return canon(n) !== n; })) return { error: '姓名归一后不能唯一确认原人' };
      var conflict = people().some(function(c) {
        if (c === a || c === b || typeof c.name !== 'string') return false;
        return names.indexOf(c.name) >= 0 || (clean(c.name) !== c.name && names.indexOf(canon(c.name)) >= 0);
      });
      if (conflict) return { error: '姓名同名或归一冲突：亲疏只记姓名对，分不清是哪位' };
    } catch (e) { return { error: '姓名归一失败，这笔不落' }; }
    var row = [a.name,b.name].sort().join('|'), store = g.affinityMap;
    if (store != null && (typeof store !== 'object' || Array.isArray(store))) return { error: '原亲疏账格式不对' };
    var present = !!store && Object.prototype.hasOwnProperty.call(store,row);
    var v = present ? store[row] : 0;
    if (!Number.isFinite(v) || v < -100 || v > 100 || map.get(a.name,b.name) !== v) return { error: '原亲疏数值或姓名键不对' };
    var peopleByRef = refs[0] < refs[1] ? [a,b] : [b,a];
    return { key:affinityKey(a,b), value:v, present:present, people:peopleByRef,
      text:peopleByRef.map(function(c) { return label(c,true); }).join('与') + '：亲疏 ' + (present ? v : '未记（按 0）') };
  }
  THINGS.affinity = function(ref) {
    var two = str(ref).split('|');
    if (two.length !== 2) return null;
    var p = affinityPair(find('char',two[0]).it, find('char',two[1]).it);
    return p.error ? null : { key:p.key, text:p.text };
  };
  // 只取 live 区划上唯一编号。全量行签名在原子落账里再比。
  function regionStatusTarget(ref) {
    var d = find('place',ref).it, id = d && str(d.id), api = global.TM && global.TM.RegionStatus;
    if (!id || !api || typeof api.tracks !== 'function' || find('place',id).it !== d) return null;
    var rows = api.list(d), label = placeLabel(d,true);
    var status = rows.map(function(fx) {
      if (!fx || typeof fx !== 'object') return '旧条目损坏';
      var ends = [];
      if (fx.expiresDay != null) ends.push('至游戏日 ' + fx.expiresDay);
      if (fx.expiresTurn != null) ends.push('至回合 ' + fx.expiresTurn);
      var until = ends.length ? ends.join('／') : '长存';
      return '「' + str(fx.name) + '」〔' + str(fx.id) + '〕' + str(fx.kind) + '/' + str(fx.source) +
        '，岁入比例 ' + str(fx.econPct) + '，民心每回合 ' + str(fx.minxinPerTurn) + '，' + until +
        (fx.desc ? '，' + str(fx.desc) : '');
    });
    return { id:id, div:d, key:'regionStatus:'+id, label:label, signature:JSON.stringify(rows),
      text:label+'：'+(status.length ? status.join('；') : '无持续境况')+(api.tracks(world(),d) ? '' : '（状态引擎不结算此处，不能写）') };
  }
  THINGS.population = function(ref) {
    var api=Referee.PopulationLoss, p=api && api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.ruleMiss = function(ref) {
    var api=Referee.Civic&&Referee.Civic.ruleMiss,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.dialogueDelay = function(ref) {
    var api=Referee.Civic&&Referee.Civic.dialogueDelay,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.examPlaces = function(ref) {
    var api=Referee.Civic&&Referee.Civic.examPlaces,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.eraStability = function(ref) {
    var api=Referee.Civic&&Referee.Civic.eraStability,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.taxPressure = function(ref) {
    var api=Referee.Civic&&Referee.Civic.taxPressure,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.regionProsperity = function(ref) {
    var api=Referee.Civic&&Referee.Civic.regionProsperity,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.classInfluence = function(ref) {
    var api=Referee.Civic&&Referee.Civic.classInfluence,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.edictTransit = function(ref) {
    var api=Referee.Civic&&Referee.Civic.edictTransit,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.heldReissue = function(ref) {
    var api=Referee.Civic&&Referee.Civic.heldReissue,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.policyRepeal = function(ref) {
    var api=Referee.Civic&&Referee.Civic.policyRepeal,p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.courtStall = function(ref) {
    var api=Referee.CourtStall, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.issueAnalysis = function(ref) {
    var api=Referee.IssueAnalysis, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.partyChief = function(ref) {
    var api=Referee.PartyChief, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.famineSignal = function(ref) {
    var api=Referee.FamineSignal, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.edictExecution = function(ref) {
    var api=Referee.EdictExecution, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.orderProgress = function(ref) {
    var api=Referee.OrderProgress, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.projectProgress = function(ref) {
    var api=Referee.ProjectProgress, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.classAlert = function(ref) {
    var api=Referee.ClassAlert, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.classDemand = function(ref) {
    var api=Referee.ClassDemand, p=api && api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.postRoute = function(ref) {
    var api=Referee.PostRoute, p=api && api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.regionStatus = function(ref) {
    var p=regionStatusTarget(ref);
    if (!p) return null;
    // 只供先看后写用；调卷回执仍是面向模型的文字，不输出内部实账。
    return Object.defineProperty({ key:p.key, text:p.text },'fact',{ value:p.signature });
  };
  THINGS.partyAgenda = function(ref) {
    var api=Referee.PartyAgenda, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.partyBond = function(ref) {
    var api=Referee.PartyBond, p=api&&api.view(ref);
    if (!p||p.error) return null;
    return Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature});
  };
  THINGS.partyFortune = function(ref) {
    var api=Referee.PartyFortune, p=api && api.target(ref);
    if (!p || p.error) return null;
    return Object.defineProperty({ key:p.key, text:p.text },'fact',{ value:p.signature });
  };
  THINGS.territory = function(ref) {
    var api=Referee.Territory, p=api && api.view(ref);
    if (!p || p.error) return null;
    return Object.defineProperty({ key:p.key, text:p.text },'fact',{ value:p.signature });
  };
  THINGS.queuedAction = function(ref) {
    var p=Referee.Pending&&Referee.Pending.view(ref);
    return p?Object.defineProperty({key:p.key,text:p.text},'fact',{value:p.signature}):null;
  };
  THINGS.caseReview = function(ref) {
    var api = TM.Timeline;
    var p = api && api.caseReviewView && api.caseReviewView(world(), ref);
    if (!p) return null;
    return Object.defineProperty({ key: 'caseReview:' + p.id,
      text: '待决弹章「' + p.title + '」〔' + p.id + '〕，原案有效至第 ' + p.expireTurn + ' 回合：' + p.text },
    'fact', { value: p.signature });
  };
  THINGS.timeline = function(ref) {
    var api = Referee.TimelineWrite, p = api && api.view(ref);
    if (!p || p.error) return null;
    return Object.defineProperty({ key: p.key, text: p.text }, 'fact', { value: p.signature });
  };
  THINGS.measure = function(ref) {
    var api = Referee.Measures, p = api && api.view(world(), ref);
    if (!p) return null;
    return Object.defineProperty({ key: p.key, text: p.text }, 'fact', { value: p.signature });
  };
  THINGS.path = function(ref) { // 局里任何一处：tm-referee-paths.js 认路
    var p = Referee.Paths && Referee.Paths.view(ref);
    if (!p || p.error) return null;
    return Object.defineProperty({ key: p.key, text: p.text }, 'fact', { value: p.signature });
  };
  /**
   * 一样东西的现值。ref 写「char:编号或全名」「mind:编号或全名」（人的心性）「where:编号或全名」（人的所在）「merit:编号或全名」（人的功名）「goal:编号或全名」（人的目标）「fac:编号或全名」「pair:编号或全名|编号或全名」（两方）「army:编号或全名」「item:编号或全名」（物品）；认不出（没有、同名几个）回 null，不认得的类别抛错。
   * @returns {{key:string, text:string}|null} key 是它的正式键（照编号）
   */
  function now(ref) {
    var s = str(ref), at = s.indexOf(':'), kind = at > 0 ? s.slice(0, at) : '';
    if (!THINGS[kind]) throw new Error('认不出要看的是哪类东西：' + s);
    return THINGS[kind](s.slice(at + 1), KIT);
  }
  // 这条对话看过的（循环给的 ctx.seen）。不走循环直接调写口的，自备一本（TM.Referee.seenBook）
  function seenOf(ctx) {
    if (!ctx || !ctx.seen || typeof ctx.seen.get !== 'function' || typeof ctx.seen.saw !== 'function') throw new Error('写口要在推演的对话里用：ctx 缺 seen（这条对话看过的）');
    return ctx.seen;
  }
  /**
   * 查的工具、调卷（推3）给模型看了一样东西：记进这条对话看过的，回它的现值（照它写进回执）。认不出回 null，不记。
   * @param {object} ctx 工具拿到的 ctx
   * @param {string} ref 「char:编号或全名」「mind:编号或全名」「where:编号或全名」「merit:编号或全名」「goal:编号或全名」「fac:编号或全名」「pair:编号或全名|编号或全名」「army:编号或全名」「item:编号或全名」
   */
  function show(ctx, ref) {
    var n = now(ref);
    if (n) seenOf(ctx).saw(n.key, n.text, undefined, n.fact);
    return n;
  }

  // ─── 折算：0～100 的指数只写方向和轻重，代码照刻度折成增减（推演稿 5.5） ───
  // 基数〔初值〕：轻 2，中 5，重 10，极 18。性情系数（只对人物）、余量系数（越近上下限越难动）等「势」做共用的折算时一并上
  var DEGREE = { '轻': 2, '中': 5, '重': 10, '极': 18 };
  function degreeOf(word) { return Object.prototype.hasOwnProperty.call(DEGREE, str(word)) ? DEGREE[str(word)] : null; }

  // ─── 归哪一件 ───
  function statusName(item) { var S = Referee.Docket && Referee.Docket.STATUS; return (S && S[item.status]) || item.status; }
  function projectMatter(item) {
    var oId = str(item.originId);
    var oIds = Array.isArray(item.originIds) ? item.originIds.map(str).filter(Boolean) : [];
    if (oId && oIds.indexOf(oId) < 0) oIds.push(oId);
    return {
      id: item.id,
      originId: oId,
      originIds: oIds,
      title: str(item.title),
      publicTitle: str(item.publicTitle),
      from: str(item.from),
      kind: str(item.kind),
      known: !!item.known,
      hasHiddenSource: !!item.hasHiddenSource,
      publicBasis: item.publicBasis && typeof item.publicBasis === 'object' ? JSON.parse(JSON.stringify(item.publicBasis)) : null,
      publicBases: Array.isArray(item.publicBases) ? JSON.parse(JSON.stringify(item.publicBases)) : [],
      keys: Array.isArray(item.keys) ? item.keys.slice() : [],
      publicKeys: Array.isArray(item.publicKeys) ? item.publicKeys.slice() : []
    };
  }
  function matterOf(input, ctx) {
    var docket = ctx.docket, id = str(input.matter);
    if (id) {
      var item = docket.get(id);
      if (!item) return { error: '案单上没有「' + id + '」（或不归你办），这笔不知归哪一件' };
      if (item.status !== 'open' && item.status !== 'active') return { error: item.id + ' ' + statusName(item) + '，不能再往里记账' };
      return projectMatter(item);
    }
    var open = docket.active();
    if (open) return projectMatter(open);
    return { error: '这笔不知归哪一件：先调卷开一件，或写明件号（matter）' };
  }

  // ─── 落账 ───
  // 经现有的写回入口落一条（过严格预检，一次原子写）；flags 是这一批另加的开关（如 _landCharacterDeaths）。
  // more 是同一次原子写里连带落的别的字段（{ 字段: 一条 }，如和战连带消长那段的对玩家关系），各自的开关照样写进 flags：
  // 有一条没落成整批不落
  // 回 { ok:true } 或 { ok:false, failed:[预检/落账给的原因…] }
  function applyField(field, row, flags, more) {
    if (typeof global.applyAITurnChanges !== 'function') return { ok: false, failed: [{ reason: '落账代码没装上（applyAITurnChanges）' }] };
    var batch = Object.assign({ _strictValidation: true, narrative: '' }, flags);
    Object.keys(more || {}).forEach(function(f) {
      if (f === field) throw new Error('连带落的字段和主字段重了：' + f);
      batch[f] = [more[f]];
    });
    batch[field] = Array.isArray(row) ? row : [row]; // 调拨的两头是同一个字段的两条，一起落
    var r = global.applyAITurnChanges(batch);
    if (r && r.ok === true) return { ok: true }; // 不分条落：有一处不对整批不落，ok 就是全落了
    var failed = r && r.applied && Array.isArray(r.applied.failed) ? r.applied.failed : [];
    return { ok: false, failed: failed.length ? failed : [{ reason: str(r && (r.error || r.reason)) || '落账没有回音' }] };
  }

  // ─── 账簿：这次推演落了的每一笔，归在它办的那件下 ───
  function makeBook() {
    var rows = [], lines = Object.create(null);
    return {
      add: function(row, line) { rows.push(copy(row)); if (line) lines[str(row.receipt)] = line; return rows.length; },
      line: function(receipt) { return lines[str(receipt)] || ''; }, // 回执上那句实数，史官照它写
      list: function() { return copy(rows); },
      of: function(id) { id = str(id); return copy(rows.filter(function(r) { return r.matter === id; })); },
      size: function() { return rows.length; }
    };
  }

  // ─── 缺口单（3.16）：任意改、登记新量、报缺口每次调用都记一笔，供开发者按缺口补专口；绝不生成可执行代码 ───
  var GAP_LIMIT = 200;
  function makeGapBook() {
    var rows = [];
    return {
      add: function(row) {
        if (rows.length >= GAP_LIMIT) return { ok: false, reason: '本次缺口单已达上限（' + GAP_LIMIT + '）' };
        var entry = copy(row || {});
        entry.seq = rows.length + 1;
        rows.push(entry);
        return { ok: true, seq: entry.seq, entry: copy(entry) };
      },
      list: function() { return copy(rows); },
      of: function(id) { id = str(id); return copy(rows.filter(function(r) { return r.matter === id; })); },
      size: function() { return rows.length; }
    };
  }

  // 校验器的扫法（推2-5）：一段经过里写到的人和事。跟主写回的人事校验器是同一份，在落账模块里；没装上就报错，不当没写
  function personnelMentions(text) {
    var api = global.AIChangeApplier && global.AIChangeApplier.narrativeChecks;
    if (!api || typeof api.personnelMentions !== 'function') throw new Error('结案核要用的校验器没装上（AIChangeApplier.narrativeChecks）');
    return api.personnelMentions(world(), text);
  }

  // 写口拿到的工具箱
  var KIT = { find: find, missText: missText, label: label, sideOf: sideOf, titleOf: titleOf, titles: titlesOf, titleText: titleText, dead: dead, keyOf: keyOf, applyField: applyField, world: world, str: str, personnelMentions: personnelMentions,
    facLabel: facLabel, facKey: keyOfFac, leaderOf: leaderOf, degree: degreeOf, playerFac: playerFac, isPlayerFac: isPlayerFac, pairKey: keyOfPair, relationOf: relationOf,
    warsBetween: warsBetween, warText: warText, truceUntil: truceUntil, pactsBetween: pactsBetween, pactName: pactName, pactEnd: pactEnd, pactText: pactText,
    bondOf: bondOf, bondTerms: bondTerms, bondText: bondText,
    armyKey: keyOfArmy, armyLabel: armyLabel, armyGone: armyGone, armyStats: ARMY_STATS, commanderOf: commanderOf, facOf: facOf, num: numOf,
    mindKey: keyOfMind, personStats: PERSON_STATS, whereKey: keyOfWhere, states: statesOf, meritKey: keyOfMerit, gongming: gongmingOf, meritText: meritText,
    goalKey: keyOfGoal, goals: goalsOf, goalLine: goalLine, goalTypes: GOAL_TYPES, itemKey: keyOfItem, itemHolder: holderText,
    ordersOf: ordersOf, openOrder: openOrder, askOf: askOf, orderText: orderText, affinityPair: affinityPair };

  // ─── 写前闸（推2-4，3.7） ───
  // 数得是有限数：参数里哪儿有数都得是有限数（模型写 1e999，解出来是 Infinity）。回头一处不是的在哪
  function badNumber(v, where) {
    if (typeof v === 'number') return isFinite(v) ? '' : where;
    if (!v || typeof v !== 'object') return '';
    var keys = Object.keys(v);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], bad = badNumber(v[k], Array.isArray(v) ? where + '[' + k + ']' : (where ? where + '.' : '') + k);
      if (bad) return bad;
    }
    return '';
  }
  // 先看后写：要写的几样里，这次还不算看过的（没看过、看过的回执不在眼前了、看过以后变了），各附现值和缘由
  function unseen(keys, ctx) {
    var seen = seenOf(ctx), out = [];
    keys.forEach(function(key) {
      var n = now(key);
      if (!n) throw new Error('写口要写的东西认不出了：' + key);
      var e = seen.get(n.key), why = '';
      if (!e) why = '这次对话里你还没看过';
      else if (!e.valid) why = e.round >= ctx.round ? '你这一轮才看到它，同一轮的调用是一起发的' : '你看过的那张回执 ' + e.at + ' 已收起或压掉了';
      else if (e.text !== n.text) why = '你看过以后它变了，你看到的是：' + e.text;
      else if (e.fact !== n.fact) why = '你看过以后实账发生变化，请以本张回执重新确认';
      if (why) out.push({ key: n.key, text: n.text, fact: n.fact, why: why });
    });
    return out;
  }
  // 同件同向先不落：写加减多少的写口，look 回 moves 报这一笔动哪几样、往哪边——[{ what: 'fac:编号·实力', dir: 1 或 -1, text: '后金实力降（中）' }]。
  // 报了 moves 的写口参数里要有 again（写明是另一笔的缘由）。回整理过的 moves
  function movesOf(kind, look) {
    var moves = look.moves == null ? [] : look.moves;
    if (!Array.isArray(moves)) throw new Error('写口 ' + kind.name + ' 的 moves 要是列表');
    moves.forEach(function(m) {
      if (!m || !str(m.what) || (m.dir !== 1 && m.dir !== -1) || !str(m.text)) throw new Error('写口 ' + kind.name + ' 报的增减不对：要有 what、text，dir 是 1 或 -1');
    });
    var props = kind.parameters && kind.parameters.properties;
    if (moves.length && !(props && props.again)) throw new Error('写口 ' + kind.name + ' 报了增减（moves），参数里要有 again');
    return moves.map(function(m) { return { what: str(m.what), dir: m.dir, text: str(m.text) }; });
  }
  // 这件下已落的笔里，和这一笔动同一样、同一方向的：一笔一条「回执号 写口：那笔动的」
  function repeats(rows, moves) {
    var out = [];
    rows.forEach(function(r) {
      var hit = (r.moves || []).filter(function(e) { return moves.some(function(m) { return m.what === e.what && m.dir === e.dir; }); });
      if (hit.length) out.push(r.receipt + ' ' + r.tool + '：' + hit.map(function(e) { return e.text; }).join('、'));
    });
    return out;
  }
  // 一笔调用的工具箱：落账照 applyField，真落下的批记进 landed（这一笔世界动没动以它为准）
  function kitFor(landed, gaps) {
    var kit = Object.assign({}, KIT);
    kit.applyField = function(field, row, flags, more) {
      var r = applyField(field, row, flags, more);
      if (r.ok) {
        landed.push({ field: field, row: copy(row) });
        Object.keys(more || {}).forEach(function(f) { landed.push({ field: f, row: copy(more[f]) }); });
      }
      return r;
    };
    // 批字段落不准、或落完还要再核一遍的（官职认准那一座，钱粮核实动的数）：整笔包在一次原子写里，fn 自己写、自己读回来核，
    // 回空串才算落了，回缘故的整笔撤回。fn 里要批字段的用给它的 post（不单独记账，撤回时一起撤）
    kit.land = function(rows, fn) {
      var guards = TM.AIChange && TM.AIChange.WriteGuards, why = '';
      if (!guards || typeof guards.runAtomicMutation !== 'function') return { ok: false, reason: '原子写没装上（TM.AIChange.WriteGuards）' };
      var r = guards.runAtomicMutation(function() { why = str(fn(applyField)); return { ok: !why, reason: why }; });
      if (!r || r.ok !== true) return { ok: false, reason: why || str(r && r.reason).slice(0, 200) || '落账没有回音' };
      rows.forEach(function(x) { landed.push({ field: x.field, row: copy(x.row) }); });
      return { ok: true };
    };
    // 时间线是 timeline_schedules 的既有落账器，不伪装成 applyAITurnChanges 批，也不让正式写口自报落下。
    kit.consumeDecision = function(ticket) {
      var api=TM.PoliticalActions, r=api&&api.settleReviewed&&api.settleReviewed(ticket);
      if(!r||r.duplicate||r.outcome!=='completed')return null;
      landed.push({field:'politicalPending',row:{actionId:r.actionId,phase:r.phase}});
      return r;
    };
    kit.scheduleCaseReview = function(caseId, signature, afterDays, matterId) {
      var api = TM.Timeline;
      if (!api || typeof api.scheduleCaseReview !== 'function') return { ok: false, reason: '复核期限落账器未装上' };
      var r = api.scheduleCaseReview(world(), caseId, signature, afterDays, matterId);
      if (r.ok) landed.push({ field: 'timeline_schedules', row: { id: r.id, caseId: caseId, kind: 'deadline', day: r.entry.day } });
      return r;
    };
    kit.applyTimelineDirective = function(directive, opts) {
      var api = TM.Timeline;
      if (!api || typeof api.applyInferenceDirectives !== 'function') return { ok: false, reason: '时间线落账器未装上（TM.Timeline）' };
      var res = api.applyInferenceDirectives(world(), [directive], Object.assign({ recordUnapplied: false }, opts || {}));
      if (res && Array.isArray(res.applied) && res.applied.length === 1) {
        var applied = copy(res.applied[0]);
        landed.push({ field: 'timeline_schedules', row: applied });
        return { ok: true, applied: applied };
      }
      var rej = res && Array.isArray(res.rejected) && res.rejected[0];
      return { ok: false, reason: str(rej && rej.reason) || '排期未落' };
    };
    kit.publishMessage = function(spec) {
      spec = spec || {};
      var g = world();
      if (!g) return { ok: false, reason: '当前世界未就绪，消息未发' };
      var layer = str(spec.layer);
      var text = str(spec.text);
      var origin = str(spec.origin);
      var subject = str(spec.subject);
      var seeds = Array.isArray(spec.seeds) ? spec.seeds.slice() : [];
      var size = Number(spec.size) || 2;
      var evidence = str(spec.evidence);
      var delivered = [];
      var duplicate = false;

      // 消1 预留接缝：若消息子系统已注册独立消息账回调，优先交它落
      if (typeof messageSink === 'function') {
        var nr = messageSink(g, { layer: layer, text: text, origin: origin, subject: subject, seeds: seeds, size: size, evidence: evidence, matter: str(spec.matter) });
        if (nr && nr.ok) delivered.push('news');
      }
      // 暗事风声（rumor）或带明确发端者的消息，进既有风闻队列（不把暗事泄入公开事件簿）
      if ((layer === 'rumor' || seeds.length > 0) && TM.Gossip && typeof TM.Gossip.enqueue === 'function') {
        var gossipText = origin ? origin + '：' + text : text;
        var fact = { text: gossipText, subject: subject || origin || '', seeds: seeds, importance: size, budget: Math.min(6, Math.max(1, size + 1)) };
        var dedupKey = str(fact.subject) + '|' + str(fact.text) + '|' + fact.seeds.join(',');
        var queue = Array.isArray(g._gossipQueue) ? g._gossipQueue : [];
        var existed = queue.some(function(q) {
          return q && (str(q.subject) + '|' + str(q.text) + '|' + (Array.isArray(q.seeds) ? q.seeds.join(',') : '')) === dedupKey;
        });
        if (existed) {
          duplicate = true;
        } else {
          TM.Gossip.enqueue(fact);
          var afterQ = Array.isArray(g._gossipQueue) ? g._gossipQueue : [];
          var landedGossip = afterQ.some(function(q) {
            return q && (str(q.subject) + '|' + str(q.text) + '|' + (Array.isArray(q.seeds) ? q.seeds.join(',') : '')) === dedupKey;
          });
          if (landedGossip) delivered.push('gossip');
        }
      }
      // 天下（world）与地方（local）走公开事件簿；暗事（rumor）绝不写入公开事件簿
      var evtRef = '';
      if ((layer === 'world' || layer === 'local') && typeof global.addEB === 'function') {
        var ebType = layer === 'world' ? '天下' : '风闻';
        var ebText = (origin ? '【' + origin + '】' : '') + text;
        var ebOpts = { credibility: layer === 'world' ? 'public' : 'rumor' };
        if (subject) ebOpts.subject = subject;
        if (evidence) ebOpts.source = evidence;
        if (layer === 'world') {
          var originTag = str(spec.matterOrigin) || str(spec.matter) || 'm';
          var rTag = str(spec.receipt) || ('t' + (Number(g.turn) || 1) + '_' + (Array.isArray(g.evtLog) ? g.evtLog.length + 1 : 1));
          evtRef = 'referee-evt:' + originTag + ':' + rTag;
          ebOpts.ref = evtRef;
        }
        global.addEB(ebType, ebText, ebOpts);
        delivered.push('evtLog');
      }
      if (!delivered.length) {
        if (duplicate) return { ok: true, duplicate: true, delivered: [] };
        return { ok: false, reason: layer === 'rumor' ? '风闻队列未装上（TM.Gossip），暗事消息未落' : '消息落账入口未装上（addEB / TM.Gossip）' };
      }
      var msgRow = { layer: layer, origin: origin, subject: subject, size: size, text: text, seeds: seeds, delivered: delivered };
      if (evtRef) msgRow.evtRef = evtRef;
      landed.push({ field: 'fengwen_snippets', row: msgRow });
      return { ok: true, delivered: delivered, evtRef: evtRef };
    };
    kit.fireEvent = function(e, result) { // 点着剧本埋的一件事：和旧推演同一个函数
      var apply = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply;
      if (!apply || typeof apply.fireScenarioEvent !== 'function') return { ok: false, reason: '剧本事件的落账入口未装上' };
      var r = apply.fireScenarioEvent({ name: e.name, eventId: e.id, result: result });
      if (!r || r.event !== e) return { ok: false, reason: '这件事没有点着（已经发生过，或场上有同名的另一件）' };
      landed.push({ field: 'timeline_triggers', row: { name: e.name, result: result, as: r.as } });
      return { ok: true, as: r.as };
    };
    kit.registerMeasure = function(spec) {
      var api = Referee.Measures;
      if (!api || typeof api.register !== 'function') return { ok: false, reason: '自定义记量模块未装上（TM.Referee.Measures）' };
      var r = api.register(world(), global.P, spec);
      if (r.ok) landed.push({ field: 'referee_measures', row: { key: r.key, value: r.entry.value, unit: r.entry.unit, min: r.entry.min, max: r.entry.max, owner: r.entry.owner, visibility: r.entry.visibility } });
      return r;
    };
    kit.setMeasureVisibility = function(spec) {
      var api = Referee.Measures;
      if (!api || typeof api.setVisibility !== 'function') return { ok: false, reason: '自定义记量可见性接口未装上（TM.Referee.Measures.setVisibility）' };
      var r = api.setVisibility(world(), spec);
      if (r.ok) landed.push({ field: 'referee_measures_visibility', row: { key: r.key, before: r.before, after: r.after, publicBasis: r.entry.publicBasis } });
      return r;
    };
    kit.touchMeasure = function(name) {
      var api = Referee.Measures;
      return !!(api && typeof api.touch === 'function' && api.touch(world(), name));
    };
    kit.recordGap = function(entry) {
      if (!gaps || typeof gaps.add !== 'function') return { ok: false, reason: '缺口单未初始化' };
      var r = gaps.add(entry);
      if (r.ok && TM.TurnRecorder && typeof TM.TurnRecorder.refereeGap === 'function') {
        try { TM.TurnRecorder.refereeGap(r.entry); } catch (_) { /* 录制侧回调异常不阻断裁判 */ }
      }
      return r;
    };
    return kit;
  }
  // 过写前闸，过了才交写口落：回写口的回音，或拦下的原因。gate：closed 写前闸关的，book 账簿，gaps 缺口单；
  // landed 收这一笔真落下的批，moves 收这一笔报的增减（落了由运行器记进账簿）
  function pass(kind, input, ctx, matter, gate) {
    var closed = gate.closed;
    if (matter.from && (closed[matter.from] || []).indexOf(kind.name) >= 0) {
      return { ok: false, reason: matter.id + ' 的来处是「' + matter.from + '」，这类件不许用 ' + kind.name + ' 写（写前闸关着），这笔不落' };
    }
    var bad = badNumber(input, '');
    if (bad) return { ok: false, reason: '「' + bad + '」不是有限数，这笔不落' };
    var item = ctx.docket.get(matter.id), how = { matter: matter, orders: item && Array.isArray(item.orders) ? item.orders : [], ctx: ctx, book: gate.book }, kit = kitFor(gate.landed, gate.gaps);
    var look = kind.look(input, kit, how);
    if (!look) throw new Error('写口 ' + kind.name + ' 的 look 没有回音');
    if (look.stop) return Object.assign({}, look.stop, { changed: false });
    var moves = movesOf(kind, look);
    if (moves.length && !str(input.again)) { // 同件同向先不落：先问是不是另一笔，不必先看
      var dup = repeats(gate.book.of(matter.id), moves);
      if (dup.length) {
        return { ok: false, reason: '疑似重复，这笔先不落：' + matter.id + ' 下已落过同一样、同一方向的——' + dup.join('；') +
          '。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调' };
      }
    }
    gate.moves = moves;
    var keys = look.keys || [], seen = seenOf(ctx), stale = unseen(keys, ctx);
    if (stale.length) { // 这笔先不落：回执给了现值，记作看过了，下一轮照它再写就落
      stale.forEach(function(s) { seen.saw(s.key, s.text, undefined, s.fact); });
      return { ok: false, reason: '写前先看，这笔先不落。现值：' + stale.map(function(s) { return s.text + '（' + s.why + '）'; }).join('；') + '。照现值再写一次就落' };
    }
    var since = keys.map(function(k) { return seen.get(k).round; });
    how.look = look;
    var out = kind.run(input, kit, how) || { ok: false, reason: '写口没有回音' };
    // 落了：回执写的是落了以后的实数，还算看过，照原来那次看过的算（同一轮接着写同一样不用再看）
    if (out.ok === true && out.changed) keys.forEach(function(k, i) { var n = now(k); if (n) seen.saw(n.key, n.text, since[i], n.fact); });
    return out;
  }

  // 一笔写口调用：过写前闸、交写口落；落了回执写记在哪一件，账簿记一笔。
  // 世界动没动以所属落账器真的写入为准（普通批经 kit.applyField，复核期限经 kit.scheduleCaseReview）。正式写口只自报落了、落账器没落下什么的，
  // 照没落算、账上不记，回执说是写口的毛病；登记了自己报（writes: 'self'，测试的假写口）的才认它自己报的。动了的一律回「已落」、
  // 账簿记一笔，免得模型当没落再写一次（重落）。写口报得不对的——报没落、落了以后出错、没给明细——照落了记，账上标出毛病
  // （slip，连同真落下的批），回执叫模型别再写；这件结案时标未成，以回执为准（closeMatter）
  function run(kind, input, ctx, book, closed, gaps) {
    var matter = matterOf(input, ctx);
    if (matter.error) return { ok: false, reason: matter.error };
    var gate = { closed: closed, book: book, gaps: gaps, landed: [], moves: [] }, landed = gate.landed, out, slip = '';
    try {
      out = pass(kind, input, ctx, matter, gate);
    } catch (e) {
      if (!landed.length) throw e; // 世界没动：照旧报错
      out = {};
      slip = '落账以后写口出错：' + str(e && e.message || e).slice(0, 120);
    }
    var claimed = out.ok === true && !!out.changed, changed = landed.length > 0 || (claimed && kind.writes === 'self');
    var hollow = claimed && !changed; // 只自报落了
    if (!slip && changed && !claimed) slip = '写口报' + (out.ok === true ? '没有改动' : '没落') + '，落账器已落' + (out.reason ? '；写口说：' + str(out.reason).slice(0, 120) : '');
    if (!slip && changed && !out.entry) slip = '写口没给明细';
    var said = { ok: (out.ok === true && !hollow) || changed, changed: changed, matters: [matter.id] };
    if (hollow) said.reason = '写口报落了，落账器却没落下什么：照没落算，账上不记（写口的毛病，不是你写错了）';
    else if (out.reason && !changed) said.reason = out.reason;
    var lines = [changed !== claimed ? '' : str(out.text)]; // 落了却报没落的、只自报落了的，写口那句话不作数
    if (changed) { // 落了：回执写记在哪一件，账簿记一笔。归属（哪件、哪个写口、哪个字段、哪张回执、哪一轮）、毛病（slip、真落下的批 landed）、
      // 增减（moves，同件同向先不落比的就是它）和写明是另一笔的缘由（again）只由这里记：明细里同名的盖不了归属，也冒充不了毛病
      // （免得好好落了的一笔被当成有毛病、这件结不了案），也改不了这笔动了什么（免得重落查不出）。
      // 字段照落账器真落下的头一批记：一个写口按种落不同的字段（和战：关系、宣战、讲和各是一个），登记的只是它头一种
      lines.push('记在 ' + matter.id + (matter.title ? '「' + matter.title + '」下。' : ' 下。'));
      var own = { matter: matter.id, tool: kind.name, field: landed.length ? landed[0].field : kind.field, receipt: str(ctx.receiptId), round: ctx.round };
      var row = Object.assign({}, own, out.entry || {}, own);
      delete row.slip; delete row.landed; delete row.moves; delete row.again;
      if (gate.moves.length) {
        row.moves = gate.moves;
        if (str(input.again)) row.again = str(input.again);
      }
      if (slip) {
        row.slip = slip;
        row.landed = landed;
        lines.push('这笔已落，账上记了；写口的回执出了毛病（' + slip + '），别再写一次。');
      }
      book.add(row, slip ? '' : str(out.text));
    }
    said.text = lines.filter(Boolean).join('\n');
    return said;
  }

  // ─── 结案核（推2-5，3.7）：「经过」里写了、账上没有的，不许结案 ───
  // 登记了结案核的写口，各拿这件的经过去比它那一类的账和世上，对不上的一样一条
  function audit(account, matterId, book) {
    var out = [], rows = book.of(matterId), all = book.list();
    KINDS.forEach(function(kind) {
      if (typeof kind.check !== 'function') return;
      var mine = rows.filter(function(r) { return r.tool === kind.name; });
      (kind.check(account, mine, KIT, all) || []).forEach(function(p) { out.push({ text: str(p && p.text), tool: kind.name }); });
    });
    return out;
  }
  // ─── 令核（推2-2、推2-3）：玩家的诏令，没落账的不许报已办 ───
  // 令里写明的任免、拨款，各写口的 demand 去世上和账上一样一样对，没落的不许报已办：退回去补账或改结论。
  // 别的令（查问、宣示、整顿……）认不出该动哪本账，不拦；这件下一笔实账都没落过的（发消息、报缺口不算），记作「没有动账」。
  // 结论（result）照裁判写的认：未办成就标未成，部分落实的把没落的记下来。这几样都照实写给玩家看
  var PAPER = { message: true, reportGap: true };
  function verdictOf(result) {
    if (/未办|未成|未行|未能|不成|没办|没成|无从/.test(result)) return 'undone';
    return /部分|未尽|一半|半途|尚欠/.test(result) ? 'partial' : 'done';
  }
  function demandsOf(orders, matterId, book) {
    var out = [], rows = book.of(matterId), all = book.list();
    KINDS.forEach(function(kind) {
      if (typeof kind.demand !== 'function') return;
      var mine = rows.filter(function(r) { return r.tool === kind.name; });
      orders.forEach(function(text) { (kind.demand(text, mine, KIT, all) || []).forEach(function(d) { out.push({ text: str(d.text), met: !!d.met, tool: kind.name }); }); });
    });
    return out;
  }
  // 回 { verdict, unmet:[没落的], bare:一笔实账都没落, problems:[退回的缘故] }
  function judgeOrder(orders, item, done, book) {
    var verdict = verdictOf(str(done.result)), wants = demandsOf(orders, item.id, book);
    var unmet = wants.filter(function(d) { return !d.met; });
    var real = book.of(item.id).filter(function(r) { return !PAPER[r.tool]; }).length > 0 || wants.some(function(d) { return d.met; }) ||
      orders.some(function(text) { return !!Referee.Orders && Referee.Orders.doneFor(world(), text).length > 0; }); // 游戏开卷前已经照令动过账的，不算没动账
    var problems = [];
    if (verdict === 'done') unmet.forEach(function(d) { problems.push({ text: '诏令要的「' + d.text + '」还没落账', tool: d.tool }); });
    if (verdict === 'partial' && !real && unmet.length) problems.push({ text: '这道令要的一样都没落账，不是部分落实：result 写未办成', tool: unmet[0].tool });
    if (verdict === 'undone' && real) verdict = 'partial'; // 落了几笔的，是部分办成
    return { verdict: verdict, unmet: unmet.map(function(d) { return d.text; }), bare: !real, problems: problems };
  }

  // 结一件：对得上才结；对不上当场退回这一件，回执列出哪几样、该调哪个写口补；退回到上限还不符，标未成，以回执为准
  function closeMatter(ctx, id, done, book, intake) {
    var docket = ctx && ctx.docket;
    if (!docket) throw new Error('结案要在推演的对话里：ctx 缺 docket');
    done = done || {};
    var item = docket.get(id);
    if (!item) return { ok: false, reason: '案单上没有「' + str(id) + '」（或不归你办）' };
    if (item.status !== 'open' && item.status !== 'active') return { ok: false, reason: item.id + ' ' + statusName(item) + '，不能再结' };
    // 账上有落了却记不全的（写口的毛病，见 run）：结案核核不了，这件结不了正常的案，标未成，以回执为准
    var slips = book.of(item.id).filter(function(r) { return r.slip; });
    if (slips.length) {
      var whySlip = slips.map(function(r) { return r.receipt + ' ' + r.tool + '：' + r.slip; }).join('；');
      var failed = docket.fail(item.id, '账上有落了却记不全的：' + whySlip);
      if (!failed.ok) return { ok: false, reason: failed.reason };
      return { ok: false, reason: item.id + ' 标未成：' + whySlip + '。这几笔已落、账上记不全（写口的毛病，不是你写错了），这件结不了正常的案。以回执为准，经过不收，不用再办' };
    }
    var account = str(done.account), problems = audit(account, item.id, book);
    var orders = Array.isArray(item.orders) ? item.orders : [], order = orders.length ? judgeOrder(orders, item, done, book) : null;
    if (order) problems = problems.concat(order.problems);
    if (intake) {
      var reason=Referee.Intake.check(intake,ctx,item,done,book.of(item.id));
      if(reason)problems.push({text:reason,tool:''});
    }
    if (!problems.length) {
      if (order && order.verdict === 'undone') {
        var gaveUp = docket.fail(item.id, '未办成：' + account, { by: 'model', unmet: order.unmet, report: str(done.report) });
        return gaveUp.ok ? { ok: true, text: item.id + '「' + item.title + '」记作未办成，会照实告诉玩家' } : { ok: false, reason: gaveUp.reason };
      }
      var part = order && order.verdict === 'partial';
      var shut = docket.close(item.id, { account: account, result: done.result, outcome: part ? 'partial' : order && order.bare ? 'paper' : '', unmet: part ? order.unmet : [], report: str(done.report) });
      return shut.ok ? { ok: true, text: item.id + '「' + item.title + '」已结' } : { ok: false, reason: shut.reason };
    }
    var why = problems.map(function(p) { return p.text; }).join('；');
    var tools = problems.map(function(p) { return p.tool; }).filter(function(t, i, all) { return t && all.indexOf(t) === i; });
    var back = docket.ret(item.id, why, order ? order.unmet : []);
    if (!back.ok) return { ok: false, reason: back.reason };
    if (back.failed) return { ok: false, reason: item.id + ' 标未成：结案核退回 ' + docket.limits.returns + ' 次仍对不上（' + why + '）。这件以回执为准，经过不收，不用再办' };
    return { ok: false, reason: item.id + ' 没结：结案核退回（第 ' + back.count + ' 次；退回 ' + docket.limits.returns + ' 次后再对不上就标未成）。' +
      why + '。补账' + (tools.length ? '（调 ' + tools.join('、') + '）' : '') + '，或者改经过' +
      (order && order.problems.length ? '；真没办成，result 写未办成，办了一部分写部分落实，缘故写进经过' : '') };
  }

  /**
   * 登记一个写口（tm-referee-write-*.js 装载时调）。重名的到开推演时由工具登记处拦（ToolSpec 重名）。
   * @param {{name:string, description:string, parameters:object, field:string, look:function, run:function, check?:function}} kind
   *   look(input, kit, how) 同步，落之前认清要写的是什么：回 { keys:[要写的那几样的键], …run 要用的 }，写前闸照 keys 先看后写；
   *     不必写、写不了的回 { stop: { ok, text, reason } }（认不出、同名、早已如此……），不过闸、不落。
   *     写加减多少的另回 moves:[{ what, dir, text }]（动哪一样、往哪边 1 或 -1、一句话），同件同向先不落照它比；这种写口参数里要有 again
   *   run(input, kit, how) 同步，how.look 是 look 回的：回 { ok, changed, text, reason, entry }；entry 是记进账簿的那笔（谁、改了什么）。
   *     归属那几样（matter、tool、field、receipt、round）由运行器记，entry 里同名的不算
   *   check(account, rows, kit) 可缺，结案核（推2-5）：这件的经过 account 里写了、这一类的账和世上都没有的，一样回一条 { text }；
   *     rows 是这件下这个写口落了的账，第四样 all 是这次推演全部的账。对不上的那件当场退回，回执叫模型调这个写口补账，或者改经过
   *   demand(order, rows, kit, all) 可缺，令核：玩家这道诏令 order 里写明要这一类写口办的事，一样回一条 { text, met }，met 是世上和账上已经有了
   */
  // 写法（writes）缺省是经落账器：落没落只认落账器真落下的批。写 'self' 的是写口自己报（测试的假写口直接改世界用），正式写口不用
  function define(kind) {
    if (!kind || typeof kind.look !== 'function' || typeof kind.run !== 'function') throw new Error('写口要有 look 和 run：' + str(kind && kind.name));
    if (kind.writes !== undefined && kind.writes !== 'self') throw new Error('写口的写法只有缺省（经落账器）和 self（写口自己报）：' + str(kind.name));
    KINDS.push(kind);
  }
  /**
   * 一次推演的写口：登记了的都给，按来处开关由写前闸拦。
   * @param {{closed?:Object<string,string[]>}} [opts] closed：来处 → 这类件关掉的写口。过渡期不给，全开（3.17）
   * @returns {{tools:object[], book:object, closeMatter:function}} tools 交给 createRun；book 是这次推演落了的账；
   *   closeMatter(ctx, 件号, { account, result }) 是结案的工具调的（推3）：先过结案核，对得上才结，回工具的回音
   */
  function create(opts) {
    opts = opts || {};
    // 势力待办属于行动账，不冒充 SC1 的收支或官职字段。仅专用案单装这两个工具。
    var intake=opts.intake;
    var kinds=intake?Referee.Pending.kinds(intake):KINDS;
    var book = makeBook(), gaps = makeGapBook(), names = kinds.map(function(k) { return k.name; }), closed = Object.create(null);
    Object.keys(opts.closed || {}).forEach(function(from) {
      var list = opts.closed[from];
      if (!Array.isArray(list)) throw new Error('写前闸关「' + from + '」要写成写口名的列表');
      list.forEach(function(name) { if (names.indexOf(name) < 0) throw new Error('写前闸要关的写口没有登记：' + name); });
      closed[from] = list.slice();
    });
    var tools = kinds.map(function(kind) {
      return {
        name: kind.name, description: kind.description, parameters: kind.parameters, effect: kind.effect || 'runtime-write',
        handler: function(input, ctx) { return run(kind, input || {}, ctx, book, closed, gaps); }
      };
    });
    // 史书成文以后拿全文再对一遍账：写了任免、死亡、拨款而哪一件都没落的，列出来
    function checkText(text) { return KINDS.reduce(function(out, k) {
      return typeof k.check === 'function' ? out.concat((k.check(str(text), book.list().filter(function(r) { return r.tool === k.name; }), KIT, book.list()) || []).map(function(p) { return str(p && p.text); })) : out;
    }, []).filter(function(t, i, all) { return t && all.indexOf(t) === i; }); }
    return { tools: tools, book: book, gaps: gaps, checkText: checkText, closeMatter: function(ctx, id, done) { return closeMatter(ctx, id, done, book, intake); } };
  }
  /** 登记了哪些对应输出字段的写口、各折成哪个字段（普查表对它，推2b-1） @returns {{name:string, field:string}[]} */
  function kinds() {
    return KINDS.filter(function(k) { return k.census !== false && !!k.field; }).map(function(k) { return { name: k.name, field: k.field }; });
  }
  /** 含非输出字段元工具（登记新量、报缺口）在内的全部已登记写口 @returns {{name:string, field:string, census:boolean}[]} */
  function allKinds() {
    return KINDS.map(function(k) { return { name: k.name, field: str(k.field), census: k.census !== false && !!k.field }; });
  }

  // 只认现局能互证的旧本方。换扮后不能把未署名的开局账直接改贴给新方。
  function localLedgerOwner() {
    var g=world(), f=playerFac(), cfg=global.P, tree=g.adminHierarchy&&g.adminHierarchy.player;
    if (!f||!f.id||find('fac',f.id).it!==f||find('fac',f.name).it!==f) return null;
    var marks=factions().filter(function(v){return v&&v.isPlayer;});
    if (marks.some(function(v){return v!==f;})||
        (g.startContext&&g.startContext.playerFactionId&&g.startContext.playerFactionId!==f.id)) return null;
    var scope=g.nativeWorld&&g.nativeWorld.scope;
    if (!marks.length&&!(scope&&scope.factionId)&&!(tree&&tree.factionId)) return null;
    if ([g.playerInfo,cfg&&cfg.playerInfo,tree,scope].some(function(v) {
      return v&&((v.factionId&&v.factionId!==f.id)||(v.factionName&&v.factionName!==f.name));
    })) return null;
    return f;
  }
  // 对齐易主写口的七项归属标记。空白从分账认方，冲突或另有占据一律留案。
  // 同一次同步渲染只扫一次树。与 find 同序：先编号再全名，重名返回 null，未命中才给地图。
  function placeLookup() {
    var ids=new Map(),names=new Map();
    function add(dict,key,d) { if (key) dict.set(key,dict.has(key)?null:d); }
    places().forEach(function(d){add(ids,str(d.id),d);add(names,str(d.name),d);});
    return function(key){return ids.has(key)?ids.get(key):names.get(key);};
  }
  function onePath(d) {
    var ah=world().adminHierarchy,count=0,cycle=false,ancestors=new Set();
    // 不能用 places() 的按引用去重视图来证明挂载唯一。同一祖树挂在两方也要拒绝。
    function walk(list) {
      if (!Array.isArray(list)||count>1||cycle) return;
      list.forEach(function(n){
        if (!n||typeof n!=='object') return;
        if (ancestors.has(n)) { cycle=true; return; }
        if (n===d||n.id===d.id) count++;
        ancestors.add(n);
        [n.children,n.divisions,n.subRegions,n.subdivisions,n.subs].filter(function(a,i,rows){
          return Array.isArray(a)&&rows.indexOf(a)===i;
        }).forEach(walk);
        ancestors.delete(n);
      });
    }
    if (Array.isArray(ah)) walk(ah);
    else Object.keys(ah||{}).forEach(function(k){var root=ah[k];if(root)walk(root.divisions||root.children);});
    return !cycle&&count===1;
  }
  // 驿路、户籍、项目与京内收件共用现属口径。initialOwner 只用来解当前方自己的短码。
  function mapAuthority(tile,map,f) {
    if (!tile||!map||!f||tile.occupiedBy||!tile.owner||!tile.currentOwner||!tile.controller) return null;
    var refs=[tile.owner,tile.currentOwner,tile.controller,tile.factionId,tile.ownerFactionId,
      tile.controllerFactionId,tile.sovereignFactionId];
    if (!refs.every(function(v){return v==null||v===''||v===f.id||v===f.name;})) return null;
    var api=Referee.Territory;
    if (!api||typeof api.conflictingMapAlias!=='function'||api.conflictingMapAlias(tile,world(),map,f)) return null;
    var aliases=[tile.ownerKey,tile.currentOwnerKey,tile.controllerKey,tile.stableFactionId,
      tile.stableOwnerKey,tile.factionName,tile.ownerName];
    var valid=[f.id,f.name,f.key];
    if (tile.initialOwner===f.id||tile.initialOwner===f.name) valid.push(tile.initialOwnerKey);
    if (aliases.some(function(v){return v!=null&&v!==''&&valid.indexOf(v)<0;})) return null;
    return {refs:refs,aliases:aliases};
  }
  function placeOwnership(d,f) {
    if (!d||!f||d.occupiedBy||!f.id||!f.name||find('fac',f.id).it!==f||find('fac',f.name).it!==f||
        f.extinct||f._extinct||f.dissolved||f.destroyed||f.status==='extinct'||f.status==='dissolved') return null;
    if (!onePath(d)||[d.children,d.divisions,d.subRegions,d.subdivisions,d.subs].some(function(a){return a!=null&&(!Array.isArray(a)||a.length);})) return null;
    var refs=[d.owner,d.currentOwner,d.controller,d.factionId,d.ownerFactionId,d.controllerFactionId,d.sovereignFactionId];
    var acct=d.mapAccounting, map=world().mapData, aliases=[], regionId=d.mapRegionId;
    if (acct||regionId||map&&map.runtimeContract&&map.runtimeContract.ownershipMutable) {
      if (!map||!Array.isArray(map.regions)) return null;
      if (acct) {
        if (acct.schema!=='source-partition-v1'||map.sourceBudgetModel!==acct.schema||!acct.logicalRegionId||
            (regionId&&regionId!==acct.logicalRegionId)||acct.sourceAccountId!==d.id) return null;
        regionId=acct.logicalRegionId;
      } else if (!regionId||map.sourceBudgetModel==='source-partition-v1') return null;
      var cells=map.regions.filter(function(r){return r&&r.id===regionId;}), tile=cells[0];
      if (cells.length!==1) return null;
      if (acct) {
        if (!Array.isArray(tile.accountingLeafIds)||tile.accountingLeafIds.filter(function(id){return id===d.id;}).length!==1) return null;
      } else {
        // 晚唐无源分表：只凭行政叶与地图格互指的一对一编号，不按名称猜辖地。
        if (tile.adminBinding!==d.id||map.regions.some(function(r){return r&&r!==tile&&r.adminBinding===d.id;})||
            places().some(function(n){return n!==d&&n.mapRegionId===regionId;})) return null;
      }
      var current=mapAuthority(tile,map,f);
      if (!current) return null;
      refs=refs.concat(current.refs);
      aliases=current.aliases;
    }
    if (!refs.every(function(v){return v==null||v===''||v===f.id||v===f.name;})) return null;
    return refs.concat([regionId,acct&&acct.schema],aliases);
  }

  // 写口自带的「先看后写」类别（官位、官职、库账）：fn(认的字, kit) 回 { key, text, fact? }，认不出回 null
  function defineThing(kind, fn) {
    if (!/^[A-Za-z]+$/.test(str(kind)) || typeof fn !== 'function' || THINGS[kind]) throw new Error('先看后写的类别登记不对或重了：' + str(kind));
    THINGS[kind] = fn;
  }

  function setMessageSink(fn) { messageSink = typeof fn === 'function' ? fn : null; }

  Referee.Writes = { defineThing: defineThing, playerFac: playerFac, placeOwner:function(d){return placeOf(d).fac;}, placeLookup:placeLookup, localLedgerOwner:localLedgerOwner, placeOwnership:placeOwnership, mapAuthority:mapAuthority, regionStatusTarget: regionStatusTarget, goalNumbers: goalNumbers, affinityPair: affinityPair, define: define, create: create, kinds: kinds, allKinds: allKinds, setMessageSink: setMessageSink, now: now, show: show, find: find, missText: missText, degree: degreeOf, DEGREES: Object.keys(DEGREE),
    ARMY_STATS: ARMY_STATS.map(function(st) { return st.label; }), PERSON_STATS: PERSON_STATS.map(function(st) { return st.label; }) };
})(typeof window !== 'undefined' ? window : globalThis);
