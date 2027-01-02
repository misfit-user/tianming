// tm-actors.js — 演员内核：东西到了谁手里，那几天谁自己拿主意（推演两分·演2，tuiyan-liangfen.md 第五章）
//
// 挂在日拍上：时间线走完，day 收今天的件、排先后、分名额；分到的起算，没分到的本地判断：不替他拿主意的几样当场应，该他自己定的留着等下一回。模型在日拍放锁以后才调（launch），不卡日拍。
// 他的回答哪天回来哪天落，最晚收到后三日；到了那天还没回来，钟等着，界面写「思量中」。
//
// 规矩：
//   · 一个人只有一个他：一人一个收件箱，没落下的主意至多一份，想着这一件时来的东西等下一回。他的主意一律经行动单落地，言行归一份。
//   · 开了「人物自己动」，拿主意就只在这一处：收信的单封回信、每回合的批量决策都让开；裁判开卷前也少问这些人（taken）。
//   · 本地判断不掷随机数，同一份账永远办得一样。在途的随存档走，读档重发；月结回滚、换档都照账重来。
//   · 玩家正扮着的人不归这里，玩家离开时代码替他写一份交接（tm-actor-mind.js）。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.Actors) return;

  // 〔初值〕每 30 日 24 次，留 8 次给冲着人来的事；同时想的至多 3 个；最晚收到后 3 日落，没人等着的（例行、保底）放宽到 8 日，免得快档下钟老停；路上还剩 3 日以内的趁早想；同一对人 30 日 3 轮，玩家写来的不算；没名额时玩家的信至多等 10 日；
  // 赋予人格至多 6 人，每 10 日想一次；最强的 3 方之主每 30 日、别的轮着来，隔 2 日叫一个；没轮上的当日至多本地办 6 件，余下明日
  var LIMITS = { quota: 24, days: 30, keep: 8, parallel: 3, land: 3, easy: 8, early: 3, pair: 3, souls: 6, soulDays: 10, leadDays: 30, leads: 3, turnDays: 2, local: 6, acts: 6, inbox: 12, watch: 40, patient: 10 };
  // 该他自己拿主意的，本地不替他定，留在他手上等下一回问他：等满几日就过了时候；0 是跟着差事走，差事了结才不再提。
  // 详文和礼有常例的照常例，不等。没列的：信和交办本地有应法；例行、保底是代码自己催的，误了就算
  var WAITS = { 拟议: 10, 约书: 30, 详文: 30, 馈赠: 30, 奉命: 0, 到期: 0, 来见: 30, 眼前: 30, 场合: 30 };
  var FLOORS = { 奏疏: 2, 文事: 0, 来信: 0, 求见: 0 };
  var SLOTS = 12;

  var M = function () { return TM.ActorMind; };
  var _think = null, _run = { world: null, gen: 0, on: {} };

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function quiet(err, at) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(err, 'actors:' + at); }
  // 名册几百人，日拍里要认几百回：记着编号在第几位，对不上再重排一次
  var _seat = { list: null, at: null };
  function charOf(G, id) {
    var key = str(id), list = arr(G.chars), i, hit;
    if (!key) return null;
    for (var again = 0; again < 2; again++) {
      if (_seat.list !== list || again) { _seat = { list: list, at: Object.create(null) }; for (i = list.length - 1; i >= 0; i--) if (list[i]) _seat.at[str(list[i].id)] = i; }
      hit = list[_seat.at[key]];
      if (hit && str(hit.id) === key) return hit;
    }
    return null;
  }
  function busy(G) { return !!(G.busy || G._endTurnBusy || G._clockMonthlyBusy); }
  function gen() { return typeof root._tmLoadGen === 'number' ? root._tmLoadGen : 0; }

  /** 裁判模式下、开了「人物自己动」、钟走着，才归这里 */
  function on(G) {
    var P = root.P, mode = TM.Endturn && TM.Endturn.ModeContract;
    return !!(G && G.clock && G.clock.enabled && P && P.conf && P.conf.actorsEnabled === true && mode && mode.selectedMode(P) === 'referee');
  }
  function hasModel(opts) {
    var P = root.P || {};
    return !!_think && !!((opts && opts.call) || (P.ai && str(P.ai.key)) || (P.api && str(P.api.key || P.api.apiKey)));
  }
  function floors() {
    var set = root.P && root.P.conf && root.P.conf.actorFloors, out = {};
    Object.keys(FLOORS).forEach(function (k) { var n = set ? Number(set[k]) : NaN; out[k] = n >= 0 ? Math.min(10, Math.round(n)) : FLOORS[k]; });
    return out;
  }

  // ─── 赋予人格（5.10）：不排名额，没东西到手也定期想一想；玩家附身时暂挂 ───
  function soulRow(G, ch) { return arr(G.ensouled).filter(function (r) { return r && str(r.characterId) === str(ch.id); })[0] || null; }
  function soul(G, ch) { var r = soulRow(G, ch); return !!r && r.pausedByPossession !== true; }
  function ensoul(G, ref) {
    var ch = TM.Acts.person(G, ref);
    if (!ch || !TM.ActorInbox.free(G, ch)) return { ok: false, why: '这个人眼下不能赋予人格' };
    if (soulRow(G, ch)) return { ok: false, why: ch.name + '已经赋予过了' };
    if (!Array.isArray(G.ensouled)) G.ensouled = []; // arch-ok TM.Actors 管赋予人格的名单
    if (G.ensouled.length >= LIMITS.souls) return { ok: false, why: '至多同时赋予' + LIMITS.souls + '人' };
    G.ensouled.push({ characterId: str(ch.id), name: ch.name, day: M().today(G) }); // arch-ok TM.Actors 管赋予人格的名单
    return { ok: true, more: estimate(G, ch) };
  }
  function unsoul(G, ref) {
    var ch = TM.Acts.person(G, ref), row = ch && soulRow(G, ch);
    if (!row) return { ok: false, why: '这个人没有赋予过' };
    G.ensouled = G.ensouled.filter(function (r) { return r !== row; }); // arch-ok TM.Actors 管赋予人格的名单
    return { ok: true };
  }
  /** 赋予以后他大约每 30 日多调几次：定期想的，加上照近来的来件 */
  function estimate(G, ch) {
    var day = M().today(G), came = arr(G.letters).filter(function (l) { return l && str(l.toId) === str(ch.id) && day - (Number(l._sentDay) || 0) <= LIMITS.days && l._replyExpected !== false; }).length;
    return Math.round(LIMITS.days / LIMITS.soulDays) + came;
  }

  // ─── 名额：每 30 日滚动算，不在月结清零 ───
  function spent(b, day) { return arr(b.quota).filter(function (q) { return day - q.day < LIMITS.days; }); }
  function used(b, day, ring) { return spent(b, day).filter(function (q) { return !q.soul && !q.scribe && (!ring || q.ring === ring); }).length; }
  function pairs(b, day, who, from) { return spent(b, day).filter(function (q) { return (q.who === who && arr(q.from).indexOf(from) >= 0) || (q.who === from && arr(q.from).indexOf(who) >= 0); }).length; }
  // 近处和天下各半；玩家就是一国之主时两圈合一
  function afford(b, day, who, rank) {
    var spare = rank >= 3 ? LIMITS.keep : 0, near = b.cast && b.cast.near;
    if (used(b, day) >= LIMITS.quota - spare) return false;
    return !near || used(b, day, near.indexOf(who) >= 0 ? '近' : '远') < (LIMITS.quota - spare) / 2;
  }

  // 要看着的几十个人：近处的、要紧的，十日重挑一次；存着，读档后照旧
  function cast(G, b, day) {
    if (b.cast && day - b.cast.day < 10) return b.cast;
    var got = null;
    try { got = TM.PerspectiveInfer && TM.PerspectiveInfer.selectCast(G, { quota: LIMITS.watch }); } catch (err) { quiet(err, 'cast'); }
    b.cast = { day: day, ids: arr(got && got.combined).map(function (r) { return str(r.id); }).filter(Boolean) };
    if (got && !got.merged) b.cast.near = arr(got.near).map(function (r) { return str(r.id); });
    return b.cast;
  }
  function leaders(G) {
    return arr(G.facs).filter(function (f) { return f && !f.destroyed && !f.eliminated && !f.dissolved && f.status !== 'destroyed'; }).map(function (f) {
      var ch = f.leaderId || f.leaderCharacterId ? charOf(G, f.leaderId || f.leaderCharacterId) : TM.Acts.person(G, f.leader);
      return ch ? { ch: ch, fac: f, power: Number(f.strength) || 0 } : null;
    }).filter(Boolean).sort(function (a, c) { return c.power - a.power; });
  }

  // ─── 收件箱 ───
  function put(G, ch, item) {
    var p = M().of(G, ch);
    p.inbox = arr(p.inbox);
    if (p.inbox.some(function (x) { return x.id === item.id; })) return;
    p.inbox.push(item);
    // 堆得太多，先放下不冲着他来的那几样里最早的；信、文书、差事一件不丢
    var spare = p.inbox.length > LIMITS.inbox ? p.inbox.filter(function (x) { return TM.ActorInbox.RANK[x.kind] >= 2 && WAITS[x.kind] !== 0; })[0] : null;
    if (spare) pass(G, ch, spare, '手上的事太多，顾不上了');
  }
  /** 这一件不再问他了：从手上拿走，日志里留一笔为什么 */
  function pass(G, ch, item, why) {
    var p = M().of(G, ch), l = letterOf(G, item);
    if (l) TM.CourierLetters.hold(G, l.id, null, '一直没有批');
    p.inbox = arr(p.inbox).filter(function (x) { return x !== item; });
    if (WAITS[item.kind] != null) M().log(G, { id: 'pass:' + item.id, day: M().today(G), who: str(ch.id), name: ch.name, got: [brief(item)], passed: why, rows: [] });
  }
  function waits(G, ch, item) { return WAITS[item.kind] != null && !(M().HOWS[item.kind] && M().standing(G, ch, item)); }
  // 玩家写给他的：来回多少次由玩家自己定，不算「同一对人来回太多」；眼下没名额的多等几日，总比一句套话强
  function byPlayer(G, item) { var me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null; return !!me && !!item.from && str(item.from.id) === str(me.id); }
  /** 没问成的放回他手上，过三日再问；问过两回都没成的不再问 */
  function retry(G, ch, item, tried) {
    var n = (Number(item.tried) || 0) + (tried ? 1 : 0), p = M().of(G, ch), back = Object.assign({}, item, { tried: n, rest: tried ? M().today(G) + 3 : 0 });
    if (n >= 2) pass(G, ch, item, '问了两回都没问成'); else p.inbox = [back].concat(arr(p.inbox));
  }
  // 手上有新到的；等着轮上的旧事不算，免得他为一件轮不上的事别的都不动了
  function fresh(p) { return arr(p.inbox).some(function (x) { return !x.waited; }); }
  function rankOf(items) { return items.reduce(function (n, x) { return Math.min(n, TM.ActorInbox.RANK[x.kind] || 4); }, 9); }
  function nudge(kind, id, day, title, text, more) { return Object.assign({ id: id, ref: id, kind: kind, day: day, from: { id: '', name: '', office: '' }, title: title, text: text, thread: id }, more || {}); }

  /**
   * 引擎账上积下来、该某位管的事，交到他手里，报不报、怎么办由他自己定（演5a，5.2「眼前出的事」）。
   * x：{ id, title, text, kind }，kind 不写算「眼前」；同一个 id 再来的并在一件里。回 true 是他接着了，程序不必再替他出面写；没开、没模型、没有这么一位的回 false，照旧
   */
  function hand(G, ref, x) {
    var ch = on(G) && hasModel() ? TM.Acts.person(G, ref) : null, had;
    if (!ch || !TM.ActorInbox.free(G, ch)) return false;
    had = arr(M().of(G, ch).inbox).filter(function (y) { return y.id === x.id; })[0];
    if (!had) put(G, ch, nudge(x.kind || '眼前', x.id, M().today(G), x.title, str(x.text)));
    else if (had.text.indexOf(str(x.text)) < 0) had.text += '\n' + str(x.text);
    return true;
  }
  /** 一处地方归谁管：从行政区划往下数，最近的那位有名有姓的主官 */
  function chargeOf(G, region) {
    var div = TM.FieldPipes ? TM.FieldPipes.resolveDivision(G, region).div : null, hit = '';
    if (!div) return null;
    Object.keys(G.adminHierarchy || {}).some(function (k) {
      return (function walk(list, boss) { return arr(list).some(function (d) { var b = d && d.governor || boss; if (d === div) hit = b; return d && (d === div || walk(d.children, b) || walk(d.divisions, b)); }); })(G.adminHierarchy[k] && G.adminHierarchy[k].divisions, '');
    });
    return hit ? TM.Acts.person(G, hit) : null;
  }

  /** 一处地方的实情谁看在眼里：人就在那一省、不是主官 boss 的本朝人，和玩家最亲近的一位；没有回 null */
  function witnessOf(G, region, boss) {
    var me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null, D = TM.NPC && TM.NPC.DailyActivities, skip = TM.Acts.person(G, boss);
    if (!me || !TM.Knowing) return null;
    return arr(G.chars).filter(function (c) {
      return TM.ActorInbox.free(G, c) && c !== skip && !c._travelTo && str(c.factionId || c.faction) === str(c.factionId ? me.factionId : me.faction) && str(c.location) && TM.Knowing.sameProvince(G, c.location, region);
    }).map(function (c) { return { c: c, n: D && D.relation ? Number(D.relation(c, me, G)) || 0 : 0 }; }).sort(function (a, b) { return b.n - a.n || (str(a.c.id) < str(b.c.id) ? -1 : 1); }).map(function (x) { return x.c; })[0] || null;
  }

  // 例行一想：赋予人格的每 10 日；最强几方之主每 30 日；别的首领和要紧的人，谁最久没动过谁先，隔两日叫一个
  function routine(G, b, day, opts) {
    arr(G.ensouled).forEach(function (r) {
      var ch = charOf(G, r.characterId), p = ch && M().peek(G, ch);
      if (!ch || !TM.ActorInbox.free(G, ch)) return;
      if (day - Math.max(Number(r.day) - LIMITS.soulDays, p && p.lastDay != null ? p.lastDay : -999) >= LIMITS.soulDays) put(G, ch, nudge('例行', 'think:' + str(ch.id) + ':' + day, day, '静下来想一想', '这些日子没有人催你。看看手上的事、周围的人，想做什么就做什么；不想动也行。'));
    });
    if (!hasModel(opts)) return;
    var heads = leaders(G), last = function (ch) { var p = M().peek(G, ch); return p && p.lastDay != null ? p.lastDay : -999; }, idle = function (ch) { var p = M().peek(G, ch); return TM.ActorInbox.free(G, ch) && !(p && (p.flight || fresh(p))); };
    var big = heads.filter(function (x, i) { return i < LIMITS.leads && idle(x.ch) && day - last(x.ch) >= LIMITS.leadDays; }).map(function (x) { return x.ch; });
    var rest = heads.slice(LIMITS.leads).map(function (x) { return x.ch; }).concat(cast(G, b, day).ids.map(function (id) { return charOf(G, id); })).filter(function (ch, i, all) { return ch && all.indexOf(ch) === i && idle(ch) && day - last(ch) >= LIMITS.soulDays; });
    rest = rest.map(function (ch, i) { return { ch: ch, i: i, last: last(ch) }; }).sort(function (a, c) { return a.last - c.last || a.i - c.i; }).map(function (x) { return x.ch; });
    // 最强几方到期的先；别的每叫两个人，叫一个小邦之主，免得哪一边占完
    var turn = Number(b.turns) || 0, lead = function (ch) { return heads.some(function (h) { return h.ch === ch; }); };
    var pick = big[0] || rest.filter(function (ch) { return lead(ch) === (turn % 3 === 2); })[0] || rest[0];
    if (!pick || day - (b.turned == null ? -999 : b.turned) < LIMITS.turnDays || !afford(b, day, str(pick.id), 4)) return;
    b.turned = day;
    b.turns = turn + 1;
    put(G, pick, nudge('例行', 'turn:' + str(pick.id) + ':' + day, day, '该动一动了', '这些日子没有新的东西到你手里。照你的处境和所图，自己想想眼下要做什么；没有理由动，就不动。'));
  }

  // ─── 保底（8.2）：到这一期过了三分之二还不够数，叫醒该出这样东西的人；名额满了也照叫，一人一期至多一次 ───
  var MADE = {
    奏疏: function (r, me) { return r.kind === '文' && arr(r.to).some(function (t) { return t.id === me; }); },
    来信: function (r, me) { return r.kind === '书' && arr(r.to).some(function (t) { return t.id === me; }); },
    求见: function (r, me) { return r.kind === '见' && arr(r.to).some(function (t) { return t.id === me; }); },
    文事: function (r) { return r.kind === '作'; }
  };
  var ASK = { 奏疏: '上一道奏疏', 来信: '写一封信给上头那位', 求见: '求见上头那位', 文事: '写一篇诗文' };
  function wakeForFloor(G, b, day, opts) {
    var f = b.floor, want = floors(), me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null;
    if (!f || day - f.from >= LIMITS.days) f = b.floor = { from: day, woke: {} };
    if (!hasModel(opts) || !me || day - f.from < Math.ceil(LIMITS.days * 2 / 3)) return;
    Object.keys(want).forEach(function (k) {
      var woke = f.woke[k] = arr(f.woke[k]), made, taken;
      if (!want[k] || woke.some(function (w) { return w.day === day; })) return;
      made = arr(G.acts && G.acts.rows).filter(function (r) { return r && r.receipt && r.receipt.ok && r.day >= f.from && r.who.id !== str(me.id) && MADE[k](r, str(me.id)); }).length;
      // 至多多花玩家设的那几次：叫过的没交，也不再另叫
      if (woke.length >= want[k] || made + woke.filter(function (w) { return !w.done; }).length >= want[k]) return;
      taken = Object.keys(f.woke).reduce(function (all, x) { return all.concat(arr(f.woke[x]).map(function (w) { return w.who; })); }, []);
      var who = cast(G, b, day).ids.map(function (id) { return charOf(G, id); }).filter(function (ch) {
        var p = ch && M().peek(G, ch);
        return ch && TM.ActorInbox.free(G, ch) && taken.indexOf(str(ch.id)) < 0 && !(p && p.flight) && (k === '文事' ? str(ch.learning) : str(ch.officialTitle)) && str(ch.factionId || ch.faction) === str(ch.factionId ? me.factionId : me.faction);
      })[0];
      if (!who) return;
      woke.push({ who: str(who.id), day: day });
      put(G, who, nudge('保底', 'floor:' + k + ':' + str(who.id) + ':' + day, day, '该' + ASK[k], '你这些日子还没有' + ASK[k] + '。这一回要' + ASK[k] + '：写什么、为哪件事，照你职分里的事和眼下的处境自己定。', { want: k }));
    });
  }

  // ─── 起算：占住名额，排进时间线，钟到那天等他 ───
  function start(G, b, ch, items, day, how) {
    var p = M().of(G, ch), id = 'af-' + day + '-' + (++b.seq), from = Math.max(day, how.early ? items[0].day : day), basis = [{ type: 'char_alive', charId: str(ch.id), name: ch.name }];
    // 冲着他那个职位来的公文，想的当口丢了官就不作数
    if (str(ch.officialTitle) && items.some(function (x) { return x.kind === '交办' || x.kind === '详文'; })) basis.push({ type: 'char_in_office', charId: str(ch.id), name: ch.name, position: str(ch.officialTitle) });
    var put = TM.Timeline.schedule(G, { kind: 'due', day: from + (rankOf(items) >= 3.5 ? LIMITS.easy : LIMITS.land), shichen: SLOTS - 1, title: ch.name + '拿主意', basis: TM.Timeline.checkBasis(G, basis).ok ? basis : basis.slice(0, 1), payload: { handler: 'actor-land', flight: id }, visibility: 'hidden', autoPause: false, source: { volume: 'actors' } });
    if (!put.ok) return null;
    // aims：志1、志2 是哪几个；fates：这回给他看的是哪几桩心思的变化。想的当口推演改了，照起算时的认（演5d）
    var f = { id: id, who: str(ch.id), day: day, from: from, entry: put.id, items: items, aims: M().goals(ch).map(function (g) { return str(g.id); }), fates: M().fresh(p).map(function (x) { return x.id; }) };
    b.flights.push(f);
    b.quota.push({ day: day, who: str(ch.id), from: items.map(function (x) { return str(x.from && x.from.id); }).filter(function (x, i, all) { return x && all.indexOf(x) === i; }), ring: b.cast && b.cast.near && b.cast.near.indexOf(str(ch.id)) >= 0 ? '近' : '远', soul: how.soul || undefined, over: how.over || undefined });
    p.flight = id;
    p.lastDay = day;
    p.inbox = arr(p.inbox).filter(function (x) { return items.indexOf(x) < 0; });
    hold(G, f);
    return f;
  }
  // 见面说完了的，起一次整理纪要：不算谁的名额，钟也不等它；到日子没回来就算了，两边的原话还在单子上（5.9）
  function scribe(G, b, day) {
    return TM.ActorMeet.ready(G, day).filter(function (r) { return b.seen['minutes:' + r.id] == null; }).map(function (r) {
      var id = 'af-' + day + '-' + (++b.seq), put = TM.Timeline.schedule(G, { kind: 'due', day: day + LIMITS.easy, shichen: SLOTS - 1, title: '整理' + TM.ActKinds.title(r) + '的纪要', payload: { handler: 'actor-land', flight: id }, visibility: 'hidden', autoPause: false, source: { volume: 'actors' } });
      if (!put.ok) return null;
      b.seen['minutes:' + r.id] = day;
      b.quota.push({ day: day, who: '', from: [], scribe: true });
      b.flights.push({ id: id, who: '', scribe: r.id, day: day, from: day, entry: put.id, items: [] });
      return id;
    }).filter(Boolean).length;
  }
  function flightOf(G, id) { return arr(G.actors && G.actors.flights).filter(function (f) { return f.id === id; })[0] || null; }
  function drop(G, f) {
    var p = M().peek(G, { id: f.who });
    G.actors.flights = G.actors.flights.filter(function (x) { return x !== f; }); // arch-ok TM.Actors 收走落完的这一份
    if (p && p.flight === f.id) delete p.flight;
    delete runtime(G).on[f.id];
  }

  // ─── 调模型：在途的只活在这一局的内存里，账上记着「没回来」，读档照账重发 ───
  function runtime(G) {
    if (_run.world !== G || _run.gen !== gen()) _run = { world: G, gen: gen(), on: {} };
    return _run;
  }
  function slotOf(G, f) { var on = runtime(G).on; return on[f.id] || (on[f.id] = {}); }
  // 读档、月结回滚以后账上那一条换了对象，票要重新领；领过的再领一张只是换新
  function hold(G, f) { if (!f.reply && !f.scribe && TM.Clock && TM.Clock.holdDecision) TM.Clock.holdDecision(G, f.entry); }
  /** 他的回答回来了：放开钟，排到今天下一个时辰落；还没收到东西的，等到收到那天 */
  function answered(G, f, reply) {
    var today = M().today(G), slot = (Number(G.clock && G.clock.shichen) || 0) + 1, at;
    f.reply = reply;
    at = f.from > today ? { day: f.from, shichen: 0 } : slot < SLOTS ? { day: today, shichen: slot } : { day: today + 1, shichen: 0 };
    if (TM.TurnRecorder) at = TM.TurnRecorder.landing(f.id, at);   // 哪一刻落要看模型快慢，录下来才重放得出
    TM.Timeline.reschedule(G, f.entry, Object.assign(at, { payload: { handler: 'actor-land', flight: f.id } }));   // 换过负载，钟就不再等它
  }
  /** 日拍一开头先看：回来的记上账，读档、回滚后丢了的重新等着 */
  function resume(G) {
    if (!on(G) || busy(G)) return;
    arr(G.actors && G.actors.flights).slice().forEach(function (f) {
      var s = slotOf(G, f);
      if (!f.reply && s.reply) answered(G, f, s.reply); else hold(G, f);
    });
  }
  function launch(G, opts) {
    opts = opts || {};
    if (!on(G)) return 0;
    var run = runtime(G), going = Object.keys(run.on).filter(function (k) { return run.on[k].going; }).length, sent = 0;
    if (!hasModel(opts)) { arr(G.actors && G.actors.flights).forEach(function (f) { if (!f.reply && !slotOf(G, f).going) answered(G, f, { ok: false, none: true, why: '没有可用的模型' }); }); return 0; }
    arr(G.actors && G.actors.flights).forEach(function (f) {
      var s = slotOf(G, f), ch = charOf(G, f.who);
      if (f.reply || s.reply || s.going || going >= LIMITS.parallel || !(ch || f.scribe)) return;
      if (TM.TurnRecorder && !TM.TurnRecorder.launching(f.id, M().today(G))) return;
      going++; sent++;
      s.going = true;
      s.promise = Promise.resolve().then(function () { return f.scribe ? TM.ActorMeet.write(G, copy(f), opts) : _think(G, ch, copy(f), opts); }).then(function (r) { return r || { ok: false, why: '没有回音' }; }, function (err) { return { ok: false, why: '调用没成：' + str(err && err.message || err).slice(0, 160) }; })
        .then(function (r) {
          s.going = false;
          if (_run !== run || root.GM !== G) return;
          s.reply = r;
          resume(G);
          launch(G, opts);
        });
    });
    return sent;
  }
  /** 等在途的都回来（测试、重放用） */
  async function whenIdle(G) {
    for (;;) {
      var on = runtime(G).on, wait = Object.keys(on).map(function (k) { return on[k]; }).filter(function (s) { return s.going; });
      if (!wait.length) return;
      await Promise.all(wait.map(function (s) { return s.promise; }));
    }
  }

  // ─── 落下 ───
  function letterOf(G, item) { return /^letter:/.test(item.ref) ? arr(G.letters).filter(function (l) { return l && 'letter:' + l.id === item.ref; })[0] || null : null; }
  // 东西还在他手上没有：信真送到了、没换过字、还没回；礼还等着他收
  function stillHis(G, ch, item) {
    var l = letterOf(G, item), row;
    if (/^letter:/.test(item.ref)) return !!l && l.status === 'delivered' && str(l.content) === (item.said != null ? item.said : item.text) && TM.CourierLetters.canReply(G, l, ch);
    if (item.kind === '来见') return !!TM.Acts.atDoor(G, item.ref, ch);
    if (item.kind === '拟议') return TM.ActorInbox.onDesk(G).some(function (m) { return 'memorial:' + m.id === item.ref && !m._fuchenNiyi; });
    if (item.kind !== '馈赠') return true;
    row = TM.Acts.get(G, item.ref);
    return !!row && row.receipt.give.state === '待收';
  }
  // 想的当口，同一个人为这件事又来了新的：回去重想，一件至多一回
  function overtaken(G, ch, f) {
    var p = M().peek(G, ch);
    return !f.items.some(function (x) { return x.again; }) && f.items.some(function (x) { return x.thread && arr(p && p.inbox).some(function (y) { return y.thread === x.thread; }); });
  }
  function giveBack(G, ch, items) {
    var p = M().of(G, ch);
    p.inbox = items.map(function (x) { return Object.assign({}, x, { again: true }); }).concat(arr(p.inbox));
  }
  TM.Timeline.registerHandler('actor-land', function (G, entry) {
    var f = flightOf(G, str(entry.payload && entry.payload.flight)), ch = f && charOf(G, f.who);
    if (!f) return { applied: false, summary: '已经撤了' };
    if (f.scribe) { drop(G, f); return TM.ActorMeet.land(G, f); }
    if (!ch || !TM.ActorInbox.free(G, ch)) { drop(G, f); return { applied: false, summary: '不由他自己拿主意了' }; }
    if (overtaken(G, ch, f)) { drop(G, f); giveBack(G, ch, f.items); return { applied: false, summary: '又有新的来，重想' }; }
    var held = f.items.filter(function (x) { return stillHis(G, ch, x); });
    drop(G, f);
    if (!held.length) return { applied: false, summary: '东西没到他手里，不必办了' };
    if (!f.reply || !f.reply.ok) {
      M().log(G, { id: f.id, day: M().today(G), who: str(ch.id), name: ch.name, got: held.map(brief), failed: str(f.reply && f.reply.why) || '没有回音', raw: str(f.reply && f.reply.raw), think: str(f.reply && f.reply.think), rows: [] });
      held.forEach(function (x) { if (!local(G, ch, x) && WAITS[x.kind] != null) retry(G, ch, x, !(f.reply && f.reply.none)); });
      return { applied: true, summary: ch.name + '照例应了' };
    }
    land(G, ch, f, held);
    return { applied: true, summary: ch.name + '拿了主意' };
  }, {
    // 依据没了的不进裁判的回案：人还在就把东西还给他重想，人没了就算了
    back: function (G, entry) {
      var f = flightOf(G, str(entry.payload && entry.payload.flight)), ch = f && charOf(G, f.who);
      if (!f) return;
      drop(G, f);
      if (ch && TM.ActorInbox.free(G, ch)) giveBack(G, ch, f.items);
    }
  });
  // 说好几日后办的，到那天他自己去办：办不办得成，那天照实查
  TM.Timeline.registerHandler('actor-do', function (G, entry) {
    var pay = entry.payload, ch = charOf(G, pay.raw.who.id);
    if (!ch || !TM.ActorInbox.free(G, ch)) return { applied: false, summary: '不由他自己拿主意了' };
    var r = TM.Acts.submit(G, pay.raw, { call: pay.call, line: pay.line });
    return { applied: r.ok, summary: r.ok ? '照先前打算的办了' : str(r.whyNot) };
  }, { back: function () { /* 人没了，打算也就算了 */ } });

  function brief(x) { return { kind: x.kind, from: str(x.from && x.from.name), title: x.title, ref: x.ref }; }
  /** 交回来的话里用「件一」这样的记号指手上的东西，换成账上的编号 */
  function deref(items, v) { var m = /^件(\d+)$/.exec(str(v)); return m && items[m[1] - 1] ? items[m[1] - 1].ref : str(v); }

  function land(G, ch, f, held) {
    var reply = f.reply, day = M().today(G), rows = [], p;
    arr(reply.acts).forEach(function (line, i) {
      if (i >= LIMITS.acts) { rows.push({ part: '做', line: i, ok: false, why: '一回至多办' + LIMITS.acts + '件' }); return; }
      if (!line || typeof line !== 'object' || line.bad) { rows.push({ part: '做', line: i, ok: false, why: str(line && line.bad) || '这一行认不得' }); return; }
      var raw = Object.assign({}, line, { who: { id: str(ch.id), name: ch.name }, by: '模型' });   // 原样的那一行在日志里
      delete raw.said;   // 别人说了什么由别人自己说，不许替他写
      if (raw.on) raw.on = deref(f.items, raw.on);
      if (raw.cause) raw.cause = deref(f.items, raw.cause);
      // 手上只有一道疏要拟的，没写是哪一道就是它
      if (raw.kind === '文' && str(raw.sub) === '拟议' && !raw.on) { var desk = held.filter(function (x) { return x.kind === '拟议'; }); if (desk.length === 1) raw.on = desk[0].ref; }
      // 写给来信那个人的，就是回他那封
      if (!raw.cause && (raw.kind === '书' || raw.kind === '文')) {
        var to = [].concat(raw.to || []).map(function (t) { var c = TM.Acts.person(G, t); return c ? str(c.id) : ''; });
        var src = held.filter(function (x) { return /^letter:/.test(x.ref) && to.indexOf(str(x.from.id)) >= 0; })[0];
        if (src) raw.cause = src.ref;
      }
      // 来客还在门上，要见的又正是他，就是见这一位
      if (raw.kind === '见' && !raw.cause) {
        var door = held.filter(function (x) { return x.kind === '来见' && (/^(应见|不见)$/.test(str(raw.sub)) || [].concat(raw.to || []).some(function (t) { var c = TM.Acts.person(G, t); return c && str(c.id) === str(x.from.id); })); })[0];
        if (door) { raw.cause = door.ref; raw.sub = str(raw.sub) === '不见' ? '不见' : '应见'; }
      }
      if (raw.after > 0 && raw.kind !== '批') {
        delete raw.after;
        var later = TM.Timeline.schedule(G, { kind: 'due', afterDays: Math.min(120, Math.round(line.after)), title: ch.name + '打算办的事', basis: [{ type: 'char_alive', charId: str(ch.id), name: ch.name }], payload: { handler: 'actor-do', raw: raw, call: f.id, line: i }, visibility: 'hidden', autoPause: false, source: { volume: 'actors' } });
        rows.push({ part: '做', line: i, ok: later.ok, what: Math.round(line.after) + '日后再办', why: later.ok ? '' : str(later.reason) });
        return;
      }
      var r;
      try { r = TM.Acts.submit(G, raw, { call: f.id, line: i }); } catch (err) { quiet(err, 'submit'); r = { ok: false, whyNot: '没办成' }; }
      rows.push({ part: '做', line: i, ok: r.ok, what: r.ok ? arr(r.did).map(function (d) { return d.what; }).join('、') : '', why: str(r.whyNot), id: str(r.id) });
    });
    // 看过没回的信留在他手上，往后想回还回得了，只是不再催
    held.forEach(function (x) { var l = letterOf(G, x); if (l && l._heldUntilDay == null && TM.CourierLetters.canReply(G, l, ch)) TM.CourierLetters.hold(G, l.id, null, '看过了，没有作复'); });
    var mind = M().settle(G, ch, reply, f.id, f);
    p = M().of(G, ch);
    p.landed = day;
    if (G.actors.floor) Object.keys(G.actors.floor.woke).forEach(function (k) { arr(G.actors.floor.woke[k]).forEach(function (w) { if (w.who === str(ch.id)) w.done = true; }); });
    M().log(G, { id: f.id, day: day, who: str(ch.id), name: ch.name, got: held.map(brief), raw: str(reply.raw), think: str(reply.think), inner: str(reply.inner), rows: rows.concat(mind.rows), lost: mind.lost, begun: f.day });
  }

  // ─── 本地判断：没分到名额的。代码不读正文，所以只做常例写明的、和不替他拿主意的几样；回 null 是该他自己定 ───
  var POLITE = {
    热: ['得书甚慰。所言之事都记下了，得便当面再叙。', '来书读过几遍，挂念得很。所托的事容我想想，有了眉目再告。'],
    平: ['来书收悉，所言已知。容我斟酌，再作区处。', '书已到。此间事杂，先复数语，余事后详。'],
    冷: ['来书已阅。此间事繁，未能详复。', '书到了。所言各有难处，不便多说。']
  };
  function above(G, ch) { var s = TM.Seat && TM.Seat.of(str(ch.id), G); return arr(s && s.accountability && s.accountability.superiors).map(function (x) { return charOf(G, x.id); }).filter(Boolean)[0] || null; }
  function proxy(G, ch, from) {
    var s = TM.Seat && TM.Seat.of(str(ch.id), G);
    return arr(s && s.charges && s.charges.subordinates).map(function (x) { return charOf(G, x.id); }).filter(function (c) { return c && c !== from && TM.ActorInbox.free(G, c); })[0] || null;
  }
  function local(G, ch, item) {
    var HOWS = M().HOWS[item.kind], from = charOf(G, item.from && item.from.id), rule, d, l, boss, r = null;
    if (!HOWS || !stillHis(G, ch, item)) return null;
    rule = M().standing(G, ch, item);
    l = letterOf(G, item);
    d = TM.NPC.LocalAI.respond(ch, item, { from: from, rule: rule, held: l && l._heldTimes });
    if (!d) return null;                                         // 该他自己定的，等下一回问他
    function act(raw) { return TM.Acts.submit(G, Object.assign({ who: { id: str(ch.id), name: ch.name }, by: '本地判断', cause: item.ref }, raw), { call: 'local:' + item.id, line: act.n = (act.n || 0) + 1 }); }
    function decline(why) { return TM.CourierLetters.declineReply(G, l.id, { actor: ch, reason: why }); }
    var clip = item.text.length > 60 ? item.text.slice(0, 60) + '…' : item.text;
    if (d.how === '客套') r = from && act({ kind: '书', to: [{ id: from.id, name: from.name }], text: POLITE[d.tone][d.seed % POLITE[d.tone].length] });
    else if (d.how === '不回') r = decline(d.why);
    else if (d.how === '转托') {
      boss = proxy(G, ch, from);
      if (boss) { r = act({ kind: '书', to: [{ id: boss.id, name: boss.name }], cause: '', text: '转来' + item.from.name + '一书：「' + clip + '」烦替我斟酌着办。' }); if (r.ok) decline('已转托' + boss.name); }
      else r = decline('手边没有可托的人，暂且放下');
    } else if (d.how === '照办' || d.how === '打折扣') {
      act(d.how === '照办' ? { kind: '自由', title: '照来文办理', text: '照' + item.from.name + '来文办理：「' + clip + '」' }
        : { kind: '自由', secret: true, title: '办得打了折扣', text: '只拣应付得过去的办：「' + clip + '」', lie: { truth: '只应付了几分', to: item.from.name, claim: '已照来文办理' } });
      r = from && act({ kind: '文', sub: '呈文', to: [{ id: from.id, name: from.name }], text: '来文已到，遵照办理。' });
    } else if (d.how === '拖' || d.how === '压下') r = TM.CourierLetters.hold(G, l.id, M().today(G) + (d.how === '拖' ? 5 : 10), d.why);
    else if (d.how === '准' || d.how === '驳') r = act({ kind: '批', on: item.ref, verdict: d.how, text: d.how === '准' ? '照所请办理。' : '所请未便照准。' });
    else if (d.how === '转呈') {
      boss = above(G, ch);
      r = boss && boss !== from ? act({ kind: '批', on: item.ref, verdict: '转呈', to: [{ id: boss.id, name: boss.name }] }) : TM.CourierLetters.hold(G, l.id, M().today(G) + 10, '没有上官可转，先压着');
    } else if (d.how === '不见') r = act({ kind: '见', sub: '不见' });
    else r = act({ kind: '动', sub: d.how === '收' ? '签收' : '拒收', to: from ? [{ id: from.id, name: from.name }] : [], cause: item.ref });
    // 办不下去的（关着、丁忧、路断）放一放再看，不当没收到
    if ((!r || !r.ok) && l && TM.CourierLetters.canReply(G, l, ch)) TM.CourierLetters.hold(G, l.id, M().today(G) + 10, '眼下办不了');
    return d.how;
  }

  // ─── 日拍里的这一步 ───
  /**
   * 今天的件、名额、起算、本地判断。一日走一遍，所以一个人一日至多起算一回。
   *opts.timeline 今天时间线的结果；opts.call 有没有模型可用看它和密钥。
   * 只做账，不等模型；起算了的等 launch 发出去。
   */
  function day(G, today, opts) {
    opts = opts || {};
    if (!on(G)) return null;
    var b = M().book(G), out = { day: today, received: 0, started: 0, local: 0, waiting: 0 }, model = hasModel(opts), I = TM.ActorInbox;
    b.quota = spent(b, today);
    M().tidy(G);
    if (TM.Knowing) TM.Knowing.day(G, today);
    arr(G.ensouled).slice().forEach(function (r) { var ch = charOf(G, r.characterId); if (!ch || ch.alive === false || ch.dead) { G.ensouled = G.ensouled.filter(function (x) { return x !== r; }); if (typeof root.addEB === 'function') root.addEB('人物', (r.name || '此人') + '已不在人世，赋予的人格随之了结'); } }); // arch-ok TM.Actors 管赋予人格的名单
    var watch = cast(G, b, today).ids.map(function (id) { return charOf(G, id); }).concat(leaders(G).map(function (x) { return x.ch; }), arr(G.ensouled).map(function (r) { return charOf(G, r.characterId); })).filter(function (c, i, all) { return c && all.indexOf(c) === i; });
    I.collect(G, today, { timeline: opts.timeline, watch: watch }).forEach(function (x) { put(G, x.ch, x.item); out.received++; });
    wakeForFloor(G, b, today, opts);
    routine(G, b, today, opts);

    var rows = Object.keys(b.people).map(function (id) {
      var p = b.people[id], c = charOf(G, id), items;
      p.inbox = arr(p.inbox).filter(function (x) { return WAITS[x.kind] === 0 ? I.afoot(G, x) : !x.waited || !c || stillHis(G, c, x); });   // 等着的时候差事了结了、文书已经批过了，不必再问他
      items = p.flight ? [] : p.inbox.filter(function (x) { return x.day <= today && !(x.rest > today); });
      return items.length ? { ch: c, p: p, items: items, rank: rankOf(items), old: Math.min.apply(null, items.map(function (x) { return x.day; })) } : null;
    }).filter(Boolean).sort(function (a, c) { return a.rank - c.rank || a.old - c.old || (a.p.lastDay || -999) - (c.p.lastDay || -999) || (str(a.ch && a.ch.id) < str(c.ch && c.ch.id) ? -1 : 1); });
    rows.forEach(function (x) {
      var ch = x.ch, p = x.p, isSoul, floor, over;
      if (!ch || !I.free(G, ch)) { p.inbox = []; return; }
      isSoul = soul(G, ch);
      floor = x.items.some(function (i) { return i.kind === '保底'; });
      // 同一对人来回太多的转本地；别的件还照想
      var tired = isSoul ? [] : x.items.filter(function (i) { return i.from && str(i.from.id) && !byPlayer(G, i) && pairs(b, today, str(ch.id), str(i.from.id)) >= LIMITS.pair; }), rest = x.items.filter(function (i) { return tired.indexOf(i) < 0; });
      over = floor && !isSoul && used(b, today) >= LIMITS.quota;
      // 本地不会应的搭着这一回一起问；等了几日的旧事不占冲着人来的那几次
      var ask = rest.concat(tired.filter(function (i) { return waits(G, ch, i); })).slice(0, LIMITS.inbox), rank = rankOf(rest);
      if (rank === 2 && rest.every(function (i) { return i.waited; })) rank = 3;
      if (model && rest.length && (isSoul || floor || afford(b, today, str(ch.id), rank)) && start(G, b, ch, ask, today, { soul: isSoul, over: over })) {
        out.started++;
        tired = tired.filter(function (i) { return ask.indexOf(i) < 0; });
        rest = rest.filter(function (i) { return ask.indexOf(i) < 0; });
      }
      tired.concat(rest).forEach(function (i) {
        if (waits(G, ch, i)) {
          if (WAITS[i.kind] && today - i.day >= WAITS[i.kind]) pass(G, ch, i, '等了' + WAITS[i.kind] + '日没轮上，过了时候');
          else { i.waited = true; out.waiting++; }
          return;
        }
        if (model && byPlayer(G, i) && today - i.day < LIMITS.patient) { i.waited = true; out.waiting++; return; }
        if (out.local >= LIMITS.local && M().HOWS[i.kind]) { out.waiting++; return; }
        p.inbox = p.inbox.filter(function (y) { return y !== i; });
        if (local(G, ch, i)) out.local++;
      });
    });
    if (model) out.minutes = scribe(G, b, today);
    // 路上的信趁早想：手上没别的事、名额还宽的收信人
    if (model) I.coming(G, today, LIMITS.early).forEach(function (x) {
      var p = M().of(G, x.ch);
      if (p.flight || fresh(p) || b.seen[x.item.id] != null || (!byPlayer(G, x.item) && pairs(b, today, str(x.ch.id), str(x.item.from.id)) >= LIMITS.pair) || !(soul(G, x.ch) || afford(b, today, str(x.ch.id), 1))) return;
      if (start(G, b, x.ch, [x.item], today, { early: true, soul: soul(G, x.ch) })) { b.seen[x.item.id] = today; out.started++; }
    });
    return out;
  }

  /** 玩家附身、离开：来的那位手上在想的作废；走的那位由代码写一份交接 */
  function possessed(G, from, to) {
    if (!on(G)) return;
    if (from) M().leave(G, from);
    if (!to) return;
    arr(M().book(G).flights).filter(function (f) { return f.who === str(to.id); }).forEach(function (f) { TM.Timeline.cancel(G, f.entry, '改由玩家拿主意'); drop(G, f); });
    M().enter(G, to);
  }

  /**
   * 哪些人、哪些势力已经自己拿过主意了：裁判开卷前就不必再替他们想（tm-referee-movers.js）。
   * people：玩家这一方有名有姓的人一概归这里；sides：上次推演以来，主事人自己动过的势力。
   */
  function taken(G) {
    if (!on(G) || !hasModel()) return { people: false, sides: {} };
    var since = Number(G.clock.lastInferenceDay) || 0, sides = {};
    leaders(G).forEach(function (x) { var p = M().peek(G, x.ch); if (p && p.landed != null && p.landed >= since) sides[x.fac.name] = true; });
    return { people: true, sides: sides };
  }
  /** 名额用到哪了：给界面看 */
  function usage(G) {
    var b = G && G.actors, day = G ? M().today(G) : 0;
    if (!b) return { on: on(G), quota: LIMITS.quota, used: 0, over: 0, souls: 0, thinking: 0 };
    return { on: on(G), quota: LIMITS.quota, used: used(b, day), over: spent(b, day).filter(function (q) { return q.over; }).length, souls: spent(b, day).filter(function (q) { return q.soul; }).length, minutes: spent(b, day).filter(function (q) { return q.scribe; }).length, thinking: b.flights.filter(function (f) { return !f.reply; }).length };
  }

  // 读了档进来，存的时候还在想的接着去问，不等下一次日拍；这时还认不出密钥的，留到日拍再说。排在时钟换局之后
  if (root.GameHooks && typeof root.GameHooks.on === 'function') root.GameHooks.on('enterGame:after', function () { try { resume(root.GM); if (hasModel()) launch(root.GM); } catch (err) { quiet(err, 'enter'); } }, 90);

  TM.Actors = {
    version: 1, LIMITS: LIMITS, FLOORS: FLOORS, on: on, day: day, resume: resume, launch: launch, whenIdle: whenIdle, setThinker: function (fn) { _think = typeof fn === 'function' ? fn : null; },
    ensoul: ensoul, unsoul: unsoul, estimate: estimate, possessed: possessed, hand: hand, chargeOf: chargeOf, witnessOf: witnessOf, taken: taken, usage: usage, floors: floors
  };
})(typeof window !== 'undefined' ? window : globalThis);
