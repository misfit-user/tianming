// tm-referee-write-treasury.js — 裁判的写口「钱粮」（推演两分·推2-2）
//
// 一笔已经实付、实收的银粮布：支出、收入、调拨（一处出、一处进，两头一起落）。各方的库都认：国库（公库）、内帑（私库）、地方库。
// 只管一次性的。年例、税额、俸饷、币制还没有写法，遇到报缺口。
//
// 落法：朝廷的国库、内帑、地方库折成 fiscal_adjustments，照旧经主写回的财政写口记收支、流水、事件；
//   别的势力的库没有那条路，在它自己那本上直接加减。一笔里不论几头，都在一次原子写里，落完逐头读回来核：
//   数目不对（库里不够被截、被别的闸改了数）整笔撤回，回执写明缘故。库里不够的先不落，回执写现存多少。
//   道、省一级没有自己的库，它的数是底下各处加起来的：照各处现存的多少分到各处落，账只记在各处；指明哪一处就只动那一处。
//   只有一个旧数字、没写单位的库（legacy-scalar）和没有立账的势力，先用 edit 立成 {money, grain, cloth}，写明按什么认的，再落。
// 先看后写：「store:势力|库」这本库现存银、粮、布各多少。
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
    return { fac: str(fac.it.id), code: v.target, source: v.source, label: v.label, parts: v.parts, key: 'store:' + v.faction + '|' + v.target };
  }
  // 一头落到哪几本：道、省的照各处现存分（一处也没有的平分），零头给存得最多的；别的就是它自己
  function spread(g, leg, k, amount) {
    if (!leg.at.parts) return [{ at: leg.at, amount: amount }];
    var each = leg.at.parts.map(function(p) { return { at: { fac: leg.at.fac, code: p.target, label: p.label }, have: Math.max(0, stockOf(g, leg.at.fac, p.target, k) || 0) }; }).sort(function(a, b) { return b.have - a.have; });
    var sum = each.reduce(function(n, x) { return n + x.have; }, 0), left = amount;
    each.forEach(function(x) { x.amount = Math.min(left, Math.floor(sum ? amount * x.have / sum : amount / each.length)); left -= x.amount; });
    each.forEach(function(x) { var more = leg.dir > 0 ? left : Math.min(left, Math.floor(x.have) - x.amount); if (more > 0) { x.amount += more; left -= more; } });
    return each.filter(function(x) { return x.amount > 0; });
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

  function run(input, kit, how) {
    var L = how.look, k = L.res, g0 = kit.world(),
      // 收支簿按编号防重记：回执号每次推演都从头编，带上这件的来历才不会和同一回合前一次推演的撞上
      id = 'referee:' + (str(how.matter.originId) || 't' + g0.turn + 's' + (Number(g0.clock && g0.clock.inferenceSeq) || 0)) + ':' + str(how.ctx.receiptId), was = [], now = [];
    var own = L.legs.map(function(l) { return l.at.source.indexOf('faction.') === 0; }), cuts = L.legs.map(function(l) { return spread(g0, l, k, L.amount); });
    var rows = L.legs.map(function(l, i) {
      return cuts[i].map(function(x, j) {
        return { id: id + ':' + i + (cuts[i].length > 1 ? '.' + j : ''), target: x.at.code, kind: l.dir < 0 ? 'expense' : 'income', resource: k, amount: x.amount, name: L.name, category: L.name, reason: L.reason, recurring: false };
      });
    });
    var world = [].concat.apply([], rows.filter(function(_, i) { return !own[i]; }));
    // 国库和内帑互拨，财政写口按同一个交易号认两头
    if (world.length === 2 && world.every(function(r) { return /^(guoku|neitang)$/.test(r.target); })) world.forEach(function(r) { r.transferId = id; });
    var done = kit.land([].concat.apply([], rows.map(function(list, i) { return list.map(function(r) { return { field: 'fiscal_adjustments', row: Object.assign({ faction: L.legs[i].at.fac }, r) }; }); })), function(post) {
      var g = kit.world(), bad = '', logged = (g.evtLog || []).length;
      was = L.legs.map(function(l) { return stockOf(g, l.at.fac, l.at.code, k); });
      L.legs.forEach(function(l, i) { if (own[i]) bad = bad || postOwn(g, l, k, L.amount); });
      if (bad) return bad;
      if (world.length) {
        var r = post('fiscal_adjustments', JSON.parse(JSON.stringify(world)));
        if (!r.ok) return r.failed.map(function(f) { return str(f && (f.reason || f.code)); }).filter(Boolean).join('；').slice(0, 200) || '财政写口没收';
      }
      g = kit.world();
      now = L.legs.map(function(l) { return stockOf(g, l.at.fac, l.at.code, k); });
      L.legs.forEach(function(l, i) {
        var moved = Math.round((now[i] - was[i]) * 100) / 100, want = l.dir * L.amount;
        if (moved !== want) bad = bad || l.at.label + '该' + (l.dir < 0 ? '出 ' : '入 ') + L.amount + '，实动 ' + moved;
      });
      if (!bad) sayOnce(g, logged, L);
      return bad;
    });
    if (!done.ok) return { ok: false, reason: '账没收，整笔没落：' + done.reason };
    var g1 = kit.world();
    return { ok: true, changed: true,
      text: L.legs.map(function(l, i) { return l.at.label + '·' + RES_NAME[k] + ' ' + was[i] + ' → ' + now[i] + ' ' + unitOf(g1, k) + shares(cuts[i], unitOf(g1, k)); }).join('；') + '（' + L.kind + ' ' + L.amount + '：' + L.name + '）。',
      entry: { kind: L.kind, resource: k, amount: L.amount, unit: unitOf(g1, k), name: L.name,
        legs: L.legs.map(function(l, i) { return { faction: l.at.fac, target: l.at.code, label: l.at.label, dir: l.dir, from: was[i], to: now[i] }; }) } };
  }
  function shares(list, unit) { return list.length < 2 ? '' : '（分在 ' + list.length + ' 处：' + list.slice(0, 6).map(function(x) { return x.at.label.replace(/^.*·/, '') + ' ' + x.amount; }).join('、') + (list.length > 6 ? '……' : '') + ' ' + unit + '）'; }
  // 财政写口一处记一条事，还带着编号：地方库的并成一头一条，写地名
  function sayOnce(g, from, L) {
    if (!Array.isArray(g.evtLog)) return;
    var rows = g.evtLog.slice(from), local = rows.filter(function(e) { return e && e.type === '财政' && str(e.text).indexOf('province:') === 0; });
    if (!local.length) return;
    g.evtLog.splice.apply(g.evtLog, [from, rows.length].concat(rows.filter(function(e) { return local.indexOf(e) < 0; }), L.legs.filter(function(l) { return l.at.code.indexOf('province:') === 0; }).map(function(l) {
      return Object.assign({}, local[0], { text: l.at.label.replace(/^.*·/, '') + '库' + (l.dir < 0 ? '出' : '入') + RES_NAME[L.res] + ' ' + L.amount + '（' + L.name + '）' });
    })));
  }

  Referee.Writes.define({
    name: 'treasury',
    field: 'fiscal_adjustments',
    description: '一笔已经实付、实收的银、粮、布，各方的库都认。支出、收入（抄没、捐输、进贡，缘由写明从哪来）、调拨（account 出、to 进，两头一起落）。amount 写实数，不写万；库里不够的不落，回执写现存，照拨得出的写。只管一次性的，年例、税率、俸饷用 edit。拨出去到没到、有没有克扣，写在经过里；地方库的进账照实到的数写。',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: KINDS },
        account: { type: 'string', description: '国库、内帑，或地方库的地名、编号；写道、省的，照底下各处现存分着落' },
        side: { type: 'string', description: '哪一方的库，不写是玩家那一方' },
        to: { type: 'string', description: '调拨到哪一本库' },
        toSide: { type: 'string', description: '调拨到哪一方，不写是同一方' },
        resource: { type: 'string', enum: Object.keys(RES) },
        amount: { type: 'number', description: '两（贯）、石、匹' },
        name: { type: 'string', description: '名目，24 字以内' },
        reason: { type: 'string', description: '谁的令、做什么用、从哪来' },
        again: { type: 'string', description: '同一件里又来一笔时，为什么不是重复' },
        matter: Referee.Writes.MATTER
      },
      required: ['kind', 'account', 'resource', 'amount', 'name', 'reason'],
      additionalProperties: false
    },
    look: look,
    run: run
  });
})(typeof window !== 'undefined' ? window : globalThis);
