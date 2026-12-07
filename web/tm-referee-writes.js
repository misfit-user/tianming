// tm-referee-writes.js — 裁判的写口：架子（推演两分·推2-1）
//
// 一类事一个工具（tuiyan-liangfen.md 3.6）。每个写口参数定死；一次调用折成那一类字段的一条，经现有的落账代码
// 单独落（过严格预检的 applyAITurnChanges，各字段原来的落法），落账代码不重写。applyAITurnChanges 本身是一次原子写：
// 预检不过不落，半路出错整批回滚，一笔坏不连累同一轮别的笔。写口别在外面再包一层原子写（runAtomicMutation）：两层套着
// 拍快照，里层要把外层懒拷的整张地图先深拷一遍——推2-1 压测，天启剧本拼长历史的大世界，套着一笔 0.29 秒，不套 0.05 秒。
// 回执写谁（哪一方的）、哪一项、原来、现在；认不出的名字不落，给近似候选。
// 落了的那笔记进账簿（book），归在它办的那件下：写明件号就归那件，没写就归调卷开着的那件；都没有不落。结案核用（推2-5）。
// 裁判管天下，不限一方（第三章开头）：人从各方一起认，回执写明是哪一方的。
//
// 写前闸（推2-4，3.7），落之前依次过：
//   按来处开关：这一件的来处（案单上的 from）关了这个写口，不落。过渡期全开（3.17）；演员接手一块，关一块（第八章）。
//   数得是有限数：参数里哪儿有数都得是有限数。
//   先看后写：写口先认清要写的是哪几样（look），每样都要是这条对话前几轮看过的、那张回执还在眼前、看到的就是现值；
//     不然这笔先不落，回执给现值，记作看过了，下一轮照现值再写就落。查的工具、调卷（推3）用 show 记下给模型看了什么。
//     自己落了的照原来那次看过的算（回执写了落了以后的实数），同一轮接着写同一样不用再看；别处改了的要再看。
//
// 结案核（推2-5，3.7）：结一件时，登记了结案核的写口各拿这件的经过去比它那一类的账和世上，写了没落的当场退回这一件，
//   回执列出哪几样、叫模型补账或者改经过；同一件退回到上限还不符，标未成，以回执为准。扫经过用的是主写回校验器的那份扫法。
//
// 用法：var w = TM.Referee.Writes.create(); TM.Referee.createRun({ tools: 别的工具.concat(w.tools), … }); w.book.of('m1')；
//   结案的工具（推3）调 w.closeMatter(ctx, 件号, { account: 经过 })
// 分办时子裁判拿到的是主裁判同一份工具，记进同一本账簿。
// 各写口在 tm-referee-write-*.js 里登记（define）。推2 只用桩模型测，不接管线：游戏里还没有地方调它（推3 接）。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var TM = global.TM;
  var Referee = TM.Referee = TM.Referee || {};

  var KINDS = []; // 登记的写口，create 照登记的先后出工具
  var NEAR = 5;   // 近似候选至多几个

  function str(v) { return v == null ? '' : String(v).trim(); }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function world() { return global.GM; }

  // ─── 认人：各方的人一起认 ───
  function people() { var g = world(); return g && Array.isArray(g.chars) ? g.chars.filter(Boolean) : []; }
  function dead(ch) { return ch.alive === false || ch.dead === true; }
  // 哪一方的：势力编号（原生开局）或势力名（旧式）
  function sideOf(ch) {
    var g = world(), facs = g && Array.isArray(g.facs) ? g.facs : [];
    var fac = (ch.factionId != null && facs.find(function(f) { return f && f.id === ch.factionId; })) ||
      (ch.faction && facs.find(function(f) { return f && (f.name === ch.faction || f.id === ch.faction); }));
    return str(fac && fac.name || ch.faction || ch.factionName) || '无所属';
  }
  function titleOf(ch) { return str(ch.officialTitle || ch.title || ch.position); }
  // 「乙（后金·总兵）」；同名的带编号
  function label(ch, withId) {
    var bits = [sideOf(ch)], t = titleOf(ch);
    if (t) bits.push(t);
    if (dead(ch)) bits.push('已殁');
    return str(ch.name) + '（' + bits.join('·') + '）' + (withId && ch.id != null ? '〔' + ch.id + '〕' : '');
  }
  function aliasesOf(ch) { return [].concat(ch.aliases || [], ch.formerNames || [], ch._aliases || [], ch.zi || []).map(str).filter(Boolean); }
  function bare(s) { return str(s).replace(/[\s·\-—、，。（）()]/g, ''); }
  function oneOff(a, b) {
    if (a.length !== b.length || a.length < 2) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i] && ++diff > 1) return false;
    return diff === 1;
  }
  // 近似候选：又名 > 差一个字 > 互相包含（去了空格标点比）；同分照名册先后，至多 NEAR 个。死了的照列，标「已殁」
  function nearPeople(key, all) {
    var k = bare(key), rows = [];
    all.forEach(function(ch, i) {
      var name = bare(ch.name), score = -1, note = '';
      if (!name) return;
      if (aliasesOf(ch).indexOf(key) >= 0) { score = 0; note = '又名「' + key + '」'; }
      else if (oneOff(name, k)) score = 1;
      else if (k.length >= 2 && (name.indexOf(k) >= 0 || k.indexOf(name) >= 0)) score = 2;
      if (score >= 0) rows.push({ ch: ch, score: score, i: i, note: note });
    });
    rows.sort(function(a, b) { return a.score - b.score || a.i - b.i; });
    var picked = rows.slice(0, NEAR);
    return picked.map(function(r) {
      var twin = all.some(function(c) { return c !== r.ch && str(c.name) === str(r.ch.name); });
      return label(r.ch, twin) + (r.note ? '，' + r.note : '');
    });
  }
  /**
   * 认一个人：编号，或全名（名册里只有一位叫这个的）。又名、近似的不猜，给候选。
   * @returns {{ch?:object, namesakes?:object[], many?:object[], near?:string[], error?:string}}
   *   ch 认出的人；namesakes 和他同名的别人（照编号认出时）；many 全名对上好几位；near 认不出时的近似候选
   */
  function findPerson(ref) {
    var key = str(ref), all = people();
    if (!key) return { error: '没写是谁' };
    var byId = all.filter(function(c) { return c.id != null && str(c.id) === key; });
    if (byId.length === 1) return { ch: byId[0], namesakes: all.filter(function(c) { return c !== byId[0] && str(c.name) === str(byId[0].name); }) };
    var byName = all.filter(function(c) { return str(c.name) === key; });
    if (byName.length === 1) return { ch: byName[0], namesakes: [] };
    if (byName.length > 1) return { many: byName };
    return { near: nearPeople(key, all) };
  }
  // 认不出、认不准时回执里的那句
  function missText(ref, found) {
    if (found.error) return found.error;
    if (found.many) return '名册里有' + found.many.length + '位「' + str(ref) + '」：' + found.many.map(function(c) { return label(c, true); }).join('；');
    return '未找到「' + str(ref) + '」' + (found.near && found.near.length ? '；近似：' + found.near.join('；') : '；名册里没有相近的名字');
  }

  // ─── 现值：先看后写比的就是它（3.7） ───
  // 一样东西一个键：人是「char:编号」（没编号的旧档人物用全名）。人的现值是写口关心的几样：哪一方、官职、生死
  function keyOf(ch) { return 'char:' + str(ch.id != null ? ch.id : ch.name); }
  function nowOfPerson(ch) {
    var t = titleOf(ch);
    return str(ch.name) + '（' + sideOf(ch) + (t ? '·' + t : '') + '）' + (ch.id != null ? '〔' + ch.id + '〕' : '') + '：' +
      (dead(ch) ? (ch._fakeDeath ? '诈死' : '已殁') : '在世');
  }
  var THINGS = Object.create(null); // 类别 → 认这一类、给现值
  THINGS.char = function(ref) { var f = findPerson(ref); return f.ch ? { key: keyOf(f.ch), text: nowOfPerson(f.ch) } : null; };
  /**
   * 一样东西的现值。ref 写「char:编号或全名」；认不出（没有、同名几位）回 null，不认得的类别抛错。
   * @returns {{key:string, text:string}|null} key 是它的正式键（照编号）
   */
  function now(ref) {
    var s = str(ref), at = s.indexOf(':'), kind = at > 0 ? s.slice(0, at) : '';
    if (!THINGS[kind]) throw new Error('认不出要看的是哪类东西：' + s);
    return THINGS[kind](s.slice(at + 1));
  }
  // 这条对话看过的（循环给的 ctx.seen）。不走循环直接调写口的，自备一本（TM.Referee.seenBook）
  function seenOf(ctx) {
    if (!ctx || !ctx.seen || typeof ctx.seen.get !== 'function' || typeof ctx.seen.saw !== 'function') throw new Error('写口要在推演的对话里用：ctx 缺 seen（这条对话看过的）');
    return ctx.seen;
  }
  /**
   * 查的工具、调卷（推3）给模型看了一样东西：记进这条对话看过的，回它的现值（照它写进回执）。认不出回 null，不记。
   * @param {object} ctx 工具拿到的 ctx
   * @param {string} ref 「char:编号或全名」
   */
  function show(ctx, ref) {
    var n = now(ref);
    if (n) seenOf(ctx).saw(n.key, n.text);
    return n;
  }

  // ─── 归哪一件 ───
  function statusName(item) { var S = Referee.Docket && Referee.Docket.STATUS; return (S && S[item.status]) || item.status; }
  function matterOf(input, ctx) {
    var docket = ctx.docket, id = str(input.matter);
    if (id) {
      var item = docket.get(id);
      if (!item) return { error: '案单上没有「' + id + '」（或不归你办），这笔不知归哪一件' };
      if (item.status !== 'open' && item.status !== 'active') return { error: item.id + ' ' + statusName(item) + '，不能再往里记账' };
      return { id: item.id, title: str(item.title), from: str(item.from) };
    }
    var open = docket.active();
    if (open) return { id: open.id, title: str(open.title), from: str(open.from) };
    return { error: '这笔不知归哪一件：先调卷开一件，或写明件号（matter）' };
  }

  // ─── 落账 ───
  // 经现有的写回入口落一条（过严格预检，一次原子写）；flags 是这一批另加的开关（如 _landCharacterDeaths）
  // 回 { ok:true } 或 { ok:false, failed:[预检/落账给的原因…] }
  function applyField(field, row, flags) {
    if (typeof global.applyAITurnChanges !== 'function') return { ok: false, failed: [{ reason: '落账代码没装上（applyAITurnChanges）' }] };
    var batch = Object.assign({ _strictValidation: true, narrative: '' }, flags);
    batch[field] = [row];
    var r = global.applyAITurnChanges(batch);
    if (r && r.ok === true) return { ok: true }; // 不分条落：有一处不对整批不落，ok 就是全落了
    var failed = r && r.applied && Array.isArray(r.applied.failed) ? r.applied.failed : [];
    return { ok: false, failed: failed.length ? failed : [{ reason: str(r && (r.error || r.reason)) || '落账没有回音' }] };
  }

  // ─── 账簿：这次推演落了的每一笔，归在它办的那件下 ───
  function makeBook() {
    var rows = [];
    return {
      add: function(row) { rows.push(copy(row)); return rows.length; },
      list: function() { return copy(rows); },
      of: function(id) { id = str(id); return copy(rows.filter(function(r) { return r.matter === id; })); },
      size: function() { return rows.length; }
    };
  }

  // 校验器的扫法（推2-5）：一段经过里写到的人和事。跟主写回的人事校验器是同一份，在落账模块里；没装上就报错，不当没写
  function personnelMentions(text) {
    var api = global.AIChangeApplier && global.AIChangeApplier.narrativeChecks;
    if (!api || typeof api.personnelMentions !== 'function') throw new Error('结案核要用的校验器没装上（AIChangeApplier.narrativeChecks）');
    return api.personnelMentions(world(), text);
  }

  // 写口拿到的工具箱
  var KIT = { findPerson: findPerson, missText: missText, label: label, sideOf: sideOf, titleOf: titleOf, dead: dead, keyOf: keyOf, applyField: applyField, world: world, str: str, personnelMentions: personnelMentions };

  // ─── 写前闸（推2-4，3.7） ───
  // 数得是有限数：参数里哪儿有数都得是有限数（模型写 1e999，解出来是 Infinity）。回头一处不是的在哪
  function badNumber(v, where) {
    if (typeof v === 'number') return isFinite(v) ? '' : where;
    if (!v || typeof v !== 'object') return '';
    var keys = Object.keys(v);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], bad = badNumber(v[k], Array.isArray(v) ? where + '[' + k + ']' : (where ? where + '.' : '') + k);
      if (bad) return bad;
    }
    return '';
  }
  // 先看后写：要写的几样里，这次还不算看过的（没看过、看过的回执不在眼前了、看过以后变了），各附现值和缘由
  function unseen(keys, ctx) {
    var seen = seenOf(ctx), out = [];
    keys.forEach(function(key) {
      var n = now(key);
      if (!n) throw new Error('写口要写的东西认不出了：' + key);
      var e = seen.get(n.key), why = '';
      if (!e) why = '这次对话里你还没看过';
      else if (!e.valid) why = e.round >= ctx.round ? '你这一轮才看到它，同一轮的调用是一起发的' : '你看过的那张回执 ' + e.at + ' 已收起或压掉了';
      else if (e.text !== n.text) why = '你看过以后它变了，你看到的是：' + e.text;
      if (why) out.push({ key: n.key, text: n.text, why: why });
    });
    return out;
  }
  // 过写前闸，过了才交写口落：回写口的回音，或拦下的原因
  function pass(kind, input, ctx, matter, closed) {
    if (matter.from && (closed[matter.from] || []).indexOf(kind.name) >= 0) {
      return { ok: false, reason: matter.id + ' 的来处是「' + matter.from + '」，这类件不许用 ' + kind.name + ' 写（写前闸关着），这笔不落' };
    }
    var bad = badNumber(input, '');
    if (bad) return { ok: false, reason: '「' + bad + '」不是有限数，这笔不落' };
    var how = { matter: matter, ctx: ctx };
    var look = kind.look(input, KIT, how);
    if (!look) throw new Error('写口 ' + kind.name + ' 的 look 没有回音');
    if (look.stop) return Object.assign({}, look.stop, { changed: false });
    var keys = look.keys || [], seen = seenOf(ctx), stale = unseen(keys, ctx);
    if (stale.length) { // 这笔先不落：回执给了现值，记作看过了，下一轮照它再写就落
      stale.forEach(function(s) { seen.saw(s.key, s.text); });
      return { ok: false, reason: '写前先看，这笔先不落。现值：' + stale.map(function(s) { return s.text + '（' + s.why + '）'; }).join('；') + '。照现值再写一次就落' };
    }
    var since = keys.map(function(k) { return seen.get(k).round; });
    how.look = look;
    var out = kind.run(input, KIT, how) || { ok: false, reason: '写口没有回音' };
    // 落了：回执写的是落了以后的实数，还算看过，照原来那次看过的算（同一轮接着写同一样不用再看）
    if (out.ok === true && out.changed) keys.forEach(function(k, i) { var n = now(k); if (n) seen.saw(n.key, n.text, since[i]); });
    return out;
  }

  function run(kind, input, ctx, book, closed) {
    var matter = matterOf(input, ctx);
    if (matter.error) return { ok: false, reason: matter.error };
    var out = pass(kind, input, ctx, matter, closed);
    var said = { ok: out.ok === true, changed: out.ok === true && !!out.changed, matters: [matter.id] };
    if (out.reason) said.reason = out.reason;
    var lines = [str(out.text)];
    if (said.changed) { // 落了：回执写记在哪一件，账簿记一笔
      lines.push('记在 ' + matter.id + (matter.title ? '「' + matter.title + '」下。' : ' 下。'));
      if (out.entry) book.add(Object.assign({ matter: matter.id, tool: kind.name, field: kind.field, receipt: str(ctx.receiptId), round: ctx.round }, out.entry));
    }
    said.text = lines.filter(Boolean).join('\n');
    return said;
  }

  // ─── 结案核（推2-5，3.7）：「经过」里写了、账上没有的，不许结案 ───
  // 登记了结案核的写口，各拿这件的经过去比它那一类的账和世上，对不上的一样一条
  function audit(account, matterId, book) {
    var out = [], rows = book.of(matterId);
    KINDS.forEach(function(kind) {
      if (typeof kind.check !== 'function') return;
      var mine = rows.filter(function(r) { return r.tool === kind.name; });
      (kind.check(account, mine, KIT) || []).forEach(function(p) { out.push({ text: str(p && p.text), tool: kind.name }); });
    });
    return out;
  }
  // 结一件：对得上才结；对不上当场退回这一件，回执列出哪几样、该调哪个写口补；退回到上限还不符，标未成，以回执为准
  function closeMatter(ctx, id, done, book) {
    var docket = ctx && ctx.docket;
    if (!docket) throw new Error('结案要在推演的对话里：ctx 缺 docket');
    done = done || {};
    var item = docket.get(id);
    if (!item) return { ok: false, reason: '案单上没有「' + str(id) + '」（或不归你办）' };
    if (item.status !== 'open' && item.status !== 'active') return { ok: false, reason: item.id + ' ' + statusName(item) + '，不能再结' };
    var account = str(done.account), problems = audit(account, item.id, book);
    if (!problems.length) {
      var shut = docket.close(item.id, { account: account, result: done.result });
      return shut.ok ? { ok: true, text: item.id + '「' + item.title + '」已结' } : { ok: false, reason: shut.reason };
    }
    var why = problems.map(function(p) { return p.text; }).join('；');
    var tools = problems.map(function(p) { return p.tool; }).filter(function(t, i, all) { return all.indexOf(t) === i; });
    var back = docket.ret(item.id, why);
    if (!back.ok) return { ok: false, reason: back.reason };
    if (back.failed) return { ok: false, reason: item.id + ' 标未成：结案核退回 ' + docket.limits.returns + ' 次仍对不上（' + why + '）。这件以回执为准，经过不收，不用再办' };
    return { ok: false, reason: item.id + ' 没结：结案核退回（第 ' + back.count + ' 次；退回 ' + docket.limits.returns + ' 次后再对不上就标未成）。' +
      why + '。补账（调 ' + tools.join('、') + '），或者改经过' };
  }

  /**
   * 登记一个写口（tm-referee-write-*.js 装载时调）。重名的到开推演时由工具登记处拦（ToolSpec 重名）。
   * @param {{name:string, description:string, parameters:object, field:string, look:function, run:function, check?:function}} kind
   *   look(input, kit, how) 同步，落之前认清要写的是什么：回 { keys:[要写的那几样的键], …run 要用的 }，写前闸照 keys 先看后写；
   *     不必写、写不了的回 { stop: { ok, text, reason } }（认不出、同名、早已如此……），不过闸、不落。
   *   run(input, kit, how) 同步，how.look 是 look 回的：回 { ok, changed, text, reason, entry }；entry 是记进账簿的那笔（谁、改了什么）
   *   check(account, rows, kit) 可缺，结案核（推2-5）：这件的经过 account 里写了、这一类的账和世上都没有的，一样回一条 { text }；
   *     rows 是这件下这个写口落了的账。对不上的那件当场退回，回执叫模型调这个写口补账，或者改经过
   */
  function define(kind) {
    if (!kind || typeof kind.look !== 'function' || typeof kind.run !== 'function') throw new Error('写口要有 look 和 run：' + str(kind && kind.name));
    KINDS.push(kind);
  }
  /**
   * 一次推演的写口：登记了的都给，按来处开关由写前闸拦。
   * @param {{closed?:Object<string,string[]>}} [opts] closed：来处 → 这类件关掉的写口。过渡期不给，全开（3.17）
   * @returns {{tools:object[], book:object, closeMatter:function}} tools 交给 createRun；book 是这次推演落了的账；
   *   closeMatter(ctx, 件号, { account, result }) 是结案的工具调的（推3）：先过结案核，对得上才结，回工具的回音
   */
  function create(opts) {
    opts = opts || {};
    var book = makeBook(), names = KINDS.map(function(k) { return k.name; }), closed = Object.create(null);
    Object.keys(opts.closed || {}).forEach(function(from) {
      var list = opts.closed[from];
      if (!Array.isArray(list)) throw new Error('写前闸关「' + from + '」要写成写口名的列表');
      list.forEach(function(name) { if (names.indexOf(name) < 0) throw new Error('写前闸要关的写口没有登记：' + name); });
      closed[from] = list.slice();
    });
    var tools = KINDS.map(function(kind) {
      return {
        name: kind.name, description: kind.description, parameters: kind.parameters, effect: 'runtime-write',
        handler: function(input, ctx) { return run(kind, input || {}, ctx, book, closed); }
      };
    });
    return { tools: tools, book: book, closeMatter: function(ctx, id, done) { return closeMatter(ctx, id, done, book); } };
  }
  /** 登记了哪些写口、各折成哪个字段（普查表对它，推2b-1） @returns {{name:string, field:string}[]} */
  function kinds() {
    return KINDS.map(function(k) { return { name: k.name, field: k.field }; });
  }

  Referee.Writes = { define: define, create: create, kinds: kinds, now: now, show: show };
})(typeof window !== 'undefined' ? window : globalThis);
