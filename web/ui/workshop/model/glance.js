// 剧本工坊 · 总览的算法（纯函数，node 可测）：开局时日、开局要件、下一步、换主角的落笔清单。
// 只读剧本，不写；界面照清单落一笔事务（可撤销）。
// 认主角的规矩不在这里另定一套：交给运行时的开局契约（TM.StartContracts.inspect，经适配层注入）——
// playerInfo.characterId 优先，其次唯一的 isPlayer 标记，再次 playerInfo.characterName；势力先认编号，再认名。
// 换主角时把这几处一并改齐，契约就认得新主角。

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
  if (Number.isFinite(year)) parts.push(year + ' 年');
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
      return '主角在名录里没有编号（id）。';
    case 'legacy-faction-unresolved':
      return '认不出主角所属的势力：势力表里没有它，或它没有编号。';
    case 'legacy-scenario-id':
      return '这一卷没有 id。';
    default:
      return String((e && e.message) || e || '开局入口有问题');
  }
}

// ---------- 开局要件 ----------
// need：must 缺了开不了局；should 缺了能开、但玩家看着空；may 可有可无
export function essentials(sc, entry) {
  const facs = arr(sc.factions).filter(isPlain);
  const chars = arr(sc.characters).filter(isPlain);
  const date = startDate(sc);
  const opening = text(sc.opening).trim();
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
    { id: 'opening', need: 'should', ok: opening.length > 0, label: '开场白', detail: opening ? opening.length + ' 字' : '还没写：开局时玩家头一眼读到的那段话。' },
    { id: 'atlas', need: 'may', ok: cells > 0, label: '舆图', detail: cells ? cells + ' 处州县' : '没有舆图也能开局；有了图，才有地图上的玩法。' }
  ];
  return items;
}

// 下一步：只提一件——先补开不了局的，再补玩家看着空的；都齐了就是 null
export function nextStep(items) {
  return items.find((it) => it.need === 'must' && it.ok === false) || items.find((it) => it.need === 'should' && it.ok === false) || null;
}

// ---------- 换主角 ----------
// 玩家身份（与旧编辑器的选项同一套；官方卷写的「君主」与 emperor 同义，新界面也这么认）
export const PLAYER_ROLES = Object.freeze([
  ['', '未指定（按是否一方之主推）'], ['emperor', '一方之主'], ['regent', '摄政 / 权臣'], ['general', '将帅'],
  ['minister', '文臣 / 谋士'], ['prince', '诸侯 / 藩王'], ['merchant', '商人 / 平民'], ['custom', '自定']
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
export function findPeople(sc, q, limit = 200) {
  const s = String(q || '').trim().toLowerCase();
  const out = [];
  arr(sc.characters).forEach((c, i) => {
    if (!isPlain(c) || out.length >= limit) return;
    if (s) {
      const hay = [c.name, c.zi, c.haoName, c.id, c.title, c.officialTitle, c.faction].map(text).join(' ').toLowerCase();
      if (!hay.includes(s)) return;
    }
    out.push(i);
  });
  return out;
}
