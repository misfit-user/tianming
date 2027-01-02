// tm-knowing.js — 所知：天下、地域、亲历、心思四层，一个读法（推演两分·消1，tuiyan-liangfen.md 第六章）
//
// 管两本账，都在 GM.knowing 里，只有这里写：
//   news  消息册：哪天从哪里传出、传多远（县、省、国、天下）。谁听没听说不记，照路程现算；
//   known 知情账：不公开的事，谁知道、怎么知道的、听谁说的、哪天起。
// 另记各人去过哪里（at、trail），他在哪儿听到的就算他听到了，换了地方不忘。
//
// 规矩：
//   · 读只从 TM.Knowing.of 读。天下、地域是这里算的；亲历、心思照读 TM.OwnRecord，不另抄一份。
//   · 程序不认字：传多远、是明是暗、谁知道，都由写的人（裁判、行动单）写明，这里不看正文猜。
//   · 外省传来的注明是辗转听说，正文一字不改；信几分由听的人自己拿主意。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.Knowing) return;

  // 〔初值〕消息册留 400 条、120 日；一处议论 30 日，过后才来的人听不到了；地方消息比驿递慢一半
  var LIMITS = { news: 400, known: 400, days: 120, fresh: 30, stays: 8, slow: 1.5 };
  var REACH = ['县', '省', '国', '天下'];
  var SIZES = { 小: '县', 中: '省', 大: '国' };            // 行动单上写的大小

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clip(v, n) { v = str(v).replace(/\s+/g, ' '); return v.length > n ? v.slice(0, n) + '…' : v; }
  function quiet(err, at) { if (TM.errors && TM.errors.captureSilent) TM.errors.captureSilent(err, 'knowing:' + at); }
  function now(G) { return TM.SimTime && typeof TM.SimTime.now === 'function' ? Number(TM.SimTime.now(G)) || 0 : ((Number(G && G.turn) || 1) - 1) * 30; }
  function person(G, ref) { return obj(ref) && arr(G.chars).indexOf(ref) >= 0 ? ref : TM.Acts.person(G, ref); }

  function book(G) {
    if (!obj(G.knowing)) G.knowing = { v: 1, seq: 0, news: [], known: [], at: {}, trail: {} }; // arch-ok TM.Knowing 是消息册和知情账的主人
    return G.knowing;
  }
  function peek(G) { return obj(G && G.knowing) ? G.knowing : { news: [], known: [], at: {}, trail: {} }; }

  // ─── 地方：一处在哪个县、哪个省、归哪一国 ───
  var _map = {};
  function map(G) {
    var day = Math.floor(now(G));
    if (_map.tree && _map.tree === G.adminHierarchy && _map.day === day) return _map;
    var m = _map = { tree: G.adminHierarchy, day: day, tile: {}, unit: {}, spot: {}, road: {} };
    Object.keys(obj(G.adminHierarchy) ? G.adminHierarchy : {}).forEach(function (k) {
      var side = G.adminHierarchy[k], fac = arr(G.facs).filter(function (f) { return f && (str(f.id) === str(side && side.factionId) || str(f.id) === k || str(f.name) === k || (k === 'player' && f.isPlayer)); })[0];
      (function walk(list, top, path) {
        arr(list).forEach(function (d) {
          if (!obj(d)) return;
          var info = { unit: str(d.id || d.name), top: top || str(d.id || d.name), topName: top ? path : str(d.name), side: str(fac && fac.id) || k };
          m.unit[info.unit] = info;
          arr(d.mappedRegions).concat(d.mapRegionId || []).forEach(function (r) { m.tile[str(r)] = info; });
          walk(arr(d.children).concat(arr(d.divisions)), info.top, info.topName);
        });
      })(side && side.divisions, '', '');
    });
    return m;
  }
  // 认得到一块的给全；只认得到一省（「陕西」）或一国的，给到那一级；认不出的空着，只比地名
  function spot(G, place) {
    var m = map(G), key = str(place), tiles = [], got, all;
    if (!key || m.spot[key]) return m.spot[key] || {};
    try { tiles = root.TMMapLocations && root.TMMapLocations.placeRegionIds ? arr(root.TMMapLocations.placeRegionIds(key, G)) : []; } catch (err) { quiet(err, 'tiles'); }
    all = tiles.map(function (r) { return m.tile[str(r)]; }).filter(Boolean);
    if (!all.length && TM.FieldPipes) { var d = TM.FieldPipes.resolveDivision(G, key).div; if (d && m.unit[str(d.id || d.name)]) all = [m.unit[str(d.id || d.name)]]; }
    got = all[0] || {};
    function same(k) { return all.every(function (x) { return x[k] === got[k]; }); }
    return (m.spot[key] = all.length ? { top: same('top') ? got.top : '', topName: same('top') ? got.topName : '', side: same('side') ? got.side : '' } : {});
  }
  function near(a, b) { return !!a && !!b && (a === b || (typeof root._isSameLocation === 'function' && root._isSameLocation(a, b))); }
  function road(G, from, to) {
    var m = map(G), k = from + '>' + to;
    if (!from || !to || typeof root.calcLetterDays !== 'function') return 0;
    if (m.road[k] == null) { try { m.road[k] = near(from, to) ? 0 : root.calcLetterDays(from, to, 'normal'); } catch (err) { quiet(err, 'road'); m.road[k] = 5; } }
    return m.road[k];
  }
  function sideOf(G, ch) { var f = arr(G.facs).filter(function (x) { return x && (ch.factionId ? str(x.id) === str(ch.factionId) : str(x.name) === str(ch.faction)); })[0]; return str(f && f.id) || str(ch.factionId || ch.faction); }
  function courtOf(G, side) {
    var me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null, home = me && sideOf(G, me), f = arr(G.facs).filter(function (x) { return x && str(x.id) === side; })[0], lead = f && person(G, f.leaderId || f.leaderCharacterId || f.leader);
    return (!side || side === home) && str(G._capital) ? str(G._capital) : str(f && f.capital) || str(lead && lead.location) || str(G._capital || (me && me.location));
  }

  // ─── 写：消息册、知情账 ───
  /**
   * 传出一条消息。spec：{reach 县省国天下, at 从哪里, text, subject, day, side 说的是哪一方, source:{kind, ref}, first:[最先知道的人]}。
   * 同一处同一句话还在传的不重立。
   */
  function publish(G, spec) {
    var b = book(G), text = str(spec && spec.text), at = str(spec && spec.at), day = spec && spec.day != null ? Number(spec.day) : now(G);
    if (!text) return { ok: false, why: '没有写是什么消息' };
    if (!at) return { ok: false, why: '没有写从哪里传出' };
    if (REACH.indexOf(spec.reach) < 0) return { ok: false, why: '传多远只有' + REACH.join('、') };
    var had = b.news.filter(function (n) { return n.text === text && n.at === at && n.reach === spec.reach; })[0];
    if (had) return { ok: true, duplicate: true, id: had.id };
    var row = { id: 'news-' + (++b.seq), reach: spec.reach, at: at, side: str(spec.side) || spot(G, at).side || '', day: day, text: text, subject: str(spec.subject), source: { kind: str(spec.source && spec.source.kind), ref: str(spec.source && spec.source.ref) } };
    var first = arr(spec.first).map(function (w) { return person(G, w); }).filter(Boolean).map(function (c) { return str(c.id); });
    if (first.length) row.first = first;
    b.news.push(row);
    b.news = b.news.slice(-LIMITS.news);
    return { ok: true, id: row.id };
  }
  /**
   * 让人知道一件不公开的事。spec：{what, to:[人], from 谁说的, how 怎么知道的, secret, day, source}。
   * 同一件事再有人知道，添在原来那条上；说出去的那位自己也得知道，原先没记他的先补上。
   */
  function learn(G, spec) {
    var b = book(G), what = str(spec && spec.what), day = spec && spec.day != null ? Number(spec.day) : now(G), from = spec && spec.from ? person(G, spec.from) : null;
    var to = arr(spec && spec.to).map(function (w) { return person(G, w); }).filter(Boolean);
    if (!what || !to.length) return { ok: false, why: !what ? '没有写是什么事' : '认不出让谁知道' };
    var row = b.known.filter(function (k) { return k.what === what; })[0], added = [];
    if (!row) { row = { id: 'known-' + (++b.seq), what: what, secret: spec.secret !== false, day: day, source: { kind: str(spec.source && spec.source.kind), ref: str(spec.source && spec.source.ref) }, knowers: [] }; b.known.push(row); b.known = b.known.slice(-LIMITS.known); }
    function add(ch, how, by) {
      if (row.knowers.some(function (k) { return k.id === str(ch.id); })) return;
      row.knowers.push({ id: str(ch.id), name: str(ch.name), how: how, from: by ? { id: str(by.id), name: str(by.name) } : null, day: day });
      added.push(str(ch.name));
    }
    if (from && to.indexOf(from) < 0) add(from, '亲历', null);
    to.forEach(function (ch) { add(ch, str(spec.how) || (from ? '听说' : '得知'), from === ch ? null : from); });
    return { ok: true, id: row.id, added: added, duplicate: !added.length };
  }

  /** 每日一步：谁换了地方记一笔，过了期的消息收掉 */
  function day(G, today) {
    var b = book(G);
    arr(G.chars).forEach(function (c) {
      if (!c || c.alive === false || c.dead || !str(c.id)) return;
      var id = str(c.id), at = c._travelTo ? '' : str(c.location), was = b.at[id], row = b.trail[id];
      if (was === at) return;
      b.at[id] = at;
      if (was === undefined) return;                                  // 头一回见他，从前在哪儿不知道，只当一直在这里
      if (!row) row = b.trail[id] = was ? [{ at: was }] : [];
      if (was && row.length) row[row.length - 1].till = today;
      if (at) row.push({ at: at, from: today });
      b.trail[id] = row.filter(function (s) { return s.till == null || s.till > today - LIMITS.days; }).slice(-LIMITS.stays);
    });
    if (b.news.length && b.news[0].day <= today - LIMITS.days) b.news = b.news.filter(function (n) { return n.day > today - LIMITS.days; });
  }
  function stays(G, ch) {
    var here = ch._travelTo ? '' : str(ch.location), rows = arr(peek(G).trail[str(ch.id)]), last = rows[rows.length - 1];
    if (!rows.length) return here ? [{ at: here }] : [];
    return here && !(last && last.till == null && last.at === here) ? rows.concat([{ at: here, from: now(G) }]) : rows;      // 今日才到、日拍还没走到的
  }

  // ─── 读 ───
  // 消息册之外，行动单上的消息、明发的诏令、上回的大事，都从原来那本账读，不抄进来
  function rows(G, ch) {
    var out = peek(G).news.slice(), me = TM.Player && TM.Player.getCharacter ? TM.Player.getCharacter(G) : null, mine = me ? sideOf(G, me) : '', court = courtOf(G, mine), last = arr(G.shijiHistory).slice(-1)[0];
    if (last && str(last.shizhengji)) out.push({ id: 'shiji', reach: '天下', at: court, side: mine, day: Number(G.clock && G.clock.lastInferenceDay) || 0, text: clip(last.shizhengji, 700), lead: '近来的大事：' });
    arr(G.acts && G.acts.rows).forEach(function (r) {
      if (!r || !r.receipt || !r.receipt.ok || r.secret || r.who.id === str(ch.id)) return;
      if (r.kind === '文' && r.sub === '诏令' && r.args && r.args.carries) { var c = person(G, r.who), side = c ? sideOf(G, c) : mine, f = arr(G.facs).filter(function (x) { return x && str(x.id) === side; })[0]; out.push({ id: r.id, reach: '天下', at: r.at || courtOf(G, side), side: side, day: r.day, text: (side === sideOf(G, ch) ? '' : str(f && f.name)) + '颁令：' + clip(r.text, 160) }); return; }
      if (arr(r.knowers).some(function (k) { return k.id === str(ch.id); })) return;                                                             // 当事的人是亲历，不必再当消息听一遍
      arr(r.receipt.news).forEach(function (n, i) { if (n && str(n.text)) out.push({ id: r.id + ':' + i, reach: REACH.indexOf(n.reach) >= 0 ? n.reach : SIZES[n.size] || '省', at: n.place || r.at, day: n.day || r.day, text: n.text }); });
    });
    return out;
  }
  /** 这条消息他哪天、在哪儿听到的；没传到是 null。县里的只在当地，省里的到一省，国里的到一国 */
  function reached(G, n, where, today, id) {
    if (arr(n.first).indexOf(id) >= 0 && n.day <= today) return { day: n.day, at: '', days: 0 };
    var from = spot(G, n.at), side = n.side || from.side;
    for (var i = 0; i < where.length; i++) {
      var s = where[i], to = spot(G, s.at), here = near(n.at, s.at), days, at;
      if (!here && (n.reach === '县' || (n.reach === '省' && !(from.top && from.top === to.top)) || (n.reach === '国' && !(side && side === to.side)))) continue;
      days = here ? 0 : road(G, n.at, s.at) * (n.reach === '天下' && side && side === to.side ? 1 : LIMITS.slow);
      at = Math.max(n.day + days, s.from || 0);
      if (at > today || (s.till != null && at >= s.till) || at > n.day + days + LIMITS.fresh) continue;
      return { day: at, at: s.at, days: days, far: !here && !(from.top && from.top === to.top) };
    }
    return null;
  }
  /**
   * 一个人所知。opts：{world, day, limit}
   * → {world:[], local:[]} 各条 {id, text, day 起日, heardDay, heardAt, far}，由旧到新；lived、mind 是 TM.OwnRecord 里他的亲历和心思
   */
  function of(ref, opts) {
    opts = opts || {};
    var G = opts.world || root.GM, ch = G && person(G, ref), today = opts.day != null ? Number(opts.day) : G ? now(G) : 0, out = { world: [], local: [], lived: [], mind: [] };
    if (!ch) return null;
    var where = stays(G, ch), here = ch._travelTo ? '' : str(ch.location), own = TM.OwnRecord ? TM.OwnRecord.of(G, ch) : [];
    rows(G, ch).forEach(function (n) {
      var got = reached(G, n, where, today, str(ch.id));
      if (!got) return;
      var wide = n.reach === '天下', back = got.at && here && !near(got.at, here), far = !wide && !!got.far;
      out[wide ? 'world' : 'local'].push({
        id: n.id, day: n.day, heardDay: got.day, heardAt: got.at, far: far,
        text: n.lead ? n.lead + n.text : '第' + Math.round(n.day) + '日，' + (back ? '在' + got.at + '时听说，' : '') + (!wide && got.days > 0 ? n.at + '传来' + (far ? '（辗转听说，未必确实）' : '') + '：' : '') + n.text
      });
    });
    ['world', 'local'].forEach(function (k) {
      out[k].sort(function (a, b) { return a.heardDay - b.heardDay || a.day - b.day; });
      if (!opts.limit) return;
      var big = out[k].filter(function (n) { return n.id === 'shiji'; }), rest = out[k].filter(function (n) { return n.id !== 'shiji'; });
      out[k] = big.concat(rest.slice(-opts.limit));
    });
    own.forEach(function (e) { out[e.layer].push(e); });
    return out;
  }
  /** 直接告诉了谁、谁察觉了、谁最先听到：演员的收件箱照它叫醒人。说出去的那位自己早知道，不算 */
  function told(G) {
    var out = [];
    peek(G).known.forEach(function (r) { r.knowers.forEach(function (k) { if (k.how !== '亲历') out.push({ id: r.id, to: k.id, from: k.from, day: k.day, text: r.what }); }); });
    peek(G).news.forEach(function (n) { arr(n.first).forEach(function (id) { out.push({ id: n.id, to: id, from: null, day: n.day, text: n.text }); }); });
    return out;
  }
  /** 一件还没进消息册的事（某人殁了），传没传到他那里：回 {day, at} 或 null */
  function heardOf(G, ch, n, today) { return reached(G, Object.assign({ reach: '天下' }, n), stays(G, ch), today != null ? today : now(G), str(ch.id)); }
  /** 两处地方在不在同一省 */
  function sameProvince(G, a, b) { var x = spot(G, a), y = spot(G, b); return near(a, b) || !!(x.top && x.top === y.top); }
  // 知情账里有他的那几条，是他的亲历：哪个场合扮他都读得到
  function ownKnown(G, ch) {
    return peek(G).known.map(function (r) {
      var k = r.knowers.filter(function (x) { return x.id === str(ch.id); })[0];
      return k && { ref: r.id, day: k.day, mine: false, via: k.how, from: k.from && k.from.name, head: k.from ? '' : '得知', text: r.what, mark: r.secret ? '外人不知道' : '', knowers: r.knowers };
    }).filter(Boolean);
  }
  if (TM.OwnRecord && typeof TM.OwnRecord.register === 'function') TM.OwnRecord.register('known', ownKnown);

  // ─── 裁判发的消息落在这里 ───
  // rumor 是暗事：只有写明的那几位知道；world 从那一方的京城上邸报；local 照写明的远近
  function fromReferee(G, m) {
    var said = person(G, m.origin), fac = arr(G.facs).filter(function (f) { return f && (str(f.name) === str(m.origin) || str(f.id) === str(m.origin)); })[0], source = { kind: '裁判', ref: str(m.matter) }, got;
    if (m.layer === 'rumor') {
      got = learn(G, { what: m.text, to: m.seeds, from: said, secret: true, how: said ? '听说' : '察觉', source: source });
      return got.ok ? { ok: true, duplicate: got.duplicate, note: got.duplicate ? '' : '知道的人：' + got.added.join('、') } : { ok: false, reason: got.why };
    }
    var at = said ? str(said.location) : fac ? courtOf(G, str(fac.id)) : str(m.origin), side = fac ? str(fac.id) : said ? sideOf(G, said) : spot(G, at).side, known = at && (fac || said || spot(G, at).side), reach = m.layer === 'world' ? '天下' : REACH.indexOf(m.reach) >= 0 ? m.reach : m.size <= 1 ? '县' : m.size <= 3 ? '省' : '国';
    if (!known || m.layer === 'world') at = courtOf(G, known ? side : '');
    got = publish(G, { reach: reach, at: at, side: known ? side : '', text: m.text, subject: m.subject, first: m.seeds, source: source });
    return got.ok ? { ok: true, duplicate: got.duplicate, note: '从' + at + '传出，' + { 县: '只在当地', 省: '传到本省', 国: '传到一国', 天下: '天下都会知道' }[reach] + '，远处照路程到' } : { ok: false, reason: got.why };
  }
  if (TM.Referee && TM.Referee.Writes && typeof TM.Referee.Writes.setMessageSink === 'function') TM.Referee.Writes.setMessageSink(fromReferee);

  TM.Knowing = { LIMITS: LIMITS, publish: publish, learn: learn, day: day, of: of, told: told, heardOf: heardOf, sameProvince: sameProvince };
})(typeof window !== 'undefined' ? window : globalThis);
