// tm-act-kinds.js — 行动的种类目录（推演两分·演1，tuiyan-liangfen.md 4.2；总纲 13.5、13.6）
//
// 每一种填同样六格：
//   who    谁能做：信递不出、人见不着、路走不了的（下狱、被俘……）拦下；没有权下令的、越权的不拦，回 over 写明缘故，交裁判一起判
//   check  查什么：认不认得出、在不在一地、写没写全；办不办得到不在这里判
//   act    当天的事：写了信、动了身、单子立了，只有这些；信和人在路上按日子走。粮、钱、兵、官职、关系一样不动
//   leave  留给裁判：这件事造成的一切结果，一张单子至多一条。只看单子上写的，不看世界、不读字眼、不掷骰，同一张永远一样
//   news   出什么消息：哪一层、在哪、多大（暗的不出）
//   title  单子上怎么叫这件事
// 另有一格可有可无：facts，账上眼下是什么样，照实抄给裁判看，不据它拦人。
// 截获、赶路这些照各子系统现有的规矩由引擎办，不在这里另算。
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
  // 被废、下狱、流亡的人下的令：有没有人听归裁判，这里只写明缘故
  function noWrit(ctx) { var c = ctx.seat && ctx.seat.channels && ctx.seat.channels.ling; return c && !c.open ? c.reason || '此时无权下令' : ''; }
  function people(sheet) { return arr(sheet.to).filter(function (t) { return t.type === 'char'; }); }
  function charOf(G, t) { return arr(G.chars).filter(function (c) { return c && str(c.id) === str(t.id); })[0] || null; }
  function living(ch) { return !!ch && ch.alive !== false && ch.dead !== true; }
  function sameId(a, b) { return !!a && !!b && str(a.id) === str(b.id); }
  function names(sheet) { return arr(sheet.to).map(function (t) { return t.name || t.id; }).join('、'); }
  function samePlace(a, b) { return typeof root._isSameLocation === 'function' ? root._isSameLocation(a, b) : str(a) === str(b); }
  function letterOf(G, ref) { var id = str(ref).replace(/^letter:/, ''); return arr(G.letters).filter(function (l) { return l && str(l.id) === id; })[0] || null; }
  function reader(G, t) { var ch = charOf(G, t); return !living(ch) ? no(t.name + '已不在人世') : OK; }
  // 寄一封：因哪封来信而写的，照回信办，来信那头跟着算复了
  var URGENT = { 急: 'urgent', 特急: 'extreme' };
  function mail(G, sheet, ctx, to, text, how) {
    var CL = TM.CourierLetters, cause = /^letter:/.test(sheet.cause || '') ? letterOf(G, sheet.cause) : null, res;
    var spec = { fromChar: ctx.ch, toChar: to, content: text, letterType: how.type, urgency: URGENT[sheet.urgency] || sheet.urgency || how.urgency || 'normal', replyExpected: how.reply, subjectLine: how.subject };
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
    act: function (G, sheet, ctx) { return mailAll(G, sheet, ctx, sheet.text, { type: 'personal', what: '寄出', reply: true, subject: sheet.title }); },
    leave: function () { return []; },
    news: function () { return []; },
    title: function (s) { return '致' + names(s) + '书'; }
  });

  // ─── 文：公文。发出，按路程到收文的人；贴在外头给众人看的（告示），看众人怎么应 ───
  // 「拟议」是中枢首席给递到御前的奏疏附的一句怎么批（演5a）：不另发文，附在那道疏上
  function forCrowd(sheet) { return sheet.sub !== '拟议' && !people(sheet).length; }
  register('文', {
    // 能写信就能递；下行的令没有权下的，写明缘故
    who: function (G, sheet, ctx) {
      var may = channel('shu')(G, sheet, ctx);
      return may.ok && (forCrowd(sheet) || ['诏令', '札付', '牌票', '告示'].indexOf(sheet.sub) >= 0) ? { ok: true, over: noWrit(ctx) } : may;
    },
    check: function (G, sheet) {
      if (!sheet.text) return no('文书里没有字');
      if (sheet.sub === '拟议') return TM.ActorInbox && TM.ActorInbox.onDesk(G).some(function (m) { return 'memorial:' + m.id === str(sheet.on); }) ? OK : no('这道奏疏不在御前，或已经批过');
      if (forCrowd(sheet)) return sheet.to.length || sheet.sub === '告示' ? OK : no('没写发给谁、贴在哪');
      return people(sheet).map(function (t) { return reader(G, t); }).filter(function (r) { return !r.ok; })[0] || OK;
    },
    act: function (G, sheet, ctx) {
      if (sheet.sub === '拟议') return root._tmAttachNiyi(str(sheet.on).replace(/^memorial:/, ''), ctx.ch, sheet.text) ? { ok: true, did: [{ what: '拟议附上', ref: str(sheet.on) + ':niyi' }], arrivals: [] } : no('没能附上');
      if (forCrowd(sheet)) return { ok: true, did: [{ what: '贴出', at: names(sheet) || sheet.at }], arrivals: [] };
      // 答玩家来的那封信，照回信办，来信那头才算有了下文；另起一件的才是奏疏。朱批回传不是问话，接着再奏的还是奏疏
      var me = TM.Player && TM.Player.getCharacter(G), ask = /^letter:/.test(sheet.cause || '') ? letterOf(G, sheet.cause) : null, answering = ask && !ask._memorialReply && sameId({ id: ask.fromId }, me) && TM.CourierLetters.canReply(G, ask, ctx.ch);
      var up = people(sheet).filter(function (t) { return sameId(t, me) && !answering && typeof root._tmSendMemorial === 'function'; })[0];
      if (!up) return mailAll(G, sheet, ctx, sheet.text, { type: 'report', what: '发出', urgency: 'urgent', reply: true });
      var sent = root._tmSendMemorial(ctx.ch, { title: sheet.title, type: sheet.sub, content: sheet.text, secret: sheet.secret });
      return sent.ok ? { ok: true, did: [{ what: '递上', ref: 'memorial:' + sent.memorial.id }], arrivals: [{ what: '奏疏', ref: 'memorial:' + sent.memorial.id, to: { id: str(up.id), name: up.name }, day: sent.day }] } : no(sent.why);
    },
    // 文里另下了令的，令的效果归同一道文书的「自由」，这里不重复立
    leave: function (s) { return forCrowd(s) && !(s.args && s.args.carries) ? [{ from: '自由', title: '「' + clip(s.title || s.text, 18) + '」贴出，收不收效，' + (names(s) || '本地') + '的人信不信' }] : []; },
    news: function (s) { return forCrowd(s) ? [{ layer: '地方', place: names(s) || s.at, text: '贴出' + (s.sub || '文书') + '：' + clip(s.title || s.text, 30), size: '中' }] : []; },
    title: function (s) { return s.sub === '拟议' ? '给奏疏拟议' : forCrowd(s) ? '出' + (s.sub || '告示') : (s.sub || '文书') + '致' + names(s); }
  });

  // ─── 批：到本站文书的准、驳、转呈、压下。当场定，回批按路程走 ───
  var VERDICTS = ['准', '驳', '转呈', '压下'];
  // 别国递来的约书（演5c）：答复走外交那本账，允是签字，改约是还价；两边都签了才成约
  var PACT = { 允: 'accept', 不允: 'reject', 改约: 'counter', 缓议: 'defer' };
  var PACT_WHY = { final_signature_authority_required: '他没有定约的权，只能递话', current_representative_authority_required: '他代表不了这一方', counter_terms_required: '改约要写明改成怎样', proposal_already_resolved: '这份约书已经了结' };
  function pactOf(sheet, ch) {
    var D = TM.FactionDiplomacy, id = /^pact:/.test(str(sheet.on)) ? str(sheet.on).slice(5) : '';
    return id && D && D.awaiting ? D.awaiting().filter(function (r) { return r.id === id && r.actor === ch; })[0] || null : null;
  }
  function answerPact(sheet, ch) {
    var r = pactOf(sheet, ch), bound = r && TM.PoliticalActions.bind(r.organization, str(ch.id), { source: 'actor', sourceId: 'pact:' + sheet.id }), got;
    if (!bound) return no('这份约书他答不了');
    got = TM.FactionDiplomacy.applyResponses(r.organization, [{ proposalId: r.id, proposalVersion: r.version, decision: PACT[sheet.verdict], counterTerms: sheet.verdict === '改约' ? sheet.text : undefined, reason: sheet.text }], null, { binding: bound }).results[0] || {};
    if (got.outcome !== 'submitted' && got.outcome !== 'completed') return no(PACT_WHY[got.reason] || '没能答复');
    return { ok: true, did: [{ what: got.outcome === 'completed' ? '两边都签了，约成' : '答复了约书：' + sheet.verdict, ref: str(sheet.on) }], arrivals: [] };
  }
  register('批', {
    who: function (G, sheet, ctx) { return /^pact:/.test(str(sheet.on)) ? OK : channel('pi')(G, sheet, ctx); },     // 答不答得了约书，外交那本账看他的权
    check: function (G, sheet, ctx) {
      var l = letterOf(G, sheet.on);
      if (/^pact:/.test(str(sheet.on))) return !PACT[sheet.verdict] ? no('答约书写允、不允、改约、缓议之一') : pactOf(sheet, ctx.ch) ? OK : no('这份约书不在他手上，或已经了结');
      if (VERDICTS.indexOf(sheet.verdict) < 0) return no('批语写准、驳、转呈、压下之一');
      if (!l || str(l.toId) !== str(ctx.ch.id) || !TM.CourierLetters.canReply(G, l, ctx.ch)) return no('这件文书不在他案头，或已经批过');
      if (sheet.verdict === '转呈') return people(sheet).length ? reader(G, people(sheet)[0]) : no('没写转呈给谁');
      return OK;
    },
    act: function (G, sheet, ctx) {
      var l = letterOf(G, sheet.on), CL = TM.CourierLetters, r;
      if (/^pact:/.test(str(sheet.on))) return answerPact(sheet, ctx.ch);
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
    facts: function (G, sheet) { var l = letterOf(G, sheet.on); return l ? ['所准的是' + l.from + '来文「' + l.content + '」'] : []; },
    // 准了的是一道令：落到实处怎样归裁判。批奏疏由奏疏那一路立案，这里不重复立
    leave: function (s) { return s.verdict === '准' && /^letter:/.test(s.on || '') ? [{ from: '令下', title: '准了' + (s.title ? '「' + s.title + '」' : '来文所请') + '，落到实处怎样' }] : []; },
    news: function () { return []; },
    title: function (s) { return /^pact:/.test(str(s.on)) ? '答复约书：' + s.verdict : (s.verdict || '批') + '了' + (s.title ? '「' + s.title + '」' : '来文'); }
  });

  // ─── 见：同在一地才见得成。先登门，见不见由对方定，他另交一张「应见」「不见」；说出口的话成为在场者的共知，想探的、想瞒的只归本人（演4）───
  var DOOR = /^(应见|不见)$/;
  function audience(sheet) { return /^(问对|求见)$/.test(sheet.sub); }
  register('见', {
    who: channel('jian'),
    check: function (G, sheet, ctx) {
      var to = people(sheet), bad = '';
      if (DOOR.test(sheet.sub)) return !TM.Acts.atDoor(G, sheet.cause, ctx.ch) ? no('门上没有等他见的这一位') : sheet.sub === '应见' && !sheet.text ? no('没写当面说的话') : OK;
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
    act: function (G, sheet, ctx) {
      var me = TM.Player && TM.Player.getCharacter(G), up, r;
      if (DOOR.test(sheet.sub)) { TM.Acts.answerVisit(G, sheet.cause, ctx.ch, sheet); return { ok: true, did: [{ what: sheet.sub === '应见' ? '见了面' : '没有见', at: sheet.at }], arrivals: [] }; }
      // 求见玩家的，递进问对的「待见」名单，见不见由玩家
      up = people(sheet).filter(function (t) { return sameId(t, me); })[0];
      if (up) {
        r = typeof root.executeSeekAudienceBehavior === 'function' ? root.executeSeekAudienceBehavior(ctx.ch, null, { reason: sheet.text || '请见陈事', topic: sheet.title, actionId: sheet.id }) : null;
        if (!r || r.outcome !== 'submitted') return no('递不进求见的名帖' + (r && r.reason === 'foreign_court' ? '：外邦的人要走使节' : ''));
        sheet.sub = '求见';
        if (!arr(r.operationRefs).some(function (x) { return x && x.kind === 'audience'; })) return { ok: true, did: [{ what: '不在一处，改递了一封书' }], arrivals: [] };
      }
      return { ok: true, did: [{ what: '登门求见', at: sheet.at }], arrivals: [], meet: people(sheet).map(function (t) { return { id: t.id, name: t.name, state: '候见' }; }) };   // 对方的话已经写在单子上的，是见过了才补记的（tm-acts.js）
    },
    // 问对、求见是玩家当面的事，说完就完了；别的登门去见、密会谈出什么结果归裁判
    leave: function (s) { return audience(s) || DOOR.test(s.sub) ? [] : [{ from: '会面', title: (s.secret ? '密会' : '见') + names(s) + '，谈出什么结果' }]; },
    news: function (s) { return DOOR.test(s.sub) ? [] : local(s, s.who.name + '过访' + names(s)); },
    title: function (s) { return DOOR.test(s.sub) ? (s.sub === '应见' ? '见了来客' : '没有见来客') : (s.secret ? '密会' : '见') + names(s); }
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

  // ─── 动：写明了要办哪一样、多少的令。当天只立单子、发出文书：粮、钱、兵、官职、关系一样不动，成不成、动多少全归裁判 ───
  // need：要写明哪些数，缺了整条改按「自由」；over：归不归他管；check：只核认不认得出、写没写全，办不办得到不在这里判；
  // facts：账上眼下是什么样，照实抄给裁判看；run：当天发得出去的文书；touch：碰到的东西；word：这件事怎么叫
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
  function armyOf(G, sheet) { var id = str(sheet.args && sheet.args.army); return arr(G.armies).filter(function (a) { return a && str(a.id) === id; })[0] || arr(G.armies).filter(function (a) { return a && a.name === id; })[0] || null; }
  function headcount(army) { return Number(army.soldiers != null ? army.soldiers : army.size) || 0; }
  function none() { return []; }
  function fine() { return OK; }
  function free() { return ''; }
  function sent(what) { return { ok: true, did: [{ what: what }], arrivals: [] }; }
  var DEEDS = {
    开仓: {
      need: ['grain', 'money', 'cloth'],
      over: function (G, sheet, ctx) {
        var id = str(sheet.args && sheet.args.store), c = (ctx.seat && ctx.seat.charges) || {};
        var mine = arr(c.regions).some(function (r) { return r.id === id || r.name === id || arr(r.regionIds).indexOf(id) >= 0; }) || storesOf(G, ctx.seat).some(function (d) { return str(d.id) === id || str(d.name) === id; }) || arr(c.treasuries).some(function (t) { return t.id === id || t.name === id; });
        return mine || (ctx.seat && ctx.seat.ruler) ? '' : '这处的仓不归他管';
      },
      check: function (G, sheet, ctx) {
        var v = storeOf(G, sheet, ctx);
        if (!v.ok) return no(v.reason);
        return sheet.real && Object.keys(RES).some(function (k) { return (sheet.real[k] || 0) > (sheet.amounts[k] || 0); }) ? no('实发的比开出的还多') : OK;
      },
      facts: function (G, sheet, ctx) {
        var v = storeOf(G, sheet, ctx), out = [v.label + '账上眼下' + Object.keys(RES).filter(function (k) { return sheet.amounts[k] > 0; }).map(function (k) { return '有' + stockOf(G, v, k) + RES[k]; }).join('、')];
        // 明面上开出的数和他暗中打算实发的数，分两份写（13.6）
        if (sheet.real) out.push('他打算实发' + (sums(sheet.real) || '无') + '，余下的归自己，明面上仍报' + sums(sheet.amounts));
        return out;
      },
      run: function (G, sheet, ctx) { return orders(G, sheet, ctx, sent('令已写下')); },
      touch: function (s) { return ['store:' + str(s.args && s.args.store)]; },
      word: function (s) { return '开仓' + sums(s.amounts) + (names(s) ? '赈' + names(s) : ''); }
    },
    发兵: {
      need: ['soldiers'],
      over: function (G, sheet, ctx) {
        var id = str(sheet.args && sheet.args.army), c = (ctx.seat && ctx.seat.charges) || {};
        return arr(c.armies).some(function (a) { return a.id === id || a.name === id; }) || (ctx.seat && ctx.seat.ruler) ? '' : '这支兵不归他带';
      },
      check: function (G, sheet) { return !armyOf(G, sheet) ? no('查无此军') : !placeOf(sheet) ? no('没写开往哪里') : OK; },
      facts: function (G, sheet) {
        var a = armyOf(G, sheet), on = arr(G.marchOrders).filter(function (o) { return o && o.status === 'marching' && o.armyId === a.id; })[0];
        return [a.name + '眼下在' + (a.garrison || a.location || '不明之处') + '，有' + headcount(a) + '人' + (on ? '，正开往' + on.to : '')];
      },
      run: function () { return sent('军令已写下'); },
      touch: function (s) { return ['army:' + str(s.args && s.args.army)]; },
      word: function (s) { return '发兵' + s.amounts.soldiers + '人往' + placeOf(s); }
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
  // 馈赠（4.5 二）：礼送到门上，银钱不动。收不收是收礼的人自己的主意，另交一张「签收」「拒收」；过不过账、人情怎么算归裁判
  DEEDS.gift_present = {
    need: ['money'],
    over: free,
    check: function (G, sheet, ctx) {
      var to = people(sheet)[0] && charOf(G, people(sheet)[0]);
      if (!living(to)) return no('没写送给谁');
      return samePlace(to.location, ctx.ch.location) ? OK : no(to.name + '在' + (to.location || '别处') + '，不在一地，交不到手');
    },
    facts: function (G, sheet, ctx) { var pw = ctx.ch.resources && ctx.ch.resources.privateWealth; return [ctx.ch.name + '私产账上眼下' + (pw && isFinite(Number(pw.money)) ? '有' + Math.round(Number(pw.money)) + '两银' : '没有记银数')]; },
    run: function (G, sheet) {
      var t = people(sheet)[0], out = sent('礼送到门上');
      out.give = { obj: 'money:' + sheet.amounts.money, from: sheet.who.id, to: t.id, state: '待收' };
      return out;
    },
    touch: none,
    word: function (s) { return '馈赠' + names(s) + sums(s.amounts); }
  };
  ['签收', '拒收'].forEach(function (sub) {
    DEEDS[sub] = {
      need: null, over: free, facts: none, touch: none,
      check: function (G, sheet, ctx) {
        var row = TM.Acts.get(G, sheet.cause), g = row && row.receipt.give;
        return g && g.state === '待收' && g.to === str(ctx.ch.id) ? OK : no('没有等他收的这一样');
      },
      run: function (G, sheet, ctx) { TM.Acts.answerGift(G, sheet.cause, ctx.ch, sub === '签收' ? '愿收' : '不收'); return sent(sub === '签收' ? '说了收下' : '说了不收'); },
      word: function (s) { return sub + (names(s) ? names(s) + '所赠' : '馈赠'); }
    };
  });
  // 旧行为里归「动」的：也只是下了令
  var OLD = {
    appoint: ['任用', 0], dismiss: ['罢黜', 0], transfer: ['调任', 0], reward: ['赏赐', 0], punish: ['惩处', 0], train_troops: ['操练', 0], patrol: ['巡防', 0], office_duty: ['办公事', 0],
    fortify: ['修城', 1], develop_local: ['兴修', 1], relief: ['赈济', 1], declare_war: ['宣战', 0, true]
  };
  Object.keys(OLD).forEach(function (type) {
    var row = OLD[type];
    DEEDS[type] = {
      need: row[1] ? ['money', 'grain', 'cloth', 'soldiers', 'labor', 'days'] : null, urgent: row[2] === true,
      over: free, check: fine, facts: none,
      run: function () { return sent('令已写下'); },
      touch: function (s) { var a = s.args || {}; return [a.positionId && 'seat:' + a.positionId, a.armyId && 'army:' + a.armyId].filter(Boolean); },
      word: function (s) { return row[0] + (names(s) || placeOf(s)) + sums(s.amounts); }
    };
  });
  var ANSWER = /^(签收|拒收)$/;
  register('动', {
    who: function (G, sheet, ctx) {
      var order = sheet.sub !== 'gift_present' && !ANSWER.test(sheet.sub);
      return { ok: true, over: [order ? noWrit(ctx) : '', DEEDS[sheet.sub].over(G, sheet, ctx)].filter(Boolean).join('；') };
    },
    check: function (G, sheet, ctx) { return DEEDS[sheet.sub].check(G, sheet, ctx); },
    act: function (G, sheet, ctx) { return DEEDS[sheet.sub].run(G, sheet, ctx); },
    facts: function (G, sheet, ctx) { return DEEDS[sheet.sub].facts(G, sheet, ctx); },
    // 收不收是对方那句话，记在送礼的那张单子上一起判，不另立一件
    leave: function (s) { return ANSWER.test(s.sub) ? [] : [{ from: '令下', title: DEEDS[s.sub].word(s) + '，办成怎样', urgent: DEEDS[s.sub].urgent === true }]; },
    news: function (s) { return ANSWER.test(s.sub) ? [] : local(s, s.who.name + (s.sub === 'gift_present' ? '' : '下令') + DEEDS[s.sub].word(s), '中'); },
    title: function (s) { return DEEDS[s.sub].word(s); }
  });
  // 这一样登记过，该写明的数也写了，才算「动」
  function counted(sheet) {
    var d = DEEDS[sheet.sub];
    return !!d && (!d.need || d.need.some(function (k) { return sheet.amounts[k] > 0; }));
  }

  // 体裁、缘起写中文，照文苑的记法存；名单外的照原样
  var GENRES = { 诗: 'shi', 词: 'ci', 曲: 'qu', 赋: 'fu', 歌行: 'ge', 文: 'wen', 记: 'ji', 祭文碑铭: 'ritual', 序跋: 'paratext' };
  var MOTIVES = { 自抒: ['self_express', 'mood'], 送别: ['farewell', 'social'], 酬答: ['response', 'social'], 哀悼: ['mourning', 'private'], 讽谕: ['critique', 'times'], 颂扬: ['celebration', 'times'], 干谒: ['flattery', 'career'], 应制: ['duty', 'duty'], 纪念: ['memorial', 'private'] };
  // 谁的文章传得远：名望在外的传一省、一国〔初值〕
  function renown(ch) { var n = Number(ch && ch.resources && ch.resources.fame) || 0; return n >= 60 ? '大' : n >= 30 ? '中' : '小'; }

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
      var why = MOTIVES[str(a.motive)] || [], learned = Number(ctx.ch.scholarship) || Number(ctx.ch.intelligence) || 0;
      var work = land(Object.assign({}, a, { genre: GENRES[sheet.sub] || sheet.sub, motivation: why[0], triggerCategory: why[1], narrativeContext: str(a.about), quality: learned, politicalRisk: sheet.thorn ? 'high' : 'low', title: sheet.title, content: sheet.text, location: sheet.at, dedicatedTo: people(sheet).map(function (t) { return t.name; }), satireTarget: sheet.thorn ? str(sheet.thorn) : '' }), ctx.ch, { id: 'work:' + sheet.id });
      var sent = people(sheet).filter(function (t) { return !sameId(t, sheet.who) && living(charOf(G, t)); }).length ? mailAll(G, sheet, ctx, '《' + sheet.title + '》：' + sheet.text, { type: 'personal', what: '寄赠', reply: false }) : { did: [], arrivals: [] };
      return { ok: true, did: [{ what: '存进文苑', ref: 'work:' + work.id }].concat(sent.did), arrivals: sent.arrivals };
    },
    leave: function (s) { return s.thorn ? [{ from: '众人', title: '《' + s.title + '》' + (typeof s.thorn === 'string' ? '刺' + s.thorn : '语带讥刺') + '，旁人怎么看、会不会因言获罪', keys: ['work:work:' + s.id] }] : []; },
    news: function (s, ctx) { return local(s, s.who.name + '作《' + s.title + '》，有人传诵', renown(ctx && ctx.ch)); },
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
    label: function (sub) { return OLD[sub] ? OLD[sub][0] : sub === 'gift_present' ? '馈赠' : str(sub); },
    title: function (sheet) { var k = kinds[sheet.kind]; return k ? str(k.title(sheet)) : str(sheet.kind); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
