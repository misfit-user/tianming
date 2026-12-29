// tm-referee-write-treasury.js — 裁判的写口「钱粮」（推演两分·推2-2）
//
// 一笔已经实付、实收的银粮布：支出、收入、调拨（一处出、一处进，两头一起落）。各方的库都认：国库（公库）、内帑（私库）、地方库。
// 只管一次性的。年例、税额、俸饷、币制还没有写法，遇到报缺口。
//
// 落法：朝廷的国库、内帑、地方库折成 fiscal_adjustments，照旧经主写回的财政写口记收支、流水、事件；
//   别的势力的库没有那条路，在它自己那本上直接加减。一笔里不论几头，都在一次原子写里，落完逐头读回来核：
//   数目不对（库里不够被截、被别的闸改了数）整笔撤回，回执写明缘故。库里不够的先不落，回执写现存多少。
//   只有一个旧数字、没写单位的库（legacy-scalar）和没有立账的势力，先用 edit 立成 {money, grain, cloth}，写明按什么认的，再落。
// 先看后写：「store:势力|库」这本库现存银、粮、布各多少。
// 结案核：令里写明拨多少的，照这件下实付的合计核；经过里写了拨多少的，账上要有这一笔。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-treasury.js 要装在 tm-referee-writes.js 之后');

  var KINDS = ['支出', '收入', '调拨'];
  var RES = { '银': 'money', '粮': 'grain', '布': 'cloth' };
  var RES_NAME = { money: '银', grain: '粮', cloth: '布' }, RES_UNIT = { money: '两', grain: '石', cloth: '匹' };
  var NAME_MAX = 24;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason + '。这笔不落' } }; }
  function unitOf(g, k) { var u = g.fiscalConfig && g.fiscalConfig.unit; return str(u && u[k]) || RES_UNIT[k]; }
  function amountText(g, k, n) { return RES_NAME[k] + ' ' + n + ' ' + unitOf(g, k); }

  // ─── 哪一本库 ───
  function codeOf(name) {
    if (/^(国库|公库|府库|太仓|户部库|左藏|guoku)$/i.test(name)) return 'guoku';
    if (/^(内帑|内库|私库|内藏|内承运库|neitang)$/i.test(name)) return 'neitang';
    return 'province:' + name.replace(/^province:/, '').replace(/地方库$|库$/, '');
  }
  function view(g, facId, code) {
    if (!TM.FactionBooks) throw new Error('各方的账没装上（TM.FactionBooks）');
    var v = TM.FactionBooks.account(g, { id: facId }, code);
    // 账本那边叫公库、私库，这里照玩家看得见的叫法
    if (v.ok) v.label = v.label.replace(/公库$/, '国库').replace(/私库$/, '内帑');
    return v;
  }
  function stockOf(g, facId, code, k) {
    var r = TM.FactionBooks.statement(g, { id: facId }, code, k);
    return r.ok ? r.stock : null;
  }
  function storeText(g, v) {
    return v.label + '：' + Object.keys(RES_NAME).map(function(k) { var n = stockOf(g, v.faction, v.target, k); return n === null ? '' : amountText(g, k, n); }).filter(Boolean).join('，');
  }
  Referee.Writes.defineThing('store', function(ref, kit) {
    var at = ref.indexOf('|'), g = kit.world(), v = at > 0 ? view(g, ref.slice(0, at), ref.slice(at + 1)) : { ok: false };
    return v.ok ? { key: 'store:' + v.faction + '|' + v.target, text: storeText(g, v) } : null;
  });
  // 写的是哪一方的哪本库：认不出、没立账、单位不明的，照账本那边给的缘故说
  function store(kit, side, name, what) {
    var fac = str(side) ? kit.find('fac', side) : { it: kit.playerFac() };
    if (!fac.it) return { error: str(side) ? kit.missText('fac', side, fac) : '认不出玩家那一方，side 写明是谁的库' };
    if (!str(name)) return { error: '缺' + what };
    var g = kit.world(), v = view(g, str(fac.it.id), codeOf(str(name)));
    if (!v.ok) return { error: v.reason + (v.code === 'legacy-scalar' ? '。先用 edit 把 facs.' + str(fac.it.name) + '.treasury 立成 {money, grain, cloth}，reason 写明原来那个数按什么认的，再拨' : '') };
    return { fac: str(fac.it.id), code: v.target, source: v.source, label: v.label, key: 'store:' + v.faction + '|' + v.target };
  }

  function look(input, kit) {
    var g = kit.world(), kind = str(input.kind), k = RES[str(input.resource)], amount = input.amount;
    if (KINDS.indexOf(kind) < 0) return stop('kind 写 ' + KINDS.join('、') + ' 之一');
    if (!k) return stop('resource 写 银、粮、布 之一');
    if (typeof amount !== 'number' || !(amount > 0) || amount !== Math.round(amount)) return stop('amount 写实付（实收）的整数，单位' + (k ? unitOf(g, k) : '') + '，不写万');
    var name = str(input.name), reason = str(input.reason);
    if (!name || name.length > NAME_MAX) return stop('name 写名目，' + NAME_MAX + ' 字以内（如 赈济某地、犒赏某军）');
    if (!reason) return stop('缺缘由');
    var main = store(kit, input.side, input.account, '哪一本库（account）'), other = null;
    if (main.error) return stop(main.error);
    if (kind === '调拨') {
      other = store(kit, str(input.toSide) || input.side, input.to, '拨到哪一本库（to）');
      if (other.error) return stop(other.error);
      if (other.key === main.key) return stop('两头是同一本库：' + main.label);
    } else if (str(input.to) || str(input.toSide)) return stop('to、toSide 只用在调拨；支出的去向写在 name、reason');
    var out = kind === '收入' ? null : main, into = kind === '收入' ? main : other;
    var have = out ? stockOf(g, out.fac, out.code, k) : 0;
    if (out && have === null) return stop(out.label + '没有记' + RES_NAME[k]);
    if (into && stockOf(g, into.fac, into.code, k) === null) return stop(into.label + '没有记' + RES_NAME[k]);
    if (out && have < amount) return stop(out.label + '现存' + amountText(g, k, have) + '，不够 ' + amount + '：照拨得出的数写，或改从别的库出，或这回不拨');
    var legs = [];
    if (out) legs.push({ at: out, dir: -1 });
    if (into) legs.push({ at: into, dir: 1 });
    return { keys: legs.map(function(l) { return l.at.key; }), kind: kind, res: k, amount: amount, name: name, reason: reason, legs: legs,
      moves: legs.map(function(l) { return { what: l.at.key + '·' + k, dir: l.dir, text: l.at.label + (l.dir < 0 ? '出' : '入') + amountText(g, k, amount) + '（' + name + '）' }; }) };
  }

  // 别的势力自己那本：只有现存数的（money、grain、cloth 直接记数），加减就是落账
  function postOwn(g, leg, k, amount) {
    var fac = (g.facs || []).filter(function(f) { return f && str(f.id) === leg.at.fac; })[0], box = fac && fac[leg.at.source.slice('faction.'.length)];
    if (!box || typeof box[k] !== 'number' || (box.ledgers && box.ledgers[k])) return leg.at.label + '这种账还没有写法';
    box[k] += leg.dir * amount;
    if (k === 'money' && typeof box.balance === 'number') box.balance = box[k];
    return '';
  }

  // 令里的赈银，游戏有时在开卷以前已经照数解出去了：再付就是两回。模型没看见，或续办时旧回答照放，都在这里拦下
  function again(input, how, kit) {
    var L = how.look, order = (how.orders || []).join('\n');
    if (L.kind === '收入' || L.res !== 'money' || str(input.again) || !order || !Referee.Orders) return '';
    var sent = Referee.Orders.sent(kit.world(), order);
    var need = claims(order, 'order').reduce(function(n, c) { return n + (c.resource === 'money' ? c.amount : 0); }, 0);
    return sent > 0 && sent + L.amount > need ? '这道令的赈银，游戏在开卷以前已经照令解出去 ' + sent + '，再付就是两回，这笔没落。真要另外加拨，again 写明为什么' : '';
  }

  function run(input, kit, how) {
    var twice = again(input, how, kit);
    if (twice) return { ok: false, reason: twice };
    var L = how.look, k = L.res, g0 = kit.world(),
      // 收支簿按编号防重记：回执号每次推演都从头编，带上这件的来历才不会和同一回合前一次推演的撞上
      id = 'referee:' + (str(how.matter.originId) || 't' + g0.turn + 's' + (Number(g0.clock && g0.clock.inferenceSeq) || 0)) + ':' + str(how.ctx.receiptId), was = [], now = [];
    var rows = L.legs.map(function(l, i) {
      return { id: id + ':' + i, target: l.at.code, kind: l.dir < 0 ? 'expense' : 'income', resource: k, amount: L.amount, name: L.name, category: L.name, reason: L.reason, recurring: false };
    });
    var world = L.legs.map(function(l, i) { return l.at.source.indexOf('faction.') === 0 ? -1 : i; }).filter(function(i) { return i >= 0; });
    // 国库和内帑互拨，财政写口按同一个交易号认两头
    if (world.length === 2 && world.every(function(i) { return /^(guoku|neitang)$/.test(rows[i].target); })) world.forEach(function(i) { rows[i].transferId = id; });
    var done = kit.land(rows.map(function(r, i) { return { field: 'fiscal_adjustments', row: Object.assign({ faction: L.legs[i].at.fac }, r) }; }), function(post) {
      var g = kit.world(), bad = '';
      was = L.legs.map(function(l) { return stockOf(g, l.at.fac, l.at.code, k); });
      L.legs.forEach(function(l, i) { if (world.indexOf(i) < 0) bad = bad || postOwn(g, l, k, L.amount); });
      if (bad) return bad;
      if (world.length) {
        var r = post('fiscal_adjustments', world.map(function(i) { return JSON.parse(JSON.stringify(rows[i])); }));
        if (!r.ok) return r.failed.map(function(f) { return str(f && (f.reason || f.code)); }).filter(Boolean).join('；').slice(0, 200) || '财政写口没收';
      }
      g = kit.world();
      now = L.legs.map(function(l) { return stockOf(g, l.at.fac, l.at.code, k); });
      L.legs.forEach(function(l, i) {
        var moved = Math.round((now[i] - was[i]) * 100) / 100, want = l.dir * L.amount;
        if (moved !== want) bad = bad || l.at.label + '该' + (l.dir < 0 ? '出 ' : '入 ') + L.amount + '，实动 ' + moved;
      });
      return bad;
    });
    if (!done.ok) return { ok: false, reason: '账没收，整笔没落：' + done.reason };
    var g1 = kit.world();
    return { ok: true, changed: true,
      text: L.legs.map(function(l, i) { return l.at.label + '·' + RES_NAME[k] + ' ' + was[i] + ' → ' + now[i] + ' ' + unitOf(g1, k); }).join('；') + '（' + L.kind + ' ' + L.amount + '：' + L.name + '）。',
      entry: { kind: L.kind, resource: k, amount: L.amount, unit: unitOf(g1, k), name: L.name,
        legs: L.legs.map(function(l, i) { return { faction: l.at.fac, target: l.at.code, label: l.at.label, dir: l.dir, from: was[i], to: now[i] }; }) } };
  }

  // ─── 结案核 ───
  function paid(rows, k) {
    return rows.reduce(function(sum, r) { return sum + (r.tool === 'treasury' && r.kind !== '收入' && r.resource === k ? Number(r.amount) || 0 : 0); }, 0);
  }
  function claims(text, use) {
    if (!Referee.Claims) throw new Error('拨款的扫法没装上（TM.Referee.Claims）');
    return Referee.Claims.spending(text, use);
  }
  function check(account, rows, kit, all) {
    all = all || rows;
    return claims(account, 'account').filter(function(c) {
      return paid(rows, c.resource) !== c.amount && !all.some(function(r) { return r.tool === 'treasury' && r.resource === c.resource && Number(r.amount) === c.amount; }) &&
        !(c.resource === 'money' && Referee.Orders && Referee.Orders.sent(kit.world(), '赈' + account) === c.amount);
    }).map(function(c) { return { text: '经过写了「' + c.raw + '」，账上没有这一笔' + amountText(kit.world(), c.resource, c.amount) }; });
  }
  function demand(order, rows, kit) {
    var need = {};
    claims(order, 'order').forEach(function(c) { need[c.resource] = (need[c.resource] || 0) + c.amount; });
    return Object.keys(need).map(function(k) {
      var got = paid(rows, k) + (k === 'money' && Referee.Orders ? Referee.Orders.sent(kit.world(), order) : 0); // 赈银有时游戏开卷前已经照令解出去了
      return { text: '拨' + amountText(kit.world(), k, need[k]) + (got > 0 && got < need[k] ? '（只拨了 ' + got + '）' : ''), met: got >= need[k] };
    });
  }

  Referee.Writes.define({
    name: 'treasury',
    field: 'fiscal_adjustments',
    description: '一笔已经实付、实收的银、粮、布，各方的库都认。kind：支出、收入（抄没、捐输、进贡这类真收进库的，缘由写明从哪来）、' +
      '调拨（account 出、to 进，两头一起落，拨给别的势力写 toSide）。account、to 写国库、内帑，或地方库的地名、编号。' +
      'amount 写实数，不写万；库里不够的不落，回执写现存多少，照拨得出的写。' +
      '只管一次性的；年例、税率、俸饷常额用 edit。同一件里再从同一本库拨一笔，again 写明不是重复。' +
      '拨出去到没到地方、有没有克扣，写在经过里；地方库的进账照实到的数写。',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: KINDS },
        account: { type: 'string', description: '哪一本库：国库、内帑，或地方库的地名、编号。调拨时是出的那头' },
        side: { type: 'string', description: '哪一方的库（势力编号或全名）；不写就是玩家那一方' },
        to: { type: 'string', description: '调拨到哪一本库' },
        toSide: { type: 'string', description: '调拨到哪一方；不写就是同一方' },
        resource: { type: 'string', enum: Object.keys(RES) },
        amount: { type: 'number', description: '多少：整数，两（贯）、石、匹，不写万' },
        name: { type: 'string', description: '名目，' + NAME_MAX + ' 字以内' },
        reason: { type: 'string', description: '缘由：谁的令、做什么用、收入从哪来' },
        again: { type: 'string', description: '同一件里又从同一本库出（入）一笔时，写明为什么不是重复' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['kind', 'account', 'resource', 'amount', 'name', 'reason'],
      additionalProperties: false
    },
    look: look,
    run: run,
    check: check,
    demand: demand
  });
})(typeof window !== 'undefined' ? window : globalThis);
