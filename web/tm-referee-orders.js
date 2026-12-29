// tm-referee-orders.js — 裁判：玩家的令怎么立案（推演两分·推2b 案单）
//
// 规划稿 3.5：玩家的令每道一件、必办；碰同一样东西又说反话的并成一件、标撞车；引擎攒的事不挤占案单。
//   split   一栏里写了几道令，拆成几道。拿不准是不是另起一道的，跟着前一道走：拆碎了一道令比两道并着判更坏。
//   rows    玩家的令立案：诏令各栏、批了的奏疏，各道一件，附上谁在路上、游戏已经替他办了什么。
//   clash   两道令说反话：一个要用一个要罢，一个加一个减，同一个座位给两个人，一家又和又打。只认写得明白的；
//           钱不够几道令一起花的不并案，写在各件里提醒。
//   desk    案头攒着的（待议的题目、玩家没批的奏疏）各归一件；他没拿主意的，不替他拿。
//   settle  收工后把着落写回诏令簿，玩家看得见办到哪了，办结的下回不再冒出来。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clip(v, n) { v = str(v).replace(/\s+/g, ' '); return v.length > n ? v.slice(0, n) + '…' : v; }
  function uniq(list) { return list.filter(function(x, i) { return x && list.indexOf(x) === i; }); }
  function turnOf(g) { return Number(g && g.turn) || 1; }

  var LABEL = { political: '政令', military: '军令', diplomatic: '外交', economic: '经济', other: '其他', decree: '诏书' };
  function label(key) { return LABEL[key] || (/^[\x00-\x7f]+$/.test(str(key)) ? '诏令' : str(key)); }

  // ─── 一栏里有几道令 ───
  var DO = '着|命|令|敕|谕|诏|召|罢|免|黜|革|褫|起用|起复|任|擢|升|拜|授|调|遣|差|派|发|拨|赐|赏|犒|赈|蠲|赦|释|减|加|增|停|禁|开|设|置|立|裁|撤|废|改|铸|行|推|募|招|征|练|修|筑|造|建|查|究|核|逮|拿|诛|斩|杀|处|抄|籍|封|册|追|赠|恤|抚|剿|讨|伐|攻|守|迁|移|准|许|严|整|清|编|丈|均|定|颁|举|荐|贬|谪|流放|运|输|买|借|议和|求和|宣战|互市|通|绝|收|释放|安置|巡|督|协|援';
  var STARTS = new RegExp('^(?:又|再|另外|另|复|即|速|立即|立刻|即刻|马上|随后|然后|同时|并)?(?:' + DO + '|让|叫|把|将|给|请)');
  var SUBJECT = new RegExp('^[^，,。；;]{0,8}(?:部|院|司|府|寺|监|军|营|抚|督|总兵|尚书|侍郎|各边|各省|各地|有司|诸臣)(?:即|着|速|立即)?(?:' + DO + ')');
  var HAS = new RegExp('(?:' + DO + ')');
  var CEREMONY = /奉天承运|皇帝[诏制敕][曰：:]?|[诏制敕谕][曰：:]/g;
  var GOES_ON = /^(?:其(?!余)|所|毋|勿|务|仍|如|若|倘|违|敢|庶|俟|待|事毕|事竣|事成|钦此|钦哉|限|不得|不许|不可|不准|切勿|并(?!州)|且|而|则|故|盖|此|该|彼|之|及|以(?:便|免|期|示|安|资|备|观|防|昭|彰|正|儆|利|济|充|补|代)|布告|咸使|特谕|特此|故谕|届时|到任|沿途)/;
  var REFERS = /^(?:以|用|即|随|同|前|所)|(?:补|代|替|充|抵|佐|辅|属|隶|付|予|给)(?:之|其)|之$|随行|同往|前往|前去/;
  var SUMMARY_HEAD = /(?:如下|如左|数事|诸事|各条|各事|列后)[：:]?$/;
  var MARK_BODY = '第?[一二三四五六七八九十]{1,3}[、.．]|[（(][一二三四五六七八九十\\d]{1,3}[）)]|\\d{1,2}\\s*(?:[、．)）]|\\.(?!\\d))|[①-⑳]', MARK = new RegExp('^\\s*(?:' + MARK_BODY + '|[-·•*]\\s)\\s*');

  function claimsOf(g, text) {
    var C = Referee.Claims;
    return !!C && (C.personnel(g, text, 'order').length || C.spending(text, 'order').length || C.changes(g, text).length) > 0;
  }
  function openQuote(s) {
    return ['「」', '『』', '“”', '（）'].some(function(p) { return s.split(p[0]).length > s.split(p[1]).length; });
  }
  // 「韩爌为内阁首辅」：没有动词，也是令
  function posted(g, c) {
    return arr(g && g.chars).some(function(ch) { var n = str(ch && ch.name), i = n.length >= 2 ? c.indexOf(n) : -1; return i >= 0 && i <= 8 && /^(?:为|任|出任|兼|掌|署|总督|总理|巡抚|提督)/.test(c.slice(i + n.length)); });
  }
  // 这段话里有没有一件要办的事
  function asks(g, text) {
    text = text.replace(CEREMONY, '');
    return text.split(/[，,。；;：:！!？?\n]+/).some(function(c) { c = c.replace(MARK, '').trim(); return STARTS.test(c) || SUBJECT.test(c) || posted(g, c); }) || claimsOf(g, text);
  }
  function split(g, text) {
    text = str(text);
    var re = new RegExp('[\\n\\r]+|[；;]|[。！!？?]+|，|,(?!\\d{3})|(?<=[\\s：:])(?=' + MARK_BODY + ')', 'g'), pieces = [], sep = 'line', at = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > at) pieces.push({ at: at, end: m.index, sep: sep });
      sep = !m[0] ? 'mark' : /[\n\r]/.test(m[0]) ? 'line' : /[；;]/.test(m[0]) ? 'semi' : /[，,]/.test(m[0]) ? 'comma' : 'stop';
      at = m.index + m[0].length;
      if (!m[0]) re.lastIndex++;
    }
    pieces.push({ at: at, end: text.length, sep: sep });
    var cuts = [], from = 0, lead = -1, listing = false;
    pieces.forEach(function(p, i) {
      var raw = text.slice(p.at, p.end), mark = MARK.test(raw), one = raw.replace(MARK, '').trim(), cur = text.slice(from, p.at);
      if (!one || p.at === from) return;
      function cut(where) { cuts.push(where); from = where; lead = -1; listing = false; }
      if (SUMMARY_HEAD.test(cur.trim()) && cur.length < 40) return cut(p.at);   // 「今颁诸事如下：」不是一道令
      if (openQuote(cur) || GOES_ON.test(one)) { if (p.sep !== 'comma') lead = -1; return; }
      if (/[：:]\s*$/.test(cur) && asks(g, cur)) listing = true;                              // 「整顿京营：一、……；二、……」是一道令的几条
      if (listing && p.sep !== 'line' && p.sep !== 'stop') return;
      if (listing && mark) return;
      var whole = one, fresh;                                                   // 句号后头看整句：「某某罪恶昭彰，着革去……」
      for (var j = i + 1; j < pieces.length && pieces[j].sep === 'comma'; j++) whole = text.slice(p.at, pieces[j].end);
      if (p.sep === 'comma') fresh = STARTS.test(one) && !REFERS.test(one) && claimsOf(g, one) && claimsOf(g, cur);
      else fresh = p.sep === 'stop' ? asks(g, whole) : HAS.test(whole);
      if (fresh) { if (asks(g, cur) || (p.sep !== 'stop' && p.sep !== 'comma' && HAS.test(cur.replace(CEREMONY, '')))) cut(lead >= 0 ? lead : p.at); else lead = -1; } // 前头光是说理的，归这道令
      else if (p.sep !== 'comma' && lead < 0) lead = p.at;            // 说理的话，跟着下面那道令走
    });
    return [0].concat(cuts).map(function(a, i, all) {
      return text.slice(a, i + 1 < all.length ? all[i + 1] : text.length).trim().replace(MARK, '').replace(/^[\s，,；;。]+|[\s，,；;]+$/g, '');
    }).filter(function(t) { return t && !(SUMMARY_HEAD.test(t) && t.length < 40); });
  }

  // ─── 文字里点到了谁 ───
  function shortPlace(n) { var s = n.replace(/(?:等处)?(?:承宣)?(?:布政使司|都指挥使司|宣慰司|节度使?|行省|行中书省|直隶州|[省府州路道县镇卫郡])$/, ''); return s.length >= 2 ? s : n; }
  // 名册：{ name → key }；重名的不收，长名字在前
  function roll(g) {
    var rows = [], count = Object.create(null);
    function add(name, key, kind) { name = str(name); if (name.length < 2 || !str(key)) return; rows.push({ name: name, key: kind + ':' + str(key), kind: kind }); count[kind + name] = (count[kind + name] || 0) + 1; }
    arr(g.chars).forEach(function(c) { if (c) add(c.name, c.id || c.name, 'char'); });
    arr(g.facs).forEach(function(f) { if (f) add(f.name, f.id || f.name, 'fac'); });
    arr(g.armies).forEach(function(a) { if (a && a.destroyed !== true) add(a.name, a.id || a.name, 'army'); });
    if (Referee.Paths) Referee.Paths.places(g).forEach(function(p) { var n = p.node; if (n && n.name) { add(n.name, n.id || n.name, 'place'); if (shortPlace(str(n.name)) !== str(n.name)) add(shortPlace(str(n.name)), n.id || n.name, 'place'); } });
    return rows.filter(function(r) { return r.kind === 'place' || count[r.kind + r.name] === 1; }).sort(function(a, b) { return b.name.length - a.name.length; });
  }
  function mentions(names, text) {
    var left = str(text), out = [];
    names.forEach(function(r) { if (left.indexOf(r.name) >= 0) { if (out.indexOf(r) < 0) out.push(r); left = left.split(r.name).join('　'); } });
    return out;
  }
  function keysOf(hits) { return uniq(hits.map(function(h) { return h.key; })); }

  // ─── 两道令说反话 ───
  var UP = '加|增|开|设|募|招|征|添|兴|修|建|造|筑|营|行|铸|发|复|立|颁|许|准|通|练|扩|起|置', DOWN = '不得|不许|不准|毋得|毋|勿|严禁|减|免|停|罢|蠲|豁|裁|汰|禁|革|废|撤|止|闭|除|毁|散|缓|绝|省';
  var WAYS = new RegExp('(' + DOWN + '|' + UP + ')(?:去|除|免|止|征|派|募|设|办|收|行|造|建|罢|汰|撤|革)?([^，,。；;：:]{1,12})');
  var DULL = /[零〇一二两三四五六七八九十百千万亿\d.%]+(?:两|石|贯|匹|人|名|口|成|分|厘|毫|年|月|日)?|一切|各地|各处|各省|天下|全国|百姓|官员|朝廷|衙门|之|的|了|于|以|为|其|所|等/g;
  var GOOD = /起用|起复|召还|召回|复官|擢|升任|升为|任命|拜|加官|封|赏|赐(?!死)|赦|释|昭雪|平反|留任/, BAD = /斩|诛|杀|赐死|处死|正法|下狱|诏狱|逮|拿问|锁拿|革职|黜|流放|充军|戍|抄家|削籍|罢|免职|免去/;
  var PEACE = /议和|求和|媾和|罢兵|息兵|停战|讲和|通好|互市|结盟/, WAR = /宣战|征讨|讨伐|挞伐|进剿|兴师|出兵|攻打|北伐|东征|西征|南征/;

  function shared(a, b) {
    for (var n = Math.min(a.length, b.length, 8); n >= 2; n--) for (var i = 0; i + n <= a.length; i++) { var s = a.slice(i, i + n); if (/^[\u4e00-\u9fff]+$/.test(s) && b.indexOf(s) >= 0) return s; }
    return '';
  }
  function ways(text, hits) {
    return str(text).split(/[，,。；;！!？?\n]+/).map(function(line) {
      var m = WAYS.exec(line), what = m ? m[2] : '';
      if (!what) return null;
      hits.forEach(function(h) { what = what.split(h.name).join(''); });
      what = what.replace(DULL, '').replace(/兵士|士卒|兵马|军士|兵丁|兵勇|兵(?!部|备|仗)/g, '兵额');
      return what.length >= 2 ? { up: new RegExp('^(?:' + UP + ')$').test(m[1]), what: what } : null;
    }).filter(Boolean);
  }
  function near(text, name) { return str(text).split(/[，,。；;！!？?\n]+/).filter(function(l) { return l.indexOf(name) >= 0; }).map(function(l) { var i = l.indexOf(name); return l.slice(Math.max(0, i - 6), i + name.length + 8); }).join('；'); }
  function onlySeat(g, post) {
    var rows = Referee.Office && Referee.Office.sizeOf ? Referee.Office.sizeOf(g, post) : 0;
    return !rows || rows === 1;
  }
  /** 先后两段令 a、b 顶不顶：顶的话回一句在哪儿顶 */
  function against(g, a, b) {
    var C = Referee.Claims, pa = C.personnel(g, a.text, 'order'), pb = C.personnel(g, b.text, 'order'), why = [];
    var both = a.hits.filter(function(h) { return b.hits.indexOf(h) >= 0; });
    both.filter(function(h) { return h.kind === 'char'; }).forEach(function(h) {
      var na = near(a.text, h.name), nb = near(b.text, h.name), ga = GOOD.test(na), gb = GOOD.test(nb), ba = BAD.test(na), bb = BAD.test(nb);
      function put(list) { return list.filter(function(p) { return p.kind === '任' && str(p.ch.name) === h.name; })[0]; }
      // 先罢了旧职、再授新职，是改任，不是顶着
      if ((ga || put(pa)) && !ba && bb && !gb) why.push(h.name + '：一道要用（要赏），一道要罢（要办）');
      else if (ba && !ga && (gb || put(pb)) && !bb && !/^(?:.*)(?:罢|免)/.test(na)) why.push(h.name + '：一道要办，一道要用（要赦）');
      else if (put(pa) && put(pb) && put(pa).post !== put(pb).post && !/兼/.test(na + nb)) why.push(h.name + '：一道派作' + put(pa).post + '，一道派作' + put(pb).post);
    });
    pa.forEach(function(x) { pb.forEach(function(y) {
      if (x.kind === '任' && y.kind === '任' && x.ch !== y.ch && str(x.post) === str(y.post) && str(x.dept) === str(y.dept) && onlySeat(g, x.post)) why.push(str(x.post) + '：一道给' + str(x.ch.name) + '，一道给' + str(y.ch.name));
    }); });
    var hereA = a.hits.filter(function(h) { return h.kind === 'place'; }), hereB = b.hits.filter(function(h) { return h.kind === 'place'; });
    var apart = hereA.length && hereB.length && !hereA.some(function(h) { return hereB.some(function(k) { return k.key === h.key; }); });
    if (!apart) ways(a.text, a.hits).forEach(function(x) { ways(b.text, b.hits).forEach(function(y) {
      var same = x.up !== y.up ? shared(x.what, y.what) : '';
      if (same) why.push(same + '：一道要' + (x.up ? '加（要办）' : '减（要停）') + '，一道要' + (y.up ? '加（要办）' : '减（要停）'));
    }); });
    both.filter(function(h) { return h.kind === 'fac'; }).forEach(function(h) {
      if ((PEACE.test(a.text) && WAR.test(b.text)) || (WAR.test(a.text) && PEACE.test(b.text))) why.push(h.name + '：一道要和，一道要打');
    });
    return uniq(why);
  }
  /** 案单各行里带令的，两两比；顶着的记上同一把键，并案时自然并到一起 */
  function clash(g, rows) {
    if (!Referee.Claims) return rows;
    var names = roll(g), list = rows.filter(function(r) { return arr(r.orders).length && r.known; }).map(function(r) { var t = arr(r.orders).join('；'); return { row: r, text: t, hits: mentions(names, t) }; });
    list.forEach(function(a, i) {
      list.slice(i + 1).forEach(function(b) {
        var first = a.row.isOrder && !b.row.isOrder ? b : a, then = first === a ? b : a, why = against(g, first, then);
        if (!why.length) return;
        var key = 'clash:' + i + '-' + list.indexOf(b), old = !first.row.isOrder;
        [first.row, then.row].forEach(function(r) { r.keys.push(key); r.collision = true; });
        then.row.materials.push('【两道令顶着】「' + clip(first.text, 40) + '」和「' + clip(then.text, 40) + '」：' + why.join('；') + '。' +
          (old ? '前一道是上回没办完的，照这回的新令办，旧令就此停下。' : '写得更细、更像他本意的那道为准。') +
          '其实两不相妨的（一人兼两职、一处加一处减），两样都办。没照办的那一头，回奏里说明缘故，result 写部分落实。');
      });
    });
    return rows;
  }
  // 几道令合起来要的钱，库里够不够
  function purse(g, rows) {
    var want = { money: 0, grain: 0, cloth: 0 }, list = [];
    if (!Referee.Claims) return;
    rows.forEach(function(r) { var s = Referee.Claims.spending(arr(r.orders).join('；'), 'order'); if (s.length) { list.push(r); s.forEach(function(x) { want[x.resource] += x.amount; }); } });
    if (list.length < 2) return;
    [['money', '银钱'], ['grain', '粮'], ['cloth', '布']].forEach(function(k) {
      var have = [g.guoku, g.neitang].reduce(function(n, box) { return n + Math.max(0, Number(box && box[k[0]]) || 0); }, 0);
      if (want[k[0]] > have) list.forEach(function(r) { r.materials.push('【钱粮不够】这回 ' + list.length + ' 道令一共要' + k[1] + ' ' + want[k[0]] + '，朝廷两处库里合计只有 ' + Math.round(have) + '。先给谁、给多少，由承办的人按轻重定，没给足的照实回奏。'); });
    });
  }

  // ─── 游戏已经照令动过的 ───
  var KIND = { currency: 'coin' };
  function done(g) { return TM.EdictOutcomes && TM.EdictOutcomes.engineDone ? TM.EdictOutcomes.engineDone(g) : { lines: [], kinds: [] }; }
  // 十几处同一样的（清丈·某府）并成一行
  function doneLines(g) {
    var rows = [], by = Object.create(null);
    arr(done(g).lines).forEach(function(l) {
      var cut = l.text.lastIndexOf('·'), head = cut > 0 && l.text.length - cut < 12 ? l.type + '·' + l.text.slice(0, cut) : '', k = head || l.type + '·' + l.text;
      if (!by[k]) rows.push(by[k] = { head: k, tails: [] });
      if (head) by[k].tails.push(l.text.slice(cut + 1));
    });
    if (arr(done(g).kinds).indexOf('military') >= 0) rows.push({ head: '兵籍·只在户口册上记了应募的人数：没有添到哪支军里，也没有支银，军队和银两还得你落', tails: [] });
    return rows.map(function(r) { return r.head + (r.tails.length ? (r.tails.length > 1 ? '：' + r.tails.slice(0, 8).join('、') + (r.tails.length > 8 ? '……共 ' + r.tails.length + ' 处' : '') : '·' + r.tails[0]) : ''); });
  }
  function doneNote(g) {
    var rows = doneLines(g);
    return rows.length ? '【开卷以前，游戏已经照这些令动过的账】都落了，别照着再落一遍；办得对不对、够不够数、各处什么反应，仍由你判，差的补差的：\n' + rows.map(function(l) { return '· ' + l; }).join('\n') : '';
  }
  // 令核用：这道令里的哪一类、哪几样，游戏已经办了
  function did(g, kind, order) {
    var d = done(g);
    if (arr(d.kinds).some(function(k) { return KIND[k] === kind; })) return true;
    return kind === 'tax' && arr(d.lines).some(function(l) { return l.type === '诏令落效' && /加派/.test(l.text); }) && /加派|加征|增征/.test(str(order));
  }
  function sent(g, order) {
    return arr(done(g).paid).filter(function(p) { return /赈/.test(str(order)) && shared(shortPlace(p.to), str(order)); }).reduce(function(n, p) { return n + p.amount; }, 0);
  }
  function doneFor(g, text) {
    return doneLines(g).filter(function(l) { return !/阶层向背|兵籍·/.test(l) && shared(l.replace(/诏令落效|户部|已行/g, ''), str(text)); });
  }

  // ─── 立案 ───
  function onTheWay(g, t, text) {
    var ids = arr(t && t._letterIds).concat(arr(t && t._noticeLetterIds));
    return arr(g.letters).filter(function(l) { return l && ids.indexOf(l.id) >= 0 && text.indexOf(str(l.to)) >= 0 && l.status === 'traveling'; }).map(function(l) {
      return '【还在路上】给' + str(l.to) + '（' + str(l.toLocation) + '）的' + (arr(t._noticeLetterIds).indexOf(l.id) >= 0 ? '告身，任免本身不等它' : '旨意') + '已交驿，第 ' + Math.ceil(Number(l._deliveryDay) || 0) + ' 日才到；到以前他不知道，也办不了';
    });
  }
  // 颁诏时附的原意（选了哪一件、数目多少）：诏文可以写得花，数照附的办
  function intended(g, t) {
    var e = t && arr(g.edicts).filter(function(x) { return x && x.id === t.id; })[0], a = e && TM.EdictConfirmedIntent && TM.EdictConfirmedIntent.read(g, e);
    if (!a) return [];
    var say = { quota: '每科取士 ' + a.from + ' 人改为 ' + a.to + ' 人（edit set keju.quotaPerExam）', repeal: '废止国策「' + a.name + '」（edit remove customPolicies.' + a.name + '）',
      enact: '立国策「' + a.name + '」：已入国策册，办得怎样、各处什么反应由你判', dispatch: '发' + a.name + '（在' + a.location + '）核查乡学账册，旨到才办得了' }[a.kind];
    return say ? ['【颁诏时附的原意，照这个办】' + say] : [];
  }
  /** 玩家这回的令，一道一行。taken：留案占着的键，免得新令和上回的旧令因为同一栏就并到一起 */
  function rows(g, edicts, opts) {
    var out = [], seen = Object.create(null), taken = arr(opts && opts.taken), turn = turnOf(g);
    Object.keys(edicts && typeof edicts === 'object' ? edicts : {}).forEach(function(cat) {
      var whole = str(edicts[cat]);
      if (!whole) return;
      var t = arr(g && g._edictTracker).filter(function(e) { return e && (e.turn === turn || e.lastSubmittedTurn === turn) && str(e.content) && whole.indexOf(str(e.content)) >= 0; });
      split(g, whole).forEach(function(text, i, all) {
        var flat = text.replace(/[\s，,。；;]/g, ''), key = 'order:' + cat + (i ? '#' + (i + 1) : '');
        if (seen[flat]) return;                                              // 同一道令写在两栏里，只立一件
        seen[flat] = true;
        if (taken.indexOf(key) >= 0) key += '@' + turn;
        var mine = t.filter(function(e) { return str(e.content).indexOf(text) >= 0 || text.indexOf(str(e.content)) >= 0; })[0] || t[0], title = label(cat) + '：' + clip(text, 36);
        out.push({ kind: 'order', from: '令', known: true, priority: true, isOrder: true, score: 1000 - out.length / 100,
          title: title, publicTitle: title, publicBasis: { kind: 'order', ref: key, label: '玩家令旨' },
          note: '玩家本期所下之令，必办。', keys: [key], orders: [text], edicts: mine ? [str(mine.id)] : [],
          materials: ['【诏令原文·' + label(cat) + '】' + text + (all.length > 1 ? '（这一栏里共 ' + all.length + ' 道令，各立一件，这是第 ' + (i + 1) + ' 道）' : '')].concat(mine ? intended(g, mine).concat(onTheWay(g, mine, text)) : []) });
      });
    });
    replies(g).forEach(function(r) { out.push(r); });
    return out;
  }
  // 这回批了的奏疏：准的、批示的、批转的各立一件；驳回的、发廷议的、留中的归一件，看各人怎么接
  var RULED = { approved: '准奏', annotated: '批示', referred: '批转', rejected: '驳回', court_debate: '发廷议', pending_review: '留中' };
  function replies(g) {
    var turn = turnOf(g), now = arr(g && g._approvedMemorials).filter(function(a) { return a && a.turn === turn; }), out = [], rest = [];
    arr(g && g.memorials).forEach(function(m) {
      if (!m || !RULED[m.status] || m.secret) return;
      if (m.status !== 'pending_review' && !now.some(function(a) { return a.from === m.from && a.content === str(m.content); })) return;
      var name = str(m.from) + '《' + clip(m.title || m.topic || str(m.content), 20) + '》', said = str(m.reply), id = str(m.id || m._sid || m.title);
      if (/^(?:rejected|court_debate|pending_review)$/.test(m.status)) { rest.push({ id: id, text: RULED[m.status] + ' ' + name + (said ? '：' + clip(said, 80) : '') }); return; }
      var title = '批答·' + RULED[m.status] + '：' + name, key = 'order:memorial:' + id;
      out.push({ kind: 'order', from: '令', known: true, priority: true, isOrder: true, score: 970 - out.length / 100, title: title, publicTitle: title,
        publicBasis: { kind: 'order', ref: key, label: '玩家批答' }, note: '玩家批了这道奏疏，照批的办，必办。', keys: [key, 'memorial:' + id], orders: [said || '准' + name + '所奏'],
        materials: ['【奏疏】' + str(m.from) + '《' + str(m.title || m.topic) + '》' + clip(m.content || m.text, 900), '【批答】' + RULED[m.status] + (m._referredTo ? '给' + str(m._referredTo) : '') + (said ? '：' + said : '')]
          .concat(m._replyLetterSent ? ['【还在路上】批答已交驿，第 ' + str(m._replyDeliveryTurn) + ' 回合才到他手里'] : []) });
    });
    if (rest.length) {
      var t = '批答·驳回、发议、留中的奏疏（' + rest.length + ' 道）';
      out.push({ kind: 'order', from: '令', known: true, priority: true, isOrder: true, score: 940, title: t, publicTitle: t, publicBasis: { kind: 'order', ref: 'order:memorials', label: '玩家批答' },
        note: '玩家没有准这几道。看上疏的人怎么接，有动静的落账，没有就一句话结案。', keys: ['order:memorials'].concat(rest.map(function(r) { return 'memorial:' + r.id; })), orders: [], materials: rest.map(function(r) { return '· ' + r.text; }) });
    }
    return out;
  }

  // ─── 案头攒着的 ───
  // 待议的题目有些还带着内部的英文词条，译法用廷议那边现成的
  function zh(text) {
    text = str(text);
    if (!/[A-Za-z]{4}/.test(text)) return text;
    try {
      if (typeof global._ty3_classDemandForDisplay === 'function') text = global._ty3_classDemandForDisplay(text);
      if (typeof global._ty3_localizeCourtTopicText === 'function') text = global._ty3_localizeCourtTopicText(text);
    } catch (_e) { /* 译不了照原样 */ }
    return text;
  }
  function group(titles) {
    var out = [], by = Object.create(null);
    titles.forEach(function(t) {
      var s = zh(t).replace(/·?(?:请付廷议|两造不下)$/, ''), p = s.split('·');
      if (/^(?:党议|民情|清议)$/.test(p[0]) && p.length > 2) {
        var k = p[0] + '|' + p.slice(2).join('·');
        if (!by[k]) out.push(by[k] = { head: p[0] + '：' + p.slice(2).join('·'), who: [] });
        by[k].who.push(p[1]);
      } else if (!by[s]) out.push(by[s] = { head: s, who: [] });
    });
    return out.map(function(r) { return '· ' + r.head + (r.who.length ? '（' + r.who.join('、') + '）' : ''); });
  }
  /**
   * 引擎那边来的候选：玩家这回自己的令、没颁的草稿不再立；待议的题目、没批的奏疏各归一件；别的照旧一件一件来
   * @returns {{rest:object[], piles:object[]}}
   */
  function desk(g, cands, mine) {
    var topics = [], papers = [], turn = turnOf(g), ruled = Object.create(null), issues = cands.filter(function(c) { return c.origin && c.origin.source === 'currentIssue'; });
    arr(g && g.memorials).forEach(function(m) { if (m && RULED[m.status]) ruled[str(m.id)] = true; });
    var rest = cands.filter(function(c) {
      var from = str(c.origin && c.origin.source), hidden = c.visibility === 'hidden' || c.secret;
      if (from === 'edictDraft' || (from === 'evtLog' && /^账本信号·诏令/.test(str(c.kind)))) return false; // 后一样是游戏照令动账时自己记的话，令上头已经写了
      if (from === 'edictTracker') return !arr(mine).some(function(id) { return id === str(c.origin.ref); }) && !arr(g._edictTracker).some(function(t) { return t && str(t.id) === str(c.origin.ref) && (t.turn === turn || t.lastSubmittedTurn === turn); });
      if (c.must || hidden || c._mergedInto) return true;
      if (from === 'memorial') { if (!ruled[str(c.origin.ref)]) papers.push(c); return false; }
      if (from === 'tinyiTopic' && c.deskOnly) {
        var full = topicTitle(g, c), at = issues.filter(function(i) { return full.indexOf('御案时政·' + str(i.title).slice(0, 12)) === 0; })[0];
        if (at) arr(at.materials).push('这件已经有人请付廷议，还没开议'); else topics.push(c);
        return false;
      }
      return true;
    });
    function pile(list, title, note, lines) {
      return { title: title, note: note, keys: list.map(function(c) { return str(c.key); }), materials: [note].concat(lines), score: 60 };
    }
    var piles = [], TOPIC = '朝里提上来、玩家还没开议的。开不开议由他定，不替他议定；哪一道这一段闹出了动静（有人再上疏、串联、罢市、闹饷）就落账，没有就一句话结案。', PAPER = '搁在案头等玩家批的，不替他批。上疏的人等不及了、事情自己往前走了，才落账。';
    [[topics, TOPIC], [papers, PAPER]].forEach(function(x) { if (x[0].length === 1) { arr(x[0][0].materials).push(x[1]); rest.push(x[0][0]); } }); // 只有一道，不必归
    if (topics.length > 1) piles.push(pile(topics, '待议的题目（' + topics.length + ' 道）', TOPIC, group(topics.map(function(c) { return topicTitle(g, c); }))));
    if (papers.length > 1) piles.push(pile(papers, '玩家还没批的奏疏（' + papers.length + ' 道）', PAPER, papers.map(function(c) { return '· ' + zh(c.title) + '：' + clip(zh(c.summary), 70); })));
    return { rest: rest, piles: piles };
  }
  // 立案时标题截过，回原处拿整句的
  function topicTitle(g, c) {
    var ref = str(c.origin.ref), t = arr(g && g._pendingTinyiTopics).filter(function(x, i) { return x && (str(x.id) || 'idx' + i) === ref; })[0]; // 没编号的，立案时记的是第几条
    return str(t && (t.title || t.topic)) || str(c.title);
  }
  // 没办完的旧令（上几回下的，还开着）：也是令，结案照令核
  function oldOrder(g, c) {
    var t = arr(g && g._edictTracker).filter(function(x) { return x && str(x.id) === str(c.origin && c.origin.ref); })[0];
    return t ? { id: str(t.id), text: str(t.content), since: Number(t.turn) || 0, said: str(t.feedback) } : null;
  }

  /** 各件点到的人、方、军、地：调卷时把现值一并摆出来；别处还有一件说的是同一样东西的，写明，免得落两遍 */
  function link(g, list) {
    var names = roll(g), all = list.map(function(r) { return { row: r, hits: mentions(names, [r.title].concat(arr(r.orders)).join('；')) }; });
    all.forEach(function(a) {
      a.row.refs = keysOf(a.hits).slice(0, 6);
      if (!a.row.isOrder || !a.hits.length) return;
      var kin = all.filter(function(b) { return b !== a && b.row.known && !b.row.isOrder && !arr(a.row.keys).some(function(k) { return b.row.keys.indexOf(k) >= 0; }) && b.hits.some(function(h) { return h.kind !== 'fac' && a.hits.some(function(k) { return k.key === h.key; }); }); });
      if (kin.length) a.row.materials.push('【案单上说同一处的】' + kin.slice(0, 4).map(function(b) { return '「' + clip(b.row.title, 24) + '」'; }).join('、') + '。这边落了的账，那边别再落一遍。');
    });
  }

  // ─── 收工：着落写回诏令簿 ───
  /**
   * @param {object} g 世界
   * @param {object} asm 这次推演（docket、dossiers）
   * @param {function(object):string} [why] 留案的这件，给玩家看的缘由
   */
  function settle(g, asm, why) {
    var EO = TM.EdictOutcomes, by = Object.create(null);
    if (!EO || !EO.recordVerdict || !asm || !asm.docket) return 0;
    asm.docket.items().forEach(function(it) {
      var dos = asm.dossiers && asm.dossiers[it.id];
      arr(dos && dos.edicts).forEach(function(id) { (by[id] = by[id] || []).push(it); });
    });
    return Object.keys(by).filter(function(id) {
      var lasting = [], ends = [], until = '', parts = by[id].map(function(it) {
        var text = arr(it.orders).join('；') || str(it.publicTitle), said = str(it.report), dos = asm.dossiers[it.id] || {};
        var status = it.status === 'closed' ? (it.outcome === 'partial' ? 'partial' : 'completed') : it.status === 'failed' ? 'failed' : 'executing';
        if (!said) said = it.outcome === 'paper' ? '已议结，没有动账' : status === 'executing' ? (typeof why === 'function' && str(why(it))) || '还在办，尚无回奏' : { completed: '照令办了', partial: '只办成一部分', failed: '没有办成' }[status];
        // 规矩一类的令办完了仍作数，往后各回推演都要照它；拨一笔款、任一个人的，办完就了了
        if (status !== 'failed' && (dos.lasting === '常制' || dos.lasting === '有期' || (!dos.lasting && !oneOff(g, text)))) { lasting.push(text); if (dos.lasting === '有期') until = str(dos.until); }
        ends = ends.concat(arr(dos.ends));
        return { content: text, status: status, feedback: said + (arr(it.unmet).length ? '；没有落实的：' + arr(it.unmet).join('、') : ''), judged: !!dos.lasting };
      });
      function all(s) { return parts.every(function(p) { return p.status === s; }); }
      var status = parts.some(function(p) { return p.status === 'executing'; }) ? 'executing' : all('completed') ? 'completed' : all('failed') ? 'failed' : 'partial';
      return EO.recordVerdict(g, id, { status: status, feedback: parts.map(function(p) { return p.feedback.replace(/。$/, ''); }).join('。') + '。',
        progressPercent: Math.round(parts.reduce(function(n, p) { return n + ({ completed: 100, partial: 50 }[p.status] || 0); }, 0) / parts.length),
        efficacy: !lasting.length ? 'one_off' : until ? 'term' : parts.some(function(p) { return p.judged; }) ? 'standing' : '', until: until || null,
        digest: lasting.length && lasting.length < parts.length ? lasting.join('；').slice(0, 180) : '', revokes: ends,
        clauses: parts.length > 1 ? parts.map(function(p, i) { return { clauseId: String(i + 1), content: p.content, status: p.status, feedback: p.feedback }; }) : [] });
    }).length;
  }
  function oneOff(g, text) { var C = Referee.Claims; return !!C && (C.personnel(g, text, 'order').length || C.spending(text, 'order').length) > 0; }
  // 往回下的、还作数的令：常制、有期没到期的、还没判过的
  function standing(g) {
    var E = TM.EdictEfficacy;
    return E && E.promptSection ? str(E.promptSection(g, { excludeTurn: turnOf(g), maxChars: 3000 })) : '';
  }

  /** 结了的案子，别处那本账跟着记：面谕交办的回承办人那本（办成了只是自报，验收还在玩家手里），御案上的要务了了就撤下 */
  function settleDesk(g, asm) {
    var IO = TM.ImperialOrders, MG = TM.MemoryIssueGovernance, n = 0;
    if (!asm || !asm.docket) return 0;
    asm.docket.items().forEach(function(it) {
      var done = it.status === 'closed' && /^已办/.test(str(it.result)), part = it.status === 'closed' && (it.outcome === 'partial' || /^部分/.test(str(it.result))), failed = it.status === 'failed' || (it.status === 'closed' && /^未办/.test(str(it.result)));
      if (!done && !part && !failed) return;
      arr(asm.dossiers && asm.dossiers[it.id] && asm.dossiers[it.id].keys).forEach(function(key) {
        var m = /^(npcCommitment|currentIssue):(.+)$/.exec(str(key));
        if (m && m[1] === 'npcCommitment' && IO) {
          var c = IO.all(g).filter(function(x) { return str(x.c.id) === m[2]; })[0];
          if (!c) return;
          IO.updates(g, [{ id: m[2], status: done && !part ? 'completed' : part ? 'executing' : IO.deadlineInfo(g, c.c).due ? 'failed' : 'delayed', progressPercent: done && !part ? 100 : part ? 50 : undefined,
            feedback: str(it.report) || (done && !part ? '奉命办了' : part ? '办成了一部分' : '还没有办成') }]);
          if (done && !part) c.c.refereeRuled = Number(g.turn) || 0;
          n++;
        } else if (m && done) {
          var is = arr(g.currentIssues).filter(function(x) { return x && str(x.id) === m[2] && x.status === 'pending' && !arr(x.choices).length; })[0]; // 要玩家拿主意的，留给玩家
          if (!is) return;
          is.status = 'resolved'; is.resolvedTurn = g.turn; is.factStatus = 'resolved_advisory';
          if (typeof global.getTSText === 'function') is.resolvedDate = global.getTSText(g.turn);
          if (MG && MG.createIssueResolutionEdge) MG.createIssueResolutionEdge(g, is.id, null, g.turn);
          n++;
        }
      });
    });
    return n;
  }
  Referee.Orders = { settleDesk: settleDesk, LABEL: LABEL, label: label, split: split, rows: rows, clash: clash, purse: purse, desk: desk, oldOrder: oldOrder, link: link, zh: zh, doneNote: doneNote, did: did, sent: sent, doneFor: doneFor, standing: standing, settle: settle };
})(typeof window !== 'undefined' ? window : globalThis);
