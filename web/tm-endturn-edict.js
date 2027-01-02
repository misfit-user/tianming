// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-endturn-edict.js — 诏令：官制树点任的连带、点选的立策、执行管线
//
// 诏令写的是什么意思，程序不认：裁判模式由裁判读原文，传统和 Agent 两种模式由模型给结构化字段。
// 这里只办三样有编号、有结构的事：按钮已授的官补推演前后的连带；颁诏时点选的立策入册；
// 把各司现任是谁摆给模型看。原来照字眼拆诏令的那一整套（任免、赐死、犒赏、建军、补饷、赦免、行止、
// 改革、加派、外交、国策）12-31 删了，见规划稿第〇章。
//
// 加载顺序：必须在 tm-endturn.js 之前（index.html 顺序已调整）
// ============================================================

/** 本回合在官制树上点的任命，按原编号取。写进政令栏的那整句还在才算数（玩家可以自己删掉） */
function officePickerAppointments(political) {
  if (!political || !Array.isArray(GM._edictTracker)) return [];
  return GM._edictTracker.filter(function(t) {
    var a = t && t._offTreeAppoint && t._appointmentAction;
    return a && t.turn === GM.turn && t.id && t.content && a.character && a.dept && a.position && political.indexOf(t.content) >= 0;
  }).map(function(t) {
    var a = t._appointmentAction;
    return { source: 'office-tree', edictId: t.id, character: a.character, characterId: a.characterId,
      dept: a.dept, departmentId: a.departmentId, position: a.position, positionId: a.positionId, concurrent: a.mode === 'concurrent' };
  });
}

function _edictCloneState(value) {
  if (value == null || typeof value !== 'object') return value;
  // GM/P 事务回滚快照：剔掉运行期不可序列化字段再 clone——
  // _postTurnJobs/_postTurnDetachedJobs/_turnAiResults 内含 Promise·structuredClone 抛后
  // JSON.stringify 回退会遇 Promise→{}→…→循环引用 TypeError(报 _postTurnJobs.pending.N.*.gmRef)。
  // 参考 tm-endturn-core.js _tmCaptureEndTurnObject 对同名键的处理。
  if (value === (typeof GM !== 'undefined' ? GM : null) || value === (typeof P !== 'undefined' ? P : null)) {
    var _stripped = {};
    try {
      Object.keys(value).forEach(function(k) {
        if (k === '_postTurnJobs' || k === '_postTurnDetachedJobs' || k === '_turnAiResults') return;
        _stripped[k] = value[k];
      });
    } catch (_sE) { _stripped = value; }
    if (typeof deepClone === 'function') return deepClone(_stripped);
    return JSON.parse(JSON.stringify(_stripped));
  }
  if (typeof deepClone === 'function') return deepClone(value);
  return JSON.parse(JSON.stringify(value));
}

function _edictRestoreState(target, snapshot) {
  if (Array.isArray(target) && Array.isArray(snapshot)) {
    while (target.length > snapshot.length) target.pop();
    for (var i = 0; i < snapshot.length; i++) {
      var srcItem = snapshot[i], dstItem = target[i];
      if (srcItem && dstItem && typeof srcItem === 'object' && typeof dstItem === 'object'
          && Array.isArray(srcItem) === Array.isArray(dstItem)) {
        _edictRestoreState(dstItem, srcItem);
      } else {
        target[i] = _edictCloneState(srcItem);
      }
    }
    return target;
  }
  var preserveRuntime = target === (typeof GM !== 'undefined' ? GM : null) || target === (typeof P !== 'undefined' ? P : null);
  Object.keys(target || {}).forEach(function(key) {
    if (preserveRuntime && (key === '_postTurnJobs' || key === '_postTurnDetachedJobs' || key === '_turnAiResults')) return;
    if (!Object.prototype.hasOwnProperty.call(snapshot || {}, key)) delete target[key];
  });
  Object.keys(snapshot || {}).forEach(function(key) {
    var src = snapshot[key], dst = target[key];
    if (src && dst && typeof src === 'object' && typeof dst === 'object'
        && Array.isArray(src) === Array.isArray(dst)) {
      _edictRestoreState(dst, src);
    } else {
      target[key] = _edictCloneState(src);
    }
  });
  return target;
}

/** 官制树点的任命已当场授官；这里按原编号补它的连带：得官的人感念，军职带上那一军的主帅。中途出错整笔退回 */
function applyEdictActions(actions) {
  var picker = ((actions && actions.appointments) || []).filter(function(a) { return a && a.source === 'office-tree'; });
  if (!picker.length || typeof _offPlayerAppointmentPlan !== 'function') return { ok: true, applied: false };
  var txn = { gmRef: GM, pRef: P, gm: _edictCloneState(GM), p: _edictCloneState(P) };
  try {
    var plan = _offPlayerAppointmentPlan(GM);
    var effects = plan ? plan.postEdict(picker, function(kind, ref, reason) {
      var ai = typeof TM !== 'undefined' && TM.Endturn && TM.Endturn.AI;
      if (ai && ai.apply && ai.apply.recordUnappliedChange) ai.apply.recordUnappliedChange({ kind: kind, ref: ref, reason: reason }, 'edict');
      if (typeof addEB === 'function') addEB('人事待核', reason);
    }) : [];
    var army = typeof TM !== 'undefined' && TM.AIChange && TM.AIChange.Army;
    effects.forEach(function(a) {
      var ch = a && a.character ? findCharByName(a.character) : null;
      if (ch && typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(ch, 3, '奉诏委以重任·君恩', { source: 'edict-appointment-loyalty', oncePerTurn: true });
      if (ch && a.position && army && typeof army.bindCommanderFromAppointment === 'function') army.bindCommanderFromAppointment(a.character, a.position, { source: 'edict.appoint_commander' });
    });
    return { ok: true, applied: effects.length > 0 };
  } catch (error) {
    _edictRestoreState(txn.gmRef, txn.gm);
    _edictRestoreState(txn.pRef, txn.p);
    try { if (typeof window !== 'undefined' && window.TM && TM.errors && typeof TM.errors.capture === 'function') TM.errors.capture(error, 'applyEdictActions.atomic'); } catch (_) {}
    throw error;
  }
}

/** 点选的立策入册，供模型看 */
function applyCustomPolicies(policies) {
  if (!policies || policies.length === 0) return;
  if (!GM.customPolicies) GM.customPolicies = [];
  policies.forEach(function(p) {
    // 去重（同名国策不重复添加）
    var exists = GM.customPolicies.some(function(ep) { return ep.name === p.name; });
    if (!exists) {
      GM.customPolicies.push(p);
      addEB('国策', '颁布国策：' + p.name + '（' + p.category + '）');
      if (typeof recordPlayerDecision === 'function') recordPlayerDecision('policy', '立' + p.name + '为国策');
      _dbg('[Policy] 新国策:', p.name, p.category);
    }
  });
  // 上限30条
  if (GM.customPolicies.length > 30) GM.customPolicies = GM.customPolicies.slice(-30);
}

/** 获取国策上下文（供 AI prompt） */
function getCustomPolicyContext() {
  if (!GM.customPolicies || GM.customPolicies.length === 0) return '';
  var ctx = '【当前国策】\n';
  var byCat = {};
  GM.customPolicies.forEach(function(p) {
    if (!byCat[p.category]) byCat[p.category] = [];
    byCat[p.category].push(p.name);
  });
  var catNames = { military: '军事', agriculture: '农政', fiscal: '财政', governance: '政务', diplomacy: '外交', general: '其他' };
  Object.keys(byCat).forEach(function(cat) {
    ctx += '  ' + (catNames[cat] || cat) + '：' + byCat[cat].join('、') + '\n';
  });
  ctx += '  ※ 以上为已颁布的长期国策，请在推演中持续体现其影响。\n';
  return ctx;
}

/** 执行管线：剧本写的几道关口，各由哪个衙门、现任是谁、能力和忠诚。只摆给模型看，不算折扣 */
function computeExecutionPipeline(edictCategory) {
  var mc = (typeof P !== 'undefined' && P.mechanicsConfig) ? P.mechanicsConfig : {};
  var pipeline = mc.executionPipeline;
  if (!pipeline || !pipeline.length) return { stages: [], summary: '' };
  var stages = [];

  for (var i = 0; i < pipeline.length; i++) {
    var stage = pipeline[i];
    var officerName = '';
    var ability = 0, loyalty = 0;
    var note = '';

    // 确定functionKey——如果为null，根据诏令类别动态匹配
    var fKey = stage.functionKey;
    if (!fKey && edictCategory) {
      var catMap = { '政令': 'central_admin', '军令': 'military', '外交': 'diplomacy', '经济': 'finance' };
      fKey = (stage.functionKeyByCategory || catMap)[edictCategory] || null;
    }

    // 查找对口官员——仅收集信息，不计算通过率
    if (fKey && typeof findOfficeByFunction === 'function') {
      var officer = findOfficeByFunction(fKey);
      if (officer && officer.holder) {
        var ch = (typeof findCharByName === 'function') ? findCharByName(officer.holder) : null;
        if (ch) {
          officerName = ch.name;
          var skill = fKey === 'military' || (!stage.functionKey && edictCategory === '军令') ? 'military' : 'administration';
          ability = ch[skill] != null ? Number(ch[skill]) : (ch.ability != null ? Number(ch.ability) : (ch.intelligence != null ? Number(ch.intelligence) : 50));
          if (!isFinite(ability)) ability = 50;
          loyalty = ch.loyalty != null && isFinite(Number(ch.loyalty)) ? Number(ch.loyalty) : 50;
        }
      } else {
        note = '空缺';
      }
    }

    stages.push({
      name: stage.name,
      officer: officerName,
      ability: ability,
      loyalty: loyalty,
      note: note
    });
  }

  // 生成摘要字符串——纯信息，供AI判断
  var summary = stages.map(function(s) {
    var desc = s.name + '(';
    if (s.officer) desc += s.officer + ' 能力' + s.ability + ' 忠诚' + s.loyalty;
    else if (s.note) desc += s.note;
    else desc += '未配置';
    desc += ')';
    return desc;
  }).join('→');

  return { stages: stages, summary: summary };
}

/** 令谕记进玩家自己的见闻，执行管线写进给模型看的那一段 */
function processEdictEffects(allEdictText, edictCategory) {
  if (!allEdictText || !allEdictText.trim()) return { summary: '', executionSummary: '' };
  if (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.recordActionMemory === 'function') {
    TM.Player.recordActionMemory(GM, { type: 'edict', emotion: '平', importance: 6,
      event: '颁行令谕' + (edictCategory ? '（' + edictCategory + '）' : '') + '：' + allEdictText.trim().slice(0, 100) });
  }
  GM._edictExecutionReport = computeExecutionPipeline(edictCategory).summary;
  return { summary: '', executionSummary: GM._edictExecutionReport };
}
