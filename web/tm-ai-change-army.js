// @ts-check
/// <reference path="types.d.ts" />
/**
 * tm-ai-change-army.js — AI 推演变化·军队处理 (拆自 tm-ai-change-applier.js·2026-05-21·Slice 2)
 *
 * 暴露·TM.AIChange.Army·主要 API + applier 仍需 alias 回去的 helper·
 *   applyAIArmyChange (public·AI 输出 → GM.armies 写回)
 *   applyAIArmyChangeList (批量)
 *   refreshMilitaryViews (PathUtils lazy 调)
 *   armyLooseNamePattern / armyNarrativeAliases / resolveNarrativeCommanderName
 *     (applier 内 region/army narrative fallback 仍需调)
 *   findArmyForAIChange / normalizeArmyKey / clampNum (跨模块通用)
 *
 * 依赖·TM.AIChange.PathUtils (Slice 1)·必须先于本文件加载。
 */
(function(global) {
  'use strict';

  // ── 从 PathUtils 拿到的 helper·原闭包内的本地名 ──
  var _PathUtils = (global.TM && global.TM.AIChange && global.TM.AIChange.PathUtils) || null;
  if (!_PathUtils) console.warn('[ai-change-army] TM.AIChange.PathUtils not loaded·army calls may noop');
  var _applyPathDelta      = _PathUtils && _PathUtils.applyPathDelta;
  var _recordToTurnChanges = _PathUtils && _PathUtils.recordToTurnChanges;
  var _resolvePath         = _PathUtils && _PathUtils.resolvePath;
  var _findDivisionByNameOrId = _PathUtils && _PathUtils.findDivisionByNameOrId;

  // 内联·原 applier.js 闭包工具·拆模块后跨闭包看不见·复制 17 行避免循环依赖
  function _getNarrativeText(aiOutput) {
    var t = '';
    if (!aiOutput) return t;
    if (aiOutput.narrative)    t += String(aiOutput.narrative) + '\n';
    if (aiOutput.shilu_text)   t += String(aiOutput.shilu_text) + '\n';
    if (aiOutput.shizhengji)   t += String(aiOutput.shizhengji) + '\n';
    if (aiOutput.yupiHuiting)  t += String(aiOutput.yupiHuiting) + '\n';
    if (aiOutput.qijuHistory)  t += String(aiOutput.qijuHistory) + '\n';
    if (aiOutput.event && aiOutput.event.desc) t += String(aiOutput.event.desc) + '\n';
    if (Array.isArray(aiOutput.events)) {
      aiOutput.events.forEach(function(e){ if (e && e.desc) t += String(e.desc) + '\n'; });
    }
    if (Array.isArray(aiOutput.npc_actions)) {
      aiOutput.npc_actions.forEach(function(na){ if (na && na.desc) t += String(na.desc) + '\n'; });
    }
    return t;
  }

    function _clampNum(n, min, max) {
    n = Number(n);
    if (!isFinite(n)) n = 0;
    return Math.max(min, Math.min(max, n));
  }

  function _normalizeArmyKey(name) {
    return String(name || '').trim().replace(/[\s,，、。？！；：·・\-—_]/g, '').toLowerCase();
  }

  function _findArmyForAIChange(G, name) {
    if (!G || !Array.isArray(G.armies) || !name) return null;
    var key = _normalizeArmyKey(name);
    if (!key) return null;
    var exact = G.armies.find(function(a) {
      return a && (_normalizeArmyKey(a.name) === key || _normalizeArmyKey(a.id) === key);
    });
    if (exact) return exact;
    var fuzzy = G.armies.find(function(a) {
      var ak = _normalizeArmyKey(a && a.name);
      return ak && key && (ak.indexOf(key) >= 0 || key.indexOf(ak) >= 0) && Math.abs(ak.length - key.length) <= 4;
    });
    if (fuzzy) return fuzzy;
    // 末位兜底·按主帅姓名反查：AI 常以「代善 / 代善部 / 代善所部」指代敌军，
    // 而军名是「后金·两红旗(代善领)」——名匹配被长度护栏卡掉 → 折损被丢弃(army not found)，
    // 真实兵力纹丝不动 → 「每回合折几千却杀不完」。仅在名匹配全败后，按军队当前主帅精确等值兜底，
    // 命中那支真军（与 vacateArmiesByCommander 同范式·主帅等值故误伤面极小）。
    var cmdKey = _normalizeArmyKey(String(name).replace(/(?:所部|部队|部众|所统|麾下|部)$/, ''));
    if (cmdKey) {
      var byCmd = G.armies.find(function(a) {
        var c = _armyCurrentCommander(a);
        return c && _normalizeArmyKey(c) === cmdKey;
      });
      if (byCmd) return byCmd;
    }
    return null;
  }

  function _playerFactionNameForArmy(G, change) {
    if (change && (change.faction || change.owner || change.factionName)) return change.faction || change.owner || change.factionName;
    var P0 = global.P || {};
    if (P0.playerInfo && P0.playerInfo.factionName) return P0.playerInfo.factionName;
    if (P0.playerFaction) return P0.playerFaction;
    var pc = G && Array.isArray(G.chars) ? G.chars.find(function(c){ return c && c.isPlayer; }) : null;
    if (pc && pc.faction) return pc.faction;
    var pf = G && Array.isArray(G.facs) ? G.facs.find(function(f){ return f && (f.isPlayer || f.player); }) : null;
    return (pf && pf.name) || '';
  }

  // ── [募兵开销·2026-06-14] 募兵/建军确定性扣国库（仅玩家自己的军；敌军不动玩家国库）　　
  //   按每笔实募增量和兵种单价扣银粮；_recruitChargedTurn 是记录，不阻挡同回合的另一笔实募。
  var RECRUIT_UNIT_COST = {
    base:    { money: 2,   grain: 1   },   // 步/募兵
    cavalry: { money: 4,   grain: 1.5 },   // 骑兵·马价贵
    firearm: { money: 5,   grain: 1   },   // 火器/炮·器械贵
    navy:    { money: 4,   grain: 1   }    // 水师/舟师
  };
  function _recruitUnitCost(army, change) {
    var s = String((army && (army.type || army.branch || army.armyType)) || (change && (change.branch || change.armyType || change.type)) || '');
    if (/骑|马队|cavalry/i.test(s)) return RECRUIT_UNIT_COST.cavalry;
    if (/火器|火铳|鸟铳|炮|铳|神机|firearm|artillery|cannon/i.test(s)) return RECRUIT_UNIT_COST.firearm;
    if (/水师|舟|船|海|navy|naval|fleet/i.test(s)) return RECRUIT_UNIT_COST.navy;
    return RECRUIT_UNIT_COST.base;
  }
  // 募兵只认本局军籍。查名册不能调用会自动改写归属的推断/消歧入口。
  // undefined = 未声明，null = 已声明但冲突、重名或查无此方。
  function _recruitFaction(G, row) {
    var names = [row.faction, row.owner, row.factionName].filter(_ref);
    var ids = [row.factionId, row.ownerFactionId].filter(_ref);
    function _ref(v) { return v != null && String(v).trim() !== ''; }
    if (!names.length && !ids.length) return undefined;
    var matches = (G.facs || []).filter(function(f) {
      if (!f || !f.name) return false;
      var id = f.id == null ? '' : String(f.id);
      return ids.every(function(v) { return String(v).trim() === id; }) &&
        names.every(function(v) { return String(v).trim() === f.name || String(v).trim() === id; });
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function _playerRecruitFaction(G) {
    var p = _recruitFaction(G, { faction: _playerFactionNameForArmy(G, null) || (G.playerInfo || {}).factionName });
    var marked = (G.facs || []).filter(function(f) { return f && (f.isPlayer || f.player); });
    return marked.length && (marked.length !== 1 || marked[0] !== p) ? null : p;
  }

  function _isPlayerOwnedArmy(G, army) {
    var owner = army && _recruitFaction(G, army);
    return !!owner && owner === _playerRecruitFaction(G);
  }

  function _headcountTarget(G, name, change, opts, create, decrease) {
    // 减员只校验目标，不要求玩家身份，也不允许据此猜测改隶或建军。
    var declared = _recruitFaction(G, change), player = !decrease && _playerRecruitFaction(G);
    if (declared === null || (!decrease && !player)) return null;
    var ids = [opts.armyId, change.armyId, change.army_id, change.id]
      .filter(function(id) { return id != null && String(id).trim(); })
      .map(function(id) { return String(id).trim(); });
    if (ids.some(function(id) { return id !== ids[0]; })) return null;
    // 同条若报了多个军名，须逐一对得上目标军；允许名册别称和军名间的分隔符差异。
    var labels = [name, change.armyName, change.name, change.army]
      .filter(function(v) { return v != null && String(v).trim(); });
    function refersTo(a, v) {
      var key = _normalizeArmyKey(v);
      return String(v).trim() === String(a.id || '') ||
        !!key && [a.name, a.armyName, a.title].some(function(label) { return _normalizeArmyKey(label) === key; });
    }
    function named(a) { return a && refersTo(a, name); }
    var matches = create ? [] : G.armies.filter(named);
    if (decrease && !matches.length) {
      // 旧档仍可用军名简写和「某将所部」；不能在几支军中取首条。
      matches = G.armies.filter(function(a) { return a && _findArmyForAIChange({ armies: [a] }, name) === a; });
      if (!matches.length && !ids.length && !declared) {
        var cmd = _armyCommanderField(change);
        if (cmd && cmd.value) matches = G.armies.filter(function(a) { return _armyCurrentCommander(a) === cmd.value; });
      }
    }
    if (!create && ids.length) {
      // 编号不能退回名字；两者同报时必须指向同一个对象。
      var byId = G.armies.filter(function(a) { return a && String(a.id || '') === ids[0]; });
      if (byId.length !== 1 || matches.indexOf(byId[0]) < 0) return null;
      matches = byId;
    }
    if (matches.length) {
      if (declared) matches = matches.filter(function(a) { return _recruitFaction(G, a) === declared; });
      if (matches.length !== 1 || !labels.every(function(v) { return String(v).trim() === name || refersTo(matches[0], v); })) return null;
      if (decrease) return { army: matches[0] };
      var owner = _recruitFaction(G, matches[0]);
      return owner ? { army: matches[0], owner: owner } : null;
    }
    if (decrease) return null;
    // 旧接口允许正增量新建，须有可靠军籍；只有真实建军诏入口可省略本方。
    if (!create && _findArmyForAIChange(G, name)) return null;
    if (labels.some(function(v) { return _normalizeArmyKey(v) !== _normalizeArmyKey(name) && String(v).trim() !== ids[0]; })) return null;
    if (create && opts.source === 'edict.build_army' && !declared) declared = player;
    return declared ? { army: null, owner: declared } : null;
  }

  // 预演时只查军队写口能触及的对象树，连军队、分录、库存的浅拷贝也不得共享。
  function _sharesLiveArmyState(G, live) {
    var keys = ['armies', 'guoku', '_turnReport', 'adminHierarchy'];
    var liveRefs = new WeakSet(), seen = new WeakSet();
    function walk(value, visited, blocked) {
      if (!value || typeof value !== 'object' || visited.has(value)) return false;
      if (blocked && blocked.has(value)) return true;
      visited.add(value);
      return Object.keys(value).some(function(k) { return walk(value[k], visited, blocked); });
    }
    keys.forEach(function(k) { walk(live[k], liveRefs); });
    return keys.some(function(k) { return walk(G[k], seen, liveRefs); });
  }
  function _chargeRecruitment(G, army, addedTroops, change, reason, source) {
    try {
      addedTroops = Math.max(0, Math.round(Number(addedTroops) || 0));
      if (addedTroops <= 0 || !army) return null;
      if (!_isPlayerOwnedArmy(G, army)) return null;        // 只对玩家自己的军扣国库
      var FE = global.FiscalEngine;
      if (!FE || typeof FE.spendFromGuoku !== 'function') return null;
      var unit = _recruitUnitCost(army, change);
      var silver = Math.max(0, Math.round(addedTroops * unit.money));
      var grain  = Math.max(0, Math.round(addedTroops * unit.grain));
      if (silver + grain <= 0) return null;
      var spend = FE.spendFromGuoku({ money: silver, grain: grain }, '募兵·' + (army.name || ''), G);
      if (army._pendingMilitarySizing && spend && spend.ok) army._pendingMilitarySizing = false;
      var prev = (army._recruitCost && army._recruitCost.turn === (G.turn || 0)) ? army._recruitCost : null;
      army._recruitCost = {
        silver: (prev ? prev.silver : 0) + silver,
        grain:  (prev ? prev.grain  : 0) + grain,
        cloth:  (prev ? prev.cloth  : 0),
        turn: G.turn || 0
      };
      army._recruitChargedTurn = G.turn || 0;
      var ded = (spend && spend.deducted) || {};
      var def = [];
      if (ded.money && ded.money.deficit > 0) def.push('银' + Math.round(ded.money.deficit));
      if (ded.grain && ded.grain.deficit > 0) def.push('粮' + Math.round(ded.grain.deficit));
      if (def.length && typeof army.morale === 'number') {        // 欠饷→新募士气挫（养不起的军是弱军）
        army.morale = _clampNum(army.morale - 12, 0, 100);
        army._recruitArrears = (G.turn || 0);
      }
      // ── 募兵从武库支取装备（装备不凭空·缺装备则新军简陋·士气挫）──
      var AR = (typeof window !== 'undefined' && window.TMArmory) || (typeof global !== 'undefined' && global.TMArmory);
      var eqStr = '';
      try {
        if (AR && typeof AR.consumeForRecruit === 'function') {
          var eq = AR.consumeForRecruit(G, army, addedTroops);
          if (eq) {
            if (eq.condition) {                                     // 武库不继→新军装备简陋
              army.equipmentCondition = eq.condition;
              if (typeof army.morale === 'number') army.morale = _clampNum(army.morale - eq.moralePenalty, 0, 100);
              army._underEquipped = G.turn || 0;
              var shArr = []; for (var sk in eq.shortfall) shArr.push(sk + Math.round(eq.shortfall[sk]));
              eqStr = '（武库不继·缺' + shArr.join('/') + '·' + eq.condition + '·士气挫）';
            } else {
              eqStr = '·械齐';
            }
          }
        }
      } catch (_eqe) {}
      if (G._turnReport) G._turnReport.push({ type:'military', armyName: army.name || '', field:'recruitCost', silver: silver, grain: grain, deficit: def.join('/') || '', equip: eqStr, reason:'募兵开销', source: source || '', turn: G.turn || 0 });
      if (G === global.GM && typeof global.addEB === 'function') global.addEB('财政', '募' + (army.name || '') + '·' + addedTroops + '兵·开销银' + silver + (grain ? '·粮' + grain : '') + (def.length ? '（国库不继，欠' + def.join('/') + '·新军士气挫）' : '') + eqStr);
      return spend;
    } catch (_) { return null; }
  }

  function _armyChangeDelta(change) {
    if (!change) return 0;
    var v = (change.delta != null) ? change.delta
          : (change.soldiers_delta != null) ? change.soldiers_delta
          : (change.soldierDelta != null) ? change.soldierDelta
          : (change.strength_delta != null) ? change.strength_delta
          : (change.troops_delta != null) ? change.troops_delta
          : null;
    if (v == null && (change.action === 'create' || change.create === true || change.isNewArmy === true)) {
      v = change.soldiers != null ? change.soldiers : (change.strength != null ? change.strength : change.size);
    }
    v = Math.round(Number(v) || 0);
    return v;
  }

  function _refreshMilitaryViews(G) {
    try { if (typeof global.syncMilitarySources === 'function') global.syncMilitarySources(G); } catch(_) {}
    try { if (global.TM && TM.FactionIndex && typeof TM.FactionIndex.rebuild === 'function') TM.FactionIndex.rebuild(); } catch(_) {}
    try { if (typeof global.renderTopBarVars === 'function') global.renderTopBarVars(); } catch(_) {}
    try { if (typeof global.syncArmiesToMap === 'function') global.syncArmiesToMap(); } catch(_) {}
    try { if (typeof global.renderMap === 'function') global.renderMap(); } catch(_) {}
    try {
      if (global.TMPhase8FormalBridge && typeof global.TMPhase8FormalBridge.refresh === 'function') {
        global.TMPhase8FormalBridge.refresh();
      }
    } catch(_) {}
  }

  function _armyCommanderField(change) {
    if (!change || typeof change !== 'object') return null;
    var keys = ['commander', 'commanderName', 'commanderDisplayName', 'commander_name', 'general', 'generalName',
      'leader', 'leaderName', 'commandingOfficer', 'newCommander', 'newGeneral', 'chiefCommander', 'chiefGeneral', 'mainGeneral',
      '统帅', '主帅', '主将', '将领', '将帅'];
    var values = [];
    for (var i = 0; i < keys.length; i += 1) {
      if (Object.prototype.hasOwnProperty.call(change, keys[i]) && change[keys[i]] != null) {
        var value = String(change[keys[i]] || '').trim();
        if (values.indexOf(value) < 0) values.push(value);
      }
    }
    if (values.length > 1) return { conflict: true, values: values };
    return values.length ? { conflict: false, value: values[0] } : null;
  }

  function _resolveLivingCommanderName(G, raw) {
    var name = String(raw == null ? '' : raw).trim();
    if (!name) return { ok: true, name: '' }; // 明确清空主帅
    var chars = Array.isArray(G && G.chars) ? G.chars : [];
    var ids=chars.filter(function(c){return c&&String(c.id||'').trim()===name;});
    var matches=ids.length?ids:chars.filter(function(c){return c&&String(c.name||'').trim()===name;});
    var ch=matches.length===1?matches[0]:null;
    if (!ch) return { ok: false, reason: 'commander not found: ' + name };
    if (ch.alive === false || ch.dead === true) return { ok: false, reason: 'commander is dead: ' + name };
    return { ok: true, name: String(ch.name || name).trim(), char: ch };
  }

  function _armyTextField(change, keys) {
    if (!change || typeof change !== 'object') return null;
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      if (Object.prototype.hasOwnProperty.call(change, k) && change[k] != null) {
        return String(change[k] || '').trim();
      }
    }
    return null;
  }

  function _armyQualityField(change) {
    return _armyTextField(change, ['quality', 'grade', 'eliteLevel', 'troopQuality', 'armyQuality', 'unitQuality', 'qualityLabel', '军质', '品质', '素质', '兵员素质', '部队质量', '军队质量']);
  }

  function _armyEquipmentField(change) {
    var text = _armyTextField(change, ['equipmentCondition', 'equipmentStatus', 'equipmentLevel', 'equipmentSummary', 'equipmentDesc', 'equipmentText', '装备', '装备状况', '装备水平', '军械', '器械']);
    if (text !== null) return text;
    if (change && Object.prototype.hasOwnProperty.call(change, 'equipment') && !Array.isArray(change.equipment) && change.equipment != null) {
      return String(change.equipment || '').trim();
    }
    return null;
  }

  function _armyCurrentCommander(army) {
    if (!army) return '';
    var keys = ['commander', 'commanderName', 'commanderDisplayName', 'commander_name', 'general', 'generalName',
      'leader', 'leaderName', 'commandingOfficer', 'chiefCommander', 'chiefGeneral', 'mainGeneral'];
    for (var i = 0; i < keys.length; i += 1) {
      var v = army[keys[i]];
      if (v != null && String(v).trim()) return String(v).trim();
    }
    return '';
  }

  function _syncArmyCommanderAliases(army, commander, oldCommander, world, explicitId) {
    if (!army) return false;
    commander = String(commander || '').trim();
    var changed = false;
    [
      'commander',
      'commanderName',
      'commanderDisplayName',
      'commander_name',
      'general',
      'generalName',
      'leader',
      'leaderName',
      'commandingOfficer',
      'chiefCommander',
      'chiefGeneral',
      'mainGeneral'
    ].forEach(function(k) {
      if (army[k] !== commander) {
        army[k] = commander;
        changed = true;
      }
    });
    var resolved = _resolveLivingCommanderName(world || global.GM, explicitId||commander);
    var nextId = resolved.ok && resolved.char ? (resolved.char.id || '') : '';
    if (army.commanderId !== nextId) { army.commanderId = nextId; changed = true; }
    return changed;
  }

  function _syncArmyQualityAliases(army, quality) {
    if (!army) return false;
    quality = String(quality || '').trim();
    var changed = false;
    ['quality', 'grade', 'eliteLevel', 'troopQuality', 'armyQuality', 'unitQuality', 'qualityLabel'].forEach(function(k) {
      if (army[k] !== quality) {
        army[k] = quality;
        changed = true;
      }
    });
    return changed;
  }

  function _syncArmyEquipmentAliases(army, value) {
    if (!army) return false;
    var changed = false;
    if (Array.isArray(value)) {
      army.equipment = value;
      changed = true;
      return changed;
    }
    value = String(value || '').trim();
    ['equipmentCondition', 'equipmentStatus', 'equipmentLevel', 'equipmentSummary', 'equipmentDesc', 'equipmentText'].forEach(function(k) {
      if (army[k] !== value) {
        army[k] = value;
        changed = true;
      }
    });
    return changed;
  }

  // 战损属于战果写口。只拦兵数这一项，不连带撤销同一条里的调动、训练等。
  // 从本局战史、待裁镜像和同批原件取证；不把“这支军打过仗”当作全回合禁减兵的标志。
  function _armyLossReceipt(G, army, change, delta, opts) {
    var kind = change.sourceKind, effect = typeof change.effectId === 'string' ? change.effectId.trim() : '';
    // push.armies 的外层只作来源凭据，不能覆盖 value 自带的编号。
    var outer = opts.pathRow || {};
    var refs = [change.battleId, change.sourceBattleId, outer.battleId, outer.sourceBattleId].map(function(v) { return String(v || '').trim(); });
    var battleId = refs.find(Boolean);
    var armyId = String(army.id || army.armyId || army.name);
    var turn = Number(G.turn || 0), ms = global.MilitarySystems;
    var batch = opts.lossBattles || [], followup = !!opts.followupLosses;
    if (!battleId && !kind && !effect && !followup && !batch.some(Boolean)) return null;
    var linked = null, collision = null, reserved = false;
    function inspect(br, settled, mixed) {
      if (!br) return;
      var id = String(br.battleId || br.id || '').trim();
      var sameId = id && refs.indexOf(id) >= 0;
      if (!mixed && !effect && !sameId) return;
      // 亲裁可能改变逐军损失；已有正式回执时，不再认原报的军号或明细号。
      if (!settled && ms && ms.findSettledBattle) {
        var receipt = ms.findSettledBattle(br, G);
        if (receipt) return inspect(receipt, true, mixed);
      }
      var rows = settled ? (br.affectedArmies || []).filter(function(e) { return e && String(e.armyId) === armyId; })
        : ms && ms.pendingArmyLossRows ? ms.pendingArmyLossRows(br, army, G) : [];
      if (!rows.length) return;
      // 同军可有多条落账行。明细号逐行核对；按战果号重报则比总额，尚待补算不能当零。
      var amount = 0;
      rows.forEach(function(row) {
        var n = Number(row.loss), unknown = row.loss == null || !isFinite(n);
        if (unknown) amount = null;
        else if (amount !== null) amount += Math.max(0, n);
        if (effect && (unknown || n > 0) && [row.effectId, br.effectId, id].some(function(v) {
          return typeof v === 'string' && v.trim() === effect;
        })) reserved = true;
      });
      if (sameId && !linked) linked = { id:id, loss:amount };
      if (mixed && (amount === null || amount > 0)) collision = id || '未编号';
    }
    (G.battleHistory || []).forEach(function(br) {
      if (br && Number(br.turn || 0) === turn) inspect(br, true, followup);
    });
    (G._pendingAbstractBattles || []).forEach(function(br) { inspect(br, false, followup); });
    batch.forEach(function(br) { inspect(br, false, true); });

    if (opts.linkedOnly && !linked) return null;
    if (refs.some(function(v) { return v && v !== battleId; })) return {reason:'两处战果编号不一致', identityConflict:true, battleId:linked ? linked.id : battleId};
    // 仅有外层编号且与此军参战记录无关，仍按独立 push 处理。
    if (!linked && battleId && !refs[0] && !refs[1]) { battleId = ''; collision = null; }
    if ([change.armyId, change.id].some(function(ref) {
      return ref && String(ref) !== armyId && ref !== army.name;
    })) {
      return { reason:'军队编号与番号不符', identityConflict:true, battleId:battleId || collision };
    }
    var repeated = linked && linked.loss !== null && kind !== 'attrition' && linked.loss === -delta;
    var ref = battleId || collision;
    if (ref && (repeated || (!battleId && kind !== 'attrition' && !reserved)) && (G._pendingAbstractBattles || []).some(function(b) {
      return b && String(b.battleId || b.id || '').trim() === ref;
    })) {
      return { pending:true, battleId:ref, reason:'战果待裁，伤亡以裁定为准；另有减员须单独编号' };
    }
    if (battleId || kind === 'battle' || reserved) {
      if (repeated) return { duplicate:true, battleId:battleId };
      return { reason:'战损只按战果结算，改军减兵与战果冲突或无对应战果', battleId:battleId || effect };
    }
    if (kind === 'attrition' && !effect) return { reason:'独立减员缺少单独编号' };
    if (collision && kind !== 'attrition') {
      return { reason:'与战报重叠，无法确认是否另有减员；病损或裁军须单独编号', battleId:collision };
    }
    if (effect) {
      // 复用已有兵额回执。随事务/读档一起恢复，既不污染别局，也不把同号的另一支军吞掉。
      var prior = G._turnReport.find(function(r) {
        return r && r.type === 'military' && r.field === 'soldiers' && Number(r.turn) === turn &&
          r.armyId === armyId && r.effectId === effect;
      });
      if (prior) return prior.delta === delta ? { duplicate:true } : { reason:'同军同号减员数额冲突' };
      return { armyId:armyId, effectId:effect };
    }
    return null;
  }

  function _holdArmyLoss(G, army, change, delta, loss, opts) {
    var held = { kind:'army_loss', ref:army.id || army.name, name:army.name, soldiers_delta:loss.absolute == null ? delta : null,
      battleId:loss.battleId, effectId:change.effectId, originalReason:change.reason || change.rationale || opts.reason,
      reason:(army.name || army.id) + (loss.absolute == null ? '报减' + (-delta) : '报兵额' + loss.absolute) + '人，未另扣：' + loss.reason };
    var sink = global.TM && global.TM.Endturn && global.TM.Endturn.AI && global.TM.Endturn.AI.apply;
    var notified = loss.pending && (G._unappliedChanges || []).some(function(r) {
      return r && r.kind === held.kind && r.turn === (G.turn || 0) && r.ref === held.ref &&
        r.battleId === held.battleId && r.reason === held.reason;
    });
    if (!notified && !opts.preview && G === global.GM && sink && sink.recordUnappliedChange) {
      sink.recordUnappliedChange(held, opts.source || 'army_changes');
    }
    if (opts.applied) (opts.applied.heldArmyLosses || (opts.applied.heldArmyLosses = [])).push(held);
  }

  // 同批前序操作可能增兵，不能依预检时的兵额放过同场同军的绝对值写入。
  // merge 剥离兵额后，其余字段仍由原有路径校验器整体验证，绝不在这里改军。
  function prepareBattlePaths(G, rows, source, opts) {
    if (!Array.isArray(rows) || !_PathUtils) return rows;
    var out = [];
    rows.forEach(function(row) {
      if (!row || !(row.battleId || row.sourceBattleId) || typeof row.path !== 'string') return out.push(row);
      var path = _PathUtils.normalizeCoreVarPath(row.path);
      var hit = /^armies\.([^.]+)(?:\.(soldiers|size|strength|troops))?$/.exec(path);
      if (!hit) return out.push(row);
      var army = _resolvePath(G, 'armies.' + hit[1]).value;
      if (!army || !Array.isArray(G.armies) || G.armies.indexOf(army) < 0) return out.push(row);
      var op = String(row.op || (source === 'changes' && row.value === undefined ? 'delta' : 'set')).toLowerCase();
      var merge = !hit[2] && op === 'merge' && _PathUtils.isPlainObject(row.value);
      var keys = ['soldiers','size','strength','troops'];
      var field = merge ? keys.find(function(k) { return Number.isFinite(row.value[k]); }) : hit[2];
      if (!field || (!merge && op !== 'delta' && op !== 'set')) return out.push(row);
      var amount = merge ? row.value[field] : op === 'delta' && row.delta !== undefined ? row.delta : row.value;
      if (!Number.isFinite(amount)) return out.push(row);
      var delta = op === 'delta' ? amount : amount - army[field];
      if (op === 'delta' && delta >= 0) return out.push(row);
      var loss = _armyLossReceipt(G, army, row, delta, {lossBattles:opts.lossBattles, linkedOnly:true});
      if (!loss) return out.push(row);
      if (op !== 'delta') loss.absolute = amount;
      var remainder = merge && Object.keys(row.value).filter(function(k) { return keys.indexOf(k) < 0; });
      // 身份混报不能拆开执行，以免先改隶或把训练改给同名的另一军。
      var ambiguous = isNaN(Number(hit[1])) && G.armies.filter(function(a) { return a && (a.id === hit[1] || a.name === hit[1]); }).length !== 1;
      if (loss.identityConflict || ambiguous || (remainder && remainder.some(function(k) { return /^(id|name|armyId|owner|faction|factionId)$/.test(k); }))) {
        loss.reason = loss.reason || '军队身份混报，整条变动待核';
      } else if (remainder && remainder.length) {
        var patch = Object.assign(Object.create(null), row.value);
        keys.forEach(function(k) { delete patch[k]; });
        out.push(Object.assign({}, row, {value:patch}));
        if (loss.reason) _holdArmyLoss(G, army, row, delta, loss, {source:source,applied:opts.applied});
        return;
      }
      if (loss.reason) _holdArmyLoss(G, army, row, delta, loss, {source:source,applied:opts.applied});
      if (TM.EdictEffects && TM.EdictEffects.recordApplied) TM.EdictEffects.recordApplied(G, row,
        {ok:false,reason:loss.reason || '同场战损由战果结算，未另扣'});
    });
    return out;
  }

  function applyAIArmyChange(change, opts) {
    opts = opts || {};
    var G = opts.world || global.GM;
    if (!G || !change) return { ok:false, reason:'no game or change' };
    // 显式预演和另传世界都只能操作独立副本，不借用正式名册或账本。
    var detached = G !== global.GM;
    if (opts.preview && !detached) return { ok:false, reason:'preview requires a separate world' };
    if (detached && global.GM && _sharesLiveArmyState(G, global.GM)) {
      return { ok:false, reason:'world shares live army or treasury state' };
    }
    if (!Array.isArray(G.armies)) G.armies = [];
    if (!G._turnReport) G._turnReport = [];

    var name = change.armyName || change.name || change.army || change.unitName || change.unit || '';
    name = String(name || '').trim();
    if (!name) return { ok:false, reason:'missing army name' };

    var explicitCreate = /^(create|new|form|create_army|新建|组建)$/.test(String(change.action || '')) || change.create === true || change.isNewArmy === true;
    if (explicitCreate) change = Object.assign({}, change, { action:'create', id:change.id || change.armyId || change.army_id });
    var delta = _armyChangeDelta(change);
    // A new formation must not resolve to another army by fuzzy name or shared commander.
    var creationMatches = explicitCreate ? G.armies.filter(function(a){ return a && (String(a.name || '').trim() === name || (change.id && String(a.id) === String(change.id).trim())); }) : [];
    if (creationMatches.length > 1) return {ok:false,reason:'ambiguous army creation identity',name:name};
    if (creationMatches.length === 1) {
      var priorArmy = creationMatches[0];
      if (String(priorArmy.name || '').trim() !== name) return {ok:false,reason:'army id already belongs to another formation',name:name};
      return {ok:true,changed:false,created:false,duplicate:true,army:priorArmy};
    }
    var exactArmies=opts.armyId?(G.armies||[]).filter(function(a){return a&&String(a.id)===String(opts.armyId);}):null;
    if(exactArmies&&(explicitCreate||exactArmies.length!==1))return {ok:false,reason:'explicit-army-id-unresolved'};
    var army = exactArmies?exactArmies[0]:(explicitCreate ? null : _findArmyForAIChange(G, name));
    var reason = change.reason || change.rationale || opts.reason || 'AI推演';
    var recruitment = null;
    var intent = String(reason || '') + ' ' + String(change.action || '');
    var isRecruit = change.action === 'recruit' || /募|征兵|招兵|招募|抽丁|建军|扩编/.test(intent);
    // 旧军的叙事总额校准不是实募。只认叙事写口传入的来源，不读模型自报的 change.source。
    var correction = opts.source === 'narrative.army_fields' && change.reason === '叙事军队数值补录' &&
      change.delta != null && !change.action && army && army._createdTurn !== (G.turn || 0);
    function refuseHeadcount(detail) {
      var msg = name + '：' + (detail || '募兵的军号、军名或所属势力不明或冲突，未增兵、未扣款；改隶须另行办理。');
      if (!detached && !opts.silentEB && typeof global.addEB === 'function') global.addEB('军事待核', msg);
      return { ok:false, name:name, reason:msg };
    }
    var decrease = !explicitCreate && delta < 0;
    if (decrease) {
      var target = _headcountTarget(G, name, change, opts, false, true);
      if (!target) {
        var rejectedLoss = '减员军号、军名或所属势力不明或冲突，未减兵、未改隶。';
        if (!detached && !opts.authoritative && /^(endturn\.army_changes|sc18\.supplementary_army_changes)$/.test(opts.source || '')) {
          _holdArmyLoss(G, {name:name}, change, delta, {reason:rejectedLoss, battleId:change.battleId || change.sourceBattleId}, opts);
          return {ok:false, name:name, reason:name + '：' + rejectedLoss};
        }
        return refuseHeadcount(rejectedLoss);
      }
      army = target.army;
    }
    if (!opts.authoritative && !correction && (explicitCreate || delta > 0)) {
      recruitment = _headcountTarget(G, name, change, opts, explicitCreate);
      if (!recruitment) return refuseHeadcount();
      army = recruitment.army;
    }
    if (detached && !explicitCreate && change.destination) return {ok:false,reason:'预演不能发出行军令'};
    var commanderFields = _armyCommanderField(change);
    if (commanderFields && commanderFields.conflict) {
      return { ok:false, reason:'conflicting commander mirrors: ' + commanderFields.values.join(' / '), name:name };
    }
    var commanderInput = commanderFields ? commanderFields.value : null;
    if (commanderFields) {
      var commanderResolution = _resolveLivingCommanderName(G, opts.commanderId||commanderInput);
      if (!commanderResolution.ok) return { ok:false, reason:commanderResolution.reason, name:name, commander:commanderInput };
      commanderInput = commanderResolution.name;
    }
    var qualityInput = _armyQualityField(change);
    var equipmentInput = _armyEquipmentField(change);
    var factionInput = (change.faction != null) ? change.faction
      : (change.owner != null) ? change.owner
      : (change.factionName != null) ? change.factionName
      : null;
    if (recruitment || decrease) factionInput = null; // 兵额条目的所属只核对军籍，不能借机改隶。
    var changed = false;
    var created = false;
    var placeRejected = null;

    // 名匹配失败但 AI 另给了主帅 → 按主帅反查那支军（防「后金军」这类含糊名漏改真军）。
    if (!recruitment && !explicitCreate && !army && commanderInput) army = _findArmyForAIChange(G, commanderInput);

    var loss = army && delta < 0 && !opts.authoritative ? _armyLossReceipt(G, army, change, delta, opts) : null;
    if (loss && (loss.reason || loss.duplicate)) {
      if (loss.reason) _holdArmyLoss(G, army, change, delta, loss, opts);
      delta = 0;
    }

    var commandTicket = null;
    var commandAuthority = !detached && global.TM && global.TM.CommandAuthority;
    if (army && army.commandChain && army.commandChain.mode === 'receipt' && !commandAuthority) return {ok:false,pending:true,reason:'军令交接尚待核验'};
    if (army && commandAuthority) {
      commandTicket = commandAuthority.prepare(army, change, opts);
      if (commandTicket.duplicate) return { ok:true, changed:false, duplicate:true, army:army };
      if (!commandTicket.allowed) {
        change = commandAuthority.withoutCommand(change);
        commanderFields = null; commanderInput = null; factionInput = null;
      }
    }
    // 建军与既有军兵额变动使用同一份军报结构；仍在各自结算节点记录。
    function recordSoldierChange(before, after, newArmy) {
      var report = { type:'military', armyName:newArmy ? name : (army.name || name), field:'soldiers', old:before, new:after, delta:delta };
      if (newArmy) report.created = true;
      report.reason = reason; report.source = opts.source || ''; report.turn = G.turn || 0;
      if (!newArmy && loss && loss.effectId) {
        report.armyId = loss.armyId; report.effectId = loss.effectId;
        loss.old = before; loss.new = after; loss.ok = true;
      }
      G._turnReport.push(report);
    }
    // 既有军队的无来源正增不能按叙事校准免单。调防、合军、援军仍按原规则处理。
    if (recruitment && army && army._createdTurn !== (G.turn || 0) && !isRecruit &&
        !/调防|合军|援军|援兵|增援|调入|并入|转隶|归建|归队|reinforce|transfer|merge/.test(intent)) {
      return refuseHeadcount('增兵来源不明，未增兵、未扣款；请注明实募或调入的依据。');
    }
    if (!army) {
      var _forceCreate = (change.action === 'create' || change.create === true || change.isNewArmy === true);
      if (delta <= 0 && !_forceCreate) return { ok:false, reason:'army not found', name:name };
      var armyType = change.armyType || change.type || change.branch || change.kind || '募兵';
      var factionName = recruitment ? recruitment.owner.name : _playerFactionNameForArmy(G, change);
      // 掌控与私兵度互为 100 补数；两个字段都给且矛盾（如 80/80）时以掌控为准、私兵度由它派生，与改军路径同一规则（2026-10-17·复审 F7）
      var _createControl = _clampNum(change.control != null ? change.control : (change.controlLevel != null ? 100 - Number(change.controlLevel) : 60), 0, 100);
      army = {
        id: change.id || change.armyId || change.army_id || ('army_' + (G.turn || 0) + '_' + Math.random().toString(36).slice(2, 7)),
        name: name,
        faction: '',
        branch: change.branch || armyType,
        type: armyType,
        armyType: armyType,
        soldiers: Math.max(0, delta),
        size: Math.max(0, delta),
        strength: Math.max(0, delta),
        morale: _clampNum((change.morale != null ? change.morale : 60) + (Number(change.morale_delta) || 0), 0, 100),
        supply: _clampNum(change.supply != null ? change.supply : 75, 0, 100),
        training: _clampNum((change.training != null ? change.training : 45) + (Number(change.training_delta) || 0), 0, 100),
        loyalty: _clampNum(change.loyalty != null ? change.loyalty : 60, 0, 100),
        // 2026-10-14：control=朝廷掌控（高=国家兵），controlLevel=私兵度（高=将领家丁），互为 100 补数。
        // 原来两边都默认 60、改一个另一个同向跟着改，「加强京营掌控」反把私兵度抬过 60 线（bot 10-07 实测）。
        control: _createControl,
        controlLevel: _clampNum(100 - _createControl, 0, 100),
        location: change.location || change.garrison || change.region || change.province || change.destination || '',
        garrison: change.garrison || change.location || change.region || change.province || change.destination || '',
        commander: commanderInput || '',
        equipment: Array.isArray(change.equipment) ? change.equipment : [],
        quality: qualityInput || '',
        equipmentCondition: equipmentInput || '',
        composition: Array.isArray(change.composition) ? change.composition : [{ type: armyType, count: delta }],
        state: change.state || 'garrison',
        source: opts.source || change.source || 'ai_military_change',
        reason: reason,
        _aiCreated: true,
        _createdTurn: G.turn || 0
      };
      if (commanderInput) _syncArmyCommanderAliases(army, commanderInput, '', G,opts.commanderId);
      if (qualityInput !== null) _syncArmyQualityAliases(army, qualityInput);
      if (equipmentInput !== null) _syncArmyEquipmentAliases(army, equipmentInput);
      G.armies.push(army);
      if (factionName) {
        try {
          if (!detached && global.TM && TM.FactionMembership && typeof TM.FactionMembership.assignArmy === 'function') {
            TM.FactionMembership.assignArmy(army, factionName, { reason: reason, silent: true, targetFactionId: recruitment && recruitment.owner.id });
          } else {
            army.faction = factionName;
          }
        } catch(_) {
          if (!recruitment) army.faction = factionName;
        }
      }
      if (recruitment && _recruitFaction(G, army) !== recruitment.owner) {
        var createdIndex = G.armies.indexOf(army);
        if (createdIndex >= 0) G.armies.splice(createdIndex, 1);
        return refuseHeadcount();
      }
      created = true;
      changed = true;
      recordSoldierChange(0, delta, true);
      if (!detached && !opts.silentEB && typeof global.addEB === 'function') global.addEB('军事', '新建' + name + '·' + delta + '兵' + (reason ? '：' + reason : ''));
      if (!opts.authoritative) _chargeRecruitment(G, army, Math.max(0, delta), change, reason, opts.source); // Simulation recruitment pays normally; explicit console state creation has no implicit spending.
    } else {
      if (commanderFields) {
        var oldCommander = _armyCurrentCommander(army);
        var aliasesChanged = _syncArmyCommanderAliases(army, commanderInput, oldCommander, G,opts.commanderId);
        if (aliasesChanged) {
          if (oldCommander !== commanderInput && typeof opts.recordChange === 'function') {
            opts.recordChange('military', army.name || name, 'commander', oldCommander, commanderInput, reason);
          }
          if (oldCommander !== commanderInput) {
            G._turnReport.push({ type:'military', armyName:army.name || name, field:'commander', old:oldCommander, new:commanderInput, reason:reason, source:opts.source || '', turn:G.turn||0 });
            if (!detached && typeof global.addEB === 'function') global.addEB('\u519b\u4e8b', (army.name || name) + '\u6539\u4efb\u4e3b\u5c06: ' + (commanderInput || '\u672a\u7f6e') + (reason ? '; ' + reason : ''));
          }
          changed = true;
        }
        // 补绑/改帅后复位 linkage 标记：有帅 → 在任、清掉「出缺」标记（使日后再死能再触发一次士气惩罚）；空帅 → 标记出缺
        if (String(commanderInput).trim()) { army.commanderAlive = true; army._commanderLost = false; }
        else { army.commanderAlive = false; army.commanderTitle = ''; }
      }
      if (qualityInput !== null) {
        var oldQuality = String(army.quality || army.grade || army.eliteLevel || '').trim();
        var qualityChanged = _syncArmyQualityAliases(army, qualityInput);
        if (qualityChanged) {
          if (oldQuality !== qualityInput && typeof opts.recordChange === 'function') {
            opts.recordChange('military', army.name || name, 'quality', oldQuality, qualityInput, reason);
          }
          if (oldQuality !== qualityInput && G._turnReport) {
            G._turnReport.push({ type:'military', armyName:army.name || name, field:'quality', old:oldQuality, new:qualityInput, reason:reason, source:opts.source || '', turn:G.turn||0 });
          }
          changed = true;
        }
      }
      if (equipmentInput !== null || Array.isArray(change.equipment)) {
        var newEquipmentValue = equipmentInput !== null ? equipmentInput : change.equipment;
        var oldEquipment = String(army.equipmentCondition || army.equipmentStatus || army.equipmentLevel || '').trim();
        var equipmentChanged = _syncArmyEquipmentAliases(army, newEquipmentValue);
        var newEquipmentReport = Array.isArray(newEquipmentValue) ? ('装备 ' + newEquipmentValue.length + ' 项') : String(newEquipmentValue || '').trim();
        if (equipmentChanged) {
          if (oldEquipment !== newEquipmentReport && typeof opts.recordChange === 'function') {
            opts.recordChange('military', army.name || name, 'equipmentCondition', oldEquipment, newEquipmentReport, reason);
          }
          if (oldEquipment !== newEquipmentReport && G._turnReport) {
            G._turnReport.push({ type:'military', armyName:army.name || name, field:'equipmentCondition', old:oldEquipment, new:newEquipmentReport, reason:reason, source:opts.source || '', turn:G.turn||0 });
          }
          changed = true;
        }
      }
      if (delta) {
        // S6（2026-06-12）募兵硬上限：明示募兵类扩编按驻地兵源池（militaryDetail.availableRecruits·硬链引擎每回合算）封顶；
        // 越限视为强征——民心叶账立扣。仅拦「募」字号正向扩编，调防/合军/援军不受限。
        if (delta > 0 && (change.action === 'recruit' || /募|征兵|招兵|招募|抽丁/.test(String(reason || '') + ' ' + String(change.action || '')))) {
          try {
            var _fpRec = global.TM && global.TM.FieldPipes;
            if (_fpRec && typeof _fpRec.capRecruitDelta === 'function') {
              var _recLoc = String(army.garrison || army.location || change.garrison || change.location || '').trim();
              var _capRes = _fpRec.capRecruitDelta(G, global.P, _recLoc, delta);
              if (_capRes && _capRes.overdraft > 0) {
                delta = _capRes.approved;
                if (!detached && typeof global.addEB === 'function') global.addEB('军事', (army.name || name) + '募兵逾' + _recLoc + '兵源之池（池 ' + _capRes.cap + '）·实募 ' + _capRes.approved + '·强征扰民');
                if (G._turnReport) G._turnReport.push({ type:'military', armyName:army.name || name, field:'recruitCap', old:_capRes.cap + _capRes.overdraft, new:_capRes.approved, reason:'募兵硬上限（S6）', source:opts.source || '', turn:G.turn||0 });
              }
            }
          } catch(_) {}
        }
        var oldS = Math.max(0, Math.round(Number(army.soldiers || army.size || army.strength || 0) || 0));
        var newS = Math.max(0, oldS + delta);
        army.soldiers = newS;
        army.size = newS;
        army.strength = newS;
        if (army._createdTurn === (G.turn || 0) || isRecruit) {
          _chargeRecruitment(G, army, delta, change, reason, opts.source); // 募兵性增兵才扣（调防/合军/援军不扣）
          // 新兵稀释累计历练(§12.3·老兵金贵)·丁口/募兵两源共用此 delta apply·只对募兵性增兵(非调防/合军老兵)·flag-inert(veterancy=0时无操作·零变更)
          try { var _AU = (typeof window !== 'undefined' && window.TMArmyUnits) || (typeof global !== 'undefined' && global.TMArmyUnits); if (_AU && typeof _AU.diluteVeterancy === 'function') _AU.diluteVeterancy(army, oldS, delta); } catch (_dv) {}
        }
        if (typeof opts.recordChange === 'function') opts.recordChange('military', army.name || name, 'soldiers', oldS, newS, reason);
        recordSoldierChange(oldS, newS, false);
        if (newS <= 0) {
          army.destroyed = true;
          if (typeof global.addEB === 'function') global.addEB('军事', (army.name || name) + '全军覆没：' + reason);
        }
        changed = true;
      }
      if (factionInput != null && String(factionInput).trim()) {
        var newFaction = String(factionInput).trim();
        var oldFaction = String(army.faction || army.owner || '').trim();
        if (oldFaction !== newFaction) {
          try {
            if (global.TM && TM.FactionMembership && typeof TM.FactionMembership.assignArmy === 'function') {
              TM.FactionMembership.assignArmy(army, newFaction, { reason: reason, silent: true });
            }
          } catch(_) {}
          if (String(army.faction || army.owner || '').trim() === newFaction) {
            if (G._turnReport) G._turnReport.push({ type:'military', armyName:army.name || name, field:'faction', old:oldFaction, new:newFaction, reason:reason, source:opts.source || '', turn:G.turn||0 });
            changed = true;
          }
        }
      }
      if (change.morale_delta || change.morale != null) {
        var oldM = army.morale == null ? 60 : Number(army.morale);
        army.morale = change.morale != null ? _clampNum(change.morale, 0, 100) : _clampNum(oldM + Number(change.morale_delta || 0), 0, 100);
        if (typeof opts.recordChange === 'function') opts.recordChange('military', army.name || name, 'morale', oldM, army.morale, reason);
        changed = true;
      }
      if (change.training_delta || change.training != null) {
        var oldT = army.training == null ? 50 : Number(army.training);
        army.training = change.training != null ? _clampNum(change.training, 0, 100) : _clampNum(oldT + Number(change.training_delta || 0), 0, 100);
        changed = true;
      }
      if (change.supply_delta || change.supply != null) {
        var oldSupply = army.supply == null ? 75 : Number(army.supply);
        army.supply = change.supply != null ? _clampNum(change.supply, 0, 100) : _clampNum(oldSupply + Number(change.supply_delta || 0), 0, 100);
        changed = true;
      }
      if (change.loyalty_delta || change.loyalty != null) {
        var oldLoyalty = army.loyalty == null ? 60 : Number(army.loyalty);
        army.loyalty = change.loyalty != null ? _clampNum(change.loyalty, 0, 100) : _clampNum(oldLoyalty + Number(change.loyalty_delta || 0), 0, 100);
        changed = true;
      }
      if (change.control_delta || change.control != null || change.controlLevel_delta || change.controlLevel != null) {
        // 掌控(control)与私兵度(controlLevel)互为 100 补数：先把现状折成掌控，再按 AI 给的是哪一侧去改，两侧永远反向。
        var oldControl = army.control != null ? Number(army.control) : (army.controlLevel != null ? 100 - Number(army.controlLevel) : 60);
        var newControl;
        if (change.control != null) newControl = _clampNum(change.control, 0, 100);
        else if (change.controlLevel != null) newControl = _clampNum(100 - Number(change.controlLevel), 0, 100);
        else if (change.control_delta) newControl = _clampNum(oldControl + Number(change.control_delta), 0, 100);
        else newControl = _clampNum(oldControl - Number(change.controlLevel_delta || 0), 0, 100);
        army.control = newControl;
        army.controlLevel = _clampNum(100 - newControl, 0, 100);
        changed = true;
      }
      // 写口认地块（11-23 同志定：地块编号做根）：AI 写来的去处、驻地先认是舆图上哪块（认出几处的由引擎取代表点）；
      // 一处也认不出的这一项退回，军留原地，记进未落地（史官不得写成已发生）。没有地块的剧本照旧放行
      var _locs = global.TMMapLocations;
      var _onMap = function (text) { return !_locs || typeof _locs.readable !== 'function' || _locs.readable(text, army, 'army', G); };
      var _stay = function () { return String(army.garrisonRegionName || army.garrison || army.location || '原驻地'); };
      var _march = global.TM && global.TM.ArmyMarch;
      if (change.destination && typeof change.destination === 'string') {
        if (!_onMap(change.destination)) {
          placeRejected = { part: { name: army.name || name, destination: change.destination }, reason: '去处「' + change.destination + '」在舆图上认不出是哪块地，未调；此军仍在' + _stay() };
        } else if (_march && _march.usable(G)) {
          // 逐块行军（11-23 同志定乙）：立行军令，每回合沿路走；已在那块的不动，无路可达的这一项退回
          var _go = _march.start(army, change.destination, { game: G, source: opts.source || 'ai-army-change' });
          if (_go.ok) changed = true;
          else if (!_go.here) placeRejected = { part: { name: army.name || name, destination: change.destination }, reason: '调往「' + change.destination + '」未成：' + _go.reason + '；此军仍在' + _stay() };
        } else {
          army.destination = change.destination;
          army._remainingDistance = 0;
          if (typeof global.addEB === 'function') global.addEB('行军', (army.name || name) + '接令调往' + change.destination);
          changed = true;
        }
      }
      if ((change.location || change.garrison) && !change.destination) {
        var oldLoc = String(army.location || army.garrison || '').trim();
        var newLoc = String(change.location || change.garrison || '').trim();
        if (!_onMap(newLoc)) {
          placeRejected = { part: { name: army.name || name, location: newLoc }, reason: '驻地「' + newLoc + '」在舆图上认不出是哪块地，未移；此军仍驻' + _stay() };
        } else if (_march && _march.usable(G) && !_march.nearby(army, newLoc, G)) {
          // 写到远处的驻地不瞬移，改走行军（11-23 同志定：只有本块或四邻算就地改驻）
          var _far = _march.start(army, newLoc, { game: G, source: opts.source || 'ai-army-change' });
          if (_far.ok) changed = true;
          else if (!_far.here) placeRejected = { part: { name: army.name || name, location: newLoc }, reason: '移驻「' + newLoc + '」未成：' + _far.reason + '；此军仍驻' + _stay() };
        } else {
          army.location = change.location || change.garrison;
          army.garrison = change.garrison || change.location;
          if (oldLoc !== newLoc && G._turnReport) {
            G._turnReport.push({ type:'military', armyName:army.name || name, field:'location', old:oldLoc, new:newLoc, reason:reason, source:opts.source || '', turn:G.turn||0 });
          }
          changed = true;
        }
      }
    }

    if (commandTicket && commandTicket.allowed && commandTicket.orderId) {
      commandAuthority.commit(army, commandTicket); changed = true;
    }
    if (placeRejected) {
      // 这一条只有调动：整条退回。还带着别的改动（兵数、换帅……）：别的照落，调动这一项另记未落地
      if (!changed) return { ok:false, reason:placeRejected.reason, army:army, placeRejected:placeRejected.reason };
      if (opts && Array.isArray(opts.failed)) opts.failed.push({ army_change: placeRejected.part, reason: placeRejected.reason });
    }
    if (changed && !detached) { if (window.TMMapLocations) window.TMMapLocations.sync(army, 'army', G); _refreshMilitaryViews(G); }
    if (!changed && loss && loss.duplicate) return { ok:true, changed:false, army:army, duplicate:true, lossReceipt:loss };
    var response = { ok:true, army:army, created:created, changed:changed, pending:!!(commandTicket && commandTicket.pending), orderId:commandTicket && commandTicket.orderId, reason:commandTicket && commandTicket.reason, placeRejected:placeRejected ? placeRejected.reason : undefined };
    if (loss) response.lossReceipt = loss;
    return response;
  }

  function _applyAIArmyChangeList(list, source, opts) {
    var count = 0;
    (list || []).forEach(function(change) {
      var res = applyAIArmyChange(change, Object.assign({}, opts || {}, { source: source }));
      if (res && res.ok && res.changed) count++;
      else if (res && !res.ok && opts && Array.isArray(opts.failed)) {
        opts.failed.push({ army_change: change, reason: res.reason || 'army change rejected' });
      }
    });
    return count;
  }

  function _escapeRegExp(s) {
    return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function _armyLooseNamePattern(name) {
    var raw = String(name || '').trim();
    if (!raw) return '';
    var parts = raw.split(/[\s,，、。？！；：:·•・\-—–_]+/).filter(Boolean);
    if (parts.length > 1) {
      return parts.map(_escapeRegExp).join('[\\s,，、。？！；：:·•・\\-—–_]*');
    }
    return _escapeRegExp(raw);
  }

  function _armyNarrativeAliases(army) {
    var out = [];
    ['name', 'armyName', 'title', 'id'].forEach(function(k) {
      var v = army && army[k];
      if (v != null && String(v).trim()) out.push(String(v).trim());
    });
    return out.filter(function(v, idx) { return v && out.indexOf(v) === idx; });
  }

  function _cleanCommanderCandidate(raw) {
    var text = String(raw || '').trim();
    text = text.replace(/^[\s"'“”‘’《》【】「」『』：:，,。；;]+|[\s"'“”‘’《》【】「」『』：:，,。；;]+$/g, '');
    text = text.replace(/^(?:为|任|由|以|命|令|擢|拜|简|调|改由|更正为|改任为|改为|更为|调整为|换为|易为|新任|继任)\s*/, '');
    text = text.replace(/\s*(?:为|任|充|领|统领|统带|统辖|节制|督率|督|管带|出任|出掌|接掌|掌管|总理|总督|提督|署理|兼领|兼统|镇守|坐镇|移镇|领军|领兵|掌军|统帅|主将|将领|将帅|总兵|督师|指挥).*$/g, '');
    return text.trim();
  }

  function _resolveNarrativeCommanderName(G, raw) {
    var text = _cleanCommanderCandidate(raw);
    if (!text) return '';
    var chars = Array.isArray(G && G.chars) ? G.chars : [];
    var exact = chars.find(function(c) { return c && c.name && String(c.name).trim() === text; });
    if (exact) return String(exact.name).trim();
    var contained = chars.find(function(c) {
      var name = c && c.name ? String(c.name).trim() : '';
      return name && text.indexOf(name) >= 0;
    });
    if (contained) return String(contained.name).trim();
    var m = text.match(/[\u4e00-\u9fff·]{2,8}/);
    return m ? m[0] : text.slice(0, 20);
  }

  function _applyNarrativeArmyCommanderFallback(G, aiOutput) {
    if (!G || !Array.isArray(G.armies) || !aiOutput) return 0;
    var narrative = _getNarrativeText(aiOutput);
    if (!narrative) return 0;
    var seen = {};
    var count = 0;
    var roleTerms = '统帅|主帅|主将|将领|将帅|总兵|督师|统领|统带|统辖|节制|督率|管带|提督|总督|指挥|掌军|领军|领兵|镇守';
    var leadTerms = '出任|出掌|接掌|掌管|领|统领|统带|统辖|节制|督率|管带|总督|提督|署理|署|兼领|兼统|镇守|坐镇|移镇|掌军|领军|领兵';
    var commandTerms = '命|令|着|诏令|诏|旨令|敕|遣|派|委|委任|任命|授|擢|起用|简|拜|以';
    var handoverTerms = '交由|交与|交付|交|付与|付|委|委任|授|托付|移交|归|令归|改隶|转隶';
    var roleWords = '(?:' + roleTerms + ')';
    var leadVerbs = '(?:' + leadTerms + ')';
    var commandVerbs = '(?:' + commandTerms + ')';
    var handoverVerbs = '(?:' + handoverTerms + ')';
    G.armies.forEach(function(army) {
      _armyNarrativeAliases(army).forEach(function(alias) {
        var namePat = _armyLooseNamePattern(alias);
        if (!namePat) return;
        var patterns = [
          new RegExp(namePat + '[^。；;\\n]{0,32}?' + roleWords + '[^。；;\\n]{0,16}?由[^。；;\\n]{0,16}?改为\\s*([^，,。；;\\n\\s]{2,16})', 'g'),
          new RegExp(namePat + '[^。；;\\n]{0,32}?' + roleWords + '[^。；;\\n]{0,12}?(?:更正为|改任为|改为|更为|调整为|换为|易为|任为|新任|继任|补为|补授)\\s*([^，,。；;\\n\\s]{2,16})', 'g'),
          new RegExp(namePat + '[^。；;\\n]{0,32}?' + roleWords + '\\s*[:：]?\\s*([^，,。；;\\n\\s]{2,16})', 'g'),
          new RegExp(namePat + '[^。；;\\n]{0,32}?(?:改由|由|转由|交由|移交|付与)\\s*([^，,。；;\\n\\s]{2,16})\\s*(?:接掌|' + leadTerms + ')', 'g'),
          new RegExp(namePat + '[^。；;\\n]{0,24}?' + handoverVerbs + '\\s*([^，,。；;\\n\\s]{2,16})\\s*(?:' + roleTerms + ')', 'g'),
          new RegExp(commandVerbs + '\\s*([^，,。；;\\n\\s]{2,16})\\s*(?:为|任|充|领|统领|统带|统辖|节制|督率|督|管带|接掌|' + leadTerms + ')[^。；;\\n]{0,24}?' + namePat + '(?:[^。；;\\n]{0,10}?' + roleWords + ')?', 'g'),
          new RegExp('([^，,。；;\\n\\s]{2,16})\\s*' + leadVerbs + '[^。；;\\n]{0,24}?' + namePat + '(?:[^。；;\\n]{0,10}?' + roleWords + ')?', 'g'),
          new RegExp('([^，,。；;\\n\\s]{2,16})\\s*(?:为|任|充|出任|署|署理|兼)\\s*' + namePat + '[^。；;\\n]{0,10}?' + roleWords, 'g')
        ];
        patterns.forEach(function(pat) {
          var m;
          while ((m = pat.exec(narrative)) !== null) {
            var commander = _resolveNarrativeCommanderName(G, m[1]);
            if (!commander) continue;
            var key = (army.id || army.name || alias) + '|' + commander;
            if (seen[key]) continue;
            seen[key] = true;
            var res = applyAIArmyChange(
              { name: army.name || alias, commander: commander, reason: '叙事统帅补录' },
              { source: 'narrative.army_commander' }
            );
            if (res && res.ok && res.changed) count++;
          }
        });
      });
    });
    return count;
  }

  // ── 部队统帅 linkage：摘帅校正 / 罢兵权 / 诏令补绑（钉死范式·回合末从「统帅死活」反推，不逐路打补丁）──

  // 把一支兵的主帅引用清空：清全部 12 个别名 + commanderTitle，按需扣士气/标记/发邸报
  function _vacateArmyCommand(army, formerName, opts) {
    if (!army) return;
    opts = opts || {};
    _syncArmyCommanderAliases(army, '', formerName || '');
    army.commanderTitle = '';
    army.commanderAlive = false;
    if (opts.moraleHit) army.morale = Math.max(0, (army.morale != null ? Number(army.morale) : 60) - opts.moraleHit);
    if (opts.markLost) { army._commanderLost = true; army._commanderLostTurn = (global.GM && global.GM.turn) || 0; }
    if (opts.eb && typeof global.addEB === 'function') {
      global.addEB('军事', String(opts.eb).replace('{army}', army.name || '某军').replace('{name}', formerName || ''));
    }
  }

  // 按统帅姓名摘掉其名下所有兵的帅位（供「免职即解兵权」等 alive-but-removed 路径显式调用）
  function vacateArmiesByCommander(commanderName, opts) {
    var G = global.GM; opts = opts || {};
    if (!G || !Array.isArray(G.armies) || !commanderName) return 0;
    var n = String(commanderName).trim(); if (!n) return 0;
    var cnt = 0;
    G.armies.forEach(function(army) {
      if (_armyCurrentCommander(army) === n) { _vacateArmyCommand(army, n, opts); cnt += 1; }
    });
    return cnt;
  }

  // 回合末校正：扫所有兵，主帅角色已死(alive===false/dead)或查无此人 → 摘帅留空缺。
  //   death-agnostic：赐死(edict)/AI character_deaths/战死(commanderFate) 各路死法都兜得住。
  //   士气-15 + 邸报只在「主字段 commander 仍挂着死者 且 未扣过」时一次性触发——
  //   防与 tm-ai-apply-deaths.js:79 的 AI 死亡级联(已清 commander 但只清主字段)重复扣士气；别名残留则静默清齐。
  function reconcileArmyCommanders(opts) {
    var G = global.GM; opts = opts || {};
    if (!G || !Array.isArray(G.armies)) return 0;
    var findChar = (typeof global.findCharByName === 'function') ? global.findCharByName : null;
    var fuzzy = (typeof global._fuzzyFindChar === 'function') ? global._fuzzyFindChar : null;
    var n = 0;
    G.armies.forEach(function(army) {
      var anyName = _armyCurrentCommander(army);          // 含别名
      if (!anyName) return;                                // 已空缺
      var primary = String(army.commander || '').trim();   // 主字段（士气惩罚只认它）
      var ch = (fuzzy && fuzzy(anyName)) || (findChar && findChar(anyName)) || null;
      var dead = ch ? (ch.alive === false || ch.dead === true) : false;
      var missing = !ch;
      if (!dead && !missing) return;                       // 在任且活着——不动
      if (dead && primary === anyName && !army._commanderLost) {
        _vacateArmyCommand(army, anyName, {
          moraleHit: 15, markLost: true,
          eb: '{army}主帅{name}' + (ch && ch.deathReason ? ('（' + ch.deathReason + '）') : '') + '殁，军中无主、士气骤降，亟待下诏补任'
        });
      } else {
        _vacateArmyCommand(army, anyName, {});             // 别名残留/查无此人/已扣过——静默清齐、不再扣士气
      }
      n += 1;
    });
    return n;
  }

  // 确定性「下诏任免主帅」：含军职(督师/总兵/提督…)的官制任命，额外把 army.commander 绑到对应部队。
  //   不取代官制任命(officeTree)，是在其之上补绑兵权。部队解析顺序：官职/防区名直接命中 → 名称或驻地含防区 → 玩家仅一支兵则默认。
  //   定不到部队就不硬绑(发低可信邸报提示在诏书写明部队名)——绝不替玩家把帅绑到错的兵上。
  function bindCommanderFromAppointment(charName, position, opts) {
    var G = global.GM; opts = opts || {};
    if (!G || !Array.isArray(G.armies) || !charName || !position) return false;
    var pos = String(position);
    var ROLE = '督师|经略|总兵官|总兵|提督|总督|镇守|节制|挂印|大将军|戎政|练兵|督理军务|协理京营';
    if (!(new RegExp(ROLE)).test(pos)) return false;     // 非军事统帅类官职——不绑
    // 朝无此人 / 已殁 → 不绑；不能因 findCharByName helper 缺位就跳过校验。
    var _commanderResolution = _resolveLivingCommanderName(G, charName);
    if (!_commanderResolution.ok) {
      if (typeof global.addEB === 'function') global.addEB('军事', '诏任' + charName + '为' + pos + '·然朝无此人或已殁，主帅未绑定', { credibility: 'low' });
      return false;
    }
    charName = _commanderResolution.name;
    var hintM = pos.match(new RegExp('^([\\u4e00-\\u9fa5]{2,6}?)(?:' + ROLE + ')'));
    var hint = (hintM && hintM[1]) ? hintM[1] : '';
    var army = _findArmyForAIChange(G, pos) || (hint ? _findArmyForAIChange(G, hint) : null) || null;
    if (!army && hint) {
      army = G.armies.find(function(a) {
        var an = String(a.name || ''), loc = String(a.location || a.garrison || '');
        return (an && (an.indexOf(hint) >= 0 || hint.indexOf(an) >= 0)) || (loc && (loc.indexOf(hint) >= 0 || hint.indexOf(loc) >= 0));
      }) || null;
    }
    if (!army) {
      // 单支兵默认：仅对「明确统兵」的强军职放行——避免漕运/河道总督等文职在玩家仅一支兵时被误绑
      var STRONG = /(督师|经略|总兵官|总兵|提督|挂印|大将军|戎政|练兵|督理军务|协理京营|总督军务)/;
      if (STRONG.test(pos)) {
        var pf = (global.P && global.P.playerInfo && global.P.playerInfo.factionName) || '';
        var mine = G.armies.filter(function(a) { return !a.faction || a.faction === pf; });
        if (mine.length === 1) army = mine[0];
      }
    }
    if (!army) {
      if (typeof global.addEB === 'function') global.addEB('军事', '诏任' + charName + '为' + pos + '·未能定位部队，主帅未自动绑定（可在诏书写明部队名）', { credibility: 'low' });
      return false;
    }
    if (_armyCurrentCommander(army) === String(charName).trim()) return false; // 已是该帅
    applyAIArmyChange({ armyName: army.name, commander: charName, reason: opts.reason || ('奉诏任' + pos) }, { source: opts.source || 'edict.appoint_commander' });
    return _armyCurrentCommander(army) === String(charName).trim();
  }

  // ── Export ──
  var TM = global.TM = global.TM || {};
  TM.AIChange = TM.AIChange || {};
  TM.AIChange.Army = {
    applyAIArmyChange: applyAIArmyChange,
    applyAIArmyChangeList: _applyAIArmyChangeList,
    prepareBattlePaths: prepareBattlePaths,
    clampNum: _clampNum,
    normalizeArmyKey: _normalizeArmyKey,
    findArmyForAIChange: _findArmyForAIChange,
    findArmyForRecruitment: function(G, name, input) {
      var target = _headcountTarget(G, String(name).trim(), input, {}, false);
      return target && target.army;
    },
    refreshMilitaryViews: _refreshMilitaryViews,
    armyLooseNamePattern: _armyLooseNamePattern,
    resolveLivingCommanderName: _resolveLivingCommanderName,
    armyNarrativeAliases: _armyNarrativeAliases,
    resolveNarrativeCommanderName: _resolveNarrativeCommanderName,
    applyNarrativeArmyCommanderFallback: _applyNarrativeArmyCommanderFallback,
    reconcileArmyCommanders: reconcileArmyCommanders,
    vacateArmiesByCommander: vacateArmiesByCommander,
    bindCommanderFromAppointment: bindCommanderFromAppointment,
    chargeRecruitment: _chargeRecruitment,       // 单一募兵扣费点(银粮/防双扣/武库支取/欠饷士气挫)·御驾亲征战后补员复用
    recruitUnitCost: _recruitUnitCost,           // 兵种单价表查询(补员报价 UI 用)
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TM.AIChange.Army;
  }
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
