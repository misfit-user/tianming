// @ts-check
/// <reference path="types.d.ts" />
/**
 * tm-ai-change-narrative.js — 结构化字段并进势力、党派、人物（拆自 tm-ai-change-applier.js·2026-05-21·Slice 3）
 *
 * 暴露·TM.AIChange.Narrative：mergeUpdatesToEntity、setFactionLeader、setPartyLeader、applyStructuredPartyUpdate、resolveAliveChar 等。
 *   原先还从正文里认人、地、数字补账，2026-12-31 删：账只认结构化字段。
 *
 * 依赖·
 *   TM.AIChange.PathUtils (Slice 1·必须先加载)
 *   TM.AIChange.Army      (Slice 2·必须先加载)
 */
(function(global) {
  'use strict';

  // ── 从 PathUtils 拿到的 helper ──
  var _PathUtils = (global.TM && global.TM.AIChange && global.TM.AIChange.PathUtils) || null;
  if (!_PathUtils) console.warn('[ai-change-narrative] TM.AIChange.PathUtils not loaded·narrative calls may noop');
  var _recordCharChange       = _PathUtils && _PathUtils.recordCharChange;
  var _isPlainObject          = _PathUtils && _PathUtils.isPlainObject;
  var _isPathBlocked          = _PathUtils && _PathUtils.isPathBlocked;
  var _validateNestedJsonValue= _PathUtils && _PathUtils.validateNestedJsonValue;

  function _safeOwnCopy(obj) {
    var out = Object.create(null);
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).forEach(function(key) { out[key] = obj[key]; });
    return out;
  }

  // 势力首领、党魁须精确命中册上在世的人，返真人物或 null；不存在、已死的不落账
  function _narrativeResolveAliveChar(G, name) {
    if (!G || !Array.isArray(G.chars) || name == null) return null;
    var nm = String(name).trim();
    if (!nm) return null;
    var idMatches = G.chars.filter(function(c) {
      return c && c.id != null && String(c.id).trim() === nm;
    });
    var ch = idMatches.length === 1 ? idMatches[0] : null;
    if (!ch && idMatches.length === 0) {
      var nameMatches = G.chars.filter(function(c) {
        return c && c.name != null && String(c.name).trim() === nm;
      });
      if (nameMatches.length === 1) ch = nameMatches[0];
    }
    if (!ch || ch.alive === false || ch.dead) return null;
    return ch;
  }

  // 不落账候选留痕·既有 console.warn 通道(不造 UI·不新增 GM 写点)·带原句摘录供 playtest 排查
  function _narrativeSkipTrace(where, subject, raw) {
    try { console.warn('[ai-change-narrative] 幻影/死者实体·叙事补录未落账(已留痕)·' + where + '：' + subject + '·据「' + String(raw || '').slice(0, 40) + '」'); } catch(_) {}
  }


  // 与现有首领写口相邻，供独立写回入口和整批预检共用；不保存第二份名册。
  var factionRoster = (function() {
    const text = value => value == null ? '' : String(value).trim();
    const active = f => f && !f.destroyed && f._dissolvedTurn == null;
    function pick(rows, id, name) {
      if (!Array.isArray(rows)) return null;
      const stable = text(id), legacy = text(name), keyId = stable || legacy;
      if (!keyId) return null;
      let matches = rows.filter(it => it && text(it.id) === keyId);
      if (!stable && !matches.length) matches = rows.filter(it => it && text(it.name) === legacy);
      const hit = matches.length === 1 ? matches[0] : null;
      if (!hit) return null;
      const key = text(name);
      return !key || key === text(hit.name) || key === text(hit.id) ? hit : null;
    }
    function side(id, name, world = global.GM) {
      const f = pick(world.facs, id, name);
      return active(f) ? f : null;
    }
    function living(id, name, world = global.GM) {
      const ch = pick(world.chars, id, name);
      return ch && ch.alive !== false && ch.dead !== true ? ch : null;
    }
    function player(f) { return global._tmIsPlayerFaction(f, global.GM, global.P); }
    function leads(f, ch) {
      if (!active(f)) return false;
      const ids = [f.leaderId, f.leaderCharacterId, f.leaderInfo && f.leaderInfo.id].map(text).filter(Boolean);
      if (ids.length) return ids.includes(text(ch.id));
      return [f.leader, f.leaderName, f.ruler, f.leadership && f.leadership.ruler, f.leaderInfo && f.leaderInfo.name]
        .map(text).some(n => n && (n === text(ch.name) || n === text(ch.id)));
    }
    function create(row, occupied, G = global.GM) {
      const name = text(row && row.name);
      if (!name) return { error: 'missing name' };
      const facs = Array.isArray(G.facs) ? G.facs : [];
      if (facs.some(f => f && (text(f.name) === name || text(row.factionId) && text(f.id) === text(row.factionId)))) {
        return { error: 'duplicate active faction: ' + name };
      }
      if (text(row.strength) && (!Number.isFinite(+row.strength) || +row.strength < 1)) {
        return { error: '立国实力必须大于零' };
      }
      const parent = side(row.parentFactionId, row.parentFaction, G);
      if ((text(row.parentFactionId) || text(row.parentFaction)) && !parent) return { error: '原属势力未能唯一确定' };
      const id = text(row.leaderId) || text(row.leaderCharacterId);
      const refs = [row.leader, row.head, row.newLeader, row.new_leader, row.leaderName, row.leader_name, row.ruler]
        .map(text).filter(Boolean);
      const leader = living(id, refs[0], G);
      if (id || refs.length) {
        if (!leader || (text(row.leaderCharacterId) && text(row.leaderCharacterId) !== text(leader.id)) ||
            refs.some(n => n !== text(leader.name) && n !== text(leader.id))) return { error: '首领未在世、同名或编号与姓名不符' };
        if (facs.some(f => leads(f, leader)) || occupied && occupied.has(leader)) {
          return { error: '首领已在别处领国：' + leader.name };
        }
        if (occupied) occupied.add(leader);
      }
      return { name, parent, leader };
    }
    function dissolve(row) {
      const G = global.GM;
      if (!row || !text(row.cause || row.reason)) return { error: 'missing cause/reason' };
      const target = side(row.factionId || row.id, row.name);
      if (!target || !text(target.id) || text(row.id) && text(row.id) !== text(target.id)) return { error: '亡国一方编号不明或名号不符' };
      if (player(target)) return { protected:true, error: 'player faction cannot dissolve: ' + target.name };
      const taken = row.cause === 'conquered' || row.cause === 'absorbed';
      const named = !!(text(row.conquerorId) || text(row.conqueror));
      const winner = named && side(row.conquerorId, row.conqueror);
      if ((taken || named) && (!winner || winner === target)) return { error: '亡于谁须另有在册的一方' };
      if (named && (row.cause === 'collapsed' || row.cause === 'seceded_all')) return { error: '自行崩解不写征服者' };
      const members = [], chars = Array.isArray(G.chars) ? G.chars : [];
      for (const ch of chars) {
        if (!ch) continue;
        const id = text(ch.factionId), name = text(ch.faction);
        if (id !== text(target.id) && name !== text(target.name) && name !== text(target.id)) continue;
        const belongs = side(id, name);
        if (!belongs) return { error: '成员归属未能唯一确定：' + ch.name };
        if (belongs === target) members.push(ch);
      }
      // 同名的另一家会在注销后变成唯一同名方。纯名军队、领地、约和战事不能因此自动改投它。
      if (G.facs.some(f => f && f !== target && text(f.name) === text(target.name))) {
        const legacy = value => typeof value === 'object' && value ? !text(value.id) && text(value.name) === text(target.name) :
          text(value) === text(target.name);
        const bare = (list, fields) => Array.isArray(list) && list.some(r => r && fields.some(k => legacy(r[k]) && !text(r[k + 'Id'])));
        if (bare(G.armies, ['faction', 'owner']) || bare(G.facs, ['liege']) ||
            bare(G.activeWars, ['attacker', 'defender']) || bare(G.factionRelations, ['from','to']) ||
            bare(G.treaties, ['from','to']) || Array.isArray(G.treaties) && G.treaties.some(t => t && Array.isArray(t.parties) && t.parties.some(legacy)) ||
            G._provinceToFaction && Object.values(G._provinceToFaction).some(legacy)) return { error: '同名势力尚有未标编号的旧归属' };
      }
      const fled = [];
      if (row.refugees != null) {
        if (!Array.isArray(row.refugees)) return { error: '出逃名单须为数组' };
        for (const ref of row.refugees) {
          const ch = living(null, ref);
          if (!ch || !members.includes(ch) || fled.includes(ch)) return { error: '出逃者须是在世的本方成员，不能重列' };
          fled.push(ch);
        }
      }
      return { target, winner, taken, members, fled };
    }
    return Object.freeze({ side, living, player, create, dissolve });
  })();

  function _setFactionLeader(fac, leader, G, reason) {
    if (!fac || leader == null) return false;
    leader = String(leader).trim();
    var leaderId = '';
    // 非空首领必须精确解析到当前在册活人；这里是所有 faction leader 写入的最终 sink。
    // 空字符串用于明确出缺，允许同步清空所有镜像。
    if (leader) {
      var living = _narrativeResolveAliveChar(G, leader);
      if (!living) {
        _narrativeSkipTrace('faction.leader', (fac.name || fac.id) + '←' + leader, reason || 'structured faction update');
        return false;
      }
      leader = living.name;
      leaderId = living.id == null ? '' : String(living.id);
    }
    var old = fac.leader || fac.ruler || (fac.leadership && fac.leadership.ruler) || '';
    // 原生开局的势力另记首领编号 leaderCharacterId，席位、附身、视角认首领兼看它：有这一格的跟着改，出缺记 null（同死亡落账）
    var nativeLeaderCid = Object.prototype.hasOwnProperty.call(fac, 'leaderCharacterId');
    var mirrorsAlreadySynced = old === leader && fac.leader === leader && fac.leaderId === leaderId && fac.leaderName === leader && fac.ruler === leader &&
      fac.leadership && fac.leadership.ruler === leader && fac.leaderInfo && fac.leaderInfo.name === leader && fac.leaderInfo.id === leaderId &&
      (!nativeLeaderCid || fac.leaderCharacterId === (leaderId || null));
    if (mirrorsAlreadySynced) return false;
    fac.leader = leader;
    fac.leaderId = leaderId;
    fac.leaderName = leader;
    fac.ruler = leader;
    if (!fac.leadership || typeof fac.leadership !== 'object') fac.leadership = {};
    fac.leadership.ruler = leader;
    if (!fac.leaderInfo || typeof fac.leaderInfo !== 'object' || Array.isArray(fac.leaderInfo)) fac.leaderInfo = {};
    fac.leaderInfo.name = leader;
    fac.leaderInfo.id = leaderId;
    if (nativeLeaderCid) fac.leaderCharacterId = leaderId || null;
    if (G && G._turnReport) G._turnReport.push({ type:'faction_update', entity:fac.name || fac.id, field:'leader', old:old, new:leader, reason:reason || '叙事首领补录', turn:G.turn||0 });
    return true;
  }

  function _setPartyLeader(party, leader, G, reason) {
    if (!party || leader == null) return false;
    leader = String(leader).trim();
    // party.leader / party.head 是同一语义的历史镜像，统一只接受当前在册活人。
    // 空字符串仍表示明确出缺，并同步清空两侧。
    if (leader) {
      var living = _narrativeResolveAliveChar(G, leader);
      if (!living) {
        _narrativeSkipTrace('party.leader', (party.name || party.id) + '←' + leader, reason || 'structured party update');
        return false;
      }
      leader = living.name;
    }
    var old = party.leader || party.head || '';
    if (party.leader === leader && party.head === leader) return false;
    party.leader = leader;
    party.head = leader;
    return true;
  }

  /** 深度 merge updates 到 entity·每个字段变化记入 _turnReport */
  function _mergeUpdatesToEntity(entity, updates, reportType, entityName, reason, failed, aiOutput) {
    if (!entity || !updates) return 0;
    var G = global.GM;
    var count = 0;
    if (typeof _isPlainObject !== 'function' || !_isPlainObject(updates)) {
      if (Array.isArray(failed)) failed.push({ field:reportType || 'entity_update', entity:entityName || entity.name || entity.id, reason:'updates must be a plain JSON object' });
      return 0;
    }
    var _mergeBasePath = ({
      char_update: 'chars.0',
      faction_update: 'facs.0',
      party_update: 'parties.0',
      class_update: 'classes.0',
      region_update: 'adminHierarchy.0'
    })[reportType] || 'entityUpdates.0';
    // ★ 落地守卫(2026-06-02)·弱模型脏输出探测：剔除 U+FFFD 替换字符·防乱码静默写库
    function _sanitizeAiStr(raw, ctxKey){
      if (typeof raw !== 'string' || raw.indexOf('�') < 0) return raw;
      var cleaned = raw.replace(/�/g, '');
      try {
        if (G) { G._aiDataIntegrityLog = G._aiDataIntegrityLog || []; G._aiDataIntegrityLog.push({ turn: G.turn||0, entity: entityName||'', field: ctxKey||'', removed: raw.length - cleaned.length, sample: raw.slice(0,40) }); }
        console.warn('[ai-applier-guard] U+FFFD 替换字符已剔除·字段=' + (entityName||'') + '.' + (ctxKey||''));
      } catch(_){}
      return cleaned;
    }
    function _blockedMergeKey(key, isChar) {
      if (/^_/.test(key) || /^(?:__proto__|prototype|constructor)$/i.test(key)) return true;
      // 人物存亡与死亡元数据只能由 character_deaths → applyOneDeath 写入。
      return !!(isChar && /^(?:alive|dead|isDead|deceased|positionAtDeath|diedAt|death[a-zA-Z0-9_]*|_death[a-zA-Z0-9_]*)$/i.test(key));
    }
    // "+field" 是旧数组追加语法；只保留代码与提示明确承诺的仕途履历字段。
    // 先剥 "+" 再走同一安全检查，防 +alive / +_deathCause / +__proto__ 绕过。
    var _APPENDABLE_UPDATE_ARRAY_FIELDS = { careerHistory: true };
    function _rejectMergeKey(key, why) {
      if (Array.isArray(failed)) failed.push({
        field: reportType || 'entity_update', entity: entityName || entity.name || entity.id,
        updateKey: key, reason: why || 'blocked update field'
      });
    }
    Object.keys(updates).forEach(function(key){
      var isAppend = /^\+/.test(key);
      var realKey = isAppend ? key.slice(1).trim() : key;
      if (!realKey || _blockedMergeKey(realKey, reportType === 'char_update')) {
        _rejectMergeKey(key, 'blocked update field: ' + realKey);
        return;
      }
      // ── 刀C·C3(2026-07-19)·char_update 敏感字段(失势向量)来源判据 ──
      //   stance/grade(清誉)/reputation/fame/faction 是 AI「按真实历史幻觉」最爱的失势向量·此前任写。过字段级同款来源判据
      //   (validators._sensitiveCharFieldSourced 复用 _writeActionSourced：玩家诏令/司法态/结构化互证[排 char_updates 自证]/本回合弹劾朝议输入)：
      //   无源→跳过该字段(其余字段照常 merge)·validators 侧留痕弱自查纸条；有源→_c3approved 豁免下方 _isPathBlocked 禁区·经既有 generic
      //   路径正常落(这些字段已入禁区堵万能键 anyPathChanges/changes·但 char_updates 经本闸判源后放行)。loyalty 另有 canonical 闸·不在此列。★宁漏勿误杀。
      var _c3approved = false;
      if (reportType === 'char_update' && !isAppend && /^(?:stance|grade|reputation|fame|faction)$/.test(realKey)) {
        var _c3g = global.TM && global.TM.AIChange && global.TM.AIChange.WriteGuards && global.TM.AIChange.WriteGuards.sensitiveCharFieldSourced;
        if (_c3g && !_c3g(G, (aiOutput || null), entity, realKey, entityName)) return;   // 无源·validators 已留痕·跳过该敏感字段
        _c3approved = true;   // 有源·放行·豁免下方 _isPathBlocked(该字段已入禁区仅为堵万能键·char_updates 经本闸放行)
      }
      if (isAppend && !_APPENDABLE_UPDATE_ARRAY_FIELDS[realKey]) {
        _rejectMergeKey(key, 'array append not allowed: ' + realKey);
        return;
      }
      var newVal = _sanitizeAiStr(updates[key], key);
      var valuePath = _mergeBasePath + '.' + realKey;
      if (!_c3approved && (typeof _isPathBlocked !== 'function' || _isPathBlocked(valuePath))) {
        _rejectMergeKey(key, 'blocked update path: ' + valuePath);
        return;
      }
      if (typeof _validateNestedJsonValue !== 'function') {
        _rejectMergeKey(key, 'nested JSON validator unavailable');
        return;
      }
      var valueGate = _validateNestedJsonValue(valuePath, newVal, 0);
      if (!valueGate || !valueGate.ok) {
        _rejectMergeKey(key, (valueGate && valueGate.reason) || 'invalid nested JSON value');
        return;
      }
      var oldVal = entity[realKey];
      // 数组追加（key 以 + 开头·如 "+careerHistory"）
      if (isAppend) {
        if (!Array.isArray(entity[realKey])) entity[realKey] = [];
        if (Array.isArray(newVal)) entity[realKey] = entity[realKey].concat(newVal);
        else entity[realKey].push(newVal);
        count++;
      } else if (typeof newVal === 'object' && newVal !== null && !Array.isArray(newVal) &&
                 typeof entity[realKey] === 'object' && entity[realKey] !== null && !Array.isArray(entity[realKey])) {
        // 对象深 merge
        Object.keys(newVal).forEach(function(subK){
          if (_blockedMergeKey(subK, reportType === 'char_update')) {
            _rejectMergeKey(realKey + '.' + subK, 'blocked nested update field: ' + subK);
            return;
          }
          entity[realKey][subK] = _sanitizeAiStr(newVal[subK], realKey + '.' + subK);
        });
        count++;
      } else if (reportType === 'char_update' && realKey === 'loyalty' && typeof global.setCharacterLoyalty === 'function') {
        var _loySet = global.setCharacterLoyalty(entity, newVal, reason, {
          source: 'ai-char-update-loyalty',
          ai: true,
          defaultReason: 'AI\u63A8\u6F14',
          maxJump: 20
        });
        if (!_loySet || !_loySet.ok || _loySet.blocked) return;
        count++;
      } else {
        entity[realKey] = newVal;
        count++;
      }
      if (G && G._turnReport) {
        G._turnReport.push({
          type: reportType || 'entity_update',
          entity: entityName || entity.name || entity.id,
          field: realKey,
          old: oldVal,
          new: entity[realKey],
          turn: G.turn||0
        });
      }
      // 若是人物更新·同步登记到 turnChanges.characters（供史记数值变化说明显示）
      if (reportType === 'char_update' && entityName && !isAppend) {
        try {
          if (realKey !== 'loyalty') _recordCharChange('chars.' + entityName + '.' + realKey, oldVal, entity[realKey], reason || '');
        } catch(_rcE){ if(window.TM&&TM.errors) TM.errors.capture(_rcE,'applier.recordCharChange'); }
      }
    });
    return count;
  }

  function _applyStructuredPartyUpdate(G, party, pu, failed) {
    if (!party || !pu || pu.updates == null) return 0;
    if (typeof _isPlainObject !== 'function' || !_isPlainObject(pu.updates)) {
      if (Array.isArray(failed)) failed.push({ party_update:pu.name, reason:'updates must be a plain JSON object' });
      return 0;
    }
    var updates = _safeOwnCopy(pu.updates);
    var candidates = [];
    ['leader','head','newLeader','new_leader','leaderName','leader_name','ruler'].forEach(function(key) {
      if (!Object.prototype.hasOwnProperty.call(updates, key)) return;
      candidates.push(String(updates[key] == null ? '' : updates[key]).trim());
      delete updates[key];
    });
    var count = 0;
    if (candidates.length) {
      var unique = candidates.filter(function(v, i, arr) { return arr.indexOf(v) === i; });
      if (unique.length > 1) {
        if (Array.isArray(failed)) failed.push({ party_update:pu.name, reason:'conflicting party leader mirrors' });
      } else {
        var ref = unique[0];
        var living = ref ? _narrativeResolveAliveChar(G, ref) : null;
        if (ref && !living) {
          if (Array.isArray(failed)) failed.push({ party_update:pu.name, reason:'party leader must be an existing living character: ' + ref });
        } else if (_setPartyLeader(party, living ? (living.id || living.name) : '', G, pu.reason || 'AI党派首领变更')) count++;
      }
    }
    return count + _mergeUpdatesToEntity(party, updates, 'party_update', party.name, pu.reason || '', failed);
  }

  // ── Export ──
  var TM = global.TM = global.TM || {};
  TM.AIChange = TM.AIChange || {};
  // 从正文里认出人、地、数字再改账的三段删了：账只认结构化字段。落账器的装配块还按这几个名字来取，给它一个什么也不做的
  function noProse() { return 0; }
  TM.AIChange.Narrative = {
    applyNarrativeArmyFieldFallback: noProse,
    applyNarrativeFactionFieldFallback: noProse,
    applyNarrativeRegionFieldFallback: noProse,
    applyStructuredPartyUpdate: _applyStructuredPartyUpdate,
    mergeUpdatesToEntity: _mergeUpdatesToEntity,
    setFactionLeader: _setFactionLeader,
    factionRoster: factionRoster,
    setPartyLeader: _setPartyLeader,
    safeOwnCopy: _safeOwnCopy,
    resolveAliveChar: _narrativeResolveAliveChar,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TM.AIChange.Narrative;
  }
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
