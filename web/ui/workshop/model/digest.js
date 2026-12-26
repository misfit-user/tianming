// 剧本工坊 · 一条东西怎么说得短（纯逻辑）：名下要紧的几样、看得出分量的几个数、一段正文，与「全部几项」。
// 名录的题头取 factsOf；国师的折子上，整条添的、删的照 digestOf 摆；行里碰到成块的东西（履历的一项、俸给一类）照 inWords 说。
import { entityTitle, entitySub, labelAt } from './catalog.js';
import { groupFields, isMetaKey, isPairedId } from './groups.js';
import { valueName } from './naming.js';
import { isPicture, pictureWords } from './pictures.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
const isFlat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number');
export const isBlank = (v) => v == null || (typeof v === 'string' ? !v.trim() : Array.isArray(v) ? !v.length : isPlain(v) ? Object.values(v).every(isBlank) : false);

// 名下的几样。人：字号、官职、所属势力、党派、年岁、在哪；区划：哪一级、谁家的；别的照名录上那一行小字
export function factsOf(kind, item, sc) {
  if (kind === 'divisions' && isPlain(item)) return [str(item.level) && (valueName(sc, ['adminHierarchy', 'divisions', 0, 'level'], item.level) || item.level), str(item.factionName)].filter(Boolean);
  if (kind !== 'characters' || !isPlain(item)) return [entitySub(kind, item, sc)].filter(Boolean);
  return [[str(item.zi) && '字 ' + str(item.zi), str(item.haoName) && '号 ' + str(item.haoName)].filter(Boolean).join(' '), str(item.officialTitle) || str(item.title), str(item.faction), str(item.party),
    Number(item.age) > 0 ? item.age + ' 岁' : '', str(item.location) && '在' + str(item.location)].filter(Boolean);
}

// 看得出分量的几个数（名下那一行小字里已经说了的不再列）。人的才具另见总览（主角卡把九样全列）
export const ABILITIES = Object.freeze(['intelligence', 'administration', 'military', 'valor', 'charisma', 'diplomacy', 'management', 'benevolence', 'integrity']);
const NUMBERS = {
  characters: ['intelligence', 'administration', 'military', 'valor', 'charisma', 'integrity', 'loyalty', 'ambition'],
  factions: ['militaryStrength', 'economy', 'prestige', 'courtInfluence', 'popularInfluence', 'playerRelation'],
  parties: ['influence', 'cohesion', 'satisfaction', 'memberCount'],
  classes: ['influence'],
  initialTroops: ['morale', 'training', 'loyalty'],
  divisions: ['population', 'minxin', 'corruption'],
  variables: ['min', 'max']
};
// 除了正文，还值得先看的一两样
const LEADS = {
  characters: ['personality', 'personalGoal'], factions: ['goal', 'strategy'], parties: ['currentAgenda', 'policyStance'], events: ['trigger', 'effect'], rigidHistoryEvents: ['trigger', 'effect'],
  initialTroops: ['commander', 'activity'], items: ['effect'], positions: ['succession'], divisions: ['officialPosition', 'governor'], goals: ['condition']
};
// 正文：先看这几样，都空着就取这一条里最长的一段
const PROSE = ['bio', 'desc', 'description', 'content', 'narrative', 'duties', 'note', 'detail', 'text', 'summary', 'definition'];

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const listOf = (table, kind) => (own(table, kind) ? table[kind] : []);

// 给人看的一截字：英文代号照位置称中文，编号称它在这一份卷里的名，真假称是否；一列名目用顿号连；
// 一列条目点前几条的名；一块数目（仁 60、义 70）逐样列，太多的只说几项。短不了的不截（截在画的那一头）
export function inWords(sc, segs, v, depth = 0) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (isPicture(v)) return pictureWords(v);
  if (typeof v === 'string') return valueName(sc, segs, v) || v;
  if (typeof v !== 'object') return String(v);
  if (isFlat(v)) return v.map((x) => inWords(sc, segs, x)).join('、');
  if (Array.isArray(v)) {
    const names = v.slice(0, 5).map((x, i) => entityTitle('', x, i, sc));
    return names.join('、') + (v.length > names.length ? ' 等 ' + v.length + ' 项' : '');
  }
  const keys = Object.keys(v).filter((k) => !isBlank(v[k]) && !isMetaKey(k) && !isPairedId(k, v));
  const name = str(v.name) || str(v.title);
  if (depth > 0 || keys.length > 6) return name || keys.length + ' 项';
  return keys.map((k) => (labelAt(sc, segs.concat(k)) || k) + ' ' + inWords(sc, segs.concat(k), v[k], depth + 1)).join('、');
}

// 一条里写了的各项，照案头的分组排：[{ title, rows: [{ key, label, text, src（是图的，那张图） }] }]；编号与注记不列（meta：写了几样）
export function fieldsOf(sc, segs, item, kind = segs[0]) {
  const out = { groups: [], count: 0, meta: 0 };
  if (!isPlain(item)) return out;
  for (const g of groupFields(kind === 'divisions' ? 'adminDivision' : kind, item)) {
    const keys = g.fields.filter((k) => !isBlank(item[k]));
    if (g.fold) { out.meta += keys.length; continue; }
    if (!keys.length) continue;
    out.count += keys.length;
    out.groups.push({ title: g.title, rows: keys.map((k) => ({ key: k, label: labelAt(sc, segs.concat(k)) || k, text: inWords(sc, segs.concat(k), item[k]), src: isPicture(item[k]) ? item[k] : '' })) });
  }
  return out;
}

// 一整条压成一张小传。sc、segs：它在哪一份稿子的哪一处（代号、编号照那里称呼）；kind：哪一类（characters、positions、initialTroops……）
// → { title, facts, numbers: [{ key, label, value }], leads: [{ key, label, text }], prose, count }
export function digestOf(sc, segs, item, kind = segs[0]) {
  if (!isPlain(item)) return { title: inWords(sc, segs, item), facts: [], numbers: [], leads: [], prose: '', count: 0 };
  const label = (k) => labelAt(sc, segs.concat(k)) || k;
  const key = PROSE.find((k) => str(item[k])) || Object.keys(item).filter((k) => str(item[k]).length > 24 && !isMetaKey(k) && !isPicture(item[k])).sort((a, b) => str(item[b]).length - str(item[a]).length)[0];
  return {
    title: entityTitle(kind, item, Number(segs[segs.length - 1]) || 0, sc),
    facts: factsOf(kind, item, sc),
    numbers: listOf(NUMBERS, kind).filter((k) => typeof item[k] === 'number' && Number.isFinite(item[k])).map((k) => ({ key: k, label: label(k), value: item[k] })),
    leads: listOf(LEADS, kind).filter((k) => k !== key && !isBlank(item[k])).map((k) => ({ key: k, label: label(k), text: inWords(sc, segs.concat(k), item[k]) })).slice(0, 1),
    prose: key ? str(item[key]) : '',
    count: fieldsOf(sc, segs, item, kind).count
  };
}
