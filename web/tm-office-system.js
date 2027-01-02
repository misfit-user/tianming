// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// Module: tm-office-system.js — 官制 system (R161·R6·从 tm-hongyan-office.js 拆出)
// Domain: 官制 (品级/任免/officeTree/wealth init/权限判定)
// Status: active · Last Updated: 2026-05-03 (Phase 3 R6·从 tm-hongyan-office.js carve out)
// Owner: TM 团队
// Imports: GM·SettlementPipeline·findCharByName·CharEconEngine·callAI·extractJSON·toast·addEB·renderOfficeTree·findScenarioById
// Exports: 17 top-level functions·1 var (RANK_HIERARCHY)
//   - _offMigratePosition·_offMigrateTree·_offMaterializedCount·_offAllHolders
//   - _offAppointPerson·_offDismissPerson·_offVacateByCharName·_offSweepGhostHolders
//   - _offDeptStats·_offTreeStats·_offMaterialize·_settleOfficeMourning
//   - RANK_HIERARCHY·getRankLevel·getRankInfo·calcOfficialSatisfaction
//   - _inferPublicTreasuryByRank·_initOfficePublicTreasury·_parseRankNumber
//   - _inferPrivateWealthByRank·_parseWealthString·_initCharacterPrivateWealth
//   - _findPositionByCharName·canPerformAction
// Used by: tm-hongyan-office·tm-game-loop·tm-keju·tm-renwu-ui·tm-memorials·tm-tinyi-v3·tm-chaoyi-tinyi·tm-chaoyi-yuqian·tm-endturn-*·tm-save-lifecycle·tm-office-runtime·tm-office-panel·tm-office-editor·tm-ai-apply-deaths
// Side effects: 全局 functions·SettlementPipeline.register('office_mourning')·officeTree mutation·GM.chars wealth init
// Test: smoke-office-dynastification (33)
// Notes: R161 R6·从 tm-hongyan-office.js (jumbled domain) carve out 官制 部分·留 letter+render+edict 在原文件 (待 next slice 再拆)
//        - 原 L46-380: office helpers + RANK_HIERARCHY (~335 行)
//        - 原 L1953-1996: _offMaterialize (~44 行·async AI gen)
//        - 原 L1998-2033: _settleOfficeMourning (~36 行·SettlementPipeline)
//        - 原 L2938-3158: 公库/私产 init 体系 (~221 行)
//        - 原 L3160-3229: canPerformAction 权限判定 (~70 行)
//        - 原 L3236: SettlementPipeline.register('office_mourning', ...)
// ============================================================

// 官制双层模型——数据迁移与工具
// ============================================================

function _offDeclaredPublicTreasury(world) {
  var g=world|| (typeof GM!=='undefined'?GM:{}),c=g.publicTreasuryConfig||g.scenario&&g.scenario.publicTreasuryConfig||g.scriptData&&g.scriptData.publicTreasuryConfig;
  if(!c&&g.sid){
    var sources=typeof P!=='undefined'&&P&&Array.isArray(P.scenarios)?P.scenarios:null,sc=sources&&sources.find(function(s){return s&&s.id===g.sid;});
    if(!sc&&!sources&&typeof findScenarioById==='function'&&(typeof P==='undefined'||!P||P._indices&&P._indices.scenarioById)){try{sc=findScenarioById(g.sid);}catch(_uninitializedScenarioIndex){sc=null;}}
    c=sc&&sc.publicTreasuryConfig;
  }
  if(!c&&typeof P!=='undefined'&&P&&(!g.sid||P.id===g.sid))c=P.publicTreasuryConfig;
  return !!(c&&c.schema==='tm-public-treasury/2');
}
function _offTreasuryHandover(pos,fromId,toId,world,reason) {
  if(typeof FiscalEngine!=='undefined'&&FiscalEngine.officeTreasuryAssignmentChanged)FiscalEngine.officeTreasuryAssignmentChanged({game:world||(typeof GM!=='undefined'?GM:{}),positionId:pos.id,fromCharacterId:fromId,toCharacterId:toId,reason:reason});
}

function _offDiscardAmbiguousAppointmentProof(pos) {
  var raw = pos.actualHolders;
  if (!Array.isArray(raw) || raw.length < 2 ||
      !raw.some(function(h) { return h && (Object.hasOwn(h, '_appointmentEpisode') || Object.hasOwn(h, 'appointmentId')); })) return;
  var byId = typeof TM !== 'undefined' && TM.OfficeHolderState && typeof TM.OfficeHolderState.rawHoldersByCharacterId === 'function'
    ? TM.OfficeHolderState.rawHoldersByCharacterId(pos) : null;
  if (!byId) return;
  byId.forEach(function(group) {
    if (group.length < 2) return;
    // 同人在同一职位存在重复原始占员行时，不擅择其一作为权威任期凭据；保留普通占员信息。
    group.forEach(function(h) { delete h._appointmentEpisode; delete h.appointmentId; });
  });
}

/** 迁移并双向同步 position 数据：老模型(headCount/actualCount/holder+additionalHolders) ↔ 新模型(establishedCount/vacancyCount/actualHolders) */
function _offMigratePosition(pos, world) {
  if (!pos || typeof pos !== 'object') return;
  _offDiscardAmbiguousAppointmentProof(pos); // 在 OfficeHolderState.read 折叠原始行之前先清理歧义凭据
  if(!pos.treasuryBinding&&_offDeclaredPublicTreasury(world))pos.treasuryBinding={role:'none'};
  if(pos.occupancyStatus==='unrecorded'&&!pos.holder&&!pos.holderId&&!(pos.actualHolders||[]).some(function(h){return h&&(h.characterId||(h.generated!==false&&h.name));})){
    var establishment=Number(pos.establishedCount!=null?pos.establishedCount:pos.headCount);if(!Number.isFinite(establishment)||establishment<0)establishment=1;
    pos.headCount=pos.establishedCount=Math.floor(establishment);pos.unrecordedCount=pos.headCount;pos.actualCount=pos.headCount;pos.vacancyCount=0;
    pos.actualHolders=[];pos.additionalHolders=[];pos.additionalHolderIds=[];pos.holder='';pos.holderId='';pos._migrated=true;return;
  }

  // 清除旧数组中代表空缺的占位行，实际人数声明仍保留匿名在岗者。
  if(Array.isArray(pos.actualHolders)&&pos.actualHolders.some(function(h){return h&&!h.characterId&&(h.generated===false||!h.name);})&&typeof TM!=='undefined'&&TM.OfficeHolderState){
    var occupiedRows=TM.OfficeHolderState.read(_offRuntimeWorld(world),pos).holders.map(function(h){return h.row;});
    if(occupiedRows.length!==pos.actualHolders.length)pos.actualHolders=occupiedRows;
  }

  // ── Step 1: 规范老字段 ──
  if (pos.headCount === undefined || pos.headCount === null || pos.headCount === '') pos.headCount = 1;
  if (typeof pos.headCount === 'string') { var _hc = parseInt(pos.headCount, 10); pos.headCount = isNaN(_hc) || _hc < 0 ? 1 : _hc; }
  if (!Array.isArray(pos.additionalHolders)) pos.additionalHolders = [];
  if (!Array.isArray(pos.additionalHolderIds)) pos.additionalHolderIds = [];
  var _matCount = (pos.holder || pos.holderId ? 1 : 0) + pos.additionalHolders.length;
  if (pos.actualCount === undefined) pos.actualCount = _matCount;

  // ── Step 2: 新字段——若已存在则以新字段为权威 ──
  if (pos.establishedCount == null) {
    pos.establishedCount = pos.headCount;
  } else {
    // 新字段已设 → 反向同步到老字段
    pos.headCount = pos.establishedCount;
  }
  if (pos.vacancyCount == null) {
    // 从老字段派生：缺员 = 编制 - 实有
    pos.vacancyCount = Math.max(0, pos.headCount - pos.actualCount);
  } else {
    // 新字段已设 → 反向同步 actualCount
    var _derivedActual = Math.max(0, pos.establishedCount - pos.vacancyCount);
    if (pos.actualCount < _derivedActual) pos.actualCount = _derivedActual;
    // 旧档可能只用 actualCount 表达超编、尚无具象 holder 行；不得把该信息压回编制数。
    // 后续 actualHolders 迁移会为这些实有人数补占位，统计层再分别报告缺员/超编。
  }

  // ── Step 3: actualHolders——若未存在则从老字段(holder + additionalHolders)构建 ──
  if (!Array.isArray(pos.actualHolders)) {
    var ah = [];
    if (pos.holder || pos.holderId) ah.push({
      characterId: pos.holderId === undefined || pos.holderId === null ? '' : String(pos.holderId).trim(),
      name: pos.holder,
      generated: true
    });
    pos.additionalHolders.forEach(function(nm, index) {
      var mirrorId = pos.additionalHolderIds[index] === undefined || pos.additionalHolderIds[index] === null
        ? '' : String(pos.additionalHolderIds[index]).trim();
      var duplicate = ah.some(function(holder) {
        if (mirrorId && holder.characterId) return String(holder.characterId) === mirrorId;
        return !mirrorId && !holder.characterId && holder.name === nm;
      });
      if (nm && !duplicate) ah.push({ characterId: mirrorId, name: nm, generated: true });
    });
    // 补占位到 actualCount 长度；unrecordedCount 已记的匿名在岗者不再另补占位行（11-13：原先两边各算一次，
    //   绍宋给事中「姓名未详一员」开局后成了两员）
    while (ah.length < pos.actualCount - (Number(pos.unrecordedCount) || 0)) {
      ah.push({ name: '', generated: false, placeholderId: 'ph_' + Math.random().toString(36).slice(2,8) });
    }
    pos.actualHolders = ah;
  } else {
    // 新字段已存在——反向同步到老字段（holder + additionalHolders）
    if (!pos.actualHolders.length && pos.holderId) {
      pos.actualHolders.push({characterId:pos.holderId,name:pos.holder || '',generated:true});
    }
    // actualCount 表达实际在岗；资料空白必须补为匿名占员，不能被姓名镜像清空。
    while (pos.actualHolders.length < Math.max(0, Number(pos.actualCount) - (Number(pos.unrecordedCount) || 0))) {
      pos.actualHolders.push({name:'',generated:false,placeholderId:'unrecorded_'+pos.actualHolders.length});
    }
    var namedArr = pos.actualHolders.filter(function(h){return h && h.name && h.generated!==false;}).map(function(h){return h.name;});
    pos.holder = namedArr[0] || '';
    pos.additionalHolders = namedArr.slice(1);
    // 反向同步 actualCount
    if (pos.actualHolders.length > pos.actualCount) pos.actualCount = pos.actualHolders.length;
  }

  _offMigratePositionHolderIdentities(pos, world);
  _offSyncLegacyHolderFields(pos, world);

  // 单人俸禄兼容
  if (pos.perPersonSalary == null && pos.salary != null) pos.perPersonSalary = pos.salary;
  if (pos.salary == null && pos.perPersonSalary != null) pos.salary = pos.perPersonSalary;

  pos._migrated = true;
}

/** 迁移整棵官制树 */
function _offMigrateTree(tree, world) {
  if (!tree) return;
  _offWalkOfficeTree(tree, function(n) {
    (n.positions||[]).forEach(function(p) { _offMigratePosition(p, world); });
  });
}

function _offRuntimeWorld(world) {
  return world || (typeof GM !== 'undefined' && GM) || null;
}

/** 仅以对象引用或稳定 ID 为权威；姓名只允许唯一旧档迁移。 */
function _offResolveCharacterIdentity(ref, world) {
  var G = _offRuntimeWorld(world);
  var chars = G && Array.isArray(G.chars) ? G.chars : [];
  if (!ref) return { ok: false, reason: 'character-reference-missing', char: null };
  if (typeof ref === 'object') {
    if (chars.indexOf(ref) < 0) return { ok: false, reason: 'character-not-in-world', char: null };
    if (ref.id === undefined || ref.id === null || !String(ref.id).trim()) {
      return { ok: false, reason: 'character-stable-id-missing', char: null };
    }
    return { ok: true, char: ref, characterId: String(ref.id).trim(), name: String(ref.name || '') };
  }
  var key = String(ref).trim();
  if (!key) return { ok: false, reason: 'character-reference-missing', char: null };
  var byId = chars.filter(function(ch) {
    return ch && ch.id !== undefined && ch.id !== null && String(ch.id).trim() === key;
  });
  if (byId.length === 1) {
    return { ok: true, char: byId[0], characterId: key, name: String(byId[0].name || '') };
  }
  if (byId.length > 1) return { ok: false, reason: 'duplicate-character-id', char: null };
  var byName = chars.filter(function(ch) { return ch && ch.name === key; });
  if (byName.length !== 1) {
    return { ok: false, reason: byName.length ? 'ambiguous-character-name' : 'character-not-found', char: null };
  }
  if (byName[0].id === undefined || byName[0].id === null || !String(byName[0].id).trim()) {
    return { ok: false, reason: 'character-stable-id-missing', char: null };
  }
  return {
    ok: true,
    char: byName[0],
    characterId: String(byName[0].id).trim(),
    name: String(byName[0].name || '')
  };
}

function _offMigrateHolderIdentity(holder, world) {
  if (!holder || (holder.generated === false && !holder.characterId)) return { ok: false, reason: 'not-materialized' };
  var existingId = holder.characterId === undefined || holder.characterId === null
    ? '' : String(holder.characterId).trim();
  var resolved;
  if (existingId) {
    var chars = (_offRuntimeWorld(world) || {}).chars || [];
    var matches = chars.filter(function(ch) { return ch && ch.id != null && String(ch.id).trim() === existingId; });
    resolved = matches.length === 1 ? _offResolveCharacterIdentity(matches[0], world) : { ok:false, reason:matches.length ? 'duplicate-character-id' : 'character-id-not-found' };
  } else resolved = _offResolveCharacterIdentity(holder.name, world);
  if (!resolved.ok) {
    holder.identityStatus = resolved.reason;
    return resolved;
  }
  if (!existingId || holder.generated === false) {
    // 凭旧人名或占位行补出稳定编号只恢复可读占员，不构成连续权威任期凭据。
    delete holder._appointmentEpisode;
    delete holder.appointmentId;
  }
  holder.characterId = resolved.characterId;
  holder.name = resolved.name;
  holder.generated = true;
  delete holder.identityStatus;
  return resolved;
}

function _offMigratePositionHolderIdentities(pos, world) {
  var out = { migrated: 0, ambiguous: 0, unresolved: 0 };
  if (!pos || !Array.isArray(pos.actualHolders)) return out;
  pos.actualHolders.forEach(function(holder) {
    if (!holder || (holder.generated === false && !holder.characterId)) return;
    var before = holder.characterId;
    var result = _offMigrateHolderIdentity(holder, world);
    if (result.ok && before !== holder.characterId) out.migrated++;
    else if (result.reason === 'ambiguous-character-name') out.ambiguous++;
    else if (!result.ok) out.unresolved++;
  });
  // 旧人名补出 ID 后可能才暴露出同人重复占员，再清一次歧义任期凭据。
  _offDiscardAmbiguousAppointmentProof(pos);
  return out;
}

function _offHolderIdentityKey(holder, index) {
  if (holder && holder.characterId !== undefined && holder.characterId !== null && String(holder.characterId).trim()) {
    return 'id:' + String(holder.characterId).trim();
  }
  var name = holder && holder.name ? String(holder.name) : '';
  return name ? 'legacy-name:' + name : 'placeholder:' + String(index || 0);
}

function _offAllHolderEntries(pos, world) {
  if (!pos || !Array.isArray(pos.actualHolders)) return [];
  _offMigratePositionHolderIdentities(pos, world);
  var seen = Object.create(null);
  return pos.actualHolders.filter(function(holder, index) {
    if (!holder || (!holder.name && !holder.characterId) || holder.generated === false) return false;
    var key = _offHolderIdentityKey(holder, index);
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function _offSyncLegacyHolderFields(pos, world) {
  if (!pos) return;
  var entries = _offAllHolderEntries(pos, world);
  pos.holder = entries[0] ? entries[0].name : '';
  pos.holderId = entries[0] && entries[0].characterId ? String(entries[0].characterId) : '';
  pos.additionalHolders = entries.slice(1).map(function(holder) { return holder.name; });
  pos.additionalHolderIds = entries.slice(1).map(function(holder) {
    return holder.characterId ? String(holder.characterId) : '';
  });
  if (Array.isArray(pos.actualHolders)) pos.actualCount = pos.actualHolders.length+Math.max(0,Number(pos.unrecordedCount)||0);
}

/** 获取职位的具象人数——优先新模型 actualHolders，降级老模型 */
function _offMaterializedCount(pos) {
  if (Array.isArray(pos.actualHolders)) {
    return _offAllHolderEntries(pos).length;
  }
  return _offAllHolders(pos).length;
}

/** 获取职位的所有具象角色名列表——优先新模型 */
function _offAllHolders(pos) {
  if (Array.isArray(pos.actualHolders)) {
    return _offAllHolderEntries(pos).map(function(holder) { return holder.name; });
  }
  var seen = {};
  function uniqueName(value) {
    var name = value == null ? '' : String(value).trim();
    if (!name || seen[name]) return false;
    seen[name] = true;
    return true;
  }
  var arr = [];
  if (pos.holder) arr.push(pos.holder);
  if (pos.additionalHolders) arr = arr.concat(pos.additionalHolders);
  return arr.filter(uniqueName);
}

function _offPositionStats(pos) {
  _offMigratePosition(pos);
  var established = Number(pos && pos.establishedCount);
  if (!Number.isFinite(established) || established < 0) established = Number(pos && pos.headCount);
  if (!Number.isFinite(established) || established < 0) established = 1;
  established = Math.floor(established);
  var holders = _offAllHolders(pos);
  var placeholders = Array.isArray(pos && pos.actualHolders)
    ? pos.actualHolders.filter(function(h) { return h && h.generated === false; }).length
    : 0;
  var unrecorded=Math.max(0,Number(pos.unrecordedCount)||0);
  var actual = holders.length + placeholders + unrecorded;
  return {
    headCount: established,
    actualCount: actual,
    materialized: holders.length,
    unrecorded:unrecorded,
    vacant: Math.max(0, established - actual),
    overstaffed: Math.max(0, actual - established),
    unmaterialized: Math.max(0, actual - holders.length),
    holders: holders
  };
}

/** UI 与告警共用占员读法；小型旧入口未加载共享模块时沿用规范化统计。 */
function _offOccupancy(pos, world) {
  var g=_offRuntimeWorld(world);
  if(typeof TM!=='undefined' && TM.OfficeHolderState) return TM.OfficeHolderState.read(g,pos);
  var stats=_offPositionStats(pos), entries=_offAllHolderEntries(pos,g), primary=null;
  entries.some(function(h){var result=_offMigrateHolderIdentity(h,g);if(result.ok){primary=result.char;return true;}return false;});
  var byRule=!!(pos&&pos.vacantByRule)&&stats.vacant>0;   // 按制不除（11-13·同 TM.OfficeHolderState.read）
  return {occupied:stats.actualCount>0,actualCount:stats.actualCount,vacancyCount:stats.vacant,vacantByRule:byRule,primary:primary,label:primary?primary.name:stats.actualCount>0?'在岗·姓名未详':byRule?'按制不除':'出缺'};
}

function _offWalkOfficeTree(nodes, visitor, chain) {
  if (!Array.isArray(nodes)) return true;
  for (var i = 0; i < nodes.length; i++) {
    var n = nodes[i];
    if (!n) continue;
    var curChain = chain ? (chain + '·' + (n.name || '')) : (n.name || '');
    if (visitor(n, curChain) === false) return false;
    var branches = Array.isArray(n.subs) ? n.subs.slice() : [];
    (Array.isArray(n.children) ? n.children : []).forEach(function(child) { if (branches.indexOf(child) < 0) branches.push(child); });
    if (_offWalkOfficeTree(branches, visitor, curChain) === false) return false;
  }
  return true;
}

/**
 * 官制树形状归一（2026-08 玩家剧本事故兼容·装载期调用见 tm-patches-start）。
 * 引擎契约：{ id, name, desc, positions:[...], subs:[递归同形] }；国师/案卷常见写法：{ name, level, desc, holder, children:[…] }。
 * 规则：children 中「自身还有非空 children」→ 次级部门（递归归一）；其余叶子 → 职位（level→rank·holder→holder·「（阙…）」开头=空缺）。
 * 已有 positions/subs 的节点原样保留（官方剧本零变更）·children 与 positions 并存时合并；部门级 holder 不入座（契约上任者属于职位）。
 * 次级部门拍平为顶级（树图 V10 不读 subs·拍平后次级部门与其堂官全部可见可入座）。返回新数组；输入非数组原样返回。
 */
function _offNormalizeTreeShape(tree) {
  if (!Array.isArray(tree)) return tree;
  function _vacant(h) { return !h || /^[（(]\s*阙/.test(String(h)); }
  function _convNode(n) {
    if (!n || typeof n !== 'object') return null;
    var out = {};
    Object.keys(n).forEach(function (k) { if (k !== 'children' && k !== 'subs' && k !== 'positions' && k !== 'holder' && k !== 'level') out[k] = n[k]; });
    out.positions = Array.isArray(n.positions) ? n.positions.slice() : [];
    var subs = Array.isArray(n.subs) ? n.subs.slice() : [];
    (Array.isArray(n.children) ? n.children : []).forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var structuralChild = (Array.isArray(c.children) && c.children.length > 0)
        // canonical 部门即使当前编制为空，也仍由 positions/subs 键标识，不能降格成职位。
        || Array.isArray(c.subs)
        || Array.isArray(c.positions);
      if (structuralChild) { subs.push(c); return; }
      out.positions.push({
        name: c.name || '', rank: c.rank || c.level || '',
        holder: _vacant(c.holder) ? '' : String(c.holder),
        desc: c.desc || c.description || '',
        establishedCount: 1, vacancyCount: _vacant(c.holder) ? 1 : 0
      });
    });
    var outSubs = [];
    subs.forEach(function (s) { var cs = _convNode(s); if (cs) outSubs.push(cs); });
    out.subs = outSubs;
    return out;
  }
  var flat = [];
  tree.forEach(function (n) {
    var cn = _convNode(n);
    if (!cn) return;
    flat.push(cn);
    (function _lift(node) {
      var lifted = Array.isArray(node.subs) ? node.subs.slice() : [];
      node.subs = [];
      lifted.forEach(function (s) { flat.push(s); _lift(s); });
    })(cn);
  });
  return flat;
}

function _offNormalizeTitleName(title) {
  var t = String(title == null ? '' : title).replace(/\s+/g, '').replace(/^[·、，,。；;]+|[·、，,。；;]+$/g, '');
  return /^(无|无职|未任|布衣|—|-|null|undefined)$/i.test(t) ? '' : t;
}

function _offUniqueTitles(list) {
  var out = [];
  (list || []).forEach(function(t) {
    t = _offNormalizeTitleName(t);
    if (t && out.indexOf(t) < 0) out.push(t);
  });
  return out;
}

// 官职后缀（识别 title 段是否真官职·防吸收描述/状态垃圾）
var _OFF_TITLE_SUFFIX = /(尚书|侍郎|大学士|学士|都御史|通政使|寺卿|少卿|祭酒|司业|总督|总制|经略|督师|提督|巡抚|总兵|副总兵|参将|游击|布政使|按察使|参政|参议|知府|同知|知州|知县|给事中|詹事|洗马|修撰|编修|检讨|监正|监副|院使|宗人令|宗正|都督|都指挥|指挥使|镇抚|太师|太傅|太保|少师|少傅|少保)/;
function _offGetCharOfficeTitles(ch, opts) {
  if (!ch) return [];
  var arr = [];
  if (ch.officialTitle) arr.push(ch.officialTitle);
  if (Array.isArray(ch.officialTitles)) arr = arr.concat(ch.officialTitles);
  if (Array.isArray(ch.concurrentTitles)) arr = arr.concat(ch.concurrentTitles);
  if (ch.concurrentTitle) String(ch.concurrentTitle).split(/[、,，;；\s]+/).forEach(function(t){ arr.push(t); });
  // 补：title 字段里 officialTitle 缺的官职段（剧本完整描述常落 title·治兼职丢高职，如张瑞图 title 含礼部尚书）。
  //   保留 officialTitle 原项不拆（保状态）；官职后缀过滤防垃圾；跳含罢/致仕等状态段。
  // 11-13：title 整串写的是旧衔或离职、贬谪处分（「翰林侍读学士·告归」「前门下侍郎·建炎初被贬」）时，各段都不算现任
  if (ch.title && ch.title !== ch.officialTitle && !/罢|致仕|削籍|闲住|闲居|告归|乞休|夺职|守制|丁忧/.test(ch.officialTitle || '') && !_offIsFormerTitle(ch.title)) {
    String(ch.title).split(/[·、，,；;]/).forEach(function(seg){
      var raw = String(seg || '').trim();
      if (!raw || /罢|致仕|丁忧|守制|削籍|闲住|闲居|告归|养病|候起|候简|前任|原任/.test(raw)) return;
      // 旧衔与贬谪处分段不是现任（11-13）：原先把「前」字剥掉，「前尚书右丞」「前门下侍郎」反成了现任诉求，
      //   绍宋许翰被坐上尚书右丞、耿南仲被坐上吏部侍郎。「前军统制」之类的「前」是军号，不算旧衔，也不再剥。
      if (_offIsFormerTitle(raw)) return;
      var clean = raw.replace(/[（(].*?[)）]/g, '').replace(/^(原|署理?|权|试|兼署?|兼理|兼管|兼|加授?|加衔|加|赠|追|带管|协理)/, '').trim();
      if (clean.length >= 2 && _OFF_TITLE_SUFFIX.test(clean) && !arr.some(function(x){ return String(x).indexOf(clean) >= 0; })) arr.push(clean);
    });
  }
  var titles = _offUniqueTitles(arr);
  if (!opts || !opts.displayOnly) return titles;
  // Display only: composite titles and separately registered seats must not repeat.
  // Exact components, not substring matching: 检校礼部尚书 is not 礼部尚书.
  var seen = Object.create(null), out = [];
  titles.forEach(function(t) {
    var parts = /[（(]/.test(t) ? [t] : t.split(/[·、，,；;]/).map(function(x){ return x.trim(); }).filter(Boolean);
    var fresh = parts.filter(function(x){ return !seen[x.replace(/^兼(?:任)?/, '')]; });
    if (!fresh.length) return;
    out.push(fresh.length === parts.length ? t : fresh.join('、'));
    parts.forEach(function(x){ seen[x.replace(/^兼(?:任)?/, '')] = true; });
  });
  return out;
}

// 显示用·把某人全部官职(主职⊕兼职)拼为一行供 UI 显示多职(非仅主职)·主兼以「兼」连·兼职间顿号
// opts.fallback: 无规范官职时兜底文案(默认 '')
function _offFormatCharTitles(ch, opts) {
  opts = opts || {};
  var titles = _offGetCharOfficeTitles(ch, { displayOnly: true });
  if (!titles.length) return (opts.fallback != null) ? opts.fallback : '';
  if (titles.length === 1) return titles[0];
  return titles[0] + '　兼　' + titles.slice(1).join('、');
}

function _offIsConcurrentAppointment(spec, text) {
  spec = spec || {};
  if (spec.concurrent === true || spec.keepExisting === true || spec.keepCurrentOffice === true || spec.keepCurrent === true) return true;
  if (spec.mode === 'concurrent' || spec.appointmentMode === 'concurrent' || spec.action === 'concurrent') return true;
  var flag = String(spec.concurrent == null ? '' : spec.concurrent).toLowerCase();
  if (flag === 'true' || flag === '1' || flag === 'yes' || flag === 'y' || flag === '是' || flag === '兼任') return true;
  var raw = [
    text || '',
    spec.reason || '',
    spec.note || '',
    spec.raw || '',
    spec.mode || '',
    spec.action || '',
    spec.verb || ''
  ].join(' ');
  return /兼任|兼职|加兼|兼领|兼署|兼管|兼摄|兼差|兼掌|兼督|兼理/.test(raw);
}

function _offAddCharOfficeTitle(ch, title, opts) {
  if (!ch) return [];
  opts = opts || {};
  title = _offNormalizeTitleName(title);
  if (!title) return _offGetCharOfficeTitles(ch);

  var existing = _offGetCharOfficeTitles(ch);
  var currentMain = _offNormalizeTitleName(ch.officialTitle || '');
  var titles;

  if (opts.concurrent && currentMain) {
    titles = _offUniqueTitles([currentMain].concat(existing).concat([title]));
    ch.officialTitle = currentMain;
    if (!ch.position) ch.position = currentMain;
  } else {
    titles = _offUniqueTitles([title].concat(opts.keepConcurrent ? existing.filter(function(t){ return t !== title; }) : []));
    ch.officialTitle = title;
    ch.position = title;
  }

  var main = _offNormalizeTitleName(ch.officialTitle || '');
  var concurrent = titles.filter(function(t) { return t && t !== main; });
  ch.officialTitles = _offUniqueTitles([main].concat(concurrent));
  ch.concurrentTitles = concurrent;
  ch.concurrentTitle = concurrent.join('、');
  return ch.officialTitles;
}

function _offRemoveCharOfficeTitle(ch, title) {
  if (!ch) return [];
  title = _offNormalizeTitleName(title);
  if (!title) return _offGetCharOfficeTitles(ch);
  var titles = _offGetCharOfficeTitles(ch).filter(function(t) { return t !== title; });
  if (_offNormalizeTitleName(ch.officialTitle || '') === title) {
    ch.officialTitle = titles[0] || '';
  }
  if (_offNormalizeTitleName(ch.position || '') === title) {
    ch.position = ch.officialTitle || '';
  }
  var main = _offNormalizeTitleName(ch.officialTitle || '');
  var concurrent = titles.filter(function(t) { return t && t !== main; });
  ch.officialTitles = _offUniqueTitles((main ? [main] : []).concat(concurrent));
  ch.concurrentTitles = concurrent;
  ch.concurrentTitle = concurrent.join('、');
  // 同步描述性 title·否则卸任后 title 仍是旧官职·廷议等 137 处 `officialTitle||title` 回退会显示已失之职
  ch.title = main;
  return ch.officialTitles;
}

function _offFindPositionByName(positionName, deptHint, tree) {
  if (!positionName) return null;
  tree = tree || (typeof GM !== 'undefined' && GM.officeTree) || [];
  var found = null;
  var target = String(positionName || '').trim();
  var hint = String(deptHint || '').trim();
  function _matchDept(chain, nodeName) {
    if (!hint) return true;
    return chain.indexOf(hint) >= 0 || String(nodeName || '').indexOf(hint) >= 0;
  }
  function _matchPos(posName, strict) {
    if (!posName) return false;
    if (posName === target) return true;
    if (strict) return false;
    return target.indexOf(posName) >= 0 || posName.indexOf(target) >= 0;
  }
  function _search(strict, requireDept) {
    _offWalkOfficeTree(tree, function(n, curChain) {
      if (found || !n) return false;
      if (!requireDept || _matchDept(curChain, n.name)) {
        (n.positions || []).forEach(function(p) {
          if (found || !p) return;
          if (_matchPos(p.name || '', strict)) found = { pos: p, node: n, dept: n.name || '', deptPath: curChain };
        });
      }
      return found ? false : true;
    });
  }
  _search(true, !!hint);
  if (!found && hint) _search(true, false);
  if (!found) _search(false, !!hint);
  if (!found && hint) _search(false, false);
  return found;
}

// 树上选任有明确的衙门和座位，不走 AI 用的模糊认座。旧档缺 ID 时也必须唯一。
function _offExactPlayerSeat(world, action) {
  if (!action || !action.dept || typeof action.position !== 'string' || !action.position) return null;
  var matches = [], repeated = false;
  _offWalkOfficeTree(world.officeTree, function(n) {
    if (n._offDynamic) return;
    (n.positions || []).forEach(function(p) {
      if (!p || p._offDynamicPos || !p.name) return;
      if (n.name !== action.dept) {
        // “右侍郎·总督仓场”与另一部“右侍郎”也会被简写成同一职。
        if (String(p.name).split('·')[0] === action.position.split('·')[0]) repeated = true;
        return;
      }
      if (p.name !== action.position) return;
      if (action.departmentId && String(n.id) !== String(action.departmentId)) return;
      if (action.positionId && String(p.id) !== String(action.positionId)) return;
      matches.push({node:n, pos:p});
    });
  });
  if (matches.length !== 1) return null;
  var seat = matches[0], pos = seat.pos;
  if (pos.enabled === false || pos.status === 'abolished' || (pos.expiresTurn != null && world.turn >= pos.expiresTurn)) return null;
  seat.title = _offNormalizeTitleName(repeated && pos.name.indexOf(action.dept) !== 0 ? action.dept + pos.name : pos.name);
  return seat;
}

// 官制按钮已通过任免口即时落座。推演只核对事实，不把叙述里的重报再当成一次调任。
// 既不靠旧诏复活离任者，也不因一个人兼任，就把此人的全部职位锁死。
function _offPlayerAppointmentPlan(g) {
  var O = typeof TM !== 'undefined' && TM.OfficeHolderState;
  if (!O || !Array.isArray(g._edictTracker)) return null;
  var entries = g._edictTracker.filter(function(t) {
    return t && t._offTreeAppoint && (t.turn === g.turn || t._offApplied) &&
      !/^(cancelled|revoked|rejected|aborted|withdrawn|superseded|failed)$/.test(t.status);
  });
  if (!entries.length) return null;

  function inspect(t) {
    var a = t._appointmentAction || {}, seat = _offExactPlayerSeat(g, a);
    var ch = O.identity(g, a.characterId, a.character).char;
    if (!ch || ch.alive === false || ch.dead) return {reason:'未找到唯一的在世受任人'};
    if (!seat) return {reason:'未找到唯一有效的指定官职'};
    var held = O.read(g,seat.pos).characters.some(function(h) {
      return h.char === ch && (h.row.expiresTurn == null || g.turn < h.row.expiresTurn);
    });
    return {ch:ch, seat:seat, a:a, t:t, reason:held ? '' : '实任名册与指定人选不符'};
  }
  var held = entries.map(inspect).filter(function(r){ return !r.reason; });
  var active = held.filter(function(r){ return r.t.turn === g.turn; });

  function samePerson(row, r) {
    var id = row.characterId || row.charId;
    var label = row.name || row.person || row.charName || row.character;
    return id ? String(id) === String(r.ch.id) : label === r.ch.name || label === r.ch.id;
  }
  function sameSeat(row, r) {
    if (row.positionId && r.seat.pos.id) return String(row.positionId) === String(r.seat.pos.id);
    var dept = row.dept || (row.binding && row.binding.dept);
    var name = row.post || row.position || row.toPosition;
    return (!dept || dept === r.a.dept) && (name === r.a.position || name === r.a.dept + r.a.position);
  }
  function protect(output, fail) {
    if (!output || !held.length) return;
    // 普通人物更新不是调任指令。以后回合仍允许正式任免、去世、离职等独立事件。
    (Array.isArray(output.char_updates) ? output.char_updates : []).forEach(function(row) {
      if (!row || !row.updates || !row.updates.officialTitle) return;
      var r = held.find(function(x){return samePerson(row,x);});
      if (!r) return;
      if (_offGetCharOfficeTitles(r.ch).indexOf(row.updates.officialTitle) < 0) {
        fail('char_updates.officialTitle', r.t.id, r.ch.name + '已有官制任职；变动须走正式任免');
      }
      delete row.updates.officialTitle;
    });
    if (!active.length) return;
    ['office_assignments','appointments','office_changes','personnel_changes'].forEach(function(k) {
      if (!Array.isArray(output[k])) return;
      output[k] = output[k].filter(function(row) {
        if (!row) return true;
        var action = String(row.action || 'appoint').toLowerCase(), text = String(row.change || row.desc || '');
        if (/抄家|抄没|籍没|查抄|下狱|入狱|系狱|捉拿|逮捕|流放|发配|戍边|致仕|退休|赐死|斩|诛|病故|处死/.test(text + (row.reason || ''))) return true;
        if (k === 'personnel_changes') {
          if (!/任|命|授|拜|擢|迁|转|升|为|罢|免|革职|撤职|黜/.test(text) && !row.former) return true;
        } else if (!/^(appoint|transfer|concurrent|dismiss|promote|demote)$/.test(action) && !/兼/.test(action)) return true;
        if (/^(promote|demote)$/.test(action) && !row.newPosition) return true;
        var concurrent = _offIsConcurrentAppointment(row, text || row.post || row.position) ||
          (row.binding && _offIsConcurrentAppointment(row.binding, row.toPosition));
        return !active.some(function(r) {
          var person = samePerson(row,r);
          var seat = sameSeat(row,r) || (row.newPosition && sameSeat({dept:row.newDept || row.dept,position:row.newPosition},r));
          // 多员额可以增补他人；仅同席重报或明确顶替单员额才拦截。
          if (!person) return seat && !!(row.dept || row.positionId || row.newDept || row.binding && row.binding.dept) &&
            O.read(g,r.seat.pos).establishedCount <= 1;
          if (seat) return true;
          if (action === 'dismiss') return k !== 'office_changes';
          if (!concurrent) return true;
          return !!text && text.indexOf(r.a.position) >= 0;
        });
      });
    });
  }
  function finish(personnel, fail, syncFailed, selected) {
    entries.forEach(function(t) {
      if (t.turn !== g.turn || (selected && selected.indexOf(t) < 0)) return;
      var r = inspect(t), a = t._appointmentAction || {};
      var reason = syncFailed ? '官制名册同步失败' : r.reason;
      var label = a.dept && a.position && String(a.position).indexOf(a.dept) !== 0 ? a.dept + a.position : a.position;
      if (!reason) {
        var title = _offNormalizeTitleName(a.claimTitle || a.position);
        var titles = a.mode === 'concurrent' ? r.ch.concurrentTitles || [] : [r.ch.officialTitle];
        if (!Array.isArray(titles) || titles.indexOf(title) < 0) reason = '人物主兼职与实任名册不符';
      }
      var name = r.ch && r.ch.name || a.character || '待核人选';
      var change = (a.mode === 'concurrent' ? '加兼' : '就任') + (label || '待核官职');
      t._offApplied = !reason;
      t.status = reason ? 'failed' : 'executed';
      t.progressPercent = reason ? 0 : 100;
      t.feedback = name + change + (reason ? '未落实：' + reason : '，实任名册已核。');
      if (TM.EdictOutcomes && TM.EdictOutcomes.recordAppointment) TM.EdictOutcomes.recordAppointment(g, t, {
        characterId:r.ch && r.ch.id || a.characterId, departmentId:r.seat && r.seat.node.id || a.departmentId,
        positionId:r.seat && r.seat.pos.id || a.positionId, dept:a.dept, position:a.position, mode:a.mode
      });
      if (reason) fail('office_appointment', t.id, t.feedback);
      else if (!personnel.some(function(p){return p && p.edictId === t.id && p.source === 'office-tree';})) {
        personnel.push({name:name, change:change, edictId:t.id, source:'office-tree'});
      }
    });
  }
  function postEdict(rows, fail) {
    var matched = entries.filter(function(t){
      var a = t._appointmentAction;
      return a && t.turn === g.turn && rows.some(function(row){
        return row.edictId === t.id && row.character === a.character && row.characterId === a.characterId &&
          row.dept === a.dept && row.departmentId === a.departmentId && row.position === a.position &&
          row.positionId === a.positionId && row.concurrent === (a.mode === 'concurrent');
      });
    });
    // Agent 尚未经过 SC1，照同一真实名册核验；LLM 已有回执的不能再签一次。
    finish([],fail,false,matched.filter(function(t){ return !t._offApplied; }));
    var effects = [];
    matched.forEach(function(t){
      if (!t._offApplied || t._offPostEffects || inspect(t).reason) return;
      t._offPostEffects = true;
      effects.push(t._appointmentAction);
    });
    return effects;
  }
  return {protect:protect, finish:finish, postEdict:postEdict};
}

function _offSeatPersonInPosition(pos, person, opts) {
  opts = opts || {};
  if (!pos || !person) return { ok: false, reason: 'missing position/person' };
  _offMigratePosition(pos);
  var resolved = _offCheckAppointment(pos, person);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  var entriesBefore = _offAllHolderEntries(pos);
  var oldEntry = entriesBefore[0] || null;
  if (opts.replace !== false && oldEntry && String(oldEntry.characterId || '') !== resolved.characterId) {
    var dismissed = _offDismissCharacter(pos, oldEntry.characterId || oldEntry.name);
    if (!dismissed.ok) return dismissed;
  }
  var appointed = _offAppointCharacter(pos, resolved.char);
  if (!appointed.ok) return appointed;
  if (pos.publicTreasury) {
    pos.publicTreasury.currentHead = resolved.name;
    pos.publicTreasury.currentHeadId = resolved.characterId;
  }
  return { ok: true, oldHolder: oldEntry ? oldEntry.name : '', holders: _offAllHolders(pos) };
}

// 让位前先核受任资格，避免新任被权限或薪给合同挡住却已免去原官。
function _offCheckAppointment(pos, characterOrId, options) {
  if (!pos || !characterOrId) return { ok: false, reason: 'missing-position-or-character' };
  options = options || {};
  var nativeWorld = options.world || (typeof GM !== 'undefined' ? GM : null);
  if (typeof TM !== 'undefined' && TM.NativeWorld && !TM.NativeWorld.officePermission(nativeWorld, pos, options.actorCharacterId)) return {ok:false,reason:'native-appointment-authority-denied'};
  var resolved = _offResolveCharacterIdentity(characterOrId, options.world);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  if (typeof TM !== 'undefined' && TM.NativeWorld && TM.NativeWorld.enabled(nativeWorld)) {
    if (!TM.StartContracts.isAlive(resolved.char)) return {ok:false,reason:'native-appointment-dead'};
    if (!Array.isArray(pos.salaryPayments) || pos.salaryPayments.some(function(p){return !p||!Number.isFinite(p.amountPer30Days)||p.amountPer30Days<0||!nativeWorld.nativeWorld.accounts.some(function(a){return a.id===p.accountId;});})) return {ok:false,reason:'native-appointment-salary-contract-required'};
  }
  return resolved;
}

/** 稳定 ID 任命：优先填占位；无占位则扩展。 */
function _offAppointCharacter(pos, characterOrId, options) {
  options = options || {};
  var resolved = _offCheckAppointment(pos, characterOrId, options);
  if (!resolved.ok) return resolved;
  var tenureWorld = _offRuntimeWorld(options.world);
  var appointedTurn = (tenureWorld && tenureWorld.turn) || 0;
  _offMigratePosition(pos, options.world);
  if (!Array.isArray(pos.actualHolders)) pos.actualHolders = [];
  // ── 幽灵 holder 净化 ── 老剧本/老存档 holder 字段写了名字但 GM.chars 无此人·
  // 这种 ghost 占据 primary 位·新任会被挤为次席·导致 UI 渲染仍显「空缺」。
  // 任命前一律将 ghost 名转为占位·让新任能登 primary。
  pos.actualHolders.forEach(function(holder) {
    if (!holder || !holder.name || holder.generated === false) return;
    var holderResult = _offMigrateHolderIdentity(holder, options.world);
    if (!holderResult.ok && holderResult.reason !== 'ambiguous-character-name') {
      holder._ghostPurged = holder.name;
      holder.name = '';
      delete holder.characterId;
      holder.generated = false;
      if (!holder.placeholderId) holder.placeholderId = 'ph_' + Math.random().toString(36).slice(2,8);
    }
  });
  if (pos.actualHolders.some(function(holder) {
    return holder && holder.generated !== false && String(holder.characterId || '') === resolved.characterId;
  })) return { ok: true, alreadyAppointed: true, characterId: resolved.characterId };
  // 找第一个 generated:false 占位
  var slot = pos.actualHolders.find(function(h){return h && h.generated===false;});
  if (slot) {
    slot.name = resolved.name;
    slot.characterId = resolved.characterId;
    slot.generated = true;
    slot.appointedTurn = appointedTurn;
    delete slot.identityStatus;
    delete slot.appointmentId;
    delete slot.expiresTurn;
    delete slot.endedTurn;
  } else {
    // 无占位——扩展一个（编制可能因此增加）
    slot = {
      characterId: resolved.characterId,
      name: resolved.name,
      generated: true,
      appointedTurn: appointedTurn
    };
    pos.actualHolders.push(slot);
    if (pos.actualHolders.length > pos.establishedCount) pos.establishedCount = pos.actualHolders.length;
    if (pos.actualHolders.length > pos.headCount) pos.headCount = pos.actualHolders.length;
    pos.actualCount = pos.actualHolders.length;
  }
  if(pos.unrecordedCount>0)pos.unrecordedCount--;
  if(pos.occupancyStatus)pos.occupancyStatus='occupied';
  _offSyncLegacyHolderFields(pos, options.world);
  _offTreasuryHandover(pos,null,resolved.characterId,options.world,'任命交割');
  // 真实任命单独签发单调递增任期编号；幂等重调不会开新任期，同回合先免后任会开新任期。
  delete slot._appointmentEpisode;
  if (tenureWorld && Number.isSafeInteger(slot.appointedTurn) && slot.appointedTurn >= 1) {
    var seq = Object.hasOwn(tenureWorld, '_officeAppointmentSequence') ? tenureWorld._officeAppointmentSequence : 0;
    if (Number.isSafeInteger(seq) && seq >= 0 && seq < Number.MAX_SAFE_INTEGER) {
      slot._appointmentEpisode = seq + 1;
      tenureWorld._officeAppointmentSequence = seq + 1;
    }
  }
  // vacancyCount 同步：编制 - 已任 (而非旧值)
  if (typeof pos.establishedCount === 'number') {
    pos.vacancyCount = Math.max(0, pos.establishedCount - _offMaterializedCount(pos) - (pos.unrecordedCount||0));
  }
  return { ok: true, characterId: resolved.characterId, holder: slot };
}

/** 姓名兼容入口：仅唯一姓名可迁移；同名时明确拒绝。 */
function _offAppointPerson(pos, person) {
  return _offAppointCharacter(pos, person);
}

/** 稳定 ID 罢免：留下 generated:false 占位（不变更编制）。 */
function _offDismissCharacter(pos, characterOrId, options) {
  if (!pos || !characterOrId) return { ok: false, reason: 'missing-position-or-character' };
  options = options || {};
  var nativeWorld = options.world || (typeof GM !== 'undefined' ? GM : null);
  if (typeof TM !== 'undefined' && TM.NativeWorld && !TM.NativeWorld.officePermission(nativeWorld, pos, options.actorCharacterId)) return {ok:false,reason:'native-appointment-authority-denied'};
  var resolved = _offResolveCharacterIdentity(characterOrId, options.world);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  _offMigratePosition(pos, options.world);
  if (!Array.isArray(pos.actualHolders)) pos.actualHolders = [];
  var idx = pos.actualHolders.findIndex(function(holder) {
    return holder && holder.generated !== false && String(holder.characterId || '') === resolved.characterId;
  });
  if (idx >= 0 && _offDeclaredPublicTreasury(options.world)) {
    pos.actualHolders.splice(idx,1);pos.occupancyStatus=pos.actualHolders.length||pos.unrecordedCount?'occupied':'vacant';pos.vacancyCount=Math.max(0,pos.establishedCount-pos.actualHolders.length-(pos.unrecordedCount||0));
  } else if (idx >= 0) {
    // 替换为占位（保持位置计数）
    pos.actualHolders[idx] = {
      name: '', generated: false,
      placeholderId: 'ph_' + Math.random().toString(36).slice(2,8),
      vacatedBy: resolved.name,
      vacatedCharacterId: resolved.characterId,
      vacatedTurn: (typeof GM!=='undefined' && GM.turn) || 0
    };
  }
  _offSyncLegacyHolderFields(pos, options.world);
  if(idx>=0)_offTreasuryHandover(pos,resolved.characterId,null,options.world,'卸任交割');
  return idx >= 0
    ? { ok: true, characterId: resolved.characterId }
    : { ok: false, reason: 'holder-not-found', characterId: resolved.characterId };
}

function _offDismissPerson(pos, person) {
  return _offDismissCharacter(pos, person);
}

/** 真正腾空一个具名席位；用于继承等必须产生官缺的控制权交接。 */
function _offVacatePersonSlot(pos, characterOrId, reason, world) {
  if (!pos || !characterOrId) return { ok: false, reason: 'missing-position-or-character' };
  var resolved = _offResolveCharacterIdentity(characterOrId, world);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  _offMigratePosition(pos, world);
  if (!Array.isArray(pos.holderHistory)) pos.holderHistory = [];
  pos.holderHistory.push({
    characterId: resolved.characterId,
    name: resolved.name,
    until: (typeof GM !== 'undefined' && GM.turn) || 0,
    reason: reason || 'succession'
  });
  if (Array.isArray(pos.actualHolders)) {
    pos.actualHolders = pos.actualHolders.filter(function(h) {
      return !(h && String(h.characterId || '') === resolved.characterId && h.generated !== false);
    });
  }
  _offSyncLegacyHolderFields(pos, world);
  var established = Number(pos.establishedCount);
  if (!Number.isFinite(established) || established < 0) established = Number(pos.headCount);
  if (!Number.isFinite(established) || established < 0) established = 1;
  pos.vacancyCount = Math.max(0, Math.floor(established) - pos.actualCount);
  if(pos.occupancyStatus)pos.occupancyStatus=pos.actualCount?'occupied':'vacant';
  _offTreasuryHandover(pos,resolved.characterId,null,world,reason||'卸任交割');
  return { ok: true, characterId: resolved.characterId };
}

/** 扫遍官制树·按稳定角色 ID 清除所有 holder 登记（死亡/贬谪/退隐级联）
 * 返回 { vacated: [{dept, pos, rank}...] } 供事件日志使用
 * reason: 'death' | 'demote' | 'retire' | 'exile' | 'execute'
 */
function _offVacateByCharId(characterId, reason, tree, options) {
  options = options || {};
  var resolved = _offResolveCharacterIdentity(characterId, options.world);
  if (!resolved.ok) return { ok: false, reason: resolved.reason, vacated: [] };
  tree = tree || (typeof GM !== 'undefined' && GM.officeTree) || [];
  var vacated = [];
  _offWalkOfficeTree(tree, function(n, curChain) {
    (n.positions || []).forEach(function(p) {
      if (!p || p === options.keepPosition) return;
      _offMigratePosition(p, options.world);
      var hit = _offAllHolderEntries(p, options.world).some(function(holder) {
        return String(holder.characterId || '') === resolved.characterId;
      });
      if (!hit) return;
      var result = options.leaveVacancy === true
        ? _offVacatePersonSlot(p, resolved.char, reason, options.world)
        : _offDismissCharacter(p, resolved.char, { world: options.world });
      if (!result.ok) throw new Error('官职稳定 ID 注销失败: ' + result.reason);
      if (p.publicTreasury) {
        var headMatches = String(p.publicTreasury.currentHeadId || '') === resolved.characterId;
        if (!p.publicTreasury.currentHeadId && p.publicTreasury.currentHead) {
          var legacyHead = _offResolveCharacterIdentity(p.publicTreasury.currentHead, options.world);
          headMatches = legacyHead.ok && legacyHead.characterId === resolved.characterId;
        }
        if (headMatches) {
          p.publicTreasury.previousHead = resolved.name;
          p.publicTreasury.previousHeadId = resolved.characterId;
          p.publicTreasury.currentHead = null;
          p.publicTreasury.currentHeadId = '';
        }
      }
      vacated.push({
        characterId: resolved.characterId,
        name: resolved.name,
        dept: n.name, pos: p.name, rank: p.rank || '', chain: curChain, reason: reason || ''
      });
    });
  });
  return { ok: true, characterId: resolved.characterId, vacated: vacated };
}

/** 旧姓名兼容：仅当前世界唯一姓名可迁移，歧义姓名绝不猜测。 */
function _offVacateByCharName(charName, reason, tree, options) {
  options = options || {};
  var resolved = _offResolveCharacterIdentity(charName, options.world);
  if (!resolved.ok) return { ok: false, reason: resolved.reason, vacated: [] };
  return _offVacateByCharId(resolved.characterId, reason, tree, options);
}

/** 扫全局·清除所有 alive===false 或找不到的 holder（endturn 兜底 sweep）
 * 用于捕获未发 character:death 事件但实际已死的角色遗留
 */
function _offSweepGhostHolders() {
  if (typeof GM === 'undefined' || !GM.officeTree) return { swept: [] };
  var swept = [];
  _offWalkOfficeTree(GM.officeTree, function(n) {
    (n.positions || []).forEach(function(p) {
      if (!p) return;
      _offMigratePosition(p);
      _offAllHolderEntries(p).slice().forEach(function(holder) {
        var resolved = _offResolveCharacterIdentity(holder.characterId || holder.name);
        if (resolved.ok && resolved.char.alive !== false && !resolved.char.dead) return;
        // 同名歧义不是幽灵：保留旧行等待显式迁移，绝不任选一人。
        if (!resolved.ok && resolved.reason === 'ambiguous-character-name') return;
        if (resolved.ok) {
          _offVacateByCharId(resolved.characterId, 'ghost-sweep');
        } else {
          if (!Array.isArray(p.holderHistory)) p.holderHistory = [];
          p.holderHistory.push({
            characterId: holder.characterId || '', name: holder.name,
            until: Number(GM.turn) || 0, reason: 'ghost-sweep'
          });
          p.actualHolders = p.actualHolders.filter(function(row) { return row !== holder; });
          _offSyncLegacyHolderFields(p);
        }
        swept.push({ characterId: holder.characterId || '', name: holder.name, dept: n.name, pos: p.name });
      });
    });
  });
  return { swept: swept };
}

/** 获取部门的聚合统计 */
function _offDeptStats(dept) {
  var stats = { headCount: 0, actualCount: 0, materialized: 0, vacant: 0, overstaffed: 0, unmaterialized: 0, unrecorded:0, holders: [] };
  _offWalkOfficeTree([dept], function(n) {
    (n.positions||[]).forEach(function(p) {
      var posStats = _offPositionStats(p);
      stats.headCount += posStats.headCount;
      stats.actualCount += posStats.actualCount;
      stats.materialized += posStats.materialized;
      stats.vacant += posStats.vacant;
      stats.overstaffed += posStats.overstaffed;
      stats.unmaterialized += posStats.unmaterialized;
      stats.unrecorded += posStats.unrecorded||0;
      posStats.holders.forEach(function(h) { stats.holders.push(h); });
    });
  });
  return stats;
}

/** 获取整棵树的聚合统计 */
function _offTreeStats(tree) {
  var stats = { headCount: 0, actualCount: 0, materialized: 0, vacant: 0, overstaffed: 0, unmaterialized: 0, unrecorded:0, depts: 0 };
  _offWalkOfficeTree(tree||[], function(n) {
    stats.depts++;
    (n.positions||[]).forEach(function(p) {
      var posStats = _offPositionStats(p);
      stats.headCount += posStats.headCount;
      stats.actualCount += posStats.actualCount;
      stats.materialized += posStats.materialized;
      stats.vacant += posStats.vacant;
      stats.overstaffed += posStats.overstaffed;
      stats.unmaterialized += posStats.unmaterialized;
      stats.unrecorded += posStats.unrecorded||0;
    });
  });
  return stats;
}

var RANK_HIERARCHY = [
  {id:'z1',label:'正一品',level:1,salary:100,color:'var(--gold-400)'},
  {id:'c1',label:'从一品',level:2,salary:90,color:'var(--gold-400)'},
  {id:'z2',label:'正二品',level:3,salary:80,color:'var(--gold-400)'},
  {id:'c2',label:'从二品',level:4,salary:72,color:'var(--gold-400)'},
  {id:'z3',label:'正三品',level:5,salary:65,color:'var(--amber-400)'},
  {id:'c3',label:'从三品',level:6,salary:58,color:'var(--amber-400)'},
  {id:'z4',label:'正四品',level:7,salary:50,color:'var(--amber-400)'},
  {id:'c4',label:'从四品',level:8,salary:44,color:'var(--amber-400)'},
  {id:'z5',label:'正五品',level:9,salary:38,color:'var(--celadon-400)'},
  {id:'c5',label:'从五品',level:10,salary:33,color:'var(--celadon-400)'},
  {id:'z6',label:'正六品',level:11,salary:28,color:'var(--celadon-400)'},
  {id:'c6',label:'从六品',level:12,salary:24,color:'var(--celadon-400)'},
  {id:'z7',label:'正七品',level:13,salary:20,color:'var(--color-foreground-secondary)'},
  {id:'c7',label:'从七品',level:14,salary:17,color:'var(--color-foreground-secondary)'},
  {id:'z8',label:'正八品',level:15,salary:14,color:'var(--ink-300)'},
  {id:'c8',label:'从八品',level:16,salary:12,color:'var(--ink-300)'},
  {id:'z9',label:'正九品',level:17,salary:10,color:'var(--ink-300)'},
  {id:'c9',label:'从九品',level:18,salary:8,color:'var(--ink-300)'}
];

// S6·品级表剧本可 override（跨朝代）：剧本可经 GM.rankHierarchy / P.engineConstants.rankHierarchy 提供本朝品阶
//   （如秦汉秩禄「万石/二千石/比二千石」·宋寄禄官阶），各项需含 {label, level}（level 越小越高）。
//   无 override（或无效）→ 返明清九品十八级默认 RANK_HIERARCHY ＝ 字节级零回归。
function _activeRankHierarchy() {
  try {
    var ov = (typeof GM !== 'undefined' && GM && GM.rankHierarchy)
      || (typeof P !== 'undefined' && P && P.engineConstants && P.engineConstants.rankHierarchy) || null;
    if (Array.isArray(ov) && ov.length && ov[0] && ov[0].label != null && ov[0].level != null) return ov;
  } catch (e) {}
  return RANK_HIERARCHY;
}

/** 根据品级文本获取level（数字越小品级越高）·走 _activeRankHierarchy（剧本可 override·跨朝代） */
function getRankLevel(rankStr) {
  if (!rankStr) return 99;
  var H = _activeRankHierarchy();
  for (var i = 0; i < H.length; i++) {
    if (rankStr.indexOf(H[i].label) >= 0) return H[i].level;
  }
  return 99;
}

/** 获取品级信息·走 _activeRankHierarchy（剧本可 override·跨朝代） */
function getRankInfo(rankStr) {
  if (!rankStr) return null;
  var H = _activeRankHierarchy();
  for (var i = 0; i < H.length; i++) {
    if (rankStr.indexOf(H[i].label) >= 0) return H[i];
  }
  return null;
}

/**
 * 规范官阶数值。官阶表以 level 数值越小越高为唯一契约；非法值不猜测。
 * @param {number|string|Object} value
 * @returns {number|null}
 */
function normalizeRankLevel(value) {
  if (value && typeof value === 'object') {
    if (value.rankLevel !== undefined) value = value.rankLevel;
    else if (value.level !== undefined) value = value.level;
    else value = value.rank || value.officialTitle || value.title;
  }
  var H = _activeRankHierarchy();
  if (typeof value === 'string' && value.trim() && !/^[-+]?\d+(?:\.\d+)?$/.test(value.trim())) {
    var fromText = getRankInfo(value);
    return fromText && Number.isFinite(Number(fromText.level)) ? Number(fromText.level) : null;
  }
  var n = Number(value);
  if (!Number.isFinite(n)) return null;
  for (var i = 0; i < H.length; i++) {
    if (Number(H[i] && H[i].level) === n) return n;
  }
  return null;
}

/** 按 level 或角色对象取得当前朝代官阶元数据。 */
function getRankMeta(value, rankText) {
  var H = _activeRankHierarchy();
  var level = normalizeRankLevel(value);
  if (level == null && rankText) level = normalizeRankLevel(rankText);
  if (level == null && value && typeof value === 'object') {
    level = normalizeRankLevel(value.officialTitle || value.title || value.rank);
  }
  if (level == null) return null;
  for (var i = 0; i < H.length; i++) {
    if (Number(H[i] && H[i].level) === level) return H[i];
  }
  return null;
}

/** 人物可见品秩：实授官职和明确官品文本；社会地位/default rankLevel 不作官品。 */
function getCharacterRankLabel(ch, world) {
  if (!ch) return '';
  var G = world || (typeof GM !== 'undefined' ? GM : null), H = _activeRankHierarchy();
  var best = null, explicit = typeof ch.rank === 'string' ? ch.rank.trim() : '';
  function consider(value) {
    if (typeof value !== 'string' || !value.trim() || /^[-+]?\d+(?:\.\d+)?$/.test(value.trim())) return;
    var label = value.trim(), meta = null;
    H.forEach(function(r) { if (r && r.label && label.indexOf(r.label) >= 0 && (!meta || r.label.length > meta.label.length)) meta = r; });
    if (!meta) return;
    if (!best || Number(meta.level) < best.level) best = { label: label, level: Number(meta.level) };
  }
  function isHolder(value) {
    if (!value) return false;
    if (typeof value === 'object') return value.id && ch.id ? value.id === ch.id : value.name === ch.name;
    return value === ch.name || (ch.id && value === ch.id);
  }
  var titles = [];
  [ch.officialTitle, ch.title].concat(ch.concurrentTitles || []).forEach(function(s) {
    if (typeof s !== 'string') return;
    s.split(/[·、，,；;]|兼署|兼理|兼管|兼|加授|加官|加衔/).forEach(function(x) {
      x = x.trim(); if (x && titles.indexOf(x) < 0) titles.push(x);
    });
  });
  (function walk(nodes) {
    (Array.isArray(nodes) ? nodes : nodes ? [nodes] : []).forEach(function(n) {
      if (!n) return;
      (n.positions || []).forEach(function(p) {
        if (!p) return;
        var bound = p.holderId && ch.id ? p.holderId === ch.id : isHolder(p.holder);
        bound = bound || (p.actualHolders || []).some(isHolder) || (p.additionalHolders || []).some(isHolder);
        var faction = p.faction || p.ownerFactionId || n.faction || n.ownerFactionId;
        var sameRealm = !faction || !ch.faction || faction === ch.faction;
        // 只认完整官名，不让商旅身份中的单字撞中官衔关键词。
        if (bound || (sameRealm && titles.indexOf(p.name) >= 0)) consider(p.rank);
      });
      ['depts','subs','children'].forEach(function(k) { if (n[k]) walk(n[k]); });
    });
  })(G && G.officeTree);
  consider(explicit);
  if (best) return best.label;
  return explicit && !/^[-+]?\d+(?:\.\d+)?$/.test(explicit) ? explicit : '';
}

function _orderedRankHierarchy() {
  return _activeRankHierarchy().filter(function(meta) {
    return meta && Number.isFinite(Number(meta.level));
  }).slice().sort(function(a, b) { return Number(a.level) - Number(b.level); });
}

/** 官阶资序权重：最高官为表长，最低官为 1；不依赖固定十八级。 */
function getRankSeniorityScore(value, rankText) {
  var meta = getRankMeta(value, rankText);
  if (!meta) return 0;
  var H = _orderedRankHierarchy();
  for (var i = 0; i < H.length; i++) {
    if (Number(H[i].level) === Number(meta.level)) return H.length - i;
  }
  return 0;
}

/** 低阶负担权重：最高官为 1，最低官为表长，用于向上孝敬等明确的低阶负担。 */
function getRankInferiorityScore(value, rankText) {
  var meta = getRankMeta(value, rankText);
  if (!meta) return 0;
  var H = _orderedRankHierarchy();
  for (var i = 0; i < H.length; i++) {
    if (Number(H[i].level) === Number(meta.level)) return i + 1;
  }
  return 0;
}

/** 优先使用本朝 rank metadata 的俸禄；缺少 salary 时按资序给出有限兼容值。 */
function getRankSalary(value, rankText) {
  var meta = getRankMeta(value, rankText);
  if (!meta) return 0;
  var salary = Number(meta.salary !== undefined ? meta.salary : meta.monthlySalary);
  if (Number.isFinite(salary) && salary >= 0) return salary;
  return getRankSeniorityScore(meta) * 8;
}

function getRankGrainSalary(value, rankText) {
  var meta = getRankMeta(value, rankText);
  if (!meta) return 0;
  var grain = Number(meta.grainSalary !== undefined ? meta.grainSalary : meta.salaryGrain);
  if (Number.isFinite(grain) && grain >= 0) return grain;
  return getRankSalary(meta) * 0.2;
}

/** 默认将当前官阶表最高三分之一视为高官；topCount 可用于更窄的礼遇门槛。 */
function isHighOfficial(value, topCount) {
  var meta = getRankMeta(value);
  if (!meta) return false;
  var H = _orderedRankHierarchy();
  var limit = Number(topCount);
  if (!Number.isFinite(limit) || limit < 1) limit = Math.max(1, Math.ceil(H.length / 3));
  limit = Math.min(H.length, Math.floor(limit));
  for (var i = 0; i < limit; i++) {
    if (Number(H[i].level) === Number(meta.level)) return true;
  }
  return false;
}

/** 计算官员满意度（大材小用/小材大用检测） */
function calcOfficialSatisfaction(charName, posRank, deptName) {
  var ch = findCharByName(charName);
  if (!ch) return { score: 50, label: '未知' };
  // 能力综合分
  var abilityScore = ((ch.intelligence||50) + (ch.administration||50) + (ch.military||50)) / 3;
  var rankLevel = getRankLevel(posRank);
  // 品级越高→需要越高能力；按当前朝代实际 hierarchy 长度归一，不硬编码 18/19。
  var hierarchyLength = Math.max(1, _orderedRankHierarchy().length);
  var seniority = getRankSeniorityScore(rankLevel);
  var expectedAbility = hierarchyLength <= 1 ? 60 : 30 + ((seniority - 1) / (hierarchyLength - 1)) * 60;
  var diff = abilityScore - expectedAbility;
  // 野心影响：野心高的人在低品级更不满
  var ambitionPenalty = getRankInferiorityScore(rankLevel) > Math.ceil(hierarchyLength * 0.55) ? (ch.ambition||50) * 0.3 : 0;
  var satisfaction = 50 + diff * 0.8 - ambitionPenalty;
  satisfaction = Math.max(0, Math.min(100, Math.round(satisfaction)));
  var label = satisfaction > 75 ? '志得意满' : satisfaction > 55 ? '安于其位' : satisfaction > 35 ? '郁郁不得志' : '怀才不遇';
  return { score: satisfaction, label: label };
}


/** 按需具象化——为未具象的在任官员生成角色 */
async function _offMaterialize(deptName, posName) {
  if (!P.ai || !P.ai.key) { toast('需要AI密钥'); return; }
  // 找到职位
  var _pos = null, _dept = null;
  (function _f(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (n.name === deptName) { (n.positions||[]).forEach(function(p) { if (p.name === posName) { _pos = p; _dept = n; } }); } if (Array.isArray(n.subs)) _f(n.subs); }); })(GM.officeTree||[]);
  if (!_pos) { toast('找不到职位'); return; }
  if (typeof _offMigratePosition === 'function') _offMigratePosition(_pos);
  var _m = _offMaterializedCount(_pos);
  if (_m >= (_pos.actualCount||0)) { toast('此职位所有在任者已具象'); return; }
  var _dynasty = '';
  var _sc4 = (typeof findScenarioById === 'function' && GM.sid) ? findScenarioById(GM.sid) : null;
  if (_sc4) _dynasty = (_sc4.era||'') + (_sc4.dynasty||'');
  var _existNames = (GM.chars||[]).map(function(c) { return c.name; });
  try {
    toast('正在生成角色...');
    var prompt = '背景：' + (_dynasty||'中国古代') + '。为' + deptName + '的' + posName + '（' + (_pos.rank||'') + '）生成1名任职者。\n'
      + '优先用真实历史人物，找不到则虚构。\n'
      + '已有角色：' + _existNames.slice(0,15).join('、') + '\n'
      + '返回JSON：{"name":"人名","personality":"性格","intelligence":60,"administration":60,"military":40,"loyalty":60,"ambition":50}';
    // 时空约束·clauseOnly(短 JSON 具象化口·防大名单干扰结构)·新任职者尚未入 GM·无涉议名单只挂总纲铁律·防按史书卒年拒生/据史定身份(typeof 守卫防加载序)
    if (typeof _buildTemporalConstraint === 'function') {
      try { prompt += _buildTemporalConstraint(null, { clauseOnly: true }); } catch (_offTcE) {}
    }
    var c = await callAI(prompt, 500, null, (typeof _useSecondaryTier === 'function' && _useSecondaryTier()) ? 'secondary' : undefined);  // 【降本2026-06-19】角色具象化(机械生成)走次 API
    var parsed = extractJSON(c);
    if (parsed && parsed.name) {
      if (!GM.chars) GM.chars = [];
      if (!GM.chars.find(function(ch){ return ch.name === parsed.name; })) {
        createRuntimeCharacter({
          name: parsed.name, title: posName, officialTitle: posName,
          personality: parsed.personality||'', intelligence: parsed.intelligence||55,
          administration: parsed.administration||55, military: parsed.military||40,
          loyalty: parsed.loyalty||55, ambition: parsed.ambition||45,
          location: GM._capital||'京城', alive: true,
          valor: parsed.valor||40, diplomacy: parsed.diplomacy||50, stress: 0
        });
      }
      // 加入holders
      if (!_pos.additionalHolders) _pos.additionalHolders = [];
      if (!_pos.holder) { _pos.holder = parsed.name; }
      else { _pos.additionalHolders.push(parsed.name); }
      toast('已生成：' + parsed.name);
      if (typeof renderOfficeTree === 'function') renderOfficeTree();
    }
  } catch(e) { toast('生成失败'); }
}

/** 丁忧/考课/任期结算 */
function _settleOfficeMourning() {
  // 1. 丁忧中的官员——在丁忧期间从官制树中标记空缺（但不删除holder，保留恢复）
  (GM.chars||[]).forEach(function(c) {
    if (!c._mourning || c.alive === false) return;
    var _mourningNowDay = (typeof getCurrentGameDay === 'function') ? Number(getCurrentGameDay()) : null;
    var _mourningDone = c._mourning.untilDay != null && _mourningNowDay != null && isFinite(_mourningNowDay)
      ? _mourningNowDay >= Number(c._mourning.untilDay)
      : GM.turn >= c._mourning.until;
    if (_mourningDone) {
      // 丁忧期满——可复职
      c._mourning = null;
      if (typeof addEB === 'function') addEB('人事', c.name + '丁忧期满，可重新起用');
    } else if (c._mourning.since === GM.turn) {
      // 刚进入丁忧——从官制树中暂离（AI已在office_changes中dismiss）
      // 如果AI没有dismiss，这里补上
      (function _checkMourn(nodes) {
        if (!Array.isArray(nodes)) return;
        nodes.forEach(function(n) {
          (n.positions||[]).forEach(function(p) {
            if (p.holder === c.name && !c._mourningDismissed) {
              c._mourningOldPost = { dept: n.name, pos: p.name, rank: p.rank };
              // 不直接清除holder——让AI在office_changes中处理
              // 但标记以便AI prompt知道
              c._mourningDismissed = true;
            }
          });
          if (Array.isArray(n.subs)) _checkMourn(n.subs);
        });
      })(GM.officeTree||[]);
    }
  });

  // 2. 考课周期提醒（在AI prompt中已注入，此处记录触发状态）
  if (GM.turn > 0 && GM.turn % 5 === 0) {
    var evalInterval = (typeof turnsForMonths === 'function') ? turnsForMonths(3) : 3;
    if (!GM._lastEvalTurn || GM._lastEvalTurn < GM.turn - evalInterval) {
      GM._lastEvalTurn = GM.turn;
      if (typeof addEB === 'function') addEB('官制', '考课之期——吏部应对百官考评');
    }
  }
}

// ============================================================
// S1d·才不配位反哺：能臣不得其位(大材小用·才高位卑) → 怨望离心 + 累积求去信号。flag 默认关。
//   注：旧 calcOfficialSatisfaction(L502) 的「满意度」实为「能力-品级匹配度」·语义与标签倒置
//   (大材小用→高分/志得意满)·且仅供面板/runtime 展示零机制后果。此处不动其展示·按正确语义
//   (才高位卑→真不满)自建机械反哺：忠诚渐降(渐进可预见)·久郁萌求去(交 AI/S4 致仕·绝不自动罢官)。
//   启用：P.conf.officeSatisfactionFeedbackEnabled = true（或 P.ai.同名）。关 → 字节级零回归。
// ============================================================
function _officeSatisfactionFeedbackOn() {
  try {
    var ai = (typeof P !== 'undefined' && P && P.ai) || {}, conf = (typeof P !== 'undefined' && P && P.conf) || {};
    return !!(ai.officeSatisfactionFeedbackEnabled || conf.officeSatisfactionFeedbackEnabled);
  } catch (e) { return false; }
}
function _offMonthRatio() {
  try {
    if (typeof GuokuEngine !== 'undefined' && GuokuEngine.getMonthRatio) return GuokuEngine.getMonthRatio() || 1;
    if (typeof CorruptionEngine !== 'undefined' && CorruptionEngine.getMonthRatio) return CorruptionEngine.getMonthRatio() || 1;
    if (typeof turnsForMonths === 'function') { var t = turnsForMonths(1); return (t > 0) ? 1 / t : 1; }
  } catch (e) {}
  return 1;
}
function _tickOfficialDisaffection() {
  if (!_officeSatisfactionFeedbackOn()) return;
  if (typeof GM === 'undefined' || !GM || !Array.isArray(GM.officeTree) || !Array.isArray(GM.chars)) return;
  var mr = _offMonthRatio();
  var seen = {};
  (function walk(nodes) {
    if (!Array.isArray(nodes)) return;
    nodes.forEach(function (n) {
      (n.positions || []).forEach(function (p) {
        var holder = p && p.holder;
        if (!holder || holder === '空缺' || holder === '(空缺)' || seen[holder]) return;
        var c = findCharByName(holder);
        if (!c || c.isPlayer || c.alive === false) return;
        if (_OFF_HAREM_RE.test(c.officialTitle || '')) return;   // 后宫封号不入才不配位反哺
        seen[holder] = true;
        var ability = ((c.intelligence || 50) + (c.administration || 50) + (c.military || 50)) / 3;
        var lv = (typeof getRankLevel === 'function' ? getRankLevel(p.rank) : 0) || 9;
        var expected = Math.max(30, 90 - lv * 3.5);
        var gap = ability - expected;            // 大材小用(才高位卑) → gap 大正
        var amb = c.ambition || 50;
        if (gap >= 18 && amb >= 45) {
          // 怀才不遇·能臣不得其位 → 怨望离心(量随才位落差 × 野心·渐进)
          var intensity = Math.min(1, (gap - 18) / 40) * Math.min(1.4, amb / 60);
          var drop = (0.6 + intensity * 1.6) * mr;
          if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(c, -drop, '怀才不遇·大材小用', { source: 'official-disaffection' });
          else c.loyalty = Math.max(0, (c.loyalty || 50) - drop);
          c.stress = Math.min(100, (c.stress || 0) + drop * 0.4);
          c._disaffectTurns = (c._disaffectTurns || 0) + 1;
          if (c._disaffectTurns >= 3 && !c._seeksRemoval) {
            c._seeksRemoval = { since: GM.turn || 0, reason: '怀才不遇' };
            if (typeof addEB === 'function') addEB('人事', holder + ' 才高位卑·久郁不得志·萌生求去之意');
          }
        } else if (gap <= 12 && gap >= -12) {
          // 位得其人 → 微增忠诚·渐消郁结
          if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(c, Math.min(1, 0.4 * mr), '位得其人', { source: 'official-content' });
          c._disaffectTurns = 0;
          if (c._seeksRemoval) c._seeksRemoval = null;
        } else if (c._disaffectTurns) {
          c._disaffectTurns = Math.max(0, c._disaffectTurns - 1);
        }
      });
      if (Array.isArray(n.subs)) walk(n.subs);
    });
  })(GM.officeTree);
}

// 按品级推算官职 publicTreasuryInit 默认值（当 scenario 未提供时）
// 设计原则：中央高位官库厚·州县中等·杂职寡薄·虚衔/无品级近零
// 史实基准：户部/内阁年支度银百万级·六部尚书署衙银十万级·州县几千两·七品以下千两以下
function _inferPublicTreasuryByRank(p, deptName) {
  var rankStr = (typeof p.rank === 'string' ? p.rank : '') + '|' + (p.name || '');
  var numMap = { '一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9 };
  var m = rankStr.match(/(正|从)([一二三四五六七八九])品/);
  var rank = m ? numMap[m[2]] : 0;
  // 部门类型加成：户部/工部/兵部 库银厚·礼部/翰林清要薄·御史言官中等
  var deptBoost = 1;
  var dn = (deptName || '') + (p.name || '');
  if (/户部|度支|太仓|工部|营造|河道|节慎库|宝泉|宝源/.test(dn)) deptBoost = 2.0;
  else if (/兵部|京营|武库|马政/.test(dn)) deptBoost = 1.5;
  else if (/礼部|翰林|国子|詹事/.test(dn)) deptBoost = 0.4;
  else if (/御史|都察|按察|科道/.test(dn)) deptBoost = 0.6;
  else if (/吏部|刑部|大理寺/.test(dn)) deptBoost = 1.0;
  // 内阁特殊：辅臣有票拟权·公库不大但贵
  if (/首辅|次辅|大学士|阁臣/.test(p.name || '')) deptBoost = 0.3;
  // 按品级查表（年用度 → 摊到当前库存约 1/4 ≈ 当季可用）
  var moneyTier = {
    1: 200000,  2: 100000, 3: 50000,  4: 20000,
    5: 8000,    6: 3000,   7: 1500,   8: 600,    9: 300
  };
  var grainTier = { 1: 50000, 2: 25000, 3: 12000, 4: 5000, 5: 2000, 6: 800, 7: 400, 8: 150, 9: 60 };
  var clothTier = { 1: 8000,  2: 4000,  3: 2000,  4: 800,  5: 300,  6: 120, 7: 60,  8: 30,  9: 15 };
  if (!rank || rank < 1) {
    // 无品级·杂职/吏员/未入流·寡薄
    return { money: 100, grain: 30, cloth: 10 };
  }
  return {
    money: Math.round((moneyTier[rank] || 300) * deptBoost),
    grain: Math.round((grainTier[rank] || 60) * deptBoost),
    cloth: Math.round((clothTier[rank] || 15) * deptBoost),
    quotaMoney: Math.round((moneyTier[rank] || 300) * deptBoost * 4),  // 年配额 ≈ 当前 × 4
    quotaGrain: Math.round((grainTier[rank] || 60) * deptBoost * 4),
    quotaCloth: Math.round((clothTier[rank] || 15) * deptBoost * 4)
  };
}

// 官职公库初始化：walk officeTree，从 publicTreasuryInit 建立 live publicTreasury
// 若无 publicTreasuryInit 则按品级+部门自动推算·保证所有官职都有公库显示
function _initOfficePublicTreasury(nodes, deptName) {
  if (!Array.isArray(nodes)) return;
  if(_offDeclaredPublicTreasury())return; // Entity treasury initialization owns stocks; office bindings never create a second cash box.
  nodes.forEach(function(n) {
    if (!n) return;
    var dn = deptName ? (deptName + '·' + (n.name || '')) : (n.name || '');
    (n.positions || []).forEach(function(p) {
      if (!p) return;
      // 若已有 live publicTreasury 则跳过（保存加载时不覆盖）
      if (p.publicTreasury && p.publicTreasury.money && p.publicTreasury.money.stock != null) return;
      var init = p.publicTreasuryInit;
      // ★ 若 scenario 没显式写 publicTreasuryInit·按品级+部门自动推算·避免 stock=0 显示
      if (!init || (init.money == null && init.grain == null && init.cloth == null)) {
        init = _inferPublicTreasuryByRank(p, dn);
        p._publicTreasuryInferred = true;  // 标记自动推算·UI 可显示『推算』tag
      }
      p.publicTreasury = {
        money: { stock: init.money || 0, quota: init.quotaMoney || 0, used: 0, available: init.money || 0, deficit: 0 },
        grain: { stock: init.grain || 0, quota: init.quotaGrain || 0, used: 0, available: init.grain || 0, deficit: 0 },
        cloth: { stock: init.cloth || 0, quota: init.quotaCloth || 0, used: 0, available: init.cloth || 0, deficit: 0 },
        currentHead: p.holder || null,
        previousHead: null,
        handoverLog: []
      };
    });
    if (Array.isArray(n.subs)) _initOfficePublicTreasury(n.subs, dn);
  });
}

// 按品级推算角色私产初始值（当剧本未给定 wealthInit 且 wealth 为字符串描述时）
// 兼容从 rank(数字) 和 officialTitle(如"从四品"/"正二品") 两种输入
function _parseRankNumber(ch) {
  // 1. 直接用 rank 数字
  if (typeof ch.rank === 'number' && ch.rank >= 1 && ch.rank <= 9) return ch.rank;
  // 2. 从 officialTitle/rank 字符串解析"正X品/从X品"
  var rankStr = (typeof ch.rank === 'string' ? ch.rank : '') + '|' + (ch.officialTitle || '') + '|' + (ch.title || '');
  var numMap = { '一':1, '二':2, '三':3, '四':4, '五':5, '六':6, '七':7, '八':8, '九':9 };
  var m = rankStr.match(/(正|从)([一二三四五六七八九])品/);
  if (m) {
    var r = numMap[m[2]];
    // 从品加 0.5 档，但结果仍取整数档位（1-9）
    return r;
  }
  // 3. 无品级 → 0（平民/未入仕）
  return 0;
}
function _inferPrivateWealthByRank(ch) {
  var r = _parseRankNumber(ch);
  // 品级越高私产越丰（明清历史参照·单位 两/亩）
  var tiers = {
    1:  { money: 50000, land: 10000, treasure: 30000, slaves: 200, commerce: 20000 },  // 正一品
    2:  { money: 30000, land:  8000, treasure: 20000, slaves: 150, commerce: 15000 },  // 正二品
    3:  { money: 15000, land:  5000, treasure: 10000, slaves: 100, commerce:  8000 },  // 正三品
    4:  { money:  8000, land:  3000, treasure:  5000, slaves:  60, commerce:  4000 },  // 正四品
    5:  { money:  4000, land:  1500, treasure:  2500, slaves:  30, commerce:  2000 },  // 正五品
    6:  { money:  2000, land:   800, treasure:  1200, slaves:  15, commerce:  1000 },  // 正六品
    7:  { money:  1000, land:   400, treasure:   600, slaves:   8, commerce:   500 },  // 正七品
    8:  { money:   500, land:   200, treasure:   300, slaves:   4, commerce:   200 },  // 正八品
    9:  { money:   200, land:   100, treasure:   150, slaves:   2, commerce:   100 }   // 正九品
  };
  // 无品级 → 平民/未入仕基准（很低）
  if (!r || r < 1) return { money: 100, land: 50, treasure: 50, slaves: 0, commerce: 50 };
  return tiers[Math.min(9, r)] || tiers[9];
}

// 从 wealth 字符串中解析数字线索（如"田 4 万顷"→ land = 40000*100, "家丁 3000"→ slaves = 3000）
function _parseWealthString(s) {
  if (!s || typeof s !== 'string') return {};
  var out = {};
  // 田 N 万顷
  var m1 = s.match(/田\s*(\d+(?:\.\d+)?)\s*万?顷/);
  if (m1) {
    var qing = parseFloat(m1[1]);
    if (s.indexOf('万顷') >= 0) qing *= 10000;
    out.land = Math.round(qing * 100);  // 1 顷 = 100 亩
  } else {
    var m2 = s.match(/田\s*(\d+(?:\.\d+)?)\s*万?亩/);
    if (m2) {
      var mu = parseFloat(m2[1]);
      if (s.indexOf('万亩') >= 0) mu *= 10000;
      out.land = Math.round(mu);
    }
  }
  // 家丁 N
  var m3 = s.match(/家丁\s*(\d+(?:\.\d+)?)\s*(千|万)?/);
  if (m3) {
    var n = parseFloat(m3[1]);
    var mu2 = m3[2] === '万' ? 10000 : m3[2] === '千' ? 1000 : 1;
    out.slaves = Math.round(n * mu2);
  }
  // 富甲天下 / 抄没 X 万两
  var m4 = s.match(/(?:抄没估?|家?产)\s*(\d+)\s*万?两/);
  if (m4) {
    var v = parseInt(m4[1]);
    if (s.indexOf('万两') >= 0 || s.indexOf('万') >= 0) v *= 10000;
    out.money = v;
  }
  // 富甲天下 / 豪富 关键词
  if (/富甲天下|豪富|巨富/.test(s)) {
    out._rich = true;  // rank-based * 5
  } else if (/家境殷实|小有资产/.test(s)) {
    out._rich = false;
  } else if (/清贫|贫困|寒素/.test(s)) {
    out._poor = true;  // rank-based * 0.3
  }
  return out;
}

// 初始化所有角色的 privateWealth
function _initCharacterPrivateWealth(chars) {
  var _isLeader = function(c){
    if (!c) return false;
    // 皇帝
    if (c.role === '皇帝' || c.officialTitle === '皇帝') return true;
    if (c.isPlayer && c.royalRelation === 'emperor_family' && c.isRoyal) return true;
    if (c.title && /明思宗|崇祯帝|庄烈帝|皇帝/.test(c.title)) return true;
    // 势力领袖
    var facs = (GM && GM.facs) || [];
    for (var i = 0; i < facs.length; i++) {
      var f = facs[i]; if (!f) continue;
      if (f.leader === c.name) return true;
      if (f.leadership && f.leadership.ruler === c.name) return true;
    }
    return false;
  };
  (chars || []).forEach(function(ch) {
    if (!ch || ch.alive === false) return;
    if(typeof CharEconEngine!=='undefined'&&CharEconEngine.isDeclaredCharacterEconomy&&CharEconEngine.isDeclaredCharacterEconomy(ch)){CharEconEngine.ensureCharResources(ch);CharEconEngine.updatePublicTreasuryMirror(ch);return;}
    if (!ch.resources) ch.resources = {};
    // 领袖：跳过五大类赋值，其私产=内帑/领袖私库 镜像（由 updatePublicTreasuryMirror 同步）
    if (_isLeader(ch)) {
      if (typeof CharEconEngine !== 'undefined') {
        try { CharEconEngine.ensureCharResources(ch); } catch(_){}
        try { CharEconEngine.updatePublicTreasuryMirror(ch); } catch(_){}
      }
      return;
    }
    // 若 resources.privateWealth 已有有效数据（存档加载）·补齐 4 缺字段(land/treasure/slaves/commerce)再跳过
    // scenario 多数 chars 只写 {money,grain,cloth} 3 字段·缺 4 字段会导致 UI 田亩/珍宝/僮仆/商铺 全显示 0
    if (ch.resources.privateWealth && (ch.resources.privateWealth.money > 0 || ch.resources.privateWealth.land > 0)) {
      var pw = ch.resources.privateWealth;
      // 跳过领袖私库(已是内帑镜像)
      if (!pw.isNeitang) {
        // 任一字段缺失则按品级补齐(money 已有则保留)
        if (pw.land == null || pw.treasure == null || pw.slaves == null || pw.commerce == null) {
          var inferred = _inferPrivateWealthByRank(ch);
          if (pw.land == null) pw.land = inferred.land;
          if (pw.treasure == null) pw.treasure = inferred.treasure;
          if (pw.slaves == null) pw.slaves = inferred.slaves;
          if (pw.commerce == null) pw.commerce = inferred.commerce;
        }
      }
      return;
    }
    // 剧本可直接提供 wealthInit 覆盖全部
    if (ch.wealthInit && typeof ch.wealthInit === 'object') {
      ch.resources.privateWealth = {
        money: ch.wealthInit.money || 0,
        land: ch.wealthInit.land || 0,
        treasure: ch.wealthInit.treasure || 0,
        slaves: ch.wealthInit.slaves || 0,
        commerce: ch.wealthInit.commerce || 0
      };
      if (ch.wealthInit.hidden != null) ch.hiddenWealth = ch.wealthInit.hidden;
      return;
    }
    // 按品级推算基准
    var base = _inferPrivateWealthByRank(ch);
    // 从 wealth 字符串解析线索叠加
    var parsed = _parseWealthString(ch.wealth || '');
    if (parsed._rich) {
      ['money','land','treasure','slaves','commerce'].forEach(function(k){ base[k] = Math.round(base[k] * 5); });
    }
    if (parsed._poor) {
      ['money','land','treasure','slaves','commerce'].forEach(function(k){ base[k] = Math.round(base[k] * 0.3); });
    }
    // 具体数字线索覆盖
    ['money','land','treasure','slaves','commerce'].forEach(function(k){
      if (parsed[k] != null && parsed[k] > 0) base[k] = parsed[k];
    });
    ch.resources.privateWealth = base;
  });
}

// ═══════════════════════════════════════════════════════════════════
// B.6 · 官制最小权限判定 · canPerformAction
// 让 scenario position.powers 配置(appointment/impeach/taxCollect/militaryCommand/supervise/yinBu)
// 真正参与运行时权限判定·不再仅作 prompt 描述
// ═══════════════════════════════════════════════════════════════════
function _findPositionByCharName(charName) {
  if (!charName || !GM.officeTree) return null;
  var found = null;
  _offWalkOfficeTree(GM.officeTree, function(n) {
    (n.positions || []).forEach(function(p) {
      if (found) return;
      if (p && p.holder === charName) {
        found = { pos: p, dept: n.name };
      }
    });
    return found ? false : true;
  });
  return found;
}

/**
 * 检查 charName 是否有 action 权限·返回 {can:bool, reason:string}
 * action ∈ 'appointment'(辟署/任免) | 'impeach'(弹劾) | 'taxCollect'(征税/加派) |
 *         'militaryCommand'(调兵) | 'supervise'(监察) | 'yinBu'(荫补)
 * 皇帝/势力领袖/未在职者特例处理
 */
function canPerformAction(charName, action) {
  if (typeof TM !== 'undefined' && TM.NativeWorld && TM.NativeWorld.enabled(GM)) {
    var found = (GM.chars || []).filter(function(c){return c.id === charName;});
    if (!found.length) found = (GM.chars || []).filter(function(c){return c.name === charName;});
    var powers = {appointment:'appoint',taxCollect:'treasury',militaryCommand:'command'};
    var permitted = found.length === 1 && TM.NativeWorld.allowed(GM, powers[action] || action, GM.startContext.playerFactionId, null, found[0].id);
    return {can:permitted,reason:permitted?'明确政治授权':'无明确政治授权（显示称号不授予权限）'};
  }
  // 皇帝绝对权
  var ch = (GM.chars || []).find(function(c) { return c.name === charName; });
  if (!ch) return { can: false, reason: '人不存' };
  if (ch.role === '皇帝' || ch.officialTitle === '皇帝' ||
      (ch.title && /明思宗|崇祯帝|庄烈帝|皇帝/.test(ch.title))) {
    return { can: true, reason: '帝王至尊' };
  }
  // 势力领袖在自境内有权
  var facs = (GM && GM.facs) || [];
  for (var i = 0; i < facs.length; i++) {
    var f = facs[i]; if (!f) continue;
    if (f.leader === charName || (f.leadership && f.leadership.ruler === charName)) {
      return { can: true, reason: '势力领袖' };
    }
  }
  // 普通官员·查 officeTree 找其在职位置
  var hit = _findPositionByCharName(charName);
  if (!hit) return { can: false, reason: charName + ' 未在职' };
  var p = hit.pos;
  var powers = p.powers || {};
  if (powers[action] === true) {
    return { can: true, reason: hit.dept + '·' + p.name + ' 有 ' + action + ' 之权' };
  }
  // 内阁辅臣特例：首辅次辅有 appointment/impeach/supervise
  if (/首辅|次辅|大学士|阁臣/.test(p.name) && /appointment|impeach|supervise/.test(action)) {
    return { can: true, reason: '阁臣辅政' };
  }
  // 都察院特例：御史有 impeach/supervise
  if (/御史|都察|按察/.test(p.name) && /impeach|supervise/.test(action)) {
    return { can: true, reason: hit.dept + '·风宪之臣' };
  }
  return { can: false, reason: hit.dept + '·' + p.name + ' 无 ' + action + ' 之权' };
}

// ============================================================
// 单一真相源:从人物 officialTitle 派生官制树任职者 (2026-06-12)
// ------------------------------------------------------------
// 病根:GM.officeTree 的 holder/actualHolders 与人物 officialTitle 双源各自维护、
//   靠精确匹配双写同步,长期漂移→树不同步实际官职、官员莫名变布衣、图志不反映推演。
// 治本:人物 officialTitle 为唯一真相;每次渲染前+endturn后从人物**派生**树任职者。
//   树结构(部门/职位/编制/世袭)仍以 GM.officeTree 为权威,只有"谁坐哪个位子"被重算。
//   编制外的本朝活跃官员→按分类器挂动态部门,使树"展开包含全部任职者"(owner语义)。
// ============================================================

// 致仕/罢归/待罪等"已离职"特征——不进活跃官制树
var _OFF_RETIRE_RE = /已罢|罢归|罢居|罢闲|致仕|乞休|乞骸|告归|告病|养病|削籍|闲住|闲居|夺职|去职|待召还|待罪|起复待|先朝|前朝/;
// 旧衔与贬谪处分（11-13）：「前某官」「（州军）安置」「编管」「责授」「除名」「贬（贬知、贬判某处仍是现任）」「某处居住」——
//   写的是旧官或贬谪处分，不是现任，不据以认座。绍宋耿南仲「前尚书左丞·建炎初贬·南方安置」原被坐上尚书左丞。
//   「前军统制」「前锋」之类的「前」是军号，不算旧衔。
var _OFF_FORMER_RE = /^前(?!军|锋|营|卫|殿|部|行|将)|安置|编管|责授|除名|贬(?!知|判|通判|监|守)|居住/;
// 整串套在括号里的注语照样看开头（「（前入内内侍省·都知·靖康后游离）」也是旧衔）
function _offIsFormerTitle(t) { t = String(t == null ? '' : t).replace(/^[（(]+/, ''); return _OFF_RETIRE_RE.test(t) || _OFF_FORMER_RE.test(t); }
// 后宫封号——非官僚职、不进官制树(仍在人物图志)
var _OFF_HAREM_RE = /皇后|皇贵妃|贵妃|淑妃|德妃|贤妃|庄妃|宸妃|选侍|嫔|婕妤|才人|昭仪|贵人|奉圣夫人|乳母|宫女|尚宫/;

/** 最长公共子串长度(用于"锦衣卫北镇抚使"∩"北镇抚使专理诏狱"类重叠匹配) */
function _offLongestCommonSub(a, b) {
  var best = 0;
  for (var i = 0; i < a.length; i++) {
    for (var j = 0; j < b.length; j++) {
      var k = 0;
      while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k++;
      if (k > best) best = k;
    }
  }
  return best;
}
// 官衔与座名按隔点分段后逐段比（11-13）：隔点两边是两个官，不能跨着凑字。
//   绍宋吕好问「资政殿学士·知宣州」与「翰林学士·知制诰」跨隔点凑出「学士·知」四字，原被配进翰林学士。
function _offSegCommonSub(a, b) {
  var best = 0;
  String(a).split(/[·、]/).forEach(function(x){
    String(b).split(/[·、]/).forEach(function(y){ var k = _offLongestCommonSub(x, y); if (k > best) best = k; });
  });
  return best;
}
// 座名按隔点分段，头一段是这一座的本名（「编修官·计议官」的编修官）；官衔某一段含着它，也算相合（11-13）。
//   不再跨隔点凑字以后，绍宋「枢密院编修官·破格起用」要靠这一条认回枢密院编修官座。
//   括号里的是注语（「（建炎初尚未授官·后破格起用为枢密院编修官）」）；「假」「检校」「赠」开头的段是名义或赠官
//   （「太常少卿·假给事中·大金通问使」不是给事中），「后」开头的段写的是日后——这些段都不算。
function _offSegHeadHit(ct, own) {
  var head = String(own).replace(/[（(].*?[)）]/g, '').split(/[·、]/)[0];
  if (head.length < 3) return false;
  return String(ct).replace(/[（(].*?[)）]/g, '').split(/[·、]/).some(function(x){
    x = x.trim();
    if (!x || /^(?:假|检校|追赠|赠|加衔|后)/.test(x)) return false;
    return x.indexOf(head) >= 0;
  });
}

// 职位"核心后缀"——去左/右/前/后/中等方位序数前缀后的可比对核
var _OFF_CORE_SUFFIXES = ['大学士','尚书','侍郎','都御史','副都御史','佥都御史','都督','总兵','副总兵','参将','给事中','御史','布政使','按察使','都指挥使','学士','祭酒','司业','寺卿','少卿','寺丞','监正','监副','掌印','秉笔','随堂','指挥使','镇抚使','巡抚','总督','经略','知府','府尹','詹事','主事','员外郎','郎中','太监','寺人'];
function _offCoreOfPos(posName) {
  var n = _offNormalizeTitleName(posName);
  for (var i = 0; i < _OFF_CORE_SUFFIXES.length; i++) {
    if (n.indexOf(_OFF_CORE_SUFFIXES[i]) >= 0) return _OFF_CORE_SUFFIXES[i];
  }
  return n;
}
// 部门归属 token(判断诉求是否属于该部门,避免"兵部尚书"误配"吏部尚书")
function _offDeptTokens(deptName) {
  var n = _offNormalizeTitleName(deptName);
  var toks = {}; toks[n] = 1;
  var m = n.match(/^(吏|户|礼|兵|刑|工)部/); if (m) toks[m[0]] = 1;
  ['内阁','都察院','大理寺','通政使司','司礼监','锦衣卫','五军都督府','翰林院','詹事府','国子监','钦天监','太医院','宗人府','六科','顺天府','应天府','御马监','光禄寺','太仆寺','鸿胪寺','太常寺','上林苑','尚宝司','内官监'].forEach(function(d){ var nd=_offNormalizeTitleName(d); if (n.indexOf(nd) >= 0) toks[nd] = 1; });
  return Object.keys(toks).filter(Boolean);
}

// 座名里属于部门名的前缀不算职位本身：「东京留守司判官」的「东京留守司」是衙门，判官才是这一座。
// 诉求本身带着这个部门名时（如「东京留守司判官」「内阁首辅」）照旧按全名比；不带时只拿部门名之后的部分比。
function _offSeatOwnPart(deptName, posName, claimTitle) {
  var np = _offNormalizeTitleName(posName);
  var core = _offNormalizeTitleName(String(deptName || '').replace(/[（(].*?[)）]/g, ''));
  var ct = _offNormalizeTitleName(claimTitle);
  if (core.length < 2 || np.length <= core.length || np.indexOf(core) !== 0) return np;
  if (ct.indexOf(core) >= 0) return np;
  return np.slice(core.length);
}

/** 人物某官职诉求 vs 职位槽 评分 (claimTitle, dept名, pos名, 是否既有holder) */
function _offTitleSlotScore(claimTitle, deptName, posName, prevHolder) {
  var ct = _offNormalizeTitleName(claimTitle);
  var np = _offNormalizeTitleName(posName);
  var nd = _offNormalizeTitleName(deptName);
  var own = _offSeatOwnPart(deptName, posName, claimTitle);
  if (!ct || !np) return 0;
  // A duty or honorary designation is not a substantive office with a similar name.
  // Preserve exact authored seats, including explicitly modeled duty positions.
  if (ct !== np && ct !== nd + np && /^(?:检校|追赠|赠|加衔|(?:权)?判.+事$)/.test(ct)) return 0;
  // 跨部不配（11-13）：座位点了某部（礼部侍郎），官衔也点了部而不是这一部（户部侍郎）就不配——原先只看「侍郎」核心字与
  //   部门字样，跨部也得 40 分过线，绍宋李擢「户部侍郎」配进礼部侍郎、张悫「户部尚书」配进兵部尚书。
  //   座位不点部的（内阁「东阁大学士」）照旧可由「礼部尚书兼东阁大学士」认座。
  var slotBu = (np + '|' + nd).match(/[吏户礼兵刑工]部/g) || [], claimBu = ct.match(/[吏户礼兵刑工]部/g) || [];
  if (slotBu.length && claimBu.length && !claimBu.some(function(b){ return slotBu.indexOf(b) >= 0; })) return 0;
  // 南京诸衙门（11-13）：明代南京六部、都察院等另是一套衙门，「南京兵部添设左侍郎」「南京户部尚书」不是兵部左侍郎、户部尚书；
  //   座位与官衔一边写南京、一边不写，就不配。天启潘汝桢原被坐上兵部左侍郎（阎鸣泰被挤出）。
  if (/南京/.test(np + '|' + nd) !== /南京/.test(ct)) return 0;
  // 分路不配（11-13）：座位与官衔都写了某路、却不是同一路就不配。原先凭「路安抚使」四字过线，
  //   绍宋杜充「大名府路安抚使」被坐上福建路安抚使，「淮南东路安抚使」也能配进淮南西路。
  var slotLu = np.match(/[^·、（）()]{1,6}?路/), claimLu = ct.match(/[^·、（）()]{1,6}?路/g);
  if (slotLu && claimLu && !claimLu.some(function(x){ return x.indexOf(slotLu[0]) >= 0 || slotLu[0].indexOf(x) >= 0; })) return 0;
  var sc = 0;
  if (ct === np) sc = 100;
  else if (ct === nd + np) sc = 98;
  else if (own.indexOf(ct) >= 0 && ct.length >= 3) sc = 88;
  else if (ct.indexOf(np) >= 0 && np.length >= 3) sc = 86;
  else if (_offSegHeadHit(ct, own)) sc = 86;
  else if (_offSegCommonSub(ct, own) >= 4) sc = 76;
  else {
    var core = _offCoreOfPos(posName);
    if (core && ct.indexOf(core) >= 0) {
      var dtoks = _offDeptTokens(deptName);
      var deptHit = dtoks.some(function(d){ return d && ct.indexOf(d) >= 0; });
      var posEmbedsDept = dtoks.some(function(d){ return d && np.indexOf(d) >= 0; });
      if (deptHit) sc = 72;
      else if (posEmbedsDept) sc = 40;
      else sc = 30; // 通用后缀无部门对应——低于阈值,不匹配
    }
  }
  if (prevHolder && sc > 0) sc += 50; // 既有座位优先(稳定)
  return sc;
}

/**
 * 开局「官制任职者自动匹配」给空着的座位找人（tm-patches-start.js 调用）。
 * 认人的规矩照旧：officialTitle 恰是座名，或 title 含座名。11-13 起再用认座同一套评分（_offTitleSlotScore，带衙门名）把关：
 *   - 被评分整个否掉的不算。座名常只写「左侍郎」「右侍郎」，原先不看衙门，天启「南京兵部添设左侍郎」潘汝桢被排进
 *     吏、户、兵三部左侍郎，「东阁大学士·礼部右侍郎」李国普被排进吏部右侍郎；开局认座又按「已有座位优先」把人锁在那里。
 *   - 旧衔与贬谪处分不算（绍宋吕好问 title「前尚书右丞（建炎七月罢）」原被坐上尚书右丞）。
 *   - 几人都合时取分最高者，同分取先列者；officialTitle 恰是座名的最优先。原先取先列者，礼部右侍郎给了
 *     「东阁大学士·礼部右侍郎」李国普（阁臣的部衔），而不是官衔就是「礼部右侍郎」的李标。
 *   - opts.seated（名→true）：树上已坐着别的座的人，不再凭「title 含座名」排进空座——「殿中侍御史」含「侍御史」，
 *     绍宋殿中侍御史张浚原被另排进侍御史、一人占两座。官衔恰是座名的照旧。
 */
function _offPickVacantSeatHolder(chars, deptName, posName, opts) {
  posName = String(posName || '');
  if (!posName) return null;
  var seated = opts && opts.seated;
  var best = null, bestScore = 0;
  (chars || []).forEach(function(c) {
    if (!c || c.alive === false) return;
    var s = 0;
    if (c.officialTitle && c.officialTitle === posName) s = 1000;
    else if (c.title && c.title.indexOf(posName) >= 0 && !_offIsFormerTitle(c.title) && !(seated && seated[c.name])) s = _offTitleSlotScore(c.title, deptName, posName, false);
    if (s > bestScore) { bestScore = s; best = c; }
  });
  return best;
}

/** 解析玩家本朝 faction(用于 realm 过滤·敌国/外藩封号不进本朝官制树) */
function _offResolveRealmFaction(chars) {
  try {
    if (typeof GM !== 'undefined' && GM) {
      if (GM.playerFaction) return GM.playerFaction;
      var pid = GM.playerCharacterId;
      var pc = (chars || []).find(function(c){ return c && (c.isPlayer || (pid && (c.id === pid || c.name === pid))); });
      if (pc && pc.faction) return pc.faction;
    }
  } catch (_) {}
  // 兜底:取人数最多的 faction(通常是本朝)
  var cnt = {};
  (chars || []).forEach(function(c){ if (c && c.faction) cnt[c.faction] = (cnt[c.faction] || 0) + 1; });
  var best = '', bn = -1;
  Object.keys(cnt).forEach(function(f){ if (cnt[f] > bn) { bn = cnt[f]; best = f; } });
  return best;
}
function _offCharInRealm(c, realm) {
  if (!realm) return true;
  if (!c.faction) return true; // 无faction的(旧档/通用)默认本朝
  if (c.faction === realm) return true;
  // 容忍朝代名变体(明朝廷/大明朝廷/明)·但敌国(后金/日本幕府等)不会互含
  return c.faction.indexOf(realm) >= 0 || realm.indexOf(c.faction) >= 0;
}

/** 按稳定身份去重 chars；同名不同 ID 是两个合法人物，绝不合并。 */
function _offDedupCharsByName(chars) {
  var out = [], byId = Object.create(null);
  (chars || []).forEach(function(c){
    if (!c || out.indexOf(c) >= 0) return;
    var id = c.id === undefined || c.id === null ? '' : String(c.id).trim();
    if (!id) { out.push(c); return; }
    var at = byId[id];
    if (at === undefined) { byId[id] = out.length; out.push(c); return; }
    var ex = out[at];
    var sc = (c.officialTitle ? 2 : 0) + (c.alive !== false ? 1 : 0) + (c.id ? 1 : 0);
    var exsc = ex ? ((ex.officialTitle ? 2 : 0) + (ex.alive !== false ? 1 : 0) + (ex.id ? 1 : 0)) : -1;
    if (sc > exsc) out[at] = c;
  });
  return out;
}

/**
 * 全局去重 GM.chars：只收敛同一对象引用或重复稳定 ID。
 * 同名不同 ID 是合法实体，必须同时保留；旧档缺 ID 的同名歧义交由存档身份迁移处理。
 */
function _offDedupGMChars() {
  if (typeof GM === 'undefined' || !GM || !Array.isArray(GM.chars)) return 0;
  var out = [], byId = Object.create(null), removed = 0;
  var richness = function(x){ return (x.id ? 4 : 0) + (x.officialTitle ? 2 : 0) + (x.alive !== false ? 1 : 0) + (Object.keys(x).length * 0.01); };
  GM.chars.forEach(function(c){
    if (!c) return;
    if (out.indexOf(c) >= 0) { removed++; return; }
    var id = c.id === undefined || c.id === null ? '' : String(c.id).trim();
    if (!id || byId[id] === undefined) {
      if (id) byId[id] = out.length;
      out.push(c);
      return;
    }
    removed++;
    var at = byId[id], ex = out[at], canonical, drop;
    if (richness(c) > richness(ex)) { canonical = c; drop = ex; } else { canonical = ex; drop = c; }
    Object.keys(drop).forEach(function(k){
      var cv = canonical[k];
      if (cv === undefined || cv === null || cv === '') {
        var dv = drop[k];
        if (dv !== undefined && dv !== null && dv !== '') canonical[k] = dv;
      }
    });
    out[at] = canonical;
  });
  if (removed > 0) {
    GM.chars = out;
    try { if (typeof buildIndices === 'function') buildIndices(); } catch (_) {}
  }
  return removed;
}

/** title 是否皇帝/帝王(已是树根·不重复挂) */
function _offIsSovereign(c) {
  if (!c) return false;
  if (c.role === '皇帝' || c.isEmperor) return true;
  var t = _offNormalizeTitleName(c.officialTitle || '');
  return t === '皇帝' || /^(皇帝|天子|大汗|可汗)$/.test(t);
}

/** title → {court,group} 分类(复用 runtime 分类器·兜底 central/sijian) */
function _offClassifyTitle(title) {
  try {
    if (typeof _officeGetClassifierPatterns === 'function') {
      var pats = _officeGetClassifierPatterns();
      for (var i = 0; i < pats.length; i++) { if (pats[i][0].test(title)) return pats[i][1]; }
    } else if (typeof _OFFICE_CLASSIFIER_PATTERNS !== 'undefined') {
      for (var j = 0; j < _OFFICE_CLASSIFIER_PATTERNS.length; j++) { if (_OFFICE_CLASSIFIER_PATTERNS[j][0].test(title)) return _OFFICE_CLASSIFIER_PATTERNS[j][1]; }
    }
  } catch (_) {}
  return { court: 'central', group: 'sijian' };
}
// 动态部门标签(按 group)
var _OFF_DYN_DEPT_LABEL = {
  zhongchao:'（编制外）中朝近侍', tiqi:'（编制外）缇骑耳目', suwei:'（编制外）宿卫禁军', gongyu:'（编制外）供御宫务',
  bianzhen:'（编制外）边镇将帅', fengjiang:'（编制外）封疆督抚', fannie:'（编制外）藩臬监司',
  shuji:'（编制外）枢辅词臣', taijian:'（编制外）台谏风宪', liucao:'（编制外）部院属官', sijian:'（编制外）寺监杂职', xunqi:'（编制外）勋戚加衔'
};

/** 部门名是否相容(AI 写的 oc.dept vs 树节点名·容忍含/被含) */
function _offDeptCompatible(deptN, nodeName) {
  var nn = _offNormalizeTitleName(nodeName);
  if (!deptN || !nn) return false;
  return deptN === nn || nn.indexOf(deptN) >= 0 || deptN.indexOf(nn) >= 0;
}

/**
 * 把 AI 写的(部门,官职)字符串解析到官制树的正式座位。
 * 病根:AI 的官衔常啰嗦(如"内阁首辅·建极殿大学士"·而树座名"首辅·建极殿大学士"),
 *   endturn-apply 旧靠 pos.name===oc.position 精确相等→对不上→旧任职者不让位、新官溢出编制外。
 * 治本:用与派生同一套评分(_offTitleSlotScore)找最佳座·使任免可靠落到正座。
 * 返回 {node, pos, score} 或 null(解析不到→视为编制外职·不入正座·此为正确兜底)。
 */
function _offResolveSeat(dept, position) {
  if (typeof GM === 'undefined' || !GM || !Array.isArray(GM.officeTree)) return null;
  var claim = _offNormalizeTitleName(position);
  var deptN = _offNormalizeTitleName(dept);
  if (!claim) return null;
  var best = null;
  _offWalkOfficeTree(GM.officeTree, function(n) {
    if (!n || n._offDynamic) return true;            // 不往动态(编制外)部门解析
    var dc = _offDeptCompatible(deptN, n.name);
    (n.positions || []).forEach(function(p) {
      if (!p || !p.name) return;
      var s = _offTitleSlotScore(position, n.name, p.name, false);
      if (deptN) { var s2 = _offTitleSlotScore(deptN + claim, n.name, p.name, false); if (s2 > s) s = s2; }  // 容 AI 只写"尚书"靠 dept 补全
      if (s < 60 && p.name.indexOf('·') > 0) {        // 容 AI 写简衔(首辅/次辅/右侍郎)命中座名"·"前的衔头
        var head = _offNormalizeTitleName(_offSeatOwnPart(n.name, p.name, position).split('·')[0]);
        if (head && (claim === head || (head.indexOf(claim) >= 0 && claim.length >= 2))) s = Math.max(s, 82);
      }
      if (s > 0 && deptN) s += dc ? 6 : -30;          // dept 提示:符则微升·不符重罚(防"尚书"跨部门误解析)
      var vac = Math.max(0, (p.establishedCount || p.headCount || 1) - _offMaterializedCount(p));
      if (vac > 0 && s > 0) s += 1;                    // 同分优先空座(勿把现任挤去占同名空缺)
      if (s >= 60 && (!best || s > best.score)) best = { node: n, pos: p, score: s };
    });
    return true;
  });
  return best;
}

/**
 * 把某人从"映射到该座位"的官衔上撤下(robust·治啰嗦官衔旧任职者清不掉的 ghost 病)。
 * 删除该人所有评分>=阈值映射到此座的衔·重建主/兼职·同步描述性 title(防 137 处 officialTitle||title 回退显旧职)。
 * 返回是否真撤了衔。
 */
function _offVacateCharFromSeat(ch, dept, posName) {
  if (!ch) return false;
  var titles = _offGetCharOfficeTitles(ch);
  if (!titles.length) return false;
  var deptN = _offNormalizeTitleName(dept);
  var kept = [], removed = false;
  titles.forEach(function(t) {
    var s = _offTitleSlotScore(t, dept, posName, false);
    // 已明确部门的异部官衔不能再拼当前部门让它通过匹配。
    if (deptN && !/[吏户礼兵刑工]部/.test(t)) { var s2 = _offTitleSlotScore(deptN + _offNormalizeTitleName(t), dept, posName, false); if (s2 > s) s = s2; }
    if (s >= 60) { removed = true; return; }          // 该衔即此座→撤
    kept.push(t);
  });
  if (!removed) return false;
  var main = kept[0] || '';
  ch.officialTitles = _offUniqueTitles(kept);
  ch.officialTitle = main;
  ch.concurrentTitles = ch.officialTitles.slice(1);
  ch.concurrentTitle = ch.concurrentTitles.join('、');
  ch.position = main;
  ch.title = main;
  return true;
}

/**
 * 从人物 officialTitle 派生官制树任职者(holder/actualHolders)。
 * opts.importSeats: 同时把树既有 holder 回填到缺 officialTitle 的人物(load/init 用)。
 * 幂等:重复调用结果稳定(既有座位硬锁)。
 */
function _offSyncHoldersFromChars(opts) {
  if(opts&&opts.readOnly)return {ok:true,readOnly:true};
  opts = opts || {};
  if (typeof GM === 'undefined' || !GM || !Array.isArray(GM.officeTree)) return { ok: false };
  if (typeof TM !== 'undefined' && TM.NativeWorld && TM.NativeWorld.enabled(GM)) return TM.NativeWorld.bindOffices(GM);
  // 旧式附身只改观察角色。按另一方的人物官衔重建全局树，会在读档时抹掉原方的实际占员。
  // 未能证实树主就保留现册待核；原生和未换方的同步仍走原路径。
  var fixedOwner = null;
  if (GM._possessMeta && typeof TM !== 'undefined' && TM.FactionBooks) {
    var owner = TM.FactionBooks.storageOwner(GM);
    if (!owner.ok) return { ok: false, skipped: true, reason: owner.code };
    if (owner.faction !== TM.FactionBooks.playerFactionId(GM)) fixedOwner = owner;
  }
  // 换方读档已经迁移原方实册。观察者所在地或人物籍贯都不是重新任命的依据；
  // 保留实任、过期记录和未确认身份，不从当前人物衔名重填原方座位。
  if (fixedOwner && opts.importSeats) return { ok: true, skipped: true, realm: fixedOwner.name, reason: 'possessed-office-restore-preserved' };
  var declaredTreasury=_offDeclaredPublicTreasury(GM);
  // 签名守卫:渲染高频调用·状态未变则跳过重算(perf)
  if (opts.ifChanged && !opts.dedupChars) {
    var sig = (GM.turn || 0) + '|' + (GM.chars || []).length + '|' + (GM.playerFaction || '') + '|';
    var h = 0, src = GM.chars || [];
    for (var _i = 0; _i < src.length; _i++) {
      var _c = src[_i]; if (!_c) continue;
      var _s = (_c.id || '') + '#' + (_c.name || '') + '#' + (_c.officialTitle || '') + '#' + (_c.concurrentTitle || '') + '#' + (_c.alive === false ? 0 : 1) + '#' + (_c.faction || '');
      for (var _k = 0; _k < _s.length; _k++) { h = ((h << 5) - h + _s.charCodeAt(_k)) | 0; }
    }
    sig += h;
    if (GM._officeDerivedSig === sig) return { ok: true, skipped: true };
    GM._officeDerivedSig = sig;
  } else {
    GM._officeDerivedSig = null; // 强制路径后清签名·确保下次渲染守卫不误跳
  }
  var uniqueCharIds = new Map();
  (GM.chars || []).forEach(function(c) {
    if (c && c.id != null && String(c.id).trim()) {
      var id = String(c.id).trim();
      uniqueCharIds.set(id, uniqueCharIds.has(id) ? null : c);
    }
  });
  if (opts.dedupChars) _offDedupGMChars();
  var chars = _offDedupCharsByName(GM.chars || []);
  var realm = fixedOwner ? fixedOwner.name : _offResolveRealmFaction(chars);

  // 先移除上轮派生的动态部门(每次重建)
  GM.officeTree = GM.officeTree.filter(function(d){ return !d || !d._offDynamic; });

  // 收集正式职位槽(并迁移)
  var slots = [];
  _offWalkOfficeTree(GM.officeTree, function(n){
    if (!n) return true;
    (n.positions || []).forEach(function(p){
      if (!p) return;
      // 在任何按名推算之前，先抓出该职位原本唯一无歧义的在任占员行。
      var incumbents = new Map();
      (Array.isArray(p.actualHolders) ? p.actualHolders : []).forEach(function(h) {
        var id = h && h.characterId != null ? String(h.characterId).trim() : '';
        if (id) incumbents.set(id, incumbents.has(id) || h.generated === false ? null : h);
      });
      _offMigratePosition(p);
      slots.push({
        node: n, pos: p, dept: n.name || '', posName: p.name || '', incumbents: incumbents,
        cap: Math.max(1, p.establishedCount || p.headCount || 1),
        // 剧本写明满员（缺额为 0）的座位，余下员额是姓名未详的在任者：第二步只让官衔明说这一座的人（≥86）坐进来，
        //   不凭模糊相似顶替（11-13：绍宋「入内内侍·近习」张去为原被坐进满员的入内内侍省副都知·押班）
        minFuzzy: Number(p.vacancyCount) === 0 ? 86 : 40,
        prev: _offAllHolderEntries(p).map(function(holder) {
          return { characterId: holder.characterId || '', name: holder.name || '' };
        }),
        fill: []
      });
    });
    return true;
  });

  var charsById = Object.create(null), charsByName = Object.create(null), charKeys = new Map();
  chars.forEach(function(ch, index) {
    if (!ch) return;
    var id = ch.id === undefined || ch.id === null ? '' : String(ch.id).trim();
    charKeys.set(ch, id ? 'id:' + id : 'legacy-row:' + index);
    if (id) charsById[id] = ch;
    var name = String(ch.name || '');
    if (name) (charsByName[name] = charsByName[name] || []).push(ch);
  });
  var findCh = function(holder) {
    if (!holder) return null;
    var id = holder.characterId === undefined || holder.characterId === null ? '' : String(holder.characterId).trim();
    if (id) return charsById[id] || null;
    var named = charsByName[String(holder.name || '')] || [];
    return named.length === 1 ? named[0] : null;
  };

  // ── Pass 0: 导入——树 holder 回填到缺 officialTitle 的人物 ──
  if (opts.importSeats) {
    slots.forEach(function(sl){
      sl.prev.forEach(function(holder){
        var ch = findCh(holder);
        if (ch && !_offNormalizeTitleName(ch.officialTitle || '')) {
          _offAddCharOfficeTitle(ch, sl.posName, { concurrent: false });
        }
      });
    });
  }

  // ── 收集本朝活跃官职诉求(每个官职一条 claim) ──
  var claims = [];               // {key,characterId,name,ch,title,primary}
  var claimsByChar = {};         // stable identity key -> [claim index]
  chars.forEach(function(c){
    if (!c || c.alive === false) return;
    if (fixedOwner && c.factionId != null && String(c.factionId).trim()) {
      if (String(c.factionId).trim() !== fixedOwner.faction) return;
    } else if (!_offCharInRealm(c, realm)) return;
    if (_offIsSovereign(c)) return;
    var titles = _offGetCharOfficeTitles(c);
    titles.forEach(function(t, i){
      var nt = _offNormalizeTitleName(t);
      if (!nt) return;
      if (_offIsFormerTitle(t)) return;
      if (_OFF_HAREM_RE.test(String(t))) return;
      var idx = claims.length;
      var characterId = c.id === undefined || c.id === null ? '' : String(c.id).trim();
      var claimKey = charKeys.get(c);
      claims.push({ key: claimKey, characterId: characterId, name: c.name, ch: c, title: t, primary: i === 0 });
      (claimsByChar[claimKey] = claimsByChar[claimKey] || []).push(idx);
    });
  });

  var used = new Array(claims.length).fill(false);
  var claimSlot = {}; // ci -> 所坐正式 slot(供同衔重复幽灵清理按座撤衔)
  var continuous = new Map(); // 仅记录 Pass 1 硬锁的原座连续现任，模糊补入不继承任期凭据

  // ── Pass 1: 硬锁既有座位(既有 holder 活着且仍 claim 兼容→原地保留) ──
  slots.forEach(function(sl){
    sl.prev.forEach(function(holder){
      if (sl.fill.length >= sl.cap) return;
      var previousChar = findCh(holder);
      if (!previousChar) return;
      var cis = claimsByChar[charKeys.get(previousChar)] || [];
      var bestCi = -1, bestSc = 0;
      cis.forEach(function(ci){
        if (used[ci]) return;
        var s = _offTitleSlotScore(claims[ci].title, sl.dept, sl.posName, true);
        if (s >= 40 && s > bestSc) { bestSc = s; bestCi = ci; }
      });
      if (bestCi >= 0) {
        used[bestCi] = true; claimSlot[bestCi] = sl; sl.fill.push(claims[bestCi]);
        var cl = claims[bestCi], before = sl.incumbents.get(cl.characterId);
        if (before && uniqueCharIds.get(cl.characterId) === cl.ch &&
            Array.isArray(sl.pos.actualHolders) && sl.pos.actualHolders.indexOf(before) >= 0 &&
            before.characterId === cl.characterId) {
          continuous.set(cl, before);
        }
        // 同一人说的是这同一座的别的官衔，也算已坐（11-13）：开局把座名记成兼衔、人物自己的官衔又是一条，
        //   原先第二条在第二步又被坐进同一官位剩下的员额——绍宋中书舍人汪藻、礼部侍郎朱胜非一人占两员。
        //   只看官衔头一段（≥72，即同衙门同类官）：天启孙元化坐职方司主事，官衔「兵部主事」算同一座；
        //   「浙江巡抚·右副都御史」头一段是巡抚，不并进右副都御史座。
        cis.forEach(function(ci){
          if (used[ci]) return;
          var head = String(claims[ci].title).replace(/[（(].*?[)）]/g, '').split(/[·、]/)[0];
          if (head && _offTitleSlotScore(head, sl.dept, sl.posName, false) >= 72) { used[ci] = true; claimSlot[ci] = sl; }
        });
      }
    });
  });

  // ── Pass 2: 贪心填空(余 claims × 余槽容量·按分高优先) ──
  // 部门名前缀不参与模糊匹配，见 _offSeatOwnPart。
  var pairs = [];
  for (var ci = 0; ci < claims.length; ci++) {
    if (used[ci]) continue;
    for (var si = 0; si < slots.length; si++) {
      if (slots[si].fill.length >= slots[si].cap) continue;
      // Authored unknown holders are not vacancies for fuzzy auto-appointment.
      if (slots[si].pos.occupancyStatus === 'unrecorded') continue;
      // 按制不除（vacantByRule·11-13）：按当时制度空着，不凭官衔模糊补人；正式任命仍可坐（Pass 1 锁既有座位）
      if (slots[si].pos.vacantByRule) continue;
      var s = _offTitleSlotScore(claims[ci].title, slots[si].dept, slots[si].posName, false);
      if (s >= (slots[si].minFuzzy || 40)) pairs.push({ ci: ci, si: si, s: s });
    }
  }
  // 同分时主衔先于兼衔与 title 拆出的段（11-13）：阁臣「东阁大学士·礼部右侍郎」的部衔，同分时让给官衔就是礼部右侍郎的人；再同分按人物先后
  pairs.sort(function(a, b){ return (b.s - a.s) || ((claims[b.ci].primary ? 1 : 0) - (claims[a.ci].primary ? 1 : 0)); });
  pairs.forEach(function(pr){
    if (used[pr.ci]) return;
    var sl = slots[pr.si];
    if (sl.fill.length >= sl.cap) return;
    used[pr.ci] = true; claimSlot[pr.ci] = sl; sl.fill.push(claims[pr.ci]);
  });

  // ── 同衔重复幽灵清理(治"任命未让位→同一官衔多人持·cap=1 正式座只坐一人·余者被 Pass3 甩进编制外显幽灵同衔·过回合越积越多·图志/树双误显官职掉") ──
  // 不变量:同一精确官衔(对应某正式座)只应一人持有。已坐正式座者=canonical(真holder)·撤其余「非在座 且 与在座者精确同衔」者的陈旧重复衔。
  // 安全:①只清非在座者·绝不动在座者(座由 Pass1/2 既定)②须有在座者持同精确衔才清(无在座者的同名=多个总督等编制外职·各自有地·不误伤)③幂等(清完无重复·下次空跑)。
  (function _healDupSeatTitles(){
    var seatedByTitle = {};                       // 精确衔 -> 所坐正式 slot
    for (var di = 0; di < claims.length; di++) {
      if (!used[di] || !claimSlot[di]) continue;
      var sk = _offNormalizeTitleName(claims[di].title);
      if (sk && !seatedByTitle[sk]) seatedByTitle[sk] = claimSlot[di];
    }
    for (var dj = 0; dj < claims.length; dj++) {
      if (used[dj] || !claims[dj].primary) continue; // 已在座/兼衔不动
      var ch = claims[dj].ch; if (!ch) continue;
      var k = _offNormalizeTitleName(claims[dj].title);
      var slot = k && seatedByTitle[k];
      if (!slot) continue;                          // 无在座者持同精确衔→非重复幽灵(编制外职)→保留
      if (typeof _offVacateCharFromSeat === 'function' && _offVacateCharFromSeat(ch, slot.dept, slot.posName)) used[dj] = true;
    }
  })();

  // ── 应用:把 fill 写回职位的 holder/actualHolders(保结构/编制/元数据) ──
  slots.forEach(function(sl){
    var p = sl.pos, filledClaims = sl.fill;
    if(p.occupancyStatus==='unrecorded'&&!filledClaims.length){_offMigratePosition(p);return;}
    if(p.occupancyStatus&&filledClaims.length){p.occupancyStatus='occupied';p.unrecordedCount=Math.max(0,(p.establishedCount||p.headCount||1)-filledClaims.length);}
    var named = filledClaims.map(function(claim) { return claim.name; });
    var keepPlaceholders = (Array.isArray(p.actualHolders) ? p.actualHolders : []).filter(function(h){ return h && h.generated === false; });
    var previousById = Object.create(null);
    (Array.isArray(p.actualHolders) ? p.actualHolders : []).forEach(function(holder) {
      if (holder && holder.characterId) previousById[String(holder.characterId)] = holder;
    });
    var ah = filledClaims.map(function(claim) {
      var old = claim.characterId ? previousById[claim.characterId] : null;
      var row = {
        characterId: claim.characterId,
        name: claim.name,
        generated: true,
        appointedTurn: old && old.appointedTurn !== undefined
          ? old.appointedTurn : ((typeof GM !== 'undefined' && GM.turn) || 0)
      };
      if (old && continuous.get(claim) === old) {
        // 官制重建仅原样保留既有连续现任的期限与任期凭据，不凭空签发也不拷给新入或模糊占员。
        if (Object.hasOwn(old, 'expiresTurn')) row.expiresTurn = old.expiresTurn;
        if (Object.hasOwn(old, '_appointmentEpisode')) row._appointmentEpisode = old._appointmentEpisode;
        if (Object.hasOwn(old, 'appointmentId')) row.appointmentId = old.appointmentId;
      }
      return row;
    });
    var estab = Math.max(named.length, p.establishedCount || p.headCount || 1);
    // actualHolders 只记录实有占员；空缺由 vacancyCount 表达。
    ah=ah.concat(keepPlaceholders.slice(0,Math.max(0,estab-ah.length-(p.unrecordedCount||0))));
    p.actualHolders = ah;
    _offSyncLegacyHolderFields(p);
    // 已知任职者与有实际人数依据的匿名行统一计数。
    p.actualCount = ah.length + (p.unrecordedCount||0);
    p.vacancyCount = Math.max(0, estab - p.actualCount);
  });

  // ── Pass 3: 编制外本朝活跃官→动态部门(按分类器归庭) ──
  var dynByGroup = {};
  for (var ci2 = 0; ci2 < claims.length; ci2++) {
    if(declaredTreasury)break; // Personal styles and royal titles do not establish a staffed office. Explicitly created offices already exist in slots.
    if (used[ci2]) continue;
    var cl = claims[ci2];
    if (!cl.primary) continue; // 兼任未匹配的不单列(避免重复)
    // 自重复抑制(治一人主衔/兼衔同指一座→既坐正式座又被甩进编制外双列·如 officialTitle="礼部侍郎"+concurrentTitle="左侍郎"同指礼部左侍郎):
    // 若此 claim 最佳匹配的正式座正由本人(经另一衔)坐着·则不再 phantom·消除一人双列(非"掉职"·但视觉冗余)。
    var _selfBest = null, _selfSc = 0;
    for (var _ssi = 0; _ssi < slots.length; _ssi++) {
      var _ssc = _offTitleSlotScore(cl.title, slots[_ssi].dept, slots[_ssi].posName, false);
      if (_ssc > _selfSc) { _selfSc = _ssc; _selfBest = slots[_ssi]; }
    }
    if (_selfBest && _selfSc >= 40 && _selfBest.fill.some(function(row) { return row && row.key === cl.key; })) { used[ci2] = true; continue; }
    var cls = _offClassifyTitle(cl.title);
    var gkey = cls.court + ':' + cls.group;
    if (!dynByGroup[gkey]) {
      dynByGroup[gkey] = {
        name: _OFF_DYN_DEPT_LABEL[cls.group] || '（编制外）其他职官',
        court: cls.court, group: cls.group, _offDynamic: true,
        desc: '从人物实际官职动态归集·非正式编制', positions: [], subs: [], functions: []
      };
    }
    dynByGroup[gkey].positions.push({
      name: _offNormalizeTitleName(cl.title) || cl.title, rank: cl.ch.rank || '', holder: cl.name,
      holderId: cl.characterId,
      desc: '', headCount: 1, actualCount: 1, additionalHolders: [], additionalHolderIds: [],
      establishedCount: 1, vacancyCount: 0,
      actualHolders: [{ characterId: cl.characterId, name: cl.name, generated: true }],
      _offDynamicPos: true
    });
    used[ci2] = true;
  }
  var dynDepts = Object.keys(dynByGroup).map(function(k){ return dynByGroup[k]; });
  // 动态部门追加到树末(渲染按 court 分庭,顺序不敏感)
  dynDepts.forEach(function(d){ GM.officeTree.push(d); });

  return { ok: true, slots: slots.length, dynamicDepts: dynDepts.length, realm: realm,
           seated: claims.filter(function(_, i){ return used[i]; }).length, claims: claims.length };
}

if (typeof window !== 'undefined') {
  window.canPerformAction = canPerformAction;
  window._findPositionByCharName = _findPositionByCharName;
  window._offFindPositionByName = _offFindPositionByName;
  window._offSeatPersonInPosition = _offSeatPersonInPosition;
  window._offExactPlayerSeat = _offExactPlayerSeat;
  window._offPlayerAppointmentPlan = _offPlayerAppointmentPlan;
  window._offResolveCharacterIdentity = _offResolveCharacterIdentity;
  window._offMigratePositionHolderIdentities = _offMigratePositionHolderIdentities;
  window._offAllHolderEntries = _offAllHolderEntries;
  window._offAppointCharacter = _offAppointCharacter;
  window._offDismissCharacter = _offDismissCharacter;
  window._offVacateByCharId = _offVacateByCharId;
  window._offIsConcurrentAppointment = _offIsConcurrentAppointment;
  window._offAddCharOfficeTitle = _offAddCharOfficeTitle;
  window._offRemoveCharOfficeTitle = _offRemoveCharOfficeTitle;
  window._offGetCharOfficeTitles = _offGetCharOfficeTitles;
  window._offPositionStats = _offPositionStats;
  window._offFormatCharTitles = _offFormatCharTitles;
  window._offSyncHoldersFromChars = _offSyncHoldersFromChars;
  window._offTitleSlotScore = _offTitleSlotScore;
  window._offDedupGMChars = _offDedupGMChars;
  window._offResolveSeat = _offResolveSeat;
  window._offVacateCharFromSeat = _offVacateCharFromSeat;
  window._offDeptCompatible = _offDeptCompatible;
}

// ============================================================
// S4·人事新陈代谢 Slice1·致仕（年迈乞骸骨 signal → 耄耋准致仕硬底·可诏起复·flag 默认关）
//   原致仕全靠 AI·引擎无主动新陈代谢。按年(年终察老)：高龄官先乞致仕(可预见警示·可规避·君上可慰留)，
//   逾硬龄则引擎准其致仕(vacate 座·标 _retired + officialTitle 致仕·_OFF_RETIRE_RE 排出树)。
//   可规避：召回/起复(ai-change-applier 既有路径清 _retired)复出。surfaces addEB + World Reaction Bus digest 联动。
//   启用：P.conf.officePersonnelTurnoverEnabled = true（或 P.ai.同名）。关 → 字节级零回归。
// ============================================================
var _OFFICE_RETIRE_CFG = { softAge: 66, hardAge: 74 };
function _officePersonnelTurnoverOn() {
  try {
    var ai = (typeof P !== 'undefined' && P && P.ai) || {}, conf = (typeof P !== 'undefined' && P && P.conf) || {};
    return !!(ai.officePersonnelTurnoverEnabled || conf.officePersonnelTurnoverEnabled);
  } catch (e) { return false; }
}
function _officeChronLink(type, text) {
  try { if (!Array.isArray(GM._chronicle)) GM._chronicle = []; if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({ turn: GM.turn || 0, date: GM._gameDate || '', type: type, text: text, tags: ['联动', '官制'] }); } catch (e) { try { window.TM && TM.errors && TM.errors.captureSilent(e, 'office-system:chronicle'); } catch (_) {} }
}
function _engineRetireOfficial(c, reason) {
  if (!c) return;
  c._preRetireTitle = c._preRetireTitle || c.officialTitle || '';
  c._retired = true; c.retired = true; c._retireTurn = (GM.turn || 0); c._seeksRetirement = null;
  if (c.officialTitle && !_offIsFormerTitle(c.officialTitle)) c.officialTitle = c.officialTitle + '·致仕';
  // 数组 claim 一并撤(2026-07-04 审查定罪)：officialTitles/concurrentTitles 里未带后缀的旧衔仍是活 claim·
  // 派生同步(claims 过滤只滤带致仕后缀的 officialTitle)会把致仕者原座坐回=致仕自我还原。_preRetireTitle 已留起复凭据。
  c.officialTitles = []; c.concurrentTitles = []; c.concurrentTitle = '';
  if (typeof _offVacateByCharId !== 'function') throw new Error('致仕缺少稳定 ID 官职注销入口');
  var vacated = _offVacateByCharId(c.id, reason);
  if (!vacated || vacated.ok !== true) throw new Error('致仕官职注销失败: ' + ((vacated && vacated.reason) || 'unknown'));
  if (typeof addEB === 'function') addEB('人事', c.name + ' ' + reason + '·致仕去位（官缺待补·可诏起复）');
  _officeChronLink('官制↔人事', c.name + ' ' + reason + '·准致仕去位（新陈代谢·官缺待补）');
}
/** 裁判看的：年高还在任的、怀才不遇动了去意的 @returns {string[]} */
function officeAgeSigns(g) {
  var old = [], leaving = [];
  (g.chars || []).forEach(function (c) {
    if (!c || c.isPlayer || c.alive === false || c._retired || !c.officialTitle || _offIsFormerTitle(c.officialTitle) || _OFF_HAREM_RE.test(c.officialTitle)) return;
    if (typeof c.age === 'number' && c.age >= _OFFICE_RETIRE_CFG.softAge) old.push(c);
    if (c._seeksRemoval) leaving.push(c);
  });
  old.sort(function (a, b) { return b.age - a.age; });
  return [].concat(old.length ? ['年过' + _OFFICE_RETIRE_CFG.softAge + '还在任的 ' + old.length + ' 人：' + old.slice(0, 8).map(function (c) { return c.name + '（' + (c.faction ? c.faction + '，' : '') + c.age + ' 岁，' + String(c.officialTitle).slice(0, 14) + '）'; }).join('、') + (old.length > 8 ? '……' : '') + '。乞休、准不准、致仕，由你判'] : [],
    leaving.length ? ['才高位低、动了去意的：' + leaving.slice(0, 8).map(function (c) { return c.name; }).join('、')] : []);
}
// 年终察老：高龄官乞骸骨(soft·signal·可慰留) / 耄耋准致仕(hard·去位·可起复)。idempotent(已致仕者 _OFF_RETIRE_RE/_retired 跳过)。
function _officeByReferee() { return typeof TM !== 'undefined' && !!TM.Referee && !!TM.Referee.Signs && TM.Referee.Signs.on(); }
function _tickOfficePersonnelTurnover() {
  if (!_officePersonnelTurnoverOn() || _officeByReferee()) return; // 裁判开着：谁该致仕由裁判判（规划稿 0.7），见 officeAgeSigns
  if (typeof GM === 'undefined' || !GM || !Array.isArray(GM.chars)) return;
  var yr = (typeof turnsForDuration === 'function') ? (turnsForDuration('year') || 12) : 12;
  if (!GM.turn || GM.turn % yr !== 0) return;     // 年终触发
  var soft = _OFFICE_RETIRE_CFG.softAge, hard = _OFFICE_RETIRE_CFG.hardAge;
  GM.chars.forEach(function (c) {
    if (!c || c.isPlayer || c.alive === false || c._retired) return;
    if (!c.officialTitle || _offIsFormerTitle(c.officialTitle) || _OFF_HAREM_RE.test(c.officialTitle)) return;   // 非在任/已离职/旧衔贬谪/后宫(后宫封号不入官制代谢)
    var age = (typeof c.age === 'number') ? c.age : null;
    if (age == null) return;
    if (age >= hard) {
      _engineRetireOfficial(c, '年逾' + age + '·耄耋');
    } else if (age >= soft && !c._seeksRetirement) {
      c._seeksRetirement = { since: GM.turn || 0, age: age };
      if (typeof addEB === 'function') addEB('人事', c.name + ' 年' + age + '·上疏乞骸骨（君上可慰留或准其致仕）');
    }
  });
}

// ============================================================
// S4-2·京察/大计（周期黜陟·flag 默认关）。消费 S1b 考课连劣 _reviewPoorStreak + S1d 才不配位 _seeksRemoval：
//   每 cycleYears 年一察 —— 黜：沉沦庸劣(连劣≥demoteStreak·已经考课屡警)→ 功名罚(driving rankLevel↓·非硬罢)，
//   陟：才高位卑之能臣(怀才不遇)→ 功名擢(人尽其才·留贤·消其求去)。皆走既有功名→runAutoPromotion 引擎(可逆·人不去职)。
//   ★保守裁示(owner 授权我定·2026-06-30)：engine 只「降/擢」(功名·可逆·角色仍在)·不擅自革职去职(硬罢仍交 AI/玩家)。
//   surfaces GM._jingchaResult + addEB + World Reaction Bus digest 联动。依赖 S1b/S1d 开(才有连劣/求去信号可消费)。
//   启用：P.conf.officeJingchaEnabled = true（或 P.ai.同名）。关 → 字节级零回归。
// ============================================================
var _JINGCHA_CFG = { cycleYears: 3, demoteStreak: 2 };
function _officeJingchaOn() {
  try {
    var ai = (typeof P !== 'undefined' && P && P.ai) || {}, conf = (typeof P !== 'undefined' && P && P.conf) || {};
    return !!(ai.officeJingchaEnabled || conf.officeJingchaEnabled);
  } catch (e) { return false; }
}
function _tickJingcha() {
  if (!_officeJingchaOn() || _officeByReferee()) return; // 裁判开着：黜陟由裁判判
  if (typeof GM === 'undefined' || !GM || !Array.isArray(GM.chars)) return;
  var yr = (typeof turnsForDuration === 'function') ? (turnsForDuration('year') || 12) : 12;
  var cyc = Math.max(1, Math.round(yr * _JINGCHA_CFG.cycleYears));
  if (!GM.turn || GM.turn % cyc !== 0) return;     // 京察周期(每 cycleYears 年)
  var SCALE = (typeof TMPromotion !== 'undefined' && TMPromotion.SCALE) || 15;
  var CE = (typeof CharEconEngine !== 'undefined' && CharEconEngine.adjustVirtueMerit) ? CharEconEngine : null;
  var demoted = [], promoted = [];
  GM.chars.forEach(function (c) {
    if (!c || c.isPlayer || c.alive === false || c._retired) return;
    if (!c.officialTitle || _offIsFormerTitle(c.officialTitle) || _OFF_HAREM_RE.test(c.officialTitle)) return;   // 非在任/已离职/旧衔贬谪/后宫
    var streak = c._reviewPoorStreak || 0;
    if (streak >= _JINGCHA_CFG.demoteStreak) {
      // 黜·沉沦庸劣（屡考劣等）→ 功名罚（rankLevel↓·可逆非硬罢），罚后清连劣计数重新起算
      if (CE) CE.adjustVirtueMerit(c, -Math.round((6 + streak * 3) * SCALE), '京察黜降·屡考劣等');
      c._reviewPoorStreak = 0; c._jingchaDemotedTurn = GM.turn || 0;
      demoted.push(c.name);
    } else if (c._seeksRemoval) {
      // 陟·才高位卑能臣（怀才不遇·S1d）→ 功名擢（人尽其才·留贤），消其求去与积郁
      if (CE) CE.adjustVirtueMerit(c, Math.round(10 * SCALE), '京察拔擢·沉才得伸');
      c._seeksRemoval = null; c._disaffectTurns = 0; c._jingchaPromotedTurn = GM.turn || 0;
      promoted.push(c.name);
    }
  });
  if (demoted.length || promoted.length) {
    GM._jingchaResult = { turn: GM.turn || 0, demoted: demoted, promoted: promoted };
    var _seg = [];
    if (demoted.length) _seg.push('黜降庸劣：' + demoted.slice(0, 8).join('、'));
    if (promoted.length) _seg.push('拔擢沉才：' + promoted.slice(0, 8).join('、'));
    if (typeof addEB === 'function') addEB('官制', '京察大计·' + _seg.join('；'));
    _officeChronLink('官制↔人事', '京察大计·' + _seg.join('；') + '（汰庸进贤·新陈代谢）');
  }
}

// ============================================================
// 注册结算步骤 — 丁忧/考课结算 (perturn priority 45)
// 历史问题同 letters：放在 startGame 内会漏掉 loadFromSlot/fullLoadGame
// ============================================================
if (typeof SettlementPipeline !== 'undefined') {
  SettlementPipeline.register('office_mourning', '丁忧/考课结算', function() { _settleOfficeMourning(); }, 45, 'perturn');
  SettlementPipeline.register('officeDisaffection', '才不配位反哺', function() { _tickOfficialDisaffection(); }, 46, 'perturn');
  SettlementPipeline.register('officePersonnelTurnover', '人事新陈代谢·致仕', function() { _tickOfficePersonnelTurnover(); }, 47, 'perturn');
  SettlementPipeline.register('officeJingcha', '京察大计·黜陟', function() { _tickJingcha(); }, 48, 'perturn');
}
