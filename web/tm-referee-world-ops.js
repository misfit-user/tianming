// tm-referee-world-ops.js — 裁判完整 Harness 世界探索、全局检索、分页查读、会话差异与结构化编辑引擎
//
// 职责：
//   1. 全世界无白名单探索：explore(ls)、search(有界全量递归 grep，保全文锚定语义并标注不完整)、readPath(分页/限深 read)、formatDiff(会话改动账 diff)。
//   2. 完整结构化编辑引擎（applyEdit）：在实体层统一守护核心账不变量、玩家身份镜像与旧子树完整性的前提下，
//      支持对任意非禁区世界路径、新可选属性、自定义剧本状态与 GM.customLedgers 执行原子级 set/delta/merge/push/remove，
//      绝不退回逐字段白名单，绝不放松旧版传统 LLM（applyAITurnChanges / tm-ai-change-pathutils.js）的既有写回门禁。
//   3. 动态结构化账册（GM.customLedgers）：允许裁判随时创建/维护新的结构化名录或表册（array/object），
//      与 TM.Referee.Measures 共享统一数据契约、公开凭据核验与历史限知防泄护栏（_secretGuard）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var CODE_LIKE_RE = /\bfunction(?:\s+[A-Za-z_$][\w$]*)?\s*\(|=>|<script\b|\beval\s*\(|\bnew\s+Function\b|\bimport\s*\(|\brequire\s*\(|\bjavascript\s*:|\bdocument\.cookie\b|\blocalStorage\b|\bipcRenderer\b|\belectronAPI\b/i;
  var PROTO_KEY_RE = /^(?:__proto__|prototype|constructor)$/i;
  var CREDENTIAL_KEY_RE = /^(?:api[_-]?key|secret[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|private[_-]?key|client[_-]?secret|password|passwd|pwd|credentials?|authorization|cookie|session[_-]?token|x[_-]?api[_-]?key)$/i;
  var CREDENTIAL_PARENT_RE = /^(?:ai|api|auth|oauth|llm|provider|providers|relay|proxy|account|session|headers)$/i;
  var CREDENTIAL_CHILD_RE = /^(?:key|keys|token|tokens|secret|secrets|auth|authorization|cookie|headers|proxyKey|relayKey|fallbackKey|secondaryKey|primaryKey|masterKey)$/i;

  var LEDGER_DEFAULT_CAP = 40;
  var LEDGER_MAX_CAP = 100;
  var LEDGER_NAME_MAX = 32;
  var LEDGER_DESC_MAX = 200;
  var LEDGER_PUBLIC_DESC_MAX = 160;
  var LEDGER_REASON_MAX = 200;
  var LEDGER_MAX_BYTES = 65536;
  var LEDGER_MAX_ARRAY = 500;
  var LEDGER_MAX_KEYS = 200;
  var EDIT_MAX_DEPTH = 6;
  var EDIT_MAX_BYTES = 32768;
  var EDIT_MAX_ARRAY = 500;

  var SECRET_SHINGLE_LEN = 8;
  var SECRET_GUARD_MAX_TITLES = 1024;
  var SECRET_GUARD_MAX_PHRASES = 2048;
  var SECRET_GUARD_MAX_SHINGLES = 4096;
  var SECRET_GUARD_MAX_SHORT_PHRASES = 512;

  var SKIP_GEOMETRY_KEYS = {
    polygon: 1, polygons: 1, coords: 1, coordinates: 1, geometry: 1,
    svgPath: 1, pixels: 1, tileCache: 1, bitmap: 1, base64: 1,
    portraitData: 1, imageData: 1, pathD: 1
  };
  var SKIP_INTERNAL_SEARCH_KEYS = {
    _indices: 1, _aiTelemetry: 1, _subcallTimings: 1, _rawMapBackup: 1,
    _memoryArchiveFull: 1, _historyIndex: 1, _saveSnapshotCache: 1
  };
  var CORE_ENTITY_ARRAYS = {
    chars: 1, allCharacters: 1, facs: 1, factions: 1, armies: 1, parties: 1, classes: 1, items: 1
  };
  var CORE_ROOT_COLLECTIONS = {
    chars: 1, allCharacters: 1, facs: 1, factions: 1, armies: 1, parties: 1, classes: 1, items: 1,
    adminHierarchy: 1, officeTree: 1, officeChanges: 1, vars: 1, customLedgers: 1,
    culturalWorks: 1, letters: 1, activeSchemes: 1, regionMap: 1, provinceStats: 1,
    mapData: 1, map: 1, evtLog: 1, news: 1, knows: 1, timeline: 1,
    memorials: 1, activeEdicts: 1, currentIssues: 1, activeProjects: 1,
    activeDisasters: 1, activeWars: 1, treaties: 1, shijiHistory: 1,
    qijuHistory: 1, biannianItems: 1, conv: 1, commandOrders: 1,
    turnChanges: 1, guoku: 1, neitang: 1, neiku: 1, minxin: 1,
    population: 1, corruption: 1, huangwei: 1, huangquan: 1,
    eraState: 1, globalState: 1, affinityMap: 1, factionRelations: 1,
    factionRelationsMap: 1, harem: 1, families: 1, playerDecisions: 1,
    memoryArchive: 1, renli: 1, startContext: 1, playerInfo: 1,
    playerCharacterId: 1, playerCharId: 1, currentPlayerCharacterId: 1,
    playerFactionId: 1, playerName: 1, eraName: 1, startYear: 1,
    year: 1, month: 1, day: 1, running: 1, busy: 1, saveName: 1,
    clock: 1, simDay: 1, turn: 1, sid: 1, conf: 1, ai: 1
  };
  var PLAYER_IDENTITY_TOP_KEYS = {
    playerCharacterId: 1, playerCharId: 1, currentPlayerCharacterId: 1,
    playerFactionId: 1, playerName: 1, playerInfo: 1, startContext: 1, _possessMeta: 1
  };
  var STRUCTURAL_ARRAY_KEYS = {
    divisions: 1, children: 1, subRegions: 1, subdivisions: 1, subs: 1,
    positions: 1, departments: 1, regions: 1
  };
  var LEDGER_META_KEYS = {
    name: 1, kind: 1, description: 1, owner: 1, reason: 1, originKind: 1,
    createdTurn: 1, updatedTurn: 1, visibility: 1, sourceVisibility: 1,
    sourceMatterId: 1, publishedByMatterId: 1, publicBasis: 1, publicDescription: 1,
    hidden: 1, private: 1, secret: 1
  };
  var LEDGER_VISIBILITY_KEYS = {
    visibility: 1, sourceVisibility: 1, publicDescription: 1, publicBasis: 1,
    hidden: 1, private: 1, secret: 1
  };

  // 各核心实体的直接受控字段（仅约束该实体自身的直接属性，不拦截实体下挂载的自定义子记录里的 name/id 等普通字段）
  var ENTITY_PROTECTED_FIELDS = {
    char: {
      id: 1, name: 1, isPlayer: 1, factionId: 1, faction: 1, alive: 1, dead: 1, deposed: 1,
      loyalty: 1, ambition: 1, stress: 1, intelligence: 1, valor: 1, military: 1,
      administration: 1, management: 1, charisma: 1, diplomacy: 1, benevolence: 1, legitimacy: 1,
      location: 1, regionId: 1, mapRegionId: 1, locationRegionId: 1,
      personalGoals: 1, personalGoal: 1, titles: 1, role: 1, office: 1, officeId: 1, officialPosition: 1, officialTitle: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    },
    fac: {
      id: 1, name: 1, isPlayer: 1, leader: 1, leaderId: 1, leaderCharacterId: 1,
      coLeader: 1, coLeaderId: 1, heir: 1, heirId: 1,
      strength: 1, economy: 1, succession: 1, liege: 1, relationType: 1, tributeRate: 1,
      treasury: 1, capital: 1, capitalRegionId: 1, capitalId: 1, alive: 1, fallen: 1, eliminated: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    },
    army: {
      id: 1, name: 1, faction: 1, factionId: 1, commander: 1, commanderId: 1,
      morale: 1, training: 1, supply: 1, loyalty: 1, soldiers: 1, destination: 1, location: 1, garrison: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    },
    party: {
      id: 1, name: 1, faction: 1, factionId: 1, leader: 1, leaderId: 1,
      influence: 1, cohesion: 1, agenda: 1, goals: 1, alliedWith: 1, conflictWith: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    },
    'class': {
      id: 1, name: 1, faction: 1, factionId: 1, influence: 1, demands: 1, new_demands: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    },
    item: {
      id: 1, name: 1, owner: 1, ownerId: 1, acquired: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    },
    officeNode: {
      id: 1, name: 1, holder: 1, holderId: 1, actualHolders: 1, actualHolderIds: 1, deputy: 1, deputyId: 1,
      departments: 1, positions: 1, children: 1, subs: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    },
    regionNode: {
      id: 1, name: 1, mapRegionId: 1, regionId: 1,
      governor: 1, governorId: 1, governorName: 1, officialPosition: 1,
      faction: 1, factionId: 1, owner: 1, ownerId: 1, currentOwner: 1, controller: 1,
      population: 1, minxin: 1,
      divisions: 1, children: 1, subRegions: 1, subdivisions: 1, subs: 1, regions: 1,
      originKind: 1, visibility: 1, sourceVisibility: 1, publicBasis: 1, publicDescription: 1, hidden: 1, private: 1, secret: 1
    }
  };

  var PRESET_CULTURAL_PROTECTED_FIELDS = {
    id: 1, title: 1, name: 1, author: 1, creator: 1, content: 1, text: 1,
    preview: 1, background: 1, narrativeContext: 1, description: 1
  };

  var PROTECTED_ROOT_REASONS = {
    guoku: '国库/内帑属财政原账，不可经任意改直写；请走财政写口或报缺口（reportGap）',
    neitang: '国库/内帑属财政原账，不可经任意改直写；请走财政写口或报缺口（reportGap）',
    neiku: '国库/内帑属财政原账，不可经任意改直写；请走财政写口或报缺口（reportGap）',
    minxin: '这是聚合量（全国民心），不可经任意改直写；请改对应地块民心或走专门写口',
    population: '这是聚合量（全国人口/户籍），不可经任意改直写；请以叶州户籍为准（调用 populationLoss 等地方写口）',
    corruption: '这是聚合量（全局吏治/腐败），不可经任意改直写；请改具体部门或走专门写口',
    huangwei: '皇威/皇权属全局聚合势态，不可经任意改直写；请走专门写口或报缺口（reportGap）',
    huangquan: '皇威/皇权属全局聚合势态，不可经任意改直写；请走专门写口或报缺口（reportGap）',
    eraState: '朝代稳定属全局势态，不可经任意改直写；请改用 eraStability 写口',
    timeline: '时间线属排期账本，不可经任意改直写；请改用 timeline 或 case_review 写口',
    news: '三层消息与所知账本有专门传播与知情门禁，不可经任意改直写；请改用 message 写口',
    knows: '三层消息与所知账本有专门传播与知情门禁，不可经任意改直写；请改用 message 写口',
    evtLog: '事件簿/史录/对话账本不可经任意改直写；公开事件与风闻请改用 message 写口，自建账册请用 createLedger',
    shijiHistory: '事件簿/史录/对话账本不可经任意改直写；公开事件与风闻请改用 message 写口，自建账册请用 createLedger',
    qijuHistory: '事件簿/史录/对话账本不可经任意改直写；公开事件与风闻请改用 message 写口，自建账册请用 createLedger',
    biannianItems: '事件簿/史录/对话账本不可经任意改直写；公开事件与风闻请改用 message 写口，自建账册请用 createLedger',
    conv: '事件簿/史录/对话账本不可经任意改直写；公开事件与风闻请改用 message 写口，自建账册请用 createLedger',
    affinityMap: '亲疏/战和/盟约属专门账本，不可经任意改直写；请改用 affinity 或 diplomacy 写口',
    factionRelations: '亲疏/战和/盟约属专门账本，不可经任意改直写；请改用 affinity 或 diplomacy 写口',
    factionRelationsMap: '亲疏/战和/盟约属专门账本，不可经任意改直写；请改用 affinity 或 diplomacy 写口',
    activeWars: '亲疏/战和/盟约属专门账本，不可经任意改直写；请改用 affinity 或 diplomacy 写口',
    treaties: '亲疏/战和/盟约属专门账本，不可经任意改直写；请改用 affinity 或 diplomacy 写口',
    letters: '鸿雁书信属专门驿递账本，不可经任意改直写',
    activeSchemes: '阴谋暗流账本不可经任意改直写',
    memorials: '奏疏账本不可经任意改直写',
    activeEdicts: '诏令账本不可经任意改直写',
    commandOrders: '军令承接账本不可经任意改直写；请改用专门军令写口',
    clock: '玩家身份、系统时钟、回合与全局配置不可经任意改直写',
    startContext: '玩家身份、系统时钟、回合与全局配置不可经任意改直写',
    playerInfo: '玩家身份、系统时钟、回合与全局配置不可经任意改直写',
    _possessMeta: '玩家身份、系统时钟、回合与全局配置不可经任意改直写',
    conf: '玩家身份、系统时钟、回合与全局配置不可经任意改直写',
    ai: '玩家身份、系统时钟、回合与全局配置不可经任意改直写'
  };

  // 与 tm-referee-write-fallback.js 共享的多表引擎不变量红线（用于纯路径预检；真实编辑同时在实体层全形式校验）
  var GUARD_RULES = [
    { re: /^minxin(?:\.(?:trueIndex|value|perceivedIndex|overall|index))?$/i,
      reason: PROTECTED_ROOT_REASONS.minxin },
    { re: /^population(?:\.(?:national(?:\.|$)|total$|registered$|fugitives$|hiddenCount$)|$)/i,
      reason: PROTECTED_ROOT_REASONS.population },
    { re: /^corruption(?:\.(?:trueIndex|overall|perceivedIndex|value|index))?$/i,
      reason: PROTECTED_ROOT_REASONS.corruption },
    { re: /^(?:guoku|neitang|neiku)(?:\.|$)/i,
      reason: PROTECTED_ROOT_REASONS.guoku },
    { re: /^(?:huangwei|huangquan)(?:\.|$)/i,
      reason: PROTECTED_ROOT_REASONS.huangwei },
    { re: /^eraState(?:\.|$)/i,
      reason: PROTECTED_ROOT_REASONS.eraState },
    { re: /^globalState\.taxPressure(?:\.|$)/i,
      reason: '全局税压属全局势态，不可经任意改直写；请改用 taxPressure 写口' },
    { re: /^timeline(?:\.|$)/i,
      reason: PROTECTED_ROOT_REASONS.timeline },
    { re: /^(?:news|knows)(?:\.|$)/i,
      reason: PROTECTED_ROOT_REASONS.news },
    { re: /^(?:evtLog|shijiHistory|qijuHistory|biannianItems|conv)(?:\.|$)/i,
      reason: PROTECTED_ROOT_REASONS.evtLog },
    { re: /^(?:affinityMap|factionRelations|factionRelationsMap|activeWars|treaties|letters|activeSchemes|memorials|activeEdicts|commandOrders)(?:\.|$)/i,
      reason: '亲疏/战和/盟约/书信/奏疏/军令属专门账本，不可经任意改直写；请改用对应专门写口' },
    { re: /^(?:chars|allCharacters)\.[^.]+\.(?:loyalty|ambition|stress|intelligence|valor|military|administration|management|charisma|diplomacy|benevolence|legitimacy|location|regionId|mapRegionId|locationRegionId|personalGoals|personalGoal|titles|isPlayer|id|name|faction|factionId|alive|dead|deposed|role|office|officeId|officialPosition)(?:\.|$)/i,
      reason: '人物身份、心性、所在、目标、官爵已有专门写口 person，不可经任意改绕过' },
    { re: /^armies\.[^.]+\.(?:id|name|morale|training|supply|loyalty|soldiers|destination|location|garrison|faction|factionId|commander|commanderId)(?:\.|$)/i,
      reason: '军队身份、数值与调防已有专门写口 army，不可经任意改绕过' },
    { re: /^(?:facs|factions)\.[^.]+\.(?:id|name|isPlayer|leader|leaderId|leaderCharacterId|coLeader|coLeaderId|heir|heirId|strength|economy|succession|liege|relationType|tributeRate|treasury|capital|capitalRegionId|capitalId|alive|fallen|eliminated)(?:\.|$)/i,
      reason: '势力身份、首领、消长、继承与宗藩已有专门写口 fortune、succession、diplomacy，不可经任意改绕过' },
    { re: /^parties\.[^.]+\.(?:id|name|faction|factionId|leader|leaderId|influence|cohesion|agenda|goals|alliedWith|conflictWith)(?:\.|$)/i,
      reason: '党派属性已有专门写口 partyFortune、partyAgenda、partyBond、partyChief，不可经任意改绕过' },
    { re: /^classes\.[^.]+\.(?:id|name|faction|factionId|influence|demands|new_demands)(?:\.|$)/i,
      reason: '阶层属性已有专门写口 classInfluence、classDemand、classAlert，不可经任意改绕过' },
    { re: /^items\.[^.]+\.(?:id|name|owner|ownerId|acquired)(?:\.|$)/i,
      reason: '物品易手已有专门写口 item，不可经任意改绕过' },
    { re: /^officeTree(?:\.|$).*\.(?:holder|holderId|actualHolders|actualHolderIds|deputy|deputyId)(?:\.|$)/i,
      reason: '官职任职归属已有专门写口 office，不可经任意改绕过' },
    { re: /^(?:adminHierarchy|regionMap|provinceStats|mapData|map)(?:\.|$).*\.(?:governor|governorId|governorName|officialPosition)(?:\.|$)/i,
      reason: '地方长官任免已有专门写口 office，不可经任意改绕过' },
    { re: /^(?:playerCharacterId|playerCharId|currentPlayerCharacterId|playerFactionId|playerName|playerInfo|eraName|startYear|year|month|day|running|busy|saveName|turn|simDay|clock|startContext|sid|conf|ai)(?:\.|$)/i,
      reason: PROTECTED_ROOT_REASONS.clock }
  ];

  function str(v) { return v == null ? '' : String(v).trim(); }
  function pathUtils() { return TM.AIChange && TM.AIChange.PathUtils ? TM.AIChange.PathUtils : null; }
  function isScalar(v) { return v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean'; }
  function isPlainObject(v) {
    if (!v || Object.prototype.toString.call(v) !== '[object Object]') return false;
    var proto = Object.getPrototypeOf(v);
    return proto === null || !!(proto && Object.prototype.hasOwnProperty.call(proto, 'constructor') &&
      typeof proto.constructor === 'function' && proto.constructor.name === 'Object');
  }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function clip(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) + '…（共 ' + s.length + ' 字）' : s;
  }
  function hasOwn(obj, k) { return !!(obj && Object.prototype.hasOwnProperty.call(obj, k)); }

  function isCredentialKey(keyName, parentSeg, inCredCtx) {
    var k = str(keyName);
    if (!k) return false;
    if (CREDENTIAL_KEY_RE.test(k)) return true;
    var hasCredParent = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (hasCredParent && CREDENTIAL_CHILD_RE.test(k)) return true;
    return false;
  }

  function tokenRawValue(tok) {
    if (tok && typeof tok === 'object') return tok.value;
    return tok;
  }

  function tokenStr(tok) {
    var v = tokenRawValue(tok);
    return v == null ? '' : String(v);
  }

  function isSensitivePath(segs) {
    if (!Array.isArray(segs)) return false;
    var inCredCtx = false;
    for (var i = 0; i < segs.length; i++) {
      var sg = tokenStr(segs[i]);
      var prev = i > 0 ? tokenStr(segs[i - 1]) : '';
      if (isCredentialKey(sg, prev, inCredCtx)) return true;
      if (CREDENTIAL_PARENT_RE.test(sg)) inCredCtx = true;
    }
    return false;
  }

  function segmentsInCredContext(segs) {
    if (!Array.isArray(segs)) return false;
    for (var i = 0; i < segs.length; i++) {
      if (CREDENTIAL_PARENT_RE.test(tokenStr(segs[i]))) return true;
    }
    return false;
  }

  function utf8ByteLength(s) {
    s = String(s || '');
    var bytes = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xd800 && code <= 0xdbff) { bytes += 4; i++; }
      else bytes += 3;
    }
    return bytes;
  }

  function fnv1a(text) {
    var h = 2166136261;
    var s = String(text || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return String(s.length) + ':' + (h >>> 0).toString(16);
  }

  function fnv1aHex(text, seed) {
    var h = (seed >>> 0) || 0x811c9dc5;
    var s = String(text || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function normalizeLeakText(text) {
    if (Referee.Prompt && typeof Referee.Prompt.normalizeLeakNeedle === 'function') {
      return Referee.Prompt.normalizeLeakNeedle(text);
    }
    return str(text).replace(/[【】\[\]「」『』《》()（）:：,，。.;；!！?？\s]/g, '');
  }

  function hashLeakToken(normText) {
    if (Referee.Prompt && typeof Referee.Prompt.hashLeakToken === 'function') {
      return Referee.Prompt.hashLeakToken(normText);
    }
    var s = String(normText || '');
    return fnv1aHex(s, 0x811c9dc5) + fnv1aHex('\x1f' + s + '\x1e' + s.length, 0x9e3779b1);
  }

  function extractArbitraryJsonTexts(val, out, depth, seen) {
    out = out || [];
    depth = depth || 0;
    seen = seen || new WeakSet();
    if (val == null || depth > 12) return out;
    if (typeof val === 'string') {
      var s = str(val);
      if (s) out.push(s);
      return out;
    }
    if (typeof val !== 'object') return out;
    if (seen.has(val)) return out;
    seen.add(val);
    if (Array.isArray(val)) {
      for (var i = 0; i < val.length; i++) extractArbitraryJsonTexts(val[i], out, depth + 1, seen);
      return out;
    }
    Object.keys(val).forEach(function(k) {
      if (k === '_secretGuard') return;
      var ks = str(k);
      if (ks) out.push(ks);
      extractArbitraryJsonTexts(val[k], out, depth + 1, seen);
    });
    return out;
  }

  // 有界历史限知护栏（与 Casebook 的 secretGuard 共享同一 64-bit FNV1a + 8字切片 + 4-7字短语协议），
  // 捕获非公开自定义账册创建/编辑/删除/收回前的全部键名与字符串值，使编辑覆写或清空后历史秘密仍受防泄硬闸保护。
  function foldLedgerSecretGuard(entry, extraValues) {
    if (!entry || typeof entry !== 'object') return;
    var g = (entry._secretGuard && typeof entry._secretGuard === 'object') ? entry._secretGuard : {
      titleHashes: [], phraseHashes: [], shingleHashes: [], shortPhrases: [], truncated: false
    };
    var tSeen = Object.create(null);
    var pSeen = Object.create(null);
    var sSeen = Object.create(null);
    var spSeen = Object.create(null);
    var titleHashes = Array.isArray(g.titleHashes) ? g.titleHashes.slice() : [];
    var phraseHashes = Array.isArray(g.phraseHashes) ? g.phraseHashes.slice() : [];
    var shingleHashes = Array.isArray(g.shingleHashes) ? g.shingleHashes.slice() : [];
    var shortPhrases = Array.isArray(g.shortPhrases) ? g.shortPhrases.slice() : [];
    var truncated = g.truncated === true;

    titleHashes.forEach(function(h) { if (h) tSeen[h] = 1; });
    phraseHashes.forEach(function(h) { if (h) pSeen[h] = 1; });
    shingleHashes.forEach(function(h) { if (h) sSeen[h] = 1; });
    shortPhrases.forEach(function(sp) {
      var t = typeof sp === 'string' ? sp : str(sp && sp.text);
      var ml = (typeof sp === 'object' && sp && Number(sp.minLen) === 4) ? 4 : 5;
      if (t) spSeen[ml + ':' + t] = 1;
    });

    function addHash(list, seen, cap, h) {
      if (!h || seen[h]) return;
      if (list.length >= cap) { truncated = true; return; }
      seen[h] = 1;
      list.push(h);
    }
    function addShort(normText, minLen) {
      if (!normText || normText.length >= SECRET_SHINGLE_LEN || normText.length < minLen) return;
      var k = minLen + ':' + normText;
      if (spSeen[k]) return;
      if (shortPhrases.length >= SECRET_GUARD_MAX_SHORT_PHRASES) { truncated = true; return; }
      spSeen[k] = 1;
      shortPhrases.push({ text: normText, minLen: minLen });
    }
    function indexText(rawTxt) {
      var s = str(rawTxt);
      if (!s) return;
      var wholeNorm = normalizeLeakText(s);
      if (wholeNorm.length >= 4) {
        addHash(titleHashes, tSeen, SECRET_GUARD_MAX_TITLES, hashLeakToken(wholeNorm));
        if (wholeNorm.length < SECRET_SHINGLE_LEN) addShort(wholeNorm, 4);
      }
      var parts = [s];
      s.split(/[：:，,。.;；!！?？\n\r（）()【】\[\]「」『』]/).forEach(function(pt) {
        var c = str(pt);
        if (c.length >= 4) parts.push(c);
      });
      parts.forEach(function(frag) {
        var norm = normalizeLeakText(frag);
        if (norm.length < 4) return;
        if (norm.length >= 5) addHash(phraseHashes, pSeen, SECRET_GUARD_MAX_PHRASES, hashLeakToken(norm));
        if (norm.length < SECRET_SHINGLE_LEN) {
          addShort(norm, 4);
        } else {
          for (var i = 0; i <= norm.length - SECRET_SHINGLE_LEN; i++) {
            addHash(shingleHashes, sSeen, SECRET_GUARD_MAX_SHINGLES, hashLeakToken(norm.slice(i, i + SECRET_SHINGLE_LEN)));
          }
        }
      });
    }

    var texts = [];
    (Array.isArray(extraValues) ? extraValues : [extraValues]).forEach(function(v) {
      extractArbitraryJsonTexts(v, texts, 0, new WeakSet());
    });
    for (var ti = 0; ti < texts.length; ti++) indexText(texts[ti]);

    entry._secretGuard = {
      titleHashes: titleHashes,
      phraseHashes: phraseHashes,
      shingleHashes: shingleHashes,
      shortPhrases: shortPhrases,
      truncated: truncated
    };
  }

  function rawJsonByteLength(v) {
    try {
      var raw = JSON.stringify(v);
      return raw == null ? 0 : utf8ByteLength(raw);
    } catch (_e) {
      return Infinity;
    }
  }

  function safeStringify(v, maxLen, parentSeg, inCredCtx) {
    var seen = new WeakSet();
    var out = '';
    var rootCred = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    try {
      var redactObj = function(node, pSeg, credCtx) {
        if (node === null || node === undefined || typeof node !== 'object') return node;
        if (seen.has(node)) return '[Circular]';
        seen.add(node);
        var res;
        if (Array.isArray(node)) {
          res = node.map(function(el) { return redactObj(el, pSeg, credCtx); });
        } else {
          res = {};
          Object.keys(node).forEach(function(k) {
            if (isCredentialKey(k, pSeg, credCtx)) res[k] = '[REDACTED]';
            else res[k] = redactObj(node[k], k, credCtx || CREDENTIAL_PARENT_RE.test(k));
          });
        }
        seen.delete(node);
        return res;
      };
      out = JSON.stringify(redactObj(v, parentSeg || '', rootCred));
    } catch (_e) {
      out = String(v);
    }
    if (out == null) out = 'undefined';
    if (maxLen && out.length > maxLen) return out.slice(0, maxLen) + '…';
    return out;
  }

  // ─── 0. 统一无歧义路径词法与规范化往返（数组下标 [0]、稳定 ID [id="1"] / .c1、含空格/特殊字符键 ["淮安 漕运"]） ───
  function makeIndexTok(idx) { return { kind: 'index', value: idx }; }
  function makeIdTok(sid, bare) { return { kind: 'id', value: String(sid), bare: bare === true }; }
  function makeKeyTok(k, quoted) { return { kind: 'key', value: String(k), quoted: quoted === true }; }

  function isSafeBareId(sid) {
    return typeof sid === 'string' &&
      /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(sid) &&
      !/^\d+$/.test(sid) &&
      !PROTO_KEY_RE.test(sid);
  }

  function isSafeDotKey(s, isFirst) {
    if (!s || /[\s.\[\]"'=]/.test(s)) return false;
    if (!isFirst && /^\d+$/.test(s)) return false;
    return true;
  }

  function formatSegment(seg, isFirst) {
    if (seg && typeof seg === 'object') {
      if (seg.kind === 'index') return '[' + seg.value + ']';
      if (seg.kind === 'id') {
        if (seg.bare && isSafeBareId(seg.value)) return isFirst ? seg.value : '.' + seg.value;
        return '[id=' + JSON.stringify(String(seg.value)) + ']';
      }
      var ks = String(seg.value);
      if (isSafeDotKey(ks, isFirst)) return isFirst ? ks : '.' + ks;
      return '[' + JSON.stringify(ks) + ']';
    }
    if (typeof seg === 'number') return '[' + seg + ']';
    var s = String(seg);
    if (!isFirst && /^\d+$/.test(s)) return '[' + s + ']';
    if (!isSafeDotKey(s, isFirst)) return '[' + JSON.stringify(s) + ']';
    return isFirst ? s : '.' + s;
  }

  function joinSegments(segs) {
    var out = '';
    for (var i = 0; i < segs.length; i++) {
      out += formatSegment(segs[i], i === 0);
    }
    return out;
  }

  function ledgerPath(name) {
    return joinSegments([makeKeyTok('customLedgers'), makeKeyTok(name)]);
  }

  function ledgerDataPath(name) {
    return joinSegments([makeKeyTok('customLedgers'), makeKeyTok(name), makeKeyTok('data')]);
  }

  function formatPath(segs) {
    return joinSegments(segs || []);
  }

  var CORE_PATH_ALIASES = {
    '皇权': ['huangquan', 'index'], '皇权.value': ['huangquan', 'index'], '皇权.index': ['huangquan', 'index'],
    '皇權': ['huangquan', 'index'], '皇權.value': ['huangquan', 'index'], '皇權.index': ['huangquan', 'index'],
    '皇威': ['huangwei', 'index'], '皇威.value': ['huangwei', 'index'], '皇威.index': ['huangwei', 'index'],
    '民心': ['minxin', 'trueIndex'], '民心.value': ['minxin', 'trueIndex'], '民心.index': ['minxin', 'trueIndex'],
    'minxin.value': ['minxin', 'trueIndex'], 'minxin.index': ['minxin', 'trueIndex'],
    '吏治': ['corruption', 'trueIndex'], '吏治.value': ['corruption', 'trueIndex'], '吏治.index': ['corruption', 'trueIndex'],
    '腐败': ['corruption', 'trueIndex'], '腐败.value': ['corruption', 'trueIndex'], '腐败.index': ['corruption', 'trueIndex'], '腐败.overall': ['corruption', 'trueIndex'],
    '腐敗': ['corruption', 'trueIndex'], '腐敗.value': ['corruption', 'trueIndex'], '腐敗.index': ['corruption', 'trueIndex'], '腐敗.overall': ['corruption', 'trueIndex'],
    'corruption.value': ['corruption', 'trueIndex'], 'corruption.index': ['corruption', 'trueIndex'], 'corruption.overall': ['corruption', 'trueIndex'],
    'huangquan.value': ['huangquan', 'index'], 'huangwei.value': ['huangwei', 'index'],
    '国库': ['guoku', 'money'], '國庫': ['guoku', 'money'], '帑廪': ['guoku', 'money'], '帑廩': ['guoku', 'money'],
    '白银': ['guoku', 'money'], '银两': ['guoku', 'money'], 'guoku.balance': ['guoku', 'money'],
    'neicang': ['neitang', 'money'], 'neicang.money': ['neitang', 'money'], 'neicang.balance': ['neitang', 'money'],
    '内帑': ['neitang', 'money'], '內帑': ['neitang', 'money'], 'neitang.balance': ['neitang', 'money']
  };

  function parsePathSegments(rawPath) {
    var s = str(rawPath);
    if (!s || /^GM\.?$/i.test(s)) return { ok: true, segments: [], tokens: [], hasQuoted: false };
    var body = s.replace(/^GM(?=\.|\[|$)/i, '');
    if (body.charAt(0) === '.') body = body.slice(1);
    if (!body) return { ok: true, segments: [], tokens: [], hasQuoted: false };

    // 仅当整体无括号/引号且精确命中核心别名时折算（绝不剥离普通键名中的合法空格）
    if (!/[\[\]"']/.test(body)) {
      var trimmedAlias = body.replace(/\s+/g, '');
      if (hasOwn(CORE_PATH_ALIASES, trimmedAlias)) {
        var aliasSegs = CORE_PATH_ALIASES[trimmedAlias].slice();
        return {
          ok: true,
          segments: aliasSegs,
          tokens: aliasSegs.map(function(k) { return makeKeyTok(k, false); }),
          hasQuoted: false
        };
      }
    }

    var tokens = [];
    var hasQuoted = false;
    var i = 0;
    while (i < body.length) {
      if (body[i] === '.') { i++; continue; }
      if (body[i] === '[') {
        i++;
        while (i < body.length && /\s/.test(body[i])) i++;
        if (body[i] === '"' || body[i] === '\'') {
          hasQuoted = true;
          var q = body[i++];
          var buf = '';
          var closed = false;
          while (i < body.length) {
            if (body[i] === '\\' && i + 1 < body.length) { buf += body[i + 1]; i += 2; continue; }
            if (body[i] === q) { i++; closed = true; break; }
            buf += body[i++];
          }
          while (i < body.length && /\s/.test(body[i])) i++;
          if (!closed || body[i] !== ']') return { ok: false, error: '路径括号引号未闭合：' + rawPath };
          i++;
          tokens.push(makeKeyTok(buf, true));
        } else if (body.slice(i, i + 3).toLowerCase() === 'id=' || /^id\s*=/.test(body.slice(i))) {
          var eqIdx = body.indexOf('=', i);
          i = eqIdx + 1;
          while (i < body.length && /\s/.test(body[i])) i++;
          var idVal = '';
          if (body[i] === '"' || body[i] === '\'') {
            hasQuoted = true;
            var iq = body[i++];
            var iclosed = false;
            while (i < body.length) {
              if (body[i] === '\\' && i + 1 < body.length) { idVal += body[i + 1]; i += 2; continue; }
              if (body[i] === iq) { i++; iclosed = true; break; }
              idVal += body[i++];
            }
            while (i < body.length && /\s/.test(body[i])) i++;
            if (!iclosed || body[i] !== ']') return { ok: false, error: '路径 ID 选择器引号未闭合：' + rawPath };
            i++;
          } else {
            var closeId = body.indexOf(']', i);
            if (closeId < 0) return { ok: false, error: '路径 ID 选择器方括号未闭合：' + rawPath };
            idVal = body.slice(i, closeId).trim();
            i = closeId + 1;
          }
          if (!idVal) return { ok: false, error: '路径 ID 选择器不可为空：' + rawPath };
          tokens.push(makeIdTok(idVal, false));
        } else {
          var close = body.indexOf(']', i);
          if (close < 0) return { ok: false, error: '路径方括号未闭合：' + rawPath };
          var inner = body.slice(i, close).trim();
          if (!inner) return { ok: false, error: '路径存在空方括号：' + rawPath };
          if (/^\d+$/.test(inner)) {
            tokens.push(makeIndexTok(Number(inner)));
          } else {
            tokens.push(makeKeyTok(inner, false));
          }
          i = close + 1;
        }
      } else {
        var start = i;
        while (i < body.length && body[i] !== '.' && body[i] !== '[') i++;
        var rawTok = body.slice(start, i).trim();
        if (rawTok) tokens.push(makeKeyTok(rawTok, false));
      }
    }

    if (tokens.length && tokens[0].kind === 'key') {
      if (/^factions$/i.test(tokens[0].value)) tokens[0] = makeKeyTok('facs', tokens[0].quoted);
      else if (tokens.length >= 2 && /^(?:variables|var|变量|變量|七变量|七變量)$/i.test(tokens[0].value)) {
        var restAlias = tokens.slice(1).map(tokenStr).join('.');
        if (hasOwn(CORE_PATH_ALIASES, restAlias)) {
          var cSegs = CORE_PATH_ALIASES[restAlias].slice();
          tokens = cSegs.map(function(k) { return makeKeyTok(k, false); });
        } else {
          tokens[0] = makeKeyTok('vars', tokens[0].quoted);
        }
      }
    }

    var plainSegs = tokens.map(function(t) { return t.kind === 'index' ? t.value : t.value; });
    return { ok: true, segments: plainSegs, tokens: tokens, hasQuoted: hasQuoted };
  }

  function extractLedgerNameFromPath(rawPath) {
    var parsed = parsePathSegments(rawPath);
    if (!parsed.ok || parsed.tokens.length < 2) return '';
    if (parsed.tokens[0].kind === 'key' && parsed.tokens[0].value === 'customLedgers') {
      return tokenStr(parsed.tokens[1]);
    }
    return '';
  }

  function extractMeasureKeyFromPath(game, rawPath) {
    var parsed = parsePathSegments(rawPath);
    if (!parsed.ok || !parsed.tokens.length) return '';
    var M = Referee.Measures;
    if (parsed.tokens.length === 1 && parsed.tokens[0].kind === 'key') {
      var bare = parsed.tokens[0].value;
      if (M && typeof M.get === 'function' && M.get(game, bare)) return M.get(game, bare).key;
    }
    if (parsed.tokens.length >= 2 && parsed.tokens[0].kind === 'key' && parsed.tokens[0].value === 'vars') {
      var vk = tokenStr(parsed.tokens[1]);
      if (M && typeof M.get === 'function' && M.get(game, vk)) return M.get(game, vk).key;
    }
    return '';
  }

  function expandMeasureShortcutTokens(game, tokens) {
    if (!game || !game.vars || typeof game.vars !== 'object' || !tokens.length) return tokens;
    if (tokens.length === 1 && tokens[0].kind === 'key' && hasOwn(game.vars, tokens[0].value) &&
        game.vars[tokens[0].value] && typeof game.vars[tokens[0].value] === 'object' && hasOwn(game.vars[tokens[0].value], 'value')) {
      return [makeKeyTok('vars'), makeKeyTok(tokens[0].value, tokens[0].quoted), makeKeyTok('value')];
    }
    if (tokens.length === 2 && tokens[0].kind === 'key' && tokens[0].value === 'vars' &&
        hasOwn(game.vars, tokenStr(tokens[1])) && game.vars[tokenStr(tokens[1])] &&
        typeof game.vars[tokenStr(tokens[1])] === 'object' && hasOwn(game.vars[tokenStr(tokens[1])], 'value')) {
      return [tokens[0], tokens[1], makeKeyTok('value')];
    }
    return tokens;
  }

  function findInArrayStrict(arr, tok, pathSoFar) {
    var kind = tok && typeof tok === 'object' ? tok.kind : (typeof tok === 'number' ? 'index' : 'key');
    var raw = tokenRawValue(tok);
    var seg = String(raw);

    // 1. 显式数组下标 [0]：严格按数组下标定位，绝不按 id/name 误认
    if (kind === 'index') {
      var idx = Number(raw);
      if (!Number.isInteger(idx) || idx < 0) return { error: '非法数组下标：' + seg };
      if (idx >= arr.length) return { index: idx, exists: false, outOfBounds: true, value: undefined };
      return { index: idx, exists: true, value: arr[idx], matchedBy: 'index' };
    }

    // 2. 显式稳定编号选择器 [id="1"] / [id=c1]：严格按 String(it.id) === seg 定位，绝不回退数组下标或姓名
    if (kind === 'id') {
      var exactIds = [];
      for (var ei = 0; ei < arr.length; ei++) {
        var eit = arr[ei];
        if (eit && typeof eit === 'object' && eit.id != null && String(eit.id) === seg) {
          exactIds.push({ index: ei, value: eit });
        }
      }
      if (exactIds.length === 1) return { index: exactIds[0].index, exists: true, value: exactIds[0].value, matchedBy: 'id' };
      if (exactIds.length > 1) {
        return { error: '路径「' + (pathSoFar || 'root') + '」中存在 ' + exactIds.length + ' 项重复编号 id="' + seg + '"，请改用显式数组下标 [' + exactIds[0].index + ']' };
      }
      return { index: -1, exists: false, value: undefined, idNotFound: true };
    }

    // 3. 普通键段（点号段或引号键段）：
    //    若为纯数字字符串（如 chars.1）：先核查是否存在 id === "1" 的实体，防止纯数字 ID 与数组下标歧义导致「归甲落乙」
    if (/^\d+$/.test(seg)) {
      var nIdx = Number(seg);
      var numIdHits = [];
      for (var ni = 0; ni < arr.length; ni++) {
        var nit = arr[ni];
        if (nit && typeof nit === 'object' && nit.id != null && String(nit.id) === seg) {
          numIdHits.push({ index: ni, value: nit });
        }
      }
      if (numIdHits.length > 1) {
        return { error: '路径「' + (pathSoFar || 'root') + '」中存在 ' + numIdHits.length + ' 项重复编号「' + seg + '」，请改用显式数组下标' };
      }
      if (tok && tok.quoted) {
        if (numIdHits.length === 1) return { index: numIdHits[0].index, exists: true, value: numIdHits[0].value, matchedBy: 'id' };
        return { index: -1, exists: false, value: undefined };
      }
      if (numIdHits.length === 1) {
        // 同时存在数组下标 nIdx 且对应不同对象 → 明确报歧义，要求用 [id="N"] 或 [N]，绝不静默错落
        if (nIdx >= 0 && nIdx < arr.length && arr[nIdx] !== numIdHits[0].value) {
          return {
            error: '路径段「' + seg + '」在「' + (pathSoFar || 'root') + '」中存在歧义：同时对应数组下标 [' + nIdx + '] 与实体编号 [id=' + JSON.stringify(seg) + ']，请显式写作 ' + (pathSoFar || '') + '[id=' + JSON.stringify(seg) + '] 或 ' + (pathSoFar || '') + '[' + nIdx + ']'
          };
        }
        return { index: numIdHits[0].index, exists: true, value: numIdHits[0].value, matchedBy: 'id' };
      }
      if (!Number.isInteger(nIdx) || nIdx < 0) return { error: '非法数组下标：' + seg };
      if (nIdx >= arr.length) return { index: nIdx, exists: false, outOfBounds: true, value: undefined };
      return { index: nIdx, exists: true, value: arr[nIdx], matchedBy: 'index' };
    }

    var byId = [];
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (it && typeof it === 'object' && it.id != null && String(it.id) === seg) byId.push({ index: i, value: it });
    }
    if (byId.length === 1) return { index: byId[0].index, exists: true, value: byId[0].value, matchedBy: 'id' };
    if (byId.length > 1) {
      return { error: '路径「' + (pathSoFar || 'root') + '」中存在 ' + byId.length + ' 项重复编号「' + seg + '」，请改用显式数组下标' };
    }
    var byName = [];
    for (var j = 0; j < arr.length; j++) {
      var item = arr[j];
      if (item && typeof item === 'object' && item.name != null && String(item.name) === seg) byName.push({ index: j, value: item });
    }
    if (byName.length === 1) return { index: byName[0].index, exists: true, value: byName[0].value, matchedBy: 'name' };
    if (byName.length > 1) {
      var ids = byName.map(function(h) { return h.value && h.value.id != null ? ('id=' + JSON.stringify(String(h.value.id))) : ('[' + h.index + ']'); }).join('、');
      return { error: '路径「' + (pathSoFar || 'root') + '」中存在 ' + byName.length + ' 项同名「' + seg + '」（' + ids + '），请改用稳定编号选择器 [id="..."] 或数组下标' };
    }
    return { index: -1, exists: false, value: undefined };
  }

  // 为数组元素生成严格可逆、绝不与数组下标混淆的规范段：
  //   - 核心实体与结构数组中的唯一非纯数字安全 ID → .c1（makeIdTok(sid, true)）
  //   - 纯数字唯一 ID（如 "0" / "1" / "101"）或含空格/特殊字符的唯一 ID → [id="1"]（makeIdTok(sid, false)）
  //   - 其余情况 → 显式数组下标 [idx]（makeIndexTok(idx)）
  function canonicalArrayToken(parentArr, idx, elem, parentSeg) {
    if (elem && typeof elem === 'object' && elem.id != null) {
      var sid = String(elem.id);
      if (sid && sid.length <= 64 && !/[\u0000-\u001f]/.test(sid)) {
        var count = 0;
        for (var i = 0; i < parentArr.length; i++) {
          if (parentArr[i] && typeof parentArr[i] === 'object' && parentArr[i].id != null && String(parentArr[i].id) === sid) count++;
        }
        if (count === 1 && (CORE_ENTITY_ARRAYS[parentSeg] || STRUCTURAL_ARRAY_KEYS[parentSeg] || parentSeg === 'culturalWorks')) {
          return makeIdTok(sid, isSafeBareId(sid));
        }
      }
    }
    return makeIndexTok(idx);
  }

  /**
   * 严格路径解析：支持对象键、引号键、数组下标 [N]、显式编号 [id="..."]、唯一 id / 唯一 name；
   * 同时返回完整对象链 chain（供实体层统一不变量校验，堵死一切别名/下标/嵌套绕过）。
   */
  function resolvePath(game, rawPath, opts) {
    opts = opts || {};
    if (!game || typeof game !== 'object') return { ok: false, error: '当前世界未就绪' };
    var parsed = parsePathSegments(rawPath);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    var tokens = parsed.tokens.slice();
    if (opts.expandVarShortcut) tokens = expandMeasureShortcutTokens(game, tokens);
    if (!tokens.length) {
      return { ok: true, isRoot: true, segments: [], tokens: [], canonicalSegments: [], canonicalTokens: [], normPath: '', canonicalPath: '', parentPath: '', parent: null, key: null, exists: true, value: game, chain: [] };
    }

    var cur = game;
    var parent = null;
    var lastKey = null;
    var canonicalTokens = [];
    var normTokens = [];
    var chain = [];

    for (var i = 0; i < tokens.length; i++) {
      var tok = tokens[i];
      var seg = tokenStr(tok);
      if (PROTO_KEY_RE.test(seg)) return { ok: false, error: '路径包含非法原型键：' + seg };
      var isLast = i === tokens.length - 1;
      var prevSeg = i > 0 ? tokenStr(tokens[i - 1]) : '';

      if (Array.isArray(cur)) {
        var hit = findInArrayStrict(cur, tok, joinSegments(normTokens));
        if (hit.error) return { ok: false, error: hit.error };
        if (!hit.exists) {
          if (isLast) {
            var missTok = hit.outOfBounds ? makeIndexTok(hit.index) : tok;
            normTokens.push(missTok);
            canonicalTokens.push(missTok);
            chain.push({ container: cur, key: hit.outOfBounds ? hit.index : seg, value: undefined, tok: missTok, parentSeg: prevSeg, exists: false });
            return { ok: true, isRoot: false, segments: normTokens.map(tokenRawValue), tokens: normTokens, canonicalSegments: canonicalTokens.map(tokenRawValue), canonicalTokens: canonicalTokens, normPath: joinSegments(normTokens), canonicalPath: joinSegments(canonicalTokens), parentPath: joinSegments(canonicalTokens.slice(0, -1)), parent: cur, key: hit.outOfBounds ? hit.index : seg, exists: false, outOfBounds: !!hit.outOfBounds, value: undefined, chain: chain };
          }
          return { ok: false, error: '路径段「' + formatSegment(tok, false) + '」在「' + (joinSegments(normTokens) || 'GM') + '」中不存在' };
        }
        var cTok = canonicalArrayToken(cur, hit.index, hit.value, prevSeg);
        normTokens.push(hit.matchedBy === 'index' ? makeIndexTok(hit.index) : tok);
        canonicalTokens.push(cTok);
        chain.push({ container: cur, key: hit.index, value: hit.value, tok: cTok, parentSeg: prevSeg, exists: true });
        parent = cur;
        lastKey = hit.index;
        cur = hit.value;
      } else if (cur && typeof cur === 'object') {
        if (tok.kind === 'id') {
          return { ok: false, error: '路径「' + (joinSegments(normTokens) || 'GM') + '」不是数组，不可使用 ID 选择器 ' + formatSegment(tok, false) };
        }
        var keyStr = String(tok.value);
        var exists = hasOwn(cur, keyStr);
        var keyTok = makeKeyTok(keyStr, tok.quoted);
        normTokens.push(keyTok);
        canonicalTokens.push(keyTok);
        chain.push({ container: cur, key: keyStr, value: exists ? cur[keyStr] : undefined, tok: keyTok, parentSeg: prevSeg, exists: exists });
        if (!exists) {
          if (isLast) {
            return { ok: true, isRoot: false, segments: normTokens.map(tokenRawValue), tokens: normTokens, canonicalSegments: canonicalTokens.map(tokenRawValue), canonicalTokens: canonicalTokens, normPath: joinSegments(normTokens), canonicalPath: joinSegments(canonicalTokens), parentPath: joinSegments(canonicalTokens.slice(0, -1)), parent: cur, key: keyStr, exists: false, value: undefined, chain: chain };
          }
          return { ok: false, error: '路径段「' + keyStr + '」在「' + (joinSegments(normTokens.slice(0, -1)) || 'GM') + '」中不存在' };
        }
        parent = cur;
        lastKey = keyStr;
        cur = cur[keyStr];
      } else {
        return { ok: false, error: '路径「' + joinSegments(normTokens) + '」不是对象或数组，无法继续向下访问「' + seg + '」' };
      }
    }

    return { ok: true, isRoot: false, segments: normTokens.map(tokenRawValue), tokens: normTokens, canonicalSegments: canonicalTokens.map(tokenRawValue), canonicalTokens: canonicalTokens, normPath: joinSegments(normTokens), canonicalPath: joinSegments(canonicalTokens), parentPath: joinSegments(canonicalTokens.slice(0, -1)), parent: parent, key: lastKey, exists: true, value: cur, chain: chain };
  }

  // ─── 1. 通用世界探索（ls / read / grep / diff） ───
  function isPathSensitive(game, rawPath) {
    var parsed = parsePathSegments(rawPath);
    if (parsed.ok && isSensitivePath(parsed.tokens)) return true;
    var res = resolvePath(game, rawPath, { expandVarShortcut: false });
    if (res.ok && isSensitivePath(res.canonicalTokens)) return true;
    return false;
  }

  function summarizeValue(val, keyName, parentSeg, inCredCtx) {
    var credCtx = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (keyName && isCredentialKey(keyName, parentSeg, credCtx)) return '[敏感字段已隐藏]';
    if (keyName && SKIP_GEOMETRY_KEYS[keyName]) {
      return Array.isArray(val) ? '[几何数组已省略，' + val.length + ' 项]' : '[几何/二进制数据已省略]';
    }
    if (val === null) return 'null';
    if (val === undefined) return 'undefined';
    var t = typeof val;
    if (t === 'number' || t === 'boolean') return t + ' = ' + String(val);
    if (t === 'string') {
      if (keyName === 'd' && val.length > 400) return 'string(' + val.length + ' 字，矢量路径已省略)';
      return 'string(' + val.length + ') = ' + JSON.stringify(clip(val, 72));
    }
    var nextCredCtx = credCtx || !!(keyName && CREDENTIAL_PARENT_RE.test(str(keyName)));
    if (Array.isArray(val)) {
      var preview = val.slice(0, 3).map(function(el) {
        if (el && typeof el === 'object') {
          var id = el.id != null ? String(el.id) : '';
          var nm = str(el.name || el.title || el.label || el.type);
          if (id && nm && id !== nm) return id + ':' + clip(nm, 20);
          if (nm) return clip(nm, 24);
          if (id) return id;
          return '{' + Object.keys(el).filter(function(k) { return !isCredentialKey(k, keyName, nextCredCtx); }).slice(0, 3).join(',') + '}';
        }
        return clip(JSON.stringify(el), 24);
      }).join(', ');
      return 'array(' + val.length + ')' + (val.length ? ' [' + preview + (val.length > 3 ? ', …' : '') + ']' : ' []');
    }
    if (t === 'object') {
      var ks = Object.keys(val).filter(function(k) { return !isCredentialKey(k, keyName, nextCredCtx); });
      return 'object(' + ks.length + ')' + (ks.length ? ' {' + ks.slice(0, 5).join(', ') + (ks.length > 5 ? ', …' : '') + '}' : ' {}');
    }
    return t;
  }

  function compactRender(val, depth, maxDepth, keyName, seen, parentSeg, inCredCtx) {
    var credCtx = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (keyName && isCredentialKey(keyName, parentSeg, credCtx)) return '[REDACTED]';
    if (keyName && SKIP_GEOMETRY_KEYS[keyName]) {
      return Array.isArray(val) ? ('[几何数组已省略: ' + val.length + ' 项]') : '[几何数据已省略]';
    }
    if (val === null || val === undefined || typeof val === 'number' || typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      if (keyName === 'd' && val.length > 400) return '[矢量路径已省略: ' + val.length + ' 字]';
      return val.length > 600 ? val.slice(0, 600) + '…（共 ' + val.length + ' 字）' : val;
    }
    if (typeof val !== 'object') return '[' + typeof val + ']';
    if (seen.has(val)) return '[Circular]';
    if (depth >= maxDepth) {
      return Array.isArray(val) ? ('[array(' + val.length + ')]') : ('{object(' + Object.keys(val).length + ' keys)}');
    }
    seen.add(val);
    var nextCredCtx = credCtx || !!(keyName && CREDENTIAL_PARENT_RE.test(str(keyName)));
    var out;
    if (Array.isArray(val)) {
      var cap = Math.min(val.length, 25);
      out = [];
      for (var i = 0; i < cap; i++) out.push(compactRender(val[i], depth + 1, maxDepth, '', seen, keyName, nextCredCtx));
      if (val.length > cap) out.push('…（其余 ' + (val.length - cap) + ' 项请用 offset/limit 分页查）');
    } else {
      out = {};
      var keys = Object.keys(val);
      var kCap = Math.min(keys.length, 40);
      for (var j = 0; j < kCap; j++) {
        var k = keys[j];
        out[k] = compactRender(val[k], depth + 1, maxDepth, k, seen, keyName, nextCredCtx);
      }
      if (keys.length > kCap) out['…'] = '其余 ' + (keys.length - kCap) + ' 键请用 offset/limit 分页查';
    }
    seen.delete(val);
    return out;
  }

  function explore(game, opts) {
    opts = opts || {};
    var rawPath = str(opts.path);
    var prefix = str(opts.prefix).toLowerCase();
    var includeInternal = opts.includeInternal === true;
    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var limit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 40)));

    if (rawPath && isPathSensitive(game, rawPath)) {
      return { ok: false, reason: '敏感凭据路径不可探索' };
    }
    var res = resolvePath(game, rawPath);
    if (!res.ok) return { ok: false, reason: res.error };
    if (!res.exists) return { ok: false, reason: '路径「' + (rawPath || 'GM') + '」不存在' };
    if (isSensitivePath(res.canonicalTokens)) return { ok: false, reason: '敏感凭据路径不可探索' };
    var target = res.value;
    var labelPath = res.canonicalPath || 'GM';
    var curParentSeg = res.canonicalTokens.length ? tokenStr(res.canonicalTokens[res.canonicalTokens.length - 1]) : '';
    var curCredCtx = segmentsInCredContext(res.canonicalTokens);

    if (Array.isArray(target)) {
      var indices = [];
      for (var i = 0; i < target.length; i++) {
        var rowLabel = summarizeValue(target[i], '', curParentSeg, curCredCtx);
        var cTok = canonicalArrayToken(target, i, target[i], curParentSeg);
        var rowPath = res.canonicalPath ? joinSegments(res.canonicalTokens.concat([cTok])) : ('[' + i + ']');
        if (!prefix || rowLabel.toLowerCase().indexOf(prefix) >= 0 || String(i) === prefix || rowPath.toLowerCase().indexOf(prefix) >= 0) {
          indices.push({ idx: i, path: rowPath, summary: rowLabel });
        }
      }
      var slice = indices.slice(offset, offset + limit);
      var lines = ['【目录·' + labelPath + '】array（共 ' + target.length + ' 项' + (prefix ? '，筛选命中 ' + indices.length + ' 项' : '') + '；展示 ' + offset + '～' + (offset + slice.length) + '）'];
      slice.forEach(function(item) {
        lines.push('· ' + item.path + ' (#' + item.idx + ') ' + item.summary);
      });
      if (offset + slice.length < indices.length) {
        lines.push('（尚余 ' + (indices.length - offset - slice.length) + ' 项，可传 offset=' + (offset + slice.length) + ' 继续翻页）');
      }
      return { ok: true, text: lines.join('\n'), path: labelPath, total: indices.length };
    }

    if (target && typeof target === 'object') {
      var keys = Object.keys(target).filter(function(k) {
        if (isCredentialKey(k, curParentSeg, curCredCtx)) return false;
        if (!includeInternal && k.charAt(0) === '_') return false;
        if (prefix && k.toLowerCase().indexOf(prefix) < 0) return false;
        return true;
      });
      var kSlice = keys.slice(offset, offset + limit);
      var oLines = ['【目录·' + labelPath + '】object（共 ' + keys.length + ' 键' + (includeInternal ? '，含内部键' : '，未含 _ 开头内部键') + '；展示 ' + offset + '～' + (offset + kSlice.length) + '）'];
      kSlice.forEach(function(k) {
        var childPath = res.canonicalTokens.length ? joinSegments(res.canonicalTokens.concat([makeKeyTok(k)])) : formatSegment(makeKeyTok(k), true);
        oLines.push('· ' + (isSafeDotKey(k, false) ? k : childPath) + ': ' + summarizeValue(target[k], k, curParentSeg, curCredCtx));
      });
      if (offset + kSlice.length < keys.length) {
        oLines.push('（尚余 ' + (keys.length - offset - kSlice.length) + ' 键，可传 offset=' + (offset + kSlice.length) + ' 继续翻页）');
      }
      return { ok: true, text: oLines.join('\n'), path: labelPath, total: keys.length };
    }

    var prevSeg = res.canonicalTokens.length > 1 ? tokenStr(res.canonicalTokens[res.canonicalTokens.length - 2]) : '';
    return {
      ok: true,
      text: '【目录·' + labelPath + '】' + summarizeValue(target, String(res.key || ''), prevSeg, curCredCtx),
      path: labelPath,
      total: 1
    };
  }

  function readPath(game, rawPath, opts) {
    opts = opts || {};
    var pStr = str(rawPath);
    if (!pStr) return { ok: false, reason: '须写明要查的路径（path）' };
    if (isPathSensitive(game, pStr)) {
      return { ok: false, reason: '敏感凭据字段不可读取' };
    }
    var res = resolvePath(game, pStr, { expandVarShortcut: false });
    if (!res.ok) return { ok: false, reason: res.error };
    if (!res.exists) {
      var resAlt = resolvePath(game, pStr, { expandVarShortcut: true });
      if (resAlt.ok && resAlt.exists) res = resAlt;
      else return { ok: false, reason: '未找到路径「' + pStr + '」' };
    }
    if (isSensitivePath(res.canonicalTokens)) {
      return { ok: false, reason: '敏感凭据字段不可读取' };
    }

    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var depth = Math.max(1, Math.min(6, Math.floor(Number(opts.depth) || 3)));
    var keysOnly = opts.keysOnly === true;
    var val = res.value;
    var labelPath = res.canonicalPath || 'GM';
    var curParentSeg = res.canonicalTokens.length ? tokenStr(res.canonicalTokens[res.canonicalTokens.length - 1]) : '';
    var curCredCtx = segmentsInCredContext(res.canonicalTokens);

    if (typeof val === 'string') {
      var charLimit = Math.max(100, Math.min(12000, Math.floor(Number(opts.limit) || 3200)));
      var part = val.slice(offset, offset + charLimit);
      var more = offset + part.length < val.length;
      return {
        ok: true,
        path: labelPath,
        text: '【字段·' + labelPath + '】string（共 ' + val.length + ' 字；展示 ' + offset + '～' + (offset + part.length) + '）\n' +
          part + (more ? '\n（尚余 ' + (val.length - offset - part.length) + ' 字，可传 offset=' + (offset + part.length) + ' 继续查读）' : '')
      };
    }

    if (isScalar(val)) {
      return { ok: true, path: labelPath, text: '【字段·' + labelPath + '】' + JSON.stringify(val) };
    }

    if (Array.isArray(val)) {
      var aLimit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 30)));
      var aSlice = val.slice(offset, offset + aLimit);
      var aLines = ['【字段·' + labelPath + '】array（共 ' + val.length + ' 项；展示 ' + offset + '～' + (offset + aSlice.length) + '，depth=' + depth + '）'];
      aSlice.forEach(function(item, i) {
        var idx = offset + i;
        var rendered = keysOnly ? summarizeValue(item, '', curParentSeg, curCredCtx) : safeStringify(compactRender(item, 0, depth, '', new WeakSet(), curParentSeg, curCredCtx), 800, curParentSeg, curCredCtx);
        aLines.push('[' + idx + '] ' + rendered);
      });
      if (offset + aSlice.length < val.length) {
        aLines.push('（尚余 ' + (val.length - offset - aSlice.length) + ' 项，可传 offset=' + (offset + aSlice.length) + ' 继续查读）');
      }
      return { ok: true, path: labelPath, text: aLines.join('\n') };
    }

    if (val && typeof val === 'object') {
      var oKeys = Object.keys(val).filter(function(k) { return !isCredentialKey(k, curParentSeg, curCredCtx); });
      var oLimit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 30)));
      var oSlice = oKeys.slice(offset, offset + oLimit);
      var oLines = ['【字段·' + labelPath + '】object（共 ' + oKeys.length + ' 键；展示 ' + offset + '～' + (offset + oSlice.length) + '，depth=' + depth + '）'];
      if (keysOnly) {
        oSlice.forEach(function(k) { oLines.push('· ' + k + ': ' + summarizeValue(val[k], k, curParentSeg, curCredCtx)); });
      } else {
        var subset = {};
        oSlice.forEach(function(k) {
          subset[k] = compactRender(val[k], 0, depth, k, new WeakSet(), curParentSeg, curCredCtx);
        });
        oLines.push(safeStringify(subset, 12000, curParentSeg, curCredCtx));
      }
      if (offset + oSlice.length < oKeys.length) {
        oLines.push('（尚余 ' + (oKeys.length - offset - oSlice.length) + ' 键，可传 offset=' + (offset + oSlice.length) + ' 继续查读）');
      }
      return { ok: true, path: labelPath, text: oLines.join('\n') };
    }

    return { ok: true, path: labelPath, text: '【字段·' + labelPath + '】' + String(val) };
  }

  // 检测正则分支是否含顶层未转义 ^ 或 $ 锚点（忽略字符类 [...] 内部）
  function inspectBranchAnchors(branchSrc) {
    var hasStart = false;
    var hasEnd = false;
    var inCls = false;
    for (var i = 0; i < branchSrc.length; i++) {
      var c = branchSrc[i];
      if (c === '\\' && i + 1 < branchSrc.length) { i++; continue; }
      if (c === '[' && !inCls) { inCls = true; continue; }
      if (c === ']' && inCls) { inCls = false; continue; }
      if (inCls) continue;
      if (c === '^') hasStart = true;
      else if (c === '$') hasEnd = true;
    }
    return { hasStart: hasStart, hasEnd: hasEnd };
  }

  function compileSearchMatcher(query, useRegex) {
    var q = str(query);
    if (!q) return { error: '缺检索关键词（query）' };
    if (q.length > 120) return { error: '检索关键词不可超过 120 字' };
    if (!useRegex) {
      var low = q.toLowerCase();
      return {
        isRegex: false,
        low: low,
        find: function(s) {
          var idx = s.toLowerCase().indexOf(low);
          return idx >= 0 ? { index: idx, length: low.length } : null;
        }
      };
    }
    // 严格拦截灾难性/多项式回溯 ReDoS 风险模式：
    //   1. 禁止反向引用 \1..9 与环视 (?= / (?! / (?<= / (?<!
    //   2. 禁止任何括号分组后直接挂重复量词（如 (a+)+、(a|aa)+、(ab|a)*、(x){2,} 等）
    //   3. 按顶层 | 分支逐段核验：单分支至多 1 处无界量词（+ / * / {m,}）、至多 3 处 ? 量词、至多 2 处有界 {m,n} 且上限 <= 20
    if (/\\[1-9]|\(\?[=!<]/.test(q)) {
      return { error: '正则表达式不允许使用反向引用或环视断言，请简化模式' };
    }
    if (/\)(?:\s*)[+*?{]/.test(q)) {
      return { error: '正则表达式不允许对分组施加量词（防回溯超时，如 (a|aa)+ 或 (a+)+），请简化模式' };
    }
    var branches = [];
    var curBranch = '';
    var parenDepth = 0;
    var inCharClass = false;
    for (var bi = 0; bi < q.length; bi++) {
      var ch = q[bi];
      if (ch === '\\' && bi + 1 < q.length) { curBranch += ch + q[bi + 1]; bi++; continue; }
      if (ch === '[' && !inCharClass) { inCharClass = true; curBranch += ch; continue; }
      if (ch === ']' && inCharClass) { inCharClass = false; curBranch += ch; continue; }
      if (!inCharClass) {
        if (ch === '(') parenDepth++;
        else if (ch === ')' && parenDepth > 0) parenDepth--;
        else if (ch === '|' && parenDepth === 0) { branches.push(curBranch); curBranch = ''; continue; }
      }
      curBranch += ch;
    }
    branches.push(curBranch);

    var compiledBranches = [];
    for (var bj = 0; bj < branches.length; bj++) {
      var br = branches[bj];
      var brUnbounded = 0;
      var brOptional = 0;
      var brBounded = 0;
      var inCls = false;
      for (var ci = 0; ci < br.length; ci++) {
        var c = br[ci];
        if (c === '\\' && ci + 1 < br.length) { ci++; continue; }
        if (c === '[' && !inCls) { inCls = true; continue; }
        if (c === ']' && inCls) { inCls = false; continue; }
        if (inCls) continue;
        if (c === '+' || c === '*') {
          brUnbounded++;
        } else if (c === '?') {
          var prevC = ci > 0 ? br[ci - 1] : '';
          if (prevC !== '(' && prevC !== '+' && prevC !== '*' && prevC !== '?' && prevC !== '}') brOptional++;
        } else if (c === '{') {
          var closeBrace = br.indexOf('}', ci + 1);
          if (closeBrace > ci + 1) {
            var qSpec = br.slice(ci + 1, closeBrace);
            var qm = qSpec.match(/^(\d+)(?:,(\d*))?$/);
            if (qm) {
              var loQ = parseInt(qm[1], 10);
              var hasComma = qSpec.indexOf(',') >= 0;
              var hiQ = hasComma ? (qm[2] === '' ? Infinity : parseInt(qm[2], 10)) : loQ;
              if (!isFinite(hiQ)) {
                brUnbounded++;
              } else {
                brBounded++;
                if (hiQ > 20 || loQ > 20) {
                  return { error: '正则表达式重复次数上限不可超过 20（防回溯超时），请简化模式' };
                }
              }
              ci = closeBrace;
            }
          }
        }
      }
      if (brUnbounded > 1) {
        return { error: '正则表达式单个分支至多包含 1 处无界量词（防多项式回溯），请简化模式' };
      }
      if (brOptional > 3 || brBounded > 2) {
        return { error: '正则表达式单个分支量词过多（防回溯超时），请简化模式' };
      }
      var anchors = inspectBranchAnchors(br);
      try {
        compiledBranches.push({
          src: br,
          re: new RegExp(br, 'i'),
          hasStart: anchors.hasStart,
          hasEnd: anchors.hasEnd
        });
      } catch (be) {
        return { error: '正则表达式语法错误：' + str(be && be.message || be) };
      }
    }
    try {
      var fullRe = new RegExp(q, 'i');
      return {
        isRegex: true,
        branches: compiledBranches,
        find: function(s) {
          var m = fullRe.exec(s);
          return m ? { index: m.index, length: m[0] ? m[0].length : 0 } : null;
        }
      };
    } catch (e) {
      return { error: '正则表达式语法错误：' + str(e && e.message || e) };
    }
  }

  // 长文有界检索：
  //   - 纯子串与带 ^ / $ 锚定的正则严格保持全文语义（绝不把分块边界误当作 ^ 或 $）
  //   - 无锚定正则走重叠分块防多项式回溯
  //   - 凡触及 MAX_SCAN 或超时一律准确返回 incomplete: true
  function matchLongString(s, matcher, deadline) {
    var CHUNK = 4096;
    var OVERLAP = 256;
    var MAX_SCAN = 262144;
    if (Date.now() > deadline) return { match: null, incomplete: true, timedOut: true };

    if (!matcher.isRegex) {
      var pCap = Math.min(s.length, MAX_SCAN);
      var sliceP = pCap < s.length ? s.slice(0, pCap) : s;
      var pHit = matcher.find(sliceP);
      return {
        match: pHit ? { offset: pHit.index, length: pHit.length } : null,
        incomplete: s.length > MAX_SCAN,
        timedOut: false
      };
    }

    var best = null;
    var incomplete = false;
    function recordBest(offset, length) {
      if (!best || offset < best.offset) best = { offset: offset, length: length };
    }

    for (var bi = 0; bi < matcher.branches.length; bi++) {
      if (Date.now() > deadline) return { match: best, incomplete: true, timedOut: true };
      var br = matcher.branches[bi];
      if (br.hasStart && br.hasEnd) {
        if (s.length <= MAX_SCAN) {
          var mBoth = br.re.exec(s);
          if (mBoth) recordBest(mBoth.index, mBoth[0] ? mBoth[0].length : 0);
        } else {
          // 超过扫描上限时绝不截断后假造 $ 命中，诚实标记结果不完整
          incomplete = true;
        }
      } else if (br.hasStart) {
        // ^ 锚定在索引 0：单次 O(N) 扫描，绝不误命中中段分块首
        var sCap = Math.min(s.length, MAX_SCAN);
        var mStart = br.re.exec(sCap < s.length ? s.slice(0, sCap) : s);
        if (mStart) recordBest(mStart.index, mStart[0] ? mStart[0].length : 0);
        else if (s.length > MAX_SCAN) incomplete = true;
      } else if (br.hasEnd) {
        // $ 锚定在真实文尾：只检验真正文尾窗口，绝不把中段分块尾误作 $
        var tailStart = Math.max(0, s.length - CHUNK);
        var tailStr = tailStart > 0 ? s.slice(tailStart) : s;
        var mEnd = br.re.exec(tailStr);
        if (mEnd) recordBest(tailStart + mEnd.index, mEnd[0] ? mEnd[0].length : 0);
        else if (tailStart > 0 && (/[+*]|\{\d*,\}/.test(br.src) || s.length > MAX_SCAN)) incomplete = true;
      } else {
        var cap = Math.min(s.length, MAX_SCAN);
        if (s.length > MAX_SCAN) incomplete = true;
        if (cap <= CHUNK) {
          var mDirect = br.re.exec(cap < s.length ? s.slice(0, cap) : s);
          if (mDirect) recordBest(mDirect.index, mDirect[0] ? mDirect[0].length : 0);
        } else {
          var step = CHUNK - OVERLAP;
          for (var pos = 0; pos < cap; pos += step) {
            if (Date.now() > deadline) return { match: best, incomplete: true, timedOut: true };
            var slice = s.slice(pos, Math.min(cap, pos + CHUNK));
            var mChunk = br.re.exec(slice);
            if (mChunk) {
              recordBest(pos + mChunk.index, mChunk[0] ? mChunk[0].length : 0);
              break;
            }
            if (pos + CHUNK >= cap) break;
          }
        }
      }
    }

    return { match: best, incomplete: incomplete, timedOut: false };
  }

  function formatMatchPreview(s, offset, length) {
    if (s.length <= 120) return s;
    var start = Math.max(0, offset - 36);
    var end = Math.min(s.length, Math.max(start + 100, offset + length + 36));
    var snip = (start > 0 ? '…' : '') + s.slice(start, end) + (end < s.length ? '…' : '');
    return snip + '（offset=' + offset + '，共 ' + s.length + ' 字）';
  }

  function search(game, opts) {
    opts = opts || {};
    var matcher = compileSearchMatcher(opts.query, opts.regex === true);
    if (matcher.error) return { ok: false, reason: matcher.error };
    var rootPath = str(opts.path);
    var includeInternal = opts.includeInternal === true;
    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var limit = Math.max(1, Math.min(80, Math.floor(Number(opts.limit) || 25)));

    if (rootPath && isPathSensitive(game, rootPath)) {
      return { ok: false, reason: '敏感凭据路径不可检索' };
    }
    var startRes = resolvePath(game, rootPath);
    if (!startRes.ok) return { ok: false, reason: startRes.error };
    if (!startRes.exists) return { ok: false, reason: '检索子树「' + rootPath + '」不存在' };
    if (isSensitivePath(startRes.canonicalTokens)) {
      return { ok: false, reason: '敏感凭据路径不可检索' };
    }

    var rootAllowsInternal = includeInternal || startRes.canonicalTokens.some(function(sg) {
      return tokenStr(sg).charAt(0) === '_';
    });

    var MAX_COLLECT = 200;
    var MAX_NODES = 40000;
    var MAX_DEPTH = 12;
    var deadline = Date.now() + 250;
    var hits = [];
    var visited = new WeakSet();
    var nodes = 0;
    var truncated = false;
    var reasonMap = Object.create(null);
    function markTruncated(why) {
      truncated = true;
      if (why) reasonMap[why] = 1;
    }

    function walk(val, toks, depth, entityHint) {
      if (hits.length >= MAX_COLLECT) { markTruncated('命中数达上限'); return; }
      if (nodes >= MAX_NODES) { markTruncated('节点数达上限'); return; }
      if (depth > MAX_DEPTH) { markTruncated('嵌套深度达上限'); return; }
      if ((nodes & 255) === 0 && Date.now() > deadline) { markTruncated('扫描超时'); return; }
      nodes++;
      if (val === null || val === undefined) return;
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        var s = String(val);
        var found = matchLongString(s, matcher, deadline);
        if (found.timedOut) { markTruncated('扫描超时'); }
        else if (found.incomplete) { markTruncated('长文扫描达上限'); }
        if (found.match) {
          hits.push({
            path: joinSegments(toks) || 'GM',
            hint: entityHint,
            preview: formatMatchPreview(s, found.match.offset, found.match.length)
          });
        }
        return;
      }
      if (typeof val !== 'object') return;
      if (visited.has(val)) return;
      visited.add(val);

      if (Array.isArray(val)) {
        var parentSeg = toks.length ? tokenStr(toks[toks.length - 1]) : '';
        for (var i = 0; i < val.length; i++) {
          if (hits.length >= MAX_COLLECT) { markTruncated('命中数达上限'); break; }
          if (nodes >= MAX_NODES) { markTruncated('节点数达上限'); break; }
          if (Date.now() > deadline) { markTruncated('扫描超时'); break; }
          var el = val[i];
          var cTok = canonicalArrayToken(val, i, el, parentSeg);
          var nextHint = entityHint;
          if (!nextHint && el && typeof el === 'object' && (el.name || el.title) && CORE_ENTITY_ARRAYS[parentSeg]) {
            nextHint = str(el.name || el.title);
          }
          walk(el, toks.concat([cTok]), depth + 1, nextHint);
        }
        return;
      }

      var curParentSeg = toks.length ? tokenStr(toks[toks.length - 1]) : '';
      var curCredCtx = segmentsInCredContext(toks);
      var keys = Object.keys(val);
      for (var j = 0; j < keys.length; j++) {
        if (hits.length >= MAX_COLLECT) { markTruncated('命中数达上限'); break; }
        if (nodes >= MAX_NODES) { markTruncated('节点数达上限'); break; }
        if (Date.now() > deadline) { markTruncated('扫描超时'); break; }
        var k = keys[j];
        if (isCredentialKey(k, curParentSeg, curCredCtx)) continue;
        if (SKIP_GEOMETRY_KEYS[k]) continue;
        if (k === 'd' && typeof val[k] === 'string' && val[k].length > 400) continue;
        if (depth === 0 && !rootPath && SKIP_INTERNAL_SEARCH_KEYS[k]) continue;
        if (!rootAllowsInternal && k.charAt(0) === '_') continue;
        var nextToks = toks.concat([makeKeyTok(k)]);
        if (matcher.find(k)) {
          hits.push({
            path: joinSegments(nextToks),
            hint: entityHint,
            preview: '[键名命中] ' + summarizeValue(val[k], k, curParentSeg, curCredCtx)
          });
          if (hits.length >= MAX_COLLECT) { markTruncated('命中数达上限'); break; }
        }
        walk(val[k], nextToks, depth + 1, entityHint);
      }
    }

    walk(startRes.value, startRes.canonicalTokens.slice(), 0, '');

    var truncatedReasons = Object.keys(reasonMap);
    var incompleteNote = truncated
      ? ('（结果不完整：' + (truncatedReasons.length ? truncatedReasons.join('、') : '已达单次扫描上限') + '）')
      : '';

    if (!hits.length) {
      var scopeWord = truncated ? '已扫描范围内' : '全量检索';
      return {
        ok: true,
        total: 0,
        truncated: truncated,
        incomplete: truncated,
        truncatedReasons: truncatedReasons,
        text: (truncated ? '【检索未完整' + incompleteNote + '】' : '') +
          '在「' + (startRes.canonicalPath || 'GM') + '」' + scopeWord + '未命中「' + str(opts.query) + '」' +
          (rootAllowsInternal ? '' : '（默认跳过 _ 内部键，可传 includeInternal=true 重搜）') + '。'
      };
    }

    var page = hits.slice(offset, offset + limit);
    var lines = ['【全局检索·' + (startRes.canonicalPath || 'GM') + '】命中 ' + hits.length + (truncated ? '+' + incompleteNote : '') +
      ' 条；展示 ' + offset + '～' + (offset + page.length) + '：'];
    page.forEach(function(h) {
      lines.push('· ' + h.path + (h.hint ? '（' + h.hint + '）' : '') + ' = ' + h.preview);
    });
    if (offset + page.length < hits.length) {
      lines.push('（尚余 ' + (hits.length - offset - page.length) + ' 条，可传 offset=' + (offset + page.length) + ' 继续翻页）');
    }
    return {
      ok: true,
      total: hits.length,
      truncated: truncated,
      incomplete: truncated,
      truncatedReasons: truncatedReasons,
      text: lines.join('\n')
    };
  }

  function formatDiff(book, opts) {
    opts = opts || {};
    if (!book || typeof book.list !== 'function') {
      return { ok: true, text: '【会话变动账】当前会话尚未接入落账簿。', total: 0 };
    }
    var matter = str(opts.matter);
    var tool = str(opts.tool);
    var allowed = Array.isArray(opts.allowedMatters) ? opts.allowedMatters : null;
    var offset = Math.max(0, Math.floor(Number(opts.offset) || 0));
    var limit = Math.max(1, Math.min(100, Math.floor(Number(opts.limit) || 40)));

    var rows = book.list().filter(function(r) {
      if (!r) return false;
      if (allowed && allowed.indexOf(str(r.matter)) < 0) return false;
      if (matter && str(r.matter) !== matter) return false;
      if (tool && str(r.tool) !== tool) return false;
      return true;
    });

    if (!rows.length) {
      return { ok: true, text: '【会话变动账】尚无符合条件的已落账目（共 0 笔）。', total: 0 };
    }

    var byMatter = Object.create(null);
    rows.forEach(function(r) {
      var m = str(r.matter) || '未归件';
      byMatter[m] = (byMatter[m] || 0) + 1;
    });
    var summaryBits = Object.keys(byMatter).map(function(m) { return m + ':' + byMatter[m]; }).join('、');
    var page = rows.slice(offset, offset + limit);
    var lines = ['【会话变动账】共 ' + rows.length + ' 笔（' + summaryBits + '）；展示 ' + offset + '～' + (offset + page.length) + '：'];
    page.forEach(function(r) {
      var head = '· [' + (r.receipt || '?') + '] 第' + (r.round || '?') + '轮 · ' + (r.matter || '?') + ' · ' + (r.tool || '?');
      if (r.path) {
        var bStr = r.before !== undefined ? safeStringify(r.before, 100) : 'undefined';
        var aStr = r.after !== undefined ? safeStringify(r.after, 100) : 'undefined';
        head += ' | ' + r.path + ' (' + (r.op || 'edit') + '): ' + bStr + ' → ' + aStr;
      } else if (r.ledger) {
        head += ' | ' + ledgerPath(r.ledger) + (r.kind ? ' (' + r.kind + ')' : '') + (r.visibility ? ' [' + r.visibility + ']' : '');
      } else if (r.key && r.value !== undefined) {
        head += ' | ' + r.key + ' = ' + safeStringify(r.value, 80);
      } else {
        var copyRow = {};
        Object.keys(r).forEach(function(k) {
          if (k === 'matter' || k === 'tool' || k === 'field' || k === 'receipt' || k === 'round' || k === 'moves' || k === 'landed') return;
          copyRow[k] = r[k];
        });
        head += ' | ' + safeStringify(copyRow, 180);
      }
      if (r.slip) head += ' [⚠回执异常:' + r.slip + ']';
      lines.push(head);
    });
    if (offset + page.length < rows.length) {
      lines.push('（尚余 ' + (rows.length - offset - page.length) + ' 笔，可传 offset=' + (offset + page.length) + ' 继续翻页）');
    }
    return { ok: true, text: lines.join('\n'), total: rows.length };
  }

  // ─── 2. 动态结构化账册（GM.customLedgers）统一数据契约 ───
  function ledgerCapOf(game, cfg) {
    var raw = cfg && cfg.conf && cfg.conf.refereeLedgerCap;
    if (raw == null && game && game.conf) raw = game.conf.refereeLedgerCap;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1) {
      return Math.min(LEDGER_MAX_CAP, raw);
    }
    return LEDGER_DEFAULT_CAP;
  }

  function normalizeLedgerName(raw) {
    var s = str(raw);
    if (!s || s.length > LEDGER_NAME_MAX) return '';
    if (/[\u0000-\u001f.<>\[\]{}|\\/"']/.test(s) || s.charAt(0) === '_') return '';
    if (PROTO_KEY_RE.test(s)) return '';
    return s;
  }

  function isLedgerPublicVisible(entry) {
    if (!entry || typeof entry !== 'object') return false;
    if (entry.originKind !== 'referee-ledger') return false;
    if (entry.hidden || entry.private || entry.secret) return false;
    if (entry.visibility !== 'public') return false;
    if (entry.sourceVisibility === 'hidden') return false;
    var M = Referee.Measures;
    var basis = M && typeof M.normalizePublicBasis === 'function' ? M.normalizePublicBasis(entry.publicBasis) : entry.publicBasis;
    if (!basis || typeof basis !== 'object' || !str(basis.ref) || !str(basis.label)) return false;
    return !!str(entry.publicDescription);
  }

  function validateJsonPayload(val, opts, depth, parentSeg, inCredCtx) {
    opts = opts || {};
    depth = depth || 0;
    var maxDepth = opts.maxDepth || EDIT_MAX_DEPTH;
    var maxArray = opts.maxArray || EDIT_MAX_ARRAY;
    var maxKeys = opts.maxKeys || LEDGER_MAX_KEYS;
    var maxBytes = opts.maxBytes || EDIT_MAX_BYTES;
    if (depth === 0) {
      var serializedBytes = rawJsonByteLength(val);
      if (!isFinite(serializedBytes) || serializedBytes > maxBytes) {
        return { ok: false, reason: '单次写入数据体过大（' + serializedBytes + ' 字节，上限 ' + maxBytes + ' 字节）' };
      }
    }
    if (depth > maxDepth) return { ok: false, reason: '数据结构嵌套过深（最多 ' + maxDepth + ' 层）' };
    if (val === null || typeof val === 'boolean') return { ok: true };
    if (typeof val === 'number') {
      return isFinite(val) ? { ok: true } : { ok: false, reason: '数值须为有限数' };
    }
    if (typeof val === 'string') {
      if (val.length > 4000) return { ok: false, reason: '单段文本不可超过 4000 字' };
      if (CODE_LIKE_RE.test(val)) return { ok: false, reason: '写入内容严禁夹带脚本或可执行代码' };
      return { ok: true };
    }
    var credCtx = inCredCtx === true || !!(parentSeg && CREDENTIAL_PARENT_RE.test(str(parentSeg)));
    if (Array.isArray(val)) {
      if (val.length > maxArray) return { ok: false, reason: '数组长度超出上限（最多 ' + maxArray + ' 项）' };
      for (var i = 0; i < val.length; i++) {
        var cr = validateJsonPayload(val[i], opts, depth + 1, parentSeg, credCtx);
        if (!cr.ok) return cr;
      }
    } else if (isPlainObject(val)) {
      var keys = Object.keys(val);
      if (keys.length > maxKeys) return { ok: false, reason: '对象键数超出上限（最多 ' + maxKeys + ' 键）' };
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        if (PROTO_KEY_RE.test(k)) return { ok: false, reason: '禁止写入原型链保留键：' + k };
        if (k.charAt(0) === '_') return { ok: false, reason: '禁止通过通用写口写入下划线开头的内部键：' + k };
        if (isCredentialKey(k, parentSeg, credCtx)) return { ok: false, reason: '禁止通过通用写口或账册写入敏感凭据键：' + k };
        if (k.length > 80) return { ok: false, reason: '对象键名不可超过 80 字：' + k.slice(0, 24) };
        if (CODE_LIKE_RE.test(k)) return { ok: false, reason: '对象键名严禁夹带可执行代码' };
        var vr = validateJsonPayload(val[k], opts, depth + 1, k, credCtx || CREDENTIAL_PARENT_RE.test(k));
        if (!vr.ok) return vr;
      }
    } else {
      return { ok: false, reason: '只允许写入纯 JSON 值（数、字、是非、null、普通对象或数组）' };
    }
    return { ok: true };
  }

  function listLedgers(game) {
    var box = game && game.customLedgers;
    if (!box || typeof box !== 'object' || Array.isArray(box)) return [];
    var out = [];
    Object.keys(box).forEach(function(k) {
      var e = box[k];
      if (!e || typeof e !== 'object' || e.originKind !== 'referee-ledger') return;
      out.push({
        name: k,
        kind: e.kind === 'object' ? 'object' : 'array',
        path: ledgerDataPath(k),
        description: str(e.description),
        owner: str(e.owner) || '全局',
        createdTurn: e.createdTurn,
        updatedTurn: e.updatedTurn,
        visibility: isLedgerPublicVisible(e) ? 'public' : 'hidden',
        publicDescription: str(e.publicDescription),
        size: Array.isArray(e.data) ? e.data.length : (e.data && typeof e.data === 'object' ? Object.keys(e.data).length : 0)
      });
    });
    return out;
  }

  function listPublicLedgers(game) {
    var box = game && game.customLedgers;
    if (!box || typeof box !== 'object' || Array.isArray(box)) return [];
    var out = [];
    Object.keys(box).forEach(function(k) {
      var e = box[k];
      if (!isLedgerPublicVisible(e)) return;
      out.push({
        name: k,
        kind: e.kind === 'object' ? 'object' : 'array',
        path: ledgerDataPath(k),
        owner: str(e.owner) || '全局',
        createdTurn: e.createdTurn,
        updatedTurn: e.updatedTurn,
        publicDescription: str(e.publicDescription),
        publicBasis: clone(e.publicBasis),
        data: clone(e.data)
      });
    });
    return out;
  }

  function getLedger(game, rawName) {
    var nm = normalizeLedgerName(rawName);
    if (!nm || !game || !game.customLedgers || typeof game.customLedgers !== 'object') return null;
    if (!hasOwn(game.customLedgers, nm)) return null;
    var entry = game.customLedgers[nm];
    if (!entry || typeof entry !== 'object' || entry.originKind !== 'referee-ledger') return null;
    return { name: nm, entry: entry };
  }

  function viewLedger(game, rawName) {
    var hit = getLedger(game, rawName);
    if (!hit) return null;
    var e = hit.entry;
    var vis = isLedgerPublicVisible(e) ? '公开' : '内部隐匿';
    var sz = Array.isArray(e.data) ? (e.data.length + ' 项') : (Object.keys(e.data || {}).length + ' 键');
    var text = ledgerPath(hit.name) + '（' + e.kind + '，' + sz + '，归属 ' + (str(e.owner) || '全局') +
      '，可见性 ' + vis + (str(e.description) ? '；' + str(e.description) : '') + '）';
    var sig = fnv1a(safeStringify([hit.name, e.kind, vis, str(e.publicDescription), e.data]));
    var cleanEntry = clone(e);
    if (cleanEntry && typeof cleanEntry === 'object') delete cleanEntry._secretGuard;
    return { key: 'ledger:' + hit.name, name: hit.name, path: ledgerDataPath(hit.name), text: text, signature: sig, entry: cleanEntry };
  }

  function checkLedgerWriteContract(game, lName, subToks, op, hasMatch) {
    if (!lName) return '不可经 anyPath 整体修改或新建 GM.customLedgers；请调用专门写口 createLedger 新建自定义账册';
    var dPath = ledgerDataPath(lName);
    if (!subToks.length) {
      return '不可经 anyPath 直接新建、整体覆盖、合并或删除账册壳「' + ledgerPath(lName) + '」；新建请用 createLedger，读写内容请定位到 ' + dPath;
    }
    var lField = tokenStr(subToks[0]);
    if (lField !== 'data') {
      if (LEDGER_VISIBILITY_KEYS[lField]) {
        return '自定义账册「' + lName + '」的可见性与公开说明不可经 anyPath 暗改；请改用专门写口 setLedgerVisibility 办理';
      }
      if (LEDGER_META_KEYS[lField]) {
        return '自定义账册「' + lName + '」的元数据（' + lField + '）不可经 anyPath 篡改；账册内容请读写 ' + dPath;
      }
      return '自定义账册「' + lName + '」仅允许读写 .data 子树（路径 ' + dPath + '）';
    }
    if (subToks.length === 1 && op === 'remove') {
      var liveLedger = game && game.customLedgers && hasOwn(game.customLedgers, lName) ? game.customLedgers[lName] : null;
      // 自定义数组账册按唯一 match 条件删除单项属合法数据编辑，放行交 planEdit 核验唯一匹配
      if (hasMatch && liveLedger && Array.isArray(liveLedger.data)) return '';
      return '不可删除自定义账册「' + lName + '」的 data 根容器；可将其设为 [] / {} 或按索引/唯一 match 条件移除其中条目';
    }
    return '';
  }

  function validateLedgerCreate(game, cfg, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪，不能建账册' };
    input = input || {};
    var name = normalizeLedgerName(input.name);
    if (!name) return { ok: false, reason: '账册名须为 1 至 ' + LEDGER_NAME_MAX + ' 字，不可含点号、括号、引号、斜杠或下划线开头' };
    var M = Referee.Measures;
    if ((M && typeof M.isReservedName === 'function' && M.isReservedName(name)) || CORE_ROOT_COLLECTIONS[name]) {
      return { ok: false, reason: '「' + name + '」与核心世界账本撞名，不可另建平行账册，请走既有专门写口' };
    }
    if (game.customLedgers && hasOwn(game.customLedgers, name)) {
      return { ok: false, reason: '自定义账册「' + name + '」已存在（路径 ' + ledgerDataPath(name) + '），请直接用 anyPath 读写' };
    }
    var cap = ledgerCapOf(game, cfg);
    var cur = listLedgers(game).length;
    if (cur >= cap) return { ok: false, reason: '本局自定义账册已达上限（' + cur + '/' + cap + '），不可继续新建' };
    var kind = str(input.kind) || 'array';
    if (kind !== 'array' && kind !== 'object') return { ok: false, reason: 'kind 只能是 array（名录列表）或 object（键值表册）' };
    var desc = str(input.description);
    if (!desc || desc.length > LEDGER_DESC_MAX) return { ok: false, reason: '说明（description）须为 1 至 ' + LEDGER_DESC_MAX + ' 字' };
    if (CODE_LIKE_RE.test(desc)) return { ok: false, reason: '说明严禁夹带可执行代码' };
    var reason = str(input.reason);
    if (!reason || reason.length > LEDGER_REASON_MAX) return { ok: false, reason: '缘由（reason）须为 1 至 ' + LEDGER_REASON_MAX + ' 字' };
    if (CODE_LIKE_RE.test(reason)) return { ok: false, reason: '缘由严禁夹带可执行代码' };
    var owner = str(input.owner) || '全局';
    if (owner.length > 40) return { ok: false, reason: '归属说明过长（40 字以内）' };

    var initData = input.data !== undefined ? input.data : (kind === 'array' ? [] : {});
    if (kind === 'array' && !Array.isArray(initData)) return { ok: false, reason: 'kind=array 时初始 data 须为数组' };
    if (kind === 'object' && !isPlainObject(initData)) return { ok: false, reason: 'kind=object 时初始 data 须为普通对象' };
    var dataCheck = validateJsonPayload(initData, { maxBytes: LEDGER_MAX_BYTES, maxArray: LEDGER_MAX_ARRAY, maxKeys: LEDGER_MAX_KEYS });
    if (!dataCheck.ok) return dataCheck;

    var rawVis = str(input.visibility);
    if (rawVis && rawVis !== 'hidden' && rawVis !== 'public') return { ok: false, reason: 'visibility 只能选 hidden 或 public' };
    var rawPubDesc = str(input.publicDescription);
    if (rawPubDesc.length > LEDGER_PUBLIC_DESC_MAX) return { ok: false, reason: 'publicDescription 不可超过 ' + LEDGER_PUBLIC_DESC_MAX + ' 字' };
    if (CODE_LIKE_RE.test(rawPubDesc)) return { ok: false, reason: 'publicDescription 严禁夹带可执行代码' };
    var sourceVisibility = str(input.sourceVisibility) === 'public' ? 'public' : 'hidden';
    var basis = M && typeof M.normalizePublicBasis === 'function' ? M.normalizePublicBasis(input.publicBasis) : null;
    var canBePublic = rawVis === 'public' && sourceVisibility === 'public' && !!basis && !!rawPubDesc;

    return {
      ok: true,
      spec: {
        name: name,
        kind: kind,
        description: desc,
        owner: owner,
        reason: reason,
        data: clone(initData),
        visibility: canBePublic ? 'public' : 'hidden',
        sourceVisibility: sourceVisibility,
        sourceMatterId: str(input.sourceMatterId).slice(0, 60),
        publicBasis: canBePublic ? basis : null,
        publicDescription: canBePublic ? rawPubDesc : ''
      }
    };
  }

  function createLedger(game, cfg, input) {
    var checked = validateLedgerCreate(game, cfg, input);
    if (!checked.ok) return checked;
    var s = checked.spec;
    if (!game.customLedgers || typeof game.customLedgers !== 'object' || Array.isArray(game.customLedgers)) {
      game.customLedgers = {}; // arch-ok TM.Referee.WorldOps owns GM.customLedgers container
    }
    var turn = Number(game.turn) || 0;
    var isPublic = s.visibility === 'public' && s.sourceVisibility === 'public' && !!s.publicBasis && !!s.publicDescription;
    var entry = {
      name: s.name,
      kind: s.kind,
      description: s.description,
      owner: s.owner,
      reason: s.reason,
      originKind: 'referee-ledger',
      createdTurn: turn,
      updatedTurn: turn,
      visibility: isPublic ? 'public' : 'hidden',
      sourceVisibility: s.sourceVisibility === 'public' ? 'public' : 'hidden',
      sourceMatterId: s.sourceMatterId || '',
      publicBasis: isPublic ? clone(s.publicBasis) : null,
      publicDescription: isPublic ? s.publicDescription : '',
      data: clone(s.data)
    };
    if (!isPublic) {
      foldLedgerSecretGuard(entry, [entry.name, entry.description, entry.reason, entry.data]);
    } else {
      foldLedgerSecretGuard(entry, [entry.description, entry.reason]);
    }
    game.customLedgers[s.name] = entry; // arch-ok TM.Referee.WorldOps creates referee-owned custom ledger entry
    var outEntry = clone(entry);
    delete outEntry._secretGuard;
    return { ok: true, name: s.name, path: ledgerDataPath(s.name), entry: outEntry };
  }

  function setLedgerVisibility(game, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪' };
    input = input || {};
    var hit = getLedger(game, input.name);
    if (!hit) return { ok: false, reason: '未找到自定义账册「' + str(input.name) + '」' };
    var nextVis = str(input.visibility);
    if (nextVis !== 'public' && nextVis !== 'hidden') return { ok: false, reason: 'visibility 只能选 hidden 或 public' };
    var e = hit.entry;
    var beforeVis = isLedgerPublicVisible(e) ? 'public' : 'hidden';
    var turn = Number(game.turn) || 0;
    if (nextVis === 'hidden') {
      e.visibility = 'hidden'; // arch-ok TM.Referee.WorldOps transitions custom ledger visibility
      e.publicBasis = null; // arch-ok TM.Referee.WorldOps clears publicBasis when hiding ledger
      e.publicDescription = ''; // arch-ok TM.Referee.WorldOps clears publicDescription when hiding ledger
      e.updatedTurn = turn; // arch-ok TM.Referee.WorldOps stamps ledger update turn
      foldLedgerSecretGuard(e, [e.name, e.description, e.reason, e.data]);
      var hOut = clone(e);
      delete hOut._secretGuard;
      return { ok: true, name: hit.name, before: beforeVis, after: 'hidden', entry: hOut };
    }
    var M = Referee.Measures;
    var basis = M && typeof M.normalizePublicBasis === 'function' ? M.normalizePublicBasis(input.publicBasis) : null;
    var pubDesc = str(input.publicDescription);
    if (!basis) return { ok: false, reason: '公开自定义账册须提供经核验的公开凭据（publicBasis）' };
    if (!pubDesc || pubDesc.length > LEDGER_PUBLIC_DESC_MAX) {
      return { ok: false, reason: '公开自定义账册须提供 1 至 ' + LEDGER_PUBLIC_DESC_MAX + ' 字的玩家可知描述（publicDescription）' };
    }
    if (CODE_LIKE_RE.test(pubDesc)) return { ok: false, reason: 'publicDescription 严禁夹带可执行代码' };
    // 公开之前先对内部说明、缘由与历史隐藏内容留痕（仅明确公开的账册名与 publicDescription 会由 normPub 放行）
    if (beforeVis === 'hidden') foldLedgerSecretGuard(e, [e.description, e.reason, e.data]);
    e.visibility = 'public'; // arch-ok TM.Referee.WorldOps transitions custom ledger visibility
    e.sourceVisibility = 'public'; // arch-ok TM.Referee.WorldOps marks formal publication source visibility
    e.publicBasis = clone(basis); // arch-ok TM.Referee.WorldOps records verified publicBasis
    e.publicDescription = pubDesc; // arch-ok TM.Referee.WorldOps records player-facing description
    if (basis.matterId) e.publishedByMatterId = basis.matterId; // arch-ok TM.Referee.WorldOps records publishing matter id
    e.updatedTurn = turn; // arch-ok TM.Referee.WorldOps stamps ledger update turn
    var pOut = clone(e);
    delete pOut._secretGuard;
    return { ok: true, name: hit.name, before: beforeVis, after: 'public', entry: pOut };
  }

  // ─── 3. 实体层统一不变量索引与结构化编辑门禁（覆盖同一对象的所有访问形式、别名、玩家镜像与深层合并） ───
  function buildWorldEntityIndex(game) {
    var protectedRoots = new Map();
    var entityRole = new Map();
    var protectedArrays = new Map();
    if (!game || typeof game !== 'object') {
      return { protectedRoots: protectedRoots, entityRole: entityRole, protectedArrays: protectedArrays };
    }

    function markRoot(obj, name) {
      if (obj && typeof obj === 'object' && !protectedRoots.has(obj)) {
        protectedRoots.set(obj, { rootName: name, reason: PROTECTED_ROOT_REASONS[name] || ('核心世界账本「' + name + '」不可经任意改直写') });
      }
    }
    function markArr(a, reason) {
      if (Array.isArray(a) && !protectedArrays.has(a)) protectedArrays.set(a, reason);
    }
    function markEntity(obj, info) {
      if (obj && typeof obj === 'object' && !entityRole.has(obj)) entityRole.set(obj, info);
    }

    Object.keys(PROTECTED_ROOT_REASONS).forEach(function(rk) {
      if (hasOwn(game, rk)) markRoot(game[rk], rk);
    });
    if (game.globalState && typeof game.globalState === 'object' && game.globalState.taxPressure && typeof game.globalState.taxPressure === 'object') {
      protectedRoots.set(game.globalState.taxPressure, { rootName: 'globalState.taxPressure', reason: '全局税压属全局势态，不可经任意改直写；请改用 taxPressure 写口' });
    }

    var arrayBindings = [
      { key: 'chars', role: 'char', reason: '核心人物名册不可整体替换、追加或删除' },
      { key: 'allCharacters', role: 'char', reason: '核心人物名册不可整体替换、追加或删除' },
      { key: 'facs', role: 'fac', reason: '核心势力名册不可整体替换、追加或删除' },
      { key: 'factions', role: 'fac', reason: '核心势力名册不可整体替换、追加或删除' },
      { key: 'armies', role: 'army', reason: '核心军队名册不可整体替换、追加或删除' },
      { key: 'parties', role: 'party', reason: '核心党派名册不可整体替换、追加或删除' },
      { key: 'classes', role: 'class', reason: '核心阶层名册不可整体替换、追加或删除' },
      { key: 'items', role: 'item', reason: '核心物品名册不可整体替换、追加或删除' }
    ];
    arrayBindings.forEach(function(b) {
      var list = game[b.key];
      if (!Array.isArray(list)) return;
      markArr(list, b.reason);
      for (var i = 0; i < list.length; i++) {
        if (list[i] && typeof list[i] === 'object') markEntity(list[i], { role: b.role });
      }
    });

    if (Array.isArray(game.culturalWorks)) {
      markArr(game.culturalWorks, '文苑典籍集合不可整体替换或删除');
      for (var ci = 0; ci < game.culturalWorks.length; ci++) {
        var cw = game.culturalWorks[ci];
        if (cw && typeof cw === 'object') markEntity(cw, { role: 'culturalWork', isPreset: !!cw._scenarioPreset });
      }
    }

    if (game.vars && typeof game.vars === 'object') {
      Object.keys(game.vars).forEach(function(vk) {
        var vo = game.vars[vk];
        if (vo && typeof vo === 'object') markEntity(vo, { role: 'var', varKey: vk });
      });
    }

    if (game.customLedgers && typeof game.customLedgers === 'object' && !Array.isArray(game.customLedgers)) {
      Object.keys(game.customLedgers).forEach(function(lk) {
        var lo = game.customLedgers[lk];
        if (lo && typeof lo === 'object') {
          markEntity(lo, { role: 'ledgerShell', ledgerName: lk });
          if (lo.data && typeof lo.data === 'object') markEntity(lo.data, { role: 'ledgerData', ledgerName: lk });
        }
      });
    }

    // 官制树实体与结构数组索引
    var seenOffice = new WeakSet();
    function walkOffice(node) {
      if (!node || typeof node !== 'object' || seenOffice.has(node)) return;
      seenOffice.add(node);
      if (Array.isArray(node)) {
        markArr(node, '官制核心结构数组不可整体替换、追加或删除');
        for (var i = 0; i < node.length; i++) walkOffice(node[i]);
        return;
      }
      markEntity(node, { role: 'officeNode' });
      ['departments', 'positions', 'children', 'subs'].forEach(function(k) {
        if (Array.isArray(node[k])) walkOffice(node[k]);
      });
    }
    if (game.officeTree) walkOffice(game.officeTree);

    // 行政区划与地图地块实体与结构数组索引
    var seenRegion = new WeakSet();
    function walkRegionTree(node) {
      if (!node || typeof node !== 'object' || seenRegion.has(node)) return;
      seenRegion.add(node);
      if (Array.isArray(node)) {
        markArr(node, '行政区划/地图核心结构数组不可整体替换、追加或删除');
        for (var i = 0; i < node.length; i++) walkRegionTree(node[i]);
        return;
      }
      markEntity(node, { role: 'regionNode' });
      ['divisions', 'children', 'subRegions', 'subdivisions', 'subs', 'regions'].forEach(function(k) {
        if (Array.isArray(node[k])) walkRegionTree(node[k]);
      });
    }
    if (game.adminHierarchy && typeof game.adminHierarchy === 'object') {
      if (Array.isArray(game.adminHierarchy)) {
        walkRegionTree(game.adminHierarchy);
      } else if (Array.isArray(game.adminHierarchy.divisions)) {
        markEntity(game.adminHierarchy, { role: 'regionContainer' });
        walkRegionTree(game.adminHierarchy.divisions);
      } else {
        markEntity(game.adminHierarchy, { role: 'regionContainer' });
        Object.keys(game.adminHierarchy).forEach(function(fk) {
          var br = game.adminHierarchy[fk];
          if (!br || typeof br !== 'object') return;
          if (Array.isArray(br)) walkRegionTree(br);
          else {
            markEntity(br, { role: 'regionContainer' });
            if (Array.isArray(br.divisions)) walkRegionTree(br.divisions);
            if (Array.isArray(br.children)) walkRegionTree(br.children);
          }
        });
      }
    }
    if (game.mapData && typeof game.mapData === 'object' && Array.isArray(game.mapData.regions)) {
      walkRegionTree(game.mapData.regions);
    }
    if (game.map && typeof game.map === 'object' && Array.isArray(game.map.regions)) {
      walkRegionTree(game.map.regions);
    }
    if (game.regionMap && typeof game.regionMap === 'object') {
      Object.keys(game.regionMap).forEach(function(rk) {
        if (game.regionMap[rk] && typeof game.regionMap[rk] === 'object') markEntity(game.regionMap[rk], { role: 'regionNode' });
      });
    }
    if (game.provinceStats && typeof game.provinceStats === 'object') {
      Object.keys(game.provinceStats).forEach(function(pk) {
        if (game.provinceStats[pk] && typeof game.provinceStats[pk] === 'object') markEntity(game.provinceStats[pk], { role: 'regionNode' });
      });
    }

    return { protectedRoots: protectedRoots, entityRole: entityRole, protectedArrays: protectedArrays };
  }

  function entityRoleLabel(role) {
    var map = {
      char: '人物', fac: '势力', army: '军队', party: '党派', 'class': '阶层',
      item: '物品', culturalWork: '典籍', officeNode: '官职节点', regionNode: '区划/地块节点',
      regionContainer: '区划容器', var: '变量/记量', ledgerShell: '自定义账册壳'
    };
    return map[role] || '核心实体';
  }

  function presetCulturalObjError(obj, propName, op, payload) {
    if (!obj || typeof obj !== 'object' || !obj._scenarioPreset) return '';
    if (!propName) {
      if (op === 'remove') return '预设典籍不可删除';
      if (op === 'set') return '预设典籍不可整体覆盖；如需补充非正文自定义标注请用 op="merge"';
      if (op === 'merge' && isPlainObject(payload)) {
        var ks = Object.keys(payload);
        for (var i = 0; i < ks.length; i++) {
          if (PRESET_CULTURAL_PROTECTED_FIELDS[ks[i]]) return '预设典籍正文不可改写';
        }
      }
      return '';
    }
    if (PRESET_CULTURAL_PROTECTED_FIELDS[propName]) return '预设典籍正文不可改写';
    return '';
  }

  // 针对某个实际容器对象的某个键（或元素）执行实体层守护
  function guardPropertyOnContainer(game, idx, container, key, childToks, op, payload, opts) {
    opts = opts || {};
    var normPath = joinSegments(childToks);
    var keyStr = String(key);

    if (PROTO_KEY_RE.test(keyStr)) return '路径包含非法原型键：' + keyStr;
    if (keyStr.charAt(0) === '_') return '路径「' + normPath + '」属于内部下划线字段，不可经任意改写入';
    var prevSeg = childToks.length >= 2 ? tokenStr(childToks[childToks.length - 2]) : '';
    if (isCredentialKey(keyStr, prevSeg, segmentsInCredContext(childToks.slice(0, -1)))) {
      return '路径「' + normPath + '」属于敏感凭据字段，不可经任意改写入';
    }

    // 1. 直接修改受保护根账本对象内部
    if (idx.protectedRoots.has(container)) {
      return idx.protectedRoots.get(container).reason;
    }

    // 2. 直接修改受保护核心数组（chars/allCharacters/facs/armies/divisions/positions 等）
    if (idx.protectedArrays.has(container)) {
      if (op === 'merge') return '';
      return idx.protectedArrays.get(container) + '（「' + normPath + '」不可整替、追加或删除；补充自定义属性请定位到具体非受控子键或对实体用 op="merge"）';
    }

    // 3. 容器是 GM 根对象
    if (container === game) {
      if (PLAYER_IDENTITY_TOP_KEYS[keyStr]) return PROTECTED_ROOT_REASONS.clock;
      if (PROTECTED_ROOT_REASONS[keyStr]) return PROTECTED_ROOT_REASONS[keyStr];
      if (keyStr === 'vars') return '不可整体覆盖或增删 GM.vars；新增数值量请用 registerMeasure';
      if (keyStr === 'customLedgers') return '不可经 anyPath 整体修改或新建 GM.customLedgers；请调用专门写口 createLedger 新建自定义账册';
      if (CORE_ROOT_COLLECTIONS[keyStr]) {
        return '核心世界集合「' + keyStr + '」不可经 anyPath 整体覆盖、追加或删除；请改用对应专门写口或定位到其允许改写的子属性';
      }
      if (!hasOwn(game, keyStr)) {
        return '不可经 anyPath 在 GM 顶层凭空新增根键「' + keyStr + '」；如需建立新的结构化账册或名录，请调用 createLedger 建在 GM.customLedgers 下';
      }
      if (op === 'remove') {
        if (opts.hasMatch && Array.isArray(game[keyStr])) return '';
        return '不可经 anyPath 删除顶层世界字段「' + keyStr + '」';
      }
      return '';
    }

    // 4. 容器是某受管实体对象
    var roleInfo = idx.entityRole.get(container);
    if (roleInfo) {
      if (roleInfo.role === 'var') {
        var M = Referee.Measures;
        if (M && typeof M.checkWriteContract === 'function') {
          var nextV = op === 'delta' && typeof container.value === 'number' && typeof payload === 'number'
            ? container.value + payload : (op === 'set' ? payload : undefined);
          var mErr = M.checkWriteContract(game, roleInfo.varKey, [keyStr], op, nextV);
          if (mErr) return mErr;
        }
        return '';
      }
      if (roleInfo.role === 'ledgerShell') {
        return checkLedgerWriteContract(game, roleInfo.ledgerName, [makeKeyTok(keyStr)], op, opts.hasMatch);
      }
      if (roleInfo.role === 'culturalWork' && roleInfo.isPreset) {
        return presetCulturalObjError(container, keyStr, op, payload);
      }
      if (roleInfo.role === 'regionContainer') {
        if (STRUCTURAL_ARRAY_KEYS[keyStr] && (op === 'set' || op === 'remove' || op === 'push')) {
          return '核心结构数组「' + normPath + '」不可经 anyPath 整体替换、追加或删除';
        }
        if (op === 'remove') return '核心区划容器键「' + normPath + '」不可经 anyPath 删除';
        return '';
      }
      var protectedSet = ENTITY_PROTECTED_FIELDS[roleInfo.role];
      if (protectedSet && protectedSet[keyStr]) {
        if (roleInfo.role === 'regionNode' || roleInfo.role === 'officeNode') {
          if (STRUCTURAL_ARRAY_KEYS[keyStr]) {
            return '核心结构数组「' + normPath + '」不可经 anyPath 整体替换、追加或删除；请定位到具体节点的非受控自定义属性';
          }
        }
        var U2 = pathUtils();
        var dotChild = childToks.map(tokenStr).join('.');
        if (U2 && typeof U2.isPathBlocked === 'function' && (U2.isPathBlocked(normPath) || U2.isPathBlocked(dotChild))) {
          return '路径「' + normPath + '」属于系统禁区，不可经任意改写入';
        }
        if (/^(?:alive|dead|officialTitle|officialPosition|office|officeId)$/.test(keyStr) && roleInfo.role === 'char') {
          return '路径「' + normPath + '」属于系统禁区（生死/官职须走对应专门写口），不可经任意改写入';
        }
        if (/^(?:id|name|isPlayer|faction|factionId|originKind|visibility|sourceVisibility|publicBasis|publicDescription|hidden|private|secret)$/.test(keyStr)) {
          return entityRoleLabel(roleInfo.role) + '核心身份或控制字段「' + normPath + '」不可经 anyPath 改写或删除';
        }
        var toolHint = {
          char: 'person',
          fac: 'fortune、succession 或 diplomacy',
          army: 'army',
          party: 'partyFortune、partyAgenda、partyBond 或 partyChief',
          'class': 'classInfluence、classDemand 或 classAlert',
          item: 'item',
          officeNode: 'office',
          regionNode: 'office 或地方专门写口'
        }[roleInfo.role] || '专门写口';
        return entityRoleLabel(roleInfo.role) + '的核心受控字段「' + keyStr + '」（' + normPath + '）已有专门写口 ' + toolHint + '，不可经 anyPath 绕过';
      }
    }

    // 5. 兜底检查：容器本身带有 _scenarioPreset === true（即使挂在任意别名路径下）
    if (container && typeof container === 'object' && container._scenarioPreset === true) {
      return presetCulturalObjError(container, keyStr, op, payload);
    }

    // 6. globalState.taxPressure 直接属性保护
    if (container === game.globalState && keyStr === 'taxPressure') {
      return '全局税压属全局势态，不可经任意改直写；请改用 taxPressure 写口';
    }

    return '';
  }

  // 变更前旧子树守护：凡整替（set / merge 覆盖非纯对象）或删除（remove），递归检查旧值里是否含内部键、受控实体、预设典籍、玩家标记或受保护数组
  function guardExistingSubtree(game, idx, baseToks, op, existingVal, inLedgerData) {
    if (existingVal === null || existingVal === undefined || typeof existingVal !== 'object') return '';
    var seen = new WeakSet();
    var walkExisting = function(curToks, node, depth) {
      if (node === null || node === undefined || typeof node !== 'object') return '';
      if (seen.has(node) || depth > 12) return '';
      seen.add(node);

      if (idx.protectedRoots.has(node)) {
        return '目标「' + joinSegments(baseToks) + '」包含核心账本「' + idx.protectedRoots.get(node).rootName + '」，不可整体替换或删除';
      }
      if (idx.protectedArrays.has(node)) {
        return '目标「' + joinSegments(baseToks) + '」包含受保护的核心结构数组（' + joinSegments(curToks) + '），不可整体替换或删除';
      }
      var rInfo = idx.entityRole.get(node);
      if (rInfo && rInfo.role !== 'ledgerData') {
        if (rInfo.role === 'culturalWork' && rInfo.isPreset) return '预设典籍不可删除或整体覆盖';
        return '目标「' + joinSegments(baseToks) + '」包含核心受管对象（' + entityRoleLabel(rInfo.role) + '：' + joinSegments(curToks) + '），不可整体替换或删除；如需补充非受控字段请用 op="merge"';
      }
      if (node._scenarioPreset === true) return '预设典籍不可删除或整体覆盖';
      if (node.isPlayer === true) return '目标「' + joinSegments(baseToks) + '」包含玩家身份对象，不可整体替换或删除';

      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) {
          var elErr = walkExisting(curToks.concat([makeIndexTok(i)]), node[i], depth + 1);
          if (elErr) return elErr;
        }
        return '';
      }

      if (inLedgerData) return '';

      var keys = Object.keys(node);
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        var childToks = curToks.concat([makeKeyTok(k)]);
        if (k.charAt(0) === '_' || PROTO_KEY_RE.test(k)) {
          return '目标「' + joinSegments(baseToks) + '」包含内部受保护字段「' + joinSegments(childToks) + '」，不可整体替换或删除；请改用 op="merge" 或修改非受控自定义子字段';
        }
        var propErr = guardPropertyOnContainer(game, idx, node, k, childToks, op, null);
        if (propErr) {
          return '目标「' + joinSegments(baseToks) + '」包含受保护字段「' + joinSegments(childToks) + '」（' + propErr + '），不可整体替换或删除';
        }
        var nested = walkExisting(childToks, node[k], depth + 1);
        if (nested) return nested;
      }
      return '';
    };
    return walkExisting(baseToks, existingVal, 0);
  }

  // 递归核验深层 merge（与 deepMergeInto 同构）：
  //   - 纯对象对纯对象：继续下钻，每层校验受控键；
  //   - 补丁键覆盖已有非纯对象（数组、对象被替换为标量/null/数组）：必须同样核验被覆盖的旧子树！
  function guardMergeTree(game, idx, baseToks, targetObj, patchObj, depth, inLedgerData) {
    if (depth > EDIT_MAX_DEPTH) return '数据结构嵌套过深（最多 ' + EDIT_MAX_DEPTH + ' 层）';
    if (!isPlainObject(patchObj)) return '';
    var keys = Object.keys(patchObj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var pv = patchObj[k];
      var childToks = baseToks.concat([makeKeyTok(k)]);
      var hasOld = hasOwn(targetObj, k);
      var oldVal = hasOld ? targetObj[k] : undefined;
      var willRecurse = hasOld && isPlainObject(pv) && isPlainObject(oldVal);

      if (!inLedgerData) {
        var stepErr = guardPropertyOnContainer(game, idx, targetObj, k, childToks, willRecurse ? 'merge' : 'set', pv);
        if (stepErr) return stepErr;
      }

      if (willRecurse) {
        // 若被合并的子对象是受保护根账本或变/账册壳，禁止继续修改
        if (idx.protectedRoots.has(oldVal)) return idx.protectedRoots.get(oldVal).reason;
        var childRole = idx.entityRole.get(oldVal);
        if (childRole && (childRole.role === 'var' || childRole.role === 'ledgerShell')) {
          return '不可经深层 merge 修改「' + joinSegments(childToks) + '」（' + entityRoleLabel(childRole.role) + '），请走专门写口或精确叶子路径';
        }
        var subErr = guardMergeTree(game, idx, childToks, oldVal, pv, depth + 1, inLedgerData);
        if (subErr) return subErr;
      } else {
        // 补丁将整块替换 oldVal（或覆盖数组/覆盖对象为标量）→ 必须校验被替换的旧子树！
        if (hasOld && oldVal !== null && oldVal !== undefined && typeof oldVal === 'object') {
          var prevErr = guardExistingSubtree(game, idx, childToks, 'set', oldVal, inLedgerData);
          if (prevErr) return prevErr;
        }
        if (!inLedgerData && pv && typeof pv === 'object') {
          var pErr = guardNewPayloadTree(game, idx, childToks, pv, depth + 1);
          if (pErr) return pErr;
        }
      }
    }
    return '';
  }

  function guardNewPayloadTree(game, idx, baseToks, node, depth) {
    if (depth > EDIT_MAX_DEPTH) return '数据结构嵌套过深（最多 ' + EDIT_MAX_DEPTH + ' 层）';
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        if (node[i] && typeof node[i] === 'object') {
          var ae = guardNewPayloadTree(game, idx, baseToks.concat([makeIndexTok(i)]), node[i], depth + 1);
          if (ae) return ae;
        }
      }
      return '';
    }
    if (!isPlainObject(node)) return '';
    var keys = Object.keys(node);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      if (PROTO_KEY_RE.test(k)) return '路径包含非法原型键：' + k;
      if (k.charAt(0) === '_') return '禁止通过通用写口写入下划线开头的内部键：' + k;
      if (isCredentialKey(k, tokenStr(baseToks[baseToks.length - 1]), segmentsInCredContext(baseToks))) {
        return '禁止通过通用写口写入敏感凭据键：' + k;
      }
      if (node[k] && typeof node[k] === 'object') {
        var ne = guardNewPayloadTree(game, idx, baseToks.concat([makeKeyTok(k)]), node[k], depth + 1);
        if (ne) return ne;
      }
    }
    return '';
  }

  function guardSinglePathFallback(game, toks, op, payload, opts) {
    opts = opts || {};
    if (!toks || !toks.length) return '缺目标路径（path）';
    for (var i = 0; i < toks.length; i++) {
      var sg = tokenStr(toks[i]);
      var prevSg = i > 0 ? tokenStr(toks[i - 1]) : '';
      if (PROTO_KEY_RE.test(sg)) return '路径包含非法原型键：' + sg;
      if (sg.charAt(0) === '_') return '路径「' + joinSegments(toks) + '」属于内部下划线字段，不可经任意改写入';
      if (isCredentialKey(sg, prevSg, segmentsInCredContext(toks.slice(0, i)))) {
        return '路径「' + joinSegments(toks) + '」属于敏感凭据字段，不可经任意改写入';
      }
    }
    var normPath = joinSegments(toks);
    var dotPath = toks.map(tokenStr).join('.');
    var U = pathUtils();
    if (U && typeof U.isPathBlocked === 'function' && (U.isPathBlocked(normPath) || U.isPathBlocked(dotPath))) {
      return '路径「' + normPath + '」属于系统禁区，不可经任意改写入';
    }
    var root = tokenStr(toks[0]);
    if (root === 'P' || root === 'p' || root === 'saveName') {
      return '路径「' + normPath + '」属于系统禁区，不可经任意改写入';
    }
    if (root === 'vars') {
      var M = Referee.Measures;
      if (toks.length === 1) return '不可整体覆盖或增删 GM.vars；新增数值量请用 registerMeasure';
      if (M && typeof M.checkWriteContract === 'function') {
        return M.checkWriteContract(game, tokenStr(toks[1]), toks.slice(2).map(tokenStr), op, op === 'set' ? payload : undefined);
      }
      return '';
    }
    if (root === 'customLedgers') {
      if (toks.length === 1) return '不可经 anyPath 整体修改或新建 GM.customLedgers；请调用专门写口 createLedger 新建自定义账册';
      return checkLedgerWriteContract(game, tokenStr(toks[1]), toks.slice(2), op, opts.hasMatch);
    }
    for (var g = 0; g < GUARD_RULES.length; g++) {
      if (GUARD_RULES[g].re.test(normPath) || GUARD_RULES[g].re.test(dotPath)) {
        return GUARD_RULES[g].reason;
      }
    }
    if (toks.length === 1 && CORE_ROOT_COLLECTIONS[root]) {
      return '核心世界集合「' + root + '」不可经 anyPath 整体覆盖、追加或删除';
    }
    return '';
  }

  function guardResolvedEdit(game, res, op, payload, opts) {
    opts = opts || {};
    var idx = buildWorldEntityIndex(game);
    var toks = res.canonicalTokens;

    // 1. 路径级词法、凭据与禁区检查
    for (var i = 0; i < toks.length; i++) {
      var sg = tokenStr(toks[i]);
      var prevSg = i > 0 ? tokenStr(toks[i - 1]) : '';
      if (PROTO_KEY_RE.test(sg)) return '路径包含非法原型键：' + sg;
      if (sg.charAt(0) === '_') return '路径「' + res.canonicalPath + '」属于内部下划线字段，不可经任意改写入';
      if (isCredentialKey(sg, prevSg, segmentsInCredContext(toks.slice(0, i)))) {
        return '路径「' + res.canonicalPath + '」属于敏感凭据字段，不可经任意改写入';
      }
    }
    var U = pathUtils();
    var dotPath = toks.map(tokenStr).join('.');
    if (U && typeof U.isPathBlocked === 'function' && (U.isPathBlocked(res.canonicalPath) || U.isPathBlocked(dotPath))) {
      return '路径「' + res.canonicalPath + '」属于系统禁区，不可经任意改写入';
    }
    var root = tokenStr(toks[0]);
    if (root === 'P' || root === 'p' || root === 'saveName') {
      return '路径「' + res.canonicalPath + '」属于系统禁区，不可经任意改写入';
    }

    // 2. 沿实际解析链检查每一个祖先对象（堵死别名引用、下标、深层嵌套等所有访问形式）
    var inLedgerData = false;
    for (var ci = 0; ci < res.chain.length; ci++) {
      var step = res.chain[ci];
      var isLastStep = ci === res.chain.length - 1;
      var stepToks = toks.slice(0, ci + 1);
      var container = step.container;
      var cRole = idx.entityRole.get(container);

      if (cRole && cRole.role === 'ledgerShell' && String(step.key) === 'data') {
        var lcErr = checkLedgerWriteContract(game, cRole.ledgerName, toks.slice(ci), op, opts.hasMatch);
        if (lcErr) return lcErr;
        inLedgerData = true;
        break;
      }

      if (cRole && cRole.role === 'var') {
        var M = Referee.Measures;
        if (M && typeof M.checkWriteContract === 'function') {
          var subKeys = toks.slice(ci).map(tokenStr);
          var nextNum = op === 'delta' && typeof res.value === 'number' && typeof payload === 'number'
            ? res.value + payload : (op === 'set' ? payload : undefined);
          var vmErr = M.checkWriteContract(game, cRole.varKey, subKeys, op, nextNum);
          if (vmErr) return vmErr;
        }
        return '';
      }

      if (idx.protectedRoots.has(container)) {
        return idx.protectedRoots.get(container).reason;
      }

      if (!isLastStep) {
        // 中间节点若已进入核心实体的受控属性（如 chars.c1.personalGoals[0] 或 officeTree.departments[0].actualHolders[0]），立即拦截
        if (cRole && ENTITY_PROTECTED_FIELDS[cRole.role] && ENTITY_PROTECTED_FIELDS[cRole.role][String(step.key)]) {
          var isStructuralDescent = (cRole.role === 'officeNode' || cRole.role === 'regionNode') && STRUCTURAL_ARRAY_KEYS[String(step.key)];
          if (!isStructuralDescent) {
            return entityRoleLabel(cRole.role) + '的核心受控字段「' + String(step.key) + '」（' + joinSegments(stepToks) + '）不可经 anyPath 改写或删除';
          }
        }
        if (cRole && cRole.role === 'culturalWork' && cRole.isPreset && PRESET_CULTURAL_PROTECTED_FIELDS[String(step.key)]) {
          return '预设典籍正文或身份字段不可改写';
        }
        if (container === game && PLAYER_IDENTITY_TOP_KEYS[String(step.key)]) {
          return PROTECTED_ROOT_REASONS.clock;
        }
        if (container === game && PROTECTED_ROOT_REASONS[String(step.key)]) {
          return PROTECTED_ROOT_REASONS[String(step.key)];
        }
        if (container === game.globalState && String(step.key) === 'taxPressure') {
          return '全局税压属全局势态，不可经任意改直写；请改用 taxPressure 写口';
        }
      } else {
        var lastErr = guardPropertyOnContainer(game, idx, container, step.key, stepToks, op, payload, opts);
        if (lastErr) return lastErr;
      }
    }

    // 3. 目标对象自身的实体身份检查（例如 op=merge / set / remove / push 直接作用在目标对象或目标数组上）
    if (res.exists && res.value && typeof res.value === 'object') {
      if (idx.protectedRoots.has(res.value)) {
        return idx.protectedRoots.get(res.value).reason;
      }
      if (idx.protectedArrays.has(res.value)) {
        if (op === 'set' || op === 'remove' || op === 'push') {
          return idx.protectedArrays.get(res.value);
        }
      }
      var targetRole = idx.entityRole.get(res.value);
      if (targetRole) {
        if (targetRole.role === 'var') {
          var M2 = Referee.Measures;
          if (M2 && typeof M2.checkWriteContract === 'function') {
            return M2.checkWriteContract(game, targetRole.varKey, [], op, payload);
          }
        }
        if (targetRole.role === 'ledgerShell') {
          return checkLedgerWriteContract(game, targetRole.ledgerName, [], op, opts.hasMatch);
        }
        if (targetRole.role === 'culturalWork' && targetRole.isPreset) {
          var cwErr = presetCulturalObjError(res.value, '', op, payload);
          if (cwErr) return cwErr;
        } else if (targetRole.role !== 'ledgerData') {
          if (op === 'set' || op === 'remove') {
            return '不可经 anyPath 整体替换或删除核心对象「' + res.canonicalPath + '」（' + entityRoleLabel(targetRole.role) + '）；添加或修改非受控自定义属性请用 op="merge" 或定位到具体子键';
          }
        }
      }
    }

    // 4. 变更前旧子树守护（覆盖 set、remove 与深层 merge 替换！）
    if ((op === 'set' || op === 'remove') && res.exists && res.value !== undefined && res.value !== null && typeof res.value === 'object') {
      // 对数组执行 remove+match 时，真正被删的是单项元素，不把整个数组视为整删（单项会在 planEdit 单独校验）
      if (!(op === 'remove' && opts.hasMatch && Array.isArray(res.value))) {
        var prevErr = guardExistingSubtree(game, idx, toks, op, res.value, inLedgerData);
        if (prevErr) return prevErr;
      }
    }

    if (op === 'merge' && res.exists && isPlainObject(res.value) && isPlainObject(payload)) {
      var mErr = guardMergeTree(game, idx, toks, res.value, payload, 0, inLedgerData);
      if (mErr) return mErr;
    }

    if (!inLedgerData && (op === 'set' || op === 'push') && payload && typeof payload === 'object') {
      var pErr = guardNewPayloadTree(game, idx, toks, payload, 0);
      if (pErr) return pErr;
    }

    return '';
  }

  // 落账后核心账不变量快照核验（最后一道防线：若任何操作导致玩家身份镜像、预设典籍、记量/账册元数据飘移，立即抛错并原子回滚）
  function captureCoreInvariants(game) {
    if (!game || typeof game !== 'object') return '';
    var playerCharIds = [];
    ['chars', 'allCharacters'].forEach(function(k) {
      if (!Array.isArray(game[k])) return;
      for (var i = 0; i < game[k].length; i++) {
        var c = game[k][i];
        if (c && typeof c === 'object' && c.isPlayer === true) {
          playerCharIds.push(k + ':' + i + ':' + String(c.id) + ':' + String(c.name));
        }
      }
    });
    var playerFacIds = [];
    ['facs', 'factions'].forEach(function(k) {
      if (!Array.isArray(game[k])) return;
      for (var i = 0; i < game[k].length; i++) {
        var f = game[k][i];
        if (f && typeof f === 'object' && f.isPlayer === true) {
          playerFacIds.push(k + ':' + i + ':' + String(f.id) + ':' + String(f.name) + ':' + String(f.leaderId) + ':' + String(f.leader));
        }
      }
    });
    var presets = [];
    if (Array.isArray(game.culturalWorks)) {
      for (var j = 0; j < game.culturalWorks.length; j++) {
        var cw = game.culturalWorks[j];
        if (cw && typeof cw === 'object' && cw._scenarioPreset === true) {
          presets.push([cw.id, cw.title, cw.name, cw.author, cw.creator, cw.content, cw.text, cw.preview, cw.background, cw.narrativeContext, cw.description]);
        }
      }
    }
    var measureMeta = [];
    if (game.vars && typeof game.vars === 'object') {
      Object.keys(game.vars).sort().forEach(function(vk) {
        var vo = game.vars[vk];
        if (!vo || typeof vo !== 'object') return;
        if (vo.originKind === 'referee-register' || vk.indexOf('裁判量·') === 0) {
          measureMeta.push([vk, vo.originKind, vo.min, vo.max, vo.unit, vo.visibility, vo.sourceVisibility, vo.publicBasis, vo.publicDescription, vo.description, vo.reason, vo.hidden, vo.private, vo.secret]);
        }
      });
    }
    var ledgerMeta = [];
    if (game.customLedgers && typeof game.customLedgers === 'object' && !Array.isArray(game.customLedgers)) {
      Object.keys(game.customLedgers).sort().forEach(function(lk) {
        var lo = game.customLedgers[lk];
        if (!lo || typeof lo !== 'object') return;
        ledgerMeta.push([lk, lo.name, lo.kind, lo.originKind, lo.visibility, lo.sourceVisibility, lo.publicBasis, lo.publicDescription, lo.description, lo.reason, lo.hidden, lo.private, lo.secret]);
      });
    }
    return JSON.stringify({
      pId: game.playerCharacterId,
      pCId: game.playerCharId,
      pCurId: game.currentPlayerCharacterId,
      pFacId: game.playerFactionId,
      pName: game.playerName,
      pInfo: game.playerInfo,
      startCtx: game.startContext,
      possess: game._possessMeta,
      pChars: playerCharIds,
      pFacs: playerFacIds,
      presets: presets,
      measureMeta: measureMeta,
      ledgerMeta: ledgerMeta
    });
  }

  function viewPath(game, rawPath) {
    if (!game || typeof game !== 'object') return null;
    if (isPathSensitive(game, rawPath)) return null;
    var res = resolvePath(game, rawPath, { expandVarShortcut: true });
    if (!res.ok || res.isRoot) return null;
    if (isSensitivePath(res.canonicalTokens)) return null;
    for (var i = 0; i < res.canonicalTokens.length; i++) {
      var seg = tokenStr(res.canonicalTokens[i]);
      if (PROTO_KEY_RE.test(seg)) return null;
    }

    var canonical = res.canonicalPath;
    if (res.exists) {
      var val = res.value;
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean' || val === null) {
        var displayVal = typeof val === 'string' && val.length > 180
          ? JSON.stringify(val.slice(0, 180) + '…（共 ' + val.length + ' 字）')
          : JSON.stringify(val);
        return {
          key: 'path:' + canonical,
          normPath: canonical,
          text: canonical + ' = ' + displayVal,
          signature: fnv1a(JSON.stringify([canonical, typeof val, val]))
        };
      }
      var parentSeg = res.canonicalTokens.length > 1 ? tokenStr(res.canonicalTokens[res.canonicalTokens.length - 2]) : '';
      var credCtx = segmentsInCredContext(res.canonicalTokens);
      var summary = summarizeValue(val, String(res.key || ''), parentSeg, credCtx);
      return {
        key: 'path:' + canonical,
        normPath: canonical,
        text: canonical + ' = ' + summary,
        signature: fnv1a(canonical + '|' + safeStringify(val, 0, String(res.key || ''), credCtx))
      };
    }

    if (res.parent && isPlainObject(res.parent) && !res.outOfBounds) {
      return {
        key: 'path:' + canonical,
        normPath: canonical,
        text: canonical + ' = <未设>（父对象已存在）',
        signature: 'missing:' + canonical
      };
    }
    return null;
  }

  function deepMergeInto(target, patch) {
    var keys = Object.keys(patch);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var pv = patch[k];
      if (isPlainObject(pv) && isPlainObject(target[k])) {
        deepMergeInto(target[k], pv);
      } else {
        target[k] = clone(pv);
      }
    }
  }

  function findRemoveMatchIndex(arr, match) {
    if (match === undefined) return { error: '对数组执行 remove 时须指定数组下标路径（如 path[0]）或传 match 条件' };
    var hits = [];
    for (var i = 0; i < arr.length; i++) {
      var item = arr[i];
      if (isPlainObject(match)) {
        if (hasOwn(match, 'id')) {
          if (item && typeof item === 'object' && String(item.id) === String(match.id)) hits.push(i);
        } else if (hasOwn(match, 'key') && hasOwn(match, 'value')) {
          var mk = String(match.key);
          if (item && typeof item === 'object' && hasOwn(item, mk) && item[mk] === match.value) hits.push(i);
        } else {
          var mKeys = Object.keys(match);
          if (mKeys.length && item && typeof item === 'object' && mKeys.every(function(k) { return item[k] === match[k]; })) {
            hits.push(i);
          }
        }
      } else {
        if (item === match) hits.push(i);
      }
    }
    if (hits.length === 0) return { error: '数组中未找到匹配条件的条目，未删除' };
    if (hits.length > 1) return { error: '数组中有 ' + hits.length + ' 项同时命中 match 条件（存在歧义），请改用更精确的条件或明确下标' };
    return { index: hits[0] };
  }

  /**
   * 裁判 Harness 专用结构化编辑预检（纯只读，供 anyPath.look 调用）
   */
  function planEdit(game, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪' };
    input = input || {};
    var op = str(input.op);
    if (['set', 'delta', 'merge', 'push', 'remove'].indexOf(op) < 0) {
      return { ok: false, reason: 'op 只能是 set、delta、merge、push 或 remove' };
    }
    var rawPath = str(input.path);
    if (!rawPath) return { ok: false, reason: '缺目标路径（path）' };

    var expandShortcut = op === 'set' || op === 'delta';
    var res = resolvePath(game, rawPath, { expandVarShortcut: expandShortcut });
    if (!res.ok) return { ok: false, reason: res.error };
    if (res.isRoot) return { ok: false, reason: '不可直接覆盖 GM 根对象' };

    var canonical = res.canonicalPath;
    var hasMatch = input.match !== undefined;
    var guardErr = guardResolvedEdit(game, res, op, op === 'delta' ? input.delta : input.value, { hasMatch: hasMatch });
    if (guardErr) return { ok: false, reason: guardErr };

    var idx = buildWorldEntityIndex(game);
    var inCustomLedgerData = false;
    var ledgerName = '';
    if (res.canonicalTokens.length >= 3 && tokenStr(res.canonicalTokens[0]) === 'customLedgers' && tokenStr(res.canonicalTokens[2]) === 'data') {
      inCustomLedgerData = true;
      ledgerName = tokenStr(res.canonicalTokens[1]);
    } else {
      for (var lci = 0; lci < res.chain.length; lci++) {
        var lr = idx.entityRole.get(res.chain[lci].container);
        if (lr && lr.role === 'ledgerShell' && String(res.chain[lci].key) === 'data') {
          inCustomLedgerData = true;
          ledgerName = lr.ledgerName;
          break;
        }
        if (lr && lr.role === 'ledgerData') {
          inCustomLedgerData = true;
          ledgerName = lr.ledgerName;
          break;
        }
      }
    }
    var ledgerObj = ledgerName && game.customLedgers && hasOwn(game.customLedgers, ledgerName) ? game.customLedgers[ledgerName] : null;
    if (inCustomLedgerData && (!ledgerObj || ledgerObj.originKind !== 'referee-ledger')) {
      return { ok: false, reason: '自定义账册「' + ledgerName + '」不存在，请先调用 createLedger 创建' };
    }

    var measureKey = '';
    if (res.canonicalTokens.length === 3 && tokenStr(res.canonicalTokens[0]) === 'vars' && tokenStr(res.canonicalTokens[2]) === 'value') {
      var candVar = tokenStr(res.canonicalTokens[1]);
      if (Referee.Measures && Referee.Measures.get(game, candVar)) measureKey = candVar;
    } else if (res.parent && String(res.key) === 'value') {
      var prRole = idx.entityRole.get(res.parent);
      if (prRole && prRole.role === 'var' && Referee.Measures && Referee.Measures.get(game, prRole.varKey)) {
        measureKey = prRole.varKey;
      }
    }

    if (op === 'delta') {
      if (input.value !== undefined) return { ok: false, reason: 'op=delta 时请写 delta，不要写 value' };
      if (typeof input.delta !== 'number' || !isFinite(input.delta)) return { ok: false, reason: 'op=delta 时 delta 须为有限数' };
      if (!res.exists) return { ok: false, reason: '路径「' + canonical + '」不存在，不可用 delta（如需新增字段请用 op="set"）' };
      if (typeof res.value !== 'number' || !isFinite(res.value)) return { ok: false, reason: '路径「' + canonical + '」当前不是数值，不可用 delta' };
      if (input.delta === 0) return { ok: true, noop: true, text: '路径「' + canonical + '」增减为 0，没有改动。' };
      var nextDeltaVal = res.value + input.delta;
      if (!isFinite(nextDeltaVal)) return { ok: false, reason: '路径「' + canonical + '」增减后数值溢出（非有限数），这笔不落' };
      if (Referee.Measures && typeof Referee.Measures.checkPathBounds === 'function') {
        var b1 = Referee.Measures.checkPathBounds(game, measureKey || canonical, nextDeltaVal);
        if (!b1.ok) return { ok: false, reason: b1.reason + '，这笔不落' };
      }
      return { ok: true, op: 'delta', normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: measureKey ? 'measure:' + measureKey : 'path:' + canonical, measureKey: measureKey, ledgerName: ledgerName, oldVal: res.value, expectedVal: nextDeltaVal, delta: input.delta, creating: false };
    }

    if (op === 'set') {
      if (input.delta !== undefined) return { ok: false, reason: 'op=set 时请写 value，不要写 delta' };
      if (input.value === undefined) return { ok: false, reason: 'op=set 时须写明 value' };
      var payCheck = validateJsonPayload(input.value, { maxBytes: inCustomLedgerData ? LEDGER_MAX_BYTES : EDIT_MAX_BYTES });
      if (!payCheck.ok) return { ok: false, reason: payCheck.reason };

      if (!res.exists) {
        if (!res.parent || !isPlainObject(res.parent) || res.outOfBounds) {
          return { ok: false, reason: '路径「' + canonical + '」的父级不是已有普通对象，无法新增键（数组新增请用 op="push"）' };
        }
        return { ok: true, op: 'set', normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: 'path:' + res.parentPath, altSeenKey: 'path:' + canonical, measureKey: '', ledgerName: ledgerName, oldVal: undefined, expectedVal: clone(input.value), creating: true };
      }

      var oldVal = res.value;
      if (inCustomLedgerData && res.canonicalTokens.length === 3) {
        if (ledgerObj.kind === 'array' && !Array.isArray(input.value)) return { ok: false, reason: '账册「' + ledgerName + '」类型为 array，.data 须为数组' };
        if (ledgerObj.kind === 'object' && !isPlainObject(input.value)) return { ok: false, reason: '账册「' + ledgerName + '」类型为 object，.data 须为普通对象' };
      }
      if (!inCustomLedgerData && oldVal !== null && oldVal !== undefined) {
        if (Array.isArray(oldVal) && !Array.isArray(input.value)) return { ok: false, reason: '「' + canonical + '」原值为数组，不可改写为非数组' };
        if (isPlainObject(oldVal) && !isPlainObject(input.value)) return { ok: false, reason: '「' + canonical + '」原值为对象，不可改写为非对象' };
        if (isScalar(oldVal) && typeof input.value !== typeof oldVal) return { ok: false, reason: '「' + canonical + '」原值类型为 ' + typeof oldVal + '，不可改写为 ' + typeof input.value };
      }
      if (isScalar(oldVal) && isScalar(input.value) && oldVal === input.value) {
        return { ok: true, noop: true, text: '路径「' + canonical + '」当前已是 ' + JSON.stringify(oldVal) + '，没有改动。' };
      }
      if (Referee.Measures && typeof Referee.Measures.checkPathBounds === 'function') {
        var b2 = Referee.Measures.checkPathBounds(game, measureKey || canonical, input.value);
        if (!b2.ok) return { ok: false, reason: b2.reason + '，这笔不落' };
      }
      return { ok: true, op: 'set', normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: measureKey ? 'measure:' + measureKey : 'path:' + canonical, measureKey: measureKey, ledgerName: ledgerName, oldVal: clone(oldVal), expectedVal: clone(input.value), creating: false };
    }

    if (op === 'merge') {
      if (!isPlainObject(input.value)) return { ok: false, reason: 'op=merge 时 value 须为普通 JSON 对象' };
      if (!Object.keys(input.value).length) return { ok: true, noop: true, text: 'merge 对象为空，没有改动。' };
      if (!res.exists || !isPlainObject(res.value)) return { ok: false, reason: '路径「' + canonical + '」不是已存在的普通对象，不可执行 merge' };
      var mPay = validateJsonPayload(input.value, { maxBytes: inCustomLedgerData ? LEDGER_MAX_BYTES : EDIT_MAX_BYTES });
      if (!mPay.ok) return { ok: false, reason: mPay.reason };
      var simObj = clone(res.value);
      deepMergeInto(simObj, input.value);
      if (inCustomLedgerData) {
        var postCheck = validateJsonPayload(simObj, { maxBytes: LEDGER_MAX_BYTES, maxKeys: LEDGER_MAX_KEYS });
        if (!postCheck.ok) return { ok: false, reason: '合并后超出约束：' + postCheck.reason };
      } else {
        var nextKeyCount = Object.keys(simObj).length;
        if (nextKeyCount > Math.max(LEDGER_MAX_KEYS, Object.keys(res.value).length + 32)) {
          return { ok: false, reason: '合并后对象键数超出上限（' + nextKeyCount + ' 键）' };
        }
        var nextBytes = rawJsonByteLength(simObj);
        if (!isFinite(nextBytes) || nextBytes > Math.max(LEDGER_MAX_BYTES, rawJsonByteLength(res.value) + EDIT_MAX_BYTES)) {
          return { ok: false, reason: '合并后对象体积超出上限（' + nextBytes + ' 字节）' };
        }
      }
      return { ok: true, op: 'merge', normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: 'path:' + canonical, measureKey: '', ledgerName: ledgerName, oldVal: clone(res.value), patch: clone(input.value), expectedVal: simObj, creating: false };
    }

    if (op === 'push') {
      if (input.value === undefined) return { ok: false, reason: 'op=push 时须提供要追加的 value' };
      if (!res.exists || !Array.isArray(res.value)) return { ok: false, reason: '路径「' + canonical + '」不是已存在的数组，不可执行 push' };
      var pCap = inCustomLedgerData ? LEDGER_MAX_ARRAY : EDIT_MAX_ARRAY;
      if (res.value.length >= pCap) return { ok: false, reason: '数组「' + canonical + '」已达上限（' + res.value.length + '/' + pCap + '），不可继续追加' };
      var pPay = validateJsonPayload(input.value, { maxBytes: 16384 });
      if (!pPay.ok) return { ok: false, reason: pPay.reason };
      return { ok: true, op: 'push', normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: 'path:' + canonical, measureKey: '', ledgerName: ledgerName, oldLen: res.value.length, pushedValue: clone(input.value), creating: false };
    }

    // op === 'remove'
    if (!res.exists) return { ok: false, reason: '路径「' + canonical + '」不存在，无需删除' };
    if (Array.isArray(res.value)) {
      var hitRm = findRemoveMatchIndex(res.value, input.match);
      if (hitRm.error) return { ok: false, reason: hitRm.error };
      var matchedElem = res.value[hitRm.index];
      var elemPath = joinSegments(res.canonicalTokens.concat([makeIndexTok(hitRm.index)]));
      var elemRes = resolvePath(game, elemPath, { expandVarShortcut: false });
      if (elemRes.ok) {
        var elemErr = guardResolvedEdit(game, elemRes, 'remove', null, { hasMatch: false });
        if (elemErr) return { ok: false, reason: elemErr };
      }
      return { ok: true, op: 'remove', removeMode: 'array-match', removeIndex: hitRm.index, normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: 'path:' + canonical, measureKey: '', ledgerName: ledgerName, oldVal: clone(matchedElem), oldLen: res.value.length, creating: false };
    }
    if (Array.isArray(res.parent)) {
      return { ok: true, op: 'remove', removeMode: 'array-index', removeIndex: res.key, normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: 'path:' + res.parentPath, altSeenKey: 'path:' + canonical, measureKey: '', ledgerName: ledgerName, oldVal: clone(res.value), oldLen: res.parent.length, creating: false };
    }
    if (isPlainObject(res.parent)) {
      return { ok: true, op: 'remove', removeMode: 'object-key', normPath: canonical, parentPath: res.parentPath, targetParent: res.parent, targetKey: res.key, seenKey: 'path:' + canonical, altSeenKey: 'path:' + res.parentPath, measureKey: '', ledgerName: ledgerName, oldVal: clone(res.value), creating: false };
    }
    return { ok: false, reason: '路径「' + canonical + '」不支持 remove' };
  }

  /**
   * 原子执行裁判 Harness 编辑（带局部快照、实体目标一致核对、核心不变量后验与失败原子回滚）
   */
  function applyEdit(game, input, reason) {
    var plan = planEdit(game, input);
    if (!plan.ok) return { ok: false, reason: plan.reason };
    if (plan.noop) return { ok: true, changed: false, text: plan.text };

    var res = resolvePath(game, plan.normPath, { expandVarShortcut: false });
    if (!res.ok || !res.parent) return { ok: false, reason: res.error || '写入时目标路径失效' };
    if (res.parent !== plan.targetParent || res.key !== plan.targetKey) {
      return { ok: false, reason: '写入目标对象校验不一致（路径「' + plan.normPath + '」解析漂移），已拒写以防误落他处' };
    }

    var ledger = plan.ledgerName && game.customLedgers ? game.customLedgers[plan.ledgerName] : null;
    var ledgerWasHidden = !!(ledger && !isLedgerPublicVisible(ledger));
    var prevLedgerBytes = ledger ? rawJsonByteLength(ledger.data) : 0;
    var prevLedgerGuard = ledger && ledger._secretGuard ? clone(ledger._secretGuard) : undefined;
    var prevInvariants = captureCoreInvariants(game);

    // 拍局部快照，确保任何异常原子回滚
    var snapshotExisted = hasOwn(res.parent, res.key);
    var snapshotVal = snapshotExisted ? clone(res.parent[res.key]) : undefined;
    var snapshotArr = Array.isArray(res.parent) ? clone(res.parent) : null;
    var beforeSummary = plan.oldVal;
    var afterSummary;

    try {
      if (plan.op === 'delta') {
        var nextNum = res.value + plan.delta;
        if (!isFinite(nextNum)) throw new Error('数值增减溢出（非有限数）');
        res.parent[res.key] = nextNum;
        afterSummary = res.parent[res.key];
      } else if (plan.op === 'set') {
        res.parent[res.key] = clone(plan.expectedVal);
        afterSummary = clone(res.parent[res.key]);
      } else if (plan.op === 'merge') {
        deepMergeInto(res.value, plan.patch);
        afterSummary = clone(plan.patch);
      } else if (plan.op === 'push') {
        res.value.push(clone(plan.pushedValue));
        beforeSummary = { length: plan.oldLen };
        afterSummary = { length: res.value.length, pushed: clone(plan.pushedValue) };
      } else if (plan.op === 'remove') {
        if (plan.removeMode === 'array-match') {
          res.value.splice(plan.removeIndex, 1);
          afterSummary = { removedIndex: plan.removeIndex, length: res.value.length };
        } else if (plan.removeMode === 'array-index') {
          res.parent.splice(plan.removeIndex, 1);
          afterSummary = { removedIndex: plan.removeIndex, length: res.parent.length };
        } else {
          delete res.parent[res.key];
          afterSummary = null;
        }
      }

      // 自定义账册整表真实未脱敏 UTF-8 体积核查与隐藏历史限知留痕
      if (ledger) {
        var newBytes = rawJsonByteLength(ledger.data);
        if (!isFinite(newBytes) || (newBytes > LEDGER_MAX_BYTES && newBytes > prevLedgerBytes)) {
          throw new Error('自定义账册「' + plan.ledgerName + '」总大小超出上限（' + newBytes + '/' + LEDGER_MAX_BYTES + ' 字节）');
        }
        if (ledgerWasHidden) {
          foldLedgerSecretGuard(ledger, [ledger.name, ledger.description, ledger.reason, beforeSummary, afterSummary, ledger.data]);
        }
        ledger.updatedTurn = Number(game.turn) || 0; // arch-ok TM.Referee.WorldOps stamps custom ledger update turn
      }

      // 落账后核心账不变量一致性校验（玩家身份镜像 / 预设典籍 / 记量与账册契约元数据零飘移）
      var postInvariants = captureCoreInvariants(game);
      if (postInvariants !== prevInvariants) {
        throw new Error('触犯核心账不变量（玩家身份镜像、预设典籍或受控元数据发生非法变动）');
      }

      if (plan.measureKey && Referee.Measures && typeof Referee.Measures.touch === 'function') {
        Referee.Measures.touch(game, plan.measureKey);
      }

      var U = pathUtils();
      if (!plan.ledgerName && U && (plan.op === 'set' || plan.op === 'delta') && isScalar(afterSummary)) {
        if (typeof U.syncCoreVarSideEffects === 'function') {
          U.syncCoreVarSideEffects(plan.normPath, afterSummary, { op: plan.op, delta: plan.delta, reason: str(reason) });
        }
        if (typeof U.recordToTurnChanges === 'function') {
          U.recordToTurnChanges(plan.normPath, plan.oldVal, afterSummary, str(reason));
        }
      }
    } catch (e) {
      if (snapshotArr && Array.isArray(res.parent)) {
        res.parent.length = 0;
        snapshotArr.forEach(function(x) { res.parent.push(x); });
      } else if (snapshotExisted) {
        res.parent[res.key] = snapshotVal;
      } else {
        delete res.parent[res.key];
      }
      if (ledger) {
        if (prevLedgerGuard === undefined) delete ledger._secretGuard;
        else ledger._secretGuard = prevLedgerGuard;
      }
      return { ok: false, reason: '落账失败已原子回滚：' + str(e && e.message || e) };
    }

    return {
      ok: true,
      changed: true,
      op: plan.op,
      normPath: plan.normPath,
      ledgerName: plan.ledgerName,
      ledgerHidden: ledgerWasHidden,
      measureKey: plan.measureKey,
      before: beforeSummary,
      after: afterSummary,
      creating: !!plan.creating
    };
  }

  function guardReason(game, rawPath, op, payload, opts) {
    var parsed = parsePathSegments(rawPath);
    if (!parsed.ok) return parsed.error;
    var effectiveOp = op || 'set';
    var expandShortcut = effectiveOp === 'set' || effectiveOp === 'delta';
    var res = resolvePath(game, rawPath, { expandVarShortcut: expandShortcut });
    if (res.ok && !res.isRoot) {
      return guardResolvedEdit(game, res, effectiveOp, payload, opts);
    }
    var toks = parsed.tokens.slice();
    if (expandShortcut) toks = expandMeasureShortcutTokens(game, toks);
    return guardSinglePathFallback(game, toks, effectiveOp, payload, opts);
  }

  Referee.WorldOps = {
    GUARD_RULES: GUARD_RULES,
    LEDGER_DEFAULT_CAP: LEDGER_DEFAULT_CAP,
    LEDGER_MAX_CAP: LEDGER_MAX_CAP,
    LEDGER_MAX_BYTES: LEDGER_MAX_BYTES,
    isCredentialKey: isCredentialKey,
    isSensitivePath: isSensitivePath,
    isPathSensitive: isPathSensitive,
    parsePathSegments: parsePathSegments,
    resolvePath: resolvePath,
    formatPath: formatPath,
    ledgerPath: ledgerPath,
    ledgerDataPath: ledgerDataPath,
    extractLedgerNameFromPath: extractLedgerNameFromPath,
    extractMeasureKeyFromPath: extractMeasureKeyFromPath,
    foldLedgerSecretGuard: foldLedgerSecretGuard,
    explore: explore,
    readPath: readPath,
    search: search,
    formatDiff: formatDiff,
    ledgerCapOf: ledgerCapOf,
    normalizeLedgerName: normalizeLedgerName,
    isLedgerPublicVisible: isLedgerPublicVisible,
    listLedgers: listLedgers,
    listPublicLedgers: listPublicLedgers,
    getLedger: getLedger,
    viewLedger: viewLedger,
    validateLedgerCreate: validateLedgerCreate,
    createLedger: createLedger,
    setLedgerVisibility: setLedgerVisibility,
    guardReason: guardReason,
    viewPath: viewPath,
    planEdit: planEdit,
    applyEdit: applyEdit
  };
})(typeof window !== 'undefined' ? window : globalThis);
