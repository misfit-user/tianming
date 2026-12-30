// tm-act-kinds.js — 行动的种类目录（推演两分·演1，tuiyan-liangfen.md 4.2；总纲 13.5、13.6）
//
// 每一种填同样六格：
//   who    谁能做：席位的渠道关着的（下狱、丁忧、被俘……）拦下；越权的不拦，回 over 写明越了什么
//   check  查什么：钱够不够、人在不在、兵归不归他；不过的拦下，写缺什么
//   act    当场办：只办没悬念的那部分，一律走各子系统现有的写口；连带回「到谁手里」（arrivals：谁、哪天）
//   leave  留给裁判：只看单子上写的，不看世界、不读字眼、不掷骰，同一张永远一样
//   news   出什么消息：哪一层、在哪、多大（暗的不出）
//   title  单子上怎么叫这件事
// 截获、赶路、行军这些照各子系统现有的规矩由引擎办，不在这里另算。
(function (root) {
  'use strict';
  var TM = root.TM = root.TM || {};
  if (TM.ActKinds) return;

  var kinds = Object.create(null);
  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clip(s, n) { s = str(s).replace(/\s+/g, ''); return s.length > n ? s.slice(0, n) + '…' : s; }
  function no(why) { return { ok: false, why: why }; }
  var OK = { ok: true };

  function register(name, slots) {
    ['who', 'check', 'act', 'leave', 'news', 'title'].forEach(function (k) { if (typeof slots[k] !== 'function') throw new Error('种类「' + name + '」缺「' + k + '」这一格'); });
    kinds[name] = slots;
  }

  // ─── 几格共用的 ───
  function channel(key) {
    return function (G, sheet, ctx) {
      var c = ctx.seat && ctx.seat.channels && ctx.seat.channels[key];
      return c && !c.open ? no(c.reason || '此时不能') : OK;
    };
  }
  function people(sheet) { return arr(sheet.to).filter(function (t) { return t.type === 'char'; }); }
  function charOf(G, t) { return arr(G.chars).filter(function (c) { return c && str(c.id) === str(t.id); })[0] || null; }
  function living(ch) { return !!ch && ch.alive !== false && ch.dead !== true; }
  function sameId(a, b) { return !!a && !!b && str(a.id) === str(b.id); }
  function names(sheet) { return arr(sheet.to).map(function (t) { return t.name || t.id; }).join('、'); }
  function samePlace(a, b) { return typeof root._isSameLocation === 'function' ? root._isSameLocation(a, b) : str(a) === str(b); }
  function letterOf(G, ref) { var id = str(ref).replace(/^letter:/, ''); return arr(G.letters).filter(function (l) { return l && str(l.id) === id; })[0] || null; }
  function reader(G, t) { var ch = charOf(G, t); return !living(ch) ? no(t.name + '已不在人世') : OK; }
  // 寄一封：因哪封来信而写的，照回信办，来信那头跟着算复了
  function mail(G, sheet, ctx, to, text, how) {
    var CL = TM.CourierLetters, cause = /^letter:/.test(sheet.cause || '') ? letterOf(G, sheet.cause) : null, res;
    var spec = { fromChar: ctx.ch, toChar: to, content: text, letterType: how.type, urgency: sheet.urgency || how.urgency || 'normal', replyExpected: how.reply };
    if (cause && str(cause.fromId) === str(to.id) && CL.canReply(G, cause, ctx.ch)) res = CL.submitReply(G, cause.id, Object.assign({ actor: ctx.ch }, spec));
    else res = CL.dispatch(G, spec);
    if (!res.ok) return res;
    var l = res.letter || res.replyLetter;
    return { ok: true, did: { what: how.what, ref: 'letter:' + l.id }, arrival: { what: how.type, ref: 'letter:' + l.id, to: { id: str(to.id), name: to.name }, day: l._deliveryDay } };
  }
  function mailAll(G, sheet, ctx, text, how) {
    var out = { ok: false, did: [], arrivals: [], why: '' };
    people(sheet).forEach(function (t) {
      var r = mail(G, sheet, ctx, charOf(G, t), text, how);
      if (r.ok) { out.ok = true; out.did.push(r.did); out.arrivals.push(r.arrival); } else out.why = '寄不出：' + str(r.reason);
    });
    return out;
  }
  function local(sheet, text, size) { return [{ layer: '地方', place: sheet.at, text: text, size: size || '小' }]; }

  // ─── 书：私书。寄出，按路程走；回不回、怎么回，收信的人自己定，不归裁判 ───
  register('书', {
    who: channel('shu'),
    check: function (G, sheet) {
      var to = people(sheet), bad = to.map(function (t) { return reader(G, t); }).filter(function (r) { return !r.ok; })[0];
      if (!to.length) return no('没写寄给谁');
      if (to.some(function (t) { return sameId(t, sheet.who); })) return no('不能寄给自己');
      return !sheet.text ? no('信里没有话') : bad || OK;
    },
    act: function (G, sheet, ctx) { return mailAll(G, sheet, ctx, sheet.text, { type: 'personal', what: '寄出', reply: true }); },
    leave: function () { return []; },
    news: function () { return []; },
    title: function (s) { return '致' + names(s) + '书'; }
  });

  // ─── 文：公文。发出，按路程到收文的人；贴在外头给众人看的（告示），看众人怎么应 ───
  function forCrowd(sheet) { return !people(sheet).length; }
  register('文', {
    // 下行的令要有行令的路；上行、平行的，能写信就能递
    who: function (G, sheet, ctx) { return channel(/^(诏令|札付|牌票|告示)$/.test(sheet.sub) ? 'ling' : 'shu')(G, sheet, ctx); },
    check: function (G, sheet) {
      if (!sheet.text) return no('文书里没有字');
      if (forCrowd(sheet)) return sheet.to.length || sheet.sub === '告示' ? OK : no('没写发给谁、贴在哪');
      return people(sheet).map(function (t) { return reader(G, t); }).filter(function (r) { return !r.ok; })[0] || OK;
    },
    act: function (G, sheet, ctx) {
      if (forCrowd(sheet)) return { ok: true, did: [{ what: '贴出', at: names(sheet) || sheet.at }], arrivals: [] };
      // 答玩家来的那封信，照回信办，来信那头才算有了下文；另起一件的才是奏疏
      var me = TM.Player && TM.Player.getCharacter(G), ask = /^letter:/.test(sheet.cause || '') ? letterOf(G, sheet.cause) : null, answering = ask && sameId({ id: ask.fromId }, me) && TM.CourierLetters.canReply(G, ask, ctx.ch);
      var up = people(sheet).filter(function (t) { return sameId(t, me) && !answering && typeof root._tmSendMemorial === 'function'; })[0];
      if (!up) return mailAll(G, sheet, ctx, sheet.text, { type: 'report', what: '发出', urgency: 'urgent', reply: true });
      var sent = root._tmSendMemorial(ctx.ch, { title: sheet.title, type: sheet.sub, content: sheet.text });
      return sent.ok ? { ok: true, did: [{ what: '递上', ref: 'memorial:' + sent.memorial.id }], arrivals: [{ what: '奏疏', ref: 'memorial:' + sent.memorial.id, to: { id: str(up.id), name: up.name }, day: sent.day }] } : no(sent.why);
    },
    // 文里另下了令的，令的效果归同一道文书的「自由」，这里不重复立
    leave: function (s) { return forCrowd(s) && !(s.args && s.args.carries) ? [{ from: '自由', title: '「' + clip(s.title || s.text, 18) + '」贴出，收不收效，' + (names(s) || '本地') + '的人信不信' }] : []; },
    news: function (s) { return forCrowd(s) ? [{ layer: '地方', place: names(s) || s.at, text: '贴出' + (s.sub || '文书') + '：' + clip(s.title || s.text, 30), size: '中' }] : []; },
    title: function (s) { return forCrowd(s) ? '出' + (s.sub || '告示') : (s.sub || '文书') + '致' + names(s); }
  });

  // ─── 批：到本站文书的准、驳、转呈、压下。当场定，回批按路程走 ───
  var VERDICTS = ['准', '驳', '转呈', '压下'];
  register('批', {
    who: channel('pi'),
    check: function (G, sheet, ctx) {
      var l = letterOf(G, sheet.on);
      if (VERDICTS.indexOf(sheet.verdict) < 0) return no('批语写准、驳、转呈、压下之一');
      if (!l || str(l.toId) !== str(ctx.ch.id) || !TM.CourierLetters.canReply(G, l, ctx.ch)) return no('这件文书不在他案头，或已经批过');
      if (sheet.verdict === '转呈') return people(sheet).length ? reader(G, people(sheet)[0]) : no('没写转呈给谁');
      return OK;
    },
    act: function (G, sheet, ctx) {
      var l = letterOf(G, sheet.on), CL = TM.CourierLetters, r;
      if (sheet.verdict === '压下') {
        var wake = sheet.after > 0 ? sheet.day + Math.round(sheet.after) : null;
        CL.hold(G, l.id, wake, sheet.text);
        return { ok: true, did: [{ what: '压下', ref: str(sheet.on) }], arrivals: [], wake: wake };
      }
      if (sheet.verdict === '转呈') {
        r = mail(G, { cause: '', urgency: sheet.urgency }, ctx, charOf(G, people(sheet)[0]), '转呈' + l.from + '来文：「' + l.content + '」' + (sheet.text ? '。附：' + sheet.text : ''), { type: 'report', what: '转呈', urgency: 'urgent', reply: true });
        if (r.ok) CL.declineReply(G, l.id, { actor: ctx.ch, reason: '已转呈' + people(sheet)[0].name });
      } else {
        r = CL.submitReply(G, l.id, { actor: ctx.ch, content: sheet.verdict + '。' + sheet.text, letterType: 'report', urgency: sheet.urgency || 'urgent' });
        if (r.ok) r = { ok: true, did: { what: sheet.verdict, ref: str(sheet.on) }, arrival: { what: '回批', ref: 'letter:' + r.replyLetter.id, to: { id: str(l.fromId), name: l.from }, day: r.replyLetter._deliveryDay } };
      }
      return r.ok ? { ok: true, did: [r.did], arrivals: [r.arrival] } : no('批不下去：' + str(r.reason));
    },
    leave: function () { return []; },
    news: function () { return []; },
    title: function (s) { return (s.verdict || '批') + '了' + (s.title ? '「' + s.title + '」' : '来文'); }
  });

  // ─── 见：同在一地才见得成。说出口的话成为在场者的共知 ───
  register('见', {
    who: channel('jian'),
    check: function (G, sheet, ctx) {
      var to = people(sheet), bad = '';
      if (!to.length) return no('没写见谁');
      to.forEach(function (t) {
        var ch = charOf(G, t);
        if (!living(ch)) bad = bad || t.name + '已不在人世';
        else if (sameId(ch, ctx.ch)) bad = bad || '不能见自己';
        else if (ch._travelTo || ctx.ch._travelTo) bad = bad || (ch._travelTo ? t.name : ctx.ch.name) + '在路上，见不着';
        else if (!samePlace(ch.location, ctx.ch.location)) bad = bad || t.name + '在' + (ch.location || '别处') + '，不在一地，先得过去';
      });
      return bad ? no(bad) : OK;
    },
    act: function (G, sheet) { return { ok: true, did: [{ what: '见了面', at: sheet.at }], arrivals: [] }; },
    leave: function () { return []; },
    news: function (s) { return local(s, s.who.name + '过访' + names(s)); },
    title: function (s) { return (s.secret ? '密会' : '见') + names(s); }
  });

  // ─── 行：人上路，按日走。路上不太平的，出不出事归裁判 ───
  function roadOf(G, sheet, ctx) { return root._tmPlanCharMove ? root._tmPlanCharMove(ctx.ch, placeOf(sheet)) : { how: '' }; }
  function placeOf(sheet) { var t = sheet.to[0]; return t ? str(t.name || t.id) : ''; }
  register('行', {
    who: channel('xing'),
    check: function (G, sheet, ctx) {
      var plan = roadOf(G, sheet, ctx);
      if (!placeOf(sheet)) return no('没写往哪去');
      if (plan.how === 'onway') return no('已经在往' + placeOf(sheet) + '的路上');
      return plan.how ? { ok: true, got: plan } : no('去不了' + placeOf(sheet));
    },
    act: function (G, sheet, ctx) {
      var how = root._tmMoveCharToward(ctx.ch, placeOf(sheet), sheet.text || sheet.sub || '出行');
      if (!how) return no('没能上路');
      return { ok: true, did: [{ what: how === 'traveling' ? '上路' : '到了', at: placeOf(sheet) }], arrivals: [{ what: '到达', to: null, place: placeOf(sheet), day: sheet.day + (how === 'traveling' ? Number(ctx.got.days) || 0 : 0) }] };
    },
    leave: function (s) { return s.args && s.args.risky ? [{ from: '天运', title: s.who.name + '往' + placeOf(s) + '，路上不太平，出没出事' }] : []; },
    news: function (s) { return local(s, s.who.name + '往' + placeOf(s) + '去'); },
    title: function (s) { return (s.sub || '往') + placeOf(s); }
  });

  // ─── 动：数目写明了的办事。账当场落；众人怎么应、工程成不成、打成怎样，归裁判 ───
  // need：要写明哪些数，缺了整条改按「自由」；over：归不归他管；run：接到哪个写口；leave：留下的那几条
  var RES = { grain: '石粮', money: '两银', cloth: '匹布' };
  function sums(amounts) { return Object.keys(RES).filter(function (k) { return amounts && amounts[k] > 0; }).map(function (k) { return amounts[k] + RES[k]; }).join('、'); }
  function storeOf(G, sheet, ctx) {
    var B = TM.FactionBooks, fid = str((ctx.seat && ctx.seat.faction && ctx.seat.faction.id) || ctx.ch.factionId);
    return B ? B.account(G, { id: fid }, 'province:' + str(sheet.args && sheet.args.store)) : { ok: false, reason: '各处的账没装上' };
  }
  // 他管得到的库：职掌里的那几处，连同它们下头的府州县
  function storesOf(G, seat) {
    var out = [], c = (seat && seat.charges) || {};
    arr(c.regions).forEach(function (r) {
      (function walk(d) { if (!d || out.indexOf(d) >= 0) return; out.push(d); arr(d.children).concat(arr(d.divisions)).forEach(walk); })(TM.FieldPipes && TM.FieldPipes.resolveDivision(G, r.id).div);
    });
    return out;
  }
  function stockOf(G, v, k) { var r = TM.FactionBooks.statement(G, { id: v.faction }, v.target, k); return r.ok ? Number(r.stock) || 0 : 0; }
  function crowd(sheet, words) { return { from: '众人', title: (names(sheet) || sheet.at) + words }; }
  var DEEDS = {
    开仓: {
      need: ['grain', 'money', 'cloth'],
      over: function (G, sheet, ctx) {
        var id = str(sheet.args && sheet.args.store), c = (ctx.seat && ctx.seat.charges) || {};
        var mine = arr(c.regions).some(function (r) { return r.id === id || r.name === id || arr(r.regionIds).indexOf(id) >= 0; }) || storesOf(G, ctx.seat).some(function (d) { return str(d.id) === id || str(d.name) === id; }) || arr(c.treasuries).some(function (t) { return t.id === id || t.name === id; });
        return mine || (ctx.seat && ctx.seat.ruler) ? '' : '这处的仓不归他管';
      },
      check: function (G, sheet, ctx) {
        var v = storeOf(G, sheet, ctx), short = '';
        if (!v.ok) return no(v.reason);
        Object.keys(RES).forEach(function (k) {
          var want = sheet.amounts[k] || 0, have = want ? stockOf(G, v, k) : 0;
          if (want > have) short = short || v.label + '只有' + have + RES[k] + '，不够' + want;
          if (sheet.real && sheet.real[k] > want) short = short || '实发的比开出的还多';
        });
        return short ? no(short) : { ok: true, got: v };
      },
      // 出仓照开出的数落账；暗中少发的，克下的记在他名下，呈报数和实数分两份记（13.6）
      run: function (G, sheet, ctx) {
        var v = ctx.got, out = { ok: true, did: [], arrivals: [] }, kept = {};
        Object.keys(RES).forEach(function (k) { if (sheet.real && sheet.amounts[k] > (sheet.real[k] || 0)) kept[k] = sheet.amounts[k] - (sheet.real[k] || 0); });
        var bad = pay(G, sheet, ctx, v, kept);
        if (bad) return no(bad);
        out.did.push({ what: '出仓' + sums(sheet.amounts), ref: 'store:' + v.faction + '|' + v.target, amounts: sheet.amounts });
        if (sums(kept)) {
          out.did.push({ what: '实发' + (sums(sheet.real) || '无'), amounts: sheet.real }, { what: '克下' + sums(kept) + '入私', ref: 'char:' + sheet.who.id, amounts: kept });
          out.books = { reported: sheet.amounts, actual: sheet.real };
        }
        return orders(G, sheet, ctx, out);
      },
      leave: function (s) { return [crowd(s, '的百姓怎么应')]; },
      touch: function (s) { return ['store:' + str(s.args && s.args.store)]; },
      title: function (s) { return '开仓' + sums(s.amounts) + (names(s) ? '赈' + names(s) : ''); }
    },
    发兵: {
      need: ['soldiers'],
      over: function (G, sheet, ctx) {
        var id = str(sheet.args && sheet.args.army), c = (ctx.seat && ctx.seat.charges) || {};
        return arr(c.armies).some(function (a) { return a.id === id || a.name === id; }) || (ctx.seat && ctx.seat.ruler) ? '' : '这支兵不归他带';
      },
      check: function (G, sheet) {
        var id = str(sheet.args && sheet.args.army), army = arr(G.armies).filter(function (a) { return a && (str(a.id) === id || a.name === id); })[0], n = army ? Number(army.soldiers != null ? army.soldiers : army.size) || 0 : 0;
        if (!army) return no('查无此军');
        if (!placeOf(sheet)) return no('没写开往哪里');
        if (arr(G.marchOrders).some(function (o) { return o && o.status === 'marching' && (o.armyId === army.id || o.armyName === army.name); })) return no('这支兵已在路上');
        if (sheet.amounts.soldiers !== n) return no(army.name + '现有' + n + '人，眼下只能整支开拔');
        return { ok: true, got: army };
      },
      run: function (G, sheet, ctx) {
        var army = ctx.got, order = root.MarchSystem && root.MarchSystem.createMarchOrder(army, army.garrison || army.location, placeOf(sheet), null);
        return order ? { ok: true, did: [{ what: army.name + '开拔', ref: 'march:' + str(order.id || army.id) }], arrivals: [] } : no('军令未能成行');
      },
      leave: function (s) { return [{ from: '天运', title: s.amounts.soldiers + '人开往' + placeOf(s) + '，遇上敌军打成怎样' }]; },
      touch: function (s) { return ['army:' + str(s.args && s.args.army)]; },
      title: function (s) { return '发兵' + s.amounts.soldiers + '人往' + placeOf(s); }
    }
  };
  // 札付发往受赈各处：有主官的走驿路到他手里，照办还是克扣由他自己定；没有具名主官的只记一笔发往哪里
  function orders(G, sheet, ctx, out) {
    var words = '着领' + sums(sheet.amounts) + '，赈给' + names(sheet) + '。' + sheet.text, bare = [];
    sheet.to.forEach(function (t) {
      var div = t.type !== 'char' && TM.FieldPipes ? TM.FieldPipes.resolveDivision(G, t.id).div || TM.FieldPipes.resolveDivision(G, t.name).div : null;
      var boss = t.type === 'char' ? charOf(G, t) : div && div.governor && TM.Acts.person(G, div.governor);
      var r = living(boss) && !sameId(boss, ctx.ch) ? mail(G, { cause: '', urgency: sheet.urgency }, ctx, boss, words, { type: 'report', what: '札付发往' + (t.name || boss.name), urgency: 'urgent', reply: true }) : null;
      if (r && r.ok) { out.did.push(r.did); out.arrivals.push(r.arrival); } else if (t.type !== 'char') bare.push(t.name || t.id);
    });
    if (bare.length) out.did.push({ what: '札付发往' + bare.join('、') });
    return out;
  }
  // 库里出账照现有的财政写口（一处出，落完读回来核）；暗中克下的入他私产
  function pay(G, sheet, ctx, v, kept) {
    var Led = TM.CharacterEconomyLedger, declared = Led && Led.isDeclared(ctx.ch), F = root.applyAITurnChanges, bad = '';
    if (declared && Object.keys(kept).length) {
      // 私产立了账的剧本：入私的要写明出自哪处公库，走它自己那个「公款入私」的口，出库和入私一笔落
      var ks = Object.keys(sheet.amounts), k0 = ks[0], div = TM.FieldPipes && TM.FieldPipes.resolveDivision(G, sheet.args.store).div, fund = div && Led.regionAccountRef(div);
      if (ks.length !== 1) return '暗中克下的一次只能是一样';
      if (!fund) return '这处的库没有立账，入不了私';
      var r = Led.transferFromPublic(ctx.ch, { id: sheet.id, fundId: fund, amount: sheet.amounts, privateShare: kept[k0] / sheet.amounts[k0], kind: 'illicit', reason: '开仓时侵没', remainderDestination: '赈给' + names(sheet) });
      return r && r.ok && Math.abs((r.paid[k0] || 0) - sheet.amounts[k0]) < 0.01 ? '' : v.label + '没能照数出库';
    }
    if (typeof F !== 'function') return '财政写口没装上';
    var res = Object.keys(RES).filter(function (k) { return sheet.amounts[k] > 0; }), was = res.map(function (k) { return stockOf(G, v, k); });
    F({ fiscal_adjustments: res.map(function (k) { return { id: sheet.id + ':' + k, faction: v.faction, target: v.target, kind: 'expense', resource: k, amount: sheet.amounts[k], name: sheet.sub, category: sheet.sub, reason: sheet.text || DEEDS.开仓.title(sheet), recurring: false }; }) });
    res.forEach(function (k, i) { var moved = was[i] - stockOf(G, v, k); if (Math.abs(moved - sheet.amounts[k]) > 0.01) bad = bad || v.label + '该出' + sheet.amounts[k] + RES[k] + '，实动' + moved; });
    if (bad) return bad;
    if (Object.keys(kept).length && root.CharEconEngine) { var pw = root.CharEconEngine.normalizePrivateWealth(ctx.ch); Object.keys(kept).forEach(function (k) { pw[k] = (Number(pw[k]) || 0) + kept[k]; }); }
    return '';
  }
  function landed(r) { return /^(completed|started|partial|submitted|waiting)$/.test(str(r && r.outcome)); }
  // 行动账的缘故是英文代号，写进本人记录、给玩家看以前换成话；没收进这张表的照抄代号
  var WHY = [[/authority_required|scope_denied|account_scope/, '没有这个权'], [/contact/, '不在一地，交不到手'], [/insufficient|quota/, '手上不够'], [/balance_unknown/, '私产没有账'], [/command/, '手上没有兵'],
    [/time_already_used/, '这个月已经办过'], [/assignment|office_subject|position/, '没写明凭哪个职位办'], [/target|subject|recipient|actor/, '认不出对方'], [/account|transfer/, '没写明哪两处库'], [/amount/, '数目不对']];
  function whyOf(r) { var c = str(r && r.reason), hit = WHY.filter(function (w) { return w[0].test(c); })[0]; return hit ? hit[1] : /[\u4e00-\u9fff]/.test(c) ? c : '没办成（' + (c || '没说缘故') + '）'; }
  // 馈赠分两步（13.6、4.5 二）：送礼的人先送到，账不动；收礼的人自己定收不收，另交一张「签收」「拒收」，收了银子才过账
  DEEDS.gift_present = {
    need: ['money'],
    over: function () { return ''; },
    check: function (G, sheet, ctx) {
      var to = people(sheet)[0] && charOf(G, people(sheet)[0]), pw = ctx.ch.resources && ctx.ch.resources.privateWealth;
      if (!living(to)) return no('没写送给谁');
      if (!samePlace(to.location, ctx.ch.location)) return no(to.name + '在' + (to.location || '别处') + '，不在一地，交不到手');
      return pw && Number(pw.money) >= sheet.amounts.money ? OK : no('私产里没有这么多银子');
    },
    run: function (G, sheet) {
      var t = people(sheet)[0];
      return { ok: true, did: [{ what: '送到', ref: 'gift:' + sheet.id }], arrivals: [], give: { obj: 'money:' + sheet.amounts.money, from: sheet.who.id, to: t.id, before: sheet.who.id, after: sheet.who.id, state: '待收', transition: ['交付', '待收'], wait: t.name } };
    },
    leave: function () { return []; },
    touch: function () { return []; },
    title: function (s) { return '馈赠' + names(s) + sums(s.amounts); }
  };
  ['签收', '拒收'].forEach(function (sub) {
    DEEDS[sub] = {
      need: null,
      over: function () { return ''; },
      check: function (G, sheet, ctx) {
        var row = TM.Acts.get(G, sheet.cause), g = row && row.receipt.give;
        return g && g.state === '待收' && g.to === str(ctx.ch.id) ? { ok: true, got: row } : no('没有等他收的这一样');
      },
      run: function (G, sheet, ctx) {
        var row = ctx.got;
        if (sub === '签收') {
          var r = TM.NPC.ActionLedger.ingest({ actorId: row.who.id, name: row.who.name, behaviorType: 'gift_present', targetId: ctx.ch.id, target: ctx.ch.name, amount: row.amounts.money, content: row.text, intent: row.text || '馈赠', actionId: row.id }, 'acts');
          if (!landed(r)) return no(whyOf(r));
        }
        TM.Acts.settleGift(G, row.id, ctx.ch, sub === '签收' ? '已收' : '已拒');
        return { ok: true, did: [{ what: sub, ref: 'gift:' + row.id }], arrivals: [] };
      },
      leave: function () { return []; },
      touch: function () { return []; },
      title: function (s) { return sub + (names(s) ? names(s) + '所赠' : '馈赠'); }
    };
  });
  // 旧行为里归「动」的：照行动账现有的过门办（权、钱、人它自己查），这里只补「留给裁判」和说法
  var OLD = {
    appoint: ['任用', 0], dismiss: ['罢黜', 0], transfer: ['调任', 0], reward: ['赏赐', 0], punish: ['惩处', 0], train_troops: ['操练', 0], patrol: ['巡防', 0], office_duty: ['办公事', 0],
    fortify: ['修城', 1, '天运', '工程成不成'], develop_local: ['兴修', 1, '天运', '工程成不成'], relief: ['赈济', 1, '众人', '百姓怎么应'], declare_war: ['宣战', 0, '天运', '战事打成怎样', true]
  };
  Object.keys(OLD).forEach(function (type) {
    var row = OLD[type];
    DEEDS[type] = {
      need: row[1] ? ['money', 'grain', 'cloth', 'soldiers', 'labor', 'days'] : null,
      over: function () { return ''; },
      check: function () { return TM.NPC && TM.NPC.ActionLedger && TM.NPC.ActionLedger.owns(type) ? OK : no('行动账不认得「' + row[0] + '」'); },
      run: function (G, sheet, ctx) {
        var t = people(sheet)[0], r = TM.NPC.ActionLedger.ingest(Object.assign({}, sheet.args, { actorId: str(ctx.ch.id), name: ctx.ch.name, behaviorType: type, targetId: t ? t.id : undefined, target: t ? t.name : placeOf(sheet) || undefined,
          amount: sheet.amounts.money, amounts: Object.keys(sheet.amounts).length ? sheet.amounts : undefined, content: sheet.text, intent: sheet.text || row[0], actionId: sheet.id, secret: sheet.secret || undefined }), 'acts');
        return landed(r) ? { ok: true, did: arr(r.operationRefs).length ? arr(r.operationRefs).map(function (o) { return { what: row[0], ref: str(o.kind) + ':' + str(o.id) }; }) : [{ what: row[0] }], arrivals: [] } : no(whyOf(r));
      },
      leave: function (s) { return row[2] ? [{ from: row[2], title: DEEDS[type].title(s) + '，' + row[3], urgent: row[4] === true }] : []; },
      touch: function (s) { var a = s.args || {}; return [a.positionId && 'seat:' + a.positionId, a.armyId && 'army:' + a.armyId].filter(Boolean); },
      title: function (s) { return row[0] + (names(s) || placeOf(s)) + (sums(s.amounts) ? sums(s.amounts) : ''); }
    };
  });
  register('动', {
    who: function (G, sheet, ctx) {
      var may = /^(gift_present|签收|拒收)$/.test(sheet.sub) ? OK : channel('ling')(G, sheet, ctx);
      return may.ok ? { ok: true, over: DEEDS[sheet.sub].over(G, sheet, ctx) } : may;
    },
    check: function (G, sheet, ctx) { return DEEDS[sheet.sub].check(G, sheet, ctx); },
    act: function (G, sheet, ctx) { return DEEDS[sheet.sub].run(G, sheet, ctx); },
    leave: function (s) { return DEEDS[s.sub].leave(s); },
    news: function (s) { return /^(签收|拒收)$/.test(s.sub) ? [] : local(s, s.who.name + DEEDS[s.sub].title(s), '中'); },
    title: function (s) { return DEEDS[s.sub].title(s); }
  });
  // 这一样登记过，该写明的数也写了，才算「动」
  function counted(sheet) {
    var d = DEEDS[sheet.sub];
    return !!d && (!d.need || d.need.some(function (k) { return sheet.amounts[k] > 0; }));
  }

  // ─── 作：诗文题记。存进文苑，赠人的照「书」送去；刺没刺、刺谁，由作者自己标，代码不读字眼 ───
  register('作', {
    who: function () { return OK; },                    // 下狱、丁忧、贬谪照样写
    check: function (G, sheet) {
      if (!sheet.title || !sheet.text) return no('缺题目或正文');
      return arr(G.acts && G.acts.rows).some(function (r) { return r.kind === '作' && r.who.id === sheet.who.id && r.day === sheet.day && r.receipt && r.receipt.ok; }) ? no('同一场合一人一篇') : OK;
    },
    act: function (G, sheet, ctx) {
      var land = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply && TM.Endturn.AI.apply.landCulturalWork, a = sheet.args || {};
      if (typeof land !== 'function') return no('文苑没装上');
      var work = land(Object.assign({}, a, { title: sheet.title, content: sheet.text, location: sheet.at, dedicatedTo: people(sheet).map(function (t) { return t.name; }), satireTarget: sheet.thorn ? str(sheet.thorn) : '' }), ctx.ch, { id: 'work:' + sheet.id });
      var sent = people(sheet).filter(function (t) { return !sameId(t, sheet.who) && living(charOf(G, t)); }).length ? mailAll(G, sheet, ctx, '《' + sheet.title + '》：' + sheet.text, { type: 'personal', what: '寄赠', reply: false }) : { did: [], arrivals: [] };
      return { ok: true, did: [{ what: '存进文苑', ref: 'work:' + work.id }].concat(sent.did), arrivals: sent.arrivals };
    },
    leave: function (s) { return s.thorn ? [{ from: '众人', title: '《' + s.title + '》' + (typeof s.thorn === 'string' ? '刺' + s.thorn : '语带讥刺') + '，旁人怎么看、会不会因言获罪', keys: ['work:work:' + s.id] }] : []; },
    news: function (s) { return local(s, s.who.name + '作《' + s.title + '》，有人传诵'); },
    title: function (s) { return '作《' + s.title + '》'; }
  });

  // ─── 自由：填不进格子的，诏书告示里另下的令也算。这里不办，效果全归裁判；差了人的，人先动身 ───
  register('自由', {
    who: function () { return OK; },
    check: function (G, sheet) { return sheet.text ? OK : no('没写要办什么'); },
    act: function (G, sheet) { return { ok: true, did: sheet.agent ? [{ what: str(sheet.agent) + '动身' }] : [], arrivals: [] }; },
    leave: function (s) { return [{ from: '自由', title: clip(s.title || s.text, 24) + '，办成怎样' }]; },
    news: function () { return []; },
    title: function (s) { return clip(s.title || s.text, 24); }
  });

  // ─── 旧行为归哪一种（4.2 普查）。对不上的一律「自由」；null 是不算行动的 ───
  var CENSUS = {
    书: 'send_letter private_correspondence correspond_secret share_intelligence propose_match',
    文: 'petition impeach recommend request_funds petition_jointly guarantee',
    见: 'seek_audience ordinary_interaction private_visit seek_instruction invite_banquet farewell_feast welcome_feast mentor reconcile mediate entrust_orphan',
    作: 'duel_poetry',
    动: Object.keys(OLD).join(' ') + ' gift_present',
    自由: 'conspire obstruct slander build_network court_politics palace_intrigue reform request_loyalty assist commission form_clique master_disciple marriage_alliance'
  };
  var NOT_ACTS = { private_life: '记进他自己的记忆', office_tenure: '引擎的任期' };
  var byOld = Object.create(null);
  Object.keys(CENSUS).forEach(function (k) { CENSUS[k].split(' ').forEach(function (t) { byOld[t] = k; }); });
  function classify(type) { return NOT_ACTS[type] ? null : byOld[type] || '自由'; }

  // 这张单子碰到的东西，都带编号：并案、查撞车用
  function touched(sheet) {
    var out = arr(sheet.to).filter(function (t) { return t.id || t.name; }).map(function (t) { return t.type + ':' + (t.id || t.name); });
    if (sheet.on) out.push('doc:' + sheet.on);
    if (sheet.kind === '动' && DEEDS[sheet.sub]) out = out.concat(DEEDS[sheet.sub].touch(sheet));
    return out.concat(arr(sheet.keys)).filter(function (k, i, all) { return k && all.indexOf(k) === i; });
  }

  TM.ActKinds = {
    version: 1, get: function (n) { return kinds[str(n)] || null; }, names: function () { return Object.keys(kinds); }, register: register,
    counted: counted, touched: touched, storesOf: storesOf, classify: classify, census: function () { return { of: Object.assign({}, byOld), notActs: Object.assign({}, NOT_ACTS) }; },
    title: function (sheet) { var k = kinds[sheet.kind]; return k ? str(k.title(sheet)) : str(sheet.kind); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
