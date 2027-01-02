// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-endturn-apply-stages.js — endturn writeBack 阶段函数（类③巨石解构·apply解构 S2）
//
// 范式（IIFE 型·origin-first·ns.stages 运行时解析）：
//   本片是 tm-endturn-apply.js（origin）的保序切割 sibling，装载序【紧随 origin 之后】
//   （index.html · 双戳 ?v=20260706-applyS2）。origin 的 writeBack 已变薄为 dispatcher，
//   在运行时（回合推演调用期，远晚于两片装载）调用 ns.stages.<stage>(ctx)——故 sibling
//   载于 origin 之后安全（装载期不互相调用，仅定义）。
//   跨文件词法可见性：origin 与本片同为经典 <script>（非 module），bare 全局标识符
//   （GM/addEB/applyAITurnChanges/callAI/callAIWithTools/preflightAIWriteBack/DebugLog/
//   _fuzzyFindChar 等）在两片中同样解析到全局对象；IIFE 参数名沿用 `global`，令迁出体内
//   `global.TM.MemoryTurnInference` 等引用与 origin 逐字节等价。
//
// 两个 stage（自 origin writeBack 逐字节迁出·仅加函数壳与状态解构·业务体不改）：
//   ns.stages._applyCore_reconcile(ctx)  —— AP-1：applyAITurnChanges 主应用 + province_changes
//     surface + 辅臣拟议/奏疏代拟/（3 处 await）。_surfaceUnappliedChanges
//     仅本 stage 消费·随迁本片模块作用域。
//   ns.stages._applyPostValidateAssemble(ctx, _st)  —— AP-6：幻觉防火墙后验 + 记忆入账
//     （enqueuePostTurnCandidates/archiveTurn/rebuildFromArchive）+ ctx.record 组装 + return ctx。
//     读 writeBack 局部变量（p1/文本族/_applied/_applyStart）经状态包 _st 传入·函数顶部解构回
//     同名 var 以保业务体逐字节一致。
// ============================================================
(function(global) {
  if (typeof global.TM === "undefined") global.TM = {};
  if (typeof global.TM.Endturn === "undefined") global.TM.Endturn = {};
  if (typeof global.TM.Endturn.AI === "undefined") global.TM.Endturn.AI = {};
  if (typeof global.TM.Endturn.AI.apply === "undefined") global.TM.Endturn.AI.apply = {};

  var ns = global.TM.Endturn.AI.apply;
  ns.stages = ns.stages || {};

  // 【落地核对·2026-06】applyAITurnChanges 返回 {applied:{failed:[]}}·原两调用点丢弃返回值→AI 声明应用失败 100% 静默(owner 痛点#1:摘要显示了却没改到状态)。此助手接住失败清单·记 GM._unappliedChanges + console.warn + addEB·让"显示了却没落地"从看不见变看得见(这是修#1的 keystone·后续按 GM._unappliedChanges 对症)。
  function _surfaceUnappliedChanges(applyRes, source) {
    try {
      var failed = (applyRes && applyRes.applied && Array.isArray(applyRes.applied.failed)) ? applyRes.applied.failed : [];
      if (!failed.length) return;
      if (typeof GM === 'undefined' || !GM) return;
      if (!Array.isArray(GM._unappliedChanges)) GM._unappliedChanges = [];
      failed.forEach(function (f) { try { GM._unappliedChanges.push(Object.assign({ turn: GM.turn || 0, source: source }, f)); } catch (_) {} });
      if (GM._unappliedChanges.length > 80) GM._unappliedChanges = GM._unappliedChanges.slice(-80);
      var byReason = {};
      failed.forEach(function (f) { var r = (f && f.reason) || 'unknown'; byReason[r] = (byReason[r] || 0) + 1; });
      var summary = Object.keys(byReason).map(function (r) { return r + '×' + byReason[r]; }).join('·');
      try { console.warn('[落地核对·' + source + '] ' + failed.length + ' 项 AI 声明未落地: ' + summary, failed); } catch (_) {}
      if (typeof addEB === 'function') { try { addEB('⚠落地核对', source + '·' + failed.length + ' 项 AI 声明未能落地(' + summary + ')·详见控制台 GM._unappliedChanges'); } catch (_) {} }
    } catch (e) { try { console.warn('[落地核对] surface failed', e); } catch (_) {} }
  }

  // _unappliedChanges 的单一写主；其他模块运行时动态调用本入口，避免各自闯入内部子树。
  ns.recordUnappliedChange = function(entry, source) {
    if (source === 'narrative-check') return; // 照正文、事件文案里的字眼核出来的不算没落成的账
    _surfaceUnappliedChanges({ applied:{ failed:[entry || { reason:'unknown writeback failure' }] } }, source || 'endturn-writeback');
  };

  function _stageSemanticFailure(kind, ref, reason) {
    ns.recordUnappliedChange({ kind:kind, ref:ref, reason:reason }, 'endturn-reconcile');
    try { if (typeof global.recordAIDiagnostic === 'function') global.recordAIDiagnostic('write_gate', { label:kind, ref:ref, reason:reason }); } catch (_) {}
    return false;
  }

  function _cloneWritebackValue(value) {
    if (value == null || typeof value !== 'object') return value;
    if (typeof structuredClone === 'function') {
      try { return structuredClone(value); } catch (_) {}
    }
    if (typeof deepClone === 'function') return deepClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function _collectWritebackRepairCandidates() {
    var G = typeof GM !== 'undefined' && GM ? GM : {};
    var offices = [];
    var regions = [];
    var seenRegions = [];
    function walkOffice(nodes) {
      if (!Array.isArray(nodes)) return;
      nodes.forEach(function(node) {
        if (!node || typeof node !== 'object') return;
        if (node.id || node.name || node.title || node.position) offices.push({ id:node.id || '', name:node.name || node.title || node.position || '' });
        if (Array.isArray(node.subs)) walkOffice(node.subs);
        if (Array.isArray(node.children)) walkOffice(node.children);
        if (Array.isArray(node.positions)) walkOffice(node.positions);
      });
    }
    function addRegion(row) {
      if (!row || typeof row !== 'object' || seenRegions.indexOf(row) >= 0) return;
      seenRegions.push(row);
      if (row.id || row.name) regions.push({ id:row.id || '', name:row.name || '' });
      if (Array.isArray(row.children)) row.children.forEach(addRegion);
      if (Array.isArray(row.subs)) row.subs.forEach(addRegion);
      if (Array.isArray(row.divisions)) row.divisions.forEach(addRegion);
    }
    walkOffice(G.officeTree);
    var map = G.mapData || G.map;
    if (map && Array.isArray(map.regions)) map.regions.forEach(addRegion);
    if (G.regionMap && typeof G.regionMap === 'object') Object.keys(G.regionMap).forEach(function(key) { addRegion(G.regionMap[key]); });
    if (G.adminHierarchy && typeof G.adminHierarchy === 'object') Object.keys(G.adminHierarchy).forEach(function(key) { addRegion(G.adminHierarchy[key]); });
    return {
      characters: (Array.isArray(G.chars) ? G.chars : []).slice(0, 160).map(function(ch) { return { id:ch && ch.id || '', name:ch && ch.name || '', alive:!(ch && (ch.alive === false || ch.dead === true)) }; }),
      factions: (Array.isArray(G.facs) ? G.facs : []).slice(0, 120).map(function(fac) { return { id:fac && fac.id || '', name:fac && fac.name || '' }; }),
      offices: offices.slice(0, 200),
      regions: regions.slice(0, 200)
    };
  }

  function _parseWritebackRepair(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    var text = String(raw == null ? '' : raw).trim();
    if (!text) return null;
    try {
      return typeof robustParseJSON === 'function' ? robustParseJSON(text) : JSON.parse(text);
    } catch (_) {
      return null;
    }
  }

  function _writebackRepairSlot(field, index) {
    return String(field || '') + ':' + (Number.isInteger(index) ? String(index) : '$');
  }

  function _identityFieldsForFailure(failure) {
    if (!failure || failure.retryable !== true) return [];
    var field = String(failure.field || '');
    var code = String(failure.code || '');
    if (!/(not-found|ambiguous-reference|missing-required-field|invalid-target|office-not-found)/.test(code)) return [];
    if (Array.isArray(failure.identityFields) && failure.identityFields.length) return failure.identityFields.slice();
    if (/^(appointments|char_updates|office_assignments|personnel_changes|character_deaths)$/.test(field)) {
      if (code === 'office-not-found') return ['post', 'position', 'toPosition', 'officeId'];
      return ['characterId', 'charId', 'charName', 'character', 'name'];
    }
    if (/^(faction_updates|faction_dissolve|faction_succession|battleResult)$/.test(field)) {
      return [
        'factionId', 'faction', 'id', 'name',
        'newLeaderId', 'newLeader',
        'winnerFactionId', 'winnerFaction', 'winner',
        'loserFactionId', 'loserFaction', 'loser',
        'targetFactionId', 'targetFaction', 'newFactionId', 'newFaction', 'toFactionId', 'toFaction'
      ];
    }
    if (/^(region_updates|population_adjustments|central_local_actions|environment_actions)$/.test(field)) {
      return ['regionId', 'region_id', 'region', 'targetRegion', 'target'];
    }
    return [];
  }

  function _buildWritebackRepairAllowlist(failures) {
    var allowed = Object.create(null);
    (Array.isArray(failures) ? failures : []).forEach(function(failure) {
      var fields = _identityFieldsForFailure(failure);
      if (!fields.length) return;
      var slot = _writebackRepairSlot(failure.field, failure.index);
      if (!allowed[slot]) allowed[slot] = { field:String(failure.field || ''), index:Number.isInteger(failure.index) ? failure.index : null, fields:Object.create(null), failures:[] };
      fields.forEach(function(field) { allowed[slot].fields[field] = true; });
      allowed[slot].failures.push(failure);
    });
    return allowed;
  }

  function _repairComparable(value, ignoredTopLevelFields, depth) {
    if (value == null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(function(row) { return _repairComparable(row, null, (depth || 0) + 1); });
    var out = {};
    Object.keys(value).sort().forEach(function(key) {
      if ((depth || 0) === 0 && ignoredTopLevelFields && ignoredTopLevelFields[key]) return;
      out[key] = _repairComparable(value[key], null, (depth || 0) + 1);
    });
    return out;
  }

  function _repairPreservesSemantics(before, after, allowedFields) {
    try {
      return JSON.stringify(_repairComparable(before, allowedFields, 0)) === JSON.stringify(_repairComparable(after, allowedFields, 0));
    } catch (_) {
      return false;
    }
  }

  function _repairIdentityRows(kind) {
    var G = global.GM || {};
    if (kind === 'character') return Array.isArray(G.chars) ? G.chars : [];
    if (kind === 'faction') return Array.isArray(G.facs) ? G.facs : [];
    var rows = [], seen = new Set();
    function visit(value) {
      if (!value || typeof value !== 'object' || seen.has(value)) return;
      seen.add(value);
      if (Array.isArray(value)) { value.forEach(visit); return; }
      if (value.id || value.name || value.title || value.position) rows.push(value);
      ['subs','children','positions','divisions'].forEach(function(k) { visit(value[k]); });
    }
    if (kind === 'office') visit(G.officeTree);
    else {
      visit((G.mapData || G.map || {}).regions); visit(G.regions);
      [G.regionMap, G.adminHierarchy].forEach(function(root) { if (root) Object.keys(root).forEach(function(k) { visit(root[k]); }); });
    }
    return rows;
  }
  function _repairIdentityGroups(field) {
    var actor = ['characterId','charId','charName','character','name'];
    if (/^(appointments|char_updates|office_assignments|personnel_changes|character_deaths)$/.test(field)) return [
      {kind:'character',keys:actor}, {kind:'office',keys:['post','position','toPosition','officeId']}
    ];
    if (field === 'battleResult') return [
      {kind:'faction',keys:['winnerFactionId','winnerFaction','winner']},
      {kind:'faction',keys:['loserFactionId','loserFaction','loser']}
    ];
    if (/^faction_/.test(field)) return [
      {kind:'faction',keys:['factionId','faction','id','name']},
      {kind:'character',keys:['newLeaderId','newLeader']},
      {kind:'faction',keys:['targetFactionId','targetFaction']},
      {kind:'faction',keys:['newFactionId','newFaction','toFactionId','toFaction']}
    ];
    if (/^(region_updates|population_adjustments|central_local_actions|environment_actions)$/.test(field)) return [
      {kind:'region',keys:['regionId','region_id','region','targetRegion','target','id']}
    ];
    return [];
  }
  function _bindRepairIdentity(item, group) {
    var rows = _repairIdentityRows(group.kind), candidates = null;
    group.keys.forEach(function(key) {
      var value = item && item[key];
      if (typeof value !== 'string' && typeof value !== 'number') return;
      var ref = String(value).trim(); if (!ref) return;
      var matches = rows.filter(function(row) { return row.id != null && String(row.id) === ref; });
      if (!matches.length) matches = rows.filter(function(row) { return [row.name,row.title,row.position,row.officialTitle].some(function(v) { return v != null && String(v) === ref; }); });
      if (!matches.length) return;
      candidates = candidates === null ? matches : candidates.filter(function(row) { return matches.indexOf(row) >= 0; });
    });
    return candidates && candidates.length === 1 ? candidates[0] : null;
  }
  function _repairKeepsIdentity(field, before, after, allowed) {
    var groups = _repairIdentityGroups(field), changed = groups.filter(function(g) { return g.keys.some(function(k) { return allowed[k] && before[k] !== after[k]; }); });
    return changed.length > 0 && changed.every(function(group) { var bound = _bindRepairIdentity(before, group); return !!bound && _bindRepairIdentity(after, group) === bound; });
  }

  function _applyTargetedWritebackRepairs(batch, response, allowlist) {
    if (!response || typeof response !== 'object' || !Array.isArray(response.repairs)) {
      return { ok:false, code:'invalid-repair-response' };
    }
    if (response.semanticUnchanged !== true) return { ok:false, code:'repair-semantic-change-requires-regeneration' };
    if (String(response.narrativePatch || '').trim()) return { ok:false, code:'repair-narrative-patch-not-allowed' };
    var next = _cloneWritebackValue(batch);
    var applied = 0;
    var seen = Object.create(null);
    for (var repairIndex = 0; repairIndex < response.repairs.length; repairIndex++) {
      var repair = response.repairs[repairIndex];
      if (!repair || typeof repair !== 'object' || !repair.field || !repair.item || typeof repair.item !== 'object') {
        return { ok:false, code:'invalid-repair-item', repairIndex:repairIndex };
      }
      var field = String(repair.field);
      var index = Number.isInteger(repair.index) ? repair.index : null;
      var slot = _writebackRepairSlot(field, index);
      var permission = allowlist && allowlist[slot];
      if (!permission) return { ok:false, code:'repair-target-not-allowed', field:field, index:index };
      if (seen[slot]) return { ok:false, code:'duplicate-repair-target', field:field, index:index };
      seen[slot] = true;
      if (!Object.prototype.hasOwnProperty.call(next, field)) return { ok:false, code:'repair-field-missing', field:field };
      var before;
      if (index !== null) {
        if (!Array.isArray(next[field]) || index < 0 || index >= next[field].length) return { ok:false, code:'repair-index-out-of-range', field:field, index:index };
        before = next[field][index];
      } else {
        if (Array.isArray(next[field]) || !next[field] || typeof next[field] !== 'object') return { ok:false, code:'repair-scalar-shape-invalid', field:field };
        before = next[field];
      }
      if (!_repairPreservesSemantics(before, repair.item, permission.fields)) {
        return { ok:false, code:'repair-changed-business-semantics', field:field, index:index };
      }
      if (!_repairKeepsIdentity(field, before, repair.item, permission.fields)) return { ok:false, code:'repair-identity-not-preserved', field:field, index:index };
      if (index !== null) next[field][index] = _cloneWritebackValue(repair.item);
      else next[field] = _cloneWritebackValue(repair.item);
      applied++;
    }
    if (!applied) return { ok:false, code:'repair-applied-nothing' };
    return { ok:true, output:next, applied:applied };
  }

  async function _validateAndRepairMainWriteback(batch, opts) {
    opts = opts || {};
    if (typeof global.validateAIWriteBackBatch !== 'function') {
      var unavailable = new Error('AI 主写回严格预检器未加载');
      unavailable.code = 'writeback-preflight-unavailable';
      throw unavailable;
    }
    var world = global.GM, player = global.P, generation = global._tmLoadGen, turn = world && world.turn;
    var worldKey = [world && world._campaignId, world && world._timelineId].join('|');
    function assertCurrent() {
      if (Number.isFinite(opts.deadlineAt) && Date.now()>=opts.deadlineAt) {var expired=new Error("原调用明确总时限已到，不再启动身份修复或应急恢复");expired.code="AI_REQUEST_DEADLINE";throw expired;}
      if (global.GM !== world || global.P !== player || global._tmLoadGen !== generation || world.turn !== turn || worldKey !== [world._campaignId,world._timelineId].join('|') || opts.signal && opts.signal.aborted) {
        var stale = new Error('主写回修复期间世界已改变或操作取消，旧修复已丢弃'); stale.code = 'AI_STALE_WORLD'; stale.mainWriteback = true; throw stale;
      }
    }
    var current = _cloneWritebackValue(batch);
    var validation = global.validateAIWriteBackBatch(current, { source:opts.source || 'endturn-full-p1' });
    var attempts = 0;
    var lastRepairFailureCode = '';
    var retryPolicy = global.TM && TM.CallRetryPolicy ? TM.CallRetryPolicy.options({id:opts.id||'sc1',maxRetries:2}) : {maxRetries:2};
    var normalLimit = retryPolicy.maxRetries;
    while (!validation.ok && attempts < normalLimit) {
      if (typeof callAI !== 'function') break;
      assertCurrent();
      var repairable = validation.failures.filter(function(failure) {
        var keys = _identityFieldsForFailure(failure), item = Number.isInteger(failure.index) ? (current[failure.field] || [])[failure.index] : current[failure.field];
        return item && _repairIdentityGroups(failure.field).some(function(group) { return group.keys.some(function(k) { return keys.indexOf(k) >= 0; }) && _bindRepairIdentity(item, group); });
      }).slice(0, 24);
      var allowlist = _buildWritebackRepairAllowlist(repairable);
      if (!Object.keys(allowlist).length) break;
      attempts++;
      var failures = repairable.map(function(failure) {
        var permission = allowlist[_writebackRepairSlot(failure.field, failure.index)];
        return {
          field:failure.field,
          index:failure.index,
          code:failure.code,
          target:failure.target,
          reason:failure.reason,
          allowedIdentityFields:permission ? Object.keys(permission.fields) : [],
          item:failure.item || (Array.isArray(current[failure.field]) && Number.isInteger(failure.index) ? current[failure.field][failure.index] : current[failure.field])
        };
      });
      var prompt = '【AI 主写回定向修复】\n' +
        '只修正下列 retryable 失败槽位中列出的身份引用字段；不得修改动作、数量、方向、效果或任何已通过项目。\n' +
        '每个槽位最多返回一次 repair；必须 semanticUnchanged=true 且 narrativePatch 为空。无法保持业务语义时不要猜测，本回合将整体重新生成。\n' +
        '返回唯一 JSON：{"repairs":[{"field":"数组字段","index":0,"item":{完整修正项}}],"semanticUnchanged":true,"narrativePatch":""}\n' +
        '失败项：' + JSON.stringify(failures) + '\n' +
        '可用候选：' + JSON.stringify(_collectWritebackRepairCandidates()) + '\n' +
        '原叙事节选：' + String(current.shizhengji || current.narrative || '').slice(0, 1800);
      var rawRepair = await callAI(prompt, 2200, opts.signal, 'secondary', {
        id:(opts.id||'sc1')+':identity-normal', priority:'critical', timeoutMs:50000, maxRetries:0, temperature:0, signal:opts.signal, _turnRetriesResolved:true, _noSecFallback:true, totalResponseTimeoutMs:Number.isFinite(opts.deadlineAt)?Math.max(1,opts.deadlineAt-Date.now()):undefined
      });
      assertCurrent();
      var repair = _applyTargetedWritebackRepairs(current, _parseWritebackRepair(rawRepair), allowlist);
      if (!repair.ok) {
        lastRepairFailureCode = repair.code || 'repair-rejected';
        continue;
      }
      current = repair.output;
      validation = global.validateAIWriteBackBatch(current, { source:'endturn-writeback-repair-' + attempts });
    }
    // 逐条落账：修不好的坏条目单条剔掉（记账），其余照常进入写回；只有整批形状坏了才算预检失败。
    if (!validation.ok && opts.perItem === true) {
      var pruned = global.validateAIWriteBackBatch(current, { source:'endturn-writeback-prune', prune:true }).pruned;
      if (pruned && pruned.ok) {
        assertCurrent();
        return {
          ok:true,
          output:pruned.output,
          repairAttempts:attempts,
          dropped:pruned.dropped.map(function(failure) {
            return Object.assign({ attempts:attempts, reason:failure.reason || failure.code }, failure);
          })
        };
      }
    }
    if (!validation.ok) {
      var error = new Error('AI 主写回预检失败；本回合未修改世界状态，可重新生成本回合');
      error.code = 'ai-writeback-preflight-failed';
      error.writebackFailures = validation.failures.slice(0, 40).map(function(failure) {
        return Object.assign({ attempts:attempts, finalRollbackReason:'preflight-failed' }, failure);
      });
      error.repairAttempts = attempts;
      error.lastRepairFailureCode = lastRepairFailureCode;
      throw error;
    }
    assertCurrent();
    return { ok:true, output:validation.output, repairAttempts:attempts };
  }
  ns._validateAndRepairMainWriteback = _validateAndRepairMainWriteback;

  // 刀丁4·单个 record_conspiracy_event 处理出口(P-QAM 硬门+落库+下狱+regicide→adjudicatePlayerDeath)。
  //   reconcile 补录与 ConspiracyEngine 五级发动出口共用此 sink(抽公共函数两处调)。
  //   opts.fromEngine=true(引擎发动)→落 _fromEngine(与 tick 剪枝握手 R-5)·缺省(AI 补录)→落 _autoFromReconcile(旧行为等价)。
  ns._applyOneConspiracyEvent = function(e, opts) {
                if (!GM._conspiracies) GM._conspiracies = [];
                // P-QAM·政变/弑君得逞硬门：AI 凭空坐实"政变成功/弑君/宫变"前，确定性读皇权皇威——
                //   君威正盛(皇权或皇威≥阈值)时这类得逞不合理 → 降为"未遂(suppressed/coup_failed)"、主谋下狱、邸报留痕。
                //   不夺 AI 编情节自由(失败/败露的阴谋照常坐实)，只挡"凭空得逞"。阈值机制参数·owner 可调。
                var _action = e.action, _outcome = e.outcome || 'suppressed';
                var _isSuccess = (_outcome === 'succeeded') || _action === 'coup_succeeded' || _action === 'regicide' || _action === 'palace_coup';
                var _qamGated = false;
                if (_isSuccess) {
                  var _hq = (GM.huangquan && typeof GM.huangquan.index === 'number') ? GM.huangquan.index : 50;
                  var _hw = (GM.huangwei && typeof GM.huangwei.index === 'number') ? GM.huangwei.index : 50;
                  var _qdC = ({narrative:'narrative',standard:'standard',hardcore:'hardcore','简单':'narrative','普通':'standard','中等':'standard','困难':'hardcore','地狱':'hardcore'})[(typeof P!=='undefined'&&P.conf&&P.conf.difficulty)||'']||'standard';
                  var P_QAM_COUP_HQ = _qdC==='narrative'?45:(_qdC==='hardcore'?75:60), P_QAM_COUP_HW = P_QAM_COUP_HQ; // 皇权或皇威≥此驳回凭空政变·按难度:叙事45(稍强即拦护玩家)/标准60/硬核75(更易政变)
                  if (_hq >= P_QAM_COUP_HQ || _hw >= P_QAM_COUP_HW) {
                    _qamGated = true;
                    _action = 'coup_failed';
                    _outcome = 'suppressed';
                    if (typeof addEB === 'function') addEB('谋反', (e.instigator||'某人') + ' 谋' + ({coup_succeeded:'变',regicide:'弑君',palace_coup:'宫变'}[e.action]||'逆') + '，然皇权 ' + Math.round(_hq) + '·皇威 ' + Math.round(_hw) + ' 正盛，事败就擒（确定性护栏·未遂）');
                  }
                }
                // 先核被刺者再记史。同批前一案可能刚刚换了人，继位当回合不能把无名旧案默认算给新主。
                if (!_qamGated && _action === 'regicide' && _outcome === 'succeeded') {
                  var _sov = (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.getCharacter === 'function')
                    ? TM.Player.getCharacter(GM)
                    : (GM.chars || []).find(function(c) { return c && c.isPlayer === true; });
                  var _named = String(e.target == null ? '' : e.target).trim();
                  var _newSeat = GM._successionEvent && GM._successionEvent.turn === GM.turn;
                  if ((!_named && e.targetId == null && (_newSeat || (opts && opts.fromEngine))) ||
                      (_named && (!_sov || _named !== _sov.name)) ||
                      (e.targetId != null && (!_sov || _sov.id == null || String(e.targetId) !== String(_sov.id))) ||
                      (_named && e.targetId == null && (GM.chars || []).filter(function(c) { return c && c.name === _named; }).length !== 1)) {
                    return _stageSemanticFailure('conspiracy_events.regicide', _named || '(player)', 'regicide target does not match the current player');
                  }
                }
                GM._conspiracies.push({ turn: GM.turn||0, action: _action, instigator: e.instigator, target: e.target||'', outcome: _outcome, conspirators: e.conspirators||[], reason: e.reason||'', _autoFromReconcile: !(opts && opts.fromEngine), _fromEngine: !!(opts && opts.fromEngine), _qamGated: _qamGated || undefined });
                // 主谋通常应受惩·登记 NPC 状态（被门降级的得逞→按未遂同样下狱）
                var inst = (GM.chars||[]).find(function(c){return c && c.name === e.instigator;});
                if (inst && (_outcome === 'suppressed' || _action === 'plot_failed' || _action === 'coup_failed')) {
                  inst._imprisoned = true;
                  inst._conspiracyConvicted = true;
inst._imprisonedTurn = GM.turn||0;
                  inst._imprisonReason = '谋逆事发·下诏狱待勘';
                }
                // 鼎革R1c(2026-07-07)：弑君得逞不再只记史册(勘察D静默杀漏洞②——AI 判 regicide
                //   succeeded 此前只 push 一条史录·玩家角色照活照玩)。过 P-QAM 硬门的弑君是
                //   「玩家角色被杀」这一具体事件：标死+走 R1a 裁决器(有储君继统续玩/绝嗣终局)。
                //   palace_coup/coup_succeeded 得逞≠必弑君(废立/挟持)·归 R1d 废帝态·此处不越界。
                if (!_qamGated && _action === 'regicide' && _outcome === 'succeeded') {
                  var _pcName = _sov ? _sov.name : '';
                  if (!_sov) {
                    _stageSemanticFailure('conspiracy_events.regicide', _pcName || '(player)', 'player character not found');
                  } else if (_sov.alive !== false && !_sov.dead) {
                    var _regicideReason = '为' + (e.instigator || '逆党') + '所弑';
                    var _regicideRouteFailed = false;
                    try {
                      if (typeof global.applyOneDeath === 'function') global.applyOneDeath({ name:_sov.name, characterId:_sov.id, reason:_regicideReason });
                      else if (typeof global.applyCharacterDeaths === 'function') global.applyCharacterDeaths({ character_deaths:[{ name:_sov.name, characterId:_sov.id, reason:_regicideReason }] });
                      else { _regicideRouteFailed = true; _stageSemanticFailure('conspiracy_events.regicide', _sov.name, 'death pipeline unavailable'); }
                    } catch (_regicideE) {
                      _regicideRouteFailed = true;
                      _stageSemanticFailure('conspiracy_events.regicide', _sov.name, 'death pipeline exception: ' + ((_regicideE && _regicideE.message) || _regicideE));
                    }
                    if (!_regicideRouteFailed && _sov.alive !== false && !_sov.dead) _stageSemanticFailure('conspiracy_events.regicide', _sov.name, 'death pipeline did not apply');
                    if ((_sov.alive === false || _sov.dead) && typeof addEB === 'function') addEB('国变', (_sov.name || '天子') + '为' + (e.instigator || '逆党') + '所弑·大行崩逝，天下震动', { credibility: 'high' });
                  }
                }
                if (!GM.turnChanges) GM.turnChanges = {};
                if (!GM.turnChanges.variables) GM.turnChanges.variables = [];
                GM.turnChanges.variables.push({ path: '_conspiracies', label: '谋反·' + e.instigator + '·' + _action + '/' + _outcome, delta: 1, reason: e.reason || '一致性补录' });
  };

  // ── AP-1（自 origin writeBack sc1 写回主体逐字节迁出·if(p1) 由 dispatcher 保留·此处 recompute p1）──
  ns.stages._applyCore_reconcile = async function(ctx, officePlan) {
    var checkMain = TM.Endturn.Validity && TM.Endturn.Validity.assertMainOwner;
    var p1 = ctx.results.sc1 || null;
    if (global.TM && TM.AIResultContract) TM.AIResultContract.normalizeOutput(p1);
        // 主写回逐条落账：坏条目单条剔掉记账，其余照常落地，不再一条坏就整批撤回。
        var _strictPreflight = await _validateAndRepairMainWriteback(p1, { source:'endturn-full-p1', id:'sc1', deadlineAt:ctx.meta&&ctx.meta.sc1RecoveryDeadline, signal:ctx.signal || ctx.meta && ctx.meta.signal, perItem:true });
        if (checkMain) checkMain(ctx);
        p1 = _strictPreflight.output;
        if (officePlan) officePlan.protect(p1, _stageSemanticFailure);
        ctx.results.sc1 = p1;
        // char_updates 的 alive/dead 先在原始 p1 上规范化：后续既有 applyCharacterDeaths(p1)
        // 负责唯一死亡 sink；同时把敏感键从共享 char_update 对象移除，防通用 merge 裸写。
        var _deathNorm1 = { added: [], failed: [], normalized: 0 };
        try { if (p1 && typeof global.normalizeAIWriteBackDeaths === 'function') _deathNorm1 = global.normalizeAIWriteBackDeaths(p1, { source: 'endturn-full-p1', deferDeaths: true }) || _deathNorm1; } catch(_dnE) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_dnE, 'endturn] normalizeAIWriteBackDeaths') : console.warn('[endturn] normalizeAIWriteBackDeaths:', _dnE); }
        // 方案融入：AI 产出的通用变化/任免/机构/区划/事件/NPC行动/关系 → 统一应用
        try {
          if (typeof applyAITurnChanges !== 'function') { var missing = new Error('主写回应用器未加载'); missing.code = 'writeback-applier-unavailable'; throw missing; }
          if (typeof applyAITurnChanges === 'function') {
            var _mainWritebackBatch1 = {
              _strictValidation: true,
              _commitMode: 'per-item',
              narrative: '', // 正文不进落账器：里头照字眼核对、补录的那一套没有材料就不跑，账只认下面这些结构化字段
              changes: Array.isArray(p1.changes) ? p1.changes : [],
              appointments: Array.isArray(p1.appointments) ? p1.appointments : [],
              institutions: Array.isArray(p1.institutions) ? p1.institutions : [],
              regions: Array.isArray(p1.regions) ? p1.regions : [],
              events: Array.isArray(p1.events) ? p1.events : [],
              npc_actions: Array.isArray(p1.npc_actions) ? p1.npc_actions : [],
              relations: Array.isArray(p1.relations) ? p1.relations : [],
              // 关键补传：AI 返回的财政/人事/势力/党派调整要透传给 applier
              fiscal_adjustments: Array.isArray(p1.fiscal_adjustments) ? p1.fiscal_adjustments : [],
              currency_adjustments: Array.isArray(p1.currency_adjustments) ? p1.currency_adjustments : [],
              population_adjustments: Array.isArray(p1.population_adjustments) ? p1.population_adjustments : [],
              central_local_actions: Array.isArray(p1.central_local_actions) ? p1.central_local_actions : [],
              environment_actions: Array.isArray(p1.environment_actions) ? p1.environment_actions : [],
              institution_changes: Array.isArray(p1.institution_changes) ? p1.institution_changes : [],
              char_updates: Array.isArray(p1.char_updates) ? p1.char_updates : [],
              office_assignments: Array.isArray(p1.office_assignments) ? p1.office_assignments : [],
              // 刀9·随主叙事同传结构化死亡名单给校验器(令结构化死者进 handled·免主链把正经死亡错记无源+吐垃圾弱提示)。
              //   Codex 二审对照实测确认走标准键安全：normalizeAIWriteBackDeaths 只路由 char_updates 合成死亡·不 apply 显式 character_deaths→
              //   本 applyAITurnChanges 死亡 sink=0(不落库)·仅 _processDeathEpitaphs 消费一次生成墓志铭(墓志铭=1)·避免 advisory 影子键漏掉墓志铭消费者；
              //   真死亡仍唯一由稍后 tm-endturn-apply.js:997 的 applyCharacterDeaths(p1) 落库(sink=1·已死幂等闸防双墓志铭)。
              character_deaths: Array.isArray(p1.character_deaths) ? p1.character_deaths : [],
              faction_updates: Array.isArray(p1.faction_updates) ? p1.faction_updates : [],
              party_updates: Array.isArray(p1.party_updates) ? p1.party_updates : [],
              // v2 结构化扩展字段必须跟主 p1 同回合抵达 applier；此前 prompt 宣告但 dispatcher 遗漏，形成静默黑洞。
              tax_reforms: Array.isArray(p1.tax_reforms) ? p1.tax_reforms : (Array.isArray(p1.taxReforms) ? p1.taxReforms : []),
              class_updates: Array.isArray(p1.class_updates) ? p1.class_updates : [],
              region_updates: Array.isArray(p1.region_updates) ? p1.region_updates : [],
              project_updates: Array.isArray(p1.project_updates) ? p1.project_updates : [],
              construction_receipts: ((ctx.apply && ctx.apply.buildingReceipts) || []).map(function(r) { return r && r.receipt; }).filter(Boolean), // 旧独立 stage 调用可无 apply；仅真实领域回执，不读取 AI 自填回执。
              anyPathChanges: Array.isArray(p1.anyPathChanges) ? p1.anyPathChanges : [],
              // 采买军备：提示词让玩家下诏市买、外购时写，应用器有现成的一段（按市价扣国库银、国库不继就减采）；
              //   这份清单原先漏了它，AI 写的采买从没落过账
              armory_procurement: Array.isArray(p1.armory_procurement) ? p1.armory_procurement : [],
              // 改换门庭：提示词让人物因当回合事由改投他势力时写，应用器有现成的一段（缘由里没事由、也无诏令朝议来源的不落）；
              //   这份清单原先漏了它，只剩叙事扫描按动词补漏的那条路
              allegiance_changes: Array.isArray(p1.allegiance_changes) ? p1.allegiance_changes : [],
              // 改革力度：玩家本回合下了财政改革，提示词让 AI 按情境给力度；应用器照改革清单拨开关时，给了用 AI 的（夹护栏），没给走粗保底。
              //   这份清单原先漏了它，改革照落，力度永远是粗保底
              reform_effects: Array.isArray(p1.reform_effects) ? p1.reform_effects : [],
              // 地方官自办：提示词让 AI 写地方官按本地财力自己办的事（赈灾、修水利、兴学……贪墨挪用进主官私产），
              //   应用器有现成的一段（记地方开支、扣地方公库、赈灾调粮）；这份清单原先漏了它
              localActions: Array.isArray(p1.localActions) ? p1.localActions : [],
              // 兜底：AI 常只写 personnel_changes (展示用) 而不写 office_assignments — applier 里做备胎消费
              personnel_changes: Array.isArray(p1.personnel_changes) ? p1.personnel_changes : [],
              // 问天 directive 合规回报
              directive_compliance: Array.isArray(p1.directive_compliance) ? p1.directive_compliance : [],
              regent_decisions: Array.isArray(p1.regent_decisions) ? p1.regent_decisions : []
            };
            // 主推演报的仗：提示词要它出 battleResult、应用器也有结算它的一段（军胜皇威 P-5TK 也在那里），
            //   这份清单原先漏了它，主推演报的仗从没落过账；预检没认出的（势力对不上）已在上面单条剔掉记账
            if (p1.battleResult && typeof p1.battleResult === 'object' && !Array.isArray(p1.battleResult)) _mainWritebackBatch1.battleResult = p1.battleResult;
            var _applyRes1 = applyAITurnChanges(_mainWritebackBatch1);
            if (_applyRes1 && _strictPreflight.dropped && _strictPreflight.dropped.length) {
              _applyRes1.applied = _applyRes1.applied || {};
              _applyRes1.applied.failed = _strictPreflight.dropped.concat(Array.isArray(_applyRes1.applied.failed) ? _applyRes1.applied.failed : []);
              if (_applyRes1.ok === true) _applyRes1.partial = true;
            }
            if (_deathNorm1.failed && _deathNorm1.failed.length) {
              _applyRes1.applied = _applyRes1.applied || {};
              _applyRes1.applied.failed = Array.isArray(_applyRes1.applied.failed) ? _applyRes1.applied.failed : [];
              Array.prototype.push.apply(_applyRes1.applied.failed, _deathNorm1.failed);
            }
            if (GM._needsReconcile) GM._needsReconcile = null; // 装配块按字眼数出来的「要不要补录」，没有人办，不留在存档里
            _surfaceUnappliedChanges(_applyRes1, 'sc1主应用');  // 【落地核对】接住失败清单·让静默 #1 可见
            // 逐条落账后，没落地的条目已在上面记账；只有整批被拒（世界形状写坏、条目之外出错）才中止写回。
            if (!_applyRes1 || _applyRes1.ok !== true) {
              // 把失败条目的 reason/target 摘要塞进 Error.message，避免玩家只看到
              // 一句「AI 主写回未能原子提交」却猜不到是哪几条、为啥失败。
              var _failed1 = (_applyRes1 && _applyRes1.applied && Array.isArray(_applyRes1.applied.failed)) ? _applyRes1.applied.failed : [];
              var _reasons1 = {};
              _failed1.forEach(function(f){ var r=(f && f.reason) || 'unknown'; _reasons1[r]=(_reasons1[r]||0)+1; });
              var _sum1 = Object.keys(_reasons1).map(function(r){ return r + '×' + _reasons1[r]; }).join('·');
              var _sample1 = _failed1.slice(0, 3).map(function(f){
                return '[' + ((f && f.kind) || (f && f.field) || (f && f.validator) || '?') + ':' + ((f && f.target) || (f && f.ref) || (f && f.details && f.details[0] && f.details[0].keyword) || '?') + '] ' + ((f && f.reason) || '');
              }).join(' | ');
              var failedWriteback = new Error('AI 主写回未能原子提交(' + _failed1.length + ' 条' + (_sum1 ? '·' + _sum1 : '') + (_sample1 ? '·样本: ' + _sample1 : '') + ')');
               failedWriteback.code = 'ai-writeback-atomic-failed'; failedWriteback.mainWriteback = true;
               failedWriteback.writebackFailures = _failed1.slice(); throw failedWriteback;
            }
          }
        } catch(_applyErr) {
          (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_applyErr, 'endturn] applyAITurnChanges:') : console.warn('[endturn] applyAITurnChanges:', _applyErr);
          throw _applyErr;
        }

        // 【落地核对·Slice3·2026-06】province_changes 是无 handler 的冗余自由字段(省级意图应走 population_adjustments/central_local_actions/localActions/fiscal 等有 handler 字段)·原本被收集喂下回合却从不 mutate state→纯静默落空。此处显式 surface·让真机从 GM._unappliedChanges 看到 AI 实际往里塞什么·据此再决定补 handler 还是删 schema(不盲改)。
        try {
          if (p1 && Array.isArray(p1.province_changes) && p1.province_changes.length && typeof GM !== 'undefined' && GM) {
            if (!Array.isArray(GM._unappliedChanges)) GM._unappliedChanges = [];
            GM._unappliedChanges.push({ turn: GM.turn || 0, source: 'province_changes', count: p1.province_changes.length, sample: p1.province_changes.slice(0, 3), reason: 'province_changes 无 apply handler(省级变化请走 population_adjustments/central_local_actions)' });
            if (GM._unappliedChanges.length > 80) GM._unappliedChanges = GM._unappliedChanges.slice(-80);
            try { console.warn('[落地核对·province_changes] ' + p1.province_changes.length + ' 项省级变化无 handler·未落地·样本:', p1.province_changes.slice(0, 3)); } catch (_) {}
            if (typeof addEB === 'function') { try { addEB('⚠落地核对', 'province_changes·' + p1.province_changes.length + ' 项省级变化无 handler 未落地·详见 GM._unappliedChanges'); } catch (_) {} }
          }
        } catch (_pcSurfaceE) {}

        // ═══════════════════════════════════════════════════════════════════
        // 辅臣拟议·AI 生成 (Stage 2·2026-06-02)·御前待批奏疏的辅臣处理建议
        //   decoupled secondary 调用 (同 reconcile 范式)·失败不影响主流程·写 m._fuchenNiyi (UI 御览批红右栏读)
        //   跨朝代中立：提示词禁后世专名(内阁/票拟)·以「辅臣/近臣」通称·辅臣带立场私心
        // ═══════════════════════════════════════════════════════════════════
        try {
          if (GM && Array.isArray(GM.memorials) && typeof callAI === 'function') {
            var _niyiPend = GM.memorials.filter(function(m){ return m && !m._fuchenNiyi && (m.status === 'pending' || m.status === 'pending_review'); }).slice(0, 8);
            if (_niyiPend.length) {
              var _niyiList = _niyiPend.map(function(m, i){ return (i + 1) + '. 【' + (m.type || '奏疏') + (m.subtype ? '·' + m.subtype : '') + '】' + (m.from || '臣工') + '：' + String(m.title || '').slice(0, 40) + '　—　' + String(m.text || m.content || '').slice(0, 90); }).join('\n');
              var _niyiPrompt = '【辅臣拟议】\n你扮演当朝中枢辅臣（佐理机务的首席文臣·按本朝制度而定·勿用后世专名如内阁/票拟）。下列奏疏已呈御前·请为每封拟一句简短处理建议（依议/驳之/缓议/会官详议/下有司核议/留中再观）·并略陈一句理由。\n要带你自己的立场与分寸（循资守成或锐意任事·护党或秉公·畏事或敢任）·按辅臣本色·不必全然中正。\n密折/警报系直达御前不付外廷者·以「近臣」口吻拟·余以「辅臣」口吻。\n\n奏疏清单：\n' + _niyiList + '\n\n只输出 JSON 数组·每项 {"i":序号,"niyi":"拟议正文(建议+一句理由·40字内)"}·勿输出其他文字。';
              var _niyiRaw = await callAI(_niyiPrompt, 900, undefined, 'secondary', { priority: 'low', timeoutMs: 45000, maxRetries: 1 });
              if (checkMain) checkMain(ctx);
              if (_niyiRaw) {
                var _niyiArr = null;
                try { var _np = (typeof robustParseJSON === 'function') ? robustParseJSON(String(_niyiRaw)) : JSON.parse(String(_niyiRaw)); if (Array.isArray(_np)) _niyiArr = _np; } catch(_nje) {}
                if (Array.isArray(_niyiArr)) {
                  _niyiArr.forEach(function(o){ if (!o || o.niyi == null) return; var _ix = Number(o.i) - 1; if (_ix >= 0 && _ix < _niyiPend.length) _niyiPend[_ix]._fuchenNiyi = String(o.niyi).slice(0, 120); });
                }
              }
            }
          }
        } catch (_niyiErr) { /* 辅臣拟议失败不影响主流程 */ }
        if (checkMain) checkMain(ctx);

        // 奏疏代拟正文·AI 生成(照辅臣拟议范式·decoupled secondary·失败不影响主流程·保确定性中文兜底·2026-06-13)
        //   有司具题的程式化奏疏(民情积压等·_needsAiBody)以上奏大臣口吻代拟正经正文·AI失败/空/夹英文则保 _pressureReasonCN 中文兜底
        try {
          if (GM && Array.isArray(GM.memorials) && typeof callAI === 'function') {
            var _NL10 = String.fromCharCode(10);
            var _zsDraft = GM.memorials.filter(function(m){ return m && m._needsAiBody && !m._aiBodyDone && (m.status === 'pending' || m.status === 'pending_review'); }).slice(0, 6);
            if (_zsDraft.length) {
              var _zsList = _zsDraft.map(function(m, i){ var c = m._minxinPressureCandidate || {}; return (i + 1) + '. 上奏者【' + (m.from || '有司') + '】·' + (c.regionName || '') + '·' + (c.className || '') + '民心实情' + Math.round(c['true'] || 0) + (c.perceived != null ? '，朝堂观感' + Math.round(c.perceived) : '') + '·缘由：' + String(m.text || m.content || '').replace(/\s+/g, ' ').slice(0, 70); }).join(_NL10);
              var _zsPrompt = '【奏疏代拟】' + _NL10 + '下列地方民情积压已由有司具题待呈御前。请以各自上奏者(大臣)的口吻·按本朝制度(勿用内阁/票拟等后世专名)·为每封代拟一道正经奏疏正文：陈情(实情与缘由)→略陈成因隐患→提出处置建议(安抚/赈济/蠲免/查劾/付廷议等)·150-240字·纯中文文言奏疏体·不夹英文字段名。' + _NL10 + _NL10 + '奏疏清单：' + _NL10 + _zsList + _NL10 + _NL10 + '只输出 JSON 数组·每项 {"i":序号,"body":"奏疏正文"}·勿输出其他文字。';
              var _zsRaw = await callAI(_zsPrompt, 2400, undefined, 'secondary', { priority: 'low', timeoutMs: 50000, maxRetries: 1 });
              if (checkMain) checkMain(ctx);
              if (_zsRaw) {
                var _zsArr = null;
                try { var _zp = (typeof robustParseJSON === 'function') ? robustParseJSON(String(_zsRaw)) : JSON.parse(String(_zsRaw)); if (Array.isArray(_zp)) _zsArr = _zp; } catch (_zje) {}
                if (Array.isArray(_zsArr)) {
                  _zsArr.forEach(function(o){ if (!o || o.body == null) return; var _ix = Number(o.i) - 1; if (_ix < 0 || _ix >= _zsDraft.length) return; var _b = String(o.body).trim(); if (_b.length >= 20 && !/[a-zA-Z]{4,}/.test(_b)) { _zsDraft[_ix].content = _b; _zsDraft[_ix].text = _b; _zsDraft[_ix]._aiBodyDone = true; } });
                }
              }
            }
          }
        } catch (_zsErr) { /* 奏疏代拟失败不影响主流程·保确定性中文兜底 */ }
        if (checkMain) checkMain(ctx);

        // 空体奏疏兜底:sc1主推演等吐了空 content 的奏疏(图2「暂无正文」根治)→给确定性中文兜底体·绝不显「暂无正文」(2026-06-13)
        try {
          if (GM && Array.isArray(GM.memorials)) {
            GM.memorials.forEach(function (m) {
              if (!m || m._emptyFallbackDone) return;
              if (String(m.text || m.content || '').trim()) return;
              var _ttl = String(m.title || m.topic || '').trim();
              if (!_ttl && !m.from && !m.type) return;
              var _from = String(m.from || '有司').trim() || '有司';
              var _fb = _ttl ? ('臣' + _from + '谨奏，为' + _ttl + '事：事由如题，谨具题上闻，所陈缘由轻重，伏乞圣鉴裁夺。') : ('臣' + _from + '谨奏：具题在案，容臣面陈缘由，伏乞圣鉴。');
              m.content = _fb; m.text = _fb; m._emptyFallbackDone = true;
            });
          }
        } catch (_efbErr) { /* 空体兜底失败不影响主流程 */ }

  };

  // ── AP-6（自 origin writeBack 尾部逐字节迁出·幻觉防火墙后验+记忆入账+record 组装+return ctx）──
  //   writeBack 局部变量经状态包 _st 传入·顶部解构回同名 var 保业务体逐字节一致。
  ns.stages.refreshNarrative = function(ctx,p1) {
    ['shizhengji','zhengwen'].forEach(function(k){if(p1[k])ctx.record[k]=p1[k];});
    ctx.record.shiluText=p1.shilu_text||ctx.record.shiluText;
    ctx.record.szjTitle=p1.szj_title||ctx.record.szjTitle;
    ctx.record.szjSummary=p1.szj_summary||ctx.record.szjSummary;
    var latest=(GM._recentNarrative||[]).find(function(r){return r.turn===GM.turn;});
    if(latest){latest.shizhengji=String(ctx.record.shizhengji||'').slice(0,2600);latest.shilu=String(ctx.record.shiluText||'').slice(0,1300);latest.summary=String(ctx.record.szjSummary||'').slice(0,200);}
  };

  ns.stages._applyPostValidateAssemble = function(ctx, _st) {
    var p1 = _st.p1;
    var shizhengji = _st.shizhengji, zhengwen = _st.zhengwen, playerStatus = _st.playerStatus, playerInner = _st.playerInner, turnSummary = _st.turnSummary, shiluText = _st.shiluText, szjTitle = _st.szjTitle, szjSummary = _st.szjSummary, personnelChanges = _st.personnelChanges, hourenXishuo = _st.hourenXishuo;
    var _applied = _st._applied;
    var _applyStart = _st._applyStart;
      // 主链的 faction_succession consumer 还承担稳定度/史事副作用；在其执行后统一经
      // Narrative 语义 sink 补齐 leader/leaderName/ruler/leadership.ruler/leaderInfo.name 镜像。
      // 前置 preflight 已将 faction/newLeader 收紧为当前活跃势力与存活人物的精确对象。
      if (p1 && Array.isArray(p1.faction_succession) && global.TM && global.TM.AIChange && global.TM.AIChange.Narrative && typeof global.TM.AIChange.Narrative.setFactionLeader === 'function') {
        p1.faction_succession.forEach(function(sc) {
          if (!sc || !(sc.factionId || sc.faction) || !(sc.newLeaderId || sc.newLeader)) return;
          var factionRef=String(sc.factionId || sc.faction).trim();
          var fac=(GM.facs || []).find(function(f) {
            return f && f.id != null && String(f.id).trim()===factionRef;
          });
          if (!fac && !sc.factionId) {
            var matches=(GM.facs || []).filter(function(f) { return f && f.name===sc.faction; });
            if (matches.length===1) fac=matches[0];
          }
          if (fac) global.TM.AIChange.Narrative.setFactionLeader(fac, sc.newLeaderId || sc.newLeader, GM, '势力继统');
        });
      }
      // 1.4: 幻觉防火墙——后验校验（检查AI返回的人名/地名是否在白名单内）
      if (p1 && p1.npc_actions) {
        var _aliveSet = {};
        (GM.chars || []).forEach(function(c) { if (c.alive !== false) _aliveSet[c.name] = true; });
        p1.npc_actions.forEach(function(act) {
          if (act._hallucinated) return;
          if (global.TM && global.TM.OfficeHolderState && (act.characterId != null || act.actorId != null)) {
            var stableActor = global.TM.OfficeHolderState.identity(GM, act.characterId != null ? act.characterId : act.actorId, '').char;
            if (!stableActor || stableActor.alive === false || stableActor.dead) { act._hallucinated = true; return; }
            act.name = stableActor.name; return;
          }
          if (act.name && !_aliveSet[act.name]) {
            // 尝试模糊匹配
            var _fuzzy = (typeof _fuzzyFindChar === 'function') ? _fuzzyFindChar(act.name) : null;
            if (_fuzzy) {
              DebugLog.log('ai', '[幻觉修正] NPC名' + act.name + '→' + _fuzzy.name);
              act.name = _fuzzy.name;
            } else {
              DebugLog.warn('ai', '[幻觉检测] AI生成了不存在的NPC: ' + act.name);
              act._hallucinated = true;
            }
          }
        });
        // 过滤掉无法修正的幻觉NPC行动
        p1.npc_actions = p1.npc_actions.filter(function(a) { return !a._hallucinated; });
      }

      if (p1 && global.TM && global.TM.MemoryTurnInference && typeof global.TM.MemoryTurnInference.enqueuePostTurnCandidates === 'function') {
        ctx.meta.memoryWriteback = global.TM.MemoryTurnInference.enqueuePostTurnCandidates(GM, p1, { sourceId: 'SC1', forceDraft: true, autoAcceptTrusted: true });
      }

      if (p1 && global.TM && global.TM.MemoryTurnArchive && typeof global.TM.MemoryTurnArchive.archiveTurn === 'function') {
        ctx.meta.memoryArchive = global.TM.MemoryTurnArchive.archiveTurn(GM, p1, { sourceId: 'SC1', sourceType: 'aiTurnResult' });
      }
      if (ctx.meta.memoryArchive && ctx.meta.memoryArchive.archived && global.TM && global.TM.MemoryTurnRollup && typeof global.TM.MemoryTurnRollup.rebuildFromArchive === 'function') {
        ctx.meta.memoryRollup = global.TM.MemoryTurnRollup.rebuildFromArchive(GM, { turn: GM && GM.turn });
      }

    if (global.TM && TM.AIResultContract) TM.AIResultContract.normalizeRecord(_st);
    ctx.results.sc1 = p1;
    ctx.record.shizhengji = shizhengji || "";
    ctx.record.zhengwen = zhengwen || "";
    ctx.record.playerStatus = playerStatus || "";
    ctx.record.playerInner = playerInner || "";
    ctx.record.turnSummary = turnSummary || "";
    ctx.record.shiluText = shiluText || "";
    ctx.record.szjTitle = szjTitle || "";
    ctx.record.szjSummary = szjSummary || "";
    ctx.record.personnelChanges = Array.isArray(personnelChanges) ? personnelChanges : [];
    ctx.record.hourenXishuo = hourenXishuo || "";
    if (global.TM && TM.AIResultContract) TM.AIResultContract.normalizeRecord(ctx.record);
    // ★存近回合时政记/实录原文·供下一回合推演承接(治"叙事与推演断裂":旧仅 chronicleAfterwords 存 2 句/200 字·丢尽情节线/未决伏笔·
    //   AI 每回合几乎接不上上回合真实叙事)·环形缓冲留最近 2 回合·限长(注入侧再按上下文预算截断)·随存档序列化。
    try {
      var _szjFull = String(shizhengji || ''), _shiluFull = String(shiluText || '');
      if ((_szjFull + _shiluFull).replace(/\s/g, '').length >= 20) {
        if (!Array.isArray(GM._recentNarrative)) GM._recentNarrative = [];
        // 压缩摘要:AI 的 szjSummary 优先·否则确定性提取(首句…末句)·供超窗后折入长线综述
        var _szjSum = String(szjSummary || '').trim();
        if (!_szjSum) {
          var _ss = _szjFull.split(/[。！？\n]/).map(function(x){ return x.trim(); }).filter(function(x){ return x.length >= 4; });
          if (_ss.length) _szjSum = _ss[0] + (_ss.length > 1 ? '…' + _ss[_ss.length - 1] : '');
        }
        GM._recentNarrative.push({ turn: GM.turn, shizhengji: _szjFull.slice(0, 2600), shilu: _shiluFull.slice(0, 1300), summary: _szjSum.slice(0, 200) });
        // 超出 6 回合原文窗口→最老回合折入"长线叙事综述"(压缩·每回合更新·封顶 15 回合梗概)
        if (!Array.isArray(GM._narrativeDigest)) GM._narrativeDigest = [];
        while (GM._recentNarrative.length > 6) {
          var _evNarr = GM._recentNarrative.shift();
          if (_evNarr && _evNarr.summary) GM._narrativeDigest.push({ turn: _evNarr.turn, summary: _evNarr.summary });
        }
        if (GM._narrativeDigest.length > 15) GM._narrativeDigest = GM._narrativeDigest.slice(-15);
      }
    } catch (_rnStoreE) {}
    _applied.chars = _applied.chars || {
      char_updates: p1 && Array.isArray(p1.char_updates) ? p1.char_updates.length : 0,
      character_deaths: p1 && Array.isArray(p1.character_deaths) ? p1.character_deaths.length : 0
    };
    _applied.factions = _applied.factions || {
      faction_changes: p1 && Array.isArray(p1.faction_changes) ? p1.faction_changes.length : 0,
      faction_events: p1 && Array.isArray(p1.faction_events) ? p1.faction_events.length : 0,
      faction_relation_changes: p1 && Array.isArray(p1.faction_relation_changes) ? p1.faction_relation_changes.length : 0,
      faction_ai_outcomes: p1 && Array.isArray(p1.faction_ai_outcomes) ? p1.faction_ai_outcomes.length : 0
    };
    _applied.offices = _applied.offices || {
      office_assignments: p1 && Array.isArray(p1.office_assignments) ? p1.office_assignments.length : 0,
      office_changes: p1 && Array.isArray(p1.office_changes) ? p1.office_changes.length : 0,
      office_aggregate: p1 && Array.isArray(p1.office_aggregate) ? p1.office_aggregate.length : 0
    };
    _applied.fiscal = _applied.fiscal || { fiscal_adjustments: p1 && Array.isArray(p1.fiscal_adjustments) ? p1.fiscal_adjustments.length : 0 };
    _applied.admin = _applied.admin || { admin_changes: p1 && Array.isArray(p1.admin_changes) ? p1.admin_changes.length : 0 };
    _applied.events = _applied.events || { events: p1 && Array.isArray(p1.events) ? p1.events.length : 0 };
    _applied.harem = _applied.harem || { harem_events: p1 && Array.isArray(p1.harem_events) ? p1.harem_events.length : 0 };
    ctx.meta.timing.apply = Date.now() - _applyStart;
    return ctx;
  };

})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
