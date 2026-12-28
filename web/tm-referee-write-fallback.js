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

  function worldOps() { return Referee.WorldOps || null; }

  function guardReason(game, normPath, op, payload) {
    var WO = worldOps();
    if (WO && typeof WO.guardReason === 'function') {
      return WO.guardReason(game, normPath, op, payload);
    }
    var U = pathUtils();
    if (!U) return '路径工具未装上（TM.AIChange.PathUtils）';
    if (!normPath) return '缺目标路径（path）';
    if (U.isPathBlocked(normPath)) return '路径「' + normPath + '」属于系统禁区，不可经任意改写入';
    for (var i = 0; i < GUARD_RULES.length; i++) {
      if (GUARD_RULES[i].re.test(normPath)) return GUARD_RULES[i].reason;
    }
    var vmAny = normPath.match(/^vars\.([^.]+)(?:\.(.+))?$/);
    if (vmAny) {
      var vKey = vmAny[1];
      var vSub = vmAny[2] || '';
      var hasLive = !!(game && game.vars && Object.prototype.hasOwnProperty.call(game.vars, vKey));
      var vObj = hasLive ? game.vars[vKey] : null;
      var isMeasurePath = (Referee.Measures && typeof Referee.Measures.isMeasureKey === 'function' && Referee.Measures.isMeasureKey(vKey)) ||
        (vObj && typeof vObj === 'object' && vObj.originKind === 'referee-register');
      if (isMeasurePath && vSub !== 'value') {
        if (/^(?:visibility|sourceVisibility|publicDescription|publicBasis(?:\.|$))/.test(vSub)) {
          return '「' + vKey + '」的可见性与公开说明不可经 anyPath 暗改；请改用专门写口 setMeasureVisibility 办理';
        }
        return '「' + vKey + '」属裁判自定义记量，anyPath 仅允许按 [min, max] 修改其 .value；其余元数据（originKind/上下限/来源等）不可经 anyPath 篡改';
      }
      if (!isMeasurePath && /^(?:hidden|private|secret|visibility|originKind|sourceVisibility|sourceMatterId|publishedByMatterId|publicBasis(?:\.|$)|publicDescription|derived|formula|readonly|readOnly|armyArrears)$/.test(vSub)) {
        return '变量「' + vKey + '」的可见性、来源或只读控制字段（' + vSub + '）不可经 anyPath 改写';
      }
      if (vSub === 'value' && vObj && typeof vObj === 'object' && (vObj.derived || vObj.formula || vObj.readonly || vObj.readOnly || vObj.armyArrears)) {
        return '「' + vKey + '」是派生或只读变量，不可经任意改直写，请改其基础源账';
      }
    }
    return '';
  }

  function inspectPath(game, rawPath) {
    var WO = worldOps();
    if (WO && typeof WO.viewPath === 'function') {
      var v = WO.viewPath(game, rawPath);
      if (v) {
        var measureKey = typeof WO.extractMeasureKeyFromPath === 'function' ? WO.extractMeasureKeyFromPath(game, v.normPath) : '';
        if (!measureKey) {
          var vm = v.normPath.match(/^vars\.([^.]+)\.value$/);
          if (vm && Referee.Measures && Referee.Measures.get(game, vm[1])) measureKey = vm[1];
        }
        return {
          normPath: v.normPath,
          measureKey: measureKey,
          key: measureKey ? 'measure:' + measureKey : v.key,
          text: v.text,
          signature: v.signature
        };
      }
      var err = WO.guardReason(game, rawPath, 'set', undefined);
      return { error: err || ('路径「' + str(rawPath) + '」不存在或不可写入') };
    }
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
    var mKey = '';
    var vm2 = normPath.match(/^vars\.([^.]+)\.value$/);
    if (vm2 && Referee.Measures && Referee.Measures.get(game, vm2[1])) {
      mKey = vm2[1];
    }
    var seenKey = mKey ? 'measure:' + mKey : 'path:' + normPath;
    var text = normPath + ' = ' + JSON.stringify(resolved.value);
    var signature = JSON.stringify([normPath, typeof resolved.value, resolved.value]);
    return {
      normPath: normPath,
      value: resolved.value,
      measureKey: mKey,
      key: seenKey,
      text: text,
      signature: signature
    };
  }

  function viewPath(rawPath) {
    var WO = worldOps();
    if (WO && typeof WO.viewPath === 'function') {
      var v = WO.viewPath(global.GM, rawPath);
      if (!v) return null;
      var mk = typeof WO.extractMeasureKeyFromPath === 'function' ? WO.extractMeasureKeyFromPath(global.GM, v.normPath) : '';
      if (!mk) {
        var vm = v.normPath.match(/^vars\.([^.]+)\.value$/);
        if (vm) mk = vm[1];
      }
      if (mk && Referee.Measures) {
        var mv = Referee.Measures.view(global.GM, mk);
        if (mv) return { key: 'path:' + v.normPath, text: mv.text, signature: v.signature };
      }
      return { key: v.key, text: v.text, signature: v.signature };
    }
    var info = inspectPath(global.GM, rawPath);
    if (info.error) return null;
    if (info.measureKey && Referee.Measures) {
      var mv2 = Referee.Measures.view(global.GM, info.measureKey);
      if (mv2) return { key: 'path:' + info.normPath, text: mv2.text, signature: info.signature };
    }
    return { key: 'path:' + info.normPath, text: info.text, signature: info.signature };
  }

  function hasValidSeen(ctx, key) {
    if (!key || !ctx || !ctx.seen || typeof ctx.seen.get !== 'function') return false;
    var cur = W.now(key);
    if (!cur) return false;
    var prev = ctx.seen.get(cur.key);
    return !!(prev && prev.valid && prev.text === cur.text && prev.fact === cur.fact);
  }

  function lookAnyPath(input, kit, how) {
    var g = kit.world();
    var reason = str(input.reason);
    if (!reason || reason.length > REASON_MAX) return stop('须写明缘由（reason，1 至 ' + REASON_MAX + ' 字），说明为何需要改写此路径');
    if (input.wantedTool !== undefined && str(input.wantedTool).length > 80) return stop('wantedTool 不可超过 80 字');

    var WO = worldOps();
    if (WO && typeof WO.planEdit === 'function') {
      var plan = WO.planEdit(g, input);
      if (!plan.ok) return stop(plan.reason);
      if (plan.noop) return same(plan.text);
      var moves = [];
      if (plan.op === 'delta' || (plan.op === 'set' && typeof plan.oldVal === 'number' && typeof plan.expectedVal === 'number' && plan.expectedVal !== plan.oldVal)) {
        var dir = plan.expectedVal > plan.oldVal ? 1 : -1;
        moves.push({ what: 'path:' + plan.normPath, dir: dir, text: plan.normPath + (dir > 0 ? '升' : '降') });
      }
      // 优先接受任一等价已看键（例如新建可选字段或删子键时，已看父容器或已看该路径本身均可直接放行）
      var chosenKey = plan.seenKey;
      if (plan.altSeenKey && !hasValidSeen(how && how.ctx, plan.seenKey) && hasValidSeen(how && how.ctx, plan.altSeenKey)) {
        chosenKey = plan.altSeenKey;
      }
      return {
        keys: [chosenKey],
        moves: moves,
        useWorldOps: true,
        plan: plan,
        reason: reason,
        wantedTool: str(input.wantedTool)
      };
    }

    // 兼容未加载 tm-referee-world-ops.js 的最小环境（退回原标量路径）
    var op = str(input.op);
    if (op !== 'set' && op !== 'delta') return stop('当前最小环境仅支持 set 或 delta（完整结构化编辑须加载 tm-referee-world-ops.js）');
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
      if (!isScalar(input.value)) return stop('当前最小环境只允许写入标量（数、字、是非）');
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

    var legacyMoves = [];
    if (typeof oldVal === 'number' && typeof nextVal === 'number' && nextVal !== oldVal) {
      var lDir = nextVal > oldVal ? 1 : -1;
      legacyMoves.push({ what: 'path:' + info.normPath, dir: lDir, text: info.normPath + (lDir > 0 ? '升' : '降') });
    }

    return {
      keys: [info.key],
      moves: legacyMoves,
      useWorldOps: false,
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
    if (lk.useWorldOps) {
      var wr = kit.applyHarnessEdit(input, lk.reason);
      if (!wr.ok) return { ok: false, reason: '落账没收，整笔没落：' + str(wr.reason) };
      if (!wr.changed) return { ok: true, changed: false, text: str(wr.text) || '没有改动。' };
      // 刷新本次新设/修改的精确路径与所属自定义账册的先看后写快照，避免后续再改同一路径或变更账册可见性时误触发重看
      if (how && how.ctx && how.ctx.seen) {
        if (wr.op !== 'remove') W.show(how.ctx, 'path:' + wr.normPath);
        if (lk.plan && lk.plan.parentPath) W.show(how.ctx, 'path:' + lk.plan.parentPath);
        if (wr.ledgerName) {
          var WO2 = worldOps();
          var ldPath = WO2 && typeof WO2.ledgerDataPath === 'function' ? WO2.ledgerDataPath(wr.ledgerName) : ('customLedgers.' + wr.ledgerName + '.data');
          W.show(how.ctx, 'ledger:' + wr.ledgerName);
          W.show(how.ctx, 'path:' + ldPath);
        }
      }
      var bStr = JSON.stringify(wr.before);
      var aStr = JSON.stringify(wr.after);
      if (bStr && bStr.length > 140) bStr = bStr.slice(0, 140) + '…';
      if (aStr && aStr.length > 140) aStr = aStr.slice(0, 140) + '…';
      kit.recordGap({
        source: 'anyPath',
        matter: how.matter.id,
        receipt: str(how.ctx && how.ctx.receiptId),
        round: how.ctx && how.ctx.round,
        goal: lk.reason,
        target: wr.normPath,
        workaround: wr.op + ' ' + wr.normPath + ': ' + bStr + ' -> ' + aStr,
        wantedTool: lk.wantedTool
      });
      var entryOut = { path: wr.normPath, op: wr.op, before: wr.before, after: wr.after, reason: lk.reason };
      if (wr.ledgerName) {
        entryOut.ledgerName = wr.ledgerName;
        entryOut.ledgerHidden = !!wr.ledgerHidden;
      }
      return {
        ok: true,
        changed: true,
        text: '已按路径落账「' + wr.normPath + '」（' + wr.op + '）：' + bStr + ' → ' + aStr + '（已记入缺口单）。',
        entry: entryOut
      };
    }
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
    description: '任意改（完整结构化编辑写口）：在现有专门写口无法覆盖时，支持对任意非禁区世界路径、实体新可选属性、自定义剧本数据、已登记裁判量（.value）及自定义账册（customLedgers.<名>.data）执行 set（设标量或纯JSON对象/数组，亦可在已有普通对象上新增可选键）、delta（数值增减）、merge（对象深合并）、push（数组追加）、remove（删对象键或按索引/唯一 match 删数组元素）。严禁直改聚合汇总量、核心财政原账、已有专门写口受控字段及元数据可见性，严禁夹带可执行代码。写前须先看现值，自动记入变动账与缺口单。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', description: '目标路径（如 customLedgers.漕运册.data、chars.c1.customNote、vars.裁判量·某量.value）。' },
        op: { type: 'string', enum: ['set', 'delta', 'merge', 'push', 'remove'], description: 'set 设值/新增可选键；delta 数值增减；merge 对象合并；push 数组追加；remove 删除键或数组条目。' },
        value: { type: ['number', 'string', 'boolean', 'object', 'array', 'null'], description: 'set / merge / push 时的纯 JSON 值（严禁夹带代码或下划线内部键）。' },
        delta: { type: 'number', description: 'op=delta 时的增减量（有限数）。' },
        match: { type: ['object', 'string', 'number', 'boolean'], description: 'op=remove 且 path 指向数组时，用于唯一匹配待删条目的条件（如 {"id":"row1"} 或 {"key":"name","value":"甲"} 或标量值）。' },
        reason: { type: 'string', description: '改写缘由（1 至 160 字）。' },
        wantedTool: { type: 'string', description: '建议将来补上的专门写口名称或领域（可省）。' },
        again: { type: 'string', description: '同件同向确属另一笔时的说明（疑似重复时填写）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['path', 'op', 'reason']
    },
    look: lookAnyPath,
    run: runAnyPath
  });

  // ─── 登记新量（registerMeasure）与显式公开/收回（setMeasureVisibility）（非旧 SC1 输出字段：census: false） ───
  // 公开凭据必须绑定「具体稳定编号 + 跨回合稳定案源身份（originId/originIds）或本轮本案正式回执」，
  // 绝不因跨回合案号 m1 复用或世界里存在无关公告/无关排期即串案放行。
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
    var mValPath = (worldOps() && typeof worldOps().formatPath === 'function')
      ? worldOps().formatPath(['vars', r.key, 'value'])
      : ('vars.' + r.key + '.value');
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
        '；路径 ' + mValPath + visNote + '，已记入缺口单）。',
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
        publicRef: { type: 'string', description: '公开凭据编号（可选，须绑定本案：如本案公开回执号 r3、evtLog:<稳定编号>、timeline:<id> 或本案令旨键 order:<cat>）。' },
        wantedTool: { type: 'string', description: '建议将来补上的专门字段或写口（可省）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['name', 'description', 'unit', 'min', 'max', 'value', 'reason']
    },
    look: lookRegisterMeasure,
    run: runRegisterMeasure
  });

  // ─── 显式变更自定义记量公开范围（setMeasureVisibility，非旧 SC1 输出字段：census: false） ───
  function lookSetMeasureVisibility(input, kit, how) {
    var M = Referee.Measures;
    if (!M || typeof M.get !== 'function' || typeof M.setVisibility !== 'function') {
      return stop('自定义记量可见性模块未装上（TM.Referee.Measures）');
    }
    var hit = M.get(kit.world(), input.name);
    if (!hit) return stop('未找到已登记的裁判自定义记量「' + str(input.name) + '」');
    var nextVis = str(input.visibility);
    if (nextVis !== 'public' && nextVis !== 'hidden') return stop('visibility 只能选 hidden 或 public');
    var reason = str(input.reason);
    if (!reason || reason.length > REASON_MAX) return stop('须写明变更公开范围的内部缘由（reason，1 至 ' + REASON_MAX + ' 字）');

    var curPublic = typeof M.isPublicVisible === 'function' ? M.isPublicVisible(hit.entry) : false;
    if (nextVis === 'hidden') {
      if (!curPublic && hit.entry.visibility === 'hidden') {
        return same('「' + hit.key + '」当前已是内部隐匿状态，无需重复收回。');
      }
      return {
        keys: ['measure:' + hit.key],
        spec: { name: hit.key, visibility: 'hidden' },
        reason: reason
      };
    }

    var pubDesc = str(input.publicDescription);
    if (!pubDesc || pubDesc.length > 120) {
      return stop('将记量设为公开时，须提供 1 至 120 字的玩家可知描述（publicDescription）');
    }
    var basis = resolveMeasurePublicBasis(kit.world(), how && how.matter, input.publicRef, how && how.book);
    if (!basis) {
      return stop('未能核验与当前案单（' + str(how && how.matter && how.matter.id) + '）直接绑定的有效公开凭据；请先在本案发布公开消息/公开排期或指明本案令旨/回执编号（publicRef）');
    }
    return {
      keys: ['measure:' + hit.key],
      spec: {
        name: hit.key,
        visibility: 'public',
        publicBasis: basis,
        publicDescription: pubDesc
      },
      reason: reason
    };
  }

  function runSetMeasureVisibility(input, kit, how) {
    var s = how.look.spec;
    var r = kit.setMeasureVisibility(s);
    if (!r.ok) return { ok: false, reason: r.reason };
    W.show(how.ctx, 'measure:' + r.key);
    return {
      ok: true,
      changed: true,
      text: r.after === 'public'
        ? ('已凭「' + s.publicBasis.label + '」将自定义记量「' + r.key + '」正式向玩家公开。')
        : ('已将自定义记量「' + r.key + '」收回为裁判内部隐匿掌握。'),
      entry: { key: r.key, before: r.before, after: r.after, publicBasis: r.entry.publicBasis || null, reason: how.look.reason }
    };
  }

  W.define({
    name: 'setMeasureVisibility',
    field: '',
    census: false,
    description: '变更自定义记量公开范围：显式将已登记的裁判量设为向玩家公开（public，须提供绑定当前案单的有效公开凭据与玩家可知描述）或收回为裁判内部隐匿（hidden）。改前须先看该量现值。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '已登记自定义记量名（可带或不带「裁判量·」前缀）。' },
        visibility: { type: 'string', enum: ['hidden', 'public'], description: '目标公开范围：public（公开）或 hidden（收回隐匿）。' },
        publicDescription: { type: 'string', description: 'visibility=public 时必填：玩家可知描述（1 至 120 字，不得夹带未公开内情）。' },
        publicRef: { type: 'string', description: 'visibility=public 时可选：与当前案单绑定的具体稳定公开凭据（如本案公开回执号 r3、evtLog:<稳定编号>、timeline:<id> 或 order:<cat>）。' },
        reason: { type: 'string', description: '内部变更缘由（1 至 160 字，仅记裁判账簿，不向玩家展示）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['name', 'visibility', 'reason']
    },
    look: lookSetMeasureVisibility,
    run: runSetMeasureVisibility
  });

  // ─── 新建结构化自定义账册（createLedger）与变更账册可见性（setLedgerVisibility）（census: false） ───
  function lookCreateLedger(input, kit, how) {
    var WO = worldOps();
    if (!WO || typeof WO.validateLedgerCreate !== 'function') {
      return stop('自定义账册模块未装上（TM.Referee.WorldOps）');
    }
    var owner = str(input.owner);
    if (owner && owner !== '全局' && owner !== '天下') {
      var fac = kit.find('fac', owner);
      if (fac && fac.it) owner = str(fac.it.name);
    }
    var matter = how && how.matter;
    var wantPublic = str(input.visibility) === 'public';
    var publicBasis = wantPublic ? resolveMeasurePublicBasis(kit.world(), matter, input.publicRef, how && how.book) : null;
    var sourceVisibility = (matter && matter.known === true && (!matter.hasHiddenSource || !!publicBasis)) ? 'public' : 'hidden';
    var checked = WO.validateLedgerCreate(kit.world(), global.P, Object.assign({}, input, {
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

  function runCreateLedger(input, kit, how) {
    var s = how.look.spec;
    var r = kit.createLedger(s);
    if (!r.ok) return { ok: false, reason: r.reason };
    // 新建完成后自动登记 ledger 与 .data 规范路径的先看后写，便于同轮或次轮直接用 anyPath 增删改查
    W.show(how.ctx, 'ledger:' + r.name);
    W.show(how.ctx, 'path:' + r.path);
    kit.recordGap({
      source: 'createLedger',
      matter: how.matter.id,
      receipt: str(how.ctx && how.ctx.receiptId),
      round: how.ctx && how.ctx.round,
      goal: s.reason,
      target: r.path,
      workaround: '新建结构化账册 ' + r.path + ' (' + s.kind + ')',
      wantedTool: how.look.wantedTool
    });
    var visNote = s.visibility === 'public'
      ? '；已凭「' + s.publicBasis.label + '」标记为玩家公开'
      : (how.look.downgradedFromPublic
        ? '；因案源非公开或缺少绑定公开凭据/玩家可知描述，已降级为裁判内部掌握'
        : '；仅裁判内部掌握');
    return {
      ok: true,
      changed: true,
      text: '已新建自定义结构化账册「' + r.name + '」（类型 ' + s.kind + '，归属 ' + s.owner + '；内容路径 ' + r.path + visNote + '），后续可直接用 anyPath 对 ' + r.path + ' 执行 set/delta/merge/push/remove。',
      entry: { ledger: r.name, kind: s.kind, owner: s.owner, path: r.path, visibility: s.visibility, description: s.description, reason: s.reason, initialData: s.visibility !== 'public' ? s.data : undefined }
    };
  }

  W.define({
    name: 'createLedger',
    field: '',
    census: false,
    description: '建新账册：当本局出现既有引擎尚未内置的新制度、新名录或新表册（如漕运轮修册、海贸船引录、暗桩名册、书院考课榜）时，在 GM.customLedgers 下建立一个持久化结构化账册（array 名录或 object 键值表）。禁止与核心世界账本撞名；缺省 hidden 仅裁判内部掌握，公开须提供绑定本案的有效 publicRef 与玩家可知描述。建后立即可经 explore_world / inspect_path / search_world 查阅并经 anyPath 对 customLedgers.<名>.data 执行完整增删改合并。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '账册名（1 至 32 字，不可含点号、括号、引号、斜杠或下划线开头，不可与核心账本撞名）。' },
        kind: { type: 'string', enum: ['array', 'object'], description: '结构类型：array（条目名录列表）或 object（键值配置/台账）。' },
        description: { type: 'string', description: '裁判内部说明：该账册记录什么制度与事实（1 至 200 字，不直接向玩家展示）。' },
        data: { type: ['array', 'object'], description: '可选初始数据（须匹配 kind，纯 JSON 且不含代码或下划线内部键）。' },
        owner: { type: 'string', description: '归属势力（编号或全名）或「全局」，缺省为「全局」。' },
        reason: { type: 'string', description: '建册缘由（1 至 200 字，仅入缺口单）。' },
        visibility: { type: 'string', enum: ['hidden', 'public'], description: '玩家可见性（默认 hidden；公开须通过公开凭据核验并提供 publicDescription）。' },
        publicDescription: { type: 'string', description: '玩家可知描述（visibility=public 时必填，1 至 160 字，不得夹带未公开内情）。' },
        publicRef: { type: 'string', description: '公开凭据编号（可选，须绑定本案：如 r3、evtLog:<编号>、timeline:<id> 或 order:<cat>）。' },
        wantedTool: { type: 'string', description: '建议将来补上的专门子系统名（可省）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['name', 'kind', 'description', 'reason']
    },
    look: lookCreateLedger,
    run: runCreateLedger
  });

  function lookSetLedgerVisibility(input, kit, how) {
    var WO = worldOps();
    if (!WO || typeof WO.getLedger !== 'function' || typeof WO.setLedgerVisibility !== 'function') {
      return stop('自定义账册可见性模块未装上（TM.Referee.WorldOps）');
    }
    var hit = WO.getLedger(kit.world(), input.name);
    if (!hit) return stop('未找到自定义账册「' + str(input.name) + '」');
    var nextVis = str(input.visibility);
    if (nextVis !== 'public' && nextVis !== 'hidden') return stop('visibility 只能选 hidden 或 public');
    var reason = str(input.reason);
    if (!reason || reason.length > REASON_MAX) return stop('须写明变更公开范围的内部缘由（reason，1 至 ' + REASON_MAX + ' 字）');
    var curPublic = WO.isLedgerPublicVisible(hit.entry);
    if (nextVis === 'hidden') {
      if (!curPublic && hit.entry.visibility === 'hidden') {
        return same('自定义账册「' + hit.name + '」当前已是内部隐匿状态，无需重复收回。');
      }
      return { keys: ['ledger:' + hit.name], spec: { name: hit.name, visibility: 'hidden' }, reason: reason };
    }
    var pubDesc = str(input.publicDescription);
    if (!pubDesc || pubDesc.length > 160) {
      return stop('将自定义账册设为公开时，须提供 1 至 160 字的玩家可知描述（publicDescription）');
    }
    var basis = resolveMeasurePublicBasis(kit.world(), how && how.matter, input.publicRef, how && how.book);
    if (!basis) {
      return stop('未能核验与当前案单（' + str(how && how.matter && how.matter.id) + '）直接绑定的有效公开凭据；请先在本案发布公开消息/公开排期或指明本案令旨/回执编号（publicRef）');
    }
    return {
      keys: ['ledger:' + hit.name],
      spec: { name: hit.name, visibility: 'public', publicBasis: basis, publicDescription: pubDesc },
      reason: reason
    };
  }

  function runSetLedgerVisibility(input, kit, how) {
    var s = how.look.spec;
    var r = kit.setLedgerVisibility(s);
    if (!r.ok) return { ok: false, reason: r.reason };
    W.show(how.ctx, 'ledger:' + r.name);
    return {
      ok: true,
      changed: true,
      text: r.after === 'public'
        ? ('已凭「' + s.publicBasis.label + '」将自定义账册「' + r.name + '」正式设为公开。')
        : ('已将自定义账册「' + r.name + '」收回为裁判内部隐匿掌握。'),
      entry: { ledger: r.name, before: r.before, after: r.after, publicBasis: r.entry.publicBasis || null, reason: how.look.reason }
    };
  }

  W.define({
    name: 'setLedgerVisibility',
    field: '',
    census: false,
    description: '变更自定义账册公开范围：显式将 GM.customLedgers 中的账册设为公开（须提供绑定本案的有效公开凭据与玩家可知描述）或收回为裁判内部隐匿。改前须先看该账册现值。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '自定义账册名。' },
        visibility: { type: 'string', enum: ['hidden', 'public'], description: '目标公开范围：public 或 hidden。' },
        publicDescription: { type: 'string', description: 'visibility=public 时必填：玩家可知描述（1 至 160 字，不得夹带未公开内情）。' },
        publicRef: { type: 'string', description: 'visibility=public 时可选：与本案绑定的公开凭据（r3、evtLog:<编号>、timeline:<id>、order:<cat>）。' },
        reason: { type: 'string', description: '内部变更缘由（1 至 160 字）。' },
        matter: { type: 'string', description: '归入的案单件号，可省。' }
      },
      required: ['name', 'visibility', 'reason']
    },
    look: lookSetLedgerVisibility,
    run: runSetLedgerVisibility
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
