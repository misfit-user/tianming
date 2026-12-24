// 剧本工坊 · 立意起稿（纯函数，node 可测）：答几句——朝代、开局时日、主角是谁、归哪一方、想写什么——
// 得一副能开局的骨架；勾了要国师铺开的几样，再拟一份分步的交代给国师。
// 也可以只说一句话：国师照一张卷面（COVER_TOOL）把各格填回来，人过目、改过再起稿。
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

const DIGIT = { 〇: 0, 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }, UNIT = { 十: 10, 百: 100, 千: 1000 };
// 汉字数：元、七、十二、二十三、廿三、一百零三（年号纪年用），三千二百万、一亿两千万（口数用）；阿拉伯数字也认
export function cnInt(s) {
  s = str(s);
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '元') return 1;
  s = s.replace(/^廿/, '二十').replace(/^卅/, '三十');
  let total = 0, part = 0, cur = 0;   // 已过万的、万以内的、手上这个数字
  for (const ch of s) {
    if (ch in DIGIT) cur = DIGIT[ch];
    else if (ch in UNIT) { part += (cur || 1) * UNIT[ch]; cur = 0; }
    else if (ch === '万') { total += (part + cur) * 1e4; part = cur = 0; }
    else if (ch === '亿') { total = (total + part + cur) * 1e8; part = cur = 0; }
    else return NaN;
  }
  return s ? total + part + cur : NaN;
}

// 年号纪年的第几年写回汉字：1 → 元，7 → 七，12 → 十二，23 → 二十三（百以上照阿拉伯数字）
export function cnOrdinal(n) {
  if (n === 1) return '元';
  if (!Number.isInteger(n) || n < 1 || n > 99) return String(n);
  const d = '〇一二三四五六七八九';
  const tens = Math.floor(n / 10), ones = n % 10;
  return (tens ? (tens > 1 ? d[tens] : '') + '十' : '') + (ones ? d[ones] : '');
}

// 「某某七年」→ { name, n }（写「某某二载」的记下 unit：唐天宝、至德间纪年称载）；空着回 null；认不出回 { bad: true }
export function parseEra(v) {
  const t = str(v).replace(/\s+/g, '');
  if (!t) return null;
  const m = /^(.+?)(元|\d+|[〇零一二两三四五六七八九十百廿卅]+)([年载]?)$/.exec(t);
  const n = m ? cnInt(m[2]) : NaN;
  return m && Number.isInteger(n) && n >= 1 ? Object.assign({ name: m[1], n }, m[3] === '载' ? { unit: '载' } : null) : { bad: true };
}

export const yearLabel = (y) => (y < 0 ? '公元前 ' + -y + ' 年' : '公元 ' + y + ' 年');
export const eraLabel = (era) => (era && !era.bad ? era.name + cnOrdinal(era.n) + (era.unit || '年') : '');

// ---------- 立意 ----------
// 要国师铺开的几样：label 给人看，ask 是交代给国师的那一句（made：架空的换这一句），keys 是各样写在哪个字段（归在交代末一行给国师对照，正文不夹英文）
export const IDEA_TASKS = Object.freeze([
  { id: 'prose', label: '卷首文字', note: '背景与开场白',
    ask: '卷首文字：照设想写背景、总述与开场白（开局时玩家头一眼读到的那段，三五百字）。', keys: '背景 background、总述 overview、开场白 opening' },
  { id: 'factions', label: '各方势力', note: '所图与关系',
    ask: '各方势力：补足这一局该有的各方（已有的不改名），每方写首领、简介与所图，并写明各方之间的关系。', keys: '首领 leader、各方关系 factionRelations' },
  { id: 'atlas', label: '舆图', note: '各方的州县',
    ask: '舆图：照开局那年的疆域，把各方的州县开成一份名单（七八十到一百来处，写当时的名字与经纬，隶在当时的道、州、郡之下），一次铺成整幅图；各方都要有地，区划随图立起。',
    made: '舆图：借一片山川形势相近的真地，把各方的州县开成一份名单（七八十到一百来处，地名照本卷自拟），一次铺成整幅图；各方都要有地，区划随图立起。',
    keys: '舆图用 layAtlas 铺，不手写 map' },
  { id: 'people', label: '人物', note: '首领与要人',
    ask: '人物：主角身边的要人与各方首领，十来位；每人写所属势力、官职、性格与小传，是首领的也写进那一方。', keys: '所属势力 faction 与 factionId 一并写' },
  { id: 'offices', label: '官制', note: '官职与任职者',
    ask: '官制：主角一方的官制，任职者从名录里的人物挑。', keys: '官制 officeTree' },
  { id: 'events', label: '开局事件', note: '悬着的几件事',
    ask: '开局事件：开局就悬着、玩家头几回合要应对的三五件事。', keys: '事件 events' }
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
    fictional: r.fictional === true,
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
  if (it.fictional) sc.worldKind = 'fictional';   // 虚构：国师不拿正史卡人物与年代（没写的都按史实）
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
    '· 卷名「' + (str(sc && sc.name) || autoName(it)) + '」' + (it.dynasty ? '；朝代：' + it.dynasty : '') + (it.fictional ? '（架空）' : '') + '；开局：' + dateLine(it),
    '· 主角：' + it.hero.name + (it.hero.title ? '（' + it.hero.title + '）' : '') + '，属「' + it.faction.name + '」' +
      (it.faction.lead ? '，是这一方之主' : it.faction.leader ? '，这一方的首领是' + it.faction.leader : '') +
      '；玩家身份：' + (it.hero.role === 'custom' ? it.hero.custom : role),
    '· 势力：' + facs.map((n, i) => (i === 0 ? n + '（主角一方）' : n)).join('、'),
    '作者的设想：',
    it.pitch || '（没写设想：照朝代与开局时日铺开。）',
    '',
    '请照这份设想把这一卷铺开，依次做这几件：'
  ];
  tasks.forEach((t, i) => lines.push((i + 1) + '. ' + (it.fictional && t.made ? t.made : t.ask)));
  lines.push('守住：主角与其所属势力不改名、不换人；' + (it.fictional ? '架空的自洽即可。' : '照史实写，拿不准的标「待核」。'),
    '（字段：' + tasks.map((t) => t.keys).join('；') + '）');
  return lines.join('\n');
}

// ---------- 只说一句话 ----------
// 几句样例：各朝各样的人，架空的也有。label 是签上的字，text 点了写进那一格，改几个字就是自己的
export const IDEA_SEEDS = Object.freeze([
  { label: '许都 · 汉献帝', text: '建安元年，我是刚被迎到许都的汉献帝，名分在我，兵权不在我。' },
  { label: '睢阳 · 张巡', text: '睢阳被围，我是张巡，粮将尽、援不至，城里还有数万人。' },
  { label: '边县 · 县令', text: '荒年里的一座边县，我是新到任的县令，库里只剩三个月的粮。' },
  { label: '架空 · 三国争渡', text: '架空：大河改道，两岸三国争一座渡口，我是最弱那一国的少主。' },
  { label: '咸阳 · 扶苏', text: '沙丘之谋没成，扶苏回到咸阳继位，六国旧族都在等一个机会。' },
  { label: '建康 · 谢安', text: '淝水之战的前一年，我是东晋的谢安，北面大军将至，朝里还不齐心。' },
  { label: '刘家港 · 郑和', text: '永乐三年，我是郑和，船队刚出刘家港，头一回往西洋去。' },
  { label: '架空 · 海上十二岛', text: '架空：海上十二岛各奉一主，我刚接下最小的那一座。' },
  { label: '鸿沟 · 项羽', text: '楚汉以鸿沟为界的那一天，我是项羽，手里还有十万人。' },
  { label: '汴京 · 李纲', text: '靖康元年，敌骑已到汴京城下，我是主战的李纲。' }
]);

const HERO_ROLES = PLAYER_ROLES.filter(([k]) => k);
// 要国师照着填的一张卷面。各格平着写：边写边到时，写完一格认一格
export const COVER_TOOL = Object.freeze({
  name: 'draftCover',
  description: '把拟好的卷面填回来。只调用一次。',
  parameters: {
    type: 'object',
    properties: {
      fictional: { type: 'boolean', description: '架空、虚构的写 true；依托真实历史的写 false（从某一刻起另走一路的，也算依托史实）' },
      dynasty: { type: 'string', description: '国号或朝代名，如「东汉」「南唐」；架空的自己立一个' },
      year: { type: 'integer', description: '开局那年的公元纪年，公元前写负数（公元前 210 年写 -210）；架空的给一个合用的数' },
      month: { type: 'integer', description: '开局的月份，1 到 12；无从定的写 1' },
      day: { type: 'integer', description: '开局的日子，1 到 30；无从定的写 1' },
      era: { type: 'string', description: '那一年通行的年号加第几年，如「建安元年」；那时没有年号就留空' },
      hero: { type: 'string', description: '玩家扮演的那一位：真名实姓，不带头衔' },
      heroTitle: { type: 'string', description: '他开局时的头衔或官职，十字以内' },
      heroRole: { type: 'string', enum: HERO_ROLES.map(([k]) => k), description: '玩家身份：' + HERO_ROLES.map(([k, l]) => k + ' ' + l).join('；') + '（都不合就写 custom，另写 heroCustom）' },
      heroCustom: { type: 'string', description: 'heroRole 写 custom 时，一句话说玩家是谁，如「一县之令」' },
      faction: { type: 'string', description: '主角所属的一方，如「东晋」「西楚」' },
      leads: { type: 'boolean', description: '主角是不是这一方之主（只有名分的也算）' },
      leader: { type: 'string', description: '主角不是一方之主时，这一方的首领是谁' },
      rivals: { type: 'array', items: { type: 'string' }, description: '当时别的几方，三到六个，只写名号' },
      title: { type: 'string', description: '卷名，四到十四字，如「建安元年·许都」' },
      pitch: { type: 'string', description: '设想，一百五十到二百五十字：时势、主要的矛盾、玩家的处境与难处。作者说过的意思一样不漏，不替他改主意' },
      doubt: { type: 'string', description: '拿不准的地方，一句话说清；没有就留空' }
    },
    required: ['dynasty', 'year', 'hero', 'faction', 'leads', 'pitch']
  }
});
export const COVER_SYSTEM = [
  '你替历史推演剧本的作者拟一份卷面。作者只说了一两句话，你照它把卷面各格填好，用 draftCover 填回来，只调用一次，不说别的话。',
  '一、作者说了的照他说的；没说的照史实补：那一年的年号、主角当时的官职与所属一方、这一方之主、周边几方。',
  '二、依托史实的，人名、年月、官职要经得起查；有两说的取较稳妥的一说，写在 doubt 里。',
  '三、作者没点名主角的，挑处境最合这句话的一位；史上没有合适的就自拟一位，写上姓名。',
  '四、架空的自己立名，前后自洽，不套用真实的国号、人名。',
  '五、作者自己填好的几格原样填回，别的几格照着它们来。'
].join('\n');

// 交给国师的话。kept：作者自己填好的几格 { 名目: 值 }
export function coverAsk(line, kept = {}) {
  const rows = Object.entries(kept).filter(([, v]) => str(v));
  return '作者的话：\n' + str(line) + (rows.length ? '\n\n作者自己填好的几格（原样填回）：\n' + rows.map(([k, v]) => '· ' + k + '：' + str(v)).join('\n') : '');
}

const clip = (v, n) => (typeof v === 'string' ? str(v).replace(/\s+/g, ' ').slice(0, n) : '');
// 年：数字；或「公元前 210 年」「前210」一类写法
function readYear(v) {
  const t = isPlain(v) ? '' : str(v);
  const bc = /^(?:公元)?前\s*(\d+)\s*年?$/.exec(t);
  const n = bc ? -Number(bc[1]) : readInt(t.replace(/^公元/, '').replace(/年$/, '').trim());
  return Number.isInteger(n) && n !== 0 && Math.abs(n) <= 9999 ? n : null;
}
const yes = (v) => v === true || /^(true|是|1)$/i.test(str(v));
const no = (v) => v === false || /^(false|否|不是|0)$/i.test(str(v));

// 国师填回来的 → 表单上的各格 { 格: 值 }；doubt 另给。认不出、越了界的那一格丢开，不挡别的
export function coverFields(input) {
  const r = isPlain(input) ? input : {};
  const f = {};
  const put = (k, v) => { if (v !== '' && v != null) f[k] = v; };
  if (yes(r.fictional) || no(r.fictional)) f.fictional = yes(r.fictional);
  put('dynasty', clip(r.dynasty, 24));
  const y = readYear(r.year), m = readInt(r.month), d = readInt(r.day);
  if (y != null) f.year = String(y);
  if (m >= 1 && m <= 12) f.month = String(m);
  if (d >= 1 && d <= 30) f.day = String(d);
  const era = parseEra(r.era);
  if (era && !era.bad) f.era = eraLabel(era).slice(0, 16);
  const hero = clip(r.hero, 24), leader = clip(r.leader, 24);
  put('heroName', hero);
  put('heroTitle', clip(r.heroTitle, 24));
  put('faction', clip(r.faction, 24));
  // 说了不是一方之主、却把首领写成主角自己：照首领就是主角算
  if (yes(r.leads) || no(r.leads)) f.lead = yes(r.leads) || (!!leader && leader === hero);
  if (f.lead === false) put('leader', leader);
  const custom = clip(r.heroCustom, 24), role = str(r.heroRole);
  if (role && ROLE_KEYS.has(role) && (role !== 'custom' || custom)) { f.role = role; if (role === 'custom') f.custom = custom; }
  else if (f.lead != null) f.role = f.lead ? 'emperor' : 'minister';
  const rivals = (Array.isArray(r.rivals) ? r.rivals : typeof r.rivals === 'string' ? splitNames(r.rivals) : []).map((x) => clip(x, 24)).filter((x) => x && x !== f.faction);
  put('rivals', [...new Set(rivals)].slice(0, 12).join('、'));
  put('name', clip(r.title, 60));
  put('pitch', typeof r.pitch === 'string' ? str(r.pitch).slice(0, 4000) : '');
  return { fields: f, doubt: clip(r.doubt, 200) };
}

// 边写边到：半截参数里写完的几格先认出来（设想那一段写到哪认到哪）。partial(src, key) → { text, done }：内核读半截参数的那一份
export function coverSoFar(src, partial) {
  const r = {};
  for (const k of ['dynasty', 'era', 'hero', 'heroTitle', 'heroRole', 'heroCustom', 'faction', 'leader', 'title', 'pitch', 'doubt']) {
    const p = partial(src, k);
    if (p && (p.done || k === 'pitch')) r[k] = p.text;
  }
  for (const k of ['year', 'month', 'day']) { const m = new RegExp('"' + k + '"\\s*:\\s*"?(-?\\d+)"?\\s*[,}]').exec(src); if (m) r[k] = Number(m[1]); }
  for (const k of ['fictional', 'leads']) { const m = new RegExp('"' + k + '"\\s*:\\s*(true|false)').exec(src); if (m) r[k] = m[1] === 'true'; }
  const list = /"rivals"\s*:\s*(\[[^\]]*\])/.exec(src);
  if (list) { try { r.rivals = JSON.parse(list[1]); } catch (_err) { /* 还没写全 */ } }
  return r;
}
