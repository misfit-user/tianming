// 剧本工坊 · 立意起稿（纯函数，node 可测）：答几句——朝代、开局时日、主角是谁、归哪一方、想写什么——
// 得一副能开局的骨架；勾了要国师铺开的几样，再拟一份分步的交代给国师。
// 骨架只放开局契约与内核体检要的那几样（一方势力、一位主角、开局时日、玩家档案的认人诸键），
// 写法与「总览」定主角同一套（人物带编号、所属势力写名连编号、一方之主写进势力的首领），其余留给作者或国师。
import { newEntity } from './catalog.js';
import { PLAYER_ROLES } from './glance.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => String(v == null ? '' : v).trim();
const ROLE_KEYS = new Set(PLAYER_ROLES.map(([k]) => k));

// ---------- 数 ----------
// 全角数字、全角负号都认；空着回 null，认不出回 NaN
export function readInt(v) {
  const t = str(v).replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10)).replace(/^[−－﹣]/, '-');
  if (t === '') return null;
  return /^-?\d+$/.test(t) ? Number(t) : NaN;
}

const DIGIT = { 〇: 0, 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
// 汉字数（年号纪年用）：元、七、十二、二十三、廿三、一百零三；阿拉伯数字也认
export function cnInt(s) {
  s = str(s);
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '元') return 1;
  s = s.replace(/^廿/, '二十').replace(/^卅/, '三十');
  let total = 0, cur = 0, seen = false;
  for (const ch of s) {
    if (ch in DIGIT) { cur = DIGIT[ch]; seen = true; }
    else if (ch === '十') { total += (cur || 1) * 10; cur = 0; seen = true; }
    else if (ch === '百') { total += (cur || 1) * 100; cur = 0; seen = true; }
    else return NaN;
  }
  return seen ? total + cur : NaN;
}

// 年号纪年的第几年写回汉字：1 → 元，7 → 七，12 → 十二，23 → 二十三（百以上照阿拉伯数字）
export function cnOrdinal(n) {
  if (n === 1) return '元';
  if (!Number.isInteger(n) || n < 1 || n > 99) return String(n);
  const d = '〇一二三四五六七八九';
  const tens = Math.floor(n / 10), ones = n % 10;
  return (tens ? (tens > 1 ? d[tens] : '') + '十' : '') + (ones ? d[ones] : '');
}

// 「某某七年」→ { name, n }；空着回 null；认不出回 { bad: true }
export function parseEra(v) {
  const t = str(v).replace(/\s+/g, '');
  if (!t) return null;
  const m = /^(.+?)(元|\d+|[〇零一二两三四五六七八九十百廿卅]+)年?$/.exec(t);
  const n = m ? cnInt(m[2]) : NaN;
  return m && Number.isInteger(n) && n >= 1 ? { name: m[1], n } : { bad: true };
}

export const yearLabel = (y) => (y < 0 ? '公元前 ' + -y + ' 年' : '公元 ' + y + ' 年');
export const eraLabel = (era) => (era && !era.bad ? era.name + cnOrdinal(era.n) + '年' : '');

// ---------- 立意 ----------
// 要国师铺开的几样：label 给人看，ask 是交代给国师的那一句
export const IDEA_TASKS = Object.freeze([
  { id: 'prose', label: '卷首文字', note: '背景、总述、开场白',
    ask: '卷首文字：照设想写背景（background）、总述（overview）与开场白（opening：开局时玩家头一眼读到的那段，三五百字）。' },
  { id: 'factions', label: '各方势力', note: '补足各方，写明彼此关系',
    ask: '各方势力：补足这一局该有的各方（已有的不改名），每方写首领、简介与所图，并写明各方之间的关系（factionRelations）。' },
  { id: 'people', label: '人物', note: '主角身边的要人、各方首领',
    ask: '人物：主角身边的要人与各方首领，十来位；每人写所属势力（faction 与 factionId 一并写）、官职、性格与小传，各方首领写进那一方的 leader。' },
  { id: 'offices', label: '官制', note: '主角一方的官职与任职者',
    ask: '官制：主角一方的官制（officeTree），任职者从名录里的人物挑。' },
  { id: 'events', label: '开局事件', note: '开局就悬着的几件事',
    ask: '开局事件：开局就悬着、玩家头几回合要应对的三五件事（events）。' }
]);
const TASK_IDS = new Set(IDEA_TASKS.map((t) => t.id));

// 别的势力：顿号、逗号、分号、空白隔开
export const splitNames = (v) => str(v).split(/[、，,；;\s]+/).map(str).filter(Boolean);

// 表单上来的一份立意（字段都可缺）整理成一份规整的
export function normIdea(raw = {}) {
  const r = isPlain(raw) ? raw : {};
  const hero = isPlain(r.hero) ? r.hero : {};
  const fac = isPlain(r.faction) ? r.faction : {};
  const dynasty = str(r.dynasty);
  const year = readInt(r.year), month = readInt(r.month), day = readInt(r.day);
  const role = ROLE_KEYS.has(str(hero.role)) ? str(hero.role) : 'emperor';
  const factionName = str(fac.name) || dynasty;
  const lead = fac.lead !== false;
  const rivals = [];
  for (const n of splitNames(r.rivals)) if (n !== factionName && !rivals.includes(n)) rivals.push(n);
  return {
    name: str(r.name), dynasty,
    year, month: month == null ? 1 : month, day: day == null ? 1 : day,
    eraText: str(r.era), era: parseEra(r.era),
    hero: { name: str(hero.name), title: str(hero.title), role, custom: role === 'custom' ? str(hero.custom) : '' },
    faction: { name: factionName, lead, leader: lead ? '' : str(fac.leader) },
    rivals,
    pitch: str(r.pitch),
    tasks: [...new Set((Array.isArray(r.tasks) ? r.tasks : []).filter((t) => TASK_IDS.has(t)))]
  };
}

// 起稿前要补的：[{ field, text }]，field 是表单上那一格
export function checkIdea(it) {
  const out = [];
  const bad = (field, text) => out.push({ field, text });
  if (!it.hero.name) bad('heroName', '主角要有个名字。');
  if (!it.faction.name) bad('faction', '主角归哪一方？写个势力名（不填就照朝代名）。');
  if (it.year == null) bad('year', '开局是哪一年？写公元纪年，公元前写负数。');
  else if (!Number.isInteger(it.year) || it.year === 0 || Math.abs(it.year) > 9999) bad('year', '开局年份写 -9999 到 9999 之间的整数（没有公元 0 年）。');
  if (!Number.isInteger(it.month) || it.month < 1 || it.month > 12) bad('month', '月份写 1 到 12。');
  if (!Number.isInteger(it.day) || it.day < 1 || it.day > 30) bad('day', '日子写 1 到 30。');
  if (it.era && it.era.bad) bad('era', '年号纪年写成「年号＋第几年」，如「某某元年」「某某十二年」；不用年号就空着。');
  if (it.faction.leader && it.faction.leader === it.hero.name) bad('leader', '首领与主角是同一人：勾上「主角是这一方之主」即可。');
  if (it.hero.role === 'custom' && !it.hero.custom) bad('custom', '自定的玩家身份写一句，如「一县之令」。');
  return out;
}

// 卷名不写：照朝代与开局纪年拟
export function autoName(it) {
  const when = eraLabel(it.era) || (Number.isInteger(it.year) && it.year ? yearLabel(it.year).replace(/\s/g, '') : '');
  return [it.dynasty, when].filter(Boolean).join('·') || '新剧本';
}

// 开局时日一行：天启七年 · 公元 1627 年 9 月 1 日
export function dateLine(it) {
  if (!Number.isInteger(it.year)) return '';
  return [eraLabel(it.era), yearLabel(it.year) + ' ' + it.month + ' 月 ' + it.day + ' 日'].filter(Boolean).join(' · ');
}

// ---------- 骨架 ----------
// base：一副空白卷（适配层的 blankScenario），这里不另起一套空骨架；回一份新剧本，base 不动
export function ideaScenario(raw, base) {
  const it = normIdea(raw);
  const probs = checkIdea(it);
  if (probs.length) throw new Error(probs[0].text);
  const sc = JSON.parse(JSON.stringify(isPlain(base) ? base : {}));
  const era = it.era && !it.era.bad ? it.era : null;

  sc.name = it.name || autoName(it);
  sc.dynasty = it.dynasty;
  sc.era = eraLabel(era) || yearLabel(it.year).replace(/\s/g, '');   // 朝代另有 dynasty 一栏，这里不再冠上
  sc.role = [it.hero.title, it.hero.name].filter(Boolean).join('·');
  sc.background = it.pitch;
  const gs = sc.gameSettings = Object.assign({}, isPlain(sc.gameSettings) ? sc.gameSettings : {}, { startYear: it.year, startMonth: it.month, startDay: it.day });
  if (!Number.isFinite(Number(gs.daysPerTurn)) || !(Number(gs.daysPerTurn) > 0)) gs.daysPerTurn = 30;
  sc.startYear = it.year;
  if (era) {
    // 运行时按「开局年 − 元年 + 1」算第几年：元年倒推出来，开局那年就是作者说的那一年
    gs.eraName = era.name;
    gs.enableEraName = true;
    gs.eraNames = [{ name: era.name, startYear: it.year - (era.n - 1), startMonth: 1, startDay: 1 }];
  }

  // 势力：主角一方在前，别的各方随后（只有名，余下由作者或国师补）
  const facs = [];
  const add = (name) => { const f = newEntity('factions', facs, sc); f.name = name; facs.push(f); return f; };
  const home = add(it.faction.name);
  for (const n of it.rivals) add(n);

  // 人物：主角；主角不是这一方之主而写了首领的，首领也立一位
  const chars = [];
  const person = (name) => {
    const c = newEntity('characters', chars, sc);
    Object.assign(c, { name, faction: home.name, factionId: home.id, alive: true });
    chars.push(c);
    return c;
  };
  const hero = person(it.hero.name);
  if (it.hero.title) hero.title = it.hero.title;
  hero.isPlayer = true;
  if (it.faction.lead) home.leader = hero.name;
  else if (it.faction.leader) home.leader = person(it.faction.leader).name;

  sc.factions = facs;
  sc.characters = chars;
  sc.emperor = home.leader ? [home.leader === hero.name ? it.hero.title : '', home.leader].filter(Boolean).join(' ') : '';

  // 玩家档案：认人诸键与「总览」定主角写的同一套
  sc.playerInfo = { characterName: hero.name, characterFaction: home.name, factionName: home.name, playerRole: it.hero.role };
  if (it.hero.role === 'custom') sc.playerInfo.playerRoleCustom = it.hero.custom;
  return sc;
}

// ---------- 交代国师 ----------
// 勾了几样就拟一份分步的交代；一样没勾回 ''
export function ideaBrief(raw, sc) {
  const it = normIdea(raw);
  const tasks = IDEA_TASKS.filter((t) => it.tasks.includes(t.id));
  if (!tasks.length) return '';
  const role = (PLAYER_ROLES.find(([k]) => k === it.hero.role) || [])[1] || '';
  const facs = (isPlain(sc) && Array.isArray(sc.factions) ? sc.factions : []).map((f) => f && f.name).filter(Boolean);
  const lines = [
    '这一卷是照几句立意刚起的稿，骨架已立、能开局：',
    '· 卷名「' + (str(sc && sc.name) || autoName(it)) + '」' + (it.dynasty ? '；朝代：' + it.dynasty : '') + '；开局：' + dateLine(it),
    '· 主角：' + it.hero.name + (it.hero.title ? '（' + it.hero.title + '）' : '') + '，属「' + it.faction.name + '」' +
      (it.faction.lead ? '，是这一方之主' : it.faction.leader ? '，这一方的首领是' + it.faction.leader : '') +
      '；玩家身份：' + (it.hero.role === 'custom' ? it.hero.custom : role),
    '· 势力：' + facs.map((n, i) => (i === 0 ? n + '（主角一方）' : n)).join('、'),
    '作者的设想：',
    it.pitch || '（没写设想：照朝代与开局时日铺开。）',
    '',
    '请照这份设想把这一卷铺开，依次做这几件：'
  ];
  tasks.forEach((t, i) => lines.push((i + 1) + '. ' + t.ask));
  lines.push('守住：主角与其所属势力不改名、不换人；史实的朝代照史实，拿不准的标「待核」；架空的自洽即可。');
  return lines.join('\n');
}
