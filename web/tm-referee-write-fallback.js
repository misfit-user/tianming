// tm-referee-write-fallback.js — 裁判：登记新量（registerMeasure）、公开与收回（setMeasureVisibility）、报缺口（reportGap）（推演两分·M1）
//
// 局里已有的东西一律用 edit 改（tm-referee-write-edit.js）；这里管的是局里还没有的：
//   1. registerMeasure：经 TM.Referee.Measures 向 GM.vars 登记带「裁判量·」前缀的新量，内置保留字、已有变量撞名提示与容量上限，自动记进缺口单；
//      不对应旧 SC1 输出字段（census: false）。
//      不止一个数的（名册、清单）用 edit 立册子（tm-referee-ledgers.js）；公开与收回都走 setMeasureVisibility。
//   2. reportGap：只记结构化缺口需求进缺口单，不动世界状态（effect: 'control'），严禁夹带可执行代码。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-fallback.js 要装在 tm-referee-writes.js 之后');

  var W = Referee.Writes;
  var REASON_MAX = 160;
  var CODE_LIKE_RE = /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\(|=>|<script\b|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(|\brequire\s*\(/i;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  function same(text) { return { stop: { ok: true, changed: false, text: text } }; }
  function resolveMeasurePublicBasis(game, matter, rawPublicRef, book) {
    if (!matter || matter.known !== true || !str(matter.id)) return null;
    var mId = str(matter.id);
    var mOrigin = str(matter.originId);
    var matterOrigins = Array.isArray(matter.originIds) ? matter.originIds.map(str).filter(Boolean) : [];
    if (mOrigin && matterOrigins.indexOf(mOrigin) < 0) matterOrigins.push(mOrigin);
    var ref = str(rawPublicRef);
    var turn = Number(game && game.turn) || 1;
    var matterRows = book && typeof book.of === 'function' ? (book.of(mId) || []) : [];
    var publicKeys = Array.isArray(matter.publicKeys) ? matter.publicKeys : [];
    var publicBases = Array.isArray(matter.publicBases) ? matter.publicBases : [];
    if (!publicBases.length && matter.publicBasis && typeof matter.publicBasis === 'object') {
      publicBases = [matter.publicBasis];
    }
    var stampBasis = function(b) {
      if (mOrigin) b.originId = mOrigin;
      return b;
    };

    if (ref) {
      // 1) 公开排期：须存在真实 visibility==='public' 排期，且经「本轮本案正式落账 / 跨回合稳定案源身份 matterOrigin / 本案 publicKeys」严格绑定，禁比裸案号 m1
      if (ref.indexOf('timeline:') === 0) {
        var tid = str(ref.slice(9));
        if (!tid || !TM.Timeline) return null;
        var pend = typeof TM.Timeline.listPending === 'function' ? (TM.Timeline.listPending(game, { visibility: 'public' }) || []) : [];
        var hitPend = pend.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public'; });
        var revs = typeof TM.Timeline.listPendingReview === 'function' ? (TM.Timeline.listPendingReview(game) || []) : [];
        var hitRev = revs.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public'; });
        var hit = hitPend || hitRev;
        if (!hit) return null;
        var srcOrigin = hit.source && str(hit.source.matterOrigin);
        var boundTimeline =
          (srcOrigin && matterOrigins.indexOf(srcOrigin) >= 0) ||
          publicKeys.indexOf('timeline:' + tid) >= 0 ||
          matterRows.some(function(r) { return r && r.tool === 'timeline' && r.action === 'schedule' && r.visibility === 'public' && str(r.id) === tid; });
        if (!boundTimeline) return null;
        return stampBasis({
          kind: 'timeline',
          ref: 'timeline:' + tid,
          label: hitPend ? ('公开排期（第 ' + (Number(hitPend.day) || 0) + ' 日）') : '公开排期回案',
          matterId: mId
        });
      }

      // 2) 公开事件簿：禁通配裸 'evtLog' 与裸案号比对，须给出具体稳定编号且绑定本轮本案正式回执或跨回合稳定案源身份
      if (ref.indexOf('evtLog:') === 0 || ref.indexOf('referee-evt:') === 0) {
        var eid = ref.indexOf('evtLog:') === 0 ? str(ref.slice(7)) : ref;
        if (!eid) return null;
        var evts = Array.isArray(game && game.evtLog) ? game.evtLog : [];
        var hitEvt = evts.find(function(e) {
          if (!e || typeof e !== 'object' || Number(e.turn) !== turn) return false;
          var isPub = e.credibility === 'public' || ['天下', '外交', '继承', '势力', '封臣', '诏令'].indexOf(str(e.type || e.category)) >= 0;
          if (!isPub) return false;
          return str(e.id) === eid || str(e.ref) === eid;
        });
        if (!hitEvt) return null;
        var boundEvt =
          matterRows.some(function(r) {
            return r && r.tool === 'message' && r.layer === 'world' && Array.isArray(r.delivered) && r.delivered.indexOf('evtLog') >= 0 &&
              (str(r.evtRef) === eid || str(r.receipt) === eid);
          }) ||
          matterOrigins.some(function(orig) {
            return str(hitEvt.matterOrigin) === orig || str(hitEvt.ref).indexOf('referee-evt:' + orig + ':') === 0;
          });
        if (!boundEvt) return null;
        return stampBasis({ kind: 'evtLog', ref: 'evtLog:' + eid, label: '朝野公开布告', matterId: mId });
      }

      // 3) 本案公开实账回执号（receipt:<rid> 或直接 <rid>）
      var recId = ref.indexOf('receipt:') === 0 ? str(ref.slice(8)) : ref;
      if (/^(?:[sj]\d+\.)?r[1-9]\d*$/.test(recId)) {
        var recRow = matterRows.find(function(r) { return r && str(r.receipt) === recId && !r.slip; });
        if (!recRow) return null;
        var pubRec = false;
        if (recRow.tool === 'message' && recRow.layer === 'world' && Array.isArray(recRow.delivered) && recRow.delivered.indexOf('evtLog') >= 0) {
          var evtsCheck = Array.isArray(game && game.evtLog) ? game.evtLog : [];
          pubRec = recRow.evtRef
            ? evtsCheck.some(function(e) { return e && Number(e.turn) === turn && (str(e.ref) === str(recRow.evtRef) || str(e.id) === str(recRow.evtRef)); })
            : true;
        } else if (recRow.tool === 'timeline' && recRow.action === 'schedule' && recRow.visibility === 'public' && TM.Timeline && typeof TM.Timeline.listPending === 'function') {
          pubRec = (TM.Timeline.listPending(game, { visibility: 'public' }) || []).some(function(e) { return e && str(e.id) === str(recRow.id) && e.visibility === 'public'; });
        } else if (recRow.tool === 'diplomacy' && ['宣战', '讲和', '立约', '毁约', '称臣', '脱离', '改贡'].indexOf(str(recRow.kind)) >= 0) {
          pubRec = true;
        } else if (recRow.tool === 'succession' || recRow.tool === 'establish' || recRow.tool === 'fall') {
          pubRec = true;
        }
        if (!pubRec) return null;
        return stampBasis({ kind: 'receipt', ref: 'receipt:' + recId, label: '公开实账回执（' + recId + '）', matterId: mId });
      }

      // 4) 本案玩家令旨键（order:... / edict:...）：须严格落在本案 publicKeys 且命中本案 publicBases
      if (ref.indexOf('order:') === 0 || ref.indexOf('edict:') === 0) {
        var hitOrderBase = publicBases.find(function(b) { return b && b.kind === 'order' && str(b.ref) === ref; });
        if (hitOrderBase && publicKeys.indexOf(ref) >= 0) {
          return stampBasis({ kind: 'order', ref: ref, label: str(hitOrderBase.label) || '玩家令旨', matterId: mId });
        }
        return null;
      }

      return null;
    }

    // 未显式指定 publicRef：仅纯粹公开案源（无混入隐案、非必审面、非增补）自带公开凭据时允许继承
    if (matter.hasHiddenSource === true || matter.kind === 'facet' || matter.kind === 'added') return null;
    if (matter.publicBasis && typeof matter.publicBasis === 'object') {
      return stampBasis({
        kind: str(matter.publicBasis.kind),
        ref: str(matter.publicBasis.ref),
        label: str(matter.publicBasis.label),
        matterId: mId
      });
    }
    return null;
  }

  // 说明、缘由是要存进档、摆到玩家眼前的字，不收代码（取自 #168）
  function codeIn(input) { return [input.description, input.reason, input.publicDescription].some(function(s) { return CODE_LIKE_RE.test(str(s)); }) ? '说明和缘由只写字，不夹带可执行代码' : ''; }

  function lookRegisterMeasure(input, kit, how) {
    var M = Referee.Measures;
    if (codeIn(input)) return stop(codeIn(input));
    if (!M || typeof M.validate !== 'function') return stop('自定义记量模块未装上（TM.Referee.Measures）');
    var owner = str(input.owner);
    if (owner && owner !== '全局' && owner !== '天下') {
      var fac = kit.find('fac', owner);
      if (fac && fac.it) owner = str(fac.it.name);
    }
    var matter = how && how.matter;
    var wantPublic = str(input.visibility) === 'public';
    var publicBasis = wantPublic ? resolveMeasurePublicBasis(kit.world(), matter, input.publicRef, how && how.book) : null;
    var sourceVisibility = (matter && matter.known === true && (!matter.hasHiddenSource || !!publicBasis)) ? 'public' : 'hidden';
    var checked = M.validate(kit.world(), global.P, Object.assign({}, input, {
      owner: owner || '全局',
      visibility: wantPublic ? 'public' : 'hidden',
      sourceVisibility: sourceVisibility,
      sourceMatterId: matter ? str(matter.id) : '',
      publicBasis: publicBasis,
      publicDescription: str(input.publicDescription)
    }));
    if (!checked.ok) return stop(checked.reason);
    if (input.wantedTool !== undefined && str(input.wantedTool).length > 80) return stop('wantedTool 不可超过 80 字');
    return {
      keys: [],
      spec: checked.spec,
      wantedTool: str(input.wantedTool),
      downgradedFromPublic: wantPublic && checked.spec.visibility !== 'public'
    };
  }

  function runRegisterMeasure(input, kit, how) {
    var s = how.look.spec;
    var r = kit.registerMeasure(s);
    if (!r.ok) return { ok: false, reason: r.reason };
    // 注册完毕立刻给当前对话记作已看过该量，便于后续轮次直接调整
    W.show(how.ctx, 'measure:' + r.key);
    kit.recordGap({
      source: 'registerMeasure',
      matter: how.matter.id,
      receipt: str(how.ctx && how.ctx.receiptId),
      round: how.ctx && how.ctx.round,
      goal: s.reason,
      target: r.key,
      workaround: '登记新量 ' + r.key + ' = ' + s.value + s.unit + ' [' + s.min + ', ' + s.max + ']',
      wantedTool: how.look.wantedTool
    });
    var visNote = s.visibility === 'public'
      ? '；已凭「' + s.publicBasis.label + '」向玩家公开'
      : (how.look.downgradedFromPublic
        ? '；因案源非公开或缺少有效公开凭据/玩家可知描述，已降级为裁判内部掌握（不向玩家展示）'
        : '；仅裁判内部掌握（不向玩家展示）');
    return {
      ok: true,
      changed: true,
      text: '已登记本局自定义记量「' + r.key + '」= ' + s.value + s.unit + '（范围 ' + s.min + '～' + s.max + '，归属 ' + s.owner +
        '；路径 vars.' + r.key + '.value' + visNote + '，已记入缺口单）。',
      entry: { key: r.key, value: s.value, unit: s.unit, min: s.min, max: s.max, owner: s.owner, visibility: s.visibility }
    };
  }

  W.define({
    name: 'registerMeasure',
    field: '',
    census: false,
    description: '登记新量：局里和剧本变量都没有的数值，登一个（自动加「裁判量·」前缀），随存档保存，往后用 edit 改 vars.裁判量·名.value。缺省只有裁判知道；要给玩家看，案子本身要公开、有公开凭据，并写 publicDescription。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '24 字以内' },
        description: { type: 'string', description: '记的是什么，120 字以内，玩家看不见' },
        unit: { type: 'string', enum: Referee.Measures ? Referee.Measures.UNITS : ['点', '人', '户', '件', '处', '里', '日', '次'] },
        min: { type: 'number', description: '下限' },
        max: { type: 'number', description: '上限' },
        value: { type: 'number', description: '初值' },
        owner: { type: 'string', description: '归哪一方，不写是全局' },
        reason: { type: 'string', description: '为什么现有的账放不下，160 字以内，玩家看不见' },
        visibility: { type: 'string', enum: ['hidden', 'public'] },
        publicDescription: { type: 'string', description: '给玩家看的说明，120 字以内，不带没公开的内情' },
        publicRef: { type: 'string', description: '公开凭据：本案公开回执号、evtLog:编号、timeline:编号、order:栏名' },
        wantedTool: { type: 'string', description: '将来该补什么字段' },
        matter: Referee.Writes.MATTER
      },
      required: ['name', 'description', 'unit', 'min', 'max', 'value', 'reason']
    },
    look: lookRegisterMeasure,
    run: runRegisterMeasure
  });

  // ─── 显式变更自定义记量公开范围（setMeasureVisibility，非旧 SC1 输出字段：census: false） ───
  // 公开范围这一口量和册子共用：两样都是 { key 先看哪一样, label, open 现在公开没有, visibility }
  function openable(g, name) {
    var M = Referee.Measures, m = M.get(g, name), L = m ? null : Referee.Ledgers && Referee.Ledgers.get(g, name);
    return m ? { key: 'measure:' + m.key, name: m.key, label: '自定义记量「' + m.key + '」', open: M.isPublicVisible(m.entry), visibility: m.entry.visibility }
      : L ? { key: 'path:customLedgers.' + L.name, name: L.name, ledger: true, label: '册子「' + L.name + '」', open: Referee.Ledgers.isPublic(L.entry), visibility: L.entry.visibility } : null;
  }
  function lookSetMeasureVisibility(input, kit, how) {
    var M = Referee.Measures;
    if (codeIn(input)) return stop(codeIn(input));
    if (!M || typeof M.get !== 'function' || typeof M.setVisibility !== 'function') {
      return stop('自定义记量可见性模块未装上（TM.Referee.Measures）');
    }
    var hit = openable(kit.world(), input.name);
    if (!hit) return stop('未找到已登记的裁判自定义记量或册子「' + str(input.name) + '」');
    var nextVis = str(input.visibility);
    if (nextVis !== 'public' && nextVis !== 'hidden') return stop('visibility 只能选 hidden 或 public');
    var reason = str(input.reason);
    if (!reason || reason.length > REASON_MAX) return stop('须写明变更公开范围的内部缘由（reason，1 至 ' + REASON_MAX + ' 字）');

    if (nextVis === 'hidden') {
      if (!hit.open && hit.visibility === 'hidden') {
        return same('「' + hit.name + '」当前已是内部隐匿状态，无需重复收回。');
      }
      return {
        keys: [hit.key],
        hit: hit,
        spec: { name: hit.name, visibility: 'hidden' },
        reason: reason
      };
    }

    var pubDesc = str(input.publicDescription);
    if (!pubDesc || pubDesc.length > 120) {
      return stop('设为公开时，须提供 1 至 120 字的玩家可知描述（publicDescription）');
    }
    var basis = resolveMeasurePublicBasis(kit.world(), how && how.matter, input.publicRef, how && how.book);
    if (!basis) {
      return stop('未能核验与当前案单（' + str(how && how.matter && how.matter.id) + '）直接绑定的有效公开凭据；请先在本案发布公开消息/公开排期或指明本案令旨/回执编号（publicRef）');
    }
    return {
      keys: [hit.key],
      hit: hit,
      spec: {
        name: hit.name,
        visibility: 'public',
        publicBasis: basis,
        publicDescription: pubDesc
      },
      reason: reason
    };
  }

  function runSetMeasureVisibility(input, kit, how) {
    var s = how.look.spec, hit = how.look.hit;
    var r = hit.ledger ? kit.setLedgerVisibility(s) : kit.setMeasureVisibility(s);
    if (!r.ok) return { ok: false, reason: r.reason };
    W.show(how.ctx, hit.key);
    return {
      ok: true,
      changed: true,
      text: r.after === 'public'
        ? ('已凭「' + s.publicBasis.label + '」将' + hit.label + '正式向玩家公开' + (hit.ledger ? '，册里的条目玩家都看得见' : '') + '。')
        : ('已将' + hit.label + '收回为裁判内部隐匿掌握。'),
      entry: { key: hit.ledger ? 'customLedgers.' + r.name : r.key, before: r.before, after: r.after, publicBasis: r.entry.publicBasis || null, reason: how.look.reason }
    };
  }

  W.define({
    name: 'setMeasureVisibility',
    field: '',
    census: false,
    description: '登记过的新量、自立的册子给不给玩家看：public 要有本案的公开凭据和 publicDescription，册子公开了条目也都看得见；hidden 收回。先看现值。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '量名或册名' },
        visibility: { type: 'string', enum: ['hidden', 'public'] },
        publicDescription: { type: 'string', description: '给玩家看的说明，120 字以内，不带没公开的内情' },
        publicRef: { type: 'string', description: '公开凭据，写法同 registerMeasure' },
        reason: { type: 'string', description: '160 字以内，玩家看不见' },
        matter: Referee.Writes.MATTER
      },
      required: ['name', 'visibility', 'reason']
    },
    look: lookSetMeasureVisibility,
    run: runSetMeasureVisibility
  });

  // ─── 报缺口（reportGap，只记缺口单、不动世界：effect: 'control', census: false） ───
  function lookReportGap(input) {
    var goal = str(input.goal);
    var workaround = str(input.workaround);
    var wantedTool = str(input.wantedTool);
    var wantedParams = str(input.wantedParams);
    var target = str(input.target);
    if (!goal || goal.length > 200) return stop('goal 须写明想表达但无口可落的事项（1 至 200 字）');
    if (!workaround || workaround.length > 200) return stop('workaround 须写明本次权宜处理或留案缘由（1 至 200 字）');
    if (!wantedTool || wantedTool.length > 80) return stop('wantedTool 须写明建议补齐的写口名称或类别（1 至 80 字）');
    if (wantedParams.length > 200) return stop('wantedParams 不可超过 200 字');
    if (target.length > 80) return stop('target 不可超过 80 字');
    if ([goal, workaround, wantedTool, wantedParams, target].some(function(s) { return CODE_LIKE_RE.test(s); })) {
      return stop('缺口单只记自然语言需求与参数说明，严禁夹带可执行代码');
    }
    return { keys: [], goal: goal, workaround: workaround, wantedTool: wantedTool, wantedParams: wantedParams, target: target };
  }

  function runReportGap(input, kit, how) {
    var lk = how.look;
    var r = kit.recordGap({
      source: 'reportGap',
      matter: how.matter.id,
      receipt: str(how.ctx && how.ctx.receiptId),
      round: how.ctx && how.ctx.round,
      goal: lk.goal,
      target: lk.target,
      workaround: lk.workaround,
      wantedTool: lk.wantedTool,
      wantedParams: lk.wantedParams
    });
    if (!r.ok) return { ok: false, reason: r.reason };
    return {
      ok: true,
      changed: false,
      text: '已记入缺口单（第 ' + r.seq + ' 条，归 ' + how.matter.id + '）：拟补「' + lk.wantedTool + '」；本次未改动世界账目。'
    };
  }

  W.define({
    name: 'reportGap',
    field: '',
    census: false,
    effect: 'control',
    description: '报缺口：没有写口、edit 也改不了的（比如局里没有的新机制），留一张单子给做游戏的人。不动账。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        goal: { type: 'string', description: '想落的是什么事，200 字以内' },
        workaround: { type: 'string', description: '这回怎么权宜处理，200 字以内' },
        wantedTool: { type: 'string', description: '该补什么写口，80 字以内' },
        wantedParams: { type: 'string', description: '它要收哪几样' },
        target: { type: 'string', description: '牵涉的对象或路径' },
        matter: Referee.Writes.MATTER
      },
      required: ['goal', 'workaround', 'wantedTool']
    },
    look: lookReportGap,
    run: runReportGap
  });

})(typeof window !== 'undefined' ? window : globalThis);
