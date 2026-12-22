// @ts-check
// ============================================================
// NPC关系网 + 势力关系矩阵（中国政治史风格）
// 5维NPC关系 + 多维势力矩阵 + 累积历史账本 + 冲突渐进
// ============================================================

// ── NPC 关系标签（多个可并存） ──
var NPC_RELATION_LABELS = {
  // 血缘
  brother:     { label:'兄弟',   category:'blood' },
  cousin:      { label:'从兄弟', category:'blood' },
  uncle_nephew:{ label:'叔侄',   category:'blood' },
  father_son:  { label:'父子',   category:'blood' },
  clan:        { label:'族亲',   category:'blood' },
  // 姻亲
  in_law:      { label:'姻亲',   category:'marriage' },
  son_in_law:  { label:'翁婿',   category:'marriage' },
  brother_in_law:{label:'连襟',  category:'marriage' },
  maternal:    { label:'外戚',   category:'marriage' },
  // 同乡
  same_region: { label:'同郡',   category:'origin' },
  // 师徒
  master:      { label:'业师',   category:'teaching' },
  disciple:    { label:'门生',   category:'teaching' },
  // 同年
  same_cohort: { label:'同年',   category:'cohort' },
  // 故吏
  former_subordinate:{label:'故吏',category:'career' },
  former_superior:  { label:'旧主',category:'career' },
  // 友朋
  close_friend:{ label:'知交',   category:'friendship' },
  poet_friend: { label:'诗友',   category:'friendship' },
  old_acquaintance:{label:'故交',category:'friendship' },
  // 政派
  same_party:  { label:'同党',   category:'politics' },
  colleague:   { label:'同僚',   category:'politics' },
  // 敌对
  political_rival:{label:'政敌', category:'enmity' },
  sworn_enemy:   {label:'宿敌', category:'enmity' },
  // 暗线
  co_conspirator:{label:'共谋', category:'secret' },
  secret_ally:   {label:'暗盟', category:'secret' }
};

// ── 冲突等级（0-5） ──
var CONFLICT_LEVELS = {
  0: { label:'和睦', desc:'正常交往' },
  1: { label:'口角', desc:'一次争论、冷眼' },
  2: { label:'弹劾', desc:'公开对抗，奏疏互攻' },
  3: { label:'绝交', desc:'断绝往来，相见不语' },
  4: { label:'陷害', desc:'互设陷阱、构陷入罪' },
  5: { label:'死仇', desc:'不共戴天' }
};

// ── NPC 互动类型（20+种） ──
//  fameActor/fameTarget: 名望 (-100..+100) 增减
//  virtueActor/virtueTarget: 贤能（0+ 累积型）增减 · 仅加不减（或减一点）
var NPC_INTERACTION_TYPES = {
  recommend:         { label:'举荐', conflict:0, effect:{respect:+8, owesFavor:+1}, mood:'喜', important:6, fameActor:+2, virtueActor:+4 },
  impeach:           { label:'弹劾', conflict:+1, effect:{affinity:-15, hostility:+15}, mood:'恨', important:8, fameActor:+3, fameTarget:-4, virtueActor:+5 },
  petition_jointly:  { label:'联名上书', conflict:0, effect:{affinity:+5, trust:+3}, mood:'平', important:4, fameActor:+1, virtueActor:+2 },
  form_clique:       { label:'结党', conflict:0, effect:{trust:+10}, label_add:['same_party'], mood:'平', important:5, fameActor:-2, virtueActor:-3 },
  private_visit:     { label:'私访', conflict:0, effect:{affinity:+5, trust:+5}, mood:'喜', important:4, fameActor:+1 },
  invite_banquet:    { label:'宴请', conflict:0, effect:{affinity:+6}, mood:'喜', important:4, fameActor:+1 },
  gift_present:      { label:'馈赠', conflict:0, effect:{affinity:+4, owesFavor:+1}, mood:'喜', important:3, fameActor:+1 },
  correspond_secret: { label:'密信', conflict:0, effect:{trust:+8}, label_add:['co_conspirator'], mood:'平', important:5, fameActor:-1 },
  confront:          { label:'对质', conflict:+1, effect:{affinity:-10}, mood:'恨', important:6, virtueActor:+2 },
  mediate:           { label:'调和', conflict:-1, effect:{respect:+5}, mood:'平', important:5, fameActor:+3, virtueActor:+5 },
  frame_up:          { label:'构陷', conflict:+2, effect:{affinity:-25, trust:-40, hostility:+30}, mood:'恨', important:10, fameActor:-8, virtueActor:-10 },
  expose_secret:     { label:'揭发', conflict:+2, effect:{affinity:-20, fear:+15}, mood:'恨', important:9, fameActor:+2, fameTarget:-10, virtueActor:+1 },
  marriage_alliance: { label:'联姻', conflict:0, effect:{affinity:+15, trust:+10, kinshipTies:+1}, label_add:['in_law'], mood:'喜', important:8, fameActor:+3 },
  master_disciple:   { label:'师徒缔结', conflict:0, effect:{respect:+20, affinity:+10}, label_add_actor:['master'], label_add_target:['disciple'], mood:'喜', important:9, fameActor:+5, virtueActor:+8, virtueTarget:+5 },
  duel_poetry:       { label:'诗文切磋', conflict:0, effect:{respect:+5, affinity:+3}, label_add:['poet_friend'], mood:'平', important:3, fameActor:+4, virtueActor:+3 },
  share_intelligence:{ label:'通风报信', conflict:0, effect:{trust:+8}, mood:'平', important:5, fameActor:-1 },
  betray:            { label:'背叛', conflict:+3, effect:{trust:-50, affinity:-30, hostility:+25}, effectActor:{hostility:+15}, mood:'恨', important:10, fameActor:-15, virtueActor:-20 },
  reconcile:         { label:'和解', conflict:-2, effect:{affinity:+10, trust:+5}, mood:'喜', important:6, fameActor:+2, virtueActor:+3 },
  mourn_together:    { label:'共哀', conflict:-1, effect:{affinity:+8}, mood:'忧', important:5, fameActor:+1, virtueActor:+2 },
  rival_compete:     { label:'竞争', conflict:+1, effect:{affinity:-5, respect:+3}, mood:'平', important:4, fameActor:+1 },
  guarantee:         { label:'担保', conflict:0, effect:{trust:+10, owesFavor:+1}, mood:'平', important:5, fameActor:+2, virtueActor:+4 },
  slander:           { label:'诽谤', conflict:+1, effect:{affinity:-12, hostility:+10}, mood:'恨', important:6, fameActor:-4, fameTarget:-3, virtueActor:-3 },
  // ── 批辛·新交互家族（吊唁/贺寿/作伐/托孤/求教/赠药/饯行/接风）·丰富 respect/fear 二维 ──
  condole:           { label:'吊唁', conflict:0, effect:{affinity:+8, respect:+4}, mood:'忧', important:5, virtueActor:+2 },
  celebrate_birthday:{ label:'贺寿', conflict:0, effect:{affinity:+6, respect:+3, owesFavor:+1}, mood:'喜', important:4, fameActor:+1 },
  propose_match:     { label:'作伐', conflict:0, effect:{trust:+6, affinity:+4, owesFavor:+1}, mood:'喜', important:5, fameActor:+1 },   // 只牵线·正式缔结仍归 marriage_alliance
  entrust_orphan:    { label:'托孤', conflict:0, effect:{trust:+30, respect:+15, owesFavor:+2}, effectActor:{trust:+25}, mood:'忧', important:9, virtueTarget:+5 },
  seek_instruction:  { label:'求教', conflict:0, effect:{affinity:+5}, effectActor:{respect:+12, affinity:+5}, mood:'敬', important:4 },   // target 对 actor 观感 effect·actor 对 target 之敬在 effectActor
  gift_medicine:     { label:'赠药', conflict:0, effect:{affinity:+7, trust:+5, fear:-3}, mood:'喜', important:4, fameActor:+1 },   // 示好化解戒惧·补 fear 维
  farewell_feast:    { label:'饯行', conflict:0, effect:{affinity:+6, respect:+3}, mood:'忧', important:4, fameActor:+1 },
  welcome_feast:     { label:'接风', conflict:0, effect:{affinity:+6, respect:+3}, mood:'喜', important:4, fameActor:+1 },
  // ── 批辛·NPC→玩家四新面（谢恩/求情/乞休·由 apply.dispatch 走奏疏；贺寿等复用上族）──
  express_gratitude: { label:'谢恩', conflict:0, effect:{affinity:+3, trust:+2}, mood:'喜', important:4, fameActor:+1, virtueActor:+1 },
  intercede:         { label:'求情', conflict:0, effect:{affinity:+2}, mood:'忧', important:5, virtueActor:+2 },
  petition_retire:   { label:'乞休', conflict:0, effect:{}, mood:'忧', important:6 }
};

// ── 势力互动类型 ──
var FACTION_INTERACTION_TYPES = {
  military_aid:     { label:'军事援助', historyType:'aid',      effect:{trust:+15, hostility:-10} },
  trade_embargo:    { label:'贸易禁运', historyType:'embargo',  effect:{economicTies:-30, hostility:+15} },
  open_market:      { label:'开放互市', historyType:'trade',    effect:{economicTies:+25, trust:+5} },
  send_envoy:       { label:'遣使',     historyType:'diplomacy',effect:{trust:+5} },
  demand_tribute:   { label:'索贡',     historyType:'pressure', effect:{hostility:+10} },
  pay_tribute:      { label:'献贡',     historyType:'tribute',  effect:{hostility:-5} },
  royal_marriage:   { label:'和亲',     historyType:'marriage', effect:{kinshipTies:+25, trust:+15, hostility:-15} },
  send_hostage:     { label:'质子',     historyType:'hostage',  effect:{trust:+10} },
  cultural_exchange:{ label:'文化交流', historyType:'culture',  effect:{culturalAffinity:+15} },
  religious_mission:{ label:'宗教使节', historyType:'religion', effect:{culturalAffinity:+10} },
  proxy_war:        { label:'代理战争', historyType:'proxy',    effect:{hostility:+20, trust:-15} },
  incite_rebellion: { label:'煽动叛乱', historyType:'subversion',effect:{hostility:+25, trust:-30} },
  spy_infiltration: { label:'派细作',   historyType:'espionage',effect:{trust:-5} },
  assassin_dispatch:{ label:'派刺客',   historyType:'assassination',effect:{hostility:+40, trust:-60} },
  border_clash:     { label:'边境冲突', historyType:'skirmish', effect:{hostility:+15, trust:-10} },
  declare_war:      { label:'宣战',     historyType:'war',      effect:{hostility:+50, trust:-40} },
  sue_for_peace:    { label:'请和',     historyType:'peace',    effect:{hostility:-20, trust:+5} },
  annex_vassal:     { label:'并吞',     historyType:'annexation',effect:{} },
  recognize_independence:{label:'承认独立',historyType:'independence',effect:{} },
  form_confederation:{label:'结盟',     historyType:'alliance', effect:{trust:+20, hostility:-15} },
  break_confederation:{label:'毁约',    historyType:'betrayal', effect:{trust:-30, hostility:+20} },
  gift_treasure:    { label:'赠宝',     historyType:'gift',     effect:{trust:+5, hostility:-3} },
  pay_indemnity:    { label:'赔款',     historyType:'indemnity',effect:{economicTies:+10, hostility:-10} }
};

// 旧开局把当前剧本的无名 from/to 关系从 P.relations 拷进旧式指标的字面 undefined 键。
// 只清理这份可识别的误分类；保留显式命名值、来源不明的记录和人物/势力关系。
function _tmDropMisimportedScenarioRelation(g, p) {
  var legacy = g.rels;
  var row = Object.prototype.hasOwnProperty.call(legacy, 'undefined') && legacy.undefined;
  if (!row || typeof row !== 'object' || Array.isArray(row) || !g.sid || row.sid !== g.sid ||
      row.name !== undefined || typeof row.from !== 'string' || !row.from.trim() ||
      typeof row.to !== 'string' || !row.to.trim()) return false;
  // 瘦档可没有顶层 P.relations；先还原的当前剧本本体也能作证。
  // 旧推演可能已改过伪指标，不能用 value 判断来源。
  var sc = p && Array.isArray(p.scenarios) && p.scenarios.find(function(s) { return s && s.id === g.sid; });
  var match = function(seed) { return seed && seed.name === undefined && seed.from === row.from && seed.to === row.to; };
  var fromScenario = sc && Array.isArray(sc.relations) && sc.relations.some(match);
  var fromRows = p && Array.isArray(p.relations) && p.relations.some(function(seed) { return seed && seed.sid === g.sid && match(seed); });
  if (!fromScenario && !fromRows) return false; // 无种子或对象不对，不猜、不改
  delete legacy.undefined;
  return true;
}

// ── 辅助函数 ──

/**
 * 获取/初始化两角色间关系对象
 */
function _tmRelationCanonName(name) {
  if (!name) return name;
  try {
    if (typeof canonicalizeCharName === 'function') return canonicalizeCharName(name) || name;
  } catch (_) {}
  return name;
}

function _tmNpcRelationSlot(owner, peer, roster) {
  var rows = owner.relations || {}, name = peer.name, id = peer.id == null ? '' : String(peer.id);
  var own = Object.hasOwn;
  // Only this record, not its spelling, proves which person owns an already disambiguated slot.
  if (id) {
    var bound = Object.keys(rows).find(function(key) { return rows[key] && rows[key].peerCharacterId === id; });
    if (bound) return bound;
  }
  function usable(key) {
    if (!key || key in Object.prototype || roster.some(function(ch) {
      return ch && ch !== peer && (ch.name === key || (ch.id != null && String(ch.id) === key));
    })) return false;
    if (!own(rows, key)) return true;
    var row = rows[key];
    if (!row || typeof row !== 'object') return false;
    if (row.peerCharacterId) return row.peerCharacterId === id;
    // An unmarked legacy title is a name, not evidence that a coincidentally named ID owns that history.
    var canonical = _tmRelationCanonName(key);
    return canonical === key || canonical === name;
  }
  if (id && own(rows, id) && usable(id)) return id;
  if (usable(name)) return name;
  if (usable(id)) return id;
  if (!id) return null;
  // Both legacy spellings collide. Preserve unproven old data without guessing its owner.
  var key = '@npc:' + id;
  while (own(rows, key) || roster.some(function(ch) { return ch && (ch.name === key || String(ch.id) === key); })) key = '@' + key;
  return key;
}

function ensureCharRelation(charA, charB, ownerRef) {
  // The resolved-reference caller already selected the final storage key; an ID is not a name or a title.
  if (!ownerRef) {
    charA = _tmRelationCanonName(charA);
    charB = _tmRelationCanonName(charB);
  }
  if (!charA || !charB || (!ownerRef && charA === charB)) return null;
  var a = ownerRef || ((typeof findCharByName === 'function') ? findCharByName(charA) : null);
  if (!a) return null;
  if (!a.relations) a.relations = {};
  if (!a.relations[charB]) {
    a.relations[charB] = {
      affinity: 50, trust: 50, respect: 50, fear: 0, hostility: 0,
      labels: [], history: [],
      owesFavor: 0, holdsSecret: 0,
      conflictLevel: 0, escalationTurn: 0
    };
  }
  var r = a.relations[charB];
  // 兼容字段
  if (r.affinity === undefined) r.affinity = 50;
  if (r.trust === undefined) r.trust = 50;
  if (r.respect === undefined) r.respect = 50;
  if (r.fear === undefined) r.fear = 0;
  if (r.hostility === undefined) r.hostility = 0;
  if (!Array.isArray(r.labels)) r.labels = [];
  if (!Array.isArray(r.history)) r.history = [];
  if (r.conflictLevel === undefined) r.conflictLevel = 0;
  return r;
}

function _tmRelationHash(text) {
  try {
    if (typeof window !== 'undefined' && window.TM && TM.MemorySourceBound && typeof TM.MemorySourceBound.safeHash === 'function') {
      return TM.MemorySourceBound.safeHash(text);
    }
  } catch(_) {}
  text = String(text == null ? '' : text);
  var h = 2166136261;
  for (var i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
  }
  return 'h' + (h >>> 0).toString(16) + '-len' + text.length;
}

function recordNpcRelationEvent(data) {
  if (typeof GM === 'undefined' || !GM) return null;
  data = data || {};
  if (!data.actor || !data.target) return null;
  if (!Array.isArray(GM._npcRelationEvents)) GM._npcRelationEvents = [];
  var turn = Number(data.turn != null ? data.turn : (GM.turn || 0));
  var text = String(data.text || data.description || data.kind || '').replace(/\s+/g, ' ').trim();
  var hash = _tmRelationHash([turn, data.source || '', data.actor, data.target, data.kind || '', text].join('|'));
  var id = data.id || ('npcRelationEvent-' + turn + '-' + String(data.actor).slice(0, 12) + '-' + String(data.target).slice(0, 12) + '-' + String(data.kind || 'event').slice(0, 24) + '-' + hash.slice(0, 18));
  var exists = GM._npcRelationEvents.some(function(evt) { return evt && evt.id === id; });
  if (exists) return null;
  var sourceRef = { type: 'npcRelationEvent', id: id, turn: turn, authority: data.authorityLevel || 'event_log', visibility: data.visibility || 'internal', lane: 'L4_dialogue_evidence', role: 'record' };
  try {
    if (typeof window !== 'undefined' && window.TM && TM.MemorySourceBound && typeof TM.MemorySourceBound.normalizeRef === 'function') {
      sourceRef = TM.MemorySourceBound.normalizeRef(sourceRef);
    }
  } catch(_) {}
  var evt = {
    id: id,
    turn: turn,
    source: data.source || 'npc_interaction',
    actor: String(data.actor),
    target: String(data.target),
    participants: Array.isArray(data.participants) ? data.participants.slice(0, 8) : [String(data.actor), String(data.target)],
    kind: String(data.kind || 'interaction'),
    delta: data.delta || {},
    metrics: data.metrics || {},
    text: text,
    importance: Math.max(1, Math.min(10, Number(data.importance || 5))),
    visibility: data.visibility || 'internal',
    authorityLevel: data.authorityLevel || 'event_log',
    confidence: data.confidence != null ? Math.max(0, Math.min(1, Number(data.confidence))) : 0.82,
    sourceRefs: [sourceRef],
    basisRefs: Array.isArray(data.basisRefs) ? data.basisRefs.slice(0, 8) : [],
    contentHash: hash
  };
  GM._npcRelationEvents.push(evt);
  if (GM._npcRelationEvents.length > 1200) GM._npcRelationEvents = GM._npcRelationEvents.slice(-1200);
  return evt;
}

if (typeof window !== 'undefined') {
  window.recordNpcRelationEvent = recordNpcRelationEvent;
  window.TM = window.TM || {};
  window.TM.NpcRelationEvents = window.TM.NpcRelationEvents || {};
  window.TM.NpcRelationEvents.record = recordNpcRelationEvent;
}

/**
 * 应用一次NPC互动
 */
function applyNpcInteraction(actor, target, type, extra) {
  var ledger = typeof TM !== 'undefined' && TM.NPC && TM.NPC.ActionLedger;
  if (ledger && ledger.owns(type)) {
    var intent = Object.assign({}, extra || {}, { actor:actor, target:target, behaviorType:type, intent:extra && extra.description || type });
    var receipt = ledger.ingest(intent, extra && extra._agent ? 'agent:relations' : 'relations');
    if (extra && intent.actionId) extra.actionId = intent.actionId;
    return !!receipt && /^(submitted|waiting|started|partial|completed)$/.test(receipt.outcome);
  }
  extra = extra || {};
  actor = _tmRelationCanonName(actor);
  target = _tmRelationCanonName(target);
  var def = NPC_INTERACTION_TYPES[type];
  if (!def) return false;
  var roster = typeof GM !== 'undefined' && GM && GM.chars;
  var aRef = extra.actorRef, bRef = extra.targetRef;
  var aKey = actor, bKey = target;
  if (aRef || bRef) {
    if (!Array.isArray(roster) || roster.indexOf(aRef) < 0 || roster.indexOf(bRef) < 0 || aRef === bRef) return false;
    if (aRef.alive === false || bRef.alive === false || aRef.dead === true || bRef.dead === true) return false;
    aKey = _tmNpcRelationSlot(bRef, aRef, roster);
    bKey = _tmNpcRelationSlot(aRef, bRef, roster);
    if (!aKey || !bKey) return false;
  }
  var rAB = ensureCharRelation(aKey, bKey, aRef);
  var rBA = ensureCharRelation(bKey, aKey, bRef);
  if (!rAB || !rBA) return false;
  if (bRef && bRef.id != null) rAB.peerCharacterId = String(bRef.id);
  if (aRef && aRef.id != null) rBA.peerCharacterId = String(aRef.id);
  var turn = (typeof GM !== 'undefined' && GM.turn) || 1;

  // 双向应用 effect（可能方向不对称——actor的行为对target的情感 != 反之）
  // 简化：主要改变 target→actor 的关系（被动方视角）
  var eff = def.effect || {};
  ['affinity','trust','respect','fear','hostility'].forEach(function(k) {
    if (eff[k] !== undefined) {
      rBA[k] = Math.max(-100, Math.min(100, (rBA[k] || 0) + eff[k]));
    }
  });
  if (eff.owesFavor) rBA.owesFavor = (rBA.owesFavor || 0) + eff.owesFavor;

  // 批辛·不对称建模：actor 对 target 的观感变化 ≠ target 对 actor（如求教者敬业师、托孤者更托付、背叛者亦生恨）。
  //   仅当型定义显式声明 effectActor 时才写 rAB·同 clamp。无 effectActor 的型 rAB 五维逐字节不变（零波及）。
  var effA = def.effectActor;
  if (effA) {
    ['affinity','trust','respect','fear','hostility'].forEach(function(k) {
      if (effA[k] !== undefined) {
        rAB[k] = Math.max(-100, Math.min(100, (rAB[k] || 0) + effA[k]));
      }
    });
    if (effA.owesFavor) rAB.owesFavor = (rAB.owesFavor || 0) + effA.owesFavor;
  }

  // 冲突级变化（双向一致）
  if (def.conflict) {
    var newLv = Math.max(0, Math.min(5, (rBA.conflictLevel || 0) + def.conflict));
    rBA.conflictLevel = newLv;
    rAB.conflictLevel = newLv;
    rBA.escalationTurn = turn;
    rAB.escalationTurn = turn;
  }

  // 标签添加
  var labelsToAdd = [];
  if (def.label_add) labelsToAdd = labelsToAdd.concat(def.label_add);
  if (def.label_add_actor) {
    (def.label_add_actor || []).forEach(function(l) {
      if (rAB.labels.indexOf(l) < 0) rAB.labels.push(l);
    });
  }
  if (def.label_add_target) {
    (def.label_add_target || []).forEach(function(l) {
      if (rBA.labels.indexOf(l) < 0) rBA.labels.push(l);
    });
  }
  labelsToAdd.forEach(function(l) {
    if (rAB.labels.indexOf(l) < 0) rAB.labels.push(l);
    if (rBA.labels.indexOf(l) < 0) rBA.labels.push(l);
  });

  // 写入历史
  var hEntry = {
    turn: turn,
    event: extra.description || def.label,
    type: type,
    weight: def.conflict ? -(def.conflict * 10) : ((eff.affinity || 0) + (eff.trust || 0)) / 2,
    emotion: def.mood || '平'
  };
  rBA.history.push(hEntry);
  rAB.history.push(hEntry);
  // 限制历史长度
  if (rAB.history.length > 20) rAB.history = rAB.history.slice(-20);
  if (rBA.history.length > 20) rBA.history = rBA.history.slice(-20);

  recordNpcRelationEvent({
    turn: turn,
    source: 'tm-relations.applyNpcInteraction',
    actor: aKey,
    target: bKey,
    participants: [aKey, bKey],
    kind: type,
    delta: eff,
    metrics: {
      affinity: rBA.affinity,
      trust: rBA.trust,
      respect: rBA.respect,
      fear: rBA.fear,
      hostility: rBA.hostility,
      conflictLevel: rBA.conflictLevel || 0,
      owesFavor: rBA.owesFavor || 0
    },
    text: extra.description || def.label,
    importance: def.important || 5,
    visibility: extra.visibility || 'internal'
  });

  // NPC 记忆
  if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
    var mood = def.mood || '平';
    var imp = def.important || 5;
    NpcMemorySystem.remember(actor, '对' + target + ' ' + (extra.description || def.label), mood, imp, bRef || target, aRef ? { characterRef: aRef, _noMirror: true } : undefined);
    NpcMemorySystem.remember(target, actor + '对己行' + def.label + (extra.description ? '——' + extra.description.substring(0, 30) : ''), mood, imp, aRef || actor, bRef ? { characterRef: bRef, _noMirror: true } : undefined);
  }
  return true;
}

/**
 * 冲突级每回合自然衰减（5 回合 -1，直至 0）
 */
function decayConflictLevels() {
  if (!GM || !GM.chars) return;
  var turn = GM.turn || 1;
  GM.chars.forEach(function(c) {
    if (!c || !c.relations) return;
    Object.keys(c.relations).forEach(function(otherName) {
      var r = c.relations[otherName];
      if (!r || !r.conflictLevel) return;
      var gap = turn - (r.escalationTurn || 0);
      if (gap >= 5) {
        var decay = Math.floor(gap / 5);
        r.conflictLevel = Math.max(0, r.conflictLevel - decay);
        r.escalationTurn = turn;
      }
    });
  });
}

/**
 * 跨代父仇继承：父辈 conflictLevel ≥ 4 且双方有子嗣时，子代继承 conflictLevel=2
 */
function inheritBloodFeuds() {
  if (!GM || !GM.chars) return;
  GM.chars.forEach(function(parent) {
    if (!parent || !parent.relations || !Array.isArray(parent.children) || parent.children.length === 0) return;
    Object.keys(parent.relations).forEach(function(enemyName) {
      var r = parent.relations[enemyName];
      if (!r || r.conflictLevel < 4) return;
      var enemy = r.peerCharacterId ? GM.chars.find(function(c) { return c && String(c.id) === r.peerCharacterId; }) : findCharByName(enemyName);
      if (!enemy || !Array.isArray(enemy.children) || enemy.children.length === 0) return;
      // 双方子代间建立 conflictLevel=2
      parent.children.forEach(function(pcName) {
        enemy.children.forEach(function(ecName) {
          if (pcName === ecName) return;
          var rc = ensureCharRelation(pcName, ecName);
          var rce = ensureCharRelation(ecName, pcName);
          if (rc && !rc._inheritedFeud) {
            rc.conflictLevel = Math.max(rc.conflictLevel, 2);
            rc.labels.push('inherited_feud');
            rc._inheritedFeud = true;
            rc.history.push({ turn: GM.turn, event: '承父辈宿怨：' + parent.name + ' 与 ' + enemy.name + ' 结仇', type:'inherited', weight:-20, emotion:'恨' });
          }
          if (rce && !rce._inheritedFeud) {
            rce.conflictLevel = Math.max(rce.conflictLevel, 2);
            rce.labels.push('inherited_feud');
            rce._inheritedFeud = true;
          }
        });
      });
    });
  });
}

/**
 * 获取某角色最强 N 条关系（供 prompt 注入）
 */
function getTopRelations(charName, n) {
  n = n || 5;
  var ch = findCharByName(charName);
  if (!ch || !ch.relations) return [];
  var rels = [];
  Object.keys(ch.relations).forEach(function(other) {
    var r = ch.relations[other];
    if (!r) return;
    // 强度分数：绝对情感+冲突级加成+标签数
    var score = Math.abs((r.affinity||50)-50) + Math.abs(r.hostility||0) + (r.conflictLevel||0)*15 + (r.labels||[]).length*3 + (r.owesFavor||0)*5 + (r.holdsSecret||0)*7;
    var peer = r.peerCharacterId && GM.chars.find(function(c) { return c && String(c.id) === r.peerCharacterId; });
    rels.push({ name: peer ? peer.name : other, score: score, rel: r });
  });
  rels.sort(function(a, b) { return b.score - a.score; });
  return rels.slice(0, n);
}

/**
 * 关系摘要字符串（供 prompt 注入）
 */
function summarizeRelation(otherName, r) {
  if (!r) return '';
  var labelStr = (r.labels || []).map(function(l) {
    return (NPC_RELATION_LABELS[l] && NPC_RELATION_LABELS[l].label) || l;
  }).slice(0, 3).join('·');
  var parts = [];
  if (labelStr) parts.push('[' + labelStr + ']');
  parts.push(otherName);
  var emoBits = [];
  if ((r.affinity||50) > 70) emoBits.push('亲');
  else if ((r.affinity||50) < 30) emoBits.push('恶');
  if ((r.respect||50) > 70) emoBits.push('敬');
  if ((r.fear||0) > 40) emoBits.push('畏');
  if ((r.hostility||0) > 40) emoBits.push('仇');
  if ((r.trust||50) < 20) emoBits.push('疑');
  if (emoBits.length) parts.push('('+emoBits.join('')+')');
  if (r.conflictLevel > 0) parts.push('冲突L'+r.conflictLevel+(CONFLICT_LEVELS[r.conflictLevel]?'('+CONFLICT_LEVELS[r.conflictLevel].label+')':''));
  if (r.owesFavor > 0) parts.push('欠人情'+r.owesFavor);
  if (r.holdsSecret > 0) parts.push('握把柄'+r.holdsSecret);
  if (r.history && r.history.length > 0) {
    var recent = r.history[r.history.length-1];
    if (recent) parts.push('近事T'+recent.turn+':'+recent.event.substring(0,20));
  }
  return parts.join(' ');
}

// 关系单账：每个方向只存在 factionRelationsMap 一次。列表是临时投影；已有 ID 的行改名后仍按 ID 认。
function _relationEndpoint(g, ref, allowLegacy) {
  if (ref == null || ref === '') return null;
  var f = _tmFactionResolve(g, ref);
  if (!f) {
    if (!Array.isArray(g.facs) && allowLegacy && typeof ref === 'string') return { name:ref };
    return null;
  }
  var id = _tmFactionStableId(f);
  if (id && g.facs.filter(function(side) { return _tmFactionStableId(side) === id; }).length !== 1) return null;
  if (typeof ref === 'object' && ref.name && ref.name !== f.name) return null;
  if (f.destroyed || f.defeated || f.alive === false || f.strength === 0 || !_tmFactionName(f)) return null;
  return f;
}
function _relationKey(g, f) {
  var n = _tmFactionName(f), id = _tmFactionStableId(f);
  return id && g.facs.some(function(x) { return x !== f && _tmFactionName(x) === n; }) ? 'id:' + id : n;
}
function _relationPair(g, a, b, importing) {
  if (!g || !a || !b) return null;
  var m = g.factionRelationsMap;
  var legacy = importing || (m && m[a] && m[a][b]);
  var x = _relationEndpoint(g, a, legacy), y = _relationEndpoint(g, b, legacy);
  if (!x || !y || x === y) return null;
  var from = _relationKey(g, x), to = _relationKey(g, y);
  if (from === to) return null;
  return { from:from, to:to, fromId:_tmFactionStableId(x), toId:_tmFactionStableId(y) };
}
function _oppositePair(p) {
  return { from:p.to, to:p.from, fromId:p.toId, toId:p.fromId };
}
function _relationEntry(map, p) {
  if (!map || !p) return null;
  var row = map[p.from] && map[p.from][p.to];
  if (row && (!row.fromId || row.fromId === p.fromId) && (!row.toId || row.toId === p.toId)) return row;
  if (!p.fromId || !p.toId) return null;
  var keys = Object.keys(map);
  for (var i=0;i<keys.length;i++) {
    var block = map[keys[i]], targets = Object.keys(block);
    for (var j=0;j<targets.length;j++) {
      var one = block[targets[j]];
      if (one && one.fromId === p.fromId && one.toId === p.toId) return one;
    }
  }
  return null;
}
function getFactionRelation(from, to, world) {
  var g = world || GM, p = _relationPair(g, from, to);
  if (!p) return null;
  var r = _relationEntry(g.factionRelationsMap, p);
  if (r) return r;
  var old = Object.getOwnPropertyDescriptor(g, 'factionRelations');
  return old && Array.isArray(old.value) ? old.value.find(function(x) {
    return x && (x.fromId ? String(x.fromId) === p.fromId : x.from === p.from) &&
      (x.toId ? String(x.toId) === p.toId : x.to === p.to);
  }) || null : null;
}
function findFactionRelationRecord(from, to) { return getFactionRelation(from, to); }
// 旧档在进迁移器前的只读预览复用同一套合并规则；不装视图，不触碰名册和冲突记录。
// 正式开局与读档后是按方向直接查账，不重算整张表。
function _readFactionRelation(a,b,world) {
  var g=world || GM, p=_relationPair(g,a,b);
  if (!p) return null;
  var map=g.factionRelationsMap;
  if (!_hasRelationView(g)) {
    var d=Object.getOwnPropertyDescriptor(g,'factionRelations'), list=d && d.value;
    if (!map && !Array.isArray(list)) return null;
    map=_composeRelationImports(g,Array.isArray(list) ? list : [],map,p).map;
  }
  return _relationEntry(map,p);
}
function factionRelationValue(a,b,world) {
  var r=_readFactionRelation(a,b,world), v=_legacyRelationNumber(r && r.value);
  return v===undefined ? null : v;
}
function factionRelationType(a,b,world) {
  var r=_readFactionRelation(a,b,world);
  return r && typeof r.type==='string' ? r.type : null;
}

// 旧版同向格可能只含信任，数却另记成“甲->乙”。先合并双方各自的原始字段，
// 后填默认维度。否则第二个键能用默认值抹掉先前的信任，或把已读的关系数退回列表值。
function _oldRelationCell(nested,flat) {
  var nv=_legacyRelationNumber(nested && nested.value), fv=_legacyRelationNumber(flat && flat.value);
  var nh=!!(nested && Array.isArray(nested.historicalEvents) && nested.historicalEvents.length);
  var fh=!!(flat && Array.isArray(flat.historicalEvents) && flat.historicalEvents.length);
  var useFlat=fv!==undefined && (nv===undefined || fh && !nh);
  var value=useFlat ? fv : nv;
  return { value:value, prefer:value!==undefined && (nh || fh || !!(nested && flat)), flatFirst:!!(fh && !nh) };
}

function _relationRows() {
  var g = this, result = [], map = g.factionRelationsMap;
  if (!map) return result;
  var names = new Map();
  (g.facs || []).forEach(function(f) { if (f) names.set(_tmFactionStableId(f), _tmFactionName(f)); });
  Object.keys(map).forEach(function(a) {
    Object.keys(map[a]).forEach(function(b) {
      var r = map[a][b];
      if (!r || r.basis === 'opposite') return;
      var row = { from:(r.fromId && names.get(r.fromId)) || a, to:(r.toId && names.get(r.toId)) || b,
        type:r.type, value:r.value, desc:r.desc };
      if (r.fromId) row.fromId = r.fromId;
      if (r.toId) row.toId = r.toId;
      result.push(row);
    });
  });
  // 老插件把新增的一条 push 给列表时也只经过同一导入器，不写列表副本。
  Object.defineProperty(result, 'push', { value:function() {
    _importFactionRelations(g, Array.prototype.slice.call(arguments));
    return _relationRows.call(g).length;
  } });
  return result;
}
function _bindRelationView(g, publicList) {
  Object.defineProperty(g, 'factionRelations', { configurable:true, enumerable:!!publicList, get:_relationRows });
}
function _hasRelationView(g) {
  var d = Object.getOwnPropertyDescriptor(g, 'factionRelations');
  return !!d && d.get === _relationRows;
}
function clampFactionRelationValue(value) { return Math.max(-100, Math.min(100, value)); }
function _trustBase(n) { return 50 + n * (n < 0 ? 0.25 : 0.5); }
function _hostilityBase(n) { return Math.max(0, -n); }
function _symmetricType(t) {
  return t && !/vassal|overlord|suzerain|tributary|liege|臣|附|贡|宗主|藩/i.test(t) ? t : undefined;
}
function _legacyRelationNumber(raw) {
  var v = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
  return Number.isFinite(v) ? clampFactionRelationValue(v) : undefined;
}
function _bindTradeView(r) {
  // 本回合互市是履历的投影，不是永久通商权。供摘要和旧互市读口共用，不写档。
  Object.defineProperty(r,'tradeOpen',{ configurable:true,get:function() {
    return Array.isArray(this.historicalEvents) && this.historicalEvents.some(function(e) {
      return e && e.type === 'trade' && e.turn === GM.turn;
    });
  }});
}
// 事务深拷贝不带 getter。回滚只复原读口，不重算、不迁档，不改任何可序列化数据。
function _restoreRelationViews(g) {
  var map = g.factionRelationsMap;
  if (!map || Object.prototype.propertyIsEnumerable.call(g,'factionRelations')) return;
  Object.keys(map).forEach(function(a) {
    var row=map[a];
    if (!row || typeof row !== 'object') return;
    Object.keys(row).forEach(function(b) {
      var r=row[b];
      if (r && Array.isArray(r.historicalEvents) && !Object.prototype.propertyIsEnumerable.call(r,'tradeOpen')) _bindTradeView(r);
    });
  });
  _bindRelationView(g,false);
}
function _relationFact(p, record) {
  var value = _legacyRelationNumber(record.value);
  var r = { trust:50, hostility:0, economicTies:10, culturalAffinity:10, kinshipTies:0, territorialDispute:0,
    historicalEvents:[], warsCount:0, spiesTo:0, proxies:[] };
  if (record.basis === 'opposite') r.basis = 'opposite';
  _bindTradeView(r);
  if (p.fromId) r.fromId = p.fromId;
  if (p.toId) r.toId = p.toId;
  if (value !== undefined) {
    r.value = value; r.trust = _trustBase(value); r.hostility = _hostilityBase(value);
  }
  if (typeof record.type === 'string') r.type = record.type;
  var desc = record.desc !== undefined ? record.desc : record.reason;
  if (typeof desc === 'string') r.desc = desc;
  ['trust','hostility','economicTies','culturalAffinity','kinshipTies','territorialDispute','warsCount','spiesTo'].forEach(function(k) {
    if (Number.isFinite(record[k])) r[k] = record[k];
  });
  ['historicalEvents','proxies'].forEach(function(k) {
    if (Array.isArray(record[k])) r[k] = record[k].slice();
  });
  return r;
}
function _putRelation(map, pair, r) {
  if (!Object.prototype.hasOwnProperty.call(map,pair.from)) map[pair.from] = Object.create(null);
  map[pair.from][pair.to] = r;
  return r;
}
function _composeRelationImports(g, list, prior, query) {
  // 预览只组装待查两方的记录；旧键可能已改名，先看格上所载编号。最终仍由 _relationPair 验证。
  var ends=query && new Set([query.from,query.to]);
  if (ends) [query.fromId,query.toId].forEach(function(id) {
    if (id) { ends.add(id); ends.add('id:'+id); }
  });
  function relevant(ref,id) {
    return !ends || (!id && ref && typeof ref==='object') || ends.has(String(id || ref).trim());
  }
  var map = Object.create(null), explicit = new Map(), mirrors = new Map(), old = prior || g.factionRelationsMap;
  var conflicts = [];
  function key(p) { return JSON.stringify([p.from,p.to]); }
  var imports=new Map(), priority=new Set();
  function loadMap(a,b,x,flat) {
    if (!x || typeof x !== 'object') return;
    if (!relevant(a,x.fromId) || !relevant(b,x.toId)) return;
    var p = _relationPair(g,x.fromId ? 'id:'+x.fromId : a,x.toId ? 'id:'+x.toId : b,true);
    if (!p) { conflicts.push({from:a,to:b,reason:'关系端点失效或重名'});return; }
    var k=key(p), pair=imports.get(k) || {p:p};
    pair[flat ? 'flat' : 'nested']=x;
    imports.set(k,pair);
  }
  Object.keys(old || {}).forEach(function(a) {
    var arrow = a.indexOf('->');
    if (arrow > 0) loadMap(a.slice(0,arrow),a.slice(arrow+2),old[a],true);
    else if (old[a] && typeof old[a] === 'object') Object.keys(old[a]).forEach(function(b){ loadMap(a,b,old[a][b]); });
  });
  imports.forEach(function(entry,k) {
    var p=entry.p, n=entry.nested, f=entry.flat, choice=_oldRelationCell(n,f);
    var raw=choice.flatFirst ? Object.assign({},n,f) : Object.assign({},f,n);
    raw.value=choice.value;
    if (choice.prefer) priority.add(k);
    if (n && f && _legacyRelationNumber(n.value)!==undefined && _legacyRelationNumber(f.value)!==undefined &&
        _legacyRelationNumber(n.value)!==_legacyRelationNumber(f.value)) {
      conflicts.push({from:p.from,to:p.to,reason:'旧平键与同向格数值不同',values:[n.value,f.value]});
    }
    _putRelation(map,p,_relationFact(p,raw));
  });
  (list || []).forEach(function(x) {
    if (!x) return;
    if (!relevant(x.from,x.fromId) || !relevant(x.to,x.toId)) return;
    var p = _relationPair(g,x.fromId ? {id:x.fromId,name:x.from} : x.from,x.toId ? {id:x.toId,name:x.to} : x.to,true);
    if (!p) { conflicts.push({from:x.from,to:x.to,reason:'关系端点失效或重名'});return; }
    var k = key(p);
    if (explicit.has(k)) {
      var other = explicit.get(k).record;
      if (x.value !== other.value || x.type !== other.type) conflicts.push({from:p.from,to:p.to,reason:'同向重复且取值不同',values:[other.value,x.value]});
      return;
    }
    explicit.set(k,{pair:p,record:x});
    var back = _oppositePair(p);
    if (x.mirror !== false && x.directional !== true) mirrors.set(key(back),{pair:back,record:{
      type:_symmetricType(x.type),value:_legacyRelationNumber(x.reverseValue) !== undefined ? _legacyRelationNumber(x.reverseValue) : x.value,desc:x.desc
    },given:_legacyRelationNumber(x.reverseValue) !== undefined});
  });
  function merge(item,k) {
    var p = item.pair, r = item.record, before = _relationEntry(map,p);
    if (before && priority.has(k)) {
      // 只对数值或已记种类行使优先权。缺的种类仍可由同向明载或可对称的旧种类补足。
      if (before.type === undefined && typeof r.type === 'string') before.type = r.type;
      if (_legacyRelationNumber(r.value)!==undefined && before.value!==_legacyRelationNumber(r.value)) {
        conflicts.push({from:p.from,to:p.to,reason:'旧表与在用关系不同，保留在用值',values:[before.value,r.value]});
      }
      return;
    }
    var source = Object.assign({},before,r);
    if (before && _legacyRelationNumber(r.value) === undefined) source.value = before.value;
    if (explicit.has(k) || item.given) delete source.basis;
    else source.basis = 'opposite';
    if (before && r.type === undefined) source.type = before.type;
    if (before && r.desc === undefined) source.desc = before.desc;
    _putRelation(map,p,_relationFact(p,source));
  }
  explicit.forEach(merge);
  mirrors.forEach(function(item,k) {
    var oldCell = _relationEntry(map,item.pair);
    if (!explicit.has(k) && (item.given || !oldCell || !Number.isFinite(oldCell.value))) merge(item,k);
  });
  return {map:map,conflicts:conflicts};
}
function _importFactionRelations(g,list,prior) {
  var source=_composeRelationImports(g,list,prior), map=source.map, conflicts=source.conflicts;
  // 最低优先级：私表的有向绝对数值可补空。阴谋留下的是累计增减，不是当前态度。
  (Array.isArray(g.facs) ? g.facs : []).forEach(function(f) {
    if (!f) return;
    var privateRows = f.relations;
    if (privateRows && typeof privateRows === 'object' && !Array.isArray(privateRows)) {
      Object.keys(privateRows).forEach(function(to) {
        var p = _relationPair(g,f,to,true), value = _legacyRelationNumber(privateRows[to]);
        if (!p || value === undefined) {
          conflicts.push({from:f.name,to:to,reason:'旧态度缺数或名册不符',old:privateRows[to]});
          return;
        }
        var cell = _relationEntry(map,p);
        if (cell && Number.isFinite(cell.value)) return;
        _putRelation(map,p,_relationFact(p,Object.assign({},cell,{value:value})));
      });
    } else if (privateRows) conflicts.push({from:f.name,reason:'旧态度格式不明',old:privateRows});
    if (f._factionRelations) conflicts.push({from:f.name,reason:'阴谋增减不能推为绝对态度',old:f._factionRelations});
    delete f.relations; delete f._factionRelations;
    // 剧本里的「盟友」还含未立国的部落或括注。保留可读史料，不凭它造现约。
    ['allies','enemies','neutrals'].forEach(function(field) {
      var names = f[field];
      if (names && (!Array.isArray(names) || names.length)) {
        var label = {allies:'盟友',enemies:'敌对',neutrals:'中立'}[field];
        if (!Array.isArray(f.historicalEvents)) f.historicalEvents = [];
        f.historicalEvents.push({event:'旧载'+label+'（非现约）',impact:Array.isArray(names) ?
          names.map(function(n){return typeof n === 'string' ? n : JSON.stringify(n);}).join('、') : String(names)});
      }
      delete f[field];
    });
  });
  g.factionRelationsMap = map;
  _bindRelationView(g,false);
  _reportRelationIssues(g,conflicts);
  return map;
}
function _reportRelationIssues(g,conflicts) {
  if (conflicts.length) {
    var priorIssues = Array.isArray(g._factionRelationImportIssues) ? g._factionRelationImportIssues : [];
    g._factionRelationImportIssues = priorIssues.concat(conflicts);
  }
}
function syncFactionRelationsFromList(list) {
  if (_hasRelationView(GM) && !list) return GM.factionRelationsMap;
  return _importFactionRelations(GM, list || GM.factionRelations);
}
function normalizeFactionRelationsMap() {
  if (!_hasRelationView(GM)) return syncFactionRelationsFromList(GM.factionRelations);
  return GM.factionRelationsMap;
}
function _readyRelationPair(g,p,source) {
  if (_hasRelationView(g)) return;
  // 旧过回合批次直接传来未绑定战役、两端都无编号的临时名册时，保留原有的匿名批次语义。
  // 公开读写口、已开局世界、读档和显式 sync 均照册内唯一名承接原数，不能在读写之间跳值。
  var unnamed = source === 'endturn' && !g._campaignId && !p.fromId && !p.toId, rows = g.factionRelations;
  if (unnamed && Array.isArray(rows)) rows = rows.filter(function(x) {
    return x && !((x.from === p.from && x.to === p.to) || (x.to === p.from && x.from === p.to));
  });
  _importFactionRelations(g, rows);
  if (unnamed) _bindRelationView(g,true);
}
function _ensureRelationEntry(g,p) {
  var map = g.factionRelationsMap, existing = _relationEntry(map,p);
  if (existing) return existing;
  var reverse = _relationEntry(map,_oppositePair(p));
  var r = _relationFact(p, reverse ? {type:_symmetricType(reverse.type),value:reverse.value} : {});
  // 没有稳定编号的旧接口仍按旧行形状枚举空位；不接受写入，也不入正式档。
  if (Object.prototype.propertyIsEnumerable.call(g,'factionRelations')) {
    Object.defineProperties(r,{
      activeTreaties:{enumerable:true,get:function(){
        return Array.isArray(g.treaties) && g.treaties.length ? TreatySystem.between(p.from,p.to) : [];
      }},
      borderOpen:{enumerable:true,get:function(){return this.activeTreaties.some(function(t){return t.borderOpen === true;});}},
      spiesFrom:{enumerable:true,get:function(){var rev=_relationEntry(map,_oppositePair(p));return rev ? rev.spiesTo : 0;}}
    });
  }
  return _putRelation(map,p,r);
}
function ensureFactionRelation(a,b) {
  var p = _relationPair(GM,a,b);
  if (!p) return null;
  _readyRelationPair(GM,p);
  return _ensureRelationEntry(GM,p);
}
function setFactionRelation(from,to,patch,options) {
  if (!patch) return null;
  var pair = _relationPair(GM,from,to);
  if (!pair) return null;
  var d = patch.delta !== undefined ? patch.delta : patch.relation_delta;
  if (d !== undefined && !Number.isFinite(d) || patch.value !== undefined && !Number.isFinite(patch.value)) return null;
  var delta = d === undefined ? 0 : d;
  var type = patch.type !== undefined ? patch.type : patch.new_type;
  var desc = patch.desc !== undefined ? patch.desc : patch.event || patch.reason;
  if (type !== undefined && typeof type !== 'string' || desc !== undefined && typeof desc !== 'string') return null;
  _readyRelationPair(GM,pair,options && options.source);
  var rel = _ensureRelationEntry(GM,pair);
  var back = options && options.mirror === false ? null : _ensureRelationEntry(GM,_oppositePair(pair));
  [rel,back].forEach(function(r) {
    if (!r) return;
    var old = Number.isFinite(r.value) ? r.value : 0;
    var value = clampFactionRelationValue(patch.value !== undefined ? patch.value : old + delta);
    var newType = r === back ? _symmetricType(type) : type;
    // 一向已封顶的数不再受影响。另一向仍照自身变化，履历只记实际落下的增减。
    if (d && value===old && (newType===undefined || newType===r.type)) return;
    delete r.basis;
    if (patch.value !== undefined || d !== undefined) {
      r.value = value;
      r.trust = Math.max(0, Math.min(100, r.trust + _trustBase(value) - _trustBase(old)));
      r.hostility = Math.max(0, Math.min(100, r.hostility + _hostilityBase(value) - _hostilityBase(old)));
    }
    if (newType !== undefined) r.type = newType;
    if (desc) r.desc = desc;
    if (delta || desc || newType !== undefined) {
      r.historicalEvents.push({ turn:GM.turn, event:desc || newType || 'relation_shift', delta:value-old });
      if (r.historicalEvents.length > 40) r.historicalEvents = r.historicalEvents.slice(-40);
    }
  });
  return rel;
}
function removeFactionRelationsForFaction(ref, world) {
  var g = world || GM;
  if (!g || !ref) return {ok:false,reason:'invalid-faction'};
  var name = String(ref), map = g.factionRelationsMap, id = name.replace(/^id:/,'');
  if (map) {
    delete map[name];
    Object.keys(map).forEach(function(a) {
      if (a.indexOf(name+'->')===0 || a.endsWith('->'+name)) { delete map[a]; return; }
      var cells = map[a];
      if (!cells || typeof cells !== 'object') return;
      Object.keys(cells).forEach(function(b) {
        var r = cells[b];
        if (b===name || r && (r.fromId===id || r.toId===id)) delete cells[b];
      });
    });
  }
  if (!_hasRelationView(g) && Array.isArray(g.factionRelations)) g.factionRelations = g.factionRelations.filter(function(x) {
    return x && x.from !== name && x.to !== name;
  });
  return {ok:true};
}
function _tmFactionStableId(faction) {
  if (!faction || typeof faction !== 'object') return '';
  var raw = faction.id != null ? faction.id : faction.factionId;
  return raw == null ? '' : String(raw).trim();
}

function _tmFactionName(faction) {
  if (!faction || typeof faction !== 'object') return '';
  return String(faction.name || faction.factionName || '').trim();
}

function _tmFactionResolve(world, ref) {
  var list = world && Array.isArray(world.facs) ? world.facs : [];
  if (ref && typeof ref === 'object') {
    if (list.indexOf(ref) >= 0) return ref;
    var objectId = _tmFactionStableId(ref);
    if (objectId) return list.find(function(f) { return _tmFactionStableId(f) === objectId; }) || null;
    ref = _tmFactionName(ref);
  }
  var value = ref == null ? '' : String(ref).trim();
  if (!value) return null;
  var byId = list.filter(function(f) {
    var factionId = _tmFactionStableId(f);
    return factionId && (factionId === value || ('id:' + factionId) === value);
  });
  if (byId.length === 1) return byId[0];
  var byName = list.filter(function(f) { return _tmFactionName(f) === value; });
  return byName.length === 1 ? byName[0] : null;
}

function _tmFactionReferenceMatcher(world, faction) {
  var id = _tmFactionStableId(faction);
  var name = _tmFactionName(faction);
  var sameName = (world.facs || []).filter(function(f) { return _tmFactionName(f) === name; }).length;
  var allowLegacyName = !!name && sameName === 1;
  function scalar(value) {
    if (value == null) return false;
    if (typeof value === 'object') {
      var objectId = _tmFactionStableId(value);
      if (objectId) return !!id && objectId === id;
      return allowLegacyName && _tmFactionName(value) === name;
    }
    var text = String(value).trim();
    if (!text) return false;
    if (id && (text === id || text === 'id:' + id)) return true;
    return allowLegacyName && text === name;
  }
  function record(entry) {
    if (!entry || typeof entry !== 'object') return false;
    var fields = [
      'factionId', 'sourceFactionId', 'targetFactionId', 'attackerId', 'defenderId',
      'attackerFactionId', 'defenderFactionId', 'fromId', 'toId', 'ownerFactionId',
      'faction', 'sourceFaction', 'targetFaction', 'attacker', 'defender', 'enemy',
      'attackerFaction', 'defenderFaction', 'from', 'to', 'sideA', 'sideB',
      'owner', 'ownerFaction', 'controller', 'occupiedBy', 'occupier', 'initiator', 'responder'
    ];
    for (var i = 0; i < fields.length; i++) {
      if (scalar(entry[fields[i]])) return true;
    }
    var arrays = ['parties', 'participants', 'participantIds', 'factions', 'factionIds', 'belligerents'];
    for (var j = 0; j < arrays.length; j++) {
      var values = entry[arrays[j]];
      if (Array.isArray(values) && values.some(scalar)) return true;
    }
    return false;
  }
  return { id: id, name: name, allowLegacyName: allowLegacyName, scalar: scalar, record: record };
}

function _tmFactionClone(value) {
  if (value == null) return value;
  if (typeof deepClone === 'function') return deepClone(value);
  return JSON.parse(JSON.stringify(value));
}

function _tmFactionClearMapRefs(root, matcher, replacement) {
  if (!root || typeof root !== 'object') return root;
  var copy = _tmFactionClone(root);
  var nameFields = {
    faction:1, sourceFaction:1, targetFaction:1, attackerFaction:1, defenderFaction:1,
    owner:1, ownerFaction:1, controller:1, occupiedBy:1, occupier:1
  };
  var idFields = {
    factionId:1, sourceFactionId:1, targetFactionId:1, attackerFactionId:1,
    defenderFactionId:1, ownerFactionId:1, controllerFactionId:1, occupierId:1
  };
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    Object.keys(value).forEach(function(key) {
      var child = value[key];
      if ((nameFields[key] || idFields[key]) && matcher.scalar(child)) {
        if (replacement) value[key] = idFields[key] ? replacement.id : replacement.name;
        else delete value[key];
        if (key === 'occupiedBy') delete value._occupiedTurn;
        return;
      }
      if (child && typeof child === 'object') visit(child);
    });
  }
  visit(copy);
  return copy;
}

// tm-relations 也被独立编辑器加载；成员写口由正式游戏入口在装载时注入，
// 避免关系模块对编辑器未加载的运行时 provider 形成悬空依赖。
var _tmFactionMembershipProvider = null;
function configureFactionMembershipProvider(provider) {
  if (!provider || typeof provider.assignChar !== 'function' || typeof provider.assignArmy !== 'function') {
    return { ok: false, reason: 'invalid-membership-provider' };
  }
  _tmFactionMembershipProvider = provider;
  return { ok: true };
}

function removeFaction(factionRef, options) {
  options = options || {};
  var G = options.world || ((typeof GM !== 'undefined' && GM) ? GM : null);
  if (!G || !Array.isArray(G.facs)) return { ok: false, reason: 'world-unavailable' };
  var faction = _tmFactionResolve(G, factionRef);
  if (!faction) {
    var unresolved = factionRef && typeof factionRef === 'object' ? _tmFactionName(factionRef) : String(factionRef || '').trim();
    var ambiguous = unresolved && G.facs.filter(function(f) { return _tmFactionName(f) === unresolved; }).length > 1;
    if (ambiguous) return { ok: false, reason: 'ambiguous-legacy-faction-name' };
    return { ok: true, alreadyRemoved: true, removed: false };
  }
  var matcher = _tmFactionReferenceMatcher(G, faction);
  if (!matcher.id) return { ok: false, reason: 'missing-stable-id' };
  var replacement = options.transferTo ? _tmFactionResolve(G, options.transferTo) : null;
  if (options.transferTo && (!replacement || replacement === faction)) return { ok: false, reason: 'transfer-faction-not-found' };
  var replacementRef = replacement ? { id: _tmFactionStableId(replacement), name: _tmFactionName(replacement) } : null;
  var before = {
    facs: G.facs.slice(), hadIndices: !!G._indices, activeWars: G.activeWars, activeSieges: G.activeSieges,
    armies: G.armies, treaties: G.treaties, factionRelations: G.factionRelations,
    factionRelationsMap: _tmFactionClone(G.factionRelationsMap), warTruces: G._warTruces,
    pendingAudiences: G._pendingAudiences, negotiations: G._negotiations,
    pendingDiplomaticProposals: G.pendingDiplomaticProposals,
    privatePendingDiplomaticProposals: G._pendingDiplomaticProposals,
    mapData: G.mapData, map: G.map, regions: G.regions, cities: G.cities,
    adminHierarchy: G.adminHierarchy, provinceStats: G.provinceStats,
    provinceToFaction: G._provinceToFaction,
    factionStates: G.facs.map(function(f) {
      return { faction:f, state:_tmFactionClone(f), vassals:f && Object.getOwnPropertyDescriptor(f,'vassals') };
    }),
    charStates: (G.chars || []).map(function(ch) { return { char: ch, state: _tmFactionClone(ch) }; }),
    armyStates: (G.armies || []).map(function(army) { return { army: army, state: _tmFactionClone(army) }; })
  };
  try {
    var membership = _tmFactionMembershipProvider;
    if (!membership || typeof membership.assignChar !== 'function' || typeof membership.assignArmy !== 'function') {
      throw new Error('势力注销缺少统一成员归属入口');
    }
    var removedArmies = (G.armies || []).filter(function(a) { return matcher.record(a); });
    var removedArmyRefs = [];
    removedArmies.forEach(function(a) {
      [a && a.id, a && a.name].forEach(function(v) { if (v != null && String(v)) removedArmyRefs.push(String(v)); });
    });
    G.activeWars = (G.activeWars || []).filter(function(w) { return !matcher.record(w); });
    G.activeSieges = (G.activeSieges || []).filter(function(s) {
      if (matcher.record(s)) return false;
      var siegeArmyRefs = [
        s && s.attackerArmy, s && s.attackerArmyId, s && s.defenderArmy, s && s.defenderArmyId,
        s && s.besiegerArmy, s && s.besiegerArmyId, s && s.garrisonArmy, s && s.garrisonArmyId
      ].filter(function(value) { return value !== undefined && value !== null; }).map(String);
      return !siegeArmyRefs.some(function(value) { return removedArmyRefs.indexOf(value) >= 0; });
    });
    G.armies = options.removeArmies === false
      ? (G.armies || []).map(function(a) {
          if (!matcher.record(a)) return a;
          membership.assignArmy(a, replacementRef ? replacementRef.name : '', {
            reason: options.reason || '势力注销', silent: true, byTurn: G.turn, deferRefresh: true,
            targetFactionId: replacementRef ? replacementRef.id : ''
          });
          return a;
        })
      : (G.armies || []).filter(function(a) { return !matcher.record(a); });
    G.treaties = (G.treaties || []).filter(function(t) { return !matcher.record(t); });
    ['pendingDiplomaticProposals', '_pendingDiplomaticProposals'].forEach(function(field) {
      if (Array.isArray(G[field])) G[field] = G[field].filter(function(p) { return !matcher.record(p); });
    });
    if (Array.isArray(G._pendingAudiences)) {
      G._pendingAudiences = G._pendingAudiences.filter(function(a) { return !matcher.record(a); });
    }
    if (Array.isArray(G._negotiations)) {
      G._negotiations = G._negotiations.filter(function(n) {
        return !matcher.record(n) && !matcher.record(n && n.parties) && !matcher.record(n && n.sourceRef);
      });
    }
    G.facs.forEach(function(other) {
      if (!other || other === faction) return;
      if (Array.isArray(other._incomingProposals)) {
        other._incomingProposals = other._incomingProposals.filter(function(p) { return !matcher.record(p); });
      }
      var strategy = other.aiStrategy;
      if (!strategy || typeof strategy !== 'object') return;
      ['allianceIds', 'grudgeIds', 'enemyIds', 'rivalIds'].forEach(function(field) {
        if (Object.prototype.propertyIsEnumerable.call(strategy,field) && Array.isArray(strategy[field])) strategy[field] = strategy[field].filter(function(v) { return !matcher.scalar(v); });
      });
      if (matcher.allowLegacyName) {
        ['alliances', 'grudges', 'enemies', 'rivals', 'treaties'].forEach(function(field) {
          if (Object.prototype.propertyIsEnumerable.call(strategy,field) && Array.isArray(strategy[field])) strategy[field] = strategy[field].filter(function(v) { return !matcher.scalar(v); });
        });
      }
    });
    (G.chars || []).forEach(function(ch) {
      if (!ch || (!matcher.scalar(ch.factionId) && !matcher.scalar(ch.faction))) return;
      var moved = membership.assignChar(ch, replacementRef ? replacementRef.name : '', { fromFaction: faction,
        reason: options.reason || '势力注销', silent: true, byTurn: G.turn, deferRefresh: true,
        targetFactionId: replacementRef ? replacementRef.id : ''
      });
      if (!moved) throw new Error('成员归属未完成：' + (ch.id || ch.name));
    });
    // 人地另有归属，不代表私约自动继承。旧主亡后先断属，另约另立，不能让征服它的藩属奉自己。
    var released=[];
    G.facs.forEach(function(other) {
      if (!other || other === faction) return;
      if (matcher.scalar(other.liege) || matcher.scalar(other.liegeId)) released.push(other);
      ['overlordId','suzerainId','overlord','suzerain'].forEach(function(field) {
        if (matcher.scalar(other[field])) delete other[field];
      });
      ['vassalIds','allyIds','enemyIds','rivalIds','treatyPartnerIds'].forEach(function(field) {
        if (Object.prototype.propertyIsEnumerable.call(other,field) && Array.isArray(other[field])) other[field] = other[field].filter(function(value) { return !matcher.scalar(value); });
      });
      if (matcher.allowLegacyName) {
        ['vassals','allies','enemies','rivals','treatyPartners'].forEach(function(field) {
          if (Object.prototype.propertyIsEnumerable.call(other,field) && Array.isArray(other[field])) other[field] = other[field].filter(function(value) { return !matcher.scalar(value); });
        });
      }
    });
    // 稳定 ID 记录始终可精确清理；旧姓名键只有在该姓名唯一时才安全删除。
    // 同名不同 ID 时保留无法消歧的旧姓名关系，避免注销甲时误删乙的关系。
    if (!_hasRelationView(G) && Array.isArray(G.factionRelations)) {
      G.factionRelations = G.factionRelations.filter(function(relation) { return !matcher.record(relation); });
    }
    removeFactionRelationsForFaction(matcher.id, G);
    removeFactionRelationsForFaction('id:' + matcher.id, G);
    if (matcher.allowLegacyName) removeFactionRelationsForFaction(matcher.name, G);
    if (G._warTruces && G._warTruces.truces && typeof G._warTruces.truces === 'object') {
      var truceCopy = _tmFactionClone(G._warTruces);
      Object.keys(truceCopy.truces).forEach(function(key) {
        var parts = String(key).split('|');
        if (parts.some(function(part) { return matcher.scalar(part); })) delete truceCopy.truces[key];
      });
      G._warTruces = truceCopy;
    }
    ['mapData', 'map', 'regions', 'cities', 'adminHierarchy', 'provinceStats'].forEach(function(field) {
      if (G[field] && typeof G[field] === 'object') G[field] = _tmFactionClearMapRefs(G[field], matcher, replacementRef);
    });
    if (G._provinceToFaction && typeof G._provinceToFaction === 'object') {
      var provinceOwners = _tmFactionClone(G._provinceToFaction);
      Object.keys(provinceOwners).forEach(function(key) {
        if (!matcher.scalar(provinceOwners[key])) return;
        if (replacementRef) provinceOwners[key] = replacementRef.name;
        else delete provinceOwners[key];
      });
      G._provinceToFaction = provinceOwners;
    }
    G.facs = G.facs.filter(function(f) { return f !== faction; });
    released.forEach(function(f) {
      TM.Vassals.release(G,f,typeof P!=='undefined' ? P : {});
    });
    if (typeof removeFromIndex === 'function' && (!options.world || (typeof GM !== 'undefined' && G === GM))) removeFromIndex('fac', matcher.name);
    if (typeof buildIndices === 'function' && (!options.world || (typeof GM !== 'undefined' && G === GM))) buildIndices();
    delete G._facIndex;
    return {
      ok: true, removed: true, factionId: matcher.id, factionName: matcher.name,
      warsRemoved: before.activeWars && before.activeWars.length ? before.activeWars.length - G.activeWars.length : 0,
      armiesRemoved: removedArmies.length
    };
  } catch (error) {
    G.facs = before.facs;
    G.activeWars = before.activeWars; G.activeSieges = before.activeSieges;
    G.armies = before.armies; G.treaties = before.treaties;
    if (!_hasRelationView(G)) G.factionRelations = before.factionRelations;
    G.factionRelationsMap = before.factionRelationsMap;
    if (_hasRelationView(G)) _restoreRelationViews(G);
    G._warTruces = before.warTruces; G._pendingAudiences = before.pendingAudiences;
    G._negotiations = before.negotiations;
    G.pendingDiplomaticProposals = before.pendingDiplomaticProposals;
    G._pendingDiplomaticProposals = before.privatePendingDiplomaticProposals;
    G.mapData = before.mapData; G.map = before.map; G.regions = before.regions; G.cities = before.cities;
    G.adminHierarchy = before.adminHierarchy; G.provinceStats = before.provinceStats;
    G._provinceToFaction = before.provinceToFaction;
    before.factionStates.forEach(function(entry) {
      if (!entry.faction) return;
      Object.keys(entry.faction).forEach(function(key) { delete entry.faction[key]; });
      // 断属可能刚把旧名单变成只读视图；回滚须恢复原来的描述符与键序，不把旧值写进 getter。
      delete entry.faction.vassals;
      if (entry.vassals && !entry.vassals.enumerable) Object.defineProperty(entry.faction,'vassals',entry.vassals);
      Object.keys(entry.state || {}).forEach(function(key) { entry.faction[key] = _tmFactionClone(entry.state[key]); });
    });
    before.charStates.forEach(function(entry) {
      if (!entry.char) return;
      Object.keys(entry.char).forEach(function(key) { delete entry.char[key]; });
      Object.keys(entry.state || {}).forEach(function(key) { entry.char[key] = _tmFactionClone(entry.state[key]); });
    });
    before.armyStates.forEach(function(entry) {
      if (!entry.army) return;
      Object.keys(entry.army).forEach(function(key) { delete entry.army[key]; });
      Object.keys(entry.state || {}).forEach(function(key) { entry.army[key] = _tmFactionClone(entry.state[key]); });
    });
    try {
      if (before.hadIndices && G === GM) buildIndices();
      else if (typeof invalidateGameIndices === 'function') invalidateGameIndices(G, null);
      delete G._facIndex;
    } catch (_indexRollbackError) {
      if (typeof TM !== 'undefined' && TM.errors && typeof TM.errors.captureSilent === 'function') {
        TM.errors.captureSilent(_indexRollbackError, '势力注销回滚索引失效');
      }
    }
    if (typeof TM !== 'undefined' && TM.errors && typeof TM.errors.capture === 'function') {
      TM.errors.capture(error, '势力注销事务失败');
    }
    return { ok: false, reason: 'remove-failed', error: error };
  }
}

/**
 * 应用一次势力互动
 */
function applyFactionInteraction(facA, facB, type, extra) {
  extra = extra || {};
  var def = FACTION_INTERACTION_TYPES[type];
  if (!def) return false;
  var rAB = ensureFactionRelation(facA, facB);
  var rBA = ensureFactionRelation(facB, facA);
  if (!rAB || !rBA) return false;
  var turn = GM.turn || 1;
  // 应用效果（双向对称）
  var eff = def.effect || {};
  ['trust','hostility','economicTies','culturalAffinity','kinshipTies','territorialDispute'].forEach(function(k) {
    if (eff[k] !== undefined) {
      rAB[k] = Math.max(-100, Math.min(100, (rAB[k] || 0) + eff[k]));
      rBA[k] = Math.max(-100, Math.min(100, (rBA[k] || 0) + eff[k]));
    }
  });
  // 资源/领土后果（#25·外交真后果接通）：抽象六维之外·赔款/朝贡/互市/并吞落真国库与领土·额由对方势力 strength 派生·EB 留痕·国库只在玩家为一方时动
  _applyDiploResourceConsequence(facA, facB, type, extra);
  // 战争计数
  if (type === 'declare_war') { rAB.warsCount = (rAB.warsCount||0) + 1; rBA.warsCount = rAB.warsCount; }
  // 历史事件
  var hEntry = {
    turn: turn,
    event: extra.description || def.label,
    type: def.historyType || type,
    impact: (eff.trust || 0) - (eff.hostility || 0),
    initiator: facA,
    target: facB
  };
  rAB.historicalEvents.push(hEntry);
  rBA.historicalEvents.push(hEntry);
  // 限制长度
  if (rAB.historicalEvents.length > 40) rAB.historicalEvents = rAB.historicalEvents.slice(-40);
  if (rBA.historicalEvents.length > 40) rBA.historicalEvents = rBA.historicalEvents.slice(-40);
  // 条约记录
  // 真实条约只认 TreatySystem；互动本身不授予互防权。
  if (type === 'proxy_war' && extra.viaProxy) {
    rAB.proxies.push({ via: extra.viaProxy, action: extra.action || '', sinceTurn: turn });
    rBA.proxies.push({ via: extra.viaProxy, action: extra.action || '', sinceTurn: turn });
  }
  // 细作
  if (type === 'spy_infiltration') rAB.spiesTo = (rAB.spiesTo || 0) + 1;
  return true;
}

// ── #25·外交资源/领土后果 ──────────────────────────────────────────
// 国库=玩家帑廪·仅当玩家为交互一方时动国库(FiscalEngine spend/add)·两 AI 势力间则动其抽象 faction.money/strength
function _diploFindFac(name) {
  if (!name || typeof GM === 'undefined' || !Array.isArray(GM.facs)) return null;
  return GM.facs.find(function(f){ return f && f.name === name; }) || null;
}
function _diploPlayerFac() {
  var side = _tmPlayerFaction(GM, P);
  return side ? side.name : null;
}
function _diploTributeAmt(otherStrength) {
  var s = Math.max(20, Math.min(200, Number(otherStrength) || 50));
  return { money: Math.round(Math.max(8000, Math.min(120000, s * 600))), cloth: Math.round(Math.max(0, Math.min(8000, s * 40))) };
}
function _applyDiploResourceConsequence(facA, facB, type, extra) {
  if (type !== 'pay_indemnity' && type !== 'demand_tribute' && type !== 'pay_tribute' && type !== 'open_market' && type !== 'annex_vassal' && type !== 'recognize_independence') return;
  var player = type === 'recognize_independence' || type === 'annex_vassal' ? null : _diploPlayerFac();
  var fA = _diploFindFac(facA), fB = _diploFindFac(facB);
  function strOf(f){ return Math.max(20, Math.min(200, (f && Number(f.strength)) || 50)); }
  function eb(txt){ if (typeof addEB === 'function') { try { addEB('外交', txt); } catch(_){} } }
  function spend(amts, tag){ if (typeof FiscalEngine !== 'undefined' && FiscalEngine.spendFromGuoku) { try { FiscalEngine.spendFromGuoku(amts, tag); } catch(_){} } }
  function add(amts, tag){ if (typeof FiscalEngine !== 'undefined' && FiscalEngine.addToGuoku) { try { FiscalEngine.addToGuoku(amts, tag); } catch(_){} } }
  function absMoney(f, d){ if (f) f.money = (Number(f.money) || 0) + d; }

  if (type === 'pay_indemnity') {            // facA 向 facB 赔款·额由收方 facB 实力派生
    var a1 = _diploTributeAmt(strOf(fB)).money;
    if (facA === player) { spend({ money: a1 }, '赔款·' + facB); eb('向' + facB + '赔款 ' + a1 + ' 两·出帑'); }
    else if (facB === player) { add({ money: a1 }, '赔款·' + facA); eb(facA + '赔款 ' + a1 + ' 两·入帑'); }
    else { absMoney(fA, -a1); absMoney(fB, a1); }
  } else if (type === 'demand_tribute') {     // facA 索贡(收)·额由纳方 facB 实力派生
    var t1 = _diploTributeAmt(strOf(fB));
    if (facA === player) { add(t1, '朝贡·' + facB); eb(facB + '纳贡 ' + t1.money + ' 两' + (t1.cloth?('·布'+t1.cloth+'匹'):'') + '·入帑'); }
    else if (facB === player) { spend(t1, '岁币·' + facA); eb('纳' + facA + '岁币 ' + t1.money + ' 两·出帑'); }
    else { absMoney(fB, -t1.money); absMoney(fA, t1.money); }
  } else if (type === 'pay_tribute') {        // facA 献贡(付)·额由受方 facB 实力派生
    var t2 = _diploTributeAmt(strOf(fB));
    if (facA === player) { spend(t2, '岁币·' + facB); eb('献' + facB + '岁币 ' + t2.money + ' 两·出帑'); }
    else if (facB === player) { add(t2, '朝贡·' + facA); eb(facA + '献贡 ' + t2.money + ' 两·入帑'); }
    else { absMoney(fA, -t2.money); absMoney(fB, t2.money); }
  } else if (type === 'open_market') {        // 互市:即期通商红利入账(随对方实力)·玩家方才动国库
    var bonus = Math.round(_diploTributeAmt(strOf(fB)).money * 0.3);
    if (facA === player || facB === player) { var other = (facA === player) ? facB : facA; add({ money: bonus }, '互市·' + other); eb('与' + other + '开互市·通商之利 ' + bonus + ' 两入帑'); }
    // 互市以即期收益和互动履历为准，不另开永久布尔。
  } else if (type === 'annex_vassal') {       // 并吞:被吞 facB 领土/兵并入 facA·标 absorbed(原 effect:{} 空)
    if (fB) {
      if (fA && Array.isArray(fB.provinceIds)) fA.provinceIds = (fA.provinceIds || []).concat(fB.provinceIds);
      if (fA) fA.strength = (Number(fA.strength) || 0) + Math.round((Number(fB.strength) || 0) * 0.6);
      fB._absorbedBy = facA; fB._absorbedTurn = (typeof GM !== 'undefined' && GM.turn) || 0; fB.strength = 0; fB.provinceIds = [];
      eb(facA + '并吞' + facB + '·其疆土部众归并');
    }
  } else if (type === 'recognize_independence') {  // 承认独立:facB 脱离附庸(领土留其自身)·宗藩经封臣那本解(宗主只记 liege 一处)，facA 不是它宗主的只记承认
    if (fB) {
      var freed = fB.liege === facA && typeof breakVassalage === 'function' && breakVassalage(facB) === true;
      fB._independentTurn = (typeof GM !== 'undefined' && GM.turn) || 0; eb(facA + '承认' + facB + '独立' + (freed ? '·解除附庸' : ''));
    }
  }
}

/**
 * 势力关系摘要（供 prompt 注入）
 */
function summarizeFactionRelation(facA, facB) {
  var r = getFactionRelation(facA, facB);
  if (!r) return '';
  var parts = [];
  parts.push(facA + '→' + facB);
  if (r.trust > 70) parts.push('信');
  else if (r.trust < 30) parts.push('疑');
  if (r.hostility > 50) parts.push('敌');
  if (r.economicTies > 50) parts.push('贸');
  if (r.tradeOpen) parts.push('本回合已互市');
  if (r.kinshipTies > 20) parts.push('姻');
  if (r.culturalAffinity > 40) parts.push('文');
  if (r.territorialDispute > 40) parts.push('疆');
  if (r.warsCount > 0) parts.push('战'+r.warsCount+'次');
  if (r.spiesTo > 0) parts.push('细作'+r.spiesTo);
  if (r.proxies && r.proxies.length) parts.push('代理'+r.proxies.length);
  if (r.historicalEvents && r.historicalEvents.length > 0) {
    var _recent = r.historicalEvents.slice(-2).map(function(e) { return 'T'+e.turn+':'+(e.event||e.type).substring(0,20); }).join(';');
    parts.push('[史:'+_recent+']');
  }
  return parts.join(' ');
}

// 导出
if (typeof window !== 'undefined') {
  window.NPC_RELATION_LABELS = NPC_RELATION_LABELS;
  window.CONFLICT_LEVELS = CONFLICT_LEVELS;
  window.NPC_INTERACTION_TYPES = NPC_INTERACTION_TYPES;
  window.FACTION_INTERACTION_TYPES = FACTION_INTERACTION_TYPES;
  window.ensureCharRelation = ensureCharRelation;
  window.applyNpcInteraction = applyNpcInteraction;
  window.decayConflictLevels = decayConflictLevels;
  window.inheritBloodFeuds = inheritBloodFeuds;
  window.getTopRelations = getTopRelations;
  window.summarizeRelation = summarizeRelation;
  window.factionRelationValue = factionRelationValue;
  window.factionRelationType = factionRelationType;
  window.getFactionRelation = getFactionRelation;
  window.ensureFactionRelation = ensureFactionRelation;
  window.applyFactionInteraction = applyFactionInteraction;
  window.summarizeFactionRelation = summarizeFactionRelation;
  window.normalizeFactionRelationsMap = normalizeFactionRelationsMap;
  window.syncFactionRelationsFromList = syncFactionRelationsFromList;
  window.findFactionRelationRecord = findFactionRelationRecord;
  window.setFactionRelation = setFactionRelation;
  window.removeFactionRelationsForFaction = removeFactionRelationsForFaction;
  window.removeFactionRelationsFor = removeFactionRelationsForFaction;
  window.TM = window.TM || {};
  window.TM.Factions = window.TM.Factions || {};
  window.TM.WorldRestoreViews = window.TM.WorldRestoreViews || {};
  window.TM.WorldRestoreViews.relations = _restoreRelationViews;
  window.TM.Factions.getRelation = getFactionRelation;
  window.TM.Factions.importRelations = _importFactionRelations;
  window.TM.Factions.ensureRelation = ensureFactionRelation;
  window.TM.Factions.setRelation = setFactionRelation;
  window.TM.Factions.syncRelationsFromList = syncFactionRelationsFromList;
  window.TM.Factions.removeRelationsForFaction = removeFactionRelationsForFaction;
  window.TM.Factions.configureMembershipProvider = configureFactionMembershipProvider;
  window.TM.Factions.removeFaction = removeFaction;
}
