// tm-referee-orders.js — 裁判：玩家的令怎么立案（推演两分·推2b 案单）
//
// 规划稿第〇章、3.5：一道来源立一件（诏令的一栏、一道颁行的诏书、一道批了的奏疏），原文原样交给裁判。
// 里头有几样事、要谁办、跟别的令顶不顶、要不要花钱，都由裁判读原文来判；程序不拆、不认、不提示。
//   rows    玩家的令立案，附上信走到哪了（照编号查）、颁诏时点选的附件。
//   desk    案头攒着的（待议的题目、玩家没批的奏疏）各归一件；他没拿主意的，不替他拿。
//   settle  收工后把裁判的结论写回诏令簿，玩家看得见办到哪了，办结的下回不再冒出来。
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

  // ─── 立案 ───
  function onTheWay(g, t) {
    var ids = arr(t && t._letterIds).concat(arr(t && t._noticeLetterIds));
    return arr(g.letters).filter(function(l) { return l && ids.indexOf(l.id) >= 0 && l.status === 'traveling'; }).map(function(l) {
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
  // 一栏里是哪几道来源：平常一栏就是一道；颁行的诏书几道拼在一栏里，各有编号，各立一件
  function sources(g, whole, turn) {
    var now = arr(g && g._edictTracker).filter(function(e) { return e && (e.turn === turn || e.lastSubmittedTurn === turn) && str(e.content); });
    var one = now.filter(function(e) { return str(e.content) === whole; })[0];
    if (one) return [{ text: whole, entry: one }];
    var many = now.filter(function(e) { return whole.indexOf(str(e.content)) >= 0; });
    var left = many.reduce(function(t, e) { return t.split(str(e.content)).join(''); }, whole);
    return many.length && !str(left) ? many.map(function(e) { return { text: str(e.content), entry: e }; }) : [{ text: whole, entry: null }];
  }
  /** 玩家这回的令，一道来源一行。taken：留案占着的键，免得新令和上回的旧令因为同一栏就并到一起 */
  function rows(g, edicts, opts) {
    var out = [], seen = Object.create(null), taken = arr(opts && opts.taken), turn = turnOf(g);
    Object.keys(edicts && typeof edicts === 'object' ? edicts : {}).forEach(function(cat) {
      var whole = str(edicts[cat]);
      if (!whole) return;
      sources(g, whole, turn).forEach(function(src, i) {
        var text = src.text, mine = src.entry, same = mine ? 'id:' + str(mine.id) : text, key = 'order:' + cat + (i ? '#' + (i + 1) : '');
        if (seen[same]) return;                                              // 同一道来源不立两件
        seen[same] = true;
        if (taken.indexOf(key) >= 0) key += '@' + turn;
        var title = label(cat) + '：' + clip(text, 36);
        out.push({ kind: 'order', from: '令', known: true, priority: true, isOrder: true, score: 1000 - out.length / 100,
          title: title, publicTitle: title, publicBasis: { kind: 'order', ref: key, label: '玩家令旨' },
          note: '玩家本期所下之令，必办。', keys: [key], orders: [text], edicts: mine ? [str(mine.id)] : [],
          materials: ['【诏令原文·' + label(cat) + '】' + text].concat(mine ? intended(g, mine).concat(onTheWay(g, mine)) : []) });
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

  /** 按钮下的令：令文之外，把点的时候选的要项连编号一起摆出来。不是按钮下的返回 null */
  function pressed(t) {
    var PO = TM.PlayerOrders, o = t && t.playerOrder;
    if (!o || !PO) return null;
    return { title: str(o.label) + '：' + clip(t.content, 30), note: '玩家点按钮下的令。令只是下了，账上还没有动：办不办得成、落多少、谁怎么应，都由你定并落账。必办。',
      materials: ['【点的时候选的，照编号认】\n' + PO.lines(t).map(function(x) { return '· ' + x; }).join('\n') + (o.by && str(o.by.name) ? '\n· 谁下的：' + str(o.by.name) + (str(o.by.id) ? '〔char:' + str(o.by.id) + '〕' : '') : '')] };
  }
  /** 平日里的事：程序记下了发生过什么，没有替人加减忠心、威望；归成一件 */
  function notes(g) {
    var list = arr(g && g.dayNotes), PO = TM.PlayerOrders;
    if (!list.length || !PO) return null;
    list.forEach(function(n) { n.shown = true; }); // 摆给裁判看过的，判完才清；朝会开在推演当中时新记的留给下回
    var t = '平日里的事（' + list.length + ' 桩）';
    return { kind: 'order', from: '令', known: true, priority: true, isOrder: false, score: 930, title: t, publicTitle: t, publicBasis: { kind: 'order', ref: 'order:daily', label: '玩家行止' },
      note: '这一段玩家当面做过、或平日里碰上的。程序没有替人加减忠心、交情、威望：谁因此有了动静就落账，没有就一句话结案。', keys: ['order:daily'], orders: [], materials: list.map(function(n) { return '· ' + PO.noteLine(n); }) };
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
  function listed(titles) { return uniq(titles.map(function(t) { return '· ' + zh(t); })); }
  /**
   * 引擎那边来的候选：玩家这回自己的令、没颁的草稿不再立；待议的题目、没批的奏疏各归一件；别的照旧一件一件来
   * @returns {{rest:object[], piles:object[]}}
   */
  function desk(g, cands, mine) {
    var topics = [], papers = [], turn = turnOf(g), ruled = Object.create(null);
    arr(g && g.memorials).forEach(function(m) { if (m && RULED[m.status]) ruled[str(m.id)] = true; });
    var rest = cands.filter(function(c) {
      var from = str(c.origin && c.origin.source), hidden = c.visibility === 'hidden' || c.secret;
      if (from === 'edictDraft' || from === 'evtLog') return false; // 事件簿整本摆在「内政与人事」那一面（tm-referee-world.js 的 lately），不照字眼挑哪条要紧来立案
      if (from === 'edictTracker') return !arr(mine).some(function(id) { return id === str(c.origin.ref); }) && !arr(g._edictTracker).some(function(t) { return t && str(t.id) === str(c.origin.ref) && (t.turn === turn || t.lastSubmittedTurn === turn); });
      if (c.must || hidden || c._mergedInto) return true;
      if (from === 'memorial') { if (!ruled[str(c.origin.ref)]) papers.push(c); return false; }
      if (from === 'tinyiTopic' && c.deskOnly) {
        topics.push(c);
        return false;
      }
      return true;
    });
    function pile(list, title, note, lines) {
      return { title: title, note: note, keys: list.map(function(c) { return str(c.key); }), materials: [note].concat(lines), score: 60 };
    }
    var piles = [], TOPIC = '朝里提上来、玩家还没开议的。开不开议由他定，不替他议定；哪一道这一段闹出了动静（有人再上疏、串联、罢市、闹饷）就落账，没有就一句话结案。', PAPER = '搁在案头等玩家批的，不替他批。上疏的人等不及了、事情自己往前走了，才落账。';
    [[topics, TOPIC], [papers, PAPER]].forEach(function(x) { if (x[0].length === 1) { arr(x[0][0].materials).push(x[1]); rest.push(x[0][0]); } }); // 只有一道，不必归
    if (topics.length > 1) piles.push(pile(topics, '待议的题目（' + topics.length + ' 道）', TOPIC, listed(topics.map(function(c) { return topicTitle(g, c); }))));
    if (papers.length > 1) piles.push(pile(papers, '玩家还没批的奏疏（' + papers.length + ' 道）', PAPER, papers.map(function(c) { return '· ' + zh(c.title) + '：' + clip(zh(c.summary), 70); })));
    return { rest: rest, piles: piles };
  }
  // 立案时标题截过，回原处拿整句的
  function topicTitle(g, c) {
    var ref = str(c.origin.ref), t = arr(g && g._pendingTinyiTopics).filter(function(x, i) { return x && (str(x.id) || 'idx' + i) === ref; })[0]; // 没编号的，立案时记的是第几条
    return str(t && (t.title || t.topic)) || str(c.title);
  }
  // 没办完的旧令（上几回下的，还开着）：也是令
  function oldOrder(g, c) {
    var t = arr(g && g._edictTracker).filter(function(x) { return x && str(x.id) === str(c.origin && c.origin.ref); })[0];
    if (!t) return null;
    // 上回逐项交代过的，各项办得怎样都带着：办成的不必再办
    var last = arr(t.outcomes).filter(function(o) { return o && o.source === 'referee' && arr(o.clauses).length; }).slice(-1)[0], SAY = { completed: '已办', partial: '部分落实', failed: '未办成', executing: '还在办' };
    return { id: str(t.id), text: str(t.content), since: Number(t.turn) || 0, said: str(t.feedback), pressed: pressed(t),
      items: arr(last && last.clauses).map(function(x) { return '· 〔' + (SAY[x.status] || str(x.status)) + '〕' + str(x.content) + (str(x.feedback) ? '：' + str(x.feedback) : ''); }) };
  }

  // ─── 收工：着落写回诏令簿 ───
  // 结论是裁判的，落了几笔是账上的，两样分开记
  var STATE = { '已办': 'completed', '本期无事': 'completed', '部分落实': 'partial', '未办成': 'failed', '还在办': 'executing' };
  function landed(asm, it) { return asm.writes && asm.writes.book ? asm.writes.book.of(it.id).length : 0; }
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
      var lasting = [], ends = [], until = '', judged = false, parts = [];
      by[id].forEach(function(it) {
        var whole = str(arr(it.orders).join('；')) || str(it.publicTitle);
        ends = ends.concat(arr(it.ends));
        (arr(it.terms).length ? it.terms : [{ order: whole, result: it.result, report: '' }]).forEach(function(t, i, all) {
          var status = it.status === 'deferred' || it.status === 'open' || it.status === 'active' ? 'executing' : STATE[str(t.result)] || 'completed', life = str(t.lasting) || str(it.lasting);
          var named = t.quoted === false ? clip(whole, 60) + '（第 ' + (i + 1) + ' 项）' : str(t.order);
          var said = str(t.report) || (i === 0 || all.length === 1 ? str(it.report) : '');
          if (!said) said = status === 'executing' ? (typeof why === 'function' && str(why(it))) || '还在办，尚无回奏' : { completed: '已办', partial: '只办成一部分', failed: '没有办成' }[status];
          // 往后还作不作数，照裁判写的记；没写的当还作数，不替它猜
          if (life) judged = true;
          if (status !== 'failed' && life !== '一次性') { lasting.push(named); if (life === '有期') until = str(t.until) || str(it.until); }
          parts.push({ content: named, status: status, feedback: said });
        });
      });
      function all(s) { return parts.every(function(p) { return p.status === s; }); }
      var status = parts.some(function(p) { return p.status === 'executing'; }) ? 'executing' : all('completed') ? 'completed' : all('failed') ? 'failed' : 'partial';
      return EO.recordVerdict(g, id, { status: status, feedback: parts.map(function(p) { return p.feedback.replace(/。$/, ''); }).join('。') + '。',
        progressPercent: Math.round(parts.reduce(function(n, p) { return n + ({ completed: 100, partial: 50 }[p.status] || 0); }, 0) / parts.length),
        efficacy: !lasting.length ? 'one_off' : !judged ? '' : until ? 'term' : 'standing', until: until || null,
        digest: lasting.length && lasting.length < parts.length ? lasting.join('；').slice(0, 180) : '', revokes: ends, landed: by[id].reduce(function(n, it) { return n + landed(asm, it); }, 0),
        clauses: parts.length > 1 ? parts.map(function(p, i) { return { clauseId: String(i + 1), content: p.content, status: p.status, feedback: p.feedback }; }) : [] });
    }).length;
  }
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
      var done = it.status === 'closed' && it.result === '已办', part = it.status === 'closed' && it.result === '部分落实', failed = it.status === 'failed';
      if (!done && !part && !failed) return;
      arr(asm.dossiers && asm.dossiers[it.id] && asm.dossiers[it.id].keys).forEach(function(key) {
        if (str(key) === 'order:daily') { g.dayNotes = arr(g.dayNotes).filter(function(x) { return !x.shown; }); n++; return; } // arch-ok 平日里的事判过了就清，没判完的留着下回再摆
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
  Referee.Orders = { pressed: pressed, notes: notes, settleDesk: settleDesk, LABEL: LABEL, label: label, rows: rows, desk: desk, oldOrder: oldOrder, zh: zh, standing: standing, settle: settle };
})(typeof window !== 'undefined' ? window : globalThis);
