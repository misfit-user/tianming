// @ts-check
// ============================================================
// tm-endturn-agent-write-tools.js — 模式 b · S3 · 守护写工具 + 校验闸
//
// 让 agent **自主守护写整局存档任意内容**(「想怎么改怎么改」侧)·且是**安全的命门**(自主无审批→护栏即命)。
// 核心**真复用** tm-ai-change-pathutils.js 的 applyPathSet/applyPathDelta/applyPathPush + isPathBlocked
//   (与模式 a 的 applier `changes` 走同一套路径写·零重复·side-effect/core-var 同步/loyalty clamp 全继承)。
// 详设 docs/agent-mode-design.md §4.2 / §5。
//
// 每次写经校验闸(_guarded)六步:
//   ① 黑名单(复用 isPathBlocked·护时序/config/API/_内部)  ② 数值合法(拒 NaN/Inf)
//   ③ 引用完整性(委托 PathUtils resolvePath:path-not-found/array-非数字键 拒)
//   ④ 玩家保护(agent 模式额外层·护玩家专属/神圣字段·可扩展调优)
//   ⑤ 引擎让步标记(写引擎拥有域→打 _agentOverrides 标·systems/派生重算 S5 见标即跳·甲案)
//   ⑥ 写即报告(产出焊缝:type:'change' 与模式 a 同构·render 一视同仁·_turnReport 直接 push)
//
// 焊死:写=报告条目。`_turnReport` 在 `_*` 黑名单内→**直接 push**(不经守护写·守护写不能改 _ 字段)。
// 3 工具:set_field / adjust_field / push_field(path 化；push 仅开放 evtLog，军队走领域 sink)。语义糖(任免/调动)留 S4 按需。
// ============================================================

(function (root) {
  'use strict';
  var TM = root.TM || (root.TM = {});
  TM.Endturn = TM.Endturn || {};

  function _PU() { return (root.TM && root.TM.AIChange && root.TM.AIChange.PathUtils) || null; }
  function _GM(ctx) { return (ctx && ctx.GM) || root.GM || null; }

  // ④ 玩家保护:agent 模式额外护栏(在 applier 黑名单之上)·护玩家专属/神圣字段。可扩展(真机调优)。
  var PLAYER_PROTECTED_PATHS = [
    /^playerCharId$/i, /^playerFaction(Id)?$/i, /(^|\.)isPlayer$/i
  ];
  function _isPlayerProtected(path) {
    if (!path) return false;
    var p = String(path).replace(/^GM\./, '');
    return PLAYER_PROTECTED_PATHS.some(function (re) { return re.test(p); });
  }

  // ⑤ 引擎拥有域:agent 写这些→打覆写标·systems/派生重算(S5)见标即跳(甲案让步)。可扩展。
  var ENGINE_OWNED = [
    /^guoku($|\.)/, /^neitang($|\.)/, /^huji($|\.)/, /^population($|\.)/,
    /^environment($|\.)/, /^fiscal/i, /^minxin($|\.)/
  ];
  function _isEngineOwned(path) {
    if (!path) return false;
    var p = String(path).replace(/^GM\./, '');
    return ENGINE_OWNED.some(function (re) { return re.test(p); });
  }
  function _markOverride(gm, path) {
    if (!gm) return;
    if (!gm._agentOverrides) gm._agentOverrides = {};
    gm._agentOverrides[String(path).replace(/^GM\./, '')] = { turn: gm.turn || 0 };
  }

  function _numBad(v) { return typeof v === 'number' && (isNaN(v) || !isFinite(v)); }
  function _sameValue(a, b) {
    if (a === b) return true;
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }
  function _semanticRoute(path, ctx) {
    if (!(ctx && ctx.meta && ctx.meta.enforceSemanticWrites)) return '';
    var p = String(path || '').replace(/^GM\./, '');
    if (/^(guoku|neitang)($|\.)/.test(p) && root.FiscalEngine && (typeof root.FiscalEngine.spendFromGuoku === 'function' || typeof root.FiscalEngine.addToGuoku === 'function')) return 'adjust_treasury';
    if (/^armies($|\.)/.test(p) && typeof root.applyAIArmyChange === 'function') return 'command_army';
    if (/^(activeWars|factionRelations)($|\.)/.test(p) && (typeof root.declareWar === 'function' || typeof root.setFactionRelation === 'function')) return 'diplomatic_action';
    if (/^adminHierarchy($|\.)/.test(p)) return 'restructure_division';
    if (/^(capital|_capital)$/.test(p)) return 'relocate_capital';
    return '';
  }

  // 写即报告(产出焊缝)·_turnReport 是 `_*` 黑名单内→必须直接 push(守护写改不了 _ 字段)
  function _report(gm, entry) {
    if (!gm) return;
    if (!Array.isArray(gm._turnReport)) gm._turnReport = [];
    gm._turnReport.push(entry);
    if (!Array.isArray(gm._agentWriteLog)) gm._agentWriteLog = [];
    gm._agentWriteLog.push(entry);  // 观测/覆盖脊柱(S4)/对拍(S6)用
  }
  function _recordFail(gm, op, path, reason) {
    if (!gm) return;
    if (!Array.isArray(gm._agentWriteFailed)) gm._agentWriteFailed = [];
    gm._agentWriteFailed.push({ op: op, path: path, reason: reason, turn: gm.turn || 0 });
  }

  // ── 校验闸:所有写经此 ──
  function _guarded(gm, op, path, payload, reason, ctx) {
    var PU = _PU();
    if (!gm) return { ok: false, reason: '无存档' };
    if (!PU) return { ok: false, reason: 'PathUtils 未加载' };
    if (!path) return { ok: false, reason: '缺 path' };
    var semantic = _semanticRoute(path, ctx);
    if (semantic) { _recordFail(gm, op, path, '领域账须走 ' + semantic); return { ok: false, reason: '该路径属于正式领域账，请改用 ' + semantic + ':' + path }; }
    // ① 黑名单(复用 applier 同一套)
    if (PU.isPathBlocked(path)) { _recordFail(gm, op, path, '黑名单禁区'); return { ok: false, reason: '黑名单禁区:' + path }; }
    // ④ 玩家保护
    if (_isPlayerProtected(path)) { _recordFail(gm, op, path, '玩家保护'); return { ok: false, reason: '玩家保护:' + path }; }
    // ② 数值合法
    if ((op === 'adjust' || op === 'set') && _numBad(payload)) { _recordFail(gm, op, path, '非法数值'); return { ok: false, reason: '非法数值(NaN/Inf)' }; }
    // ③ 引用完整性 + 真写(委托 PathUtils·复用现成)
    var res;
    try {
      if (op !== 'push' && TM.EdictEffects) res=TM.EdictEffects.applyNumeric(gm,path,payload,op==='adjust'?'delta':'set',reason);
      if (!res && op === 'push') res = PU.applyPathPush(gm, path, payload);
      else if (!res && op === 'adjust') res = PU.applyPathDelta(gm, path, payload, reason);
      else if (!res) res = PU.applyPathSet(gm, path, payload, reason);
    } catch (e) { _recordFail(gm, op, path, 'apply 异常:' + (e && e.message)); return { ok: false, reason: 'apply 异常:' + (e && e.message) }; }
    if (!res || !res.ok) { _recordFail(gm, op, path, (res && res.reason) || 'apply 失败'); return { ok: false, reason: (res && res.reason) || 'apply 失败' }; }
    // 真正没有变化时返回成功但不冒充落地；进展记账只认 changed=true。
    var changed = op === 'push' || !_sameValue(res.old, res.new);
    if (!changed) return { ok: true, changed: false, verified: true, path: res.path || path, old: res.old, new: res.new };
    // ⑤ 引擎让步标记
    if (_isEngineOwned(path)) _markOverride(gm, path);
    // ⑥ 写即报告
    _report(gm, { type: 'change', path: res.path || path, old: res.old, new: res.new, delta: res.delta, reason: reason, turn: gm.turn || 0, _agent: true, _op: op });
    return { ok: true, changed: true, verified: true, path: res.path || path, old: res.old, new: res.new };
  }

  // ── 语义写工具:改硬核结构化账走真引擎入口 ──
  //   裸 path 写结构化账会落错字段(如 normalizeCoreVarPath 把 guoku.balance 改写成 guoku.money·且 engine-first 后被 reconcile 覆盖)·
  //   故财政走 FiscalEngine.spendFromGuoku/addToGuoku(ledger+scalar+记账+欠账)·人事走 onAppointment/onDismissal(联动仕途/俸禄/公库)。
  //   仍统一经 _report(产出焊缝) + _recordFail(可见) + _markOverride(引擎让步)。
  function _accStock(gm, acc, cur) { try { var a = gm && gm[acc]; if (a && typeof a === 'object') return a[cur]; return a; } catch (e) { return undefined; } }

  function _semTreasury(gm, input) {
    var FE=root.FiscalEngine, account=input.account || 'guoku';
    if(!gm || !FE || !['guoku','neitang'].includes(account))return {ok:false,reason:'FiscalEngine 未加载或财政账户无效'};
    var delta=Number(input.delta), cur=input.currency || 'money';
    if(!Number.isFinite(delta)||!delta||!['money','grain','cloth'].includes(cur))return {ok:false,reason:'非法或零 delta，或币种无效'};
    var fn=FE[(delta<0?'spendFrom':'addTo')+(account==='neitang'?'Neitang':'Guoku')];
    if(typeof fn!=='function')return {ok:false,reason:'财政账户入口未加载'};
    var reason=input.reason || 'agent 推演', before=_accStock(gm,account,cur), amt={};amt[cur]=Math.abs(delta);
    var res;try{res=fn(amt,reason);}catch(e){return {ok:false,reason:e.message};}
    if(!res || res.ok===false)return {ok:false,reason:res && res.reason || '财政引擎拒绝'};
    var after=_accStock(gm,account,cur);
    if(Math.abs((after-before)-delta)>1e-7)return {ok:false,reason:'实际账变与申请金额不符'};
    _markOverride(gm,account);
    _report(gm,{type:'change',path:account+'.'+cur,old:before,new:after,reason:reason,turn:gm.turn||0,_agent:true,_op:'treasury'});
    return {ok:true,path:account+'.'+cur,old:before,new:after};
  }

  function _semAppoint(gm, input) {
    var fn = root.onAppointment;
    if (typeof fn !== 'function') { _recordFail(gm, 'appoint', input && input.name, 'onAppointment 未加载'); return { ok: false, reason: 'onAppointment 未加载' }; }
    if (!input || !input.name || !input.position) return { ok: false, reason: '缺 name/position' };
    var res; try { res = fn(input.name, input.position); } catch (e) { _recordFail(gm, 'appoint', input.name, 'engine 异常:' + (e && e.message)); return { ok: false, reason: 'engine 异常:' + (e && e.message) }; }
    if (res && res.ok === false) { _recordFail(gm, 'appoint', input.name, res.reason || '任命失败'); return { ok: false, reason: res.reason || '任命失败' }; }
    _report(gm, { type: 'change', path: 'chars/' + input.name, old: '', new: input.position, reason: (input.reason || '') + '·任 ' + input.position, turn: gm.turn || 0, _agent: true, _op: 'appoint' });
    return { ok: true, path: 'chars/' + input.name, new: input.position };
  }

  function _semDismiss(gm, input) {
    var fn = root.onDismissal;
    if (typeof fn !== 'function') { _recordFail(gm, 'dismiss', input && input.name, 'onDismissal 未加载'); return { ok: false, reason: 'onDismissal 未加载' }; }
    if (!input || !input.name) return { ok: false, reason: '缺 name' };
    // 刀C·返工二轮issue1(2026-07-19)：agent 语义写走 AI-apply 通道·须给 onDismissal 传第3参 aiOutput·否则死亡收口闸
    //   (_gateDeathRoutingSource 遇 !aiOutput 直接放行=裸病故旁路)。agent 单工具调用无 p1 结构化输出·传显式标记对象·
    //   令判源经玩家诏令/司法态/朝议(读 GM)两路而非 fail-open；非死因 reason(致仕/罢官)本就不入死亡闸·无影响。
    var res; try { res = fn(input.name, input.reason || '', { _agentWrite: true, _op: 'dismiss' }); } catch (e) { _recordFail(gm, 'dismiss', input.name, 'engine 异常:' + (e && e.message)); return { ok: false, reason: 'engine 异常:' + (e && e.message) }; }
    if (res && res.ok === false) { _recordFail(gm, 'dismiss', input.name, res.reason || '去职失败'); return { ok: false, reason: res.reason || '去职失败' }; }
    _report(gm, { type: 'change', path: 'chars/' + input.name, reason: (input.reason || '') + '·去职', turn: gm.turn || 0, _agent: true, _op: 'dismiss' });
    return { ok: true, path: 'chars/' + input.name };
  }

  // ── 删除数组项(推演后果:部队覆灭/党派清洗/阶层消亡/势力剪除)·强护栏:黑名单/玩家保护/禁删玩家本人 ──
  function _semRemove(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var PU = _PU();
    var path = input && input.path;
    if (!path) return { ok: false, reason: '缺 path(要删项的数组路径·如 parties/classes/armies)' };
    if (PU && PU.isPathBlocked(path)) { _recordFail(gm, 'remove', path, '黑名单'); return { ok: false, reason: '黑名单禁区:' + path }; }
    if (_isPlayerProtected(path)) { _recordFail(gm, 'remove', path, '玩家保护'); return { ok: false, reason: '玩家保护:' + path }; }
    var p = String(path).replace(/^GM\./, ''); var parts = p.split('.').filter(function (s) { return s !== ''; });
    var cur = gm; for (var i = 0; i < parts.length; i++) { if (cur == null || typeof cur !== 'object') { cur = null; break; } cur = cur[parts[i]]; }
    if (!Array.isArray(cur)) { _recordFail(gm, 'remove', path, '非数组'); return { ok: false, reason: path + ' 不是数组·remove_field 只删数组项' }; }
    var idx = -1;
    if (typeof input.index === 'number') idx = input.index;
    else if (input.match != null) { var m = String(input.match); for (var j = 0; j < cur.length; j++) { var it = cur[j]; if (it && typeof it === 'object' && (String(it.id) === m || String(it.name) === m || String(it.title) === m)) { idx = j; break; } } }
    if (idx < 0 || idx >= cur.length) { _recordFail(gm, 'remove', path, '未找到项'); return { ok: false, reason: '未找到要删的项(给 index 下标 或 match=id/名称)' }; }
    var removed = cur[idx];
    if (removed && typeof removed === 'object' && ((gm.playerCharId != null && String(removed.id) === String(gm.playerCharId)) || (gm.playerFactionId != null && String(removed.id) === String(gm.playerFactionId)) || removed.isPlayer)) { _recordFail(gm, 'remove', path, '禁删玩家'); return { ok: false, reason: '禁删玩家本人/玩家势力' }; }
    cur.splice(idx, 1);
    if (_isEngineOwned(path)) _markOverride(gm, path);
    _report(gm, { type: 'change', path: path + '[' + idx + ']', old: _brief(removed), new: '(已删除)', reason: (input.reason || '') + '·删除', turn: gm.turn || 0, _agent: true, _op: 'remove' });
    return { ok: true, path: path, removed: removed };
  }

  // ── 收入支出项(岁入岁出流水)·增/改/停/删·复用 applier 的 fiscal_adjustments(零 drift·像 adjust_treasury 复用 FiscalEngine)──
  //   收入支出项存 guoku.extraIncome[]/extraExpense[](或 neitang/province)·applyAITurnChanges 处理 add/update/stop/remove + 立即作用余额 + recurring。
  function _semFiscalItem(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var fn = root.applyAITurnChanges;
    if (typeof fn !== 'function') { _recordFail(gm, 'fiscal_item', input && input.name, 'applyAITurnChanges 未加载'); return { ok: false, reason: 'applyAITurnChanges 未加载' }; }
    var kind = String((input && input.kind) || '').toLowerCase();
    if (!/^(income|收入|expense|支出)$/.test(kind)) return { ok: false, reason: '缺/错 kind(income 收入 / expense 支出)' };
    var action = String((input && input.action) || 'add').toLowerCase();
    var entry = {
      target: (input && input.target) || 'guoku',
      kind: /income|收入/.test(kind) ? 'income' : 'expense',
      resource: (input && input.resource) || 'money',
      category: (input && input.category) || '',
      name: (input && (input.name || input.category)) || '财政项',
      amount: (input && input.amount) != null ? input.amount : 0,
      action: action,
      recurring: !!(input && input.recurring),
      reason: (input && input.reason) || 'agent 推演'
    };
    if (input && input.id != null) entry.id = input.id;
    if (input && input.stopAfterTurn != null) entry.stopAfterTurn = input.stopAfterTurn;
    if (/^(add|update)$/.test(action) && !(entry.amount > 0)) return { ok: false, reason: '增/改需正 amount' };
    var before = (gm._turnReport || []).length;
    var res; try { res = fn({ fiscal_adjustments: [entry] }); } catch (e) { _recordFail(gm, 'fiscal_item', entry.name, 'apply 异常:' + (e && e.message)); return { ok: false, reason: 'apply 异常:' + (e && e.message) }; }
    var fiscalDone = (gm._turnReport || []).slice(before).some(function (e) { return e && e.type === 'fiscal_adj'; });
    if (!fiscalDone) { _recordFail(gm, 'fiscal_item', entry.name, '财政项未落地(target/province 解析失败?)'); return { ok: false, reason: '财政项未落地(查 target·province:地名 须存在)' }; }
    _report(gm, { type: 'change', path: entry.target + '.' + (entry.kind === 'income' ? 'extraIncome' : 'extraExpense'), new: entry.name + ' ' + (/stop|remove/.test(action) ? '(停/删)' : ((entry.kind === 'income' ? '增收+' : '开支-') + entry.amount)) + (entry.recurring ? '·年例' : ''), reason: entry.reason, turn: gm.turn || 0, _agent: true, _op: 'fiscal_item' });
    return { ok: true, target: entry.target, name: entry.name, kind: entry.kind };
  }

  // ── ② 军事指挥(募兵/调动/改将/创建/解散)·复用 applyAIArmyChange(canonical·tm-ai-change-army.js)──
  function _semArmy(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var fn = root.applyAIArmyChange;
    if (typeof fn !== 'function') { _recordFail(gm, 'army', input && (input.armyName || input.name), 'applyAIArmyChange 未加载'); return { ok: false, reason: 'applyAIArmyChange 未加载' }; }
    var nm = input && (input.armyName || input.name);
    if (!nm) return { ok: false, reason: '缺 armyName(军队名)' };
    var change = { armyName: nm };
    ['battleId','sourceBattleId','sourceKind','effectId'].forEach(function(k) { if (input[k] != null) change[k] = input[k]; });
    ['armyId','id','army_id','name','army','reason','factionId','owner','ownerFactionId','factionName'].forEach(function(k) {
      if (input[k] != null) change[k] = input[k];
    });
    if (input.action) change.action = input.action;                       // create 创建 / 其余更新
    var armyOpts = { world: gm, source:'agent.command_army', followupLosses:true };
    if (input.soldiersDelta != null) change.soldiers_delta = input.soldiersDelta; // canonical delta，不再静默丢掉camelCase
    else if (input.soldiers != null) {
      // 绝对兵额也要用同一支军换算增量，不能拿同名首军的旧额计价。
      var api = root.TM && root.TM.AIChange && root.TM.AIChange.Army;
      var targetArmy = input.action !== 'create' && api && api.findArmyForRecruitment(gm, nm, input);
      if (input.action === 'create') change.soldiers = input.soldiers;
      else if (targetArmy) {
        // 由绝对额换算成零或负增量时，写口也须落到这同一支军，不能重新按名取首军。
        if (targetArmy.id != null && String(targetArmy.id).trim()) armyOpts.armyId = String(targetArmy.id);
        else if (api.findArmyForAIChange(gm, nm) !== targetArmy) return { ok: false, reason: '同名军无唯一军号，未改兵额·' + nm };
        change.soldiers_delta = Number(input.soldiers) - Number(targetArmy.soldiers != null ? targetArmy.soldiers : targetArmy.strength || 0);
      } else return { ok: false, reason: '未找到需要设定兵力的军队·' + nm };
    }
    if ((input.soldiersDelta != null && !isFinite(Number(input.soldiersDelta))) || (input.soldiers != null && (!isFinite(Number(input.soldiers)) || Number(input.soldiers) < 0))) return { ok: false, reason: '兵额须为有效非负数，增减须为有效数值' };
    if (input.location != null) change.location = input.location;          // 调动移防
    if (input.commander != null) change.commander = input.commander;       // 改将
    if (input.state != null) change.state = input.state;                   // 解散='disbanded' 等
    if (input.faction != null) change.faction = input.faction;
    var res; try { res = fn(change, armyOpts); } catch (e) { _recordFail(gm, 'army', nm, 'engine 异常:' + (e && e.message)); return { ok: false, reason: 'engine 异常:' + (e && e.message) }; }
    if (res && res.ok === false) { _recordFail(gm, 'army', nm, res.reason || '军令失败'); return { ok: false, reason: res.reason || '军令失败' }; }
    if (res && res.lossReceipt && (res.lossReceipt.reason || res.lossReceipt.duplicate)) {
      delete change.soldiers_delta;
      if (res.lossReceipt.reason) {
        _recordFail(gm, 'army', nm, res.lossReceipt.reason);
        if (!res.changed) return { ok:false, reason:res.lossReceipt.reason };
      }
    }
    if (res && res.changed === false) return { ok: true, changed: false, path: 'armies/' + nm };
    _report(gm, { type: 'change', path: 'armies/' + nm, new: _brief(change), reason: (input.reason || '') + '·军令', turn: gm.turn || 0, _agent: true, _op: 'army' });
    if (res && res.lossReceipt && res.lossReceipt.reason) {
      return { ok:true, partial:true, changed:true, verified:false, path:'armies/' + nm, reason:res.lossReceipt.reason };
    }
    return { ok: true, path: 'armies/' + nm };
  }

  function _semBattle(gm, input) {
    var ms = root.MilitarySystems, br = input && input.battleResult;
    if (!gm || !ms || !ms.validateBattleResult || !br || !br.battleId) return { ok: false, reason: '须提供唯一battleId和完整battleResult，且军事引擎须已加载' };
    br = Object.assign({}, br); delete br._fromTactical; delete br._spoilsDone; delete br._retreatDone; // 模型不能伪装战术回填绕过亲征
    var validation = ms.validateBattleResult(br, gm);
    if (!validation.ok) return { ok: false, reason: validation.errors.join('；') };
    var before = (gm._pendingAbstractBattles || []).some(function(old) { return old && old.battleId === br.battleId; });
    var result = ms.applyBattleResult(br, gm);
    if (!result || (!result.ok && !result.deferred)) return { ok: false, reason: result && result.reason || '战斗未登记' };
    var changed = !before && !result.duplicate;
    if (changed) _report(gm, { type: 'military', path: 'battleHistory/' + br.battleId, reason: result.deferred ? '战斗已登记，待亲征/委任裁决；不得再扣同场伤亡或先改占领' : '战果已结算', turn: gm.turn || 0, _agent: true, _op: 'battle' });
    return { ok: true, changed: changed, deferred: !!result.deferred, path: 'battleHistory/' + br.battleId };
  }

  // ── ③ 外交战和(宣战/议和/邦交)·复用 declareWar/endWar/setFactionRelation(canonical)──
  function _semDiplomacy(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var action = String((input && input.action) || '').toLowerCase();
    if (/declare|宣战|war$/.test(action)) {
      var fnW = root.declareWar; if (typeof fnW !== 'function') { _recordFail(gm, 'diplomacy', '', 'declareWar 未加载'); return { ok: false, reason: 'declareWar 未加载' }; }
      if (!input.attacker || !input.defender) return { ok: false, reason: '宣战缺 attacker/defender(势力名)' };
      var rw; try { rw = fnW(input.attacker, input.defender, input.casusBelli || 'none'); } catch (e) { return { ok: false, reason: 'engine 异常:' + (e && e.message) }; }
      if (rw && rw.success === false) { _recordFail(gm, 'diplomacy', input.attacker, rw.message || '宣战失败'); return { ok: false, reason: rw.message || '宣战失败' }; }
      _report(gm, { type: 'change', path: 'activeWars', new: input.attacker + '→' + input.defender + '(宣战)', reason: (input.reason || '') + '·宣战', turn: gm.turn || 0, _agent: true, _op: 'declare_war' });
      return { ok: true };
    }
    if (/peace|议和|停战|end/.test(action)) {
      var fnE = root.endWar; if (typeof fnE !== 'function') { _recordFail(gm, 'diplomacy', '', 'endWar 未加载'); return { ok: false, reason: 'endWar 未加载' }; }
      var warId = input.warId;
      if (!warId && input.attacker && input.defender) { var w = (gm.activeWars || []).find(function (x) { return x && ((x.attacker === input.attacker && x.defender === input.defender) || (x.attacker === input.defender && x.defender === input.attacker)); }); warId = w && w.id; }
      if (!warId) return { ok: false, reason: '议和缺 warId(或 attacker+defender 定位现有战争)' };
      try { fnE(warId); } catch (e) { return { ok: false, reason: 'engine 异常:' + (e && e.message) }; }
      _report(gm, { type: 'change', path: 'activeWars', new: '议和·' + warId, reason: (input.reason || '') + '·议和', turn: gm.turn || 0, _agent: true, _op: 'make_peace' });
      return { ok: true };
    }
    if (/relation|邦交|态度|stance/.test(action)) {
      var fnR = root.setFactionRelation; if (typeof fnR !== 'function') { _recordFail(gm, 'diplomacy', '', 'setFactionRelation 未加载'); return { ok: false, reason: 'setFactionRelation 未加载' }; }
      if (!input.from || !input.to) return { ok: false, reason: '设邦交缺 from/to(势力名)' };
      var patch = {}; if (input.value != null) patch.value = input.value; if (input.delta != null) patch.delta = input.delta; if (input.type) patch.type = input.type; if (input.reason) patch.reason = input.reason;
      if (patch.value == null && patch.delta == null && !patch.type) return { ok: false, reason: '设邦交需 value/delta/type 至少一项' };
      try { fnR(input.from, input.to, patch, { mirror: input.mirror !== false }); } catch (e) { return { ok: false, reason: 'engine 异常:' + (e && e.message) }; }
      _report(gm, { type: 'change', path: 'factionRelations/' + input.from + '-' + input.to, new: _brief(patch), reason: (input.reason || '') + '·邦交', turn: gm.turn || 0, _agent: true, _op: 'set_relation' });
      return { ok: true };
    }
    return { ok: false, reason: '未知外交 action(declare_war 宣战 / make_peace 议和 / set_relation 设邦交)' };
  }

  // 区划树查找(adminHierarchy 递归·按名/id)·返回 {div, parentArr, idx}
  // 只认游戏里那份区划（GM.adminHierarchy·2026-11-15 区划只留一份）：营造结算、算税都读它，
  // 剧本库那份（P）只给开局与编辑器，写工具不落那边。
  function _adminSources(gm) {
    var srcs = [];
    function add(ah, label) {
      if (!ah || typeof ah !== 'object' || !Object.keys(ah).length) return;
      if (srcs.some(function (s) { return s.ah === ah; })) return;
      srcs.push({ ah: ah, label: label });
    }
    // 区划只留游戏里那份（GM），剧本库那份只给开局与编辑器（2026-11-15）：写工具只落游戏那份
    add(gm && gm.adminHierarchy, 'GM.adminHierarchy');
    add(root.GM && root.GM.adminHierarchy, 'root.GM.adminHierarchy');
    return srcs;
  }
  function _walkDivInRoot(ah, name, label) {
    var key = String(name); var found = null;
    function rec(list, label) {
      if (!Array.isArray(list) || found) return;
      for (var i = 0; i < list.length; i++) {
        var d = list[i]; if (!d) continue;
        if (String(d.name) === key || String(d.id) === key) { found = { div: d, parentArr: list, idx: i, source: label, sourceRoot: ah }; return; }
        rec(d.children || d.divisions || d.subDivisions, label); if (found) return;
      }
    }
    function walkRoot(ah, label) {
      if (found) return;
      if (Array.isArray(ah)) { rec(ah, label); return; }
      if (ah && (ah.name || ah.id || ah.divisions || ah.children || ah.subDivisions || ah.subs)) {
        if (String(ah.name) === key || String(ah.id) === key) { found = { div: ah, parentArr: null, idx: -1, source: label, sourceRoot: ah }; return; }
        rec(ah.divisions || ah.children || ah.subDivisions || ah.subs, label);
        return;
      }
      Object.keys(ah).forEach(function (fk) {
        if (found) return;
        var node = ah[fk];
        rec(node && (node.divisions || node.children || node.subDivisions || node.subs), label);
      });
    }
    walkRoot(ah, label);
    return found;
  }
  function _walkDiv(gm, name) {
    var found = null;
    _adminSources(gm).forEach(function (src) {
      if (!found) found = _walkDivInRoot(src.ah, name, src.label);
    });
    return found;
  }
  function _childrenOf(div, create) {
    if (!div || typeof div !== 'object') return null;
    if (Array.isArray(div.children)) return div.children;
    if (Array.isArray(div.divisions)) return div.divisions;
    if (Array.isArray(div.subDivisions)) return div.subDivisions;
    if (Array.isArray(div.subs)) return div.subs;
    if (create) return (div.children = []);
    return null;
  }
  function _containsDiv(rootDiv, wanted) {
    if (!rootDiv || !wanted) return false;
    if (rootDiv === wanted) return true;
    var kids = _childrenOf(rootDiv, false) || [];
    for (var i = 0; i < kids.length; i++) if (_containsDiv(kids[i], wanted)) return true;
    return false;
  }
  function _treeSnapshot(rootObj) { try { return JSON.parse(JSON.stringify(rootObj)); } catch (_) { return null; } }
  function _restoreTree(rootObj, snap) {
    if (!rootObj || snap == null) return false;
    try {
      if (Array.isArray(rootObj)) { rootObj.splice.apply(rootObj, [0, rootObj.length].concat(snap)); return true; }
      Object.keys(rootObj).forEach(function(k) { delete rootObj[k]; });
      Object.keys(snap).forEach(function(k) { rootObj[k] = snap[k]; });
      return true;
    } catch (_) { return false; }
  }

  // ── ④ 建筑工程(兴工/拆毁)·兴工 push 工程(引擎 tick 自动完工入账)·拆毁复用 TM.BuildingWorks.revertBuilding(逆回经济效果)──
  function _semBuilding(gm, input, ctx) {
    if (!gm) return { ok: false, reason: '无存档' };
    var BO = TM.BuildingOrders, batch = ctx && ctx.input && ctx.input.buildingOrders;
    var managed = BO && batch && BO.matching(gm, root.P || {}, batch, input);
    if (input.requestId || input.decision || managed) {
      if (!BO || !batch) return { ok: false, reason: '营造案未从本回合原诏书提交' };
      var disposition = Object.assign({}, input, { requestId: input.requestId || managed.id, decision: input.decision || 'approve' });
      if (input.cost !== undefined) disposition.costActual = input.cost;
      if (input.turns !== undefined) disposition.timeActual = input.turns;
      var orderResult = BO.execute(gm, root.P || {}, batch, disposition, !!ctx.input._agentModeSelected);
      if (orderResult.ok && orderResult.changed) _report(gm, { type: 'change', path: 'building-order.' + disposition.requestId, new: '已落账开工', reason: input.reason || '原诏书营造核办', turn: gm.turn || 0, _agent: true });
      orderResult.verified = !!orderResult.ok; return orderResult;
    }
    var action = String((input && input.action) || 'start').toLowerCase();
    var region = input && input.region;
    if (!region) return { ok: false, reason: '缺 region(地块名)' };
    var hit = _walkDiv(gm, region);
    if (!hit) { _recordFail(gm, 'building', region, '未找到地块'); return { ok: false, reason: '未找到地块:' + region + '(区划树中无此名)' }; }
    var div = hit.div;
    if (/start|开建|兴工|build/.test(action)) {
      if (!input.name) return { ok: false, reason: '兴工缺 name(工程名)' };
      if (!Array.isArray(div.buildings)) div.buildings = [];
      var turns = Math.max(1, parseInt(input.turns, 10) || 3);
      if (div.buildings.some(function(b) { return b && b.name === input.name; })) return { ok: false, reason: '同名工程已存在:' + input.name };
      var cost = Math.max(0, Number(input.cost) || 0);
      var CBA = TM.CustomBuildAgent || root.CustomBuildAgent;
      var building, spent = null, adapter = 'compat-building-ledger';
      if (CBA && typeof CBA.approveBuild === 'function') {
        var approved;
        try {
          approved = CBA.approveBuild(region, {
            feasibility: '合理', costActual: cost, timeActual: turns,
            effectsStructured: (input.effectsStructured && typeof input.effectsStructured === 'object') ? input.effectsStructured : null,
            judgedEffects: input.judgedEffects || '', reason: input.reason || '国师推演兴工'
          }, {
            name: input.name, category: input.category || '营建', description: input.description || ''
          }, { P: root.P || {}, GM: gm, div: div });
        } catch (e) { approved = { ok: false, reason: 'approveBuild 异常:' + ((e && e.message) || e) }; }
        if (!approved || !approved.ok || !approved.building) return { ok: false, reason: '正式兴工账拒绝:' + ((approved && approved.reason) || 'unknown') };
        building = approved.building;
        spent = approved.spent || null;
        adapter = 'CustomBuildAgent.approveBuild';
      } else {
        // 兼容极简剧本/Node smoke；正式游戏完整加载时必走上方领域入口。
        building = { name: input.name, status: 'building', costActual: cost, remainingTurns: turns, startTurn: gm.turn || 0, timeActual: turns, level: Number(input.level) || 1, description: input.description || '', effectsStructured: (input.effectsStructured && typeof input.effectsStructured === 'object') ? input.effectsStructured : null, _agent: true, _viaAgent: true };
        div.buildings.push(building);
      }
      building.level = Number(input.level) || building.level || 1;
      building._agent = true;
      _report(gm, { type: 'change', path: 'div(' + region + ').buildings', new: input.name + '(兴工·' + turns + '回合)', reason: (input.reason || '') + '·兴工', turn: gm.turn || 0, _agent: true, _op: 'building_start' });
      return { ok: true, region: region, name: input.name, building: building, spent: spent, adapter: adapter };
    }
    if (/demolish|拆|罢|cancel|撤/.test(action)) {
      if (!input.name || !Array.isArray(div.buildings)) return { ok: false, reason: '缺 name 或该地无工程' };
      var idx = -1; for (var i = 0; i < div.buildings.length; i++) { if (div.buildings[i] && div.buildings[i].name === input.name) { idx = i; break; } }
      if (idx < 0) return { ok: false, reason: '未找到工程:' + input.name };
      var bld = div.buildings[idx];
      var revFn = root.TM && root.TM.BuildingWorks && root.TM.BuildingWorks.revertBuilding;
      var needsRevert = !!(bld && (bld.appliedDelta || bld.appliedTurn != null || bld._globalRuleSpec || bld.status === 'completed' || bld.status === 'damaged'));
      if (needsRevert && typeof revFn !== 'function') return { ok: false, reason: '拆毁需逆回已完工效果，但 BuildingWorks.revertBuilding 未加载' };
      if (typeof revFn === 'function') {
        try { revFn(div, bld); }
        catch (e) { return { ok: false, reason: '拆毁逆回失败:' + ((e && e.message) || e) }; }
      }  // 未完工也调用，以撤销可能存在的制度桥接状态；领域函数自身幂等。
      div.buildings.splice(idx, 1);
      _report(gm, { type: 'change', path: 'div(' + region + ').buildings', old: input.name, new: '(拆毁)', reason: (input.reason || '') + '·拆毁', turn: gm.turn || 0, _agent: true, _op: 'building_demolish' });
      return { ok: true, region: region, name: input.name };
    }
    return { ok: false, reason: '未知 action(start 兴工 / demolish 拆毁)' };
  }

  // ── ① 行政区划改制(设府/废县/改隶/升降)·无引擎·裸改 adminHierarchy(谨慎·只放行安全字段)──
  function _semDivision(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var action = String((input && input.action) || 'modify').toLowerCase();
    var region = input && input.region;
    if (/modify|改|改制|改隶|升|降/.test(action)) {
      if (!region) return { ok: false, reason: '缺 region' };
      var hit = _walkDiv(gm, region);
      if (!hit) return { ok: false, reason: '未找到地块:' + region };
      var fields = (input && input.fields) || {};
      var allow = ['name', 'regionType', 'level', 'governor', 'note', 'specialCulture'];  // parentId 由真实改隶事务单独处理
      var requested = allow.some(function(f) { return fields[f] !== undefined; }) || fields.parentId !== undefined;
      if (!requested) return { ok: false, reason: '无可改字段(fields 支持:' + allow.concat(['parentId']).join('/') + ')' };
      if (fields.name && fields.name !== hit.div.name) {
        var duplicate = _walkDivInRoot(hit.sourceRoot, fields.name, hit.source);
        if (duplicate && duplicate.div !== hit.div) return { ok: false, reason: '区划名已存在:' + fields.name };
      }
      // 府州改隶到别的省道（通志一期 S6）：地图地块与省道登记要跟着改，交给改隶写口三处同步；
      // 写口不认可（非本方省道、首府改出等）就一处都不改。县改隶到别的府等其余情形照旧只改行政树。
      var DR = root.TM && root.TM.DivisionReassign, reassign = null;
      if (fields.parentId !== undefined && DR) {
        var planned = DR.plan(region, fields.parentId, { gm: gm });
        if (planned.applies && !planned.ok) return { ok: false, reason: '改隶不可行:' + planned.reason };
        if (planned.applies) reassign = planned;
      }
      var dest = null;
      if (fields.parentId !== undefined && !reassign) {
        if (!hit.parentArr) return { ok: false, reason: '根区划不可改隶' };
        dest = _walkDivInRoot(hit.sourceRoot, fields.parentId, hit.source);
        if (!dest) return { ok: false, reason: '改隶上级不存在:' + fields.parentId };
        if (_containsDiv(hit.div, dest.div)) return { ok: false, reason: '不可改隶到自身或下级区划' };
      }
      var snap = _treeSnapshot(hit.sourceRoot);
      if (!snap) return { ok: false, reason: '区划事务快照失败' };
      var changed = [];
      try {
        allow.forEach(function (f) {
          if (fields[f] !== undefined && !_sameValue(hit.div[f], fields[f])) { hit.div[f] = fields[f]; changed.push(f + '=' + fields[f]); }
        });
        if (dest) {
          hit.parentArr.splice(hit.idx, 1);
          var destList = _childrenOf(dest.div, true);
          destList.push(hit.div);
          hit.div.parentId = dest.div.id || dest.div.name;
          changed.push('parentId=' + hit.div.parentId);
        }
        var finalName = hit.div.name || region;
        var verifiedHit = _walkDivInRoot(hit.sourceRoot, finalName, hit.source);
        if (!verifiedHit || verifiedHit.div !== hit.div) throw new Error('postcondition:目标区划不可达');
        if (dest && (_childrenOf(dest.div, false) || []).indexOf(hit.div) < 0) throw new Error('postcondition:改隶未落地');
        // 省道改隶放在最后：写口自己失败会先撤回三处，这里再撤回上面的字段改动；它成功之后不再有会失败的步骤
        var moved = reassign ? DR.apply(region, fields.parentId, { gm: gm, reason: input.reason }) : null;
        if (moved && !moved.ok) throw new Error(moved.reason);
        if (moved) changed.push('改隶=' + moved.from.label + '→' + moved.to.label + (moved.enclave ? '(成飞地)' : ''));
      } catch (e) {
        _restoreTree(hit.sourceRoot, snap);
        return { ok: false, reason: '区划事务回滚:' + ((e && e.message) || e) };
      }
      if (!changed.length) return { ok: true, changed: false, verified: true, region: region };
      _report(gm, { type: 'change', path: 'div(' + region + ')', new: changed.join(' '), reason: (input.reason || '') + '·区划改制', turn: gm.turn || 0, _agent: true, _op: 'division_modify' });
      return { ok: true, region: hit.div.name || region, adapter: moved ? 'TM.DivisionReassign' : 'adminHierarchy.transaction', warnings: moved ? moved.warnings : undefined };
    }
    if (/remove|废|裁|撤/.test(action)) {
      if (!region) return { ok: false, reason: '缺 region' };
      var hitR = _walkDiv(gm, region);
      if (!hitR) return { ok: false, reason: '未找到地块:' + region };
      if (!hitR.parentArr || hitR.idx < 0) return { ok: false, reason: '根区划不可废除' };
      var occupied = ((_childrenOf(hitR.div, false) || []).length > 0) || (Array.isArray(hitR.div.buildings) && hitR.div.buildings.length > 0);
      if (occupied && input.force !== true) return { ok: false, reason: '区划仍有下级或建筑；如确需级联废除须 force=true' };
      var snapR = _treeSnapshot(hitR.sourceRoot);
      if (!snapR) return { ok: false, reason: '区划事务快照失败' };
      try {
        hitR.parentArr.splice(hitR.idx, 1);
        if (_walkDivInRoot(hitR.sourceRoot, region, hitR.source)) throw new Error('postcondition:废除后仍可达');
      } catch (e) { _restoreTree(hitR.sourceRoot, snapR); return { ok: false, reason: '区划事务回滚:' + ((e && e.message) || e) }; }
      _report(gm, { type: 'change', path: 'div(' + region + ')', old: region, new: '(废除)', reason: (input.reason || '') + '·废区划', turn: gm.turn || 0, _agent: true, _op: 'division_remove' });
      return { ok: true, region: region };
    }
    if (/add|设|增|置/.test(action)) {
      if (!input || !input.name) return { ok: false, reason: '设区划缺 name' };
      var parentHit = input.parent ? _walkDiv(gm, input.parent) : null;
      if (!parentHit) return { ok: false, reason: '设区划需 parent(上级地块名·须存在)' };
      if (_walkDivInRoot(parentHit.sourceRoot, input.name, parentHit.source)) return { ok: false, reason: '区划名已存在:' + input.name };
      var snapA = _treeSnapshot(parentHit.sourceRoot);
      if (!snapA) return { ok: false, reason: '区划事务快照失败' };
      var pd = parentHit.div; var plist = _childrenOf(pd, true);
      var newDiv = { name: input.name, regionType: input.regionType || 'county', level: input.level || 3, parentId: pd.id || pd.name, _agent: true };
      try {
        plist.push(newDiv);
        var addHit = _walkDivInRoot(parentHit.sourceRoot, input.name, parentHit.source);
        if (!addHit || addHit.div !== newDiv) throw new Error('postcondition:新区划不可达');
      } catch (e) { _restoreTree(parentHit.sourceRoot, snapA); return { ok: false, reason: '区划事务回滚:' + ((e && e.message) || e) }; }
      _report(gm, { type: 'change', path: 'div(' + input.parent + ').children', new: input.name + '(新设)', reason: (input.reason || '') + '·设区划', turn: gm.turn || 0, _agent: true, _op: 'division_add' });
      return { ok: true, region: input.name };
    }
    return { ok: false, reason: '未知 action(modify 改制 / add 设 / remove 废)' };
  }

  // ── 人物所在地(移驻/在途)·软字段 ch.location/_travelTo(渲染"现居X·正往Y") ──
  function _semMoveChar(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var nm = input && input.name;
    if (!nm) return { ok: false, reason: '缺 name(人物名)' };
    var loc = input && input.location;
    if (loc == null || loc === '') return { ok: false, reason: '缺 location(目的地)' };
    var ch = (gm.chars || []).filter(function (c) { return c && c.name === nm; })[0];
    if (!ch) { _recordFail(gm, 'move_char', nm, '未找到人物'); return { ok: false, reason: '未找到人物:' + nm }; }
    var old = ch.location || '';
    loc = String(loc).slice(0, 60);
    // 两头都在地图上就真走这段路；对不上地图的：说在途就算在途，说已抵就到
    var _moved = typeof root._tmMoveCharToward === 'function' ? root._tmMoveCharToward(ch, loc, input.reason || '', { traveling: !!input.traveling }) : '';
    if (!_moved) {
      if (input.traveling) { ch._travelTo = loc; }               // 在途:现居不变·正往 loc
      else { ch.location = loc; ch._travelTo = ''; }
    } else if (_moved === 'arrived') { ch._travelTo = ''; }
    if (root.TMMapLocations) root.TMMapLocations.sync(ch, 'character', gm);               // 已抵:现居 loc
    ch._changed = true;
    _report(gm, { type: 'change', path: 'chars/' + nm + '/location', old: old, new: (input.traveling ? ('(正往)' + loc) : loc), reason: (input.reason || '') + (input.traveling ? '·启程' : '·移驻'), turn: gm.turn || 0, _agent: true, _op: 'move_character' });
    return { ok: true, path: 'chars/' + nm + '/location', old: old, new: loc };
  }

  // ── 迁都·朝廷 GM.capital(+_capitalHistory·镜像 apply move_capital) / 某势力 fac.capital ──
  function _semCapital(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var cap = input && (input.capital || input.to);
    if (!cap) return { ok: false, reason: '缺 capital(新都名)' };
    cap = String(cap).slice(0, 40);
    if (input.faction) {                                          // 某势力迁都
      var fac = (gm.facs || []).filter(function (f) { return f && (f.name === input.faction || f.id === input.faction); })[0];
      if (!fac) { _recordFail(gm, 'capital', input.faction, '未找到势力'); return { ok: false, reason: '未找到势力:' + input.faction }; }
      var oldF = fac.capital || '';
      if (oldF === cap) return { ok: false, reason: '已是该势力之都' };
      fac.capital = cap;
      _report(gm, { type: 'change', path: 'facs/' + fac.name + '/capital', old: oldF, new: cap, reason: (input.reason || '') + '·迁都', turn: gm.turn || 0, _agent: true, _op: 'relocate_capital' });
      return { ok: true, path: 'facs/' + fac.name + '/capital', old: oldF, new: cap };
    }
    var oldC = gm.capital || gm._capital || '';                   // 朝廷迁都
    if (oldC === cap) return { ok: false, reason: '已是国都' };
    if (!Array.isArray(gm._capitalHistory)) gm._capitalHistory = [];
    gm._capitalHistory.push({ turn: gm.turn || 0, from: oldC, to: cap, reason: input.reason || '迁都', _agent: true });
    gm.capital = cap;
    gm._capital = cap;
    _report(gm, { type: 'change', path: 'capital', old: oldC, new: cap, reason: (input.reason || '') + '·迁都', turn: gm.turn || 0, _agent: true, _op: 'relocate_capital' });
    return { ok: true, path: 'capital', old: oldC, new: cap };
  }

  // ── 地块易主→变色·复用 canonical setMapRegionOwner(tm-map-system.js·改 owner+color+ownerHistory+turnChanges.map+updateMapColors 重绘) ──
  function _semRegionOwner(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var region = input && (input.region || input.regionId || input.regionName);
    if (!region) return { ok: false, reason: '缺 region(地块名/id)' };
    var newOwner = input && (input.newOwner || input.owner || input.toFaction);
    if (!newOwner) return { ok: false, reason: '缺 newOwner(新归属势力)' };
    var fn = root.setMapRegionOwner;
    if (typeof fn !== 'function') { _recordFail(gm, 'region_owner', region, 'setMapRegionOwner 未加载'); return { ok: false, reason: 'setMapRegionOwner 未加载(地图系统未就绪)' }; }
    var res;
    try { res = fn(region, newOwner, { reason: input.reason || '领地易主' }); }
    catch (e) { _recordFail(gm, 'region_owner', region, 'engine 异常:' + (e && e.message)); return { ok: false, reason: 'engine 异常:' + (e && e.message) }; }
    if (!res) { _recordFail(gm, 'region_owner', region, '未找到地块'); return { ok: false, reason: '未找到地块:' + region + '(地图区域无此名)' }; }
    var _newName = (res && (res.ownerName || res.factionName || res.owner)) || newOwner;
    _report(gm, { type: 'change', path: 'map/' + (res.name || region) + '/owner', new: _newName, reason: (input.reason || '') + '·地块易主(变色)', turn: gm.turn || 0, _agent: true, _op: 'change_region_owner' });
    return { ok: true, path: 'map/' + (res.name || region) + '/owner', new: _newName };
  }

  // ── 地块状态:按名(_walkDiv)改区划软状态(民心/繁荣)·这些 engine-first 后写为本回合最终值·下回合引擎从此演化 ──
  //   命门:只放行软状态(AI 推演直接影响)·人口(div.population 对象·人口引擎管)/财赋(div.fiscal·财政引擎账)/聚合派生字段不在此·那些走专用工具或由引擎结算·勿直改(会被重算覆盖)。
  var _REGION_SOFT = { minxin: [0, 100], minxinLocal: [0, 100], prosperity: [0, 100] };
  function _semRegionState(gm, input) {
    if (!gm) return { ok: false, reason: '无存档' };
    var region = input && (input.region || input.regionName);
    if (!region) return { ok: false, reason: '缺 region(地块名)' };
    var field = input && input.field;
    if (!field || !_REGION_SOFT[field]) return { ok: false, reason: 'field 须为软状态之一:' + Object.keys(_REGION_SOFT).join('/') + '(民心 minxin/繁荣 prosperity·人口/财赋/军备等引擎账请用专用工具·勿直改)' };
    var hit = _walkDiv(gm, region);
    if (!hit) { _recordFail(gm, 'region_state', region, '未找到地块'); return { ok: false, reason: '未找到地块:' + region + '(区划树中无此名)' }; }
    var div = hit.div;
    var rng = _REGION_SOFT[field];
    var old = (typeof div[field] === 'number') ? div[field] : null;
    var nv;
    if (input.delta != null) { var base = (old == null) ? 60 : old; nv = base + Number(input.delta); }
    else if (input.value != null) { nv = Number(input.value); }
    else return { ok: false, reason: '需 value(设为) 或 delta(增减) 之一' };
    if (isNaN(nv) || !isFinite(nv)) return { ok: false, reason: '值非法(NaN/Inf)' };
    nv = Math.max(rng[0], Math.min(rng[1], Math.round(nv)));
    div[field] = nv;
    if (field === 'minxin' && typeof div.minxinLocal === 'number') div.minxinLocal = nv;        // 民心同步本地账
    if (field === 'minxinLocal' && typeof div.minxin === 'number') div.minxin = nv;
    _report(gm, { type: 'change', path: 'div(' + region + ').' + field, old: old, new: nv, reason: (input.reason || '') + '·地块状态', turn: gm.turn || 0, _agent: true, _op: 'adjust_region_state' });
    return { ok: true, path: 'div(' + region + ').' + field, old: old, new: nv };
  }

  // ── 通用守护写工具(3) + 语义写工具(4·硬核账走引擎) + 删除(1) ──
  function _semSocial(gm, input, kind) {
    if (!gm || !TM.SocialFormation) return {ok:false,reason:'新群体登记模块未加载'};
    var out = kind === 'party' ? TM.SocialFormation.createParty(gm,input,{source:'agent.form_party'}) : TM.SocialFormation.createClass(gm,input,{source:'agent.emerge_class'});
    if (out.ok && out.changed) _report(gm,{type:kind+'_create',path:out.path,new:out.entity.name,reason:input.reason,turn:gm.turn||0,_agent:true,_op:kind==='party'?'form_party':'emerge_class'});
    return out;
  }
  function _semOfficeCreate(gm,input) {
    if (!gm || !TM.OfficeCreation || typeof root.applyReformToTree !== 'function') return {ok:false,reason:'官制创建入口未加载'};
    var change = TM.OfficeCreation.normalize(input);
    if (!change) return {ok:false,reason:'action须为create_department或create_position'};
    var plan = TM.OfficeCreation.prepare(gm.officeTree || [],change);
    if (!plan.ok) return {ok:false,reason:plan.summary};
    if (plan.unchanged) return {ok:true,changed:false,path:'officeTree/'+(plan.node.id||plan.node.name)};
    if (typeof root.officeFlagOn === 'function' && root.officeFlagOn('officeReformAdjudicationEnabled') && typeof root.enqueuePendingReform === 'function') {
      var queued=root.enqueuePendingReform(gm,change);
      if (queued) _report(gm,{type:'office_creation_pending',path:'officeTree/'+plan.node.name,reason:input.reason||'设署设职待议',turn:gm.turn||0,_agent:true,_op:'create_office'});
      return {ok:true,changed:!!queued,deferred:true,verified:false,path:'officeTree/'+plan.node.name,summary:'设署设职方案已进入既有审批流程，尚未开设或任命'};
    }
    var result=root.applyReformToTree(gm,change);
    if (result.applied) _report(gm,{type:'office_create',path:'officeTree/'+(result.nodeId||plan.node.name),reason:input.reason||result.summary,turn:gm.turn||0,_agent:true,_op:'create_office'});
    return {ok:!!(result.applied||result.unchanged),changed:!!result.applied,reason:result.summary,path:'officeTree/'+(result.nodeId||plan.node.name)};
  }

  // 诏令效力判定：与主推演 edict_feedback 里的效力字段共用 TM.EdictEfficacy.judge 这一个落账口
  function _semJudgeEdict(gm, input) {
    if (!TM.EdictEfficacy) return { ok: false, reason: '诏令效力模块未加载' };
    var tracker = (gm && Array.isArray(gm._edictTracker)) ? gm._edictTracker : [];
    var edict = tracker.find(function (e) { return e && e.id === input.edictId; });
    if (!edict) return { ok: false, reason: '找不到诏令 ' + input.edictId + '，须用【现行诏制】或本回合诏令里的 edictId' };
    var path = '_edictTracker.' + input.edictId + '.efficacy';
    var changes = TM.EdictEfficacy.judge(gm, edict, input);
    if (!changes.length) return { ok: true, changed: false, path: path };
    _report(gm, { type: 'edict_efficacy', path: path, changes: changes, reason: input.reason || '', turn: gm.turn || 0, _agent: true, _op: 'judge_edict' });
    return { ok: true, changed: true, path: path, new: changes };
  }

  var DEFS = [
    {"name":"form_party","description":"登记本局实际形成的新党派。需要在册领袖/成员或已有阶层社会基础，以及本局形成依据。不能用push_field向parties追加。","parameters":{"type":"object","properties":{"name":{"type":"string"},"leader":{"type":"string"},"members":{"type":"array","items":{"type":"string"}},"ideology":{"type":"string"},"currentAgenda":{"type":"string"},"influence":{"type":"number"},"crossFaction":{"type":"boolean"},"socialBase":{"type":"array","items":{"type":"object","properties":{"class":{"type":"string"},"affinity":{"type":"number"}},"required":["class"]}},"reason":{"type":"string"}},"required":["name","reason"]}},
    {"name":"emerge_class","description":"登记经济与社会演化已形成的新阶层。给出经济基础和来源；人口不凭空产生，只有明确fromClass和populationCount才从旧人口账转入。","parameters":{"type":"object","properties":{"name":{"type":"string"},"economicRole":{"type":"string"},"origin":{"type":"string"},"fromClass":{"type":"string"},"populationCount":{"type":"integer","minimum":0},"populationKeys":{"type":"array","items":{"type":"string"}},"representativeNpcs":{"type":"array","items":{"type":"string"}},"demands":{"type":"string"},"size":{"type":"string"},"reason":{"type":"string"}},"required":["name","economicRole","reason"]}},
    {"name":"create_office","description":"设立新部门或在已有部门增设新官职，走正式官制创建/审批，不自动任命。action=create_department/create_position；dept部门名，position官职名，parentDept可指定上级。","parameters":{"type":"object","properties":{"action":{"type":"string","enum":["create_department","create_position"]},"dept":{"type":"string"},"position":{"type":"string"},"parentDept":{"type":"string"},"rank":{"type":"string"},"establishedCount":{"type":"integer","minimum":1},"positions":{"type":"array","items":{"type":"object","properties":{"name":{"type":"string"},"rank":{"type":"string"},"establishedCount":{"type":"integer"},"duties":{"type":"string"}},"required":["name"]}},"reason":{"type":"string"}},"required":["action","dept","reason"]}},
    { name: 'set_field', description: '设置存档任意字段为新值(路径化)。如 path="chars.0.mood" value="忧"。用于剧情/心境/关系等软字段。【勿用于国库/任职等硬核结构化账·那些用 adjust_treasury/appoint_official】', parameters: { type: 'object', properties: { path: { type: 'string' }, value: { description: '新值·任意类型(数/串/对象/数组)' }, reason: { type: 'string', description: '推演依据·会进回合报告' } }, required: ['path', 'value'] } },
    { name: 'adjust_field', description: '对数值字段增减(在原值上 +delta)。如 path="minxin" delta=-5。用于软数值。【国库增减用 adjust_treasury·勿裸改 guoku】', parameters: { type: 'object', properties: { path: { type: 'string' }, delta: { type: 'number' }, reason: { type: 'string', description: '推演依据·会进回合报告' } }, required: ['path', 'delta'] } },
    { name: 'push_field', description: '向已声明的事件日志 evtLog 追加一项，value 必须是 {turn?,type?,text,time?} 且 text 非空。人物/战争/奏疏/灾害等集合必须用对应领域工具。', parameters: { type: 'object', properties: { path: { type: 'string', description: '当前只允许 evtLog' }, value: { type: 'object', properties: { turn: { type: 'integer', minimum: 0 }, type: { type: 'string' }, text: { type: 'string' }, time: { type: 'string' } }, required: ['text'], additionalProperties: false }, reason: { type: 'string', description: '推演依据·会进回合报告' } }, required: ['path', 'value'] } },
    // ── 语义写工具:硬核结构化账走真引擎(裸 path 写会落错字段) ──
    { name: 'adjust_treasury', description: '增减国库或内帑(account=guoku/neitang，走财政引擎·正确记账+面板同步)。delta 负=支出(赈灾/赏赐/军费)·正=入账(贡赋/赔款/互市)。currency: money(默认)/grain/cloth。**改国库必须用此·勿用 set_field/adjust_field 裸改 guoku**。', parameters: { type: 'object', properties: { account: { type: 'string', enum: ['guoku','neitang'] }, delta: { type: 'number' }, currency: { type: 'string', description: 'money(默认)/grain/cloth' }, reason: { type: 'string', description: '推演依据·会进回合报告' } }, required: ['delta'] } },
    { name: 'appoint_official', description: '任命官员到某职位(走人事引擎·联动仕途/俸禄/公库/势力)。**改任职用此·勿裸改 chars**。', parameters: { type: 'object', properties: { name: { type: 'string', description: '人物名' }, position: { type: 'string', description: '官职' }, reason: { type: 'string' } }, required: ['name', 'position'] } },
    { name: 'dismiss_official', description: '罢免/去职某官员(走人事引擎·正确解绑公库/状态)。', parameters: { type: 'object', properties: { name: { type: 'string', description: '人物名' }, reason: { type: 'string' } }, required: ['name'] } },
    { name: 'remove_field', description: '删除数组中的一项(推演后果:部队覆灭/党派清洗/阶层消亡等，势力注销必须用 faction_dissolve)。path=数组路径(如 parties/classes/armies)·用 index(下标数字) 或 match(id/名称) 指定删哪项。**禁删玩家本人/玩家势力**·确属推演结果才删。', parameters: { type: 'object', properties: { path: { type: 'string' }, index: { type: 'number', description: '要删项的下标(与 match 二选一)' }, match: { type: 'string', description: '要删项的 id/名称(与 index 二选一)' }, reason: { type: 'string' } }, required: ['path'] } },
    { name: 'adjust_fiscal_item', description: '增/改/停/删收入支出流水项(开税源/砍军费/设年例·走财政引擎立即作用余额·勿裸改guoku)。kind=income/expense·action=add(默认)/update/stop/remove·target=guoku(默认)/neitang/province:地名·amount金额(增改需正)·recurring年例。', parameters: { type: 'object', properties: { kind: { type: 'string', description: 'income收入/expense支出' }, action: { type: 'string', description: 'add/update/stop/remove' }, target: { type: 'string', description: 'guoku/neitang/province:地名' }, name: { type: 'string', description: '项目名(如盐税/辽东军费)' }, category: { type: 'string' }, amount: { type: 'number' }, resource: { type: 'string', description: 'money(默认)/grain/cloth' }, recurring: { type: 'boolean' }, reason: { type: 'string' } }, required: ['kind'] } },
    // ── ② 军事指挥 ③ 外交战和(走真引擎) ──
    { name: 'resolve_battle', description: '登记实际发生的一场战斗，亲征开启时排队等待玩家裁决，否则结算。battleResult须含唯一battleId、胜败势力、真实攻守军队引用、伤亡，可含占领和将领命运。同场不可另用command_army扣伤亡或先改占领；行军/疾病损耗不是战斗。', parameters: { type: 'object', properties: { battleResult: { type: 'object', properties: { battleId: { type: 'string' }, winnerFactionId: { type: 'string' }, loserFactionId: { type: 'string' }, attackerArmyId: { type: 'string' }, defenderArmyId: { type: 'string' }, casualties: { type: 'object', properties: { attacker: { type: 'number' }, defender: { type: 'number' } } }, affectedArmies: { type: 'array', items: { type: 'object' } }, occupiedCityIds: { type: 'array', items: { type: 'string' } }, commanderFate: { type: 'object' } }, required: ['battleId','winnerFactionId','loserFactionId','attackerArmyId','defenderArmyId','casualties'] } }, required: ['battleResult'] } },
    { name: 'command_army', description: '军事指挥:募兵/调动/改将/创建/解散(走军队引擎·勿裸改armies)。armyName军名·同名须给armyId或faction·action=recruit募兵·soldiersDelta兵力增减·location移防·commander主将·action=create创建·state=disbanded解散。战损只交resolve_battle；独立减员用sourceKind:attrition和独立effectId。', parameters: { type: 'object', properties: { sourceKind: { type:'string' }, effectId: { type:'string' }, battleId: { type:'string' }, sourceBattleId: { type:'string' }, armyName: { type: 'string' }, armyId: { type: 'string' }, id: { type: 'string', description: '军号旧别名' }, factionId: { type: 'string' }, soldiersDelta: { type: 'number' }, soldiers: { type: 'number' }, location: { type: 'string' }, commander: { type: 'string' }, action: { type: 'string' }, state: { type: 'string' }, faction: { type: 'string' }, reason: { type: 'string' } }, required: ['armyName'] } },
    { name: 'diplomatic_action', description: '外交战和(走外交引擎·勿裸改activeWars/stance):action=declare_war宣战(attacker/defender·可casusBelli)/make_peace议和(warId 或 attacker+defender定位)/set_relation设邦交(from/to + value绝对值或delta增减或type关系)。', parameters: { type: 'object', properties: { action: { type: 'string', description: 'declare_war/make_peace/set_relation' }, attacker: { type: 'string' }, defender: { type: 'string' }, casusBelli: { type: 'string' }, warId: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, value: { type: 'number' }, delta: { type: 'number' }, type: { type: 'string' }, reason: { type: 'string' } }, required: ['action'] } },
    // ── ④ 建筑工程 ① 行政区划改制 ──
    { name: 'building_project', description: '原诏书营造案必须带 requestId、decision(approve/defer/reject)、reason，原案费用/工期/效果可引用，不另扣同笔国库。非营造案的世界自走工程仍用action=start/demolish + region地块名 + name工程名 + turns工期 + cost耗费。', parameters: { type: 'object', properties: { requestId: { type: 'string' }, decision: { type: 'string', enum: ['approve','defer','reject'] }, action: { type: 'string', description: 'start/demolish' }, region: { type: 'string', description: '地块名' }, name: { type: 'string', description: '工程名' }, turns: { type: 'number' }, cost: { type: 'number' }, level: { type: 'number' }, category: { type: 'string' }, description: { type: 'string' }, judgedEffects: { type: 'string' }, effectsStructured: { type: 'object' }, reason: { type: 'string' } }, anyOf: [{required:['requestId']},{required:['region']}] } },
    { name: 'restructure_division', description: '行政区划事务(设府/废县/真实改隶/升降):action=modify(fields:name/regionType/level/governor/改隶用parentId)/add(需parent)/remove。根区划不可废/改隶；含下级或建筑的区划默认不可废，明确级联时 force=true。府州改隶别的省道(道/路/布政司)：region 填府州名、fields.parentId 填目标省道名，会同步行政树、地图省道与省道登记；只许本势力省道之间改，首府暂不可改出，不接壤也可改(成飞地)。', parameters: { type: 'object', properties: { action: { type: 'string', description: 'modify/add/remove' }, region: { type: 'string' }, fields: { type: 'object', description: 'name/regionType/level/governor/parentId' }, parent: { type: 'string', description: 'add 上级地块名' }, name: { type: 'string', description: 'add 新区划名' }, regionType: { type: 'string' }, level: { type: 'number' }, force: { type: 'boolean', description: 'remove 时明确允许级联废除非空区划' }, reason: { type: 'string' } }, required: ['action'] } },
    // ── 舆地变迁:人物所在地 / 迁都 / 地块易主变色 ──
    { name: 'move_character', description: '更改人物所在地(移驻/赴任/在途)。name 人物名·location 目的地名(写地图上的州府地名·「军中」「路上」不是地方)·traveling=true 则记"正往(在途未到)"、false(默认)记"现居(已抵)"。用于人物因任职/出征/流放/还朝而移动。', parameters: { type: 'object', properties: { name: { type: 'string', description: '人物名' }, location: { type: 'string', description: '目的地(地名)' }, traveling: { type: 'boolean', description: 'true=在途未到/false=已抵(默认)' }, reason: { type: 'string' } }, required: ['name', 'location'] } },
    { name: 'relocate_capital', description: '迁都。capital 新都名。不带 faction=朝廷迁都(写 GM.capital + _capitalHistory);带 faction=某势力迁都(写 fac.capital)。用于推演出迁都/陪都/势力易治所之事。', parameters: { type: 'object', properties: { capital: { type: 'string', description: '新都名' }, faction: { type: 'string', description: '可选·某势力名(缺=朝廷)' }, reason: { type: 'string' } }, required: ['capital'] } },
    { name: 'change_region_owner', description: '地块易主→地图变色(走 canonical setMapRegionOwner·改 owner + 颜色 + 易主史 + turnChanges + 重绘地图)。region 地块名·newOwner 新归属势力名。用于推演出攻占/割让/归附/叛附致领地所有者变迁。', parameters: { type: 'object', properties: { region: { type: 'string', description: '地块名/id' }, newOwner: { type: 'string', description: '新归属势力名' }, reason: { type: 'string' } }, required: ['region', 'newOwner'] } },
    { name: 'adjust_region_state', description: '改地块软状态(按地块名定位):民心 minxin / 繁荣 prosperity(0-100)。value 设为定值 或 delta 增减。用于推演出某地兵燹/灾荒/善政致民心繁荣升降。【人口/财赋/军备等硬核账由引擎结算·勿用此·那些用 adjust_fiscal_item/command_army 等或交给引擎】。', parameters: { type: 'object', properties: { region: { type: 'string', description: '地块名' }, field: { type: 'string', description: 'minxin 民心 / minxinLocal / prosperity 繁荣' }, value: { type: 'number', description: '设为定值(0-100·与 delta 二选一)' }, delta: { type: 'number', description: '在原值上增减(与 value 二选一)' }, reason: { type: 'string' } }, required: ['region', 'field'] } }
  ];
  function _domainOf(name) {
    if (/treasury|fiscal/.test(name)) return 'fiscal';
    if (/army|battle/.test(name)) return 'military';
    if (/diplomatic|region_owner/.test(name)) return 'diplomacy';
    if (/official|character|office/.test(name)) return 'personnel';
    if (/party|class/.test(name)) return 'social';
    if (/building/.test(name)) return 'building';
    if (/division|region|capital/.test(name)) return 'geography';
    return 'state';
  }
  if (TM.AgentWorldEditor) DEFS.push(TM.AgentWorldEditor.definition);
  if (TM.EdictEfficacy) DEFS.push({
    name: 'judge_edict',
    description: '判定一道诏令的效力，与执行进度分开记（颁行办结不等于废止）。edictId 取自【现行诏制】或本回合诏令；efficacy：standing 常制（长期有效直至废止）/ term 有期 / one_off 一次性（办完即了，如拨一笔款、召见一人、任免一人）/ expired 有期诏令已到期；term 须填 until（如「三年」「十个月」「至T40」）；digest 为 60 字内要点，保留数字、适用范围、例外与期限；本回合新诏明确废止或取代旧诏时，在 revokes / supersedes 填旧诏 edictId。',
    parameters: { type: 'object', properties: {
      edictId: { type: 'string' },
      efficacy: { type: 'string', enum: ['standing', 'term', 'one_off', 'expired'] },
      until: { type: 'string' },
      digest: { type: 'string' },
      revokes: { type: 'array', items: { type: 'string' } },
      supersedes: { type: 'array', items: { type: 'string' } },
      reason: { type: 'string' }
    }, required: ['edictId'] }
  });
  DEFS.push({name:'report_edict',description:'逐道回报诏令执行；数值操作先使用领域工具实际落账并带 edictId/effectId，本工具只关联执行记录与反馈，不再次改数值。',parameters:{type:'object',properties:{edictId:{type:'string'},status:{type:'string'},assignee:{type:'string'},feedback:{type:'string'},nextStep:{type:'string'},progressPercent:{type:'number'},clauses:{type:'array',items:{type:'object'}}},required:['edictId','status','feedback']}});
  DEFS.forEach(function(d){d.parameters.properties.edictId=d.parameters.properties.edictId||{type:'string',description:'若因诏令执行，填原诏令编号'};d.parameters.properties.effectId={type:'string',description:'本回合同一效果的稳定编号，重试沿用'};});
  var SPECS = DEFS.map(function (d) {
    var s = Object.assign({}, d, {
      effect: 'runtime-write', domain: _domainOf(d.name), pack: 'runtime-write',
      risk: /remove|restructure|diplomatic|region_owner|relocate/.test(d.name) ? 'high' : 'medium',
      idempotent: d.name === 'set_field' || d.name === 'adjust_region_state' || d.name === 'resolve_battle' || ['form_party','emerge_class','create_office'].includes(d.name),
      postconditions: ['返回标准 ToolReceipt', '写入成功必须进入 _turnReport'],
      invariants: [d.name==='edit_world'?'依据玩家指令或本回合原文修改任意游戏业务数据':'玩家身份不可删除或改写', '正式账优先走领域引擎']
    });
    return s;
  });
  var REGISTRY = (TM.AgentKernel && TM.AgentKernel.createRegistry) ? TM.AgentKernel.createRegistry(SPECS) : null;
  var TOOL_SET = {}; SPECS.forEach(function (d) { TOOL_SET[d.name] = true; });

  function _brief(v) { try { var s = typeof v === 'string' ? v : JSON.stringify(v); return s && s.length > 60 ? s.slice(0, 60) + '…' : String(s); } catch (e) { return String(v); } }

  // handle(name, input, ctx) → {ok, name, text, result}·async(与只读工具统一·便于 S4 循环统一 await)
  function handleSync(name, input, ctx) {
    input = input || {};
    var gm = _GM(ctx);
    if (name === 'adjust_treasury' && TM.BuildingOrders && TM.BuildingOrders.ownedPayment(ctx && ctx.input && ctx.input.buildingOrders, input)) {
      return { ok: false, changed: false, name: name, text: '营造案造价由 building_project 唯一落账，禁止重复扣款' };
    }
    var reason = input.reason || 'agent 推演';
    var resolutionTurn=ctx && ctx.input && ctx.input.resolutionTurn != null ? ctx.input.resolutionTurn : gm.turn;
    var edictToken=name==='report_edict'?null:TM.EdictOutcomes&&TM.EdictOutcomes.toolStart(gm,name,input,resolutionTurn);
    if(edictToken && edictToken.blocked)return {ok:false,changed:false,name:name,text:edictToken.reason};
    if(edictToken && edictToken.duplicate)return {ok:true,changed:false,verified:true,name:name,text:'该诏令效果已结算',result:edictToken.receipt};
    var r;
    var reportBefore = gm && Array.isArray(gm._agentWriteLog) ? gm._agentWriteLog.length : 0;
    switch (name) {
      case 'edit_world': r = TM.AgentWorldEditor ? TM.AgentWorldEditor.handle(gm,input,ctx) : {ok:false,reason:'游戏数据编辑器未加载'}; break;
      case 'set_field':    r = _guarded(gm, 'set', input.path, input.value, reason, ctx); break;
      case 'adjust_field': r = _guarded(gm, 'adjust', input.path, input.delta, reason, ctx); break;
      case 'push_field':   r = _guarded(gm, 'push', input.path, input.value, reason, ctx); break;
      case 'adjust_treasury':  r = _semTreasury(gm, input); break;
      case 'appoint_official': r = _semAppoint(gm, input); break;
      case 'dismiss_official': r = _semDismiss(gm, input); break;
      case 'remove_field':     r = _semRemove(gm, input); break;
      case 'adjust_fiscal_item': r = _semFiscalItem(gm, input); break;
      case 'form_party': r = _semSocial(gm,input,'party'); break;
      case 'emerge_class': r = _semSocial(gm,input,'class'); break;
      case 'create_office': r = _semOfficeCreate(gm,input); break;
      case 'command_army':       r = _semArmy(gm, input); break;
      case 'resolve_battle':     r = _semBattle(gm, input); break;
      case 'diplomatic_action':  r = _semDiplomacy(gm, input); break;
      case 'building_project':   r = _semBuilding(gm, input, ctx); break;
      case 'restructure_division': r = _semDivision(gm, input); break;
      case 'move_character':       r = _semMoveChar(gm, input); break;
      case 'relocate_capital':     r = _semCapital(gm, input); break;
      case 'change_region_owner':  r = _semRegionOwner(gm, input); break;
      case 'adjust_region_state':  r = _semRegionState(gm, input); break;
      case 'judge_edict':          r = _semJudgeEdict(gm, input); break;
      case 'report_edict':         r = TM.EdictOutcomes ? TM.EdictOutcomes.agentReport(gm,input,resolutionTurn) : {ok:false,reason:'诏令回报模块未加载'}; break;
      default: return { ok: false, name: name, text: '(未知写工具:' + name + ')' };
    }
    if (TM.EdictOutcomes) TM.EdictOutcomes.toolFinish(gm,edictToken,name,input,r);
    var reportAfter = gm && Array.isArray(gm._agentWriteLog) ? gm._agentWriteLog.length : 0;
    if (r && r.ok && r.changed == null) r.changed = reportAfter > reportBefore;
    if (r && r.ok && r.verified == null) r.verified = true;
    if (name === 'command_army' && r.partial) {
      return { ok:true, partial:true, changed:true, verified:false, name:name, path:r.path, result:r,
        text:'军令部分落地：' + r.path + ' 的其他变动已记录，兵数未另扣：' + r.reason };
    }
    var text = r.deferred ? (r.summary || '✓ 战斗已登记，待玩家亲征或委任后结算；尚未扣兵/占领，不得重复写同场后果。') : r.ok
      ? (r.changed === false
        ? '○ 无需改 ' + (r.path || input.path || r.target || r.region || name) + '（当前值已满足·不计为落地）'
        : '✓ 已改 ' + (r.path || input.path || r.target || r.region || name) + (r.old !== undefined ? ' :' + _brief(r.old) + '→' + _brief(r.new) : (r.new !== undefined ? ' =' + _brief(r.new) : '')) + '(已落地·入回合报告)')
      : '✗ ' + name + ' 未落地:' + r.reason + ' —— 据此修正参数后重试(或改用更合适的工具)';
    return { ok: r.ok, changed: !!(r.ok && r.changed), verified: !!(r.ok && r.verified), name: name, path: r.path, text: text, result: r };
  }

  async function handle(name, input, ctx) { return handleSync(name,input,ctx); }

  function defs() { return REGISTRY ? REGISTRY.defs() : DEFS.slice(); }
  function specs() { return REGISTRY ? REGISTRY.list() : SPECS.slice(); }
  function isToolName(name) { return Object.prototype.hasOwnProperty.call(TOOL_SET, name); }

  TM.Endturn.AgentWriteTools = {
    defs: defs,
    DEFS: DEFS,
    SPECS: SPECS,
    specs: specs,
    registry: REGISTRY,
    handle: handle,
    handleSync: handleSync,
    isToolName: isToolName,
    guardedWrite: _guarded,          // 测试 / S4 循环可直用
    isEngineOwned: _isEngineOwned,
    isPlayerProtected: _isPlayerProtected,
    PLAYER_PROTECTED_PATHS: PLAYER_PROTECTED_PATHS,
    ENGINE_OWNED: ENGINE_OWNED
  };
})(typeof window !== 'undefined' ? window : globalThis);
