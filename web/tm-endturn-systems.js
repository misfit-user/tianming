// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-endturn-systems.js — endTurn §E 系统更新调度器
//
// R95 从 tm-endturn.js 抽出·原 L12887-13259 (373 行)
// 1 函数：_endTurn_updateSystems(timeRatio, zhengwen)
//
// 作用：Step 3 机械层结算 + SubTickRunner 分层调度 + NPC 行为推演
//      依次调用：BattleEngine / SubTickRunner / executeNpcBehaviors /
//               NpcEngine / FiscalCascade / CharEconomyEngine /
//               HujiEngine / EnvCapacityEngine / advanceKejuByDays /
//               AuthorityEngines / CorruptionEngine / GuokuEngine
//
// 外部调用：0 (仅 tm-endturn.js _endTurnCore 内调用)
// 依赖外部：大量引擎/工具 均 window 全局
//
// 加载顺序：必须在 tm-endturn.js 之前
// ============================================================

/** Step 3: 系统更新 — 动态数据更新 + NPC + ChangeQueue 结算 */
async function _endTurn_updateSystems(timeRatio, zhengwen, opts) {
  var _clockMonthly = !!(opts && opts.clockMonthly);
  var monthlyPaint = _clockMonthly && opts.monthlyCheckpoint;
  var monthlyAssertWorld = _clockMonthly && opts.monthlyAssertWorld;
  var showLoading = (opts && opts.silent) ? function() {} : function(msg, pct) {
    if (typeof globalThis !== 'undefined' && typeof globalThis.showLoading === 'function') globalThis.showLoading(msg, pct);
  };
  var _systemsWholeStart = Date.now();
  var _systemsStageTimings = [];
  function _markSystemStage(id, label, startedAt, extra) {
    var ms = Math.max(0, Date.now() - (startedAt || Date.now()));
    var entry = Object.assign({ id: id, label: label, ms: ms }, extra || {});
    _systemsStageTimings.push(entry);
    try {
      if (window.TM && TM.Endturn && TM.Endturn.Timing && typeof TM.Endturn.Timing.mark === 'function') {
        TM.Endturn.Timing.mark(null, 'systems_stage', entry);
      }
    } catch(_) {}
    if (ms > 1500) {
      try { console.warn('[endTurn systems] slow stage:', label, ms + 'ms', extra || ''); } catch(_) {}
    }
    return entry;
  }

  // 3.0 机械层先行结算（战斗/围城/行军等确定性系统，在AI叙事之后、系统更新之前）
  if (typeof BattleEngine !== 'undefined' && BattleEngine._getConfig().enabled) {
    try { await Promise.resolve(BattleEngine.resolveAllBattles()); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'BattleEngine] 结算失败:') : console.error('[BattleEngine] 结算失败:', e); throw e; }
  }
  if (monthlyAssertWorld) monthlyAssertWorld();
  // 旧引擎本阶段新产的会战也须在推进回合/财政结算前裁决；SC18已清空时为空操作。
  if (window.TMBattleTurn && window.TMBattleTurn.runPending) await window.TMBattleTurn.runPending(GM);
  if (monthlyAssertWorld) monthlyAssertWorld();
  if (window.GuokuEngine && window.GuokuEngine.syncBattleCasualtyBonus) window.GuokuEngine.syncBattleCasualtyBonus(GM);
  // 3.0 续 胜仗主将记功（民2d-1 续，同志 11-15）：本回合打赢那一方领兵的主将记名望、贤能（tm-battle-contract.js honorBattleVictors）。判错只记、不拦过回合。
  try { if (window.MilitarySystems && MilitarySystems.honorBattleVictors) MilitarySystems.honorBattleVictors(GM); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'battle] 胜仗记功失败:') : console.error('[battle] 胜仗记功失败:', e); }

  // 3. 通过子回合调度器执行分层结算（daily→monthly→perturn）
  showLoading("更新数据",92);
  var monthRatio = (_clockMonthly && opts.days > 0)
    ? (opts.days / 30)
    : ((typeof _getDaysPerTurn === 'function')
      ? _getDaysPerTurn() / 30
      : ((typeof timeRatio === 'number' && isFinite(timeRatio) && timeRatio > 0) ? timeRatio * 12 : 1));
  var _tmTimeInterval = null;
  if (window.TM && TM.SimTime) _tmTimeInterval = _clockMonthly ? TM.SimTime.prepareMonthly(GM, opts.days || 30) : TM.SimTime.prepare(GM);
  var pipelineCtx = { timeRatio: timeRatio, turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio };
  if (_clockMonthly && opts.days > 0) pipelineCtx.days = opts.days;
  var _currencyFullTicked = false;
  var _restoredSkipSteps = [];
  if (opts && opts.skipSteps && typeof SettlementPipeline !== 'undefined' && typeof SettlementPipeline.list === 'function' && typeof SettlementPipeline.setEnabled === 'function') {
    var _spList = SettlementPipeline.list();
    for (var _si = 0; _si < _spList.length; _si++) {
      var _st = _spList[_si];
      if (opts.skipSteps[_st.id] && _st.enabled) {
        SettlementPipeline.setEnabled(_st.id, false);
        _restoredSkipSteps.push(_st.id);
      }
    }
  }
  try {
    await Promise.resolve(SubTickRunner.run(pipelineCtx));
  } finally {
    for (var _ri = 0; _ri < _restoredSkipSteps.length; _ri++) {
      SettlementPipeline.setEnabled(_restoredSkipSteps[_ri], true);
    }
  }

  if (monthlyPaint) { await monthlyPaint('核对编年'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 3.5 NPC 行为推演:旧 NPC 决策驱动 IIFE 已切除(2026-06-16 死簇切除)·此处孤儿调用一并删除。
  //   ⚠ 之前残留该孤儿调用·而 P.npcEngine.enabled 默认 true → 每回合抛 ReferenceError(引擎未定义)被 try/catch 吞作"NPC行为推演失败"。
  //   NPC 行为现由势力 NPC 系统(faction-npc decideFor 等)承载·不再走此引擎。

  // 5. 编年处理
  processBiannian();

  // 6. 推进回合
  GM.turn++;
  if (window.TM && TM.SimTime && _tmTimeInterval) TM.SimTime.commit(GM, _tmTimeInterval);
  // 同步旧子系统读取的年月日镜像；不得另算第二套时钟。
  try { if (typeof _tmSyncGMCalendar === 'function') _tmSyncGMCalendar(GM, GM.turn); }
  catch (_calendarSyncE) { try { console.warn('[endTurn] calendar sync failed:', _calendarSyncE); } catch (_) {} throw _calendarSyncE; }
  if (GM._reliefPilot && GM._reliefPilot.enabled) {
    if (!TM.ReliefGovernance) await TM.Features.ensureRecoverable('reliefGovernance');
    if (monthlyAssertWorld) monthlyAssertWorld();
    var reliefClock = TM.ReliefGovernance.tick(GM, { days: monthRatio * 30, turn: GM.turn });
    if (!reliefClock.ok) throw new Error(reliefClock.reason || reliefClock.code);
  }

  if (monthlyPaint) { await monthlyPaint('核对户籍'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.01 腐败引擎回合演化（九源累积/衰减/真实感知更新/后果传导/揭发概率）
  try {
    if (typeof CorruptionEngine !== 'undefined') {
      CorruptionEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CorruptionEngine.tick 失败:') : console.error('[endTurn] CorruptionEngine.tick 失败:', e); throw e; }

  // 6.012 人力试点种子（A5 时序修）：须先于下方 6.015 huji 早跑——否则首个激活回合 huji 对「尚未种子」的试点地域照产逃亡/役负满意度=与 Renli 双产双扣。
  //   ensurePilotSeeds 幂等（已种子跳过·保运行时累积）·无 GM/剧本 renliPilot 配置则零行为（未激活态 inert）。种子持久故只首回合关键·此处保证 huji 看到已种子→让出。
  try { if (typeof TM !== 'undefined' && TM.Renli && typeof TM.Renli.ensurePilotSeeds === 'function') TM.Renli.ensurePilotSeeds(GM); } catch(_psSeedE) { throw _psSeedE; }

  // 6.015 户口前移（方案联动总表推荐：腐败→户口→帑廪→内帑→民心→皇权→皇威）
  try {
    if (typeof HujiEngine !== 'undefined') {
      HujiEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio, strict: true });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HujiEngine(early) 失败:') : console.error('[endTurn] HujiEngine(early) 失败:', e); throw e; }
  try {
    if (typeof HujiDeepFill !== 'undefined') {
      HujiDeepFill.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio, strict: true });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HujiDeepFill(early) 失败:') : console.error('[endTurn] HujiDeepFill(early) 失败:', e); throw e; }
  // 标记已早跑，后文跳过
  try {
    if (typeof TM !== 'undefined' && TM.HujiGovernanceLoop && typeof TM.HujiGovernanceLoop.tick === 'function') {
      TM.HujiGovernanceLoop.tick(GM, {
        source: 'endturn-huji-governance',
        turn: GM.turn,
        monthRatio: monthRatio
      });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HujiGovernanceLoop failed:') : console.error('[endTurn] HujiGovernanceLoop failed:', e); throw e; }
  try {
    if (typeof TM !== 'undefined' && TM.HujiRuntimeBridge && typeof TM.HujiRuntimeBridge.maintain === 'function') {
      TM.HujiRuntimeBridge.maintain(GM, {
        source: 'endturn-huji-runtime-bridge',
        turn: GM.turn,
        monthRatio: monthRatio
      });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HujiRuntimeBridge failed:') : console.error('[endTurn] HujiRuntimeBridge failed:', e); throw e; }
  GM._hujiEarlyTicked = true;

  if (monthlyPaint) { await monthlyPaint('核计收支'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.02 帑廪引擎回合结算（八源+八支+月度流水+年末决算）
  try {
    if (typeof GuokuEngine !== 'undefined') {
      GuokuEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] GuokuEngine.tick 失败:') : console.error('[endTurn] GuokuEngine.tick 失败:', e); throw e; }

  // 6.02b 天灾生命周期·到期灾害出队(治"activeDisasters 永不消除→国库永久失血"·已赈者更快平息)
  try {
    if (typeof GuokuEngine !== 'undefined' && typeof GuokuEngine.tickDisasters === 'function') {
      GuokuEngine.tickDisasters();
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] tickDisasters 失败:') : console.error('[endTurn] tickDisasters 失败:', e); throw e; }

  // 6.03 内帑引擎回合结算（6 源+5 支+月度+年末+危机检查）
  try {
    if (typeof TM !== 'undefined' && TM.HujiRuntimeBridge && typeof TM.HujiRuntimeBridge.enforceAfterFiscalTick === 'function') {
      TM.HujiRuntimeBridge.enforceAfterFiscalTick(GM, {
        source: 'endturn-huji-post-fiscal',
        turn: GM.turn,
        monthRatio: monthRatio
      });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HujiRuntimeBridge post-fiscal failed:') : console.error('[endTurn] HujiRuntimeBridge post-fiscal failed:', e); throw e; }
  try {
    if (typeof NeitangEngine !== 'undefined') {
      NeitangEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] NeitangEngine.tick 失败:') : console.error('[endTurn] NeitangEngine.tick 失败:', e); throw e; }

  // 6.04 角色经济回合结算（6 资源 × 全角色）
  try {
    // 功名重标定迁移(幂等)：开局/读档/新 spawn 角色按品级+八维能力 derive 拨发功名·已迁移者跳过保留累积。
    if (typeof window !== 'undefined' && window.TMPromotion && typeof TMPromotion.migrateAllMerit === 'function') TMPromotion.migrateAllMerit();
    if (typeof CharEconEngine !== 'undefined') {
      CharEconEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CharEconEngine.tick 失败:') : console.error('[endTurn] CharEconEngine.tick 失败:', e); throw e; }

  // 6.045 功名自动升迁(自动区·正四品及下·功名结算后)。政治区(从三品及上)不自动·归玩家诏令/廷推/AI。
  try {
    if (typeof window !== 'undefined' && window.TMPromotion && typeof TMPromotion.runAutoPromotion === 'function') {
      var _proRes = TMPromotion.runAutoPromotion(GM, monthRatio);
      if (_proRes && typeof addEB === 'function') {
        (_proRes.promoted || []).forEach(function(_p){ try { addEB('铨选', _p.name + ' 累功晋阶 ' + TMPromotion.rankNameOf(_p.to)); } catch(_e1){} });
        (_proRes.demoted || []).forEach(function(_d){ try { addEB('铨选', _d.name + ' 功微降叙 ' + TMPromotion.rankNameOf(_d.to)); } catch(_e2){} });
      }
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 功名自动升迁失败:') : console.error('[endTurn] 功名自动升迁:', e); throw e; }

  // 6.05 经济联动（层层剥夺/区域财政/俸禄流/贪腐流/下拨/民心反馈）
  try {
    if (typeof EconomyLinkage !== 'undefined') {
      EconomyLinkage.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EconomyLinkage.tick 失败:') : console.error('[endTurn] EconomyLinkage.tick 失败:', e); throw e; }

  // 6.055 货币系统（铸币/纸币生命周期/市场/海外银流/钱荒钱贱）
  try {
    if (typeof CurrencyEngine !== 'undefined' && typeof CurrencyEngine.tick === 'function') {
      CurrencyEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
      _currencyFullTicked = true;
      try { GM._lastCurrencyFullTickTurn = GM.turn; } catch(_) {}
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CurrencyEngine.tick 失败:') : console.error('[endTurn] CurrencyEngine.tick 失败:', e); throw e; }

  // 6.056 央地财政（合规率/地方 AI 决策/14 支出效果/监察/自立藩镇）
  try {
    if (typeof CentralLocalEngine !== 'undefined') {
      CentralLocalEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CentralLocalEngine.tick 失败:') : console.error('[endTurn] CentralLocalEngine.tick 失败:', e); throw e; }

  // 6.057 经济补完（封建财政/土地兼并/借贷/虚报差额/地域接受度/套利）
  try {
    if (typeof EconomyGapFill !== 'undefined') {
      EconomyGapFill.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EconomyGapFill.tick 失败:') : console.error('[endTurn] EconomyGapFill.tick 失败:', e); throw e; }

  // 6.07 户口系统（已在 6.015 早跑，跳过）
  if (!GM._hujiEarlyTicked) try {
    if (typeof HujiEngine !== 'undefined') {
      HujiEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio, strict: true });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HujiEngine.tick 失败:') : console.error('[endTurn] HujiEngine.tick 失败:', e); throw e; }

  if (monthlyPaint) { await monthlyPaint('核查地方情势'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.08 环境承载力（五维/疤痕/过载/危机/技术/政策）
  try {
    if (typeof EnvCapacityEngine !== 'undefined') {
      EnvCapacityEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio, strict: true });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EnvCapacityEngine.tick 失败:') : console.error('[endTurn] EnvCapacityEngine.tick 失败:', e); throw e; }

  // 6.09 诏令/奏疏/抗疏（二阶段流程、待朱批清理）
  try {
    if (typeof EdictParser !== 'undefined') {
      EdictParser.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EdictParser.tick 失败:') : console.error('[endTurn] EdictParser.tick 失败:', e); throw e; }

  // 6.10 户口深化（已在 6.015 早跑，跳过）
  if (!GM._hujiEarlyTicked) try {
    if (typeof HujiDeepFill !== 'undefined') {
      HujiDeepFill.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio, strict: true });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HujiDeepFill.tick 失败:') : console.error('[endTurn] HujiDeepFill.tick 失败:', e); throw e; }
  // 清 early 标记，下回合重新走
  GM._hujiEarlyTicked = false;

  // 6.11 诏令补完（11 类反向触发 + 自动路由）
  try {
    if (typeof EdictComplete !== 'undefined') {
      EdictComplete.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EdictComplete.tick 失败:') : console.error('[endTurn] EdictComplete.tick 失败:', e); throw e; }

  // 6.12 环境恢复政策 + §9 联动
  try {
    if (typeof EnvRecoveryFill !== 'undefined') {
      EnvRecoveryFill.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EnvRecoveryFill.tick 失败:') : console.error('[endTurn] EnvRecoveryFill.tick 失败:', e); throw e; }

  if (monthlyPaint) { await monthlyPaint('汇集民情'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.13 皇威/皇权/民心 tick + 42 项变量联动
  try {
    if (typeof AuthorityEngines !== 'undefined') {
      AuthorityEngines.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] AuthorityEngines.tick 失败:') : console.error('[endTurn] AuthorityEngines.tick 失败:', e); throw e; }

  // 6.14 权力系统补完（权臣/民变5级/暴君症状/失威危机/天象/联动全）
  try {
    if (typeof AuthorityComplete !== 'undefined') {
      AuthorityComplete.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] AuthorityComplete.tick 失败:') : console.error('[endTurn] AuthorityComplete.tick 失败:', e); throw e; }

  // 6.145 民变立案与起事判定（民变重做·民1、民2a，11-14）：州民心跌破 35 立「苗头」案，按饥荒、赋役、流民、邻州四样实账与地方官
  //   算本回合起事的机会（GM.revoltCases）；掷中即起一股真民变（tm-revolt-rising.js：首领是真人，人数从本州逃户里拨）。
  //   读的是上面这回合更新过的民心、户口。判错不拦过回合：只记错误。
  try {
    if (window.TM && TM.RevoltCases) TM.RevoltCases.tick(GM, { turn: GM.turn, monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] RevoltCases.tick 失败:') : console.error('[endTurn] RevoltCases.tick 失败:', e); }

  // 6.1455 民变的军与账（民变重做·民2d-1，11-15 收口）：民变案落地的每股在军册有一支军；与官军怎么打、剿平受抚由推演判
  //   （战果写口、revolt_suppress / revolt_amnesty），这里对账——军里少的人记死、记逃散；军打没了、溃散了这股了结；
  //   了结了的善后，「从乱」对账（tm-revolt-band.js）。在游击连带之前：这回合了结的，同一回合撤「盘踞」、驿路复通。
  //   出错不拦过回合：只记错误。
  try {
    if (window.TM && TM.RevoltBand) TM.RevoltBand.tick(GM, { turn: GM.turn, monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] RevoltBand.tick 失败:') : console.error('[endTurn] RevoltBand.tick 失败:', e); }

  // 6.1456 京师陷落（民变重做·成势，11-18）：京城所在的地块归了朝廷以外的势力（谁攻下的都一样），走破京裁决——
  //   定命三择其一交 AI 演，死亡只走玩家之死裁决器（tm-capital-fall.js）。在民变成势之后：这回合成了势力、打下京城的也算。
  //   出错不拦过回合：只记错误。
  try {
    if (window.TM && TM.CapitalFall) TM.CapitalFall.check(GM);
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CapitalFall.check 失败:') : console.error('[endTurn] CapitalFall.check 失败:', e); }

  // 6.146 民变游击的连带（民变重做·民2c，11-14）：民变案落地的民变在它那一州盘踞——地块状态「某股盘踞」（本州征收打折）、
  //   驿路阻断、户口逃散、本州民心（tm-revolt-guerrilla.js）。邻州民心照旧走「民变不宁」。出错不拦过回合：只记错误。
  try {
    if (window.TM && TM.RevoltGuerrilla) TM.RevoltGuerrilla.tick(GM, { turn: GM.turn, monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] RevoltGuerrilla.tick 失败:') : console.error('[endTurn] RevoltGuerrilla.tick 失败:', e); }

  if (monthlyPaint) { await monthlyPaint('核录人物'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.15 历史补完（年龄金字塔精细化+疫病战亡字段维护）
  try {
    if (typeof HistoricalPresets !== 'undefined') {
      HistoricalPresets.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio, strict: true });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] HistoricalPresets.tick 失败:') : console.error('[endTurn] HistoricalPresets.tick 失败:', e); throw e; }

  // 6.155 全局持续规则演进（国是·风气：扎根度随在位/同类增长，遭阻力承压，suppressed 即名存实亡）
  try {
    if (typeof GlobalRulesEngine !== 'undefined' && GlobalRulesEngine.tick) GlobalRulesEngine.tick();
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] GlobalRulesEngine.tick 失败:') : console.error('[endTurn] GlobalRulesEngine.tick 失败:', e); throw e; }

  // 6.156 典章·祖制建构轴（国策先演进→典章再看哪条熬过考验著为成宪·Wave5 slice-1）
  try {
    if (window.TM && TM.Dianzhang && TM.Dianzhang.tick) TM.Dianzhang.tick(GM);
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] Dianzhang.tick 失败:') : console.error('[endTurn] Dianzhang.tick 失败:', e); throw e; }

  // 6.16 C/D/B/A/E 阶段补丁 tick
  try {
    if (typeof PhaseC !== 'undefined') PhaseC.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseC.tick 失败:') : console.error('[endTurn] PhaseC.tick 失败:', e); throw e; }
  try {
    if (typeof PhaseD !== 'undefined') PhaseD.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseD.tick 失败:') : console.error('[endTurn] PhaseD.tick 失败:', e); throw e; }
  try {
    if (typeof PhaseB !== 'undefined') PhaseB.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseB.tick 失败:') : console.error('[endTurn] PhaseB.tick 失败:', e); throw e; }
  try {
    if (typeof PhaseA !== 'undefined') PhaseA.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseA.tick 失败:') : console.error('[endTurn] PhaseA.tick 失败:', e); throw e; }
  try {
    if (typeof PhaseE !== 'undefined') PhaseE.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseE.tick 失败:') : console.error('[endTurn] PhaseE.tick 失败:', e); throw e; }
  if (monthlyPaint) { await monthlyPaint('整理政务'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.17 F 阶段全部补丁 tick
  try { if (typeof PhaseF1 !== 'undefined') PhaseF1.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseF1.tick 失败:') : console.error('[endTurn] PhaseF1.tick 失败:', e); throw e; }
  try { if (typeof PhaseF2 !== 'undefined') PhaseF2.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseF2.tick 失败:') : console.error('[endTurn] PhaseF2.tick 失败:', e); throw e; }
  try { if (typeof PhaseF3 !== 'undefined') PhaseF3.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseF3.tick 失败:') : console.error('[endTurn] PhaseF3.tick 失败:', e); throw e; }
  try { if (typeof PhaseF4 !== 'undefined') PhaseF4.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseF4.tick 失败:') : console.error('[endTurn] PhaseF4.tick 失败:', e); throw e; }
  try { if (typeof PhaseF5 !== 'undefined') PhaseF5.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseF5.tick 失败:') : console.error('[endTurn] PhaseF5.tick 失败:', e); throw e; }
  try { if (typeof PhaseF6 !== 'undefined') PhaseF6.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseF6.tick 失败:') : console.error('[endTurn] PhaseF6.tick 失败:', e); throw e; }
  // 6.18 G 阶段终结补丁 tick
  try { if (typeof PhaseG1 !== 'undefined') PhaseG1.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseG1.tick 失败:') : console.error('[endTurn] PhaseG1.tick 失败:', e); throw e; }
  try { if (typeof PhaseG2 !== 'undefined') PhaseG2.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseG2.tick 失败:') : console.error('[endTurn] PhaseG2.tick 失败:', e); throw e; }
  try { if (typeof PhaseG3 !== 'undefined') PhaseG3.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseG3.tick 失败:') : console.error('[endTurn] PhaseG3.tick 失败:', e); throw e; }
  try { if (typeof PhaseG4 !== 'undefined') PhaseG4.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] PhaseG4.tick 失败:') : console.error('[endTurn] PhaseG4.tick 失败:', e); throw e; }
  if (!_currencyFullTicked) {
  if (monthlyPaint) { await monthlyPaint('核对诸司'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.19 H 阶段·原 PhaseH.tick 拆为 7 项原生调用 (R10 collapse·delete tm-tax-atomic.js·redistribute → CurrencyEngine·FiscalEngine·FeudalCore·EdictComplete)
  try { if (typeof CurrencyEngine !== 'undefined' && typeof CurrencyEngine._updatePaperStateAtomic === 'function') CurrencyEngine._updatePaperStateAtomic(GM, monthRatio); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CurrencyEngine._updatePaperStateAtomic 失败:') : console.error('[endTurn] CurrencyEngine._updatePaperStateAtomic 失败:', e); throw e; }
  try { if (typeof CurrencyEngine !== 'undefined' && typeof CurrencyEngine._updateGrainPriceAtomic === 'function') CurrencyEngine._updateGrainPriceAtomic(GM, monthRatio); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CurrencyEngine._updateGrainPriceAtomic 失败:') : console.error('[endTurn] CurrencyEngine._updateGrainPriceAtomic 失败:', e); throw e; }
  }
  try { if (typeof FiscalEngine !== 'undefined' && typeof FiscalEngine._tickTransferOrders === 'function') FiscalEngine._tickTransferOrders({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }, monthRatio); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] FiscalEngine._tickTransferOrders 失败:') : console.error('[endTurn] FiscalEngine._tickTransferOrders 失败:', e); throw e; }
  try { if (typeof FeudalCore !== 'undefined' && typeof FeudalCore._tickFeudalHoldings === 'function') FeudalCore._tickFeudalHoldings({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }, monthRatio); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] FeudalCore._tickFeudalHoldings 失败:') : console.error('[endTurn] FeudalCore._tickFeudalHoldings 失败:', e); throw e; }
  try { if (typeof EdictComplete !== 'undefined' && typeof EdictComplete._checkProjectCompletion === 'function') EdictComplete._checkProjectCompletion({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EdictComplete._checkProjectCompletion 失败:') : console.error('[endTurn] EdictComplete._checkProjectCompletion 失败:', e); throw e; }
  try { if (typeof EdictComplete !== 'undefined' && typeof EdictComplete._checkHuangceCycle === 'function') EdictComplete._checkHuangceCycle({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EdictComplete._checkHuangceCycle 失败:') : console.error('[endTurn] EdictComplete._checkHuangceCycle 失败:', e); throw e; }
  try { if (typeof EdictComplete !== 'undefined' && typeof EdictComplete._checkGaituEscalation === 'function') EdictComplete._checkGaituEscalation({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] EdictComplete._checkGaituEscalation 失败:') : console.error('[endTurn] EdictComplete._checkGaituEscalation 失败:', e); throw e; }
  // 6.20 NPC 按立场自主献策产生奏疏（天象/权臣/民变/灾变/瘟疫/军败 触发）
  try { if (typeof NpcMemorials !== 'undefined') NpcMemorials.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] NpcMemorials.tick 失败:') : console.error('[endTurn] NpcMemorials.tick 失败:', e); throw e; }
  // 6.21 融合桥接：行政区划 → 七变量 聚合
  try { if (typeof IntegrationBridge !== 'undefined') IntegrationBridge.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio }); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] IntegrationBridge.tick 失败:') : console.error('[endTurn] IntegrationBridge.tick 失败:', e); throw e; }

  // 6.06 角色完整字段推演（stressSources/innerThought/career/familyMembers/clanPrestige）
  try {
    if (typeof CharFullSchema !== 'undefined' && Array.isArray(GM.chars)) {
      var _mr = monthRatio;
      GM.chars.forEach(function(ch) {
        if (!ch || ch.alive === false) return;
        CharFullSchema.ensureFullFields(ch);
        CharFullSchema.evolveTick(ch, _mr);
      });
      // 官职变动侦测 → 仕途履历
      GM.chars.forEach(function(ch) {
        if (!ch || ch.alive === false) return;
        var curTitle = ch.officialTitle || '';
        if (ch._lastRecordedTitle !== undefined && curTitle !== ch._lastRecordedTitle) {
          CharFullSchema.recordCareerEvent(
            ch,
            (typeof getTSText === 'function' ? getTSText(GM.turn) : '第' + GM.turn + '回'),
            (ch._lastRecordedTitle ? '由 ' + ch._lastRecordedTitle + ' ' : '') + (curTitle ? '升/转 ' + curTitle : '去官'),
            '',
            !!curTitle && !ch._lastRecordedTitle // 首任视为里程碑
          );
        }
        ch._lastRecordedTitle = curTitle;
      });
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] CharFullSchema.evolveTick 失败:') : console.error('[endTurn] CharFullSchema.evolveTick 失败:', e); throw e; }
  // N4: 精力回复（传统回合制每回合自动回满；时钟月结模式已按日线性回复，避免月底跳变双加）
  if (!_clockMonthly && GM._energy !== undefined) {
    GM._energy = GM._energyMax || 100;
    if (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.tickPersonEnergies === 'function') {
      TM.Player.tickPersonEnergies(GM, 0, { resetFull: true });
    }
  }

  // 6.63 领地产出计算（在集权回拨之前）
  if (P.territoryProductionSystem && P.territoryProductionSystem.enabled) {
    showLoading("计算领地产出",92.5);
    CentralizationSystem.resetFinance();
    TerritoryProductionSystem.calculateAll();
    TerritoryProductionSystem.updateAttributes();
  }

  // 6.65 集权回拨系统财政结算
  if (P.centralizationSystem && P.centralizationSystem.enabled) {
    showLoading("财政结算",93);
    CentralizationSystem.runSettlement();
  }

  if (monthlyPaint) { await monthlyPaint('核定政令'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  // 6.82-6.85 国策/议程/省经济（已注册到 pipeline，此处仅补充未注册的部分）
  // 这些步骤在 pipeline 中按优先级自动执行，此处保留为兜底
  try { if (typeof evaluateThresholdTriggers === 'function') evaluateThresholdTriggers(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 阈值触发检查失败:') : console.error('[endTurn] 阈值触发检查失败:', e); throw e; }
  try { updateProvinceEconomy(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 省经济更新失败:') : console.error('[endTurn] 省经济更新失败:', e); throw e; }
  try { StateCouplingSystem.processCouplings(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 状态耦合失败:') : console.error('[endTurn] 状态耦合失败:', e); throw e; }
  try { AutoReboundSystem.applyRebounds(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 自动反弹失败:') : console.error('[endTurn] 自动反弹失败:', e); throw e; }

  // 6.855 应用变动队列（ChangeQueue System）
  var _changeQueueTimingStart = Date.now();
  showLoading("应用决策变动", 93);
  _dbg('[endTurn] Step 6.855: 开始应用变动队列');
  var queueResult = null;
  var variableChanges = {};
  var _changeQueueLen = 0;
  var _changeQueueStats = null;
  try {
    if (typeof ChangeQueue !== 'undefined' && ChangeQueue) {
      if (typeof ChangeQueue.length === 'function') _changeQueueLen = ChangeQueue.length();
      if (typeof ChangeQueue.getStats === 'function') _changeQueueStats = ChangeQueue.getStats();
    }
  } catch(_changeQueueStatError) {
    _dbg('[endTurn] 变动队列统计读取失败:', _changeQueueStatError && _changeQueueStatError.message || _changeQueueStatError);
  }
  try {
    if (_changeQueueLen <= 0) {
      queueResult = { ok: true, skipped: true, appliedCount: 0, failedCount: 0, pendingCount: 0, errors: [] };
      _dbg('[endTurn] 变动队列为空，跳过应用');
    } else {
      queueResult = ChangeQueue.applyAll() || {};
      _dbg('[endTurn] 变动队列应用完成:', queueResult);
      var _execRate = (typeof queueResult.executionRate === 'number') ? queueResult.executionRate : 0;
      _dbg('[endTurn] 执行率: ' + _execRate.toFixed(1) + '%，已应用 ' + (queueResult.appliedCount || 0) + ' 个变动');

      // 将队列中的国库变动记录到 AccountingSystem
      var appliedChanges = ChangeQueue.getAppliedChanges();

      // 收集变量变化用于检查改革触发
      appliedChanges.forEach(function(change) {
        if (change.type === 'treasury' && change.field === 'gold') {
          if (change.delta > 0) {
            AccountingSystem.addIncome(change.description, change.delta, change.source);
          } else if (change.delta < 0) {
            AccountingSystem.addExpense(change.description, Math.abs(change.delta), change.source);
          }
        } else if (change.type === 'variable' && change.delta !== undefined) {
          // 累积变量变化
          if (!variableChanges[change.target]) {
            variableChanges[change.target] = 0;
          }
          variableChanges[change.target] += change.delta;
        }
      });

      if (queueResult && queueResult.ok === false) {
        try {
          GM._lastChangeQueueFailure = {
            turn: GM.turn,
            failedCount: queueResult.failedCount || 0,
            errors: queueResult.errors || [],
            at: Date.now()
          };
        } catch(_) {}
        throw new Error('决策变动队列未能原子应用：失败 ' + (queueResult.failedCount || 0) + ' 项');
      } else {
        // 清空队列
        ChangeQueue.clear();
        _dbg('[endTurn] 变动队列已清空');
      }
    }

    // 检查改革触发（基于本回合变量变化）
    AutoReboundSystem.checkReforms(variableChanges);

    // 应用得罪群体系统衰减
    OffendGroupsSystem.applyDecay();

    // 更新状态耦合系统的变量快照（为下一回合准备）
    StateCouplingSystem.updateSnapshot();
  } catch (error) {
    console.error('[endTurn] 应用变动队列失败:', error);
    throw error;
  }
  _markSystemStage('changeQueueApply', '应用决策变动', _changeQueueTimingStart, {
    queueLength: _changeQueueLen,
    skipped: !!(queueResult && queueResult.skipped),
    appliedCount: queueResult && queueResult.appliedCount || 0,
    failedCount: queueResult && queueResult.failedCount || 0,
    pendingCount: queueResult && queueResult.pendingCount || 0,
    byType: _changeQueueStats && _changeQueueStats.byType || null
  });

  // 6.87 检查历史事件触发
  showLoading("检查历史事件", 93.4);
  if (monthlyPaint) { await monthlyPaint('整理史事'); if (monthlyAssertWorld) monthlyAssertWorld(); }
  var _historyChecksTimingStart = Date.now();
  try {
    if (typeof checkHistoryEvents === 'function') checkHistoryEvents();
  } catch(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 历史事件触发检查失败:') : console.error('[endTurn] 历史事件触发检查失败:', e);
    throw e;
  }

  // 6.88 检查刚性触发器
  try {
    if (typeof checkRigidTriggers === 'function') checkRigidTriggers();
    // 天机·改命：刚性史事触发后，判定每件正史是重演(已触发)还是改命(过回合未触发)·刷新天机御案。
    if (typeof TMTianji !== 'undefined' && TMTianji.on(GM)) { try { TMTianji.update(GM); } catch(_tjE){} }
    // 边报·天下军情：随局势(敌对关系/姿态)每回合刷新军情 digest。
    if (typeof TMJunqing !== 'undefined' && TMJunqing.on(GM)) { try { TMJunqing.refresh(GM); } catch(_jqE){} }
    // 新君观政·百日：刷新观政相位(期满自动撤去 status)。
    if (typeof TMXinjun !== 'undefined' && TMXinjun.on(GM)) { try { TMXinjun.refresh(GM); } catch(_xjE){} }
  } catch(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 刚性触发器检查失败:') : console.error('[endTurn] 刚性触发器检查失败:', e);
    throw e;
  }

  // 6.884 党争张力年度衰减(治"只升不降"·decay 自身年度幂等·换年才实降·防 tension 永久累积)
  try {
    if (typeof _kjDecayFactionTension === 'function') _kjDecayFactionTension();
  } catch(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 党争张力衰减失败:') : console.error('[endTurn] 党争张力衰减失败:', e);
    throw e;
  }

  // 6.885 检查科举筹办完成
  if(GM.keju && GM.keju.preparingExam && zhengwen) {
    // 检查AI是否在正文中提到科举筹办完成、科举开考等关键词
    var kejuCompleteKeywords = ['科举.*?开考', '科举.*?举办', '科举.*?完成', '科举.*?如期', '贡院.*?开启', '考生.*?入场', '放榜'];
    var isKejuComplete = kejuCompleteKeywords.some(function(keyword) {
      return new RegExp(keyword).test(zhengwen);
    });

    if(isKejuComplete) {
      _dbg('[科举] AI推演显示科举筹办完成，准备开考');
      GM.keju.preparingExam = false;
      // 在下一回合自动触发科举考试
      setTimeout(function() {
        if(P.keju && P.keju.enabled && !P.keju.currentExam) {
          _dbg('[科举] 自动触发科举考试');
          startKejuExam();
        }
      }, 2000);
    }
  }
  _markSystemStage('historyAndTriggers', '历史与触发检查', _historyChecksTimingStart);

  // 6.89 更新职位系统（品位晋升）
  showLoading("检查职位与寿数", 93.7);
  var _positionChecksTimingStart = Date.now();
  if (P.positionSystem && P.positionSystem.enabled) {
    _dbg('[endTurn] Step 6.89: 更新职位系统');
    try {
      if (typeof PositionSystem !== 'undefined' && PositionSystem && typeof PositionSystem.updatePrestige === 'function') {
        PositionSystem.updatePrestige();
      }
    } catch(e) {
      (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 职位系统更新失败:') : console.error('[endTurn] 职位系统更新失败:', e);
      throw e;
    }
  }

  // 6.90 检查空缺职位提醒
  if (P.vacantPositionReminder && P.vacantPositionReminder.enabled) {
    _dbg('[endTurn] Step 6.90: 检查空缺职位');
    try {
      if (typeof VacantPositionReminder !== 'undefined' && VacantPositionReminder && typeof VacantPositionReminder.checkVacantPositions === 'function') {
        VacantPositionReminder.checkVacantPositions();
      }
    } catch(e) {
      (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 空缺职位提醒失败:') : console.error('[endTurn] 空缺职位提醒失败:', e);
    }
  }

  // 6.91 检查自然死亡
  if (P.naturalDeath && P.naturalDeath.enabled) {
    _dbg('[endTurn] Step 6.91: 检查自然死亡');
    try {
      if (typeof NaturalDeathSystem !== 'undefined' && NaturalDeathSystem && typeof NaturalDeathSystem.checkNaturalDeaths === 'function') {
        NaturalDeathSystem.checkNaturalDeaths();
      }
    } catch(e) {
      (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 自然死亡检查失败:') : console.error('[endTurn] 自然死亡检查失败:', e);
      throw e;
    }
  }

  // 6.92 阴谋推演（多回合酝酿/招募/败露·确定性引擎·将发交 AI 叙事）
  try {
    if (typeof ConspiracyEngine !== 'undefined' && ConspiracyEngine && typeof ConspiracyEngine.tick === 'function') {
      _dbg('[endTurn] Step 6.92: 阴谋推演');
      ConspiracyEngine.tick({ turn: GM.turn, monthRatio: monthRatio, _monthRatio: monthRatio });
    }
  } catch(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 阴谋推演失败:') : console.error('[endTurn] 阴谋推演失败:', e);
    throw e;
  }
  _markSystemStage('positionAndMortality', '职位与寿数检查', _positionChecksTimingStart);

  // 6.9 处理数据变化队列（监听系统）
  showLoading("处理监听队列", 94);
  var _reactiveQueueTimingStart = Date.now();
  try {
    if (typeof processChangeQueue === 'function') processChangeQueue();
  } catch(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 监听队列处理失败:') : console.error('[endTurn] 监听队列处理失败:', e);
    throw e;
  }

  // 6.91b 关系网冲突自然衰减（每回合）
  if (typeof decayConflictLevels === 'function') {
    decayConflictLevels();
  }
  // 6.91c 跨代父仇继承（conflictLevel≥4 + 双方有子嗣）
  if (typeof inheritBloodFeuds === 'function') {
    inheritBloodFeuds();
  }
  _markSystemStage('reactiveQueueAndRelations', '监听队列与关系衰减', _reactiveQueueTimingStart);

  // 6.92 文事作品老化：非传世且质量<70 的作品 > 10 回合后移入 _forgottenWorks（压缩记忆）
  showLoading("清理回合缓存", 94.3);
  var _cleanupTimingStart = Date.now();
  if (GM.culturalWorks && GM.culturalWorks.length > 0) {
    if (!GM._forgottenWorks) GM._forgottenWorks = [];
    var _aged = [];
    GM.culturalWorks = GM.culturalWorks.filter(function(w) {
      if (w.isPreserved || w._scenarioPreset) return true;
      if (GM.turn - (w.turn || 0) > 10 && (w.quality || 0) < 70) {
        _aged.push({ id: w.id, author: w.author, title: w.title, turn: w.turn, genre: w.genre });
        return false;
      }
      return true;
    });
    if (_aged.length > 0) {
      GM._forgottenWorks = GM._forgottenWorks.concat(_aged);
      if (GM._forgottenWorks.length > 500) GM._forgottenWorks = GM._forgottenWorks.slice(-500);
    }
  }

  // 6.95 清空查询缓存（每回合结束后数据已变化）
  try {
    if (typeof WorldHelper !== 'undefined' && WorldHelper && typeof WorldHelper.clearCache === 'function') {
      WorldHelper.clearCache();
    }
  } catch(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn] 世界缓存清理失败:') : console.error('[endTurn] 世界缓存清理失败:', e);
  }
  _markSystemStage('cleanup', '清理回合缓存', _cleanupTimingStart);
  _markSystemStage('systemsTotal', '系统结算总耗时', _systemsWholeStart);
  try { GM._lastEndturnSystemsTimings = _systemsStageTimings; } catch(_) {}

  return queueResult;
}
