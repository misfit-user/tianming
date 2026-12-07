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
// 用法：var w = TM.Referee.Writes.create(); TM.Referee.createRun({ tools: 别的工具.concat(w.tools), … }); w.book.of('m1')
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

  // ─── 归哪一件 ───
  function statusName(item) { var S = Referee.Docket && Referee.Docket.STATUS; return (S && S[item.status]) || item.status; }
  function matterOf(input, ctx) {
    var docket = ctx.docket, id = str(input.matter);
    if (id) {
      var item = docket.get(id);
      if (!item) return { error: '案单上没有「' + id + '」（或不归你办），这笔不知归哪一件' };
      if (item.status !== 'open' && item.status !== 'active') return { error: item.id + ' ' + statusName(item) + '，不能再往里记账' };
      return { id: item.id, title: str(item.title) };
    }
    var open = docket.active();
    if (open) return { id: open.id, title: str(open.title) };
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

  // 写口拿到的工具箱
  var KIT = { findPerson: findPerson, missText: missText, label: label, sideOf: sideOf, titleOf: titleOf, dead: dead, applyField: applyField, world: world, str: str };

  function run(kind, input, ctx, book) {
    var matter = matterOf(input, ctx);
    if (matter.error) return { ok: false, reason: matter.error };
    var out = kind.run(input, KIT, { matter: matter, ctx: ctx }) || { ok: false, reason: '写口没有回音' };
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

  /**
   * 登记一个写口（tm-referee-write-*.js 装载时调）。重名的到开推演时由工具登记处拦（ToolSpec 重名）。
   * @param {{name:string, description:string, parameters:object, field:string, run:function}} kind
   *   run(input, kit, how) 同步：回 { ok, changed, text, reason, entry }；entry 是记进账簿的那笔（谁、改了什么）
   */
  function define(kind) { KINDS.push(kind); }
  /**
   * 一次推演的写口：登记了的都给（按来处开关是写前闸的事，推2-4）。
   * @returns {{tools:object[], book:object}} tools 交给 createRun；book 是这次推演落了的账
   */
  function create() {
    var book = makeBook();
    var tools = KINDS.map(function(kind) {
      return {
        name: kind.name, description: kind.description, parameters: kind.parameters, effect: 'runtime-write',
        handler: function(input, ctx) { return run(kind, input || {}, ctx, book); }
      };
    });
    return { tools: tools, book: book };
  }

  Referee.Writes = { define: define, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
