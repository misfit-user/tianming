// @ts-check
/// <reference path="types.d.ts" />
/* ============================================================
 * tm-ai-output-validator.js — AI 推演输出校验器
 *
 * 目的：在 AI 返回 p1 JSON 后，检查字段形状与废弃字段使用。
 *       非阻断——只打 console.warn 并记录到 window.TM._lastValidation。
 *       不修改任何业务逻辑，仅提供可观测性。
 *
 * 调用：extractJSON 得到 p1 之后，TM.validateAIOutput(p1, 'subcall1')
 * 关闭：window.TM_VALIDATOR_OFF = true
 * ============================================================ */
(function(){
  'use strict';
  if (typeof window === 'undefined') return;
  window.TM = window.TM || {};

  // 优先从 TM_AI_SCHEMA 读取字段列表（单一真源），fallback 用内置副本
  function _loadFromSchema(mode) {
    if (!window.TM_AI_SCHEMA) return null;
    try {
      return {
        KNOWN: TM_AI_SCHEMA.toKnownFields(mode),
        DEPRECATED: TM_AI_SCHEMA.toDeprecatedFields(),
        REQUIRED: TM_AI_SCHEMA.toRequiredSubfields()
      };
    } catch(e) { console.warn('[ai-validator] schema load failed, use fallback', e); return null; }
  }

  // ─── 内置 fallback（Schema 未加载时兜底） ───
  var KNOWN_FIELDS_FALLBACK = {
    // 叙事类
    narrative: 'string', shilu_text: 'string', shizhengji: 'string',
    event: 'object',
    // 数值 delta
    era_state_delta: 'object', global_state_delta: 'object',
    // 数组字段
    character_deaths: 'array',
    char_updates: 'array', relations: 'array',
    faction_changes: 'array', faction_events: 'array', faction_relation_changes: 'array', faction_relation_shift: 'array', faction_updates: 'array',
    dialogue_commitment_feedback: 'array',
    party_changes: 'array', party_updates: 'array', party_relation_changes: 'array',
    class_changes: 'array', class_updates: 'array',
    class_alert_responses: 'array',
    regent_decisions: 'array',
    reissue_topics: 'array',
    army_changes: 'array', battleResult: 'object', item_changes: 'array',
    office_changes: 'array', office_assignments: 'array', office_spawn: 'array',
    personnel_changes: 'array',
    gongming_grants: 'array',
    merit_changes: 'array',
    vassal_changes: 'array', title_changes: 'array', building_changes: 'array', building_decisions: 'array',
    region_status_changes: 'array',
    admin_changes: 'array', admin_division_updates: 'array',
    harem_events: 'array', tech_civic_unlocks: 'array', policy_changes: 'array',
    scheme_actions: 'array', timeline_triggers: 'array',
    current_issues_update: 'array',
    character_memory_updates: 'array',
    long_term_memory_updates: 'array',
    // 生灭周期
    party_create: 'array', party_splinter: 'array', party_merge: 'array', party_dissolve: 'array',
    faction_create: 'array', faction_succession: 'array', faction_dissolve: 'array',
    class_emerge: 'array', class_revolt: 'array', class_dissolve: 'array',
    captive_release: 'array',
    // 行动类
    npc_actions: 'array', npc_interactions: 'array',
    npc_letters: 'array', npc_correspondence: 'array', cultural_works: 'array',
    directive_compliance: 'array',
    fiscal_adjustments: 'array', tax_reforms: 'array', region_updates: 'array', project_updates: 'array',
    currency_adjustments: 'array', population_adjustments: 'array',
    central_local_actions: 'array', environment_actions: 'array', institution_changes: 'array', reform_effects: 'array',
    edict_feedback: 'array', edict_lifecycle_update: 'array',
    route_disruptions: 'array', foreshadowing: 'array', map_changes: 'object',
    faction_interactions_advanced: 'array', npc_schemes: 'array',
    hidden_moves: 'array', fengwen_snippets: 'array', call_court_works: 'array',
    anyPathChanges: 'array', events: 'array', changes: 'array',
    appointments: 'array', institutions: 'array', regions: 'array', localActions: 'array',
    // ── 2026-09-18 补全·玩家实测 AI 经常输出但 schema 没认的字段 ──
    // 这些都是 AI 在 sc1/sc1b/sc1c 主提示中被告知可以输出的字段·schema 漏认会被误判幻觉警告刷屏
    turn_summary: 'string',           // 回合总结（SC1 常用）
    shizhengji_basis: 'string',       // 时政记参考依据
    resource_changes: 'object',        // 资源调整·走 fiscal/population 类通道
    faction_ai_outcomes: 'array',     // 势力 AI 推演结果（sc1c 主产）
    // ── 2026-09-18 补全·SC1 主提示史记字段（prompt 已引导·schema 漏认会误判幻觉）──
    player_status: 'string',          // 玩家角色政治/生存状态（截图实测被误报 unknown）
    player_inner: 'string',           // 玩家角色内心独白
    szj_title: 'string',              // 时政记副标题（sc1d 主产）
    szj_summary: 'string',            // 时政记一句话总结（sc1d 主产）
    zhengwen: 'string',               // 政文/史臣曰（sc1d 可选）
    houren_xishuo: 'string',          // 后人戏说（sc2 可选）
    basis_refs: 'array',              // sc1d 依据列表（只读追溯）
    // 其他
    relation_changes: 'object', affinity_changes: 'array', goal_updates: 'array',
    office_aggregate: 'array', party_agenda_shift: 'array', revolt_precursor: 'array',
    revolt_suppress: 'array', revolt_amnesty: 'array', commitment_update: 'array',
    revolt_transform: 'array', autonomy_changes: 'array', palace_changes: 'array',
    edict_relations: 'array', economic_advice: 'string',
    geoData: 'object', memorials: 'array', letters: 'array',
    bigyear: 'object', bigYearEvent: 'object'
  };

  // ─── 已废弃字段（fallback） ───
  var DEPRECATED_FIELDS_FALLBACK = {
    office_dismissals: 'office_assignments（action 填 dismiss）'
  };

  // ─── 关键子字段必填检查（fallback） ───
  var REQUIRED_SUBFIELDS_FALLBACK = {
    character_deaths: ['name'],
    office_changes: ['action'],
    admin_division_updates: ['action'],
    harem_events: ['type'],
    current_issues_update: ['action'],
    character_memory_updates: ['actor', 'memory', 'confidence', 'source_refs'],
    long_term_memory_updates: ['kind', 'memory', 'confidence', 'source_refs'],
    party_changes: ['name'],
    party_relation_changes: ['party', 'target'],
    class_changes: ['name'],
    class_alert_responses: ['alertId', 'action'],
    regent_decisions: ['action', 'reason'],
    reissue_topics: ['topic', 'reason'],
    faction_changes: ['name'],
    battleResult: ['winnerFactionId', 'loserFactionId']
  };

  // ─── 实际使用的 map（每次 validate 时解析，保证 schema 热更生效） ───
  function getMaps(mode) {
    var fromSchema = _loadFromSchema(mode);
    if (fromSchema) {
      return { KNOWN: fromSchema.KNOWN, DEPRECATED: fromSchema.DEPRECATED, REQUIRED: fromSchema.REQUIRED };
    }
    return { KNOWN: KNOWN_FIELDS_FALLBACK, DEPRECATED: DEPRECATED_FIELDS_FALLBACK, REQUIRED: REQUIRED_SUBFIELDS_FALLBACK };
  }

  function _typeOf(v) {
    if (v === null || v === undefined) return 'null';
    if (Array.isArray(v)) return 'array';
    return typeof v;
  }

  function usableRef(v) {
    return typeof v === 'string' ? v.trim().length > 0 : Number.isSafeInteger(v);
  }

  function validate(output, tag, mode) {
    tag = tag || 'unknown';
    mode = mode || 'turn-full';
    if (!output || typeof output !== 'object') {
      return { ok: false, tag: tag, mode: mode, errors: ['output 不是对象'], warnings: [] };
    }
    var maps = getMaps(mode);
    var KNOWN_FIELDS = maps.KNOWN;
    var DEPRECATED_FIELDS = maps.DEPRECATED;
    var REQUIRED_SUBFIELDS = maps.REQUIRED;
    var errors = [];
    var warnings = [];
    var stats = { knownKeys: 0, unknownKeys: 0, deprecatedKeys: 0, itemCount: 0 };

    // 对话模式特殊：reply 是核心，若缺失直接标 error
    if (mode === 'dialogue' && (output.reply === undefined || output.reply === null || output.reply === '')) {
      errors.push('[dialogue] 缺失 reply 字段（对话返回最关键字段）');
    }

    Object.keys(output).forEach(function(key) {
      // 下划线前缀的私有字段、以及 _raw 不检查
      if (key.charAt(0) === '_') return;

      // 废弃字段
      if (DEPRECATED_FIELDS[key]) {
        if (Array.isArray(output[key]) ? output[key].length > 0 : !!output[key]) {
          warnings.push('[deprecated] `' + key + '` 已废弃 → ' + DEPRECATED_FIELDS[key]);
          stats.deprecatedKeys++;
        }
        return;
      }

      var expected = KNOWN_FIELDS[key];
      if (!expected) {
        warnings.push('[unknown] 未识别顶层字段 `' + key + '`（AI 可能幻觉，或 schema 需扩展）');
        stats.unknownKeys++;
        return;
      }
      stats.knownKeys++;

      var actual = _typeOf(output[key]);
      // Current SC1 uses text/object; older responses used basis objects and resource arrays.
      if (key === 'shizhengji_basis' && actual === 'object' || key === 'resource_changes' && actual === 'array') expected = actual;
      if (expected === 'array' && actual !== 'array') {
        errors.push('[type] `' + key + '` 应为 array，实际为 ' + actual);
        return;
      }
      if (expected === 'object' && actual !== 'object') {
        errors.push('[type] `' + key + '` 应为 object，实际为 ' + actual);
        return;
      }
      if (expected === 'string' && actual !== 'string' && actual !== 'null') {
        warnings.push('[type] `' + key + '` 应为 string，实际为 ' + actual);
        return;
      }

      // 子字段检查
      if (expected === 'object' && REQUIRED_SUBFIELDS[key]) {
        REQUIRED_SUBFIELDS[key].forEach(function(sub) {
          if (!output[key] || output[key][sub] === undefined || output[key][sub] === null || output[key][sub] === '') {
            warnings.push('[missing] ' + key + '.' + sub + ' 缺失');
          }
        });
      } else if (expected === 'array' && REQUIRED_SUBFIELDS[key]) {
        var required = REQUIRED_SUBFIELDS[key];
        output[key].forEach(function(item, idx) {
          if (!item || typeof item !== 'object') {
            warnings.push('[shape] ' + key + '[' + idx + '] 不是对象');
            return;
          }
          required.forEach(function(sub) {
            if (sub === 'name' && (key === 'class_changes' || key === 'party_changes')) {
              var idKey = key === 'class_changes' ? 'classId' : 'partyId';
              if (!usableRef(item.name) && !usableRef(item[idKey]) && !usableRef(item.id)) {
                warnings.push('[missing] ' + key + '[' + idx + '] 缺在册 name 或 ' + idKey);
              }
              return;
            }
            if (item[sub] === undefined || item[sub] === null || item[sub] === '') {
              warnings.push('[missing] ' + key + '[' + idx + '].' + sub + ' 缺失');
            }
          });
          stats.itemCount++;
        });
      } else if (expected === 'array') {
        stats.itemCount += output[key].length;
      }
    });

    var result = {
      ok: errors.length === 0,
      tag: tag,
      mode: mode,
      timestamp: Date.now(),
      stats: stats,
      errors: errors,
      warnings: warnings
    };

    // 记录到全局以便玩家查询
    window.TM._lastValidation = result;
    if (!Array.isArray(window.TM._validationHistory)) window.TM._validationHistory = [];
    window.TM._validationHistory.push(result);
    if (window.TM._validationHistory.length > 20) window.TM._validationHistory.shift();

    // 输出日志
    if (errors.length > 0) {
      console.error('[ai-validator][' + tag + '] ' + errors.length + ' 错误，' + warnings.length + ' 警告');
      errors.forEach(function(e){ console.error('  ✗ ' + e); });
      warnings.forEach(function(w){ console.warn('  ⚠ ' + w); });
    } else if (warnings.length > 0) {
      console.warn('[ai-validator][' + tag + '] ' + warnings.length + ' 警告（' + stats.knownKeys + ' 已知字段，' + stats.itemCount + ' 条目）');
      warnings.forEach(function(w){ console.warn('  ⚠ ' + w); });
    } else {
      console.log('[ai-validator][' + tag + '] 通过（' + stats.knownKeys + ' 已知字段，' + stats.itemCount + ' 条目）');
    }
    return result;
  }

  function safeValidate(output, tag, mode) {
    if (window.TM_VALIDATOR_OFF) return null;
    try {
      return validate(output, tag, mode);
    } catch(e) {
      console.warn('[ai-validator] 自身异常，已跳过：', e);
      if (window.TM && TM.errors) TM.errors.capture(e, 'ai-validator', { tag: tag, mode: mode });
      return null;
    }
  }

  window.TM.validateAIOutput = safeValidate;
  window.TM.getLastValidation = function() { return window.TM._lastValidation; };
  window.TM.getValidationHistory = function() { return (window.TM._validationHistory||[]).slice(); };
})();
