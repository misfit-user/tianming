// 剧本工坊 · 关联：引用别的表的字段（人物、势力、党派、家族）。从名录里选，写名的同时写编号；认不出的标「未匹配」。
// 认法照运行时：有编号先认编号，没有再认名，名要唯一——
//   tm-office-holder-state.js identity()（任职者）、tm-start-contracts.js currentHead()（势力首领）、tm-military.js _findChar()（统帅）；
//   党魁凭名找人（tm-endturn-helpers.js、tm-three-systems-ext.js），部队、城池、党派的所属势力凭名找势力（tm-data-access.js 等）；
//   人物关系的 from / to 只认名（tm-patches-start.js _dispatchScenarioRelations：哪一头名录里没有，哪一头开局时就落空）。
// strict 的这几处认不出要标；其余（党派、家族、师承、父母、事件牵涉的人与势力……）多是史料原文或只作记述，给名录可选，认不出也不标。
import { entityTitle } from './catalog.js';
import { get } from './path.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

export const LINK_NOUN = Object.freeze({ person: '人物', faction: '势力', party: '党派', family: '家族' });

// kind：哪张名录；idKey：同一条里记编号的键；strict：运行时凭它去找（认不出要标）；
// alwaysId：编号是运行时的准，选时总写上编号（不然只在这一条已有那个键时才写）；nameOnly：运行时只认名、不看编号；
// idAsName：名这一格写的是编号也认（运行时这样认的几处：势力首领、统帅、势力关系）
const link = (kind, idKey, o = {}) => Object.freeze({ kind, idKey, strict: o.strict !== false, alwaysId: !!o.alwaysId, nameOnly: !!o.nameOnly, idAsName: !!o.idAsName, multi: false });
const loose = (kind, idKey) => link(kind, idKey, { strict: false });
const many = (kind) => Object.freeze({ kind, idKey: null, strict: false, alwaysId: false, nameOnly: false, idAsName: false, multi: true });   // 成串的：只作记述，史上的人也可写

const ENTRY = Object.freeze({
  characters: Object.freeze({
    faction: link('faction', 'factionId', { alwaysId: true }),   // 开局契约、内核体检都先认 factionId
    party: loose('party', 'partyId'),                             // 凭名入党；各部同名的党派（官方绍宋卷就有）不算错
    family: loose('family', 'familyId'),                          // 多写族名本身，未必有家族条目
    mentor: loose('person', 'mentorId'), father: loose('person', 'fatherId'), mother: loose('person', 'motherId'),
    spouse: loose('person', 'spouseId'), superior: loose('person', 'superiorId')
  }),
  factions: Object.freeze({ leader: link('person', 'leaderId', { idAsName: true }) }),   // currentHead：leader 写的是人物编号也认
  parties: Object.freeze({ leader: link('person', 'leaderId'), faction: link('faction', 'factionId') }),
  classes: Object.freeze({ leader: loose('person', 'leaderId'), faction: loose('faction', 'factionId') }),
  families: Object.freeze({ currentHead: loose('person', 'currentHeadId'), heir: loose('person', 'heirId'), founder: loose('person', 'founderId') }),
  cities: Object.freeze({ faction: link('faction', 'factionId') }),
  relations: Object.freeze({ from: link('person', 'fromId', { nameOnly: true }), to: link('person', 'toId', { nameOnly: true }) }),
  factionRelations: Object.freeze({ from: link('faction', 'fromId', { idAsName: true }), to: link('faction', 'toId', { idAsName: true }) })   // tm-relations.js _tmFactionResolve：编号、名都认
});
const TROOP = Object.freeze({ commander: link('person', 'commanderId', { idAsName: true }), faction: link('faction', 'factionId') });   // tm-battle-adapter.js resolveCommander
const HOLDER = link('person', 'holderId', { alwaysId: true });   // 任职者：运行时先认 holderId
const HOLDER_MANY = many('person');                               // 同署兼任的另几位（additionalHolders）
const EVENT_MANY = Object.freeze({ linkedChars: many('person'), linkedFactions: many('faction') });   // 事件牵涉的：只作记述（记忆、时政）

// 一条路径是不是关联、关联到哪张名录
export function linkOf(segs) {
  const n = Array.isArray(segs) ? segs.length : 0;
  const key = n ? segs[n - 1] : null;
  if (n < 3 || typeof key !== 'string') return null;
  const top = segs[0];
  if (n === 3 && typeof segs[1] === 'number' && ENTRY[top]) return ENTRY[top][key] || null;
  if (top === 'military' && n === 4 && segs[1] === 'initialTroops' && typeof segs[2] === 'number') return TROOP[key] || null;
  // 官署树里职位的任职者：顶层的官署树，或某一方势力自己的（factions.2.officeTree…）
  const office = top === 'officeTree' ? 1 : top === 'factions' && typeof segs[1] === 'number' && segs[2] === 'officeTree' ? 3 : 0;
  if (office && n >= office + 4 && segs[n - 3] === 'positions' && typeof segs[n - 2] === 'number') return key === 'holder' ? HOLDER : key === 'additionalHolders' ? HOLDER_MANY : null;
  if (top === 'events' && (n === 3 ? typeof segs[1] === 'number' : n === 4 && typeof segs[1] === 'string' && typeof segs[2] === 'number')) return EVENT_MANY[key] || null;
  return null;
}

// 一张名录：{ index, id, name, sub }（sub：人物的头衔与所属势力、势力的类型与首领……选的时候认人用）
export function rosterOf(sc, kind) {
  const rows = kind === 'person' ? sc && sc.characters : kind === 'faction' ? sc && sc.factions : kind === 'party' ? sc && sc.parties : kind === 'family' ? sc && sc.families : null;
  return arr(rows).map((it, index) => {
    if (!isPlain(it)) return null;
    const name = text(it.name);
    if (!name && !text(it.id)) return null;
    const sub = kind === 'person' ? [text(it.officialTitle) || text(it.title), text(it.faction)]
      : kind === 'faction' ? [text(it.type), text(it.leader)]
        : kind === 'party' ? [text(it.faction), text(it.leader)]
          : [text(it.tier), text(it.currentHead)];
    return { index, id: text(it.id), name: name || entityTitle('', it, index), sub: sub.filter(Boolean).join(' · '), dead: kind === 'person' && it.alive === false };
  }).filter(Boolean);
}

// 认一处关联：有编号先认编号（认不得不退回认名，运行时也不退）；没有编号认名，名要唯一；idAsName 的名认不得再当编号认。
// status：ok 认得 · empty 空着 · missing 名录里没有 · badId 编号认不得 · ambiguous 同名不止一个
// renamed：编号认得、写着的名却是另一个（凭编号找人的地方找到的是编号那位）
export function resolveLink(roster, { name = '', id = '' } = {}, { idAsName = false } = {}) {
  const nm = text(name), ident = text(id);
  if (ident) {
    const hits = roster.filter((r) => r.id === ident);
    if (hits.length === 1) return { status: 'ok', entry: hits[0], renamed: !!nm && hits[0].name !== nm && hits[0].id !== nm };
    return { status: hits.length ? 'ambiguous' : 'badId', entry: null, renamed: false };
  }
  if (!nm) return { status: 'empty', entry: null, renamed: false };
  let hits = roster.filter((r) => r.name === nm);
  if (!hits.length && idAsName) hits = roster.filter((r) => r.id === nm);
  if (hits.length === 1) return { status: 'ok', entry: hits[0], renamed: false };
  return { status: hits.length ? 'ambiguous' : 'missing', entry: null, renamed: false };
}

// 一处关联眼下认得认不得：名取这一格，编号取同一条里的编号键（只认名的不看编号）。roster 可传进来（界面缓存着）
export function linkAt(sc, segs, roster = null) {
  const lk = linkOf(segs);
  if (!lk || lk.multi) return null;
  let owner = null;
  try { owner = get(sc, segs.slice(0, -1)); } catch (_err) { owner = null; }
  const own = isPlain(owner) ? owner : {};
  const list = roster || rosterOf(sc, lk.kind);
  const res = resolveLink(list, { name: own[segs[segs.length - 1]], id: lk.nameOnly || !lk.idKey ? '' : own[lk.idKey] }, lk);
  return { lk, roster: list, res, word: lk.strict ? linkWord(res, lk.kind) : '' };
}

// 标在字段旁的话：认得的不说；认不得的说清楚是哪一种
export function linkWord(res, kind) {
  const noun = LINK_NOUN[kind] || '条目';
  if (res.status === 'ok') return res.renamed ? '名与编号不合：编号指的是「' + res.entry.name + '」' : '';
  if (res.status === 'missing') return '未匹配：' + noun + '名录里没有';
  if (res.status === 'badId') return '未匹配：编号认不得';
  if (res.status === 'ambiguous') return '未匹配：同名不止一个';
  return '';
}

// 名录里按字找：名、编号、小字（头衔、所属……）都认；先列名起头的
export function searchRoster(roster, q, limit = 60) {
  const s = text(q).toLowerCase();
  if (!s) return roster.slice(0, limit);
  const head = [], rest = [];
  for (const r of roster) {
    const name = r.name.toLowerCase();
    if (name.startsWith(s)) head.push(r);
    else if (name.includes(s) || r.id.toLowerCase().includes(s) || r.sub.toLowerCase().includes(s)) rest.push(r);
    if (head.length >= limit) break;
  }
  return head.concat(rest).slice(0, limit);
}

// 选定一条要落的笔：名；编号照 alwaysId 或这一条原有的编号键写上。entry 为 null 即清空（编号键在的一并清）
export function pickOps(segs, lk, owner, entry) {
  const ops = [{ segs, value: entry ? entry.name : '' }];
  if (!lk.idKey) return ops;
  const idSegs = segs.slice(0, -1).concat(lk.idKey);
  const hasKey = isPlain(owner) && Object.prototype.hasOwnProperty.call(owner, lk.idKey);
  if (entry && entry.id && (lk.alwaysId || hasKey)) ops.push({ segs: idSegs, value: entry.id });
  else if (hasKey) ops.push({ segs: idSegs, value: '' });
  return ops;
}
