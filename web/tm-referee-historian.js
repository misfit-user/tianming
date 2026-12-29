// tm-referee-historian.js — 裁判的史官：按回执写真正的史书（推演两分·推5 成史）
//
// 单独一次调用，不在裁判的对话里：裁判全知，史官只看传到玩家所扮的人那里的。
// 给他看的都由代码从账上拿：诏令原文和着落（办成、办了几样、没办成的缺哪几样）、这几件下落了账的实数、裁判替臣下写的奏报（可以报喜不报忧，
//   写成「某某奏称」）、天下公开的消息、库银期初和动用、前篇末段。暗案、心性、别的势力自家的事不给；路远的，到了那天才进史。
// 写完拿全文再和账对一遍（各写口结案核那一套）：账上没有的退回去重写一次，还有就在案卷上标「史笔待核」，不替他改。
// 调不通、交不出来的，照账直书，没落实的令一样写明。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var OUT = { '标题': 'szjTitle', '时政记': 'shizhengji', '总结': 'szjSummary', '实录': 'shiluText', '史臣曰': 'zhengwen', '一句话': 'turnSummary', '近况': 'playerStatus', '内心': 'playerInner' };
  var MAX_ROWS = 80, MAX_TOKENS = 8000, COURIER_KM = 80, LATE_MAX = 60;
  // 落了账、玩家却看不见的：人心里的事、裁判自己的账；和战易主只认互证过的公开大事
  var QUIET = { diplomacy: 1, succession: 1, establish: 1, fall: 1, affinity: 1, registerMeasure: 1, setMeasureVisibility: 1, reportGap: 1, message: 1, timeline: 1 };
  var QUIET_PERSON = /心性|立场|立志|进展|遂志|弃志/;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? String(Math.round(v * 1e4) / 1e4) : ''; }
  function clean(s) { // 编号、路径、引擎的话不进史
    return str(s).split('\n').filter(function(l) { return !/^引擎照|^记在 /.test(l); }).join(' ').replace(/〔[^〕]*〕/g, '').replace(/\s+/g, ' ').slice(0, 400);
  }

  // ─── 谁看得见 ───
  function playerFac(g) {
    var id = str(g.startContext && g.startContext.playerFactionId), name = str((g.playerInfo || {}).factionName || (global.P && global.P.playerInfo || {}).factionName), all = arr(g.facs);
    return all.filter(function(f) { return f && (f.isPlayer || (id && str(f.id) === id)); })[0] || all.filter(function(f) { return f && name && str(f.name) === name; })[0] || null;
  }
  function facRef(g, ref) {
    var k = str(ref && typeof ref === 'object' ? ref.id || ref.name : ref);
    return k ? arr(g.facs).filter(function(f) { return f && (str(f.id) === k || str(f.name) === k); })[0] || null : null;
  }
  // 这一笔动的是哪几方的
  function sidesOf(g, row) {
    var refs = [row.faction, row.side, row.fac, row.who && row.who.side, row.row && row.row.faction].concat(arr(row.sides), arr(row.legs).map(function(l) { return l.faction; }));
    arr(row.edits).forEach(function(e) {
      var m = /^(facs|armies|chars)\.(\[faction=([^\]]+)\]|\[[^\]]+\]|[^.]+)/.exec(e.at), k = m && (m[3] || m[2].replace(/^\[|\]$/g, ''));
      if (!m) return;
      var it = m[3] || m[1] === 'facs' ? null : arr(g[m[1]]).filter(function(x) { return x && (str(x.name) === k || str(x.id) === k); })[0];
      refs.push(it ? it.factionId || it.faction : k);
    });
    return refs.map(function(r) { return facRef(g, r); }).filter(Boolean);
  }
  function abroad(g, row) { var s = sidesOf(g, row), me = playerFac(g); return s.length > 0 && !!me && s.indexOf(me) < 0; }
  function placeOf(row) {
    var at = arr(row.edits).map(function(e) { return (/^place\.([^.[\]*]+)/.exec(e.at) || [])[1]; }).filter(Boolean)[0];
    return at || str(row.regionName || row.place || row.region);
  }
  function home(g) { var pc = TM.Player && TM.Player.getCharacter && TM.Player.getCharacter(g); return str(pc && pc.location) || str(g._capital) || str((g.playerInfo || {}).capital); }
  function wayDays(g, place) { // 驿报几日到；说不准的当到了
    if (!place || typeof global._ltRouteKm !== 'function') return 0;
    try { var km = global._ltRouteKm(home(g), place); return typeof km === 'number' && km > 0 ? Math.round(km / COURIER_KM) : 0; } catch (e) { return 0; }
  }
  function today(g) { return TM.SimTime && typeof TM.SimTime.now === 'function' ? Number(TM.SimTime.now(g)) || 0 : (Number(g.turn) || 1) * 30; }
  function turnDays(ctx) { var w = ctx && ctx.meta && ctx.meta.clockWindow; return Number(w && w.elapsedDays) || (typeof global._getDaysPerTurn === 'function' ? Number(global._getDaysPerTurn()) : 0) || 30; }

  // ─── 账上的话 ───
  /** 改账的一笔怎么写进史：原来多少、现在多少都是账上的实数；叫不出名目的留在账上 */
  function editFacts(edits) {
    return arr(edits).map(function(x) {
      var name = str(x.label).replace(/[<>\r\n]/g, '').slice(0, 40);
      if (!name || /^chars\./.test(x.at)) return ''; // 人身上的数（忠诚、野心、才具）谁也看不见，要写进史的由奏报说
      if (/\.statusEffects/.test(x.at)) return str((/^place\.\[?([^.[\]]+)/.exec(x.at) || [])[1]) + (x.op === 'push' ? '有「' + name + '」。' : '「' + name + '」已过。');
      if (x.op === 'push') return '新立「' + name + '」' + (x.after && num(x.after.amount) ? '，每年 ' + num(x.after.amount) : x.after && num(x.after.soldiers) ? '，' + num(x.after.soldiers) + ' 人' : '') + '。';
      if (x.op === 'remove') return '革去「' + name + '」。';
      return x.count === 1 && num(x.before) && num(x.after) ? name + '由 ' + num(x.before) + ' 改为 ' + num(x.after) + '。' : '';
    }).filter(Boolean).join('');
  }

  function due(row) { return row.tool === 'timeline' && str(row.title) ? '已定期限：' + clean(row.title) + '（拟于第 ' + row.day + ' 日，还没有发生）' : ''; }

  // 诏令、案子、消息，各归各的
  function gather(game, ctx, asm, pub) {
    var items = asm.docket ? asm.docket.items() : [], book = asm.writes.book.list(), out = { orders: [], court: [], world: [], late: [], refs: [] };
    var shown = {}, days = turnDays(ctx), now = today(game);
    pub.forEach(function(r) { shown[r.id] = r; });
    function rowsUnder(it) {
      return book.filter(function(r) { return r.matter === it.id && !r.slip; }).map(function(r) {
        var pubRow = shown[r.receipt];
        if (pubRow) { pubRow.used = true; out.refs.push(pubRow); if (r.tool !== 'message') return due(r) || pubRow.fact; }
        if (QUIET[r.tool] || (r.tool === 'person' && QUIET_PERSON.test(str(r.kind))) || it.hasHiddenSource) return '';
        // 改账一笔里几处各算各的：哪一方的、多远、叫不叫得出名目
        var text = (r.tool === 'edit' ? arr(r.edits).map(function(e) { return { tool: r.tool, edits: [e] }; }) : [r]).map(function(one) {
          var t = abroad(game, one) ? '' : one.tool === 'edit' ? editFacts(one.edits) : clean(asm.writes.book.line(r.receipt)), place = placeOf(one), way = t ? wayDays(game, place) : 0;
          if (way > days / 2) { out.late.push({ text: t, place: place, day: now + Math.round(days / 2) + way }); return ''; } // 事在这一段的当中，过了这段还没到京
          return t;
        }).filter(Boolean).slice(0, 12).join('');
        if (text && !pubRow) out.refs.push({ id: r.receipt, tool: r.tool, fact: text });
        return text;
      }).filter(Boolean);
    }
    items.filter(function(it) { return it.known; }).forEach(function(it) {
      var facts = rowsUnder(it), title = str(it.publicTitle || it.title).replace(/（并\s*\d+\s*件）\s*$/, ''), report = it.hasHiddenSource && !arr(it.orders).length ? '' : clean(it.report);
      if (arr(it.orders).length) {
        out.orders.push({ order: arr(it.orders).join('；').replace(/\s+/g, ' ').slice(0, 600), state: stateOf(it, facts.length), unmet: arr(it.unmet).map(str).filter(Boolean), facts: facts, report: report });
      } else if (facts.length || report) out.court.push({ title: title, facts: facts, report: report });
    });
    book.forEach(function(r) { if (r.tool === 'message' && /^(?:world|local)$/.test(str(r.layer)) && arr(r.delivered).length && str(r.text)) out.world.push((r.origin ? str(r.origin) + '：' : '') + clean(r.text)); });
    pub.forEach(function(r) { if (r.used) return; if (r.tool !== 'message') out.world.push(r.fact); out.refs.push(r); });
    arr(game._refereeLateNews).forEach(function(n) { if (n && n.day <= now + days) out.world.push('（' + str(n.place) + '驿报迟到，是上一段的事）' + str(n.text)); else if (n) out.late.push(n); });
    return out;
  }
  function stateOf(it, landed) {
    if (it.status === 'failed') return '未办成';
    if (it.status === 'deferred' || it.status === 'open' || it.status === 'active') return landed ? '没有办完，下期接着办' : '还没有回奏';
    if (it.outcome === 'partial') return '只办成一部分';
    if (it.outcome === 'paper') return '已议结，没有动任何实账';
    return '已办';
  }

  // 账目实变：只给本方朝廷的，人心的数不给
  function ledger(game, ctx) {
    var F = TM.TurnLedgerFacts && TM.TurnLedgerFacts._parts, me = playerFac(game), tc = game.turnChanges || {};
    if (!F) return '';
    function mine(list, x) { return arr(list).filter(function(c) { var it = c && arr(game[x]).filter(function(y) { return y && str(y.name) === str(c.name); })[0]; return it && me && facRef(game, it.factionId || it.faction) === me; }); }
    var people = mine(tc.characters, 'chars').map(function(c) { return Object.assign({}, c, { changes: arr(c.changes).filter(function(h) { return h && h.field !== 'loyalty'; }) }); });
    var g = Object.assign({}, game, { turnChanges: { characters: people, military: mine(tc.military, 'armies'), parties: tc.parties, map: tc.map } });
    try {
      return [].concat(F.treasuryLines(game), F.postingLines(game, Number(game.turn) || 1), F.metricLines(game, ctx && ctx.input && ctx.input.oldVars), F.peopleLines(g), F.groupLines(g)).join('\n').slice(0, 2600);
    } catch (e) { return ''; }
  }

  function perspective(game) {
    var PI = TM.PerspectiveInfer, p = PI && typeof PI.buildPromptBlock === 'function' ? PI.buildPromptBlock(game, { quota: 12 }) : null;
    return p && !p.isSovereign ? p : null;
  }
  function sees(game, persp, text) { return !persp || TM.PerspectiveInfer.isKnownToSeat(game, persp.seat, { text: text }).known; }

  function style(game) { // 剧本作者定的文风
    var sc = null;
    try { sc = typeof global.findScenarioById === 'function' && game.sid ? global.findScenarioById(game.sid) : null; } catch (e) { sc = null; }
    var s = [str(sc && sc.scnStyle), str(sc && sc.scnStyleRule)].filter(Boolean).join('。');
    return s ? '7. 这部剧本的文风：' + s.slice(0, 300) : '';
  }

  function request(game, ctx, g, persp) {
    var spec = (TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.prompt && TM.Endturn.AI.prompt.recordSpecs || function() { return {}; })(ctx), time = typeof global.getTSText === 'function' ? global.getTSText(Number(game.turn) || 1) : '';
    function plain(s) { return str(s).replace(/\\n/g, '\n'); }
    var ask = [['标题', spec.szjTitle], ['时政记', spec.shizhengji], ['总结', spec.szjSummary], ['实录', spec.shilu], ['史臣曰', '八十到一百六十字的短评，带立场，不添事实；没什么可评就空着'], ['一句话', spec.turnSummary], ['近况', spec.playerStatus], ['内心', spec.playerInner]];
    var system = ['你是史官，把这一段日子写成史。只写传到这里的事，素材都在下面。',
      '1. 素材里没有的，不写成发生过：不添人名、官职、数目、战事、死亡、任免。人名、官名、数目照抄，不改大小、不换单位。',
      '2. 令没办成、只办成一部分的，照实写没办成，写明缺的是哪几样，不替谁圆。',
      '3. 标着「奏称」的是臣下的话，未必属实：写成「某某奏称」「据某某奏」，不替他坐实；和账上的数对不上，两边都写出来。',
      '4. 写人怎么办、遇了什么阻碍，要从素材里看得出来。素材薄就写短，字数是上限，不凑字、不编对白。',
      '5. 承接前篇，但前篇写过的不重写一遍。',
      '6. 不出现编号、路径、英文、「回执」「案单」「裁判」「系统」这类局外的词。',
      style(game),
      '交卷按段写，每段先单独一行写段名，写成 <<<时政记>>> 这样，再写正文。要的几段：'].filter(Boolean).concat(ask.map(function(a) { return '<<<' + a[0] + '>>> ' + plain(a[1]); })).join('\n');
    var parts = [];
    function add(head, lines) { lines = lines.filter(Boolean); if (lines.length) parts.push('【' + head + '】\n' + lines.join('\n')); }
    if (persp) parts.push(persp.sc1dBlock);
    add('时间', [time || '第 ' + game.turn + ' 期']);
    add(persp ? '本人这一段下的令、办的事' : '本期诏令和着落', g.orders.map(function(o, i) {
      return (i + 1) + '. 「' + o.order + '」：' + o.state + (o.unmet.length ? '；没有落实的：' + o.unmet.join('、') : '') + (o.facts.length ? '\n   账上落实：' + o.facts.join(' ') : '') + (o.report ? '\n   奏称：' + o.report : '');
    }));
    add('朝局与各处', g.court.map(function(c) { return '· ' + c.title + '：' + c.facts.join(' ') + (c.report ? '　奏称：' + c.report : ''); }));
    add('传到的消息', g.world.map(function(w) { return '· ' + w; }));
    if (!persp) add('账目实变（数目以此为准）', [ledger(game, ctx)]);
    var last = arr(game.shijiHistory).slice(-1)[0];
    add('前篇末段（接文气用，不重写）', [str(last && last.shizhengji).slice(-500)]);
    return { system: system, tools: [], transport: 'native', messages: [{ role: 'user', text: parts.join('\n\n') }] };
  }

  function parse(text) {
    var out = {}, bits = str(text).split(/<<<\s*([^<>\n]{1,8}?)\s*>>>/);
    for (var i = 1; i < bits.length; i += 2) if (OUT[bits[i]] && str(bits[i + 1])) out[OUT[bits[i]]] = str(bits[i + 1]).replace(/^```\w*\n?|```$/g, '').trim();
    return str(out.shizhengji).length >= 40 ? out : null;
  }

  // 照账直书：史官没交出来时用，也照样读得通
  function plainText(g) {
    var lines = g.orders.map(function(o) { return '诏令「' + (o.order.length > 60 ? o.order.slice(0, 60) + '……' : o.order) + '」' + o.state + '。' + o.facts.join('') + (o.report ? '奏称：' + o.report : ''); });
    g.court.forEach(function(c) { lines.push(c.title + '：' + c.facts.join('') + (c.report ? '奏称：' + c.report : '')); });
    return lines.concat(g.world).filter(Boolean);
  }
  function personnel(book, seen) { // 人事变动那一栏：只列账上落了、史里看得见的
    return book.filter(function(r) { return seen[r.receipt] && (r.tool === 'office' || r.tool === 'death') && r.who && str(r.who.name); }).map(function(r) {
      return { name: str(r.who.name), former: arr(r.off).map(str).join('、'), change: r.tool === 'death' ? '卒' : str(r.kind) === '罢免' ? '罢免' + (r.after ? '，' + str(r.after) : '') : str(r.kind) + str(r.post), reason: '' };
    });
  }

  /**
   * @param {object} game
   * @param {object} asm 案单和写口（casebook 装配的那份）
   * @param {{receipts:Array, call:function, callOptions:object, skip:boolean}} opts receipts 是已互证过的公开大事
   * @returns {{text:object, refs:Array, late:Array, error:string, fallback:boolean, doubts:Array<string>, usage:object|null, personnel:Array}}
   */
  async function write(game, ctx, asm, opts) {
    var g = gather(game, ctx, asm, opts.receipts.slice(0, MAX_ROWS)), persp = perspective(game), seen = {}, usage = null, got = null, error = '', doubts = [];
    g.refs.forEach(function(r) { seen[r.id] = true; });
    g.court = g.court.filter(function(c) { return sees(game, persp, c.title + ' ' + c.facts.join(' ') + ' ' + c.report); });
    var empty = !g.orders.length && !g.court.length && !g.world.length;
    if (typeof opts.call === 'function' && !opts.skip && !empty) {
      try {
        var conv = request(game, ctx, g, persp), said = '', round = 0, rewritten = false;
        for (;;) {
          var r = await Referee.steady(opts.call, conv, opts.callOptions, { tries: 5, sleep: opts.sleep }); // 账都落定了，别因为断一下网就少一篇史
          if (r && r.usage) { usage = usage || { input: 0, output: 0 }; usage.input += Number(r.usage.input) || 0; usage.output += Number(r.usage.output) || 0; }
          var t = r && r.ok ? str(r.text || (r.assistant && r.assistant.text)) : '';
          if (!t) { error = '史官没有回音'; break; }
          said = said && !rewritten ? said + '\n' + t : t;
          var cut = /max_tokens|length/.test(str(r.stop));
          if (cut && ++round <= 2) { conv.messages.push({ role: 'assistant', text: t }, { role: 'user', text: '断在这里了，从断处接着写完，前头的不重写。' }); continue; }
          var one = parse(said);
          if (!one) { error = got ? '' : '史官交的卷认不出时政记'; break; }
          got = one;
          doubts = typeof asm.writes.checkText === 'function' ? asm.writes.checkText([one.shizhengji, one.shiluText, one.zhengwen].filter(Boolean).join('\n')) : [];
          if (!doubts.length || rewritten) break;
          rewritten = true; said = '';
          conv.messages.push({ role: 'assistant', text: t }, { role: 'user', text: '这几处账上没有，不能写成发生过：' + doubts.slice(0, 8).join('；') + '。改掉，整篇重交，段名照旧。' });
        }
      } catch (e) { error = '史官调用失败：' + str(e && e.message || e).slice(0, 80); }
    }
    return { text: got, plain: plainText(g), refs: g.refs, late: g.late.slice(-LATE_MAX), error: got ? '' : error, fallback: !got, doubts: got ? doubts : [], usage: usage, personnel: personnel(asm.writes.book.list(), seen) };
  }

  Referee.Historian = { write: write, editFacts: editFacts, MAX_TOKENS: MAX_TOKENS };
})(typeof window !== 'undefined' ? window : globalThis);
