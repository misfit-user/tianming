// tm-referee-write-office.js — 裁判的写口「官职」（推演两分·推2-3 人事）
//
// 一个人的官：任命（卸了原职就新职，起复、升调都用它）、兼任（原职照留）、罢免（写 post 只免那一职，不写免去全部；
// 免了以后可接着致仕、下狱、流放）。各方一样办：朝廷的官册、各势力自己的官树，都按势力和官位认准那一座。
//
// 为什么不折成 office_assignments 走主写回：那条路认官位靠「名字里有没有这几个字」，「首辅·建极殿大学士」这样的座名还会照「·」
// 拆成两个官各任一次，满员时顶掉谁由代码挑。这里照玩家在官制面板上任免的那几件（tm-office-system.js 的占员、卸任、官衔、官库交割）
// 直接落到认准的那一座，整笔一次原子写，落完再读官册核一遍：人不在座上、原职没卸净，整笔撤回，回执照实说没落。
//   座位：官位编号、「内阁首辅」这样的叫法都认；几座都对得上的列候选不猜；满员的要写明顶替谁；
//     官册里没有的差遣、加衔，写 offRoll 只记在官衔上。
//   人：照编号认，别方的人要先改投；在押的起用即出狱，流放、致仕的起用即召回；被俘的先俘还；一方之主不在任免之列。
//   赴任：人不在任所的启程（到了只报到，不再授一次职）。兵权、心里怎么想、天下知不知道，各用各的写口。
// 先看后写：「seat:…」这座现在谁在任、缺几员，「post:编号」这人现在什么官。
// 结案核：令里要任免的人、经过里写了任免的人，照官册核；下狱、流放、致仕照人物现状核。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-office.js 要装在 tm-referee-writes.js 之后');

  var KINDS = ['任命', '兼任', '罢免'];
  var AFTER = { '致仕': '_retired', '下狱': '_imprisoned', '流放': '_exiled' };
  var OFFROLL_MAX = 24;
  var WHY = { 'native-appointment-authority-denied': '这一座的任免不归这一方', 'native-appointment-dead': '人已不在',
    'native-salary-account-missing': '这一座没有发俸的账户', 'character-stable-id-missing': '这人没有编号，官册记不了',
    'duplicate-character-id': '名册里有人和他重号，官册分不清', 'character-not-found': '名册里没有这人' };

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason + '。这笔不落' } }; }
  function same(text) { return { stop: { ok: true, changed: false, text: text } }; }
  function squish(s) { return str(s).replace(/[（(][^（）()]*[）)]/g, '').replace(/[\s·・、]/g, ''); }

  // ─── 官册：哪一方、哪一座 ───
  // 朝廷那棵树归谁，照开局归属认（换扮以后不因玩家是谁而变），跟各方账、官的只读查询一个认法
  function rolls(g) {
    var H = TM.OfficeHolderState, B = TM.FactionBooks;
    if (!H || !B) throw new Error('官册没装上（TM.OfficeHolderState、TM.FactionBooks）');
    var native = g.startContext && g.startContext.schemaVersion === 'tm-start-context/1', scopes;
    if (native) scopes = H.scopes({ startContext: g.startContext, nativeWorld: { offices: g.nativeWorld && g.nativeWorld.offices } });
    else {
      var owner = B.storageOwner(g);
      scopes = H.scopes({ playerInfo: { factionId: owner.ok ? owner.faction : '' }, officeTree: owner.ok ? g.officeTree : null, facs: g.facs });
    }
    var out = [], used = Object.create(null);
    scopes.forEach(function(s) {
      if (!s.organizationId) return;
      H.walk(s.tree, function(pos, node, path) {
        var key = s.organizationId + '|' + path;
        used[key] = (used[key] || 0) + 1;
        if (used[key] > 1) key += '~' + used[key];
        out.push({ key: key, fac: s.organizationId, pos: pos, node: node, court: s.source !== 'faction' });
      });
    });
    return out;
  }
  function live(g, row) {
    var p = row.pos;
    return p.enabled !== false && p.status !== 'abolished' && !(p.expiresTurn != null && g.turn >= p.expiresTurn);
  }
  function seatName(row) {
    var dept = str(row.node.name), name = str(row.pos.name);
    return (dept && squish(name).indexOf(squish(dept)) !== 0 ? dept + '·' : '') + name;
  }
  // 谁在任、几员、缺几员：姓名未详的在任者另记
  function holdersOf(g, row) {
    var r = TM.OfficeHolderState.read(g, row.pos);
    return { chars: r.characters.map(function(h) { return h.char; }), size: r.establishedCount, free: r.vacancyCount,
      unnamed: Math.max(0, r.actualCount - r.characters.length) };
  }
  function seatText(g, row) {
    var h = holdersOf(g, row), who = h.chars.map(function(c) { return str(c.name); });
    if (h.unnamed) who.push('姓名未详 ' + h.unnamed + ' 员');
    return seatName(row) + (row.pos.id ? '〔' + row.pos.id + '〕' : '') + '：' + (who.length ? '在任 ' + who.join('、') : '无人在任') +
      '（定员 ' + h.size + '，缺 ' + h.free + '）';
  }
  function seatsOf(g, ch, rows) {
    return (rows || rolls(g)).filter(function(row) { return holdersOf(g, row).chars.indexOf(ch) >= 0; });
  }
  // 身上还算数的官衔：写着已罢、致仕、前某官的不算
  function activeTitles(ch) {
    return global._offGetCharOfficeTitles(ch).filter(function(t) {
      return !global._offIsFormerTitle(t) && !/罢|归乡|丁忧|守制/.test(t);
    });
  }
  // 叫法和座名对得上几分：1 是同一个名字，2 是座名里的一段（「首辅·建极殿大学士」的首辅，前头可带衙门），3 是互相包含；对不上回 0
  function likeness(row, post) {
    var want = squish(post), name = squish(row.pos.name), dept = squish(row.node.name);
    if (!want || !name) return 0;
    if (str(row.pos.id) === str(post) || row.key === str(post)) return 1;
    if (want === name || want === dept + name) return 1;
    var depts = str(row.node.name).split(/[·・（(）)、]/).map(squish).filter(Boolean).concat(dept);
    var parts = str(row.pos.name).replace(/[（(][^（）()]*[）)]/g, '').split(/[·・、]/).map(squish).filter(function(s) { return s.length > 1; });
    if (parts.some(function(p) { return want === p || depts.some(function(d) { return want === d + p; }); })) return 2;
    if (want.length > 1 && (name.indexOf(want) >= 0 || want.indexOf(name) >= 0)) return 3;
    return 0;
  }
  function candidates(rows, post, dept) {
    var near = squish(dept), best = 4, hits = [];
    rows.forEach(function(row) {
      if (near && squish(row.node.name).indexOf(near) < 0 && near.indexOf(squish(row.node.name)) < 0) return;
      var n = likeness(row, post);
      if (!n || n > best) return;
      if (n < best) { best = n; hits = []; }
      hits.push(row);
    });
    return hits;
  }

  // ─── 现值 ───
  Referee.Writes.defineThing('seat', function(ref, kit) {
    var g = kit.world(), row = rolls(g).filter(function(r) { return r.key === ref; })[0];
    return row ? { key: 'seat:' + row.key, text: factionName(kit, row.fac) + '·' + seatText(g, row) } : null;
  });
  Referee.Writes.defineThing('post', function(ref, kit) {
    var g = kit.world(), at = kit.find('char', ref);
    if (!at.it) return null;
    var seats = seatsOf(g, at.it).map(seatName), titles = activeTitles(at.it);
    return { key: 'post:' + str(at.it.id != null ? at.it.id : at.it.name), text: kit.label(at.it, true) + '官职：' +
      (seats.length ? '在任 ' + seats.join('、') : '官册上没有他的座') + (titles.length ? '；官衔 ' + titles.join('、') : '；没有现任官衔') };
  });
  function postKey(ch) { return 'post:' + str(ch.id != null ? ch.id : ch.name); }
  function factionName(kit, id) { var at = kit.find('fac', id); return at.it ? str(at.it.name) : str(id); }

  // ─── 落之前：人、哪一方、哪一座 ───
  function look(input, kit) {
    var g = kit.world(), kind = str(input.kind), reason = str(input.reason);
    if (KINDS.indexOf(kind) < 0) return stop('kind 写 ' + KINDS.join('、') + ' 之一');
    if (!reason) return stop('缺缘由');
    var at = kit.find('char', input.who, input.side);
    if (!at.it) return stop(kit.missText('char', input.who, at));
    var ch = at.it, lead = null;
    if (kit.dead(ch)) return stop(kit.label(ch, true) + (ch._fakeDeath ? '明面上已死' : '已殁') + '，不能任免');
    if (at.namesakes.length && str(input.who) === str(ch.name) && !str(input.side)) {
      return stop('名册里叫「' + str(ch.name) + '」的不止一位：' + [ch].concat(at.namesakes).map(function(c) { return kit.label(c, true); }).join('；') + '。who 写编号');
    }
    if (!str(ch.id)) return stop(kit.label(ch) + '没有编号，官册记不了');
    var home = TM.FactionOffices.factionOf(g, ch), facId = '';
    if (str(input.side)) {
      var side = kit.find('fac', input.side);
      if (!side.it) return stop(kit.missText('fac', input.side, side));
      facId = str(side.it.id);
      if (home.ok && home.faction && home.faction !== facId) return stop(kit.label(ch, true) + '不是' + str(side.it.name) + '那一方的人：要用他先改投（person 的改投）');
    } else {
      if (!home.ok || !home.faction) return stop('名册里没写明' + kit.label(ch, true) + '是哪一方的，side 写明用谁家的官册');
      facId = home.faction;
    }
    var fac = kit.find('fac', facId).it;
    if (fac) lead = kit.leaderOf(fac);
    if (lead === ch) return stop(kit.label(ch) + '是' + str(fac.name) + '之主，不在任免之列（换首领用 succession）');
    var rows = rolls(g).filter(function(r) { return r.fac === facId && live(g, r); });
    var base = { ch: ch, kind: kind, reason: reason, fac: fac, facId: facId, actor: lead && lead.id, was: seatsOf(g, ch, rows) };
    return kind === '罢免' ? lookDismiss(input, kit, base, rows) : lookAppoint(input, kit, base, rows);
  }

  function lookDismiss(input, kit, L, rows) {
    var g = kit.world(), post = str(input.post), after = str(input.after);
    if (after && !AFTER[after]) return stop('after 写 ' + Object.keys(AFTER).join('、') + ' 之一，只是免职就不写');
    if (str(input.replace) || str(input.at) || input.offRoll) return stop('罢免不写 replace、at、offRoll');
    var titles = activeTitles(L.ch), already = after && L.ch[AFTER[after]] === true;
    L.after = already ? '' : after;
    if (post) {
      if (L.after) return stop('只免一职不写 after：致仕、下狱、流放的，post 不写，免去全部');
      L.drop = candidates(L.was, post, input.dept);
      L.titles = L.drop.length ? [] : titles.filter(function(t) { return squish(t).indexOf(squish(post)) >= 0 || squish(post).indexOf(squish(t)) >= 0; });
      if (!L.drop.length && !L.titles.length) {
        return stop(kit.label(L.ch, true) + '现在不任「' + post + '」：' + (L.was.length ? '在任 ' + L.was.map(seatName).join('、') : '官册上没有他的座') +
          (titles.length ? '；官衔 ' + titles.join('、') : ''));
      }
      if (L.drop.length > 1) return stop('「' + post + '」对得上他几处官职：' + L.drop.map(function(r) { return seatText(g, r); }).join('；') + '。写全名或编号');
      L.all = L.was.length === L.drop.length && titles.length <= 1;
    } else {
      L.drop = L.was; L.titles = titles; L.all = true;
      if (!L.was.length && !titles.length && !L.after) return same(kit.label(L.ch) + '现在没有官职' + (already ? '，已' + after : '') + '，没有改动。');
    }
    L.keys = [postKey(L.ch)]; // 他在哪几座，「post」的现值里都写着
    return L;
  }

  function lookAppoint(input, kit, L, rows) {
    var g = kit.world(), post = str(input.post), ch = L.ch;
    if (!post) return stop('缺官职（post）');
    if (str(input.after)) return stop('after 只用在罢免');
    if (ch._captured === true || str(ch._capturedBy || ch.capturedBy)) return stop(kit.label(ch, true) + '还在敌手：先俘还（person 的俘还）');
    L.concurrent = L.kind === '兼任';
    if (L.concurrent && !L.was.length && !activeTitles(ch).length) return stop(kit.label(ch) + '现在没有官职，不是兼任：kind 写任命');
    L.keys = [postKey(ch)];
    L.at = str(input.at);
    if (input.offRoll) return lookOffRoll(input, kit, L, rows, post);
    var hits = candidates(rows, post, input.dept), swap = null;
    if (!hits.length) {
      var tail = squish(post).slice(-2), near = rows.filter(function(r) { return squish(r.pos.name).indexOf(tail) >= 0; }).slice(0, 10);
      return stop((rows.length ? (L.fac ? str(L.fac.name) : '这一方') + '的官册里没有「' + post + '」' + (near.length ? '；相近的：' + near.map(function(r) { return seatText(g, r); }).join('；') : '')
        : (L.fac ? str(L.fac.name) : '这一方') + '没有官册') + '。确是官册以外的差遣、加衔，写 offRoll 只记官衔');
    }
    if (hits.some(function(r) { return holdersOf(g, r).chars.indexOf(ch) >= 0; })) {
      return same(kit.label(ch) + '已在任「' + seatName(hits.filter(function(r) { return holdersOf(g, r).chars.indexOf(ch) >= 0; })[0]) + '」，没有改动。要卸他别的兼职，用罢免写明哪一职。');
    }
    if (str(input.replace)) {
      hits = hits.filter(function(r) {
        var who = holdersOf(g, r).chars.filter(function(c) { return str(c.id) === str(input.replace) || str(c.name) === str(input.replace); })[0];
        if (who) swap = swap || who;
        return !!who;
      });
      if (!hits.length) return stop('「' + post + '」上没有「' + str(input.replace) + '」：' + candidates(rows, post, input.dept).slice(0, 6).map(function(r) { return seatText(g, r); }).join('；'));
    }
    // 同衙同名的几座（中书侍郎有两员分写两座）是一回事：先坐缺着的那座
    var names = hits.map(seatName);
    if (hits.length > 1 && names.every(function(n) { return n === names[0]; })) {
      var open = hits.filter(function(r) { var h = holdersOf(g, r); return h.free > 0 || h.unnamed > 0; });
      if (open.length || swap) hits = [(open.length ? open : hits)[0]];
    }
    if (hits.length > 1) {
      return stop('「' + post + '」对得上几处官职，不替你挑：' + hits.slice(0, 10).map(function(r) { return seatText(g, r); }).join('；') + '。post 写全名或编号，可加 dept 写哪个衙门');
    }
    var seat = hits[0], h = holdersOf(g, seat);
    if (!swap && h.free <= 0 && !h.unnamed) return stop(seatText(g, seat) + '，已满员：要顶替谁，replace 写他的名字（他去哪里另写一笔）');
    var ok = global._offCheckAppointment(seat.pos, ch.id, { world: g, actorCharacterId: L.actor });
    if (!ok.ok) return stop(kit.label(ch, true) + '任「' + seatName(seat) + '」不成：' + (WHY[ok.reason] || ok.reason));
    L.seat = seat; L.swap = swap;
    L.keys.push('seat:' + seat.key);
    return L;
  }
  function lookOffRoll(input, kit, L, rows, post) {
    if (str(input.replace)) return stop('官册外的差遣没有座位，不写 replace');
    if (post.length > OFFROLL_MAX) return stop('官衔写 ' + OFFROLL_MAX + ' 字以内');
    var known = rows.filter(function(r) { return likeness(r, post) === 1; });
    if (known.length) return stop('官册里就有这一座：' + known.map(function(r) { return seatText(kit.world(), r); }).join('；') + '。不写 offRoll 再调');
    if (activeTitles(L.ch).some(function(t) { return squish(t) === squish(post); })) return same(kit.label(L.ch) + '已有这个官衔，没有改动。');
    L.offRoll = post;
    return L;
  }

  // ─── 落 ───
  function titleFor(rows, row) {
    var name = str(row.pos.name), head = name.split('·')[0];
    // 几个衙门都有的「左侍郎」，官衔里要带衙门：存档重读时照官衔认座，不带就认到别家去
    var twice = rows.some(function(r) { return r.fac === row.fac && r.node !== row.node && str(r.pos.name).split('·')[0] === head; });
    return twice && name.indexOf(str(row.node.name)) !== 0 ? str(row.node.name) + name : name;
  }
  function clearTitles(ch) {
    ch.officialTitle = ''; ch.position = ''; ch.title = ''; ch.officialTitles = []; ch.concurrentTitles = []; ch.concurrentTitle = '';
    if (ch.currentPosition && typeof ch.currentPosition === 'object') ch.currentPosition.title = '';
  }
  // 卸一座，连带撤掉说这一座的官衔（留着的话，下次重读存档又照官衔坐回去）
  function leave(g, ch, row, why, rows) {
    var r = global._offVacatePersonSlot(row.pos, ch.id, why, g);
    if (!r.ok) return seatName(row) + '卸任没落：' + (WHY[r.reason] || r.reason);
    var purse = row.pos.publicTreasury;
    if (purse && (str(purse.currentHeadId) === str(ch.id) || str(purse.currentHead) === str(ch.name))) {
      purse.previousHead = ch.name; purse.previousHeadId = ch.id; purse.currentHead = null; purse.currentHeadId = '';
    }
    global._offGetCharOfficeTitles(ch).forEach(function(t) {
      var dept = str(row.node.name), name = str(row.pos.name);
      if (Math.max(global._offTitleSlotScore(t, dept, name, false), global._offTitleSlotScore(dept + t, dept, name, false)) >= 60) global._offRemoveCharOfficeTitle(ch, t);
    });
    // 还有别的座而官衔撤空了的，照剩下那座记上：官册和官衔两头要对得上
    var rest = activeTitles(ch).length ? [] : seatsOf(g, ch, rows);
    if (rest.length) { global._offAddCharOfficeTitle(ch, titleFor(rows, rest[0]), {}); ch.title = ch.officialTitle; }
    return '';
  }
  function dropTrip(ch) {
    if (ch._localTravelRef && ch._localTravelRef.planId) return;
    ['_travelAssignPost', '_travelSeatedPost', '_travelAssignConcurrent', '_travelTo', '_travelFrom', '_travelRemainingDays', '_travelArrival', '_travelReason', '_travelStartTurn'].forEach(function(k) { delete ch[k]; });
  }
  function career(g, ch, text) {
    if (!Array.isArray(ch.careerHistory)) ch.careerHistory = [];
    ch.careerHistory.push({ turn: g.turn, event: text });
    var mem = global.NpcMemorySystem;
    if (mem && typeof mem.remember === 'function') mem.remember(ch.name, text, '平', 6, '', { characterId: ch.id });
  }
  // 任所：写明的照写；没写的照官名里的地名，没有地名的在本方都城
  function postingPlace(g, L, name) {
    if (L.at) return L.at;
    var m = (name + '\n' + str(L.seat && L.seat.node.name)).match(/([\u4e00-\u9fa5]{2,4})(?:巡抚|总兵|总督|提督|布政使|按察使|经略|节度|观察|防御|镇守|宣抚|安抚|知府|知州|知县|太守|刺史)/);
    if (m) return m[1];
    return L.seat && L.seat.court ? str(g._capital) : str(L.fac && (L.fac.capital || L.fac.capitalName));
  }
  function depart(g, ch, L, name) {
    var to = postingPlace(g, L, name), from = str(ch.location);
    if (!to || !from || typeof global._isSameLocation !== 'function' || global._isSameLocation(from, to)) return '';
    if (ch._localTravelRef && ch._localTravelRef.planId) return '；他正在赴约途中，行程没动';
    var days = typeof global.calcLetterDays === 'function' ? global.calcLetterDays(from, to, 'normal') || 20 : 20;
    var per = typeof global._getDaysPerTurn === 'function' ? global._getDaysPerTurn() : 15;
    dropTrip(ch);
    ch._travelFrom = from; ch._travelTo = to; ch._travelStartTurn = g.turn; ch._travelRemainingDays = days;
    ch._travelArrival = g.turn + Math.max(1, Math.ceil(days / per)); ch._travelReason = '赴任 ' + name;
    if (L.seat) ch._travelAssignPost = ch._travelSeatedPost = str(L.seat.node.name) + '/' + str(L.seat.pos.name);
    return '；自' + from + '启程赴' + to + '，约 ' + days + ' 日到';
  }
  function release(g, ch) {
    var said = [];
    if (ch._imprisoned === true) { ch._imprisoned = false; ch._releasedTurn = g.turn; said.push('出狱'); }
    if (ch._exiled === true || ch._retired === true || ch.retired === true || ch._fled === true) {
      ch._exiled = false; ch._retired = false; ch.retired = false; ch._fled = false; ch._missing = false; ch._recalledTurn = g.turn;
      said.push('召回');
    }
    return said.length ? '；起用即' + said.join('、') : '';
  }
  function armiesOf(kit, ch) {
    return (kit.world().armies || []).filter(function(a) { return a && !kit.armyGone(a) && kit.commanderOf(a) === ch; }).map(function(a) { return str(a.name); });
  }
  function news(L, text) {
    if ((L.seat ? L.seat.court : L.court) && typeof global.addEB === 'function') global.addEB('人事', text, { credibility: 'high' });
  }

  function run(input, kit, how) {
    var L = how.look, id = L.ch.id, said = { tail: '' }, dismiss = L.kind === '罢免';
    var name = L.offRoll || (L.seat ? seatName(L.seat) : ''), wasText = L.was.map(seatName), swap = L.swap ? { id: L.swap.id, name: str(L.swap.name) } : null;
    var row = { name: str(L.ch.name), characterId: id, action: dismiss ? 'dismiss' : 'appoint', concurrent: !!L.concurrent, reason: L.reason,
      post: dismiss ? L.drop.map(function(r) { return str(r.pos.name); }).join('、') : L.offRoll || str(L.seat.pos.name), dept: L.seat ? str(L.seat.node.name) : '' };
    var done = kit.land([{ field: 'office_assignments', row: row }], function() {
      var g = kit.world(), rows = rolls(g), byKey = Object.create(null), ch = kit.find('char', id).it, bad = '';
      rows.forEach(function(r) { byKey[r.key] = r; });
      L.court = rows.some(function(r) { return r.fac === L.facId && r.court; });
      if (dismiss) {
        L.drop.forEach(function(r) { bad = bad || leave(g, ch, byKey[r.key], L.reason, rows); });
        if (bad) return bad;
        L.titles.forEach(function(t) { global._offRemoveCharOfficeTitle(ch, t); });
        if (L.all) {
          clearTitles(ch); dropTrip(ch);
          ch._removedFromOfficeTurn = g.turn; ch._removedReason = L.reason;
          if (ch.resources && ch.resources.publicTreasury) ch.resources.publicTreasury.binding = null;
        }
        if (L.after === '致仕') { ch._retired = true; ch.retired = true; ch._retireTurn = g.turn; }
        if (L.after === '下狱') { ch._imprisoned = true; ch._imprisonedTurn = g.turn; ch._imprisonReason = L.reason; }
        if (L.after === '流放') { ch._exiled = true; ch._exileTurn = g.turn; ch._exileReason = L.reason; }
        career(g, ch, (L.drop.length || L.titles.length ? '免 ' + (L.drop.map(function(r) { return seatName(byKey[r.key]); }).concat(L.titles).join('、')) : '') + (L.after ? '，' + L.after : '') + '（' + L.reason + '）');
        var left = seatsOf(g, ch, rows).filter(function(r) { return r.fac === L.facId; });
        if (left.some(function(r) { return L.drop.some(function(d) { return d.key === r.key; }); })) return '免了以后官册上还有他：' + left.map(seatName).join('、');
        news(L, ch.name + '免' + (row.post || '官') + (L.after ? '，' + L.after : ''));
        return '';
      }
      if (!L.concurrent) {
        L.was.forEach(function(r) { bad = bad || leave(g, ch, byKey[r.key], '改任' + name, rows); });
        if (bad) return bad;
        clearTitles(ch);
      }
      if (swap) {
        var old = kit.find('char', swap.id).it;
        bad = leave(g, old, byKey[L.seat.key], ch.name + '接任', rows);
        if (bad) return bad;
        career(g, old, '免 ' + name + '，由' + ch.name + '接任');
      }
      said.tail += release(g, ch);
      if (L.seat) {
        var seat = byKey[L.seat.key], got = global._offAppointCharacter(seat.pos, ch.id, { world: g, actorCharacterId: L.actor });
        if (!got.ok) return '授职没落：' + (WHY[got.reason] || got.reason);
        if (seat.pos.publicTreasury) { seat.pos.publicTreasury.currentHead = ch.name; seat.pos.publicTreasury.currentHeadId = ch.id; }
        if (holdersOf(g, seat).chars.indexOf(ch) < 0) return '授职以后官册上没有他';
      }
      global._offAddCharOfficeTitle(ch, L.seat ? titleFor(rows, byKey[L.seat.key]) : L.offRoll, { concurrent: L.concurrent });
      if (!L.concurrent) { ch.title = ch.officialTitle; said.tail += depart(g, ch, L, name); }
      career(g, ch, (L.concurrent ? '兼 ' : '任 ') + name + '（' + L.reason + '）');
      var now = seatsOf(g, ch, rows).filter(function(r) { return r.fac === L.facId; });
      if (!L.concurrent && now.some(function(r) { return !L.seat || r.key !== L.seat.key; })) return '原职没有卸净：' + now.map(seatName).join('、');
      news(L, ch.name + (L.concurrent ? '兼' : '任') + name + (swap ? '，' + swap.name + '免' : ''));
      return '';
    });
    if (!done.ok) return { ok: false, reason: '官册没收，整笔没落：' + done.reason };
    var who = kit.find('char', id).it, seats = seatsOf(kit.world(), who).map(seatName), troops = dismiss || !L.concurrent ? armiesOf(kit, who) : [], text = kit.label(who, true);
    if (dismiss) {
      text += '：免 ' + ((wasText.length && L.drop.length ? L.drop.map(seatName) : L.titles).join('、') || '（本无官职）') + (L.after ? '，' + L.after : '') + '；现在' + (seats.length ? '仍任 ' + seats.join('、') : '没有官职') +
        (L.drop.length ? '；' + L.drop.map(seatName).join('、') + ' 出缺' : '');
    } else {
      text += '：' + (wasText.length ? wasText.join('、') : '无官') + ' → ' + (L.offRoll ? '官衔「' + L.offRoll + '」（官册外，没有座位）' : (seats.join('、') || name)) +
        (swap ? '；顶下' + swap.name + '，他此职已免' : '') + (!L.concurrent && wasText.length ? '；原职出缺' : '') + said.tail;
    }
    if (troops.length) text += '；仍领兵：' + troops.join('、') + '（兵权另用 army 换帅）';
    return { ok: true, changed: true, text: text + '。', entry: { kind: L.kind, who: { id: id, name: str(who.name) }, faction: L.facId, court: !!L.court,
      post: name || row.post, off: dismiss ? L.drop.map(seatName).concat(L.titles) : (L.concurrent ? [] : wasText), after: L.after || '', replaced: swap, offRoll: !!L.offRoll } };
  }

  // ─── 结案核 ───
  function holdsPost(g, ch, post, dept) {
    if (kitDead(ch)) return false;
    var turned = /^(督师|总督|巡抚|经略|提督|总制|宣抚|安抚|镇守)(.{2,})$/.exec(str(post)); // 令里说「督师蓟辽」，官册上叫「蓟辽督师」
    if (turned && holdsPost(g, ch, turned[2] + turned[1], dept)) return true;
    var rows = seatsOf(g, ch);
    if (rows.some(function(r) { return likeness(r, post) || (dept && likeness(r, dept + post)); })) return true;
    var want = squish(post);
    return activeTitles(ch).some(function(t) { var s = squish(t); return s.indexOf(want) >= 0 || (s.length > 1 && want.indexOf(s) >= 0); });
  }
  function kitDead(ch) { return ch.alive === false || ch.dead === true; }
  function isOut(g, ch, all) {
    if (kitDead(ch) || (!seatsOf(g, ch).length && !activeTitles(ch).length)) return true;
    return all.some(function(r) {
      return r.tool === 'office' && ((r.who && str(r.who.id) === str(ch.id) && arr(r.off).length) || (r.replaced && str(r.replaced.id) === str(ch.id)));
    });
  }
  function arr(v) { return Array.isArray(v) ? v : []; }
  var STATE = { imprison: ['下狱', '_imprisoned'], exile: ['流放', '_exiled'], retire: ['致仕', '_retired'] };
  // 文字里要（写了）的任免和处置，各配一句「办成了没有」
  function wants(text, use, all, kit) {
    var g = kit.world(), out = [], C = Referee.Claims;
    if (!C) throw new Error('任免的扫法没装上（TM.Referee.Claims）');
    C.personnel(g, text, use).forEach(function(c) {
      out.push(c.kind === '任' ? { text: str(c.ch.name) + '任' + c.post, met: holdsPost(g, c.ch, c.post, c.dept) } : { text: str(c.ch.name) + '去职', met: isOut(g, c.ch, all) });
    });
    kit.personnelMentions(C.keep(text, use)).forEach(function(m) {
      var st = STATE[m.action], ch = m.character;
      if (st && ch) out.push({ text: str(ch.name) + st[0], met: kitDead(ch) || ch[st[1]] === true || (st[1] === '_retired' && ch.retired === true) });
    });
    return out;
  }
  function check(account, rows, kit, all) {
    return wants(account, 'account', all || rows, kit).filter(function(w) { return !w.met; })
      .map(function(w) { return { text: '经过写了「' + w.text + '」，官册和人物现状上没有' }; });
  }
  function demand(order, rows, kit, all) { return wants(order, 'order', all || rows, kit); }

  Referee.Writes.define({
    name: 'office',
    field: 'office_assignments',
    description: '一个人的官职，各方的官册都认。kind：任命（卸了原职就新职，起复、升调、贬谪外任都用它）、兼任（原职照留）、' +
      '罢免（post 写哪一职只免那一职，不写免去全部；免了以后致仕、下狱、流放的写 after）。' +
      'post 写官名或官位编号，「内阁首辅」这样的叫法也认，几处都对得上的回执列候选；满员的座位要写 replace 顶替谁，被顶下的人去哪里另写一笔。' +
      '官册里没有的差遣、加衔写 offRoll，只记官衔。在押、流放、致仕的人起用即出狱、召回；被俘的先俘还；别方的人先改投；一方之主不收。' +
      '人不在任所的自动启程赴任，任所照官名里的地名，没有的在本方都城，要另指就写 at。' +
      '只动官册和官衔：兵权用 army 换帅，心里怎么想用 person，要天下知道用 message。',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: KINDS, description: '任命（辞旧就新）、兼任、罢免' },
        who: { type: 'string', description: '谁：编号或全名' },
        side: { type: 'string', description: '哪一方的官册（势力编号或全名）；不写就是这人所在的那一方' },
        post: { type: 'string', description: '什么官：官名或官位编号。罢免不写就是免去全部' },
        dept: { type: 'string', description: '哪个衙门；官名重了才要写' },
        replace: { type: 'string', description: '满员时顶替谁：在任者的编号或全名' },
        after: { type: 'string', enum: Object.keys(AFTER), description: '罢免以后怎么处置；只是免职就不写' },
        offRoll: { type: 'boolean', description: '官册里没有的差遣、加衔：只记官衔，没有座位' },
        at: { type: 'string', description: '任所在哪里；可缺' },
        reason: { type: 'string', description: '缘由：谁的令、为什么' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['kind', 'who', 'reason'],
      additionalProperties: false
    },
    look: look,
    run: run,
    check: check,
    demand: demand
  });

  // 查官制用：一方的官位，可照衙门、官名、在任者的名字挑
  function list(g, facId, word) {
    var want = squish(word);
    return rolls(g).filter(function(r) {
      if (r.fac !== facId || !live(g, r)) return false;
      return !want || squish(r.node.name).indexOf(want) >= 0 || likeness(r, word) > 0 || holdersOf(g, r).chars.some(function(c) { return str(c.name) === str(word) || str(c.id) === str(word); });
    }).map(function(r) { var h = holdersOf(g, r); return { key: 'seat:' + r.key, dept: str(r.node.name), text: seatText(g, r), free: h.free, size: h.size }; });
  }
  // 叫这个名字的座位一共定几员；官册上没有的回 0
  function sizeOf(g, post, dept) { return candidates(rolls(g), post, dept).reduce(function(n, row) { return n + (Number(holdersOf(g, row).size) || 1); }, 0); }
  Referee.Office = { list: list, sizeOf: sizeOf, seatsOf: function(g, ch) { return seatsOf(g, ch).map(seatName); }, holdsPost: holdsPost };
})(typeof window !== 'undefined' ? window : globalThis);
