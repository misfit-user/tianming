// tm-actor-inbox.js — 演员线·今天有什么东西到了谁手里（推演两分·演2，tuiyan-liangfen.md 5.2）
//
// 只看账，不读字眼：信和文书看驿递那本，来见和馈赠看行动单，奉命看交办和诏令追踪，落到他身上的看时间线，场合看他的官职、所在和心绪变没变。
// 每一件写明哪天到的、谁给的、哪一种、出自哪一条账（ref）；同一条只收一次，记在 GM.actors.seen。
// 玩家正扮着的人不收：他的东西玩家自己看。
//
// 还没有的来处：风闻和邸报传到某人耳里（要等消息册，消1）。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.ActorInbox) return;

  // 〔初值〕同一条账 120 日后不再记着；压力过 80 算心里憋屈；开着演员以前早有的交办不回头补问
  var KEEP_SEEN = 120, DESK_DAYS = 3, STRAIN = 80, TIE = 40, CARE = 3, GRIEF = 90, VOW_DAYS = 15, DONE = /^(completed|failed|cancelled|superseded)$/;
  // 先后（5.4）：冲着他来的 1，眼前的大事 2，到期的 3，保底 3.5，例行 4
  var RANK = { 信: 1, 交办: 1, 详文: 1, 约书: 1, 馈赠: 1, 来见: 1, 奉命: 1, 拟议: 1, 眼前: 2, 场合: 2, 到期: 3, 保底: 3.5, 例行: 4 };

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clip(v, n) { v = str(v).replace(/\s+/g, ' '); return v.length > n ? v.slice(0, n) + '…' : v; }
  function alive(c) { return !!c && c.alive !== false && c.dead !== true; }
  function title(c) { return str(c && (c.officialTitle || c.title)); }
  function tag(c) { return { id: str(c.id), name: str(c.name), office: title(c) }; }

  // 名册一次建好，几处来源共用；同名的只按名字认不出人
  function roster(G) {
    var byId = Object.create(null), byName = Object.create(null);
    arr(G.chars).forEach(function (c) {
      if (!c) return;
      if (str(c.id)) byId[str(c.id)] = c;
      if (str(c.name)) byName[str(c.name)] = byName[str(c.name)] ? 'many' : c;
    });
    return function (id, name) {
      if (str(id)) return byId[str(id)] || null;
      var hit = byName[str(name)];
      return hit && hit !== 'many' ? hit : null;
    };
  }
  /** 能自己拿主意的：在世，不是玩家正扮着的，也没被关住嘴 */
  function free(G, ch) {
    if (!alive(ch) || !str(ch.id)) return false;
    var D = TM.NPC && TM.NPC.DailyActivities;
    return !(ch.isPlayer || (TM.Player && TM.Player.getCharacter && TM.Player.getCharacter(G) === ch) || (D && D.controlled && D.controlled(ch)));
  }

  // 公文分上下：上官来的是交办，下属、平行来的是详文。玩家也一样，看他眼下扮的是谁：扮了下官就是递详文。上下只认席位上的上官。私信就是信
  function kindOf(G, l, ch, from) {
    if (l.letterType !== 'report' && l.letterType !== 'formal_edict') return '信';
    if (l.letterType === 'formal_edict') return '交办';
    var seat = null;
    try { seat = TM.Seat && TM.Seat.of(str(ch.id), G); } catch (err) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(err, 'actor-inbox:seat'); }
    return seat && arr(seat.accountability && seat.accountability.superiors).some(function (s) { return s && from && str(s.id) === str(from.id); }) ? '交办' : '详文';
  }
  /** 一封信、一件公文，写成收件箱里的一件 */
  function letterItem(G, l, ch, find, day) {
    var from = find(l.fromId, l.from), ruled = verdictOf(G, l);
    // 准了的是交办；驳了的没有什么可照办，只是让他知道
    if (ruled) return { id: 'letter:' + l.id, ref: 'letter:' + l.id, kind: ruled.verdict === '驳' ? '眼前' : '交办', day: day, from: from ? tag(from) : { id: '', name: str(l.from), office: '' }, title: '你上的奏疏批下来了', text: verdictText(ruled), said: str(l.content), thread: 'from:' + (str(l.fromId) || str(l.from)) };
    return {
      id: 'letter:' + l.id + (l._heldUntilDay > 0 ? '@' + l._heldUntilDay : ''), ref: 'letter:' + l.id, kind: kindOf(G, l, ch, from), day: day,
      from: from ? tag(from) : { id: '', name: str(l.from), office: '' }, title: (l._heldUntilDay > 0 ? '先前压下的' : '') + str(l.from) + '来文', text: str(l.content), thread: 'from:' + (str(l.fromId) || str(l.from))
    };
  }

  function verdictText(r) { return (str(r.title) ? '「' + str(r.title) + '」：' : '') + str(r.verdict) + (str(r.text) ? '。批语：「' + str(r.text) + '」' : ''); }
  /** 朱批回传的那封信，说的是哪道疏、怎么批的 */
  function verdictOf(G, l) { return l._memorialReply ? arr(G.acts && G.acts.rows).filter(function (r) { return r && r.kind === '批' && r.by === '玩家' && r.on === 'memorial:' + l._memorialId; })[0] || null : null; }

  // ─── 各处来源：each(人, 件) ───
  function letters(G, day, find, each) {
    var CL = TM.CourierLetters;
    if (!CL || !CL.listDueNpcDecisions) return;
    CL.listDueNpcDecisions(G, day, root.P).forEach(function (l) { var ch = find(l.toId, l.to); if (ch) each(ch, letterItem(G, l, ch, find, day)); });
  }
  function acts(G, day, find, each) {
    arr(G.acts && G.acts.rows).forEach(function (r) {
      if (!r || !r.receipt || !r.receipt.ok || day - r.day > 3) return;
      var from = find(r.who.id, r.who.name), give = r.receipt.give;
      // 他上的奏疏批下来了：在京的当日就知道；在外的等朱批回传，那是一封信（letterItem）
      if (r.kind === '批' && r.by === '玩家' && /^memorial:/.test(str(r.on))) {
        arr(r.to).forEach(function (t) { if (arr(r.knowers).some(function (k) { return k.id === str(t.id); })) each(find(t.id, t.name), { id: 'verdict:' + r.id, ref: r.id, kind: '眼前', day: day, from: from ? tag(from) : r.who, title: '你上的奏疏批下来了', text: verdictText(r), thread: 'verdict:' + r.id }); });
        return;
      }
      if (give && give.state === '待收') { each(find(give.to), { id: 'gift:' + r.id, ref: r.id, kind: '馈赠', day: day, from: from ? tag(from) : r.who, title: r.who.name + '送来的礼', text: TM.ActKinds.title(r) + (r.text ? '，附言「' + clip(r.text, 80) + '」' : ''), thread: 'from:' + r.who.id }); return; }
      // 登门求见的：见不见他自己定。求见玩家的在「待见」名单里，不归这里
      arr(r.receipt.meet).forEach(function (m) {
        if (m.state === '候见') each(find(m.id, m.name), { id: 'visit:' + r.id, ref: r.id, kind: '来见', day: day, from: from ? tag(from) : r.who, title: r.who.name + (r.secret ? '私下来求见' : '来求见'), text: '门上报他来求见，见不见由你。见了面他要说的是：「' + (r.text || '问个好') + '」', thread: 'from:' + r.who.id });
      });
    });
  }
  // 奏疏到京，先经中枢首席的手，他拟一句怎么批附在上头（8.1）。首席是谁看剧本的官制树：排在最前的那个衙门，头一位有人的。密奏不经他的手，他自己的疏不拟
  function onDesk(G) { return arr(G.memorials).filter(function (m) { return m && /^(pending|pending_review)$/.test(str(m.status)); }); }
  function chief(G, find) {
    var who = null;
    arr(G.officeTree && G.officeTree[0] && G.officeTree[0].positions).some(function (p) { var ch = p && str(p.holder) ? find('', p.holder) : null; who = ch && free(G, ch) && !ch._travelTo ? ch : null; return !!who; });
    return who;
  }
  // 玩家扮的是一方之主才有人给他上奏疏；扮了官员就没有御前。席位那本账一问要几十毫秒，日拍里只看谁是主
  function court(G) {
    var me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null;
    return me && arr(G.facs).some(function (f) { return f && (str(f.leaderId || f.leaderCharacterId) ? str(f.leaderId || f.leaderCharacterId) === str(me.id) : str(f.leader) === str(me.name)); }) ? me : null;
  }
  function desk(G, day, find, each) {
    var who, b = TM.ActorMind.book(G), rows = !court(G) ? [] : onDesk(G).filter(function (m) { return !m._fuchenNiyi && str(m.type) !== '密奏' && str(m.content || m.text); });
    who = rows.length ? chief(G, find) : null;
    if (!who) return;
    // 攒三日一并拟，免得一道疏想一回
    if (!(b.deskDay > day - DESK_DAYS)) b.deskDay = day;
    rows.forEach(function (m) {
      if (str(m.from) === who.name) return;
      each(who, { id: 'desk:' + m.id, ref: 'memorial:' + m.id, kind: '拟议', day: day, rest: b.deskDay + DESK_DAYS, from: { id: str(m.fromId), name: str(m.from) || '臣工', office: '' }, title: '递到御前的奏疏，先经你的手' + (str(m.title) ? '：' + str(m.title) : ''), text: str(m.content || m.text), thread: 'desk:' + m.id });
    });
  }
  // 当面应承过的事到了日子：答应的那位、等着的那位各提一次。办没办，单子上没有，不替他们断
  function vows(G, day, find, each) {
    arr(G.acts && G.acts.rows).forEach(function (r) {
      arr(r && r.vows).forEach(function (v, i) {
        var id = 'vow:' + r.id + ':' + i, a = find(v.who.id, v.who.name), b = find(v.to.id, v.to.name);
        if (day < v.due || day - v.due > 3 || !a || !b) return;
        each(a, { id: id, ref: id, kind: '到期', day: day, from: tag(b), title: '答应人的事到日子了', text: '你当面答应过' + b.name + '：' + v.what + (v.said ? '（你当时说「' + v.said + '」）' : '') + '。说好的日子到了。', thread: id });
        each(b, { id: id, ref: id, kind: '到期', day: day, from: tag(a), title: '人家答应你的事到日子了', text: a.name + '当面答应过你：' + v.what + '。说好的日子到了。', thread: id });
      });
    });
  }
  // 奉命：当面交办的当日知道，从外头发来的照路程；到期的到那天再提一次
  function duties(G, day, find, each, first) {
    var me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null, from = me ? tag(me) : { id: '', name: '', office: '' };
    function road(ch) { return me && typeof root.calcLetterDays === 'function' && str(me.location) !== str(ch.location) ? root.calcLetterDays(me.location, ch.location, 'urgent') : 0; }
    Object.keys(G._npcCommitments || {}).forEach(function (name) {
      arr(G._npcCommitments[name]).forEach(function (c) {
        var ch = c && c.task && !c._retiredPersonnel ? find(c.actorId, name) : null;
        if (!ch || DONE.test(str(c.status))) return;
        var far = /letter|edict/.test(str(c.sourceType)) ? road(ch) : 0, due = Number(c.dueDay) || 0;
        if (c.sourceType !== 'letter') each(ch, { id: 'order:' + c.id, ref: 'order:' + c.id, kind: '奉命', day: Math.max(day, (Number(c.assignedDay) || day) + far), from: from, title: '奉命办一件差事', text: str(c.task) + (due ? '（限第' + Math.round(due) + '日）' : ''), thread: 'order:' + c.id }, first && day - (Number(c.assignedDay) || 0) > 3);
        if (due && day >= due) each(ch, { id: 'order-due:' + c.id, ref: 'order:' + c.id, kind: '到期', day: day, from: from, title: '差事到限', text: '奉命办的「' + clip(c.task, 160) + '」今日到限，眼下是' + (str(c.feedback) || '还没有回话'), thread: 'order:' + c.id }, first && day - due > 3);
      });
    });
    arr(G._edictTracker).forEach(function (t) {
      var ch = t && str(t.assignee) && !DONE.test(str(t.status)) ? find('', t.assignee) : null;
      if (ch) each(ch, { id: 'edict:' + t.id + ':' + str(ch.id), ref: 'edict:' + t.id, kind: '奉命', day: day + road(ch), from: from, title: '有一道令归你经手', text: str(t.content).slice(0, 1200) + (str(t.feedback) ? '（办到这一步：' + clip(t.feedback, 160) + '）' : ''), thread: 'edict:' + t.id }, first);
    });
  }
  /** 这件差事还没了结：等着问他的时候办完了、撤了，就不必再问 */
  function afoot(G, item) {
    var id = str(item.ref).replace(/^(order|edict):/, ''), row = null;
    if (/^vow:/.test(item.ref)) return TM.ActorMind.today(G) - item.day < VOW_DAYS;
    if (/^order:/.test(item.ref)) Object.keys(G._npcCommitments || {}).some(function (n) { return (row = arr(G._npcCommitments[n]).filter(function (c) { return c && str(c.id) === id && !c._retiredPersonnel; })[0]); });
    else if (/^edict:/.test(item.ref)) row = arr(G._edictTracker).filter(function (t) { return t && str(t.id) === id; })[0];
    return !!row && !DONE.test(str(row.status));
  }
  // 时间线今日兑现的账，依据里有他
  function fallout(G, day, find, each, timeline) {
    arr(timeline && timeline.executed).concat(arr(timeline && timeline.arrivals)).forEach(function (e) {
      if (!e || /^actor-/.test(str(e.payload && e.payload.handler))) return;
      arr(e.basis).forEach(function (b) {
        var ch = b && /^char_/.test(str(b.type)) ? find(b.charId || b.id, b.name) : null;
        if (ch) each(ch, { id: 'due:' + e.id, ref: 'timeline:' + e.id, kind: '眼前', day: day, from: { id: '', name: '', office: '' }, title: '牵涉到你的事落定了', text: str(e.title) + (e.summary && e.summary !== e.title ? '：' + e.summary : ''), thread: 'due:' + e.id });
      });
    });
  }
  // 场合：官职、所在、心绪和上回看时不一样了。只看用得上的那几十个人
  // 他自己的处境：状态写在人身上，不从字句里认
  var PLIGHTS = [['_imprisoned', '你下了狱', '你出了狱'], ['_exiled', '你被流放', '你得赦回来了'], ['_mourning', '你丁忧，在家守丧', '你服满了'], ['_retired', '你致仕归田', '你重新出来做事']];
  function occasions(G, day, watch, each) {
    var b = TM.ActorMind.book(G), was = b.marks || {}, now = {};
    watch.forEach(function (ch) {
      var id = str(ch.id), m = now[id] = [title(ch), str(ch._travelTo) ? (was[id] ? was[id][1] : str(ch.location)) : str(ch.location), Number(ch.stress) >= STRAIN ? 1 : 0, PLIGHTS.map(function (x) { return ch[x[0]] ? 1 : 0; }).join('')], w = was[id];
      if (!w) return;
      var said = [];
      if (w[0] !== m[0]) said.push(!m[0] ? '你已不再任' + w[0] : !w[0] ? '你新任' + m[0] : '你由' + w[0] + '改任' + m[0]);
      if (w[1] !== m[1]) said.push('你已从' + (w[1] || '别处') + '到了' + (m[1] || '别处'));
      if (!w[2] && m[2]) said.push('这些日子的事一件件压着你，心里憋屈得很');
      if (w[3]) PLIGHTS.forEach(function (x, i) { if (w[3][i] !== m[3][i]) said.push(m[3][i] === '1' ? x[1] : x[2]); });
      if (said.length) each(ch, { id: 'mark:' + id + ':' + day, ref: 'mark:' + id, kind: '场合', day: day, from: { id: '', name: '', office: '' }, title: '境遇变了', text: said.join('；'), thread: 'mark:' + id });
    });
    b.marks = now;
  }

  /**
   * 收今天的件。ctx.timeline 是今天时间线的结果，ctx.watch 是要看场合的那几十个人。
   * 回 [{ch, item}]；同一条账只收一次。
   */
  // 有人把事情告诉了他，或者他自己察觉了（知情账，消1）：三日内的才叫醒他，更早的只当他早知道
  function told(G, day, find, each) {
    if (!TM.Knowing) return;
    TM.Knowing.told(G).forEach(function (t) {
      if (t.day > day) return;
      var by = t.from && find(t.from.id, t.from.name);
      each(find(t.to), { id: 'told:' + t.id, ref: t.id, kind: '眼前', day: day, from: by ? tag(by) : { id: '', name: '', office: '' }, title: by ? by.name + '告诉你一件事' : '你得知一件事', text: t.text }, day - t.day > 3);
    });
  }

  // 有交情的人出了事，他才放在心上：同族的，或彼此亲近到〔初值〕40 分的
  function tie(G, ch, other) {
    var D = TM.NPC && TM.NPC.DailyActivities, r = D && D.relation ? Number(D.relation(ch, other, G)) || 0 : 0;
    return ch !== other && (r >= TIE || (str(ch.family) && ch.family === other.family && ch.faction === other.faction)) ? Math.max(r, TIE) : 0;
  }
  // 送别、亡故（5.2 的场合）。同在一地的人要动身，当日就知道；谁殁了，消息传到他那里才知道
  function partings(G, day, watch, find, each) {
    var b = TM.ActorMind.book(G), begun = !!b.road, road = {}, gone = b.gone || {};
    b.losses = arr(b.losses).filter(function (x) { return day - x.day <= GRIEF; });
    arr(G.chars).forEach(function (c) {
      var id = str(c && c.id);
      if (!id) return;
      if (!alive(c)) {
        if (!gone[id] && begun) b.losses.push({ id: id, name: c.name, title: title(c), at: str(c.location), side: str(c.factionId), day: day });
        gone[id] = 1;
        return;
      }
      var to = str(c._travelTo);
      if (to) road[id] = to;
      if (!to || !begun || (b.road[id] || '') === to) return;
      watch.filter(function (ch) { return !ch._travelTo && str(ch.location) && ch.location === c.location; }).map(function (ch) { return { ch: ch, n: tie(G, ch, c) }; }).filter(function (x) { return x.n; }).sort(function (x, y) { return y.n - x.n; }).slice(0, CARE).forEach(function (x) {
        each(x.ch, { id: 'bye:' + id + ':' + day, ref: 'bye:' + id, kind: '场合', day: day, from: { id: '', name: '', office: '' }, title: c.name + '要走了', text: c.name + (title(c) ? '（' + title(c) + '）' : '') + '要动身往' + to + '去。你们素有交情。' });
      });
    });
    b.road = road; b.gone = gone;
    b.losses.forEach(function (x) {
      var late = find(x.id);
      if (late) watch.forEach(function (ch) {
        if (!tie(G, ch, late) || !TM.Knowing || !TM.Knowing.heardOf(G, ch, { at: x.at, side: x.side, day: x.day }, day)) return;
        each(ch, { id: 'loss:' + x.id, ref: 'loss:' + x.id, kind: '场合', day: day, from: { id: '', name: '', office: '' }, title: '你得知' + x.name + '殁了', text: x.name + (x.title ? '（' + x.title + '）' : '') + '殁于' + (x.at || '任所') + '。你们' + (str(ch.family) && ch.family === late.family ? '是一家人。' : '素有交情。') });
      });
    });
  }
  // 打完一仗，两边领兵的人都在场
  function fights(G, day, find, each, first) {
    arr(G.battleHistory).forEach(function (r) {
      if (!r || !str(r.battleId)) return;
      ['attacker', 'defender'].forEach(function (k, i, all) {
        var army = r[k + 'ArmyId'] && arr(G.armies).filter(function (a) { return a && str(a.id) === str(r[k + 'ArmyId']); })[0], ch = army && find(army.commanderId, army.commander), won = army && (r.winner === army.name || r.winner === army.faction), lost = army && (r.loser === army.name || r.loser === army.faction);
        if (ch) each(ch, { id: 'fight:' + r.battleId + ':' + k, ref: 'fight:' + r.battleId, kind: '场合', day: day, from: { id: '', name: '', office: '' }, title: won ? '你打了胜仗' : lost ? '你吃了败仗' : '你打完一仗，胜负未分', text: '你统带的' + army.name + '和' + str(r[all[1 - i]]) + '交战，折了 ' + (Math.round(Number(r[k + 'Loss'])) || 0) + ' 人，对面折了 ' + (Math.round(Number(r[all[1 - i] + 'Loss'])) || 0) + ' 人。' }, first);
      });
    });
  }

  // 别国的约书送到了有权答复的那位手上
  function pacts(G, day, each) {
    var D = TM.FactionDiplomacy;
    if (!D || !D.awaiting || G !== root.GM) return;
    D.advance();
    D.awaiting().forEach(function (p) {
      var head = TM.Acts.person(G, p.other.leaderId || p.other.leaderCharacterId || p.other.leader);
      each(p.actor, { id: 'pact:' + p.id + ':' + p.version, ref: 'pact:' + p.id, kind: '约书', day: day, from: head ? tag(head) : { id: '', name: str(p.other.name), office: '' }, title: p.other.name + '递来约书（' + p.type + (p.signed ? '，对方已签字' : '') + '）',
        text: str(p.terms.text) + (p.terms.durationTurns ? '\n期限：' + p.terms.durationTurns + '个月' : '') + (arr(p.terms.obligations).length ? '\n约定要办的：' + p.terms.obligations.map(function (o) { return str(o.text || o.content || o.summary) || '交割公帑'; }).join('；') : '') });
    });
  }
  // 带兵的人：军里欠饷、缺粮、士气坏、要哗变，新冒出来的当日知道〔初值〕；老毛病写在他手上那支军的后头（tm-actor-model.js），不反复叫
  var CAMP = [['payArrearsMonths', 2, '已欠饷', '个月'], ['supply', -30, '粮草只剩', '成'], ['morale', -30, '士气只有', ''], ['mutinyRisk', 60, '哗变的险情有', '分']];
  function camps(G, day, find, each) {
    var b = TM.ActorMind.book(G), was = b.camps || {}, now = {};
    arr(G.armies).forEach(function (a) {
      var ch = a && !a.destroyed && !a.disbanded && str(a.id) && find(a.commanderId, a.commander), bad, w;
      if (!ch) return;
      bad = CAMP.map(function (c) { var v = a[c[0]] == null ? NaN : Number(a[c[0]]); return (c[1] > 0 ? v >= c[1] : v <= -c[1]) ? 1 : 0; }).join('');
      now[a.id] = bad; w = was[a.id];
      if (!w || !bad.split('').some(function (x, k) { return x === '1' && w[k] !== '1'; })) return;
      each(ch, { id: 'camp:' + a.id + ':' + day, ref: 'camp:' + a.id, kind: '眼前', day: day, from: { id: '', name: '', office: '' }, title: '你统带的' + a.name + '不安稳', thread: 'camp:' + a.id,
        text: a.name + '（' + (Number(a.soldiers != null ? a.soldiers : a.size) || 0) + '人' + (str(a.location || a.garrison) ? '，在' + str(a.location || a.garrison) : '') + '）' + CAMP.map(function (c, k) { return bad[k] === '1' ? c[2] + Math.round(c[0] === 'supply' ? Number(a.supply) / 10 : Number(a[c[0]])) + c[3] : ''; }).filter(Boolean).join('，') + '。' });
    });
    b.camps = now;
  }

  function collect(G, day, ctx) {
    var b = TM.ActorMind.book(G), seen = b.seen = b.seen || {}, find = roster(G), out = [], first = b.since == null;
    if (first) b.since = day;
    Object.keys(seen).forEach(function (k) { if (day - seen[k] > KEEP_SEEN) delete seen[k]; });
    function each(ch, item, past) {
      var key = item.id + (/^(visit|gift|due|vow|told|loss|bye|pact):/.test(item.id) && ch ? '|' + str(ch.id) : '');
      if (!ch || seen[key] != null || !free(G, ch)) return;
      seen[key] = day;
      if (!past) out.push({ ch: ch, item: item });
    }
    letters(G, day, find, each);
    acts(G, day, find, each);
    vows(G, day, find, each);
    desk(G, day, find, each);
    told(G, day, find, each);
    duties(G, day, find, each, first);
    fallout(G, day, find, each, ctx && ctx.timeline);
    var watch = arr(ctx && ctx.watch).filter(function (c) { return free(G, c); });
    occasions(G, day, watch, each);
    partings(G, day, watch, find, each);
    fights(G, day, find, each, first);
    pacts(G, day, each);
    camps(G, day, find, each);
    return out;
  }

  /** 路上的信，还有几天到：到得近的、收信人排得上名额的，趁路上先想（5.6） */
  function coming(G, day, within) {
    var CL = TM.CourierLetters, find = null, out = [];
    arr(G.letters).forEach(function (l) {
      if (!l || l.status !== 'traveling' || l._replyExpected === false || l._recallSent || l._localActivity || !(l._deliveryDay > day && l._deliveryDay <= day + within) || !CL.isAuthenticMode(G, root.P, l)) return;
      find = find || roster(G);
      var ch = find(l.toId, l.to);
      if (ch && free(G, ch)) out.push({ ch: ch, item: letterItem(G, l, ch, find, l._deliveryDay) });
    });
    return out;
  }

  TM.ActorInbox = { RANK: RANK, collect: collect, coming: coming, onDesk: onDesk, court: court, afoot: afoot, free: free };
})(typeof window !== 'undefined' ? window : globalThis);
