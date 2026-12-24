// tm-referee-write-fallback.js — 裁判的兜底三口：任意改（anyPath）、登记新量（registerMeasure）、报缺口（reportGap）（推演两分·M1）
//
// 设计边界（tuiyan-liangfen.md §3.7、§3.16、§5.4）：
//   1. anyPath：仅作无专门写口时的兜底标量写入，经 applyAITurnChanges 原子落账；
//      · 严禁直写派生聚合量（全国民心、全国人口、全局吏治、皇权/皇威、朝代稳定、全局税压等）与核心原账（国库/内帑）；
//      · 严禁绕过已有专门写口（人物/军队/势力/党派/阶层/物品/时间线/关系等）；
//      · 写前必先看（普通叶路径 path:规范路径，登记新量 measure:裁判量·名）；
//      · 写裁判自定义记量时严守 [min, max] 边界并刷新 updatedTurn；
//      · 每次成功落账自动记入缺口单，供后续补专口。
//   2. registerMeasure：经 TM.Referee.Measures 向 GM.vars 登记带「裁判量·」前缀的新量，
//      内置保留字、已有变量撞名提示与容量上限，并自动记入缺口单；不对应旧 SC1 输出字段（census: false）。
//   3. reportGap：只记结构化缺口需求进缺口单，不动世界状态（effect: 'control'），严禁夹带可执行代码。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-fallback.js 要装在 tm-referee-writes.js 之后');

  var W = Referee.Writes;
  var REASON_MAX = 160;
  var CODE_LIKE_RE = /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\(|=>|<script\b|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(|\brequire\s*\(/i;

  // 显式聚合量与已有专门写口领地守卫：拦截并给出可执行的改道指引
  var GUARD_RULES = [
    { re: /^minxin(?:\.(?:trueIndex|value|perceivedIndex|overall|index))?$/i,
      reason: '这是聚合量（全国民心），不可经任意改直写；请改对应地块民心或走专门写口' },
    { re: /^population(?:\.(?:national(?:\.|$)|total$|registered$|fugitives$|hiddenCount$)|$)/i,
      reason: '这是聚合量（全国人口/户籍），不可经任意改直写；请以叶州户籍为准（调用 populationLoss 等地方写口）' },
    { re: /^corruption(?:\.(?:trueIndex|overall|perceivedIndex|value|index))?$/i,
      reason: '这是聚合量（全局吏治/腐败），不可经任意改直写；请改具体部门或走专门写口' },
    { re: /^(?:guoku|neitang|neiku)(?:\.|$)/i,
      reason: '国库/内帑属财政原账，不可经任意改直写；请走财政写口或报缺口（reportGap）' },
    { re: /^(?:huangwei|huangquan)(?:\.|$)/i,
      reason: '皇威/皇权属全局聚合势态，不可经任意改直写；请走专门写口或报缺口（reportGap）' },
    { re: /^eraState(?:\.|$)/i,
      reason: '朝代稳定属全局势态，不可经任意改直写；请改用 eraStability 写口' },
    { re: /^globalState\.taxPressure(?:\.|$)/i,
      reason: '全局税压属全局势态，不可经任意改直写；请改用 taxPressure 写口' },
    { re: /^timeline(?:\.|$)/i,
      reason: '时间线属排期账本，不可经任意改直写；请改用 timeline 或 case_review 写口' },
    { re: /^(?:affinityMap|factionRelations|activeWars|treaties)(?:\.|$)/i,
      reason: '亲疏/战和/盟约属专门账本，不可经任意改直写；请改用 affinity 或 diplomacy 写口' },
    { re: /^chars\.[^.]+\.(?:loyalty|ambition|stress|intelligence|valor|military|administration|management|charisma|diplomacy|benevolence|legitimacy|location|personalGoals|personalGoal|titles)(?:\.|$)/i,
      reason: '人物心性/所在/目标/爵位已有专门写口 person，不可经任意改绕过' },
    { re: /^armies\.[^.]+\.(?:morale|training|supply|loyalty|soldiers|destination|location|garrison|faction|factionId)(?:\.|$)/i,
      reason: '军队数值与调防已有专门写口 army，不可经任意改绕过' },
    { re: /^facs\.[^.]+\.(?:strength|economy|succession|liege|relationType|tributeRate)(?:\.|$)/i,
      reason: '势力消长/继承/宗藩已有专门写口 fortune、succession、diplomacy，不可经任意改绕过' },
    { re: /^parties\.[^.]+\.(?:influence|cohesion|agenda|goals|alliedWith|conflictWith)(?:\.|$)/i,
      reason: '党派属性已有专门写口 partyFortune、partyAgenda、partyBond、partyChief，不可经任意改绕过' },
    { re: /^classes\.[^.]+\.(?:influence|demands|new_demands)(?:\.|$)/i,
      reason: '阶层属性已有专门写口 classInfluence、classDemand、classAlert，不可经任意改绕过' },
    { re: /^items\.[^.]+\.(?:owner|acquired)(?:\.|$)/i,
      reason: '物品易手已有专门写口 item，不可经任意改绕过' }
  ];

  function str(v) { return v == null ? '' : String(v).trim(); }
  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  function same(text) { return { stop: { ok: true, changed: false, text: text } }; }
  function pathUtils() { return TM.AIChange && TM.AIChange.PathUtils; }
  function isScalar(v) { return typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean'; }

  function normalizeTargetPath(game, rawPath) {
    var U = pathUtils();
    var s = str(rawPath);
    if (!s) return '';
    var p = U && typeof U.normalizeCoreVarPath === 'function' ? U.normalizeCoreVarPath(s) : s.replace(/^GM\./i, '');
    // 允许直接传「裁判量·名」或「vars.某变量」并自动折成「vars.某变量.value」
    if (game && game.vars && typeof game.vars === 'object') {
      if (Object.prototype.hasOwnProperty.call(game.vars, p) && game.vars[p] && typeof game.vars[p] === 'object' && Object.prototype.hasOwnProperty.call(game.vars[p], 'value')) {
        p = 'vars.' + p + '.value';
      } else {
        var vm = p.match(/^vars\.([^.]+)$/);
        if (vm && Object.prototype.hasOwnProperty.call(game.vars, vm[1]) && game.vars[vm[1]] && typeof game.vars[vm[1]] === 'object' && Object.prototype.hasOwnProperty.call(game.vars[vm[1]], 'value')) {
          p = 'vars.' + vm[1] + '.value';
        }
      }
    }
    return p;
  }

  function guardReason(game, normPath) {
    var U = pathUtils();
    if (!U) return '路径工具未装上（TM.AIChange.PathUtils）';
    if (!normPath) return '缺目标路径（path）';
    if (U.isPathBlocked(normPath)) return '路径「' + normPath + '」属于系统禁区，不可经任意改写入';
    for (var i = 0; i < GUARD_RULES.length; i++) {
      if (GUARD_RULES[i].re.test(normPath)) return GUARD_RULES[i].reason;
    }
    var vm = normPath.match(/^vars\.([^.]+)\.value$/);
    if (vm && game && game.vars && Object.prototype.hasOwnProperty.call(game.vars, vm[1])) {
      var v = game.vars[vm[1]];
      if (v && typeof v === 'object' && (v.derived || v.formula || v.readonly || v.readOnly || v.armyArrears)) {
        return '「' + vm[1] + '」是派生或只读变量，不可经任意改直写，请改其基础源账';
      }
    }
    return '';
  }

  function inspectPath(game, rawPath) {
    var U = pathUtils();
    if (!U) return { error: '路径工具未装上（TM.AIChange.PathUtils）' };
    var normPath = normalizeTargetPath(game, rawPath);
    var blocked = guardReason(game, normPath);
    if (blocked) return { error: blocked };
    var resolved = U.resolvePath(game, normPath);
    if (!resolved || !resolved.parent || !resolved.exists) {
      return { error: '路径「' + normPath + '」在当前世界状态中不存在（任意改不凭空造字段；如需新数值量请用 registerMeasure）' };
    }
    if (!isScalar(resolved.value)) {
      return { error: '路径「' + normPath + '」不是标量叶子（禁止整体覆盖对象或数组）' };
    }
    var measureKey = '';
    var vm = normPath.match(/^vars\.([^.]+)\.value$/);
    if (vm && Referee.Measures && Referee.Measures.get(game, vm[1])) {
      measureKey = vm[1];
    }
    var seenKey = measureKey ? 'measure:' + measureKey : 'path:' + normPath;
    var text = normPath + ' = ' + JSON.stringify(resolved.value);
    var signature = JSON.stringify([normPath, typeof resolved.value, resolved.value]);
    return {
      normPath: normPath,
      value: resolved.value,
      measureKey: measureKey,
      key: seenKey,
      text: text,
      signature: signature
    };
  }

  function viewPath(rawPath) {
    var info = inspectPath(global.GM, rawPath);
    if (info.error) return null;
    if (info.measureKey && Referee.Measures) {
      var mv = Referee.Measures.view(global.GM, info.measureKey);
      if (mv) return { key: 'path:' + info.normPath, text: mv.text, signature: info.signature };
    }
    return { key: 'path:' + info.normPath, text: info.text, signature: info.signature };
  }

  function lookAnyPath(input, kit) {
    var g = kit.world();
    var op = str(input.op);
    if (op !== 'set' && op !== 'delta') return stop('op 只能是 set 或 delta');
    var reason = str(input.reason);
    if (!reason || reason.length > REASON_MAX) return stop('须写明缘由（reason，1 至 ' + REASON_MAX + ' 字），说明为何没有专用写口可用');
    if (input.wantedTool !== undefined && str(input.wantedTool).length > 80) return stop('wantedTool 不可超过 80 字');

    var info = inspectPath(g, input.path);
    if (info.error) return stop(info.error);

    var oldVal = info.value;
    var nextVal;
    var row;
    if (op === 'delta') {
      if (input.value !== undefined) return stop('op=delta 时请写 delta，不要写 value');
      if (typeof input.delta !== 'number' || !isFinite(input.delta)) return stop('op=delta 时 delta 须为有限数');
      if (typeof oldVal !== 'number' || !isFinite(oldVal)) return stop('路径「' + info.normPath + '」当前不是数值，不可用 delta');
      if (input.delta === 0) return same('路径「' + info.normPath + '」增减为 0，没有改动。');
      nextVal = oldVal + input.delta;
      row = { path: info.normPath, op: 'delta', delta: input.delta, reason: reason };
    } else {
      if (input.delta !== undefined) return stop('op=set 时请写 value，不要写 delta');
      if (input.value === undefined) return stop('op=set 时须写明 value');
      if (!isScalar(input.value)) return stop('anyPath 只允许写入标量（数、字、是非）');
      if (typeof input.value !== typeof oldVal) {
        return stop('「' + info.normPath + '」原值类型为 ' + typeof oldVal + '，不可改写为 ' + typeof input.value);
      }
      if (typeof input.value === 'number' && !isFinite(input.value)) return stop('value 须为有限数');
      if (input.value === oldVal) return same('路径「' + info.normPath + '」当前已是 ' + JSON.stringify(oldVal) + '，没有改动。');
      nextVal = input.value;
      row = { path: info.normPath, op: 'set', value: input.value, reason: reason };
    }

    if (Referee.Measures && typeof Referee.Measures.checkPathBounds === 'function') {
      var bounds = Referee.Measures.checkPathBounds(g, info.normPath, nextVal);
      if (!bounds.ok) return stop(bounds.reason + '，这笔不落');
    }

    var moves = [];
    if (typeof oldVal === 'number' && typeof nextVal === 'number' && nextVal !== oldVal) {
      var dir = nextVal > oldVal ? 1 : -1;
      moves.push({ what: 'path:' + info.normPath, dir: dir, text: info.normPath + (dir > 0 ? '升' : '降') });
    }

    return {
      keys: [info.key],
      moves: moves,
      info: info,
      op: op,
      oldVal: oldVal,
      expectedVal: nextVal,
      row: row,
      reason: reason,
      wantedTool: str(input.wantedTool)
    };
  }

  function runAnyPath(input, kit, how) {
    var lk = how.look;
    var r = kit.applyField('anyPathChanges', lk.row);
    if (!r.ok) {
      var why = (r.failed || []).map(function(f) { return str(f && f.reason); }).filter(Boolean).join('；') || '任意改落账失败';
      return { ok: false, reason: '落账没收，整笔没落：' + why };
    }
    if (lk.info.measureKey) kit.touchMeasure(lk.info.measureKey);
    var U = pathUtils();
    var after = U ? U.resolvePath(kit.world(), lk.info.normPath).value : lk.expectedVal;
    kit.recordGap({
      source: 'anyPath',
      matter: how.matter.id,
      receipt: str(how.ctx && how.ctx.receiptId),
      round: how.ctx && how.ctx.round,
      goal: lk.reason,
      target: lk.info.normPath,
      workaround: lk.op + ' ' + lk.info.normPath + ': ' + JSON.stringify(lk.oldVal) + ' -> ' + JSON.stringify(after),
      wantedTool: lk.wantedTool
    });
    return {
      ok: true,
      changed: true,
      text: '已按路径落账「' + lk.info.normPath + '」：' + JSON.stringify(lk.oldVal) + ' → ' + JSON.stringify(after) + '（已记入缺口单）。',
      entry: { path: lk.info.normPath, op: lk.op, before: lk.oldVal, after: after, reason: lk.reason }
    };
  }

  W.define({
    name: 'anyPath',
    field: 'anyPathChanges',
    description: '任意改（兜底写口）：仅在现有专门写口无法表达时，修改当前世界已存在的非禁区标量叶子路径（含已登记的裁判量）。禁改全国民心、全国人口、全局吏治、国库/内帑、皇权/皇威等聚合量或核心账本，禁绕过已有专门写口。写前须先看现值，每次成功调用自动记入缺口单。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', description: '目标叶路径（如 vars.裁判量·某量.value）。' },
        op: { type: 'string', enum: ['set', 'delta'], description: 'set 直接设值；delta 对数值增减。' },
        value: { type: ['number', 'string', 'boolean'], description: 'op=set 时的新值（标量，须与原值同类型）。' },
        delta: { type: 'number', description: 'op=delta 时的增减量（有限数）。' },
        reason: { type: 'string', description: '改写缘由与为何缺乏专用写口（1 至 160 字）。' },
        wantedTool: { type: 'string', description: '建议将来补上的专门写口名称或领域（可省）。' },
        again: { type: 'string', description: '同件同向确属另一笔时的说明（疑似重复时填写）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['path', 'op', 'reason']
    },
    look: lookAnyPath,
    run: runAnyPath
  });

  // ─── 登记新量（registerMeasure，非旧 SC1 输出字段：census: false） ───
  function resolveMeasurePublicBasis(game, matter, rawPublicRef) {
    if (!matter || matter.known !== true) return null;
    var ref = str(rawPublicRef);
    var turn = Number(game && game.turn) || 1;
    if (ref) {
      if (ref.indexOf('timeline:') === 0) {
        var tid = str(ref.slice(9));
        if (!tid || !TM.Timeline) return null;
        var pend = typeof TM.Timeline.listPending === 'function' ? (TM.Timeline.listPending(game, { visibility: 'public' }) || []) : [];
        var hitPend = pend.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public'; });
        if (hitPend) return { kind: 'timeline', ref: 'timeline:' + tid, label: '公开排期（第 ' + (Number(hitPend.day) || 0) + ' 日）' };
        var revs = typeof TM.Timeline.listPendingReview === 'function' ? (TM.Timeline.listPendingReview(game) || []) : [];
        var hitRev = revs.find(function(e) { return e && str(e.id) === tid && e.visibility === 'public'; });
        if (hitRev) return { kind: 'timeline', ref: 'timeline:' + tid, label: '公开排期回案' };
        return null;
      }
      if (ref === 'evtLog' || ref.indexOf('evtLog:') === 0) {
        var evts = Array.isArray(game && game.evtLog) ? game.evtLog : [];
        var hasPubEvt = evts.some(function(e) {
          if (!e || typeof e !== 'object' || Number(e.turn) !== turn) return false;
          if (e.credibility === 'public') return true;
          return ['天下', '外交', '继承', '势力', '封臣', '诏令'].indexOf(str(e.type || e.category)) >= 0;
        });
        return hasPubEvt ? { kind: 'evtLog', ref: 'evtLog:t' + turn, label: '朝野公开布告' } : null;
      }
      if (ref.indexOf('order:') === 0 || ref.indexOf('edict:') === 0) {
        var keys = Array.isArray(matter.keys) ? matter.keys : [];
        if (keys.indexOf(ref) >= 0 && matter.publicBasis && matter.publicBasis.kind === 'order') {
          return { kind: 'order', ref: ref, label: str(matter.publicBasis.label) || '玩家令旨' };
        }
        return null;
      }
      return null;
    }
    // 未显式指定 publicRef：仅纯粹公开案源（无混入隐案、非必审面）自带公开凭据时允许继承
    if (matter.hasHiddenSource === true || matter.kind === 'facet' || matter.kind === 'added') return null;
    if (matter.publicBasis && typeof matter.publicBasis === 'object') {
      return {
        kind: str(matter.publicBasis.kind),
        ref: str(matter.publicBasis.ref),
        label: str(matter.publicBasis.label)
      };
    }
    return null;
  }

  function lookRegisterMeasure(input, kit, how) {
    var M = Referee.Measures;
    if (!M || typeof M.validate !== 'function') return stop('自定义记量模块未装上（TM.Referee.Measures）');
    var owner = str(input.owner);
    if (owner && owner !== '全局' && owner !== '天下') {
      var fac = kit.find('fac', owner);
      if (fac && fac.it) owner = str(fac.it.name);
    }
    var matter = how && how.matter;
    var wantPublic = str(input.visibility) === 'public';
    var publicBasis = wantPublic ? resolveMeasurePublicBasis(kit.world(), matter, input.publicRef) : null;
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
    description: '登记新量：当既有账本与剧本变量均无对应字段时，向当前存档登记一个带「裁判量·」前缀的数值量（随存档保存，上限受设置约束）。缺省为 hidden 仅裁判内部掌握；仅当案源公开、具备有效公开凭据且提供玩家可知描述（publicDescription）时方可设为 public 向玩家展示。禁止与核心账本或已有变量撞名；登记后可通过 anyPath 读写 vars.裁判量·名.value，并自动记入缺口单。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '量名（1 至 24 字，系统自动加「裁判量·」前缀）。' },
        description: { type: 'string', description: '裁判内部说明：该量记录什么事实（1 至 120 字，不直接向玩家展示）。' },
        unit: { type: 'string', enum: Referee.Measures ? Referee.Measures.UNITS : ['点', '人', '户', '件', '处', '里', '日', '次'], description: '通用单位（八选一）。' },
        min: { type: 'number', description: '下限（有限数，须小于 max）。' },
        max: { type: 'number', description: '上限（有限数，须大于 min）。' },
        value: { type: 'number', description: '初值（须落在 [min, max] 内）。' },
        owner: { type: 'string', description: '归属势力（编号或全名）或「全局」，缺省为「全局」。' },
        reason: { type: 'string', description: '裁判内部缘由：为何现有账目放不下此量（1 至 160 字，仅入缺口单，绝不向玩家展示）。' },
        visibility: { type: 'string', enum: ['hidden', 'public'], description: '玩家可见性（默认 hidden 仅裁判掌握；公开须提供 publicDescription 且通过公开凭据核验）。' },
        publicDescription: { type: 'string', description: '玩家可知描述（仅 visibility=public 时向玩家展示，1 至 120 字，不得夹带未公开内情）。' },
        publicRef: { type: 'string', description: '公开凭据编号（可选，如公开排期 timeline:<id>、evtLog 或本件令旨键 order:<cat>）。' },
        wantedTool: { type: 'string', description: '建议将来补上的专门字段或写口（可省）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['name', 'description', 'unit', 'min', 'max', 'value', 'reason']
    },
    look: lookRegisterMeasure,
    run: runRegisterMeasure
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
    description: '报缺口：当想办的事既无专门写口又不宜走任意改（例如聚合量、跨方财政交割、尚缺规则的新机制）时，登记一条结构化缺口单供后续补齐工具。不改动世界账目，严禁夹带可执行代码。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        goal: { type: 'string', description: '本次想落账的事实或裁定目标（1 至 200 字）。' },
        workaround: { type: 'string', description: '本次如何权宜处理或为何留案（1 至 200 字）。' },
        wantedTool: { type: 'string', description: '建议新增或扩充的专门写口名或领域（1 至 80 字）。' },
        wantedParams: { type: 'string', description: '希望该写口接收哪些关键参数（自然语言，200 字以内，可省）。' },
        target: { type: 'string', description: '牵涉的对象或路径标识（可省）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['goal', 'workaround', 'wantedTool']
    },
    look: lookReportGap,
    run: runReportGap
  });

  Referee.Fallback = {
    viewPath: viewPath,
    inspectPath: inspectPath,
    guardReason: guardReason,
    normalizeTargetPath: normalizeTargetPath
  };
})(typeof window !== 'undefined' ? window : globalThis);
