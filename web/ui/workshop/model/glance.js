// 剧本工坊 · 总览的算法（纯函数，node 可测）：开局时日、开局要件、下一步、换主角的落笔清单。
// 只读剧本，不写；界面照清单落一笔事务（可撤销）。
// 认主角的规矩不在这里另定一套：交给运行时的开局契约（TM.StartContracts.inspect，经适配层注入）——
// playerInfo.characterId 优先，其次唯一的 isPlayer 标记，再次 playerInfo.characterName；势力先认编号，再认名。
// 换主角时把这几处一并改齐，契约就认得新主角。

import { openingBrief } from './asks.js';
import { linkAt, rosterOf } from './links.js';
import { fold } from '../../core/hanzi.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const own = (o, k) => isPlain(o) && Object.prototype.hasOwnProperty.call(o, k);
const has = (v) => (typeof v === 'string' && v.trim() !== '') || (typeof v === 'number' && Number.isFinite(v));
const text = (v) => (has(v) ? String(v) : '');

// ---------- 开局时日 ----------
// gameSettings 为主，顶层 startYear / startMonth 兜底（两卷官方剧本两处都写）
export function startDate(sc) {
  const gs = isPlain(sc && sc.gameSettings) ? sc.gameSettings : {};
  const num = (v) => (v === '' || v == null || typeof v === 'boolean' ? NaN : Number(v));
  const pick = (...vs) => { for (const v of vs) { const n = num(v); if (Number.isFinite(n)) return n; } return NaN; };
  const year = pick(gs.startYear, sc && sc.startYear);
  const month = pick(gs.startMonth, sc && sc.startMonth);
  const day = pick(gs.startDay);
  const perTurn = pick(gs.daysPerTurn);
  const ok = Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12;
  const parts = [];
  if (Number.isFinite(year)) parts.push((year < 0 ? '前 ' + -year : year) + ' 年');
  if (Number.isFinite(month)) parts.push(month + ' 月');
  if (Number.isFinite(month) && Number.isFinite(day)) parts.push(day + ' 日');
  return { year, month, day, perTurn, ok, text: parts.join(' '), era: text(gs.eraName) };
}

// ---------- 主角（契约的结论读成人话） ----------
const ROLE_KIND = { headOfState: '一方之主', regent: '摄政', delegatedRepresentative: '受托代理', legacyRole: '臣属身份' };
export const roleKindLabel = (k) => ROLE_KIND[k] || '';

// entry：开局契约的结论（inspect 的返回）；尚未取到时为 null
export function entryFacts(sc, entry) {
  if (!entry) return { state: 'pending', native: false, profiles: [], problems: [] };
  const native = entry.mode === 'native';
  const profiles = arr(entry.profiles).map((p) => Object.assign({ enabled: p.enabled !== false, valid: p.valid !== false }, p.summary || {}));
  const problems = arr(entry.errors).map((e) => plainProblem(sc, e));
  const state = entry.valid && profiles.some((p) => p.enabled && p.valid) ? 'ok' : 'bad';
  return { state, native, profiles, problems, who: profiles[0] || null };
}

function plainProblem(sc, e) {
  const pi = isPlain(sc.playerInfo) ? sc.playerInfo : {};
  const flagged = arr(sc.characters).filter((c) => isPlain(c) && c.isPlayer === true);
  switch (e && e.code) {
    case 'legacy-player-unresolved':
      return has(pi.characterName) && !flagged.length
        ? '玩家档案写的主角「' + pi.characterName + '」在人物名录里找不到（或不止一人同名）。'
        : '还没定主角：人物名录里没有一位标为主角。';
    case 'legacy-player-ambiguous':
      return '人物名录里有 ' + flagged.length + ' 位都标了主角（' + flagged.slice(0, 4).map((c) => c.name).join('、') + (flagged.length > 4 ? '……' : '') + '），只能留一位。';
    case 'legacy-character-id':
      return '玩家档案的人物编号「' + text(pi.characterId) + '」在名录里找不到，或不止一人用它。';
    case 'character-dead':
      return '主角在名录里已故，开不了局。';
    case 'legacy-player-id':
      return '主角在名录里没有编号。';
    case 'legacy-faction-unresolved':
      return '认不出主角所属的势力：势力表里没有它，或它没有编号。';
    case 'legacy-scenario-id':
      return '这一卷没有编号。';
    default:
      return String((e && e.message) || e || '开局入口有问题');
  }
}

// 开场白：二十字以内的，开局时不演，拿这几样里头一样有字的顶上；顶上来的也这么短，就直接入局（内核开局那一段的规矩，tm-patches-start.js）。
// 回 { count 自己有几字, short 不够长, by 演的是哪一样顶的（自己够长或都不够长，空串） }
const SHORT = 20, STAND_INS = [['openingText', '开场白副本'], ['overview', '剧本概述'], ['background', '时代背景']];
export function openingFact(sc) {
  const own = text(sc.opening), short = own.length <= SHORT;
  const next = short ? STAND_INS.find(([k]) => text(sc[k])) : null;
  return { count: [...own.trim()].length, short, by: next && text(sc[next[0]]).length > SHORT ? next[1] : '' };
}

// ---------- 开局要件 ----------
// need：must 缺了开不了局；should 缺了能开、但玩家看着空；may 可有可无
export function essentials(sc, entry) {
  const facs = arr(sc.factions).filter(isPlain);
  const chars = arr(sc.characters).filter(isPlain);
  const date = startDate(sc);
  const opening = openingFact(sc), instead = opening.by ? '拿「' + opening.by + '」顶上' : '';
  const regions = ['map', 'mapData'].map((k) => (isPlain(sc[k]) && Array.isArray(sc[k].regions) ? sc[k].regions.length : 0));
  const cells = Math.max(...regions);
  const facts = entryFacts(sc, entry);
  const who = facts.who;
  const items = [
    { id: 'factions', need: 'must', ok: facs.length > 0, label: '势力', detail: facs.length ? facs.length + ' 方' : '还没有势力：开局至少要有一方。' },
    { id: 'characters', need: 'must', ok: chars.length > 0, label: '人物', detail: chars.length ? chars.length + ' 人' : '还没有人物：开局至少要有一人。' },
    { id: 'protagonist', need: 'must', ok: facts.state === 'pending' ? null : facts.state === 'ok', label: '主角',
      detail: facts.state === 'pending' ? '核对中……'
        : facts.native ? '原生开局：' + facts.profiles.filter((p) => p.enabled).length + ' 个可选身份'
          : facts.state === 'ok' && who ? [who.characterName, who.factionName].filter(Boolean).join(' · ') + (roleKindLabel(who.roleKind) ? '（' + roleKindLabel(who.roleKind) + '）' : '')
            : facts.problems[0] || '还没定主角。' },
    { id: 'date', need: 'should', ok: date.ok, label: '开局时日', detail: date.ok ? date.text + (Number.isFinite(date.perTurn) ? ' · 每回合 ' + date.perTurn + ' 日' : '') : '没定开局的年、月。' },
    { id: 'opening', need: 'should', ok: !opening.short, label: '开场白',
      detail: !opening.short ? opening.count + ' 字' : opening.count ? '只有 ' + opening.count + ' 字：二十字以内的不演，开局时' + (instead || '直接入局') + '。'
        : '还没写：开局时玩家头一眼读到的那段话' + (instead ? '，眼下' + instead : '') + '。',
      row: opening.count ? '开场白只有 ' + opening.count + ' 字：二十字以内的，开局时不演' : '' },
    { id: 'atlas', need: 'may', ok: cells > 0, label: '舆图', detail: cells ? cells + ' 处州县' : '没有舆图也能开局；有了图，才有地图上的玩法。' }
  ];
  return items;
}

// 缺了开不了局、眼下就办得了的那几样：一个人都没有时先添人，主角随后，不另算一样
export const lackMust = (items) => items.filter((it) => it.need === 'must' && it.ok === false && !(it.id === 'protagonist' && items.some((x) => x.id === 'characters' && x.ok === false)));

// ---------- 单子：这一卷还可以办的事 ----------
// items：上面的开局要件；issues：体检说的（checkup.js 的 readIssues，两级都在）；asks：各章查出来的缺漏（asks.js，带 found 的）；
// lacks：推演要读而卷里没有的键 [{ chapter, key, title }]。
// 回一列 { key, level, chapter, text, names, more, at, go, ask, pin, fix, item }，从最要紧的排起：
//   must 要件里缺了开不了局的 · block 体检说挡开局的 · should 缺了玩家看着空的 · thin 各章查出来的 · hint 体检的建议 · may 可有可无的
// 同一样毛病几处都说到的只列一回。
const ITEM_ROW = {
  factions: { chapter: 'factionsSociety', text: '还没有势力：开局至少要有一方', also: ['factions', 'few-factions'] },
  characters: { chapter: 'peopleLineages', text: '还没有人物：开局至少要有一位', also: ['characters', 'protagonist', 'few-characters'] },
  protagonist: { chapter: 'peopleLineages', also: ['protagonist'] },
  date: { chapter: 'scenarioOpening', text: '没定开局的年、月', also: ['year', 'time-sync'],
    ask: '照本卷的时代与形势，定开局的年、月、日，写进开局设置（gameSettings 的 startYear、startMonth、startDay），卷首的年份一并写上；说明为何从这一天起。' },
  opening: { chapter: 'scenarioOpening', text: '还没写开场白：开局时玩家头一眼读到的那段话', also: [] },
  atlas: { chapter: 'adminMap', text: '还没有舆图：没有也能开局，有了图才有地图上的玩法', also: ['no-map'] }
};
const LEVELS = ['must', 'block', 'should', 'thin', 'hint', 'may'];
// 前头已经说到的这几样，把后头这些键也说到了（毛病的名目本身就是键的，也算说到）
const TOLD = { 'no-troops': ['military'], 'no-money': ['economyConfig', 'fiscalConfig'], 'no-offices': ['officeTree', 'government'], 'no-divisions': ['adminHierarchy'], 'few-events': ['events'], atlas: ['map', 'mapData'], 'no-map': ['adminHierarchy'], opening: ['openingText'] };

export function workList(sc, { items = [], issues = [], asks = [], lacks = [] } = {}) {
  const rows = [], said = new Set();
  const found = new Map(asks.filter((a) => a.found && a.key).map((a) => [a.key, a]));
  const must = lackMust(items);
  for (const it of items) {
    if (it.ok !== false || (it.need === 'must' && !must.includes(it))) continue;
    const r = ITEM_ROW[it.id];
    const twin = r.also.map((k) => found.get(k)).find(Boolean);   // 这一样请国师怎么办，章里拟过的照用
    rows.push({ key: it.id, level: it.need, chapter: r.chapter, text: it.row || r.text || String(it.detail || '').replace(/。$/, ''), names: [], more: false, at: null,
      ask: it.id === 'opening' ? openingBrief(sc) : r.ask || (twin ? twin.text : ''), pin: it.id === 'opening' ? ['opening'] : null, fix: null, item: it });
    said.add(it.id);
    for (const k of r.also) said.add(k);
  }
  for (const x of issues) {
    if (said.has(x.key) || (x.key === 'person-faction-differ' && found.has('person-faction'))) continue;
    said.add(x.key);
    rows.push({ key: x.key, level: x.level === 'block' ? 'block' : 'hint', chapter: x.chapter, text: x.text, names: x.names, more: x.cut, at: x.at, ask: x.ask, pin: null, fix: x.fix, item: null });
  }
  for (const a of found.values()) {
    if (said.has(a.key)) continue;
    said.add(a.key);
    rows.push({ key: a.key, level: 'thin', chapter: a.chapter, text: a.found, names: a.names || [], more: !!a.more, at: a.at, go: a.go, ask: a.text, pin: a.pin || null, fix: null, item: null });
  }
  const told = new Set([...said].flatMap((k) => [k].concat(TOLD[k] || [])));
  const rest = lacks.filter((x) => !told.has(x.key));
  if (rest.length) {
    const names = rest.map((x) => x.title);
    rows.push({ key: 'lacks', level: 'hint', chapter: rest[0].chapter, text: '推演要读的还有 ' + rest.length + ' 项没备（多有缺省，不挡开局）', names, more: false, at: ['#missing'],
      ask: '这一卷推演要读的几项还空着：' + names.join('、') + '。照本卷的时代与已写的内容逐项补上合用的值；拿不准的取稳妥的，标待核。', pin: null, fix: null, item: null });
  }
  return rows.map((r, i) => [r, i]).sort((a, b) => LEVELS.indexOf(a[0].level) - LEVELS.indexOf(b[0].level) || a[1] - b[1]).map(([r]) => r);
}

// ---------- 换主角 ----------
// 玩家身份（与旧编辑器的选项同一套；官方卷写的「君主」与 emperor 同义，新界面也这么认）
export const PLAYER_ROLES = Object.freeze([
  ['', '未指定'], ['emperor', '一方之主'], ['regent', '摄政、权臣'], ['general', '将帅'],
  ['minister', '文臣、谋士'], ['prince', '诸侯、藩王'], ['merchant', '商人、平民'], ['custom', '自定']
]);
const RULER = /^(emperor|君主)$/i;

// 玩家档案（playerInfo）里照主角本人另写的几项：换了人就不再是他的。开局时运行时先读这几项、再读人物档
// （开局仪典的头衔、小传就是这样），留着旧主角的会张冠李戴，所以换人时去掉，开局照新主角的人物档。
export const PERSON_COPIES = Object.freeze(['characterTitle', 'characterAge', 'characterGender', 'characterPersonality', 'characterFaith',
  'characterCulture', 'characterBio', 'characterDesc', 'characterAppearance', 'characterCharisma',
  'loyalty', 'ambition', 'intelligence', 'valor', 'military', 'benevolence', 'administration', 'management', 'integrity', 'diplomacy']);
// 照主角所属势力另写的几项：换了势力就不再是它的
export const FACTION_COPIES = Object.freeze(['factionType', 'factionLeader', 'factionLeaderTitle', 'factionTerritory', 'factionStrength',
  'factionCulture', 'factionGoal', 'factionResources', 'factionDesc']);

// 人物的所属势力：先认编号，再认名
export function factionOf(sc, c) {
  const facs = arr(sc.factions);
  if (!isPlain(c)) return -1;
  const byId = has(c.factionId) ? facs.findIndex((f) => isPlain(f) && text(f.id) === text(c.factionId)) : -1;
  if (byId >= 0) return byId;
  return has(c.faction) ? facs.findIndex((f) => isPlain(f) && (text(f.name) === text(c.faction) || text(f.id) === text(c.faction))) : -1;
}

// 眼下契约认定的主角在名录里的下标（认不出为 -1）
export function currentIndex(sc, entry) {
  const facts = entryFacts(sc, entry);
  const id = facts.who && facts.who.characterId;
  if (!has(id) || facts.native) return -1;
  return arr(sc.characters).findIndex((c) => isPlain(c) && text(c.id) === text(id));
}

// 势力有没有首领（开局契约认一方之主凭这几项）
export const hasLeader = (f) => isPlain(f) && (own(f, 'headOfStateIds') || has(f.leaderCharacterId) || has(f.leader));

// 把第 index 位人物定为主角。回 { ops, person, faction, dropped, role }：
// ops 是一列 { op:'set'|'remove', segs, value }，界面照它落一笔；dropped 是要去掉的玩家档案键（给人看）。
// inspect：运行时开局契约（算新主角是不是一方之主，与开局时同一个判法）；role：界面上选的玩家身份（undefined = 按契约推）。
// 新手的卷常是人还没归哪一方：assignFaction（势力表下标）把此人归到那一方；lead：那一方还没有首领时立此人为首领。
export function protagonistPlan(sc, index, { inspect, role, assignFaction, lead = false } = {}) {
  const chars = arr(sc.characters);
  const c0 = chars[index];
  if (!isPlain(c0)) throw new Error('名录里没有这一位');
  const facs = arr(sc.factions);
  let fi = factionOf(sc, c0);
  const assigned = fi < 0 && Number.isInteger(assignFaction) && isPlain(facs[assignFaction]);
  if (assigned) fi = assignFaction;
  const f0 = fi >= 0 ? facs[fi] : null;
  const leads = !!(lead && f0 && !hasLeader(f0));
  // 归势力连编号一起写：内核认人物所属先认 factionId（势力改名也不脱钩），只写名，体检会提醒回填
  const withId = assigned && (has(f0.id) || own(c0, 'factionId'));
  // 下面都照「归了势力、立了首领之后」的样子算
  const c = assigned ? Object.assign({}, c0, { faction: text(f0.name) }, withId ? { factionId: text(f0.id) } : {}) : c0;
  const f = leads ? Object.assign({}, f0, { leader: text(c.name) }) : f0;
  const pi = isPlain(sc.playerInfo) ? sc.playerInfo : null;
  const ops = [];
  const set = (segs, value) => ops.push({ op: 'set', segs, value });
  const drop = (segs) => ops.push({ op: 'remove', segs });
  if (assigned) {
    set(['characters', index, 'faction'], c.faction);
    if (withId) set(['characters', index, 'factionId'], c.factionId);
  }
  if (leads) set(['factions', fi, 'leader'], f.leader);

  // 旧主角、旧势力（换没换人、换没换势力，凭这个判）
  const before = inspect ? entryFacts(sc, inspect(sc)) : null;
  const oldId = before && before.who && before.who.characterId;
  const samePerson = has(oldId) ? text(oldId) === text(c.id) : (pi && text(pi.characterName) === text(c.name));
  const oldFaction = before && before.who ? text(before.who.factionName) : text(pi && pi.factionName);
  const sameFaction = !!f && oldFaction === text(f.name);

  // 一、名录里的主角标记：只留这一位
  chars.forEach((x, i) => { if (i !== index && isPlain(x) && x.isPlayer === true) drop(['characters', i, 'isPlayer']); });
  if (c.isPlayer !== true) set(['characters', index, 'isPlayer'], true);
  // 势力表上也有主角标记的卷（晚唐）：标记随主角的势力走
  if (facs.some((x) => isPlain(x) && x.isPlayer === true)) {
    facs.forEach((x, i) => { if (i !== fi && isPlain(x) && x.isPlayer === true) drop(['factions', i, 'isPlayer']); });
    if (f && f.isPlayer !== true) set(['factions', fi, 'isPlayer'], true);
  }

  // 二、玩家档案的认人诸键
  const next = {};
  // 同一人再定一回：玩家档案里带注的名（绍宋「赵构(穿越者赵玖)」，开局仪典会去掉括注再认人）照旧
  const annotated = text(pi && pi.characterName);
  next.characterName = samePerson && annotated.replace(/[（(].*$/, '').trim() === text(c.name) ? annotated : text(c.name);
  if (own(pi, 'characterId')) next.characterId = text(c.id);
  if (!pi || own(pi, 'characterFaction')) next.characterFaction = f ? text(f.name) : text(c.faction);   // 原来没写这一项的卷（绍宋）不添
  next.factionName = f ? text(f.name) : text(c.faction);
  if (own(pi, 'factionId')) next.factionId = f ? text(f.id) : '';

  // 三、玩家身份：契约算出是不是一方之主；选了身份照选的，没选就按是否一方之主推
  let kind = '';
  if (inspect) {
    const patchedChars = chars.map((x, i) => (i === index ? Object.assign({}, c, { isPlayer: true }) : (isPlain(x) && x.isPlayer === true ? Object.assign({}, x, { isPlayer: false }) : x)));
    const patchedFacs = leads ? facs.map((x, i) => (i === fi ? f : x)) : facs;
    const patchedPi = Object.assign({}, pi || {}, next);
    const probe = inspect(Object.assign({}, sc, { characters: patchedChars, factions: patchedFacs, playerInfo: patchedPi }));
    const p = probe && arr(probe.profiles)[0];
    kind = (p && p.summary && p.summary.roleKind) || '';
  }
  const ruler = kind === 'headOfState';
  const oldRole = text(pi && pi.playerRole);
  let nextRole = role;
  if (nextRole === undefined) nextRole = ruler ? (RULER.test(oldRole) ? oldRole : 'emperor') : (RULER.test(oldRole) ? '' : oldRole);
  if (nextRole !== oldRole && (nextRole !== '' || own(pi, 'playerRole'))) next.playerRole = nextRole;
  if (nextRole !== 'custom' && has(pi && pi.playerRoleCustom)) next.playerRoleCustom = '';
  if (own(pi, 'leaderIsPlayer') && kind) next.leaderIsPlayer = ruler;

  // 四、换了人、换了势力：照旧人旧势力另写的几项去掉
  const dropped = [];
  if (!samePerson) for (const k of PERSON_COPIES) if (own(pi, k)) dropped.push(k);
  if (!sameFaction) for (const k of FACTION_COPIES) if (own(pi, k)) dropped.push(k);

  if (!pi) set(['playerInfo'], next);
  else {
    for (const [k, v] of Object.entries(next)) if (pi[k] !== v) set(['playerInfo', k], v);
    for (const k of dropped) drop(['playerInfo', k]);
  }
  return { ops, person: c, faction: f, dropped, role: nextRole, roleKind: kind, samePerson, sameFaction, assigned, leads };
}

// 一列人名的检索（主角名录用）：名、字、号、编号、头衔、所属
// 各方之主在名录里是第几位：照势力表的次序，认不出的、重的略过（选主角时先列他们）
export function rulersOf(sc) {
  const roster = rosterOf(sc, 'person');
  return [...new Set(arr(sc.factions).map((f, i) => (isPlain(f) ? linkAt(sc, ['factions', i, 'leader'], roster).res.entry : null)).filter(Boolean).map((r) => r.index))];
}

export function findPeople(sc, q, limit = 200) {
  const s = fold(String(q || '').trim());
  const out = [];
  arr(sc.characters).forEach((c, i) => {
    if (!isPlain(c) || out.length >= limit) return;
    if (s) {
      const hay = fold([c.name, c.zi, c.haoName, c.id, c.title, c.officialTitle, c.faction].map(text).join(' '));
      if (!hay.includes(s)) return;
    }
    out.push(i);
  });
  return out;
}
