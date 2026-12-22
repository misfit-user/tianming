// 剧本工坊 · 分章与命名。
// 九章的顶层键与 web/scripts/editor-reset-inventory.js 的 RESET_BLUEPRINT_MODULES 同一份分法（冒烟测试逐键对照）；
// 剧本里出现、却不在九章里的键一律归「杂项」，不藏。
import { FIELD_NOTES, CHARACTER_NEST, FACTION, GENERIC, EVENT, FISCAL, CORRUPTION, ECONOMY,
  GAME_SETTINGS, PLAYER_INFO, MILITARY, TROOP, GOVERNMENT, OFFICE, MAP, VARIABLE, ADMIN_DIVISION, SPECIALIST, TRAITS, WUCHANG, VALUES } from './labels.js';
import { FIELD_SURFACES } from '../../adapter/workshop-fields.js';
import { parse, get } from './path.js';
import { PLACE, WORDS, TOPS, pick, own } from './words.js';
import { nameOfId, taxNameAt, looksLikeId } from './known.js';
import { valueName, isHan } from './naming.js';

const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const chapter = (id, short, title, note, keys) => Object.freeze({ id, short, title, note, keys: Object.freeze(keys) });

export const CHAPTERS = Object.freeze([
  chapter('scenarioOpening', '卷首', '卷首 · 总览与开局', '剧本名目、时代背景、开场白与玩家入口', [
    '_version', 'id', 'name', 'desc', 'dynasty', 'dynastyPhaseHint', 'era',
    'emperor', 'role', 'background', 'overview', 'openingText', 'opening',
    'openingLetters', 'playerInfo', 'gameSettings', 'startYear', 'active',
    'startMonth', 'startLocation', 'openingHook', 'tags', 'scnStyle',
    'historicalFallYear', 'historicalFallMonth', 'historicalFallNote',
    'scnStyleRule', 'refFiles', 'refFilesContent', 'refText',
    'masterScript', 'isFullyDetailed', '_adaptation', '_buildStatus'
  ]),
  chapter('peopleLineages', '人物', '人物 · 家族与特质', '人物、立绘、家族、关系与特质定义', [
    'characters', 'families', 'relations', 'presetRelations',
    'traitDefinitions', 'items', 'schemeConfig', 'initialEnYuan',
    'initialPatronNetwork'
  ]),
  chapter('factionsSociety', '势力', '势力 · 党派阶层与外交', '势力、势力关系、党派、阶层与外部力量', [
    'factions', 'factionRelations', 'parties', 'classes',
    'externalForces', 'diplomacyConfig'
  ]),
  chapter('courtInstitutions', '官制', '官制 · 朝廷制度与宫廷', '政体、官职树、权力、内廷、科举、驿传、爵位与变量', [
    'government', 'officeTree', 'officeConfig', 'authorityConfig',
    'authorityConfigDeep', 'corruption', 'neitang', 'neitang_advanced',
    'chaoyi', 'tinyi', 'haremConfig', 'palaceSystem',
    'keju', 'postSystem', 'titleSystem', 'vassalSystem',
    'officialVassalMapping', 'variables'
  ]),
  chapter('adminMap', '舆图', '舆图 · 区划地图与城建', '行政区划、地图、城市、建筑与科技文治树', [
    'adminHierarchy', 'map', 'mapData', 'mapRuntimeContract', 'cities',
    'adminConfig', 'buildingSystem', 'civicTree', 'techTree'
  ]),
  chapter('economyPopulation', '钱粮', '钱粮 · 经济人口与文化', '经济、人口、财政、国库、环境、文化与时代状态', [
    'economyConfig', 'populationConfig', 'fiscalConfig', 'guoku',
    'guoku_advanced', 'environmentConfig', 'culturalConfig', 'culturalWorks', 'renliPilot',
    'worldSettings', 'worldview', 'eraState'
  ]),
  chapter('militaryFrontier', '兵事', '兵事 · 军务战事与边防', '军队、军制、战斗与战争配置', [
    'military', 'militaryConfig', 'battleConfig', 'warConfig'
  ]),
  chapter('eventsChronicle', '纪事', '纪事 · 事件时间线与胜负', '事件、硬历史、时间线、目标与胜负条件', [
    'events', 'rigidHistoryEvents', 'rigidTriggers', 'timeline', 'goals',
    'winCond', 'loseCond', 'chronicleConfig', 'eventConstraints', 'histAnchors'
  ]),
  chapter('rulesAi', '法度', '法度 · 规则机制与 AI', '规则、机制、预设、提示词、引擎常数与政令', [
    'rules', 'globalRules', 'mechanics', 'mechanicsConfig',
    'customPresets', 'customPrompt', 'modelRequirements',
    'engineConstants', 'edictConfig', 'imperialEdicts',
    'influenceGroups', 'offendGroups', 'aiAutoEnrich', 'decisionConfig'
  ])
]);

export const MISC = Object.freeze({ id: 'misc', short: '杂项', title: '杂项 · 未归章的字段', note: '剧本里有、九章里没有的键：原样保留，照样能改', keys: Object.freeze([]) });
// 总览：开卷落脚的一页（能否开局、主角、体检、试读），不占任何键
export const GLANCE = Object.freeze({ id: 'glance', short: '总览', title: '总览 · 能否开局', note: '开局要件、主角、运行体检与开场试读', keys: Object.freeze([]) });

const CHAPTER_BY_KEY = new Map();
for (const c of CHAPTERS) for (const k of c.keys) CHAPTER_BY_KEY.set(k, c.id);
const SURFACE_BY_FIELD = new Map(FIELD_SURFACES.map((s) => [s.field, s]));

export function chapterById(id) {
  return CHAPTERS.find((c) => c.id === id) || (id === 'misc' ? MISC : id === 'glance' ? GLANCE : null);
}

// 某顶层键归哪一章：先看分章，再看运行时规格，都没有归杂项
export function chapterOf(key) {
  return CHAPTER_BY_KEY.get(key) || SURFACE_BY_FIELD.get(key)?.moduleId || 'misc';
}

// 一章在这份剧本里实有的键（按章内次序），以及规格要求却缺着的键
export function chapterKeys(sc, chapterId) {
  const keys = Object.keys(sc || {});
  if (chapterId === 'misc') return { present: keys.filter((k) => chapterOf(k) === 'misc'), missing: [] };
  const c = chapterById(chapterId);
  if (!c) return { present: [], missing: [] };
  const declared = c.keys.filter((k) => keys.includes(k));
  const extra = keys.filter((k) => !c.keys.includes(k) && chapterOf(k) === chapterId);
  const missing = FIELD_SURFACES.filter((s) => s.moduleId === chapterId && !keys.includes(s.field)).map((s) => s.field);
  return { present: declared.concat(extra), missing };
}

export function surfaceOf(key) {
  return SURFACE_BY_FIELD.get(key) || null;
}

// 顶层键的中文名与说明
// 编者留在卷里的几条注记（以下划线起头，别的统称编者注记）
const EXTRA_TITLES = {
  _mapReplaceNote: '舆图替换注记', _adminNote: '区划注记', _dataNote: '数据注记', _popNote: '人口注记', _fieldsNote: '字段注记',
  _charNote: '人物注记', _charNote2: '人物注记二', _charNote3: '人物注记三', _songAdminNote: '区划注记（宋）', _militaryRegionHintNote: '军区提示注记'
};

export function topTitle(key) {
  const t = own(TOPS, key);
  if (t) return t.title;
  const s = SURFACE_BY_FIELD.get(key);
  if (s && s.title) return s.title;
  const note = FIELD_NOTES[key];
  if (note) return String(note).split(' · ')[0];
  return GENERIC[key] || SPECIALIST[key] || EXTRA_TITLES[key] || (/^_\w*Note\d*$/.test(key) ? '编者注记' : own(WORDS, key) || key);
}

// 这一块做什么用（一句话；没有的返回 ''）
export function topNote(key) {
  const t = own(TOPS, key);
  if (t) return t.use;
  const note = FIELD_NOTES[key];
  return note && note.includes(' · ') ? note.split(' · ').slice(1).join(' · ') : '';
}

// 字段所在语境（决定用哪本词典）
const CONTEXT_BY_TOP = {
  characters: 'character', factions: 'faction', events: 'event', rigidHistoryEvents: 'event',
  variables: 'variable', adminHierarchy: 'admin', fiscalConfig: 'fiscal', economyConfig: 'economy',
  gameSettings: 'gameSettings', playerInfo: 'playerInfo', military: 'military', government: 'government',
  corruption: 'corruption', officeTree: 'office', map: 'map', mapData: 'map'
};
const BOOKS = {
  character: [SPECIALIST, CHARACTER_NEST, PLAYER_INFO],
  faction: [FACTION],
  event: [EVENT],
  variable: [VARIABLE],
  admin: [ADMIN_DIVISION],
  fiscal: [FISCAL],
  economy: [ECONOMY],
  gameSettings: [GAME_SETTINGS],
  playerInfo: [PLAYER_INFO],
  military: [MILITARY, TROOP],
  government: [GOVERNMENT],
  corruption: [CORRUPTION],
  office: [OFFICE],
  map: [MAP, ADMIN_DIVISION]
};

export function contextOf(topKey) {
  return CONTEXT_BY_TOP[topKey] || null;
}

// 一条路径上的字段按哪一类称呼：过了官署树（顶层的，或某一方势力自己的）就按官制，过了钱粮设置按财政，否则按顶层键
const INNER = { officeTree: 'office', officeRegistryByFaction: 'office', fiscalConfig: 'fiscal' };
export function contextAt(path, fallback) {
  const segs = parse(path);
  for (let i = segs.length - 2; i >= 0; i--) if (own(INNER, segs[i])) return INNER[segs[i]];
  return fallback !== undefined ? fallback : contextOf(segs[0]);
}

// 卷中这一处的键怎么称；称不出的返回 ''（界面显原键）。
// 分税目的几处，键是税目编号，照税目表称名，查不到的注明；其余先看这个位置有没有专名，再照字段名；
// 「某某编号」跟着「某某」称
const BY_TAX = new Set(['taxOverrides', 'perTax', 'defaultPerTax']);
const BY_REGION = new Set(['byRegion', 'regionOverrides', 'regionCapacity', 'initialCarrying', 'initialScars']);
export function labelAt(sc, path, fallback) {
  const segs = parse(path);
  const n = segs.length, key = segs[n - 1];
  if (typeof key === 'number') return '第' + (key + 1) + '项';
  if (n === 1) { const t = topTitle(key); return t === key ? '' : t; }
  if (key.includes('.')) return labelAt(sc, segs.slice(0, -1).concat(key.split('.')), fallback);   // 营造的增减写成「economyBase.commerceVolume」一整个键
  if (BY_TAX.has(segs[n - 2])) {
    const name = taxNameAt(sc, segs, key, segs[n - 2] !== 'taxOverrides');
    if (name) return name;
    if (name === '') return key + '（钱粮设置里无此税目）';
  }
  const at = pick(PLACE, segs) || fieldLabel(key, contextAt(segs, fallback));
  if (at) return at;
  const m = /^(.+?)Ids?$/.exec(key);
  if (m) { const base = labelAt(sc, segs.slice(0, -1).concat(m[1]), fallback); if (base) return base + '编号'; }
  // 键是编号：某处区划、某一道称它在卷里的名；或这一条自己写着名字（史事触发一类）
  const byId = nameOfId(sc, key, BY_REGION.has(segs[n - 2]));
  if (byId) return byId;
  const v = get(sc, segs);
  return v && typeof v === 'object' && !Array.isArray(v) ? str(v.name) || str(v.title) || str(v.factionName) : '';
}

// 某语境下一个键的中文名；查不到返回 ''（界面另显原键）
export function fieldLabel(key, context) {
  if (typeof key === 'number') return '第' + (key + 1) + '项';
  for (const book of BOOKS[context] || []) if (book[key]) return book[key];
  if (context === 'character') {
    if (WUCHANG[key]) return WUCHANG[key];
  }
  return GENERIC[key] || SPECIALIST[key] || own(WORDS, key) || '';
}

export function traitLabel(id) {
  return TRAITS[id] || '';
}

export function valueLabel(v) {
  return typeof v === 'string' ? VALUES[v] || '' : '';
}

// ---- 条目集合：命名、简介、新建 ----
const ENTITY_NOUN = {
  characters: '人物', factions: '势力', parties: '党派', classes: '阶层', families: '家族', relations: '关系', presetRelations: '关系',
  factionRelations: '势力关系', items: '器物', events: '事件', rigidHistoryEvents: '史事', goals: '目标', initialEnYuan: '恩怨', initialPatronNetwork: '师门',
  officeTree: '官署', cities: '城池', variables: '变量', externalForces: '域外势力', openingLetters: '书信', memorials: '章奏', openingRumors: '风闻',
  openingAudiences: '召对', currentIssues: '议题', timeline: '大事', traitDefinitions: '特质', culturalWorks: '作品', techTree: '技术', civicTree: '举措',
  histAnchors: '结局', imperialEdicts: '政令', winCond: '胜利条件', loseCond: '失败条件'
};

export function entityNoun(topKey) {
  return ENTITY_NOUN[topKey] || '条目';
}

const firstOf = (item, keys) => { for (const k of keys) { const s = str(item[k]); if (s) return s; } return ''; };
const clip = (s, n = 24) => (s.length > n ? s.slice(0, n) + '…' : s);
// 一条叫什么：有名称名；两头的（关系、恩怨、师门）称「甲 — 乙」；再取正文的头一截。sc：两头写的是编号时，凭它换成名
export function entityTitle(topKey, item, index = 0, sc = null) {
  if (item == null || typeof item !== 'object') {
    const s = str(item);
    return s ? clip(s) : '第' + (index + 1) + '项';
  }
  const name = firstOf(item, ['name', 'title', 'label', 'factionName', 'subjectLine', 'subject']);
  if (name) return name;
  const a = firstOf(item, ['from', 'charA', 'a', 'source', 'factionA', 'patron', '座主']);
  const b = firstOf(item, ['to', 'charB', 'b', 'target', 'factionB', 'client', '门生']);
  if (a && b) return (nameOfId(sc, a) || a) + ' — ' + (nameOfId(sc, b) || b);
  const text = firstOf(item, ['text', 'desc', 'description', 'note', 'content', 'event', 'region']);
  if (text) return clip(text);
  return str(item.id) || '第' + (index + 1) + '项';
}

// 事件的五类（运行时开局契约 eventRows、tm-launch.js 按这五类收事件）
export const EVENT_KINDS = Object.freeze([['historical', '史实'], ['random', '随机'], ['conditional', '条件'], ['story', '剧情'], ['chain', '事件链']]);
const EVENT_KIND_NAME = new Map(EVENT_KINDS);

// 名录上名字旁的一行小字：谁家的、哪一类、轻重如何。英文代号照位置称中文，称不出的不写；没什么可说的返回 ''
const count = (v) => (Array.isArray(v) ? v.length : 0);
const signed = (v) => (typeof v === 'number' && Number.isFinite(v) ? (v > 0 ? '+' + v : String(v)) : '');
const between = (x, w) => [w('type'), signed(x.value)];
const SUBS = {
  characters: (x) => [str(x.officialTitle) || str(x.title), str(x.faction)],
  factions: (x, w) => [w('type'), str(x.leader)],
  parties: (x) => [str(x.faction), str(x.leader)],
  classes: (x) => [str(x.faction), typeof x.satisfaction === 'number' ? '满意 ' + x.satisfaction : ''],
  families: (x, w) => [w('tier'), str(x.ancestralSeat)],
  items: (x, w) => [w('type'), str(x.owner)],
  relations: between, factionRelations: between, presetRelations: between,
  initialEnYuan: (x, w) => [w('type'), str(x['事由']) || str(x.reason)],
  initialPatronNetwork: (x, w) => [str(x['关系类型']) || w('type')],
  events: (x, w) => [EVENT_KIND_NAME.get(str(x.type) || str(x.category)) || w('type') || w('category'), w('importance')],
  rigidHistoryEvents: (x, w) => [typeof x.triggerTurn === 'number' ? '第 ' + x.triggerTurn + ' 回合' : '', w('importance')],
  timeline: (x, w) => [str(x.date) || (str(x.year) ? str(x.year) + ' 年' : ''), w('category')],
  variables: (x) => [x.value != null ? '当前 ' + str(x.value) : x.initial != null ? '初值 ' + str(x.initial) : ''],
  openingLetters: (x, w) => [str(x.from) && str(x.to) ? str(x.from) + ' 致 ' + str(x.to) : '', w('letterType')],
  memorials: (x, w) => [str(x.from), w('category') || w('subtype') || w('type')],
  openingRumors: (x, w) => [w('type'), x.credibility != null && w('credibility') ? '可信' + w('credibility') : ''],
  openingAudiences: (x) => [str(x.fromFaction), x.isEnvoy === true ? '来使' : ''],
  currentIssues: (x, w) => [w('category'), w('severity')],
  externalForces: (x) => [str(x.ruler)],
  officeTree: (x) => [str(x.faction), count(x.positions) ? count(x.positions) + ' 职' : '', count(x.subs) ? '下辖 ' + count(x.subs) + ' 署' : ''],
  culturalWorks: (x, w) => [str(x.author), w('type')],
  histAnchors: (x) => [str(x.histDate)],
  imperialEdicts: (x) => [str(x.condition)],
  cities: (x, w) => [str(x.faction), w('type')]
};
const troop = (x) => { const n = Number(x.soldiers); return [str(x.faction), str(x.garrison) || str(x.location), Number.isFinite(n) && n > 0 ? n + ' 人' : '']; };
SUBS.initialTroops = SUBS.armies = troop;
export function entitySub(topKey, item, sc = null) {
  if (!item || typeof item !== 'object') return '';
  const w = (k) => { const v = str(item[k]); return v ? valueName(sc, [topKey, 0, k], v) || (isHan(v) ? v : '') : ''; };
  const parts = own(SUBS, topKey) ? SUBS[topKey](item, w) : [w('type') || w('category') || w('kind')];
  return parts.map((s) => (looksLikeId(s) ? nameOfId(sc, s) : s)).filter(Boolean).join(' · ');
}

// 一大块（整块超过铺开的字数）怎么铺：成列的条目各开一目（同人物库一样有名录可寻、可添），其余字段逐项铺开、
// 各看各的大小；键成百上千的（多半是一张对照表）才只给原文
export const BIG_MAP_KEYS = 300;
export function bigLayout(v) {
  const keys = v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : [];
  if (keys.length > BIG_MAP_KEYS) return { mode: 'raw', parts: [] };
  const parts = keys.filter((k) => Array.isArray(v[k]) && v[k].length > 0 && v[k].some((x) => x != null && typeof x === 'object' && !Array.isArray(x)));
  return { mode: parts.length ? 'parts' : 'rows', parts };
}

// 新条目的骨架：照同列已有条目的键，值按类型置空；有 id 的列给新 id，有 sid 的随剧本
function blankLike(v) {
  if (typeof v === 'string') return '';
  if (typeof v === 'number') return 0;
  if (typeof v === 'boolean') return false;
  if (Array.isArray(v)) return [];
  if (v && typeof v === 'object') return {};
  return v === null ? null : '';
}

export function newId(prefix, used = new Set()) {
  for (;;) {
    const id = prefix + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
    if (!used.has(id)) return id;
  }
}

const ID_KEYED = new Set(['characters', 'factions', 'events', 'variables', 'parties', 'classes', 'families', 'items']);
function idPrefixOf(list, topKey) {
  for (const it of list) {
    const m = it && typeof it.id === 'string' && it.id.match(/^([A-Za-z]+_)/);
    if (m) return m[1];
  }
  return { characters: 'char_', factions: 'fac_', events: 'evt_', variables: 'var_', parties: 'party_', classes: 'cls_', families: 'fam_', items: 'item_' }[topKey] || 'ws_';
}

export function newEntity(topKey, list, sc) {
  const rows = Array.isArray(list) ? list.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : [];
  const noun = entityNoun(topKey);
  const out = {};
  const sample = rows[0];
  if (sample) for (const k of Object.keys(sample)) out[k] = blankLike(sample[k]);
  if ('name' in out || !sample) out.name = '新' + noun;
  // 有 id 的列给新 id；列是空的，凭编号认的几类（人物、势力……开局契约认人认势力凭编号）也给
  if (sample ? 'id' in sample : ID_KEYED.has(topKey)) out.id = newId(idPrefixOf(rows, topKey), new Set(rows.map((r) => r.id)));
  if (sample && 'sid' in sample) out.sid = str(sc && sc.id) || str(sample.sid);
  if (topKey === 'characters' && 'alive' in out) out.alive = true;
  if (topKey === 'factions' && 'color' in out) out.color = '#8a6d3b';
  return out;
}

// 字段分组（与 editor-reset-inventory.js 同一份分法）
const group = (id, title, fields) => Object.freeze({ id, title, fields: Object.freeze(fields) });
export const FIELD_GROUPS = Object.freeze({
  characters: Object.freeze([
    group('identity', '身份与生平', ['id', 'sid', 'name', 'zi', 'haoName', 'gender', 'age', 'birthYear', 'birthTime', 'birthplace', 'ethnicity', 'culture', 'faith', 'bio', 'appearance', 'portrait', 'isHistorical']),
    group('familyKinship', '家族与血亲', ['family', 'familyRole', 'familyStatus', 'familyTier', 'familyMembers', 'father', 'mother', 'spouse', 'relations', 'rels', 'royalRelation', 'isRoyal', 'clanPrestige']),
    group('officeCareer', '官职、阶层与履历', ['officialTitle', 'occupation', 'rankLevel', 'career', 'class', 'faction', 'party', 'partyRank', 'location', 'administration', 'vassalType', 'title', 'role', 'type']),
    group('abilitiesTraits', '能力、特质与价值观', ['intelligence', 'learning', 'management', 'military', 'valor', 'charisma', 'diplomacy', 'integrity', 'benevolence', 'loyalty', 'skills', 'traits', 'traitIds', 'valueSystem', 'wuchangOverride']),
    group('aiPersona', 'AI 人格与行为', ['aiPersonaText', 'persona', 'personality', 'behaviorMode', 'innerThought', 'ambition', 'personalGoal', 'personalGoals', 'stance', 'speechStyle', 'diction', 'dialogues', 'secret', 'stressSources']),
    group('resourcesMemory', '资源、记忆与出处', ['resources', '_memory', 'historicalSources', 'hobbies', 'mentor', 'playerRelation', 'alive'])
  ]),
  factions: Object.freeze([
    group('identity', '身份与领土根基', ['id', 'sid', 'name', 'type', 'desc', 'description', 'color', 'capital', 'territory', 'culture', 'ideology', 'mainstream', 'history', 'historicalEvents']),
    group('leadership', '首领与成员', ['leader', 'leaderInfo', 'leaderTitle', 'leadership', 'heirInfo', 'members', 'internalParties', 'partyRelations']),
    group('npcStrategy', 'NPC 策略与决策提示', ['aiProfile', 'personality', 'goal', 'strategy', 'longTermStrategy', 'strategicPriorities', 'decisionHints', 'npcDecisionHints', 'openingProblems', 'tabooMoves', 'strengths', 'weaknesses']),
    group('diplomacy', '外交与玩家关系', ['attitude', 'attitudeDetail', 'relations', 'playerRelation', 'knownSpies', 'publicOpinion', 'popularInfluence', 'courtInfluence']),
    group('economyMilitary', '经济、军事与资源', ['economy', 'economicPolicy', 'economicStructure', 'treasury', 'resources', 'mainResources', 'population', 'militaryStrength', 'militaryBreakdown', 'warState', 'techLevel', 'cultureLevel', 'strength', 'cohesion']),
    group('succession', '继承与终局条件', ['succession', 'victoryConditions', 'defeatConditions', 'offendThresholds', 'traits'])
  ]),
  adminDivision: Object.freeze([
    group('divisionIdentity', '区划身份与层级', ['id', 'name', 'level', 'type', 'children', 'divisions', 'parent', 'capital']),
    group('divisionStats', '人口、财政与地方状况', ['population', 'economy', 'tax', 'grain', 'military', 'publicOrder', 'minxin', 'corruption', 'resources'])
  ])
});

// 编号与注记：别处凭编号认它，或是程序自记的（下划线起头）——一般不用动手，归一组折起
export function isMetaKey(key) {
  return key === 'id' || key === 'sid' || key === 'stableId' || key === 'uid' || /^_/.test(String(key));
}
export const META_TITLE = '编号与注记';

// 按分组排一个条目的键：组内按定义次序（条目里有的），组外剩下的归「其余」；编号与注记归末一组（fold：折起）
export function groupFields(topKey, item) {
  const groups = FIELD_GROUPS[topKey];
  const all = Object.keys(item || {});
  const meta = all.filter(isMetaKey).sort((a, b) => Number(a.startsWith('_')) - Number(b.startsWith('_')));   // 编号在前，程序自记的在后
  const keys = all.filter((k) => !isMetaKey(k));
  const tail = meta.length ? [{ id: 'meta', title: META_TITLE, fields: meta, fold: true }] : [];
  if (!groups) return (keys.length ? [{ id: 'all', title: '', fields: keys }] : []).concat(tail);
  const used = new Set();
  const out = [];
  for (const g of groups) {
    const fields = g.fields.filter((f) => keys.includes(f) && !used.has(f));
    fields.forEach((f) => used.add(f));
    if (fields.length) out.push({ id: g.id, title: g.title, fields });
  }
  const rest = keys.filter((k) => !used.has(k));
  if (rest.length) out.push({ id: 'rest', title: '其余字段', fields: rest });
  return out.concat(tail);
}

// ---- 顶层键的形制：三份官方剧本里各键是什么形（列 / 条目 / 文 / 数 / 是否）；
// 三卷不一的（变量、时间线、通则……）取天启卷的形。给「补上缺着的键」一个合宜的空值 ----
const SHAPE_KEYS = {
  text: 'id name era dynasty emperor historicalFallNote dynastyPhaseHint role overview background openingText opening globalRules winCond loseCond refText customPrompt scnStyle scnStyleRule masterScript _version startLocation openingHook refFilesContent desc worldview suggestions',
  number: 'startYear historicalFallYear historicalFallMonth startMonth xinjunObserveTurns',
  list: 'tags renliPilot refFiles officeTree rigidHistoryEvents histAnchors items traitDefinitions families culturalWorks variables relations factionRelations goals cities openingLetters events characters factions parties classes imperialEdicts initialEnYuan initialPatronNetwork externalForces currentIssues memorials openingAudiences openingRumors presetRelations influenceGroups offendGroups',
  bool: 'active aiAutoEnrich isFullyDetailed tianjiEnabled junqingBriefEnabled xinjunObserveEnabled',
  map: 'chaoyi modelRequirements authorityConfig playerInfo eraState gameSettings fiscalConfig populationConfig environmentConfig corruption guoku neitang government keju worldSettings palaceSystem adminHierarchy adminConfig timeline rules buildingSystem vassalSystem titleSystem officialVassalMapping customPresets military techTree civicTree haremConfig postSystem rigidTriggers battleConfig warConfig economyConfig culturalConfig mechanics mechanicsConfig militaryConfig map mapData mapRuntimeContract tinyi _adaptation _buildStatus engineConstants diplomacyConfig schemeConfig decisionConfig edictConfig chronicleConfig eventConstraints officeConfig authorityConfigDeep guoku_advanced neitang_advanced minxin huangquan huangwei time officeRegistryByFaction scenarioCompatibility metadata characterEconomyConfig publicTreasuryConfig'
};
const SHAPE_BY_KEY = new Map();
for (const [shape, keys] of Object.entries(SHAPE_KEYS)) for (const k of keys.split(' ')) SHAPE_BY_KEY.set(k, shape);

export function shapeOf(v) {
  if (Array.isArray(v)) return 'list';
  if (v === null || v === undefined) return 'none';
  if (typeof v === 'object') return 'map';
  if (typeof v === 'string') return 'text';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'bool';
  return 'other';
}

export function expectedShape(key) {
  return SHAPE_BY_KEY.get(key) || null;
}

export function blankValue(key) {
  const shape = SHAPE_BY_KEY.get(key);
  if (shape === 'list') return [];
  if (shape === 'map') return {};
  if (shape === 'number') return 0;
  if (shape === 'bool') return false;
  return '';
}

// ---- 一条路径的人话：人物「朱由检」· 忠诚；行政区划 · 本方 ·「北直隶」·「顺天府」· 户口 ----
const VARIABLE_KIND = { base: '基础', other: '其他', formulas: '公式' };
export function pathLabel(sc, path) {
  const segs = parse(path);
  if (!segs.length) return '整卷';
  const top = segs[0];
  let out = topTitle(top);
  let node = sc ? sc[top] : undefined;
  for (let i = 1; i < segs.length; i++) {
    const s = segs[i];
    node = node != null && typeof node === 'object' ? node[s] : undefined;
    if (typeof s === 'number') {
      out += node && typeof node === 'object' && !Array.isArray(node) ? '「' + entityTitle(top, node, s, sc) + '」' : ' · 第' + (s + 1) + '项';
      continue;
    }
    if ((s === 'divisions' || s === 'children') && Array.isArray(node) && top === 'adminHierarchy') continue;
    if (top === 'adminHierarchy' && i === 1) { out += ' · ' + (str(node && node.factionName) || s); continue; }
    if (top === 'variables' && i === 1 && VARIABLE_KIND[s]) { out += ' · ' + VARIABLE_KIND[s]; continue; }
    out += ' · ' + (labelAt(sc, segs.slice(0, i + 1)) || s);   // 过了官署树往下按官制称呼（contextAt）
  }
  return out;
}
