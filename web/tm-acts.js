// tm-acts.js — 行动单：所有人做事用同一张单子（推演两分·演1，docs/guanben-roleplay-20260930/tuiyan-liangfen.md 4.1、4.3、4.5）
//
// 谁、做哪一种、对谁、说了写了什么、多少、明还是暗、因什么；代码填回执：当天做了什么（写了信、动了身、单子立了），造成的结果等裁判判，被拦下的缺什么。
// 哪一种怎么办，写在种类目录里（tm-act-kinds.js）；这里管单子本身：收、认重、分悬念、存、判完、给本人读回去。
//
// 规矩：
//   · 单子归做事的那个人，一人一份：不论这一回是谁在扮他，都从本人言行（TM.OwnRecord）里读得到自己做过什么、办成没有。
//   · 当天不动粮、不动钱、不动兵、不换人：一切结果归裁判在回合里落账，代码不判成不成。一张单子至多立一件，编号跟着单子走，判过一回就不再立。
//   · 同一张单子永远分得一样：只看种类和填法，不看当下的世界，不读字眼，不掷骰。
//   · 同一次调用的同一行再交一次，回原来的回执，不再办；内容换了的报冲突。认的是存档里的单子，读回旧档照样能重办。
//   · 不调模型。悬念不另存：记在回执里，TM.Matters 只读进案，裁判判完由 judged 记回来。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.Acts) return;

  // 〔初值〕已结的留 60 日；没人判的悬念 90 日后依例了结（旧推演没有裁判来判它）；总数封顶，封顶时先收已结的
  var LIMITS = { keepDays: 60, lapseDays: 90, rows: 600 };
  var SOURCES = ['令下', '会面', '众人', '天运', '撞车', '暗事', '自由'];
  var LAPSE = { 令下: '没有下文', 会面: '没有谈出什么结果', 众人: '众人照旧，没有起什么风波', 天运: '平平过去，没有出事', 撞车: '各办各的，没有撞上', 暗事: '没有人察觉', 自由: '没有下文' };

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function today(G) { return TM.SimTime && typeof TM.SimTime.now === 'function' ? Number(TM.SimTime.now(G)) || 0 : ((Number(G && G.turn) || 1) - 1) * 30; }

  function book(G) {
    if (!obj(G.acts) || !Array.isArray(G.acts.rows)) G.acts = { v: 1, seq: 0, rows: [] }; // arch-ok TM.Acts 是行动单这本账的主人
    return G.acts;
  }
  function find(G, id) { return arr(G && G.acts && G.acts.rows).filter(function (r) { return r && r.id === id; })[0] || null; }

  /** 认人：编号优先；只写了名字的，名册里正好一位才认 */
  function person(G, ref) {
    if (ref == null || !G) return null;
    var id = str(obj(ref) ? ref.id : ''), name = str(obj(ref) ? ref.name : ref), chars = arr(G.chars);
    if (id) return chars.filter(function (c) { return c && str(c.id) === id; })[0] || null;
    var hits = chars.filter(function (c) { return c && (str(c.name) === name || str(c.id) === name); });
    return hits.length === 1 ? hits[0] : null;
  }
  function tag(ch) { return { id: str(ch.id), name: str(ch.name) }; }

  function seatOf(G, ch) {
    var s = null;
    try { s = TM.Seat && TM.Seat.of ? TM.Seat.of(str(ch.id) || ch.name, G) : null; }
    catch (err) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(err, 'acts:seat'); }
    return s;
  }

  // ─── 收单 ───
  // 交上来的先填齐成一张单子；认不出人的、没有这一种的，当场说明白，不猜
  function fill(G, raw) {
    raw = raw || {};
    var who = person(G, raw.who);
    if (!who) return { error: '认不出是谁做的' };
    var kind = TM.ActKinds && TM.ActKinds.get(raw.kind);
    if (!kind) return { error: '没有「' + str(raw.kind) + '」这一种行动' };
    var lost = '';
    var to = arr(Array.isArray(raw.to) ? raw.to : raw.to == null ? [] : [raw.to]).map(function (t) {
      if (obj(t) && t.type && t.type !== 'char' && arr(G.chars).indexOf(t) < 0) return { type: str(t.type), id: str(t.id), name: str(t.name) };
      var ch = person(G, t);
      if (!ch) { lost = lost || str(obj(t) ? t.name || t.id : t); return null; }
      return Object.assign({ type: 'char' }, tag(ch));
    }).filter(Boolean);
    if (lost) return { error: '认不出「' + lost + '」是谁' };
    var withWhom = arr(raw.with).map(function (t) { var ch = person(G, t); return ch ? tag(ch) : (str(obj(t) ? t.name : t) ? { id: '', name: str(obj(t) ? t.name : t) } : null); }).filter(Boolean);
    var amounts = {};
    Object.keys(obj(raw.amounts) ? raw.amounts : {}).forEach(function (k) { var n = raw.amounts[k]; if (typeof n === 'number' && isFinite(n) && n > 0) amounts[k] = n; });
    var sheet = {
      id: '', who: tag(who), kind: str(raw.kind), sub: str(raw.sub), to: to, text: str(raw.text), amounts: amounts,
      secret: raw.secret === true, with: withWhom, day: today(G), turn: Number(G.turn) || 1, at: str(raw.at) || str(who.location),
      cause: str(raw.cause), by: str(raw.by)
    };
    // 意愿、说法、谎话分开记（4.5）：want 是「做」那一行原样，事后不改；text 是说出去的那句；有意骗人的写明 lie
    ['want', 'draft', 'fix', 'urgency', 'dare', 'on', 'verdict', 'agent', 'thorn', 'title'].forEach(function (k) { if (raw[k] != null && raw[k] !== '') sheet[k] = copy(raw[k]); });
    ['shichen', 'after'].forEach(function (k) { if (typeof raw[k] === 'number' && isFinite(raw[k])) sheet[k] = raw[k]; });
    if (obj(raw.args)) sheet.args = copy(raw.args);
    if (obj(raw.real)) sheet.real = copy(raw.real);
    if (Array.isArray(raw.said)) sheet.said = raw.said.map(function (s) { var ch = person(G, s && s.who); return ch && str(s.text) ? { id: str(ch.id), name: ch.name, text: str(s.text) } : null; }).filter(Boolean);
    if (Array.isArray(raw.keys)) sheet.keys = raw.keys.map(str).filter(Boolean);
    if (obj(raw.lie) && str(raw.lie.truth)) sheet.lie = { truth: str(raw.lie.truth), to: str(raw.lie.to), claim: str(raw.lie.claim) };
    // 数目空着的不算「动」，整条改按「自由」（4.3 第三条）
    if (sheet.kind === '动' && !TM.ActKinds.counted(sheet)) { sheet.kind = '自由'; sheet.asked = '动'; }
    return { sheet: sheet, who: who };
  }

  // 内容一样不一样，只看交上来的那几格；哪天办的、什么席位、回执都不算
  function sign(sheet) {
    var o = {};
    ['who', 'kind', 'sub', 'to', 'text', 'amounts', 'real', 'secret', 'with', 'want', 'on', 'verdict', 'after', 'dare', 'agent', 'thorn', 'title', 'said', 'args', 'keys', 'lie', 'cause'].forEach(function (k) { if (sheet[k] != null) o[k] = sheet[k]; });
    return JSON.stringify(o);
  }

  /** 哪些留给裁判：只看单子上写的，同一张永远分得一样 */
  function split(sheet) {
    var kind = TM.ActKinds.get(sheet.kind);
    var out = kind ? arr(kind.leave(sheet)) : [];
    // 暗处的事有没有人察觉（4.3），和这件事一并判；本来不进案的，为这个立一件。暗的「书」归截获，暗的「文」「批」照它自己那一种
    if (sheet.secret && /^(见|行|动|自由)$/.test(sheet.kind) && !(sheet.kind === '动' && !out.length)) out = out.length ? out.map(function (s) { return Object.assign({}, s, { title: s.title + '，有没有人察觉' }); }) : [{ from: '暗事', title: TM.ActKinds.title(sheet) + '，有没有人察觉' }];
    return out.filter(function (s) { return s && SOURCES.indexOf(s.from) >= 0 && str(s.title); }).map(function (s, i) {
      var keys = arr(s.keys).concat(TM.ActKinds.touched(sheet)).filter(function (k, j, all) { return k && all.indexOf(k) === j; });
      return { id: '#' + (i + 1), from: s.from, title: str(s.title), keys: keys, urgent: s.urgent === true, lapse: str(s.lapse) || LAPSE[s.from], state: '待判' };
    });
  }

  function idFor(G, opts) {
    if (opts.call) return 'act:' + str(opts.call) + ':' + (Number(opts.line) || 0);
    var b = book(G);
    b.seq = (Number(b.seq) || 0) + 1;
    return 'act-' + today(G) + '-' + b.seq;
  }

  function keep(G, sheet) {
    tidy(G);
    book(G).rows.push(sheet); // arch-ok TM.Acts 登记行动单
    return copy(sheet.receipt);
  }

  /** 知道这件事的人：谁、怎么知道的、听谁说的、哪天起知道。寄出的信、递上的文书不在这里预先写：路上会丢，收没收到问那本账 */
  function knows(sheet, who, how, from, day) {
    if (!who || !str(who.name) || (str(who.id) && who.id === sheet.who.id)) return;
    sheet.knowers = arr(sheet.knowers);
    if (sheet.knowers.some(function (k) { return str(who.id) ? k.id === str(who.id) : k.name === str(who.name) && !k.id; })) return;
    sheet.knowers.push({ id: str(who.id), name: str(who.name), how: str(how), from: str(from), day: day == null ? sheet.day : day });
  }

  /**
   * 交一张行动单：谁能做 → 查什么 → 当天的事（写信、动身、立单子）→ 到谁手里 → 留给裁判 → 出什么消息，都写进回执。
   * opts.call、opts.line：演员的哪次调用、第几行，编号照它定；没有的（代码自己交的）照日序和序号。
   */
  function submit(G, raw, opts) {
    opts = opts || {};
    if (!G) return { ok: false, state: '没办', whyNot: '没有这局' };
    var got = fill(G, raw);
    if (got.error) return { ok: false, state: '没办', whyNot: got.error };
    var sheet = got.sheet, who = got.who, kind = TM.ActKinds.get(sheet.kind), sig = sign(sheet);
    if (opts.call) {
      var prior = find(G, idFor(G, opts));
      if (prior) return prior.sig === sig ? Object.assign(copy(prior.receipt), { duplicate: true })
        : { ok: false, state: '没办', id: prior.id, whyNot: '这一行先前交的不是这个内容，不改写已经办了的' };
    }
    sheet.id = idFor(G, opts);
    sheet.sig = sig;
    var seat = seatOf(G, who), office = seat && seat.offices && seat.offices[0];
    sheet.seat = { office: str((office && office.title) || who.officialTitle || who.title), place: str(who.location), faction: str((seat && seat.faction && seat.faction.name) || who.faction) };
    sheet.knowers = [];
    var receipt = sheet.receipt = { ok: false, id: sheet.id, state: '没办', did: [], arrivals: [], suspense: [], news: [] };

    var may = kind.who(G, sheet, { ch: who, seat: seat }) || { ok: true };
    if (!may.ok) { receipt.whyNot = str(may.why); return keep(G, sheet); }
    // 越权不拦，标出来：旁人听不听、照规矩怎么算，裁判一起判（总纲 3.6）
    if (may.over) receipt.over = str(may.over);
    var chk = kind.check(G, sheet, { ch: who, seat: seat }) || { ok: true };
    if (!chk.ok) { receipt.whyNot = str(chk.why); return keep(G, sheet); }

    var done = kind.act(G, sheet, { ch: who, seat: seat, got: chk.got }) || {};
    if (!done.ok) { receipt.whyNot = str(done.why) || '没办成'; receipt.did = arr(done.did); return keep(G, sheet); }
    receipt.ok = true;
    receipt.state = '立了';
    receipt.did = arr(done.did);
    receipt.arrivals = arr(done.arrivals);
    if (done.give) receipt.give = done.give;
    if (typeof done.wake === 'number') receipt.wake = done.wake;
    receipt.suspense = split(sheet);
    // open：结果一样没落，等裁判。旧档里没有这个记号的「动」是当场办过了的，不再办第二遍
    if (receipt.suspense.length) { receipt.open = true; receipt.facts = kind.facts ? arr(kind.facts(G, sheet, { ch: who, seat: seat })).map(str).filter(Boolean) : []; }
    receipt.news = sheet.secret ? [] : arr(kind.news(sheet));
    sheet.with.forEach(function (w) { knows(sheet, w, '同谋共知'); });
    if (receipt.give) knows(sheet, sheet.to[0], '送到他手里');
    arr(sheet.said).forEach(function (s) { knows(sheet, s, '当面'); });
    if (sheet.kind === '见') sheet.to.forEach(function (t) { if (t.type === 'char') knows(sheet, t, '当面'); });
    return keep(G, sheet);
  }

  /**
   * 玩家照旧路办完的，补记一张单子（4.4）：这里不再办一遍。
   * opts.did 旧路办成了什么（带出处）；opts.told 当场就知道了的人；opts.filed 说明它的悬念旧路已经管着（诏书有诏令追踪），不再另立。
   */
  function note(G, raw, opts) {
    opts = opts || {};
    if (!G) return null;
    var got = fill(G, raw);
    if (got.error) return null;
    var sheet = got.sheet, sig = sign(sheet);
    if (opts.call) {
      var prior = find(G, idFor(G, opts));
      if (prior) return copy(prior.receipt);
    }
    sheet.id = idFor(G, opts);
    sheet.sig = sig;
    sheet.by = sheet.by || '玩家';
    sheet.seat = { office: str(got.who.officialTitle || got.who.title), place: str(got.who.location), faction: str(got.who.faction) };
    sheet.knowers = [];
    var left = split(sheet);
    if (opts.filed) left.forEach(function (s) { s.state = '旧路管着'; s.filed = str(opts.filed); });
    sheet.receipt = { ok: true, id: sheet.id, state: '办了', did: arr(opts.did), arrivals: arr(opts.arrivals), suspense: left, news: [] };
    sheet.to.forEach(function (t) { if (t.type === 'char' && sheet.kind === '见') knows(sheet, t, '当面'); });
    arr(opts.told).forEach(function (ch) { if (ch) knows(sheet, tag(ch), '当面'); });
    return keep(G, sheet);
  }

  /** 玩家刚照旧路办完一件，补记一张。记不下来只留个错，不连累玩家已经办成的事 */
  function byPlayer(G, raw, opts) {
    try {
      var me = TM.Player && typeof TM.Player.getCharacter === 'function' ? TM.Player.getCharacter(G) : null;
      return me ? note(G, Object.assign({ who: tag(me), by: '玩家' }, raw), opts) : null;
    } catch (err) {
      if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(err, 'acts:player');
      return null;
    }
  }

  /** 玩家移防已经成行的，补记一张「动·发兵」：数目是写明了的，遇敌打成怎样进案 */
  function marched(G, army, to, order) {
    return byPlayer(G, { kind: '动', sub: '发兵', to: [{ type: 'place', name: to }], amounts: { soldiers: Number(army.soldiers != null ? army.soldiers : army.size) || 0 }, args: { army: str(army.id || army.name) } },
      { did: [{ what: army.name + '开拔', ref: 'march:' + str(order.id || army.id) }] });
  }

  /** 把一件事告诉另一个人：他从这天起知道，记着是听谁说的。心思不在单子的知情人里，告诉不出去 */
  function tell(G, id, how) {
    how = how || {};
    var row = find(G, id), to = person(G, how.to), from = person(G, how.from);
    if (!row || !to || !from) return { ok: false, whyNot: !row ? '没有这张单子' : '认不出人' };
    if (str(from.id) !== row.who.id && !TM.OwnRecord.of(G, from).some(function (e) { return e.ref === row.id || e.ref === refOf(row); })) return { ok: false, whyNot: from.name + '自己也不知道这件事' };
    knows(row, tag(to), str(how.how) || '听说', from.name, today(G));
    return { ok: true };
  }

  // ─── 悬念 ───
  function eachSuspense(G, fn) {
    arr(G && G.acts && G.acts.rows).forEach(function (row) {
      arr(row && row.receipt && row.receipt.suspense).forEach(function (s) { fn(s, row); });
    });
  }
  /** 还没判的悬念，连它出自哪张单子 */
  function pending(G) {
    var out = [];
    eachSuspense(G, function (s, row) { if (s.state === '待判') out.push({ key: row.id + s.id, suspense: s, act: row }); });
    return out;
  }
  // 撞车：当场办了的，和它同一段日子里碰的是同一样东西（13.6）。文书、库、兵、席位、物件才算东西；牵涉同一个人、同一处地方不叫撞车
  var THING = /^(doc|store|army|seat|item|work):/;
  function clash(G, item) {
    var mine = item.suspense.keys.filter(function (k) { return THING.test(k); });
    return arr(G && G.acts && G.acts.rows).filter(function (r) {
      return r && r.id !== item.act.id && r.receipt && r.receipt.ok && r.who.id !== item.act.who.id && Math.abs(r.day - item.act.day) <= 30 &&
        TM.ActKinds.touched(r).some(function (k) { return mine.indexOf(k) >= 0; });
    });
  }
  /** 裁判判完的记回来。rows：案单上的件（带 keys、status），结了的、未成的照记；留案的还挂着 */
  function judged(G, rows) {
    var n = 0;
    arr(rows).forEach(function (it) {
      if (!it || !/^(closed|failed)$/.test(str(it.status))) return;
      var keys = arr(it.keys).map(str);
      eachSuspense(G, function (s, row) {
        if (s.state !== '待判' || keys.indexOf('act:' + row.id + s.id) < 0) return;
        s.state = '判了';
        s.day = today(G);
        s.how = str(it.status === 'failed' ? it.reason : it.account).slice(0, 300);
        // 给本人看的那一句：裁判结案时专门写给他的（told）；没写才用写给人看的奏报、告示；都没写的只说成没成。经过里有他不知道的暗事，不给他
        s.told = (str(it.told) || str(it.report) || str(it.publicNotice) || (it.status === 'failed' ? '没办成' : str(typeof it.result === 'string' ? it.result : '') || '有了着落')).slice(0, 160);
        if (row.receipt.give && /^(待收|愿收|不收)$/.test(row.receipt.give.state)) row.receipt.give.state = '判了';
        n++;
      });
    });
    return n;
  }

  /** 收礼的人说了收不收（4.5 二）：只记下他这句话，银钱不动，过不过账归裁判。旧档里送出时没立案的，这时补一件 */
  function answerGift(G, id, who, said) {
    var row = find(G, id), g = row && row.receipt && row.receipt.give;
    if (!g || g.state !== '待收' || g.to !== str(who && who.id)) return null;
    g.state = said;
    g.said = today(G);
    if (!row.receipt.suspense.length) { row.receipt.suspense = split(row); row.receipt.open = true; }
    return copy(row);
  }

  /** 收拾：没人判的到日依例了结；已结的过了期限收走；挂着悬念的不收 */
  function tidy(G) {
    var b = G && obj(G.acts) && Array.isArray(G.acts.rows) ? G.acts : null, day;
    if (!b) return 0;
    day = today(G);
    eachSuspense(G, function (s, row) { if (s.state === '待判' && day - row.day >= LIMITS.lapseDays) { s.state = '依例了结'; s.day = day; s.how = s.told = s.lapse; } });
    function open(r) { return arr(r.receipt && r.receipt.suspense).some(function (s) { return s.state === '待判'; }); }
    var was = b.rows.length, left = b.rows.filter(function (r) { return r && (open(r) || day - r.day < LIMITS.keepDays); });
    var over = left.length - (LIMITS.rows - 1);
    if (over > 0) left = left.filter(function (r) { return open(r) || over-- <= 0; });
    if (left.length !== was) b.rows = left;
    return was - left.length;
  }

  // ─── 读回给本人 ───
  // 信、奏疏、朝堂上的话各有自己的账，同一件事两边都记着，照那本账的编号认作一件
  function refOf(r) { return arr(r.receipt && r.receipt.did).map(function (d) { return str(d && d.ref); }).filter(function (x) { return /^(letter|memorial|talk):/.test(x); })[0] || r.id; }
  // 单子归做事的那个人；当面在场的、收到的、听说的，从知道的那天起也读得到，写明怎么知道的
  function giftMark(r) { var g = r.receipt.give; return g ? { 待收: '对方还没说收不收', 愿收: '对方说收', 不收: '对方说不收', 已收: '对方收了', 已拒: '对方没收' }[g.state] || '' : ''; }
  // 他自己做的事，结果见没见分晓：没见的写明，免得他再办一遍；见了的给他看得见的那一句
  function endMark(r) {
    var s = r.receipt.open && arr(r.receipt.suspense)[0];
    return !s ? '' : s.state === '待判' ? '还没见分晓' : s.told ? '结果：' + s.told : '';
  }
  function ownActs(G, ch) {
    var id = str(ch && ch.id), out = [], day = today(G);
    if (!id) return out;
    arr(G && G.acts && G.acts.rows).forEach(function (r) {
      if (!r || !r.who || !r.receipt) return;
      var ref = refOf(r);
      var words = arr(r.said), mark = r.receipt.ok ? '' : '此事未成：' + str(r.receipt.whyNot);
      if (r.who.id === id) {
        var said = words.filter(function (s) { return s.id === id; }).map(function (s) { return s.text; }).join('；');
        out.push({ ref: ref, day: r.day, turn: r.turn, mine: true, head: TM.ActKinds.title(r), text: said || r.text || TM.ActKinds.title(r), mark: mark || [giftMark(r), endMark(r)].filter(Boolean).join('，'), knowers: r.knowers });
        // 有意骗人的：实情只他自己记着，不带知情人
        if (r.lie) out.push({ ref: r.id + ':lie', layer: 'mind', day: r.day, turn: r.turn, mine: true, head: '瞒着' + (r.lie.to || '众人'), text: '实情是' + r.lie.truth + (r.lie.claim ? '；对外说' + r.lie.claim : '') });
        return;
      }
      var k = arr(r.knowers).filter(function (x) { return x.id === id && Number(x.day) <= day; })[0];
      if (!k || !r.receipt.ok) return;
      var mineToo = words.filter(function (s) { return s.id === id; }).map(function (s) { return s.text; }).join('；');
      if (mineToo) out.push({ ref: r.id + ':said', day: r.day, turn: r.turn, mine: true, head: '与' + r.who.name + '相见时说', text: mineToo, knowers: r.knowers });
      var theirs = words.filter(function (s) { return s.id !== id; }).map(function (s) { return s.name + '说：' + s.text; }).join('；');
      out.push({ ref: ref, day: k.day, turn: r.turn, mine: false, via: k.how, from: k.from, head: r.who.name + TM.ActKinds.title(r), text: theirs || r.text || TM.ActKinds.title(r), knowers: r.knowers });
    });
    return out;
  }
  if (TM.OwnRecord && typeof TM.OwnRecord.register === 'function') TM.OwnRecord.register('acts', ownActs);

  TM.Acts = {
    version: 1, LIMITS: LIMITS, submit: submit, note: note, byPlayer: byPlayer, marched: marched, tell: tell, split: split, get: function (G, id) { return copy(find(G, id)); },
    pending: pending, clash: clash, THING: THING, answerGift: answerGift, giftMark: giftMark, judged: judged, tidy: tidy, person: person
  };
})(typeof window !== 'undefined' ? window : globalThis);
