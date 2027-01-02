// tm-referee-docket.js — 案单（推演两分·推1b）
//
// 裁判的任务表（tuiyan-liangfen.md 3.5、3.7、3.12）。每件五种状态：未办、在办、已结、未成、留案；
// 后三种是这次推演的终局。代码立案、模型可增补：结案、留案、增补由工具调这里的方法，
// 结论是裁判说的（rule），再结一次就照后一次的记，不算「动」；ret、fail 只有隔离试验那套核法还用。
// 收工闸、无进展、拒答这些停法也落在这里的计数上。
//
// 「动」（moves）只算会让推演往前走的几样：结、未成、留案、增补、退回、收工闸拦、拒答。
// 调卷开一件（在办）不算动：只查不写不结的轮次要计无进展（3.12），调卷算动的话，翻来覆去调卷就永远停不下。
// 每件的退回、拦、拒答都有上限，增补也有上限，所以动的次数有上界；循环靠这一点保证一定会停（3.12「一定会停」）。
//
// 子裁判（推1e，3.10）的案单是主案单上的一个视图（view）：只看得见、动得了分给它的那几件，件的状态都记在主案单上。
//
// 件上记着玩家本来知不知道这件（known，调用方立案时给；增补的一律不算）：进度只露这些件的标题（推1e，3.15）。
//
// 立案（令、引擎的事、回案、留案、面；并案）是推3 的事；推1b 只有案单本身，件由调用方给。
(function(global) {
  'use strict';
  global.TM = global.TM || {};
  var TM = global.TM;
  var Referee = TM.Referee = TM.Referee || {};

  var STATUS = { open: '未办', active: '在办', closed: '已结', failed: '未成', deferred: '留案' };
  // 〔初值〕退回 2 次（第 3 次不符标未成，只隔离试验用）、收工闸拦 3 次、拒答 2 次就留案、增补至多 20 件
  var LIMITS = { returns: 2, blocks: 3, refusals: 2, added: 20 };

  function str(v) { return v == null ? '' : String(v); }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function words(list) { return (Array.isArray(list) ? list : []).map(str).filter(Boolean).slice(0, 12); }
  function unfinished(item) { return item.status === 'open' || item.status === 'active'; }

  /**
   * @param {Array<{id?:string,title:string,kind?:string,optional?:boolean,keys?:string[],note?:string,known?:boolean,from?:string}>} items
   *   known：玩家本来就知道这件（他下的令、明面上的事）；没给就当不知道
   *   from：来处（令、引擎、回案、留案、面，悬念的众人、天运、暗事、自由；立案时给，推3）
   * @param {{limits?:object}} [opts]
   */
  function create(items, opts) {
    opts = opts || {};
    var limits = Object.assign({}, LIMITS, opts.limits || {});
    var list = [], byId = Object.create(null), moves = 0, log = [], currentId = null, addedCount = 0;

    function place(raw, added) {
      raw = raw || {};
      var title = str(raw.title).trim();
      if (!title) throw new Error('案单的件缺标题');
      var id = str(raw.id).trim();
      if (!id) { var n = list.length + 1; while (byId['m' + n]) n++; id = 'm' + n; }
      if (byId[id]) throw new Error('案单的件编号重复：' + id);
      var rawOriginId = !added ? str(raw.originId).trim() : '';
      var rawOriginIds = !added && Array.isArray(raw.originIds) ? raw.originIds.map(function(x) { return str(x).trim(); }).filter(Boolean) : [];
      if (rawOriginId && rawOriginIds.indexOf(rawOriginId) < 0) rawOriginIds.push(rawOriginId);
      var item = {
        id: id, title: title, kind: added ? 'added' : str(raw.kind || 'matter'),
        originId: rawOriginId,
        originIds: rawOriginIds,
        publicTitle: !added && raw.known ? str(raw.publicTitle || title).trim() : '',
        optional: added ? true : !!raw.optional,   // 增补的不必这次办完（3.5），收工时没结的替它留案
        keys: Array.isArray(raw.keys) ? raw.keys.map(str) : [],
        publicKeys: !added && raw.known && Array.isArray(raw.publicKeys) ? raw.publicKeys.map(str).filter(Boolean) : [],
        note: str(raw.note),
        orders: !added && Array.isArray(raw.orders) ? raw.orders.map(str).filter(Boolean) : [], // 玩家诏令的原文，结案时摆给裁判再看一眼
        doers: !added && Array.isArray(raw.doers) ? copy(raw.doers) : [], // 自己办这件事的人 [{ id, name }]：结案的 told 是给他们看的
        edicts: !added && Array.isArray(raw.edicts) ? raw.edicts.map(str).filter(Boolean) : [], // 出自诏令簿上哪几条：发旨给外地的人时照它立信
        from: added ? '增补' : str(raw.from), // 来处：写前闸按它开关写口（推2-4，3.7）；增补的一律是「增补」，工具怎么说都不算
        known: !added && !!raw.known, // 增补的是推演当中才冒出来的，玩家本来不知道，工具怎么说都不算
        hasHiddenSource: added ? true : !!raw.hasHiddenSource,
        publicBasis: !added && raw.known && raw.publicBasis && typeof raw.publicBasis === 'object' ? copy(raw.publicBasis) : null,
        publicBases: !added && raw.known && Array.isArray(raw.publicBases) ? copy(raw.publicBases) : [],
        status: 'open', returns: 0, blocks: 0, refusals: 0,
        result: null, account: '', reason: '', by: '', publicNotice: '', publicRef: '',
        outcome: '', unmet: [],                   // 部分办成记 partial，没办成的是哪几样：都照裁判交代的，可给玩家看
        told: '',                                 // 当事人自己能知道的结果，一句话
        terms: [], lasting: '', until: '', ends: [] // 玩家的令：裁判逐项交代的，往后作不作数，废了哪几道旧令
      };
      list.push(item); byId[id] = item;
      return item;
    }
    (items || []).forEach(function(raw) { place(raw, false); });

    function find(id) {
      var item = byId[str(id)];
      if (!item) throw new Error('案单里没有这件：' + str(id));
      return item;
    }
    function moved(type, item, extra) {
      moves++;
      log.push(Object.assign({ move: moves, type: type, id: item.id }, extra || {}));
    }
    function settle(item, status, fields, type) {
      if (!unfinished(item)) return { ok: false, reason: item.id + ' ' + STATUS[item.status] + '，不能再改', item: copy(item) };
      item.status = status;
      Object.keys(fields || {}).forEach(function(k) { item[k] = fields[k]; });
      if (currentId === item.id) currentId = null;
      moved(type, item, { status: status });
      return { ok: true, item: copy(item) };
    }
    function defer(id, reason, by, pub) {
      pub = pub && typeof pub === 'object' ? pub : {};
      return settle(find(id), 'deferred', {
        reason: str(reason),
        by: str(by || 'model'),
        publicNotice: str(pub.publicNotice).trim(),
        publicRef: str(pub.publicRef).trim()
      }, 'defer');
    }

    var docket = {
      limits: copy(limits),
      get: function(id) { var item = byId[str(id)]; return item ? copy(item) : null; },
      items: function() { return copy(list); },
      unfinished: function() { return copy(list.filter(unfinished)); },
      // 收工闸认的：没结、又不是增补的
      remaining: function() { return copy(list.filter(function(i) { return unfinished(i) && !i.optional; })); },
      moves: function() { return moves; },
      log: function() { return copy(log); },
      // 当前件：最近开的那件还没结就是它；否则按案单先后，必办的在前
      current: function() {
        var item = currentId && byId[currentId];
        if (item && unfinished(item)) return copy(item);
        var next = list.filter(function(i) { return unfinished(i) && !i.optional; })[0] || list.filter(unfinished)[0];
        return next ? copy(next) : null;
      },
      // 调卷开着、还没结的那件；没开就是 null（不像 current 往下兜底）。回执归哪件看它（推1c）
      active: function() {
        var item = currentId && byId[currentId];
        return item && unfinished(item) ? copy(item) : null;
      },
      // 开一件（调卷）：不算动。how.keepCurrent：子裁判开的，主案单「调卷开着的那件」不跟着换
      activate: function(id, how) {
        var item = find(id);
        if (!unfinished(item)) return { ok: false, reason: item.id + ' ' + STATUS[item.status], item: copy(item) };
        item.status = 'active';
        if (!(how && how.keepCurrent)) currentId = item.id;
        return { ok: true, item: copy(item) };
      },
      close: function(id, done) { done = done || {}; return settle(find(id), 'closed', { result: done.result == null ? null : copy(done.result), account: str(done.account), outcome: str(done.outcome), unmet: words(done.unmet), report: str(done.report) }, 'close'); },
      // more：by 是谁标的，unmet 是没落的哪几样
      fail: function(id, reason, more) { more = more || {}; return settle(find(id), 'failed', { reason: str(reason), by: str(more.by || 'check'), unmet: words(more.unmet), report: str(more.report) }, 'fail'); },
      // 裁判结一件。结过、留过的再来一次，是改口：照后一次的记，不算往前走（算的话，翻来覆去改口就停不下）
      rule: function(id, done) {
        var item = find(id), first = unfinished(item), status = done.result === '未办成' && item.kind !== 'facet' ? 'failed' : 'closed';
        var fields = { result: str(done.result), account: str(done.account), report: str(done.report), told: str(done.told), outcome: str(done.outcome), unmet: words(done.unmet), terms: copy(done.terms || []),
          lasting: str(done.lasting), until: str(done.until), ends: words(done.ends), reason: status === 'failed' ? '未办成：' + str(done.account) : '', by: 'model' };
        if (first) return settle(item, status, fields, status === 'failed' ? 'fail' : 'close');
        item.status = status;
        Object.keys(fields).forEach(function(k) { item[k] = fields[k]; });
        return { ok: true, again: true, item: copy(item) };
      },
      defer: defer,
      // 隔离试验的结案核：退回一次；退回到上限还不符，再来一次就标未成（3.7）
      ret: function(id, reason, unmet) {
        var item = find(id);
        if (!unfinished(item)) return { ok: false, reason: item.id + ' ' + STATUS[item.status], item: copy(item) };
        if (item.returns >= limits.returns) {
          var f = settle(item, 'failed', { reason: '退回 ' + item.returns + ' 次仍对不上：' + str(reason), by: 'check', unmet: words(unmet) }, 'fail');
          return { ok: true, failed: true, item: f.item };
        }
        item.returns++;
        item.unmet = words(unmet);
        moved('return', item, { count: item.returns, reason: str(reason) });
        return { ok: true, failed: false, count: item.returns, item: copy(item) };
      },
      // 收工闸拦一次；拦到上限替它留案
      block: function(id) {
        var item = find(id);
        if (!unfinished(item)) return { ok: false, deferred: false, item: copy(item) };
        item.blocks++;
        moved('block', item, { count: item.blocks });
        if (item.blocks >= limits.blocks) return { ok: true, deferred: true, count: item.blocks, item: defer(item.id, '收工闸拦了 ' + item.blocks + ' 次仍没结', 'gate').item };
        return { ok: true, deferred: false, count: item.blocks, item: copy(item) };
      },
      // 拒答记在这一件上；到上限替它留案
      refuse: function(id) {
        var item = find(id);
        if (!unfinished(item)) return { ok: false, deferred: false, item: copy(item) };
        item.refusals++;
        moved('refuse', item, { count: item.refusals });
        if (item.refusals >= limits.refusals) return { ok: true, deferred: true, count: item.refusals, item: defer(item.id, '拒答 ' + item.refusals + ' 次', 'refusal').item };
        return { ok: true, deferred: false, count: item.refusals, item: copy(item) };
      },
      add: function(raw) {
        if (addedCount >= limits.added) return { ok: false, reason: '这次推演增补已到上限 ' + limits.added + ' 件；新事记进经过，下次推演再立' };
        var item = place(raw, true);
        addedCount++;
        moved('add', item, {});
        return { ok: true, item: copy(item) };
      },
      // 收工：没结的增补替它留案（不拦）
      finishOptional: function() {
        return list.filter(function(i) { return unfinished(i) && i.optional; }).map(function(i) { return defer(i.id, '增补，留待下次推演', 'finish').item; });
      },
      summary: function() {
        var out = { total: list.length, open: 0, active: 0, closed: 0, failed: 0, deferred: 0 };
        list.forEach(function(i) { out[i.status]++; });
        return out;
      },
      // 给模型看的一行一件
      render: function(only) {
        var rows = only ? only.map(function(i) { return byId[i.id] || i; }) : list;
        return rows.map(function(i) {
          var marks = [];
          if (i.optional) marks.push('增补');
          if (i.returns) marks.push('退回 ' + i.returns + ' 次');
          if (i.blocks) marks.push('拦过 ' + i.blocks + ' 次');
          if (i.refusals) marks.push('拒答 ' + i.refusals + ' 次');
          if (i.reason && !unfinished(i)) marks.push(i.reason);
          return '- ' + i.id + '「' + i.title + '」〔' + STATUS[i.status] + '〕' + (marks.length ? '（' + marks.join('；') + '）' : '');
        }).join('\n');
      }
    };
    return docket;
  }

  /**
   * 子裁判的案单（推1e，3.10）：主案单上分给它的那几件，加它增补的。件的状态都记在主案单上，主裁判看得见；
   * 不归它的件看不到、动不了。动的次数、动的记录、调卷开着的那件各记各的：子裁判的无进展、收工闸照它自己的算。
   * 它增补的件编号带它的名字（s1-1、s1-2……），几路并着增补也不撞号；收工时没结的增补不替它留案，交回主裁判。
   * @param {object} main  主案单（create 出来的）
   * @param {string[]} ids  分给它的件
   * @param {{name:string}} opts  name 是子裁判的名字（s1……）
   */
  function view(main, ids, opts) {
    opts = opts || {};
    var name = str(opts.name || 'sub');
    var mine = Object.create(null), order = [], log = [], moves = 0, currentId = null, addedSeq = 0;
    (ids || []).forEach(function(id) { id = str(id); if (!mine[id] && main.get(id)) { mine[id] = true; order.push(id); } });
    function own(id) { return !!mine[str(id)]; }
    function list() { return order.map(function(id) { return main.get(id); }); }
    function notMine(id) { return { ok: false, reason: str(id) + ' 不归你办：分给你的只有 ' + order.join('、') }; }
    // 改主案单是同步的：前后数一数主案单动了几下，就是这一下的（几路并着办也夹不进别人的）
    function track(fn) {
      var before = main.moves(), out = fn(), added = main.log().slice(before);
      added.forEach(function(e) { moves++; log.push(Object.assign({}, e, { move: moves })); });
      return out;
    }
    function mutate(method) {
      return function(id) {
        var args = arguments;
        if (!own(id)) return notMine(id);
        return track(function() { return main[method].apply(main, args); });
      };
    }
    return {
      name: name,
      limits: main.limits,
      get: function(id) { return own(id) ? main.get(id) : null; },
      items: function() { return list(); },
      unfinished: function() { return list().filter(unfinished); },
      remaining: function() { return list().filter(function(i) { return unfinished(i) && !i.optional; }); },
      moves: function() { return moves; },
      log: function() { return copy(log); },
      current: function() {
        var item = currentId && main.get(currentId);
        if (item && unfinished(item)) return item;
        var rest = list().filter(unfinished);
        return rest.filter(function(i) { return !i.optional; })[0] || rest[0] || null;
      },
      active: function() { var item = currentId && main.get(currentId); return item && unfinished(item) ? item : null; },
      // 调卷不算动；主案单的「调卷开着的那件」不跟着换（主裁判等着交回，回来时不该算到子裁判开的那件上）
      activate: function(id) {
        if (!own(id)) return notMine(id);
        var r = main.activate(id, { keepCurrent: true });
        if (r.ok) currentId = str(id);
        return r;
      },
      rule: mutate('rule'), close: mutate('close'), fail: mutate('fail'), defer: mutate('defer'), ret: mutate('ret'), block: mutate('block'), refuse: mutate('refuse'),
      add: function(raw) {
        var r = track(function() { return main.add(Object.assign({}, raw || {}, { id: name + '-' + (addedSeq + 1) })); });
        if (r.ok) { addedSeq++; mine[r.item.id] = true; order.push(r.item.id); }
        return r;
      },
      // 收工时没结的增补不替它留案：交回主裁判，主裁判办或留
      finishOptional: function() { return []; },
      summary: function() {
        var out = { total: order.length, open: 0, active: 0, closed: 0, failed: 0, deferred: 0 };
        list().forEach(function(i) { out[i.status]++; });
        return out;
      },
      render: function(only) { return main.render(only || list()); }
    };
  }

  Referee.Docket = { STATUS: Object.assign({}, STATUS), LIMITS: Object.assign({}, LIMITS), create: create, view: view };
})(typeof window !== 'undefined' ? window : globalThis);
