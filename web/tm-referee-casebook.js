// tm-referee-casebook.js — 裁判通用案单、并案撞车、五必审面与完整会话装配（推演两分·M2）
//
// 职责（tuiyan-liangfen.md §3.5～§3.7、§3.10）：
//   1. 从五路来源通用立案（与隔离试验的 tm-referee-intake.js 互不干扰）：
//      · 玩家的令（本期诏令、行止、奏疏批复、问天在册指令）→ 必办、玩家已知；
//      · 引擎的事（TM.Matters.inspect 账本信号与待办）→ 按显著度排序，不设人为低上限；
//      · 时间线回案（TM.Timeline.listPendingReview 作废与逾期项）→ 必办；
//      · 上次留案（GM._refereeDeferred 或显式传入 previousDeferred）→ 接续办案；
//      · 五必审面（各方势力与外交、边事与军情、财计与国用、民情地方与阶层、朝局人事与风闻）→ 每面必结。
//   2. 并案与撞车：实体键（keys）相交的非面条目自动并查集并案；同一标的含多道冲突令时标【撞车】置顶。
//   3. 案单控制工具：viewDocket（看案单）、openMatter（调卷并自动登记实体先看后写）、
//      closeMatter（结案核与必审面依据核验）、deferMatter（留案，已落账件须结案不许留案）、addMatter（增补）。
//   4. 会话装配（assemble）：一键把案单 + 案单工具 + 读工具 + 写口工具 + 系统词 + 第一条消息 + 子裁判规矩包
//      拼成可直接交 TM.Referee.createRun 运行的完整会话包（不改默认 LLM 管线）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var FACETS = [
    { id: 'facet-diplomacy', key: 'facet:0', title: '必审·各方势力与外交', note: '核查列国邦交、条约战和、藩属与外方动向；无事须明言依据。' },
    { id: 'facet-military',  key: 'facet:1', title: '必审·边事与军情',     note: '核查各军驻防、调动、粮饷、战事与民变剿抚；无事须明言依据。' },
    { id: 'facet-fiscal',    key: 'facet:2', title: '必审·财计与国用',     note: '核查各国库/公库收支、赤字、税压、赈济与民生传导；无事须明言依据。' },
    { id: 'facet-local',     key: 'facet:3', title: '必审·民情、地方与阶层', note: '核查各州县繁荣、户籍、灾荒先兆、工程、驿路与阶层诉求；无事须明言依据。' },
    { id: 'facet-court',     key: 'facet:4', title: '必审·朝局、人事与风闻', note: '核查人物动向、官缺任免、党争朝议、弹章复核与暗事风闻；无事须明言依据。' }
  ];

  var BARE_NOOP_RE = /^(?:本期|本面|本轮)?(?:无事|暂无事|无变动|未见异动|无)[。！!；;，,\s]*$/u;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function clip(s, n) {
    s = str(s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }
  // 剥离混合并案尾缀，避免无意夹带并案件数。
  function stripMergedSuffix(s) {
    return str(s).replace(/（并\s*\d+\s*件）\s*$/, '').trim();
  }
  function fnv1aHex(text) {
    var h = 0x811c9dc5;
    var s = String(text || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  // 跨回合稳定案源身份（纯只读确定性指纹，不污染存档状态，续办时跨期继承 originIds）。
  function makeMatterOriginId(game, id, keys) {
    var turn = Number(game && game.turn) || 1;
    var day = Number(game && game.simDay) || 0;
    if (TM.SimTime && typeof TM.SimTime.now === 'function') {
      try {
        var stDay = Number(TM.SimTime.now(game));
        if (Number.isFinite(stDay) && stDay >= 0) day = stDay;
      } catch (_e) { /* 回退 GM.simDay */ }
    }
    var infSeq = Number(game && game.clock && game.clock.inferenceSeq) || 0;
    var sig = arr(keys).map(str).filter(Boolean).slice().sort().join('|');
    return 'morg:t' + turn + 'd' + day + 's' + infSeq + ':' + str(id) + ':' + fnv1aHex(sig || str(id));
  }
  // 旧档 _refereeDeferred 缺 publicTitle 时，绝不可信任内部 title（旧版并案可能取隐藏头题名）：
  // 仅允许从当前世界中可核实的公开来源重建标题，无法核实一律回退中性「前期留案」。
  function reconstructLegacyDeferredPublicTitle(game, def) {
    var keys = arr(def && def.keys).map(str).filter(Boolean);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.indexOf('timeline:') === 0 && TM.Timeline) {
        var tid = str(k.slice(9));
        if (tid) {
          var pend = typeof TM.Timeline.listPending === 'function' ? (TM.Timeline.listPending(game, { visibility: 'public' }) || []) : [];
          var hitP = pend.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public' && str(e.title); });
          if (hitP) return '续办留案：' + clip(hitP.title, 30);
          var revs = typeof TM.Timeline.listPendingReview === 'function' ? (TM.Timeline.listPendingReview(game) || []) : [];
          var hitR = revs.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public' && str(e.title); });
          if (hitR) return '续办留案：' + clip(hitR.title, 30);
        }
      } else if (k.indexOf('edict:') === 0) {
        var eid = str(k.slice(6));
        if (eid) {
          var hitE = arr(game && game._edictTracker).find(function(et) {
            return et && (str(et.id) === eid || str(et.title) === eid) && str(et.title || et.content);
          });
          if (hitE) return '续办留案：' + clip(hitE.title || hitE.content, 30);
        }
      } else if (k.indexOf('memorial:') === 0 || k.indexOf('mem:') === 0) {
        var mid = str(k.indexOf('memorial:') === 0 ? k.slice(9) : k.slice(4));
        if (mid) {
          var hitM = arr(game && game.memorials).find(function(m) {
            return m && str(m.id) === mid && !m.secret && m.visibility !== 'hidden' && str(m.title);
          });
          if (hitM) return '续办留案：' + clip(hitM.title, 30);
        }
      } else if (k.indexOf('issue:') === 0) {
        var iid = str(k.slice(6));
        if (iid) {
          var hitI = arr(game && game.currentIssues).find(function(is) {
            return is && str(is.id) === iid && !is.secret && is.visibility !== 'hidden' && str(is.title);
          });
          if (hitI) return '续办留案：' + clip(hitI.title, 30);
        }
      }
    }
    return '';
  }

  function extractKeysFromCandidate(cand) {
    var out = [];
    var add = function(k) { k = str(k); if (k && out.indexOf(k) < 0) out.push(k); };
    arr(cand && cand.keys).forEach(add);
    var p = cand && cand.participants;
    if (p && typeof p === 'object') {
      arr(p.chars).forEach(function(id) { add('char:' + id); });
      arr(p.factions).forEach(function(id) { add('fac:' + id); });
      arr(p.armies).forEach(function(id) { add('army:' + id); });
      arr(p.places).forEach(function(id) { add('place:' + id); });
    }
    return out;
  }

  function collectRawRows(game, opts) {
    opts = opts || {};
    var rows = [];
    var turn = Number(game && game.turn) || 1;
    var push = function(r) {
      r.keys = arr(r.keys).map(str).filter(Boolean);
      r.materials = arr(r.materials).map(str).filter(Boolean);
      rows.push(r);
    };

    // 1. 玩家的令（诏令、行止、批复奏疏）
    var edicts = opts.edicts;
    if (edicts && typeof edicts === 'object') {
      Object.keys(edicts).forEach(function(cat) {
        var text = str(edicts[cat]);
        if (!text) return;
        var orderTitle = '玩家诏令·' + cat + '：' + clip(text, 28);
        push({
          kind: 'order', from: '令', known: true, priority: true, score: 1000,
          isOrder: true,
          title: orderTitle,
          publicTitle: orderTitle,
          publicBasis: { kind: 'order', ref: 'order:' + cat, label: '玩家令旨' },
          note: '玩家本期所下之令，必办。',
          keys: ['order:' + cat],
          materials: ['【诏令原文·' + cat + '】' + text]
        });
      });
    }
    var xinglu = opts.xinglu;
    var xingluText = typeof xinglu === 'string' ? str(xinglu)
      : (xinglu && typeof xinglu === 'object' ? Object.keys(xinglu).map(function(k) { return str(xinglu[k]) ? k + '：' + str(xinglu[k]) : ''; }).filter(Boolean).join('\n') : '');
    if (xingluText) {
      var xingluTitle = '玩家行止：' + clip(xingluText, 28);
      push({
        kind: 'order', from: '令', known: true, priority: true, score: 960,
        isOrder: true,
        title: xingluTitle,
        publicTitle: xingluTitle,
        publicBasis: { kind: 'order', ref: 'order:xinglu', label: '玩家行止' },
        note: '玩家本期个人行止与私下会见，必办。',
        keys: ['order:xinglu'],
        materials: ['【玩家行止原文】' + xingluText]
      });
    }

    // 当期已追踪但未在 edicts 文本里的在途/待办诏令
    arr(game && game._edictTracker).forEach(function(et) {
      if (!et || et.status === 'completed' || et.status === 'revoked' || et.status === 'cancelled') return;
      if (et.turn != null && Number(et.turn) === turn && str(et.content)) {
        var already = rows.some(function(r) { return r.materials.some(function(m) { return m.indexOf(str(et.content)) >= 0; }); });
        if (!already) {
          var eKey = 'edict:' + str(et.id || et.title);
          var eTitle = '颁行诏令：' + clip(et.title || et.content, 28);
          push({
            kind: 'order', from: '令', known: true, priority: true, score: 980,
            isOrder: true,
            title: eTitle,
            publicTitle: eTitle,
            publicBasis: { kind: 'order', ref: eKey, label: '玩家令旨' },
            note: '在册诏令待推演核办。',
            keys: [eKey],
            materials: ['【诏令追踪 ' + str(et.id) + '】' + str(et.content)]
          });
        }
      }
    });

    // 显式外部附加条目（如自定义冲突测试、奏疏批复、问对承诺）
    arr(opts.extraItems).forEach(function(ex, idx) {
      if (!ex || !str(ex.title)) return;
      var exKnown = ex.known !== false;
      var exOrder = ex.kind === 'order' || ex.from === '令';
      var exKeys = arr(ex.keys).map(str).filter(Boolean);
      push({
        kind: str(ex.kind) || 'matter',
        from: str(ex.from) || '令',
        known: exKnown,
        priority: ex.priority !== false,
        score: Number(ex.score) || 900 - idx,
        isOrder: exOrder,
        title: str(ex.title),
        publicTitle: exKnown ? str(ex.publicTitle || ex.title) : '',
        publicBasis: exKnown ? (ex.publicBasis && typeof ex.publicBasis === 'object' ? clone(ex.publicBasis)
          : (exOrder ? { kind: 'order', ref: exKeys[0] || ('order:extra-' + idx), label: '玩家令旨' } : null)) : null,
        note: str(ex.note),
        keys: exKeys,
        materials: arr(ex.materials).length ? arr(ex.materials) : (str(ex.note) ? [str(ex.note)] : [])
      });
    });

    // 2. 引擎的事（TM.Matters.inspect）
    if (TM.Matters && typeof TM.Matters.inspect === 'function') {
      try {
        var inspected = TM.Matters.inspect(game, opts.mattersOpts || {});
        var cands = inspected && Array.isArray(inspected.candidates) ? inspected.candidates : [];
        cands.forEach(function(c) {
          if (!c || c.status !== 'open' || c._mergedInto || c._mergeOnly) return;
          var sal = typeof TM.Matters.salience === 'function' ? TM.Matters.salience(c, game) : { total: 50 };
          var cKeys = extractKeysFromCandidate(c);
          if (c.key && cKeys.indexOf(str(c.key)) < 0) cKeys.push(str(c.key));
          var mats = ['【引擎事项】' + str(c.title) + (str(c.summary) ? '：' + str(c.summary) : '')];
          arr(c.materials).slice(0, 6).forEach(function(m) {
            var txt = typeof m === 'string' ? m : str((m && (m.text || m.summary || m.title)) || '');
            if (txt) mats.push(txt);
          });
          var cKnown = c.visibility !== 'hidden' && !c.secret;
          var cTitle = str(c.title) || '引擎事项';
          push({
            kind: 'engine',
            from: '引擎',
            known: cKnown,
            priority: !!c.must,
            score: (c.must ? 500 : 0) + (Number(sal && sal.total) || 0),
            isOrder: false,
            title: cTitle,
            publicTitle: cKnown ? cTitle : '',
            note: str(c.summary),
            keys: cKeys,
            materials: mats
          });
        });
      } catch (_e) { /* TM.Matters 缺依赖时跳过引擎立案，不影响其余来源 */ }
    }

    // 3. 时间线回案（TM.Timeline.listPendingReview）
    if (TM.Timeline && typeof TM.Timeline.listPendingReview === 'function') {
      try {
        var reviews = TM.Timeline.listPendingReview(game) || [];
        reviews.forEach(function(rv) {
          if (!rv || !rv.id) return;
          var label = rv.status === 'invalidated' ? '原据作废回案' : '排期到期待核';
          var rvPublic = rv.visibility === 'public';
          var rvOrigin = rvPublic && rv.source && str(rv.source.matterOrigin);
          push({
            kind: 'review',
            from: '回案',
            known: rvPublic,
            originIds: rvOrigin ? [rvOrigin] : [],
            priority: true,
            score: 850,
            isOrder: false,
            title: label + '：' + clip(rv.title || rv.id, 30),
            publicTitle: rvPublic ? (label + '：' + clip(rv.title || rv.id, 30)) : '',
            publicBasis: rvPublic ? { kind: 'timeline', ref: 'timeline:' + str(rv.id), label: '公开排期回案' } : null,
            note: str(rv.reason || rv.summary),
            keys: ['timeline:' + str(rv.id)],
            materials: ['【时间线回案 ' + str(rv.id) + '】状态=' + str(rv.status) + '；标题=' + str(rv.title) +
              (str(rv.summary) ? '；概要=' + str(rv.summary) : '') +
              (str(rv.reason) ? '；缘由=' + str(rv.reason) : '')]
          });
        });
      } catch (_e) { /* 时间线未初始化时跳过 */ }
    }

    // 4. 上次留案（previousDeferred 或 GM._refereeDeferred）
    // 兼容旧档缺 publicTitle / hasHiddenSource：缺 hasHiddenSource 一律保守按 true（可能混有隐案）处理；
    // 缺 publicTitle 时绝不回退读取内部 def.title（旧版混合并案可能以隐案作头题名），
    // 仅从当前世界可核实的公开来源重建，无法核实则仅展示中性「前期留案」；内部题名与缘由完整留给裁判。
    var deferredList = Array.isArray(opts.previousDeferred)
      ? opts.previousDeferred
      : (game && Array.isArray(game._refereeDeferred) ? game._refereeDeferred : []);
    deferredList.forEach(function(def) {
      if (!def || !str(def.title)) return;
      var defKnown = !!def.known;
      var hasExplicitHiddenFlag = typeof def.hasHiddenSource === 'boolean';
      var defHasHidden = !defKnown || (hasExplicitHiddenFlag ? def.hasHiddenSource : true);
      var defPubRaw = str(def.publicTitle);
      var defPubTitle = '';
      if (defKnown) {
        if (defPubRaw) {
          var cleanPub = stripMergedSuffix(defPubRaw);
          if (cleanPub === '前期留案' || cleanPub.indexOf('续办留案：') === 0) defPubTitle = cleanPub;
          else if (cleanPub) defPubTitle = '续办留案：' + clip(cleanPub, 30);
          else defPubTitle = '前期留案';
        } else {
          defPubTitle = reconstructLegacyDeferredPublicTitle(game, def) || '前期留案';
        }
      }
      var carryOrigins = arr(def.originIds).map(str).filter(Boolean);
      if (str(def.originId) && carryOrigins.indexOf(str(def.originId)) < 0) carryOrigins.push(str(def.originId));
      push({
        kind: 'carry',
        from: '留案',
        known: defKnown,
        hasHiddenSource: defHasHidden,
        originIds: carryOrigins,
        priority: true,
        score: 780,
        isOrder: false,
        title: '续办留案：' + clip(def.title, 30),
        publicTitle: defPubTitle,
        publicBasis: defKnown && !defHasHidden && def.publicBasis && typeof def.publicBasis === 'object' ? clone(def.publicBasis) : null,
        note: '上次留案缘由：' + (str(def.reason) || '尚无回奏'),
        keys: arr(def.keys),
        materials: ['【上次留案】原标题=' + str(def.title) + (str(def.reason) ? '；留案缘由=' + str(def.reason) : '')].concat(arr(def.materials))
      });
    });

    return rows;
  }

  // 并查集并案：实体键相交的条目并成一件；多道玩家令落到同一实体键上标【撞车】
  function mergeRows(rows) {
    if (!rows.length) return [];
    var parent = rows.map(function(_, i) { return i; });
    function findRoot(i) {
      while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
      return i;
    }
    var owner = Object.create(null);
    rows.forEach(function(row, idx) {
      row.keys.forEach(function(key) {
        if (!key) return;
        if (owner[key] != null) parent[findRoot(idx)] = findRoot(owner[key]);
        else owner[key] = idx;
      });
    });

    var buckets = Object.create(null);
    var order = [];
    rows.forEach(function(row, idx) {
      var r = findRoot(idx);
      if (!buckets[r]) { buckets[r] = []; order.push(r); }
      buckets[r].push(row);
    });

    return order.map(function(r) {
      var group = buckets[r];
      var ordersCount = group.filter(function(x) { return x.isOrder; }).length;
      var collision = ordersCount > 1 || group.some(function(x) { return x.collision; });
      // 并案题名优先取玩家令或玩家已知条目，防止混入隐藏引擎条目时借已知标记泄出暗线标题；
      // 玩家侧 publicTitle 仅计已知件数，绝不泄出合并进来的隐案条数或题名。
      var knownRows = group.filter(function(x) { return x.known; });
      var hasHiddenSource = group.some(function(x) { return !x.known || !!x.hasHiddenSource; });
      var head = group.find(function(x) { return x.isOrder; }) || knownRows[0] || group[0];
      var publicHead = knownRows.find(function(x) { return x.isOrder; }) || knownRows[0] || null;
      var basisRow = knownRows.find(function(x) { return x.isOrder && x.publicBasis; }) || knownRows.find(function(x) { return x.publicBasis; }) || null;
      var publicBases = [];
      knownRows.forEach(function(x) {
        if (x.publicBasis && typeof x.publicBasis === 'object') {
          var exists = publicBases.some(function(b) { return b.kind === x.publicBasis.kind && b.ref === x.publicBasis.ref; });
          if (!exists) publicBases.push(clone(x.publicBasis));
        }
      });
      var allKeys = [];
      var publicKeys = [];
      var allOrigins = [];
      var allMats = [];
      var known = knownRows.length > 0;
      var priority = collision;
      var maxScore = 0;

      group.forEach(function(x) {
        if (x.priority) priority = true;
        if (x.score > maxScore) maxScore = x.score;
        x.keys.forEach(function(k) {
          if (allKeys.indexOf(k) < 0) allKeys.push(k);
          if (x.known && publicKeys.indexOf(k) < 0) publicKeys.push(k);
        });
        arr(x.originIds).forEach(function(oid) {
          oid = str(oid);
          if (oid && allOrigins.indexOf(oid) < 0) allOrigins.push(oid);
        });
        x.materials.forEach(function(m) { if (allMats.indexOf(m) < 0) allMats.push(m); });
      });

      var title = (collision ? '【撞车】' : '') + head.title + (group.length > 1 ? '（并 ' + group.length + ' 件）' : '');
      var headPub = publicHead ? str(publicHead.publicTitle) : '';
      var publicTitle = publicHead
        ? (headPub
          ? ((collision ? '【撞车】' : '') + headPub + (knownRows.length > 1 ? '（并 ' + knownRows.length + ' 件）' : ''))
          : '前期留案')
        : '';
      var note = group.map(function(x) { return x.title + (x.note ? '：' + x.note : ''); }).join('\n');
      return {
        kind: head.kind,
        from: collision ? '撞车' : head.from,
        known: known,
        hasHiddenSource: hasHiddenSource,
        originIds: allOrigins,
        publicBasis: basisRow ? clone(basisRow.publicBasis) : null,
        publicBases: publicBases,
        priority: priority,
        collision: collision,
        score: maxScore + (collision ? 500 : 0),
        title: title,
        publicTitle: publicTitle,
        note: note,
        keys: allKeys,
        publicKeys: publicKeys,
        materials: allMats
      };
    }).sort(function(a, b) {
      if (a.collision !== b.collision) return a.collision ? -1 : 1;
      if (a.priority !== b.priority) return a.priority ? -1 : 1;
      return b.score - a.score;
    });
  }

  /**
   * 构建通用裁判案单（TM.Referee.Docket）与各件卷宗映射（dossiers）。
   */
  function buildDocket(game, cfg, opts) {
    opts = opts || {};
    if (!Referee.Docket || typeof Referee.Docket.create !== 'function') {
      throw new Error('TM.Referee.Docket 未加载');
    }
    var raw = collectRawRows(game, opts);
    var merged = mergeRows(raw);
    var dossiers = Object.create(null);
    var items = [];

    merged.forEach(function(m, idx) {
      var id = 'm' + (idx + 1);
      var originId = makeMatterOriginId(game, id, m.keys);
      var originIds = arr(m.originIds).slice();
      if (originIds.indexOf(originId) < 0) originIds.push(originId);
      dossiers[id] = {
        id: id,
        originId: originId,
        originIds: originIds.slice(),
        title: m.title,
        publicTitle: m.publicTitle,
        from: m.from,
        kind: m.kind,
        collision: m.collision,
        hasHiddenSource: m.hasHiddenSource,
        publicBasis: m.publicBasis,
        publicBases: m.publicBases,
        keys: m.keys.slice(),
        publicKeys: m.publicKeys.slice(),
        materials: m.materials.slice(),
        note: m.note
      };
      items.push({
        id: id,
        originId: originId,
        originIds: originIds,
        title: m.title,
        publicTitle: m.publicTitle,
        kind: m.kind,
        from: m.from,
        known: m.known,
        hasHiddenSource: m.hasHiddenSource,
        publicBasis: m.publicBasis,
        publicBases: m.publicBases,
        keys: m.keys,
        publicKeys: m.publicKeys,
        note: m.note
      });
    });

    if (opts.includeFacets !== false) {
      FACETS.forEach(function(f) {
        var fOrigin = makeMatterOriginId(game, f.id, [f.key]);
        dossiers[f.id] = {
          id: f.id,
          originId: fOrigin,
          originIds: [fOrigin],
          title: f.title,
          from: '面',
          kind: 'facet',
          collision: false,
          keys: [f.key],
          materials: [f.note],
          note: f.note
        };
        items.push({
          id: f.id,
          originId: fOrigin,
          originIds: [fOrigin],
          title: f.title,
          kind: 'facet',
          from: '面',
          known: true,
          keys: [f.key],
          note: f.note
        });
      });
    }

    var docket = Referee.Docket.create(items, opts.docketOpts || {});
    return { docket: docket, dossiers: dossiers };
  }

  function extractDeferred(docket, dossiers) {
    if (!docket || typeof docket.items !== 'function') return [];
    return docket.items().filter(function(it) {
      return it && it.status === 'deferred' && it.kind !== 'facet';
    }).map(function(it) {
      var dos = dossiers && dossiers[it.id];
      return {
        id: it.id,
        originId: str(it.originId || (dos && dos.originId)),
        originIds: arr(it.originIds || (dos && dos.originIds)).map(str).filter(Boolean),
        title: it.title,
        publicTitle: it.known ? (str(it.publicTitle || (dos && dos.publicTitle)) || '前期留案') : '',
        known: !!it.known,
        hasHiddenSource: !it.known || !!it.hasHiddenSource,
        reason: str(it.reason),
        by: str(it.by),
        publicNotice: str(it.publicNotice),
        publicRef: str(it.publicRef),
        publicBasis: it.known && !it.hasHiddenSource && it.publicBasis ? clone(it.publicBasis) : null,
        keys: arr(it.keys),
        materials: dos ? arr(dos.materials).slice(0, 6) : (str(it.note) ? [str(it.note)] : [])
      };
    });
  }

  function buildControlTools(writes, dossiers) {
    return [
      {
        name: 'viewDocket',
        effect: 'read',
        description: '看案单：查看当前案单全部条目、状态与统计（未办/在办/已结/未成/留案）。',
        parameters: { type: 'object', additionalProperties: false, properties: {} },
        handler: function(_input, ctx) {
          var s = ctx.docket.summary();
          return {
            ok: true,
            text: '【案单状态】共 ' + s.total + ' 件（未办 ' + s.open + '、在办 ' + s.active + '、已结 ' + s.closed + '、未成 ' + s.failed + '、留案 ' + s.deferred + '）\n' + ctx.docket.render()
          };
        }
      },
      {
        name: 'openMatter',
        effect: 'read',
        description: '调卷：开启指定案单条目为在办，一次取齐该件卷宗材料、关联未兑现排期，并自动把涉事对象现值登记进先看后写账。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            matter: { type: 'string', description: '案单条目编号（如 m1 或 facet-diplomacy）。' }
          },
          required: ['matter']
        },
        handler: function(input, ctx) {
          var id = str(input.matter);
          var act = ctx.docket.activate(id);
          if (!act.ok) return { ok: false, reason: act.reason };
          var item = act.item;
          var dos = dossiers[id] || null;
          var lines = ['【调卷·' + item.id + '】' + item.title + '（来处：' + (item.from || '一般') + '）'];
          if (dos && dos.collision) {
            lines.push('⚠️ 本件存在同标撞车，请先权衡各道令旨/事项冲突再逐笔落账。');
          }
          if (dos && dos.materials && dos.materials.length) {
            lines.push('── 卷宗材料 ──');
            dos.materials.forEach(function(m) { lines.push(m); });
          } else if (item.note) {
            lines.push('── 说明 ──\n' + item.note);
          }

          // 自动展示关联实体现值并登记进当前对话 seenBook
          if (Referee.ReadTools && typeof Referee.ReadTools.showKeys === 'function' && item.keys && item.keys.length) {
            var shown = Referee.ReadTools.showKeys(ctx, item.keys);
            if (shown.length) {
              lines.push('── 涉事现值（已入先看后写账）──');
              shown.forEach(function(s) { lines.push('· ' + s.text); });
            }
          }

          // 挂在该件上的待兑现排期
          if (TM.Timeline && typeof TM.Timeline.listPending === 'function' && global.GM) {
            try {
              var pend = TM.Timeline.listPending(global.GM, { matterId: item.id }) || [];
              if (pend.length) {
                lines.push('── 本件已排未兑现事项 ──');
                pend.forEach(function(e) {
                  var sv = Referee.Writes && typeof Referee.Writes.show === 'function' ? Referee.Writes.show(ctx, 'timeline:' + e.id) : null;
                  lines.push('· ' + (sv ? sv.text : ('[' + e.id + '] 第' + e.day + '日 ' + e.title)));
                });
              }
            } catch (_e) { /* 无排期时忽略 */ }
          }

          // 已落在该件下的回执一览（供退回后或续办复查）
          var prior = writes.book.of(item.id);
          if (prior.length) {
            lines.push('── 本件已落账目（' + prior.length + ' 笔）──');
            prior.forEach(function(r) {
              lines.push('· [' + r.receipt + '] ' + r.tool + '（' + r.field + '）');
            });
          }
          return { ok: true, text: lines.join('\n'), matters: [item.id] };
        }
      },
      {
        name: 'closeMatter',
        effect: 'control',
        description: '结案：提交该件结案经过与结论，并经结案核校验实账一致。五必审面若无事须写明「本期无事，因……」依据。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            matter: { type: 'string', description: '要结的案单条目编号。' },
            account: { type: 'string', description: '本件经过与核账摘要（须与实际落账一致；无事面须写明依据）。' },
            result: { type: 'string', description: '简短结案结果标签（如 已办/部分落实/本期无事），可省。' }
          },
          required: ['matter', 'account']
        },
        handler: function(input, ctx) {
          var id = str(input.matter);
          var account = str(input.account);
          var item = ctx.docket.get(id);
          if (!item) return { ok: false, reason: '案单上没有「' + id + '」（或不归你办）' };
          if (item.status !== 'open' && item.status !== 'active') {
            return { ok: false, reason: item.id + ' 已处于终局状态，不能再结' };
          }
          if (!account || account.length < 4) {
            return { ok: false, reason: '结案经过（account）过短，须至少 4 字写明核办结果或依据' };
          }
          if (item.kind === 'facet' && writes.book.of(item.id).length === 0) {
            if (BARE_NOOP_RE.test(account) || account.length < 8) {
              return { ok: false, reason: '必审面无实账时不可只写「无事」，须写明依据（如「本期无事，因边疆各军按兵未动且无警报」）' };
            }
          }
          return writes.closeMatter(ctx, id, { result: str(input.result) || null, account: account });
        }
      },
      {
        name: 'deferMatter',
        effect: 'control',
        description: '留案：对本期确有阻碍、暂无法裁决且尚未落账的非面条目留待下次推演；五必审面与已落账条目不可留案。reason 仅供裁判内部跨期承接、绝不直接展给玩家；玩家侧留案提示仅按封闭 publicNotice 或经核验的公开凭据 publicRef 生成。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            matter: { type: 'string', description: '案单条目编号。' },
            reason: { type: 'string', description: '裁判内部留案缘由（2 至 200 字，仅内部承接，不向玩家展示）。' },
            publicNotice: {
              type: 'string',
              enum: ['pending_reply', 'awaiting_schedule', 'awaiting_prerequisite', 'pending_review'],
              description: '可选：玩家可见的封闭留案提示类别（不写则默认「尚无回奏，留待下期续办」）。'
            },
            publicRef: {
              type: 'string',
              description: '可选：玩家可见的公开凭据编号（如公开排期 timeline:<id> 或本期公开回执号；须经系统核验确属公开方才采用）。'
            }
          },
          required: ['matter', 'reason']
        },
        handler: function(input, ctx) {
          var id = str(input.matter);
          var reason = str(input.reason);
          var item = ctx.docket.get(id);
          if (!item) return { ok: false, reason: '案单上没有「' + id + '」（或不归你办）' };
          if (item.kind === 'facet') return { ok: false, reason: '五必审面不能留案，请查核后调 closeMatter 结案' };
          if (writes.book.of(item.id).length > 0) return { ok: false, reason: '本件已有实际落账，不能留案；请调 closeMatter 核账结案' };
          if (reason.length < 2 || reason.length > 200) return { ok: false, reason: '留案缘由须为 2 至 200 字' };
          var publicNotice = str(input.publicNotice);
          var publicRef = str(input.publicRef).slice(0, 80);
          var r = ctx.docket.defer(id, reason, 'model', { publicNotice: publicNotice, publicRef: publicRef });
          if (!r.ok) return { ok: false, reason: r.reason };
          return { ok: true, text: item.id + ' 已留案，记「尚无回奏」，下次推演再办。', matters: [item.id] };
        }
      },
      {
        name: 'addMatter',
        effect: 'control',
        description: '增补：办案中牵出新事时立入案单（标记为增补，不强制本期办完；上限 20 件）。',
        parameters: {
          type: 'object', additionalProperties: false,
          properties: {
            title: { type: 'string', description: '新事标题（2 至 60 字）。' },
            reason: { type: 'string', description: '增补缘由与说明（2 至 200 字）。' },
            keys: { type: 'array', items: { type: 'string' }, description: '牵涉的实体键（如 char:c1、fac:f2），可省。' }
          },
          required: ['title', 'reason']
        },
        handler: function(input, ctx) {
          var title = str(input.title);
          var reason = str(input.reason);
          if (title.length < 2 || title.length > 60) return { ok: false, reason: '增补标题须为 2 至 60 字' };
          if (reason.length < 2 || reason.length > 200) return { ok: false, reason: '增补缘由须为 2 至 200 字' };
          var keys = arr(input.keys).map(str).filter(Boolean).slice(0, 12);
          var r = ctx.docket.add({ title: title, note: reason, keys: keys });
          if (!r.ok) return { ok: false, reason: r.reason };
          dossiers[r.item.id] = {
            id: r.item.id, title: r.item.title, from: '增补', kind: 'added',
            collision: false, keys: keys, materials: [reason], note: reason
          };
          return { ok: true, text: '已增补案单条目 ' + r.item.id + '「' + r.item.title + '」。', matters: [r.item.id] };
        }
      }
    ];
  }

  /**
   * 装配一次完整的通用裁判会话（供 M3 接管线或独立测试直接调 createRun）。
   */
  function assemble(game, cfg, opts) {
    opts = opts || {};
    if (!Referee.Writes || typeof Referee.Writes.create !== 'function') throw new Error('TM.Referee.Writes 未加载');
    if (!Referee.ReadTools || typeof Referee.ReadTools.create !== 'function') throw new Error('TM.Referee.ReadTools 未加载');
    if (!Referee.Prompt || typeof Referee.Prompt.buildSystemPrompt !== 'function') throw new Error('TM.Referee.Prompt 未加载');

    var built = buildDocket(game, cfg, opts);
    var writes = Referee.Writes.create({ closed: opts.closed });
    var reads = Referee.ReadTools.create();
    var controls = buildControlTools(writes, built.dossiers);
    var tools = controls.concat(reads.tools, writes.tools);

    var system = Referee.Prompt.buildSystemPrompt(game, cfg, opts);
    var first = Referee.Prompt.buildFirstMessage(game, cfg, Object.assign({}, opts, { docket: built.docket }));

    var delegateOpt = opts.delegate === false ? undefined : {
      rules: function(items) { return Referee.Prompt.rulesForItems(items, game); },
      limit: opts.delegate && opts.delegate.limit
    };

    return {
      docket: built.docket,
      dossiers: built.dossiers,
      writes: writes,
      tools: tools,
      system: system,
      firstMessage: first.text,
      keep: first.keep,
      delegate: delegateOpt,
      extractDeferred: function() { return extractDeferred(built.docket, built.dossiers); },
      createRun: function(runOpts) {
        if (typeof Referee.createRun !== 'function') throw new Error('TM.Referee.createRun 未加载');
        var base = {
          system: system,
          firstMessage: first.text,
          keep: first.keep,
          docket: built.docket,
          tools: tools
        };
        if (delegateOpt) base.delegate = delegateOpt;
        return Referee.createRun(Object.assign(base, runOpts || {}));
      }
    };
  }

  Referee.Casebook = {
    FACETS: clone(FACETS),
    buildDocket: buildDocket,
    extractDeferred: extractDeferred,
    assemble: assemble
  };
})(typeof window !== 'undefined' ? window : globalThis);
