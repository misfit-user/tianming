// 剧本工坊 · 体检话翻成人话（纯函数，node 可测）。
// 国师内核的体检（preflight）、校验（validateDraft）一处毛病回一行字：带检查的代号、内部编号、英文键名，同一种毛病常一连几十行。
// 这里照种类归并：一种一条，说清是什么、几处、是哪几个，记下落在卷里哪一处（at）、怎么跟国师交代（ask）；
// 三五样确定无疑的（年份只写了一处、人物漏了所属势力的编号……）附上照补的笔（fix），不必劳动国师。
// 认不出的话不丢：去掉代号、编号换成名字，照原话列。
import { adminTrees, flattenTree } from './dialect.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const blank = (v) => v == null || v === '';

// ---------- 认不出的话 ----------
const GROUP_CN = {
  'admin-population': '区划人口', 'faction-refs': '势力引用', 'region-coverage': '区划覆盖', 'timeline-compliance': '时间线', 'char-completeness': '人物完整',
  'relation-consistency': '关系一致', 'runtime-chars': '人物运行', 'runtime-office': '官制运行', 'runtime-boot': '开局运行', 'canonical-fields': '开局字段',
  'native-start': '原生开局', history: '史实', numbers: '数值'
};

function idNames(sc) {
  const map = new Map();
  for (const k of Object.keys(sc || {})) {
    const v = sc[k];
    if (!Array.isArray(v)) continue;
    for (const o of v) if (o && typeof o === 'object' && o.id != null && (o.name || o.title) && !map.has(String(o.id))) map.set(String(o.id), String(o.name || o.title));
  }
  return map;
}

export function readable(text, names) {
  let t = String(text || '');
  t = t.replace(/^\s*\[([a-z][a-z0-9-]*)\]\s*/i, (_m, g) => (GROUP_CN[g] ? GROUP_CN[g] + '：' : ''));
  if (names && names.size) t = t.replace(/[「[]?\b([A-Za-z]+_[A-Za-z0-9_-]{4,})\b[」\]]?/g, (m, id) => (names.has(id) ? '「' + names.get(id) + '」' : m));
  return t;
}

// ---------- 落在卷里哪一处 ----------
const indexIn = (list, name) => arr(list).findIndex((x) => isPlain(x) && str(x.name) === name);
const entry = (sc, top, name) => { const i = indexIn(sc[top], name); return i < 0 ? [top] : [top, i]; };
const troop = (sc, name) => { const i = indexIn(isPlain(sc.military) ? sc.military.initialTroops : null, name); return ['military', 'initialTroops'].concat(i < 0 ? [] : i); };
const titled = (sc, top, title) => { const i = arr(sc[top]).findIndex((x) => isPlain(x) && (str(x.title) || str(x.name) || str(x.id)) === title); return i < 0 ? [top] : [top, i]; };
// 官署树上任职者是这几位之一的头一个职位
function holderAt(sc, names) {
  let hit = null;
  const walk = (tree, segs, depth) => arr(tree).some((d, i) => {
    if (!isPlain(d) || depth > 12) return false;
    const at = segs.concat(i);
    const j = arr(d.positions).findIndex((p) => isPlain(p) && names.includes(str(p.holder)));
    if (j >= 0) { hit = at.concat('positions', j); return true; }
    return walk(d.subs, at.concat('subs'), depth + 1) || walk(d.children, at.concat('children'), depth + 1);
  });
  walk(sc.officeTree, ['officeTree'], 0);
  return hit || ['officeTree'];
}
const list = (s) => String(s || '').replace(/…$/, '').split(/[/、]/).map((x) => x.trim()).filter((x) => x && x !== '?');
// 头几个是谁：没列全的（这里没列完，或内核那句话本就只举了几个）末了打省略
const some = (g, n = 8) => g.names.slice(0, n).join('、') + (g.names.length > n || g.cut ? '……' : '');
const among = (g) => (g.names.length ? '（' + some(g) + '）' : '');
// 「播州土司的」；不止一方的只说几方
const whose = (g) => (g.owners.size === 1 ? [...g.owners][0] + '的 ' : g.owners.size ? g.owners.size + ' 方势力共 ' : '');

// 玩家档案写着主角、名录里也只有这一位对得上，差的只是名录上那处标记：回他在第几位，对不上是 -1
function unmarked(sc) {
  const pi = isPlain(sc.playerInfo) ? sc.playerInfo : {};
  for (const [k, v] of [['id', str(pi.characterId)], ['name', str(pi.characterName)]]) {
    const hits = v ? arr(sc.characters).flatMap((c, i) => (isPlain(c) && str(c[k]) === v ? [i] : [])) : [];
    if (hits.length === 1) return hits[0];
  }
  return -1;
}

// ---------- 几种毛病 ----------
// re：去掉代号之后的那句话。read(m, sc, has)：这一行说的是谁（name，可几个 names）、几处（n，缺省一处）、哪一方的（owner）、落在哪儿（at）。
// text(g, sc)：归并之后的一句话；ask(g)：跟国师怎么交代；fix(sc)：照补的笔
const LATE_IN = { bio: '小传', 记忆: '记忆', 履历: '履历' };
const LATE_TOP = { 开场书信: 'openingLetters', 御案时政: 'currentIssues', 奏疏: 'memorials', 已发生事件: 'events' };
const ABILITY = { intelligence: '智谋', military: '军事', administration: '政务', charisma: '魅力', diplomacy: '外交', valor: '武勇', management: '管理' };

const KINDS = [
  // 开局
  { key: 'empty', chapter: 'glance', re: /^剧本为空$/, text: () => '这一卷是空的' },
  { key: 'name', chapter: 'scenarioOpening', re: /^缺剧本名称 name/, read: () => ({ at: ['name'] }), text: () => '剧本还没有名字' },
  { key: 'factions', chapter: 'factionsSociety', re: /^没有任何势力 factions/, read: () => ({ at: ['factions'] }), text: () => '还没有势力' },
  { key: 'characters', chapter: 'peopleLineages', re: /^没有任何角色 characters/, read: () => ({ at: ['characters'] }), text: () => '还没有人物' },
  { key: 'protagonist', chapter: 'peopleLineages', re: /^没有标记 isPlayer 的玩家角色/, read: (_m, sc) => { const i = unmarked(sc); return { at: i < 0 ? ['characters'] : ['characters', i] }; },
    text: (g, sc) => (g.at.length > 1 ? '主角「' + str(sc.characters[g.at[1]].name) + '」在人物名录里还没标上' : '还没定主角'),
    fix: (sc) => { const i = unmarked(sc); return i < 0 ? [] : [{ segs: ['characters', i, 'isPlayer'], value: true }]; }, fixLabel: () => '标上' },
  { key: 'year', chapter: 'scenarioOpening', re: /^缺 gameSettings(（|\.startYear)|^顶层 startYear 与 gameSettings\.startYear 均缺失/, read: () => ({ n: 0, at: ['gameSettings'] }), fix: timeFix,
    text: (_g, sc) => (blank(sc.startYear) ? '没定开局的年份' : '开局年份只在卷首写了，开局设置里没有：游戏照开局设置算年'),
    ask: () => '开局设置（gameSettings）里没有开局的年、月：照本卷的时代补上 startYear、startMonth、startDay，与卷首写的年份一致。' },
  { key: 'year-differ', chapter: 'scenarioOpening', re: /^顶层 startYear 与 gameSettings\.startYear 不一致（(.*?) \/ (.*?)）/, read: (m) => ({ at: ['gameSettings'], more: [m[1], m[2]] }),
    text: (g) => '开局年份写了两处，对不上：卷首 ' + g.more[0] + '，开局设置 ' + g.more[1] + '（游戏照开局设置）', fix: timeFix, fixLabel: (g) => '统一为 ' + g.more[1],
    ask: (g) => '卷首的开局年份（' + g.more[0] + '）与开局设置里的（' + g.more[1] + '）对不上：照本卷的背景与年号判断哪个对，两处改成一致。' },
  { key: 'time-sync', chapter: 'scenarioOpening', re: /^顶层 start(Year 缺失|Month 尚未同步)/, read: () => ({ at: ['gameSettings'] }), text: () => '开局的年月只写了一处，另一处空着', fix: timeFix },

  // 人物
  { key: 'person-noname', chapter: 'peopleLineages', re: /^(\d+) 个角色缺 name/, read: (m, sc) => ({ n: +m[1], at: ['characters'].concat(at1(arr(sc.characters).findIndex((c) => isPlain(c) && !c.name))) }),
    text: (g) => g.n + ' 位人物没有名字', ask: (g) => '名录里有 ' + g.n + ' 位人物没有名字：照这一条已写的身份、生平判断是谁，补上名字；看不出是谁的，说明后删去。' },
  { key: 'person-dup', chapter: 'peopleLineages', re: /^重名角色.*?: (.+)$/, read: (m, sc) => ({ names: [...new Set(list(m[1]))], n: 0, cut: /…$/.test(m[1]), at: entry(sc, 'characters', list(m[1])[0]) }),
    text: () => '人物名录里有重名的：游戏凭名找人，会认混', ask: (g) => '人物名录里有重名的' + among(g) + '：逐一看是不是同一人——是同一人的并成一条，不是的改名区分（如加字号、籍贯），引用到的地方一并改。' },
  { key: 'person-id', chapter: 'peopleLineages', re: /^原生角色缺少或重复稳定 ID: (.+)$/, read: (m, sc) => ({ names: list(m[1]), n: 0, at: entry(sc, 'characters', list(m[1])[0]) }), text: () => '有人物没有编号，或编号重了' },
  { key: 'person-faction', chapter: 'peopleLineages', re: /^人物 (.+?) 引用不存在的势力「(.*)」$/, read: (m, sc) => ({ name: m[1], at: entry(sc, 'characters', m[1]) }), text: unknownFaction, ask: askFaction },
  { key: 'person-faction', chapter: 'peopleLineages', re: /^人物 (.+?) 的 factionId「(.*)」不在 factions$/, read: (m, sc) => ({ name: m[1], at: entry(sc, 'characters', m[1]) }), text: unknownFaction, ask: askFaction },
  { key: 'person-faction-differ', chapter: 'peopleLineages', re: /^人物 factionId 与 faction 名串不一致 (\d+) 人/, read: (m) => ({ n: +m[1], at: ['characters'] }), text: (g) => g.n + ' 位人物的所属势力，写的名与编号指的不是一方',
    ask: (g) => '有 ' + g.n + ' 位人物的所属势力，名与编号指的不是同一方：逐一查明该归哪一方，名连编号改成一致。' },
  { key: 'person-faction-id', chapter: 'peopleLineages', re: /^(\d+) 个人物可由 faction 名回填 factionId/, read: (m) => ({ n: +m[1], at: ['characters'] }), text: (g) => g.n + ' 位人物的所属势力只写了名，没有编号：势力一改名就认不得', fix: factionIdFix },
  { key: 'wuchang', chapter: 'peopleLineages', re: /^史实人物缺五常\(.*?\) (\d+) 人.*?例：(.*)$/, read: (m, sc) => ({ n: +m[1], names: list(m[2]), at: entry(sc, 'characters', list(m[2])[0]) }), text: (g) => g.n + ' 位史实人物没定五常（仁义礼智信）',
    ask: (g) => '给没定五常的 ' + g.n + ' 位史实人物' + among(g) + '定五常：照各人生平与史评，仁、义、礼、智、信各给 0 到 100 的数，写进五常（wuchangOverride）；收尾时一句话说明各人的依据。' },
  { key: 'ability', chapter: 'peopleLineages', re: /^能力值越界\(.*?\) (\d+) 处，例：(.+?)\.(\w+)=(.+)$/, read: (m, sc) => ({ n: +m[1], names: [m[2] + '的' + (ABILITY[m[3]] || m[3]) + '写了 ' + m[4]], at: entry(sc, 'characters', m[2]) }),
    text: (g) => g.n + ' 处能力值不在 0 到 100 之间', ask: (g) => '人物里有 ' + g.n + ' 处能力值不在 0 到 100 之间' + among(g) + '：对照同列的人物，改到该在的位置。' },
  { key: 'late-person', chapter: 'peopleLineages', re: /^人物「(.*?)」(bio|记忆|履历) 含晚于开始年\((-?\d+)\)的纪年「(\d+)」/, read: (m, sc) => ({ name: m[1], note: LATE_IN[m[2]] + '里有 ' + m[4], more: [m[3]], at: entry(sc, 'characters', m[1]) }),
    text: (g) => g.names.length + ' 位人物的生平写到了开局（' + g.more[0] + ' 年）之后', ask: (g) => '有几位人物的小传、履历、记忆里写到了开局之后的事：' + some(g) + '。剧本始于 ' + g.more[0] + ' 年，此刻不该知道将来——把开局之后的事删去或改成开局时的处境，其余不动。' },
  { key: 'relation-ends', chapter: 'peopleLineages', re: /^严格人物关系边悬空引用 (\d+) 条.*?）：(.*?)(?: 等)?——/, read: (m, sc) => ({ n: +m[1], names: list(m[2]), at: ['relations'].concat(at1(arr(sc.relations).findIndex((r) => isPlain(r) && list(m[2]).some((x) => x === str(r.from) || x === str(r.to))))) }),
    text: (g) => g.n + ' 条人物关系牵到名录里没有的人', ask: (g) => '人物关系里有 ' + g.n + ' 条牵到名录里没有的人' + among(g) + '：写错名的改对，确有其人的先在名录里补上，没有着落的删去。' },
  { key: 'relation-self', chapter: 'peopleLineages', re: /^关系自环\(from=to\) (\d+) 条/, read: (m, sc) => ({ n: +m[1], at: ['relations'].concat(at1(arr(sc.relations).findIndex((r) => isPlain(r) && r.from && r.from === r.to))) }),
    text: (g) => g.n + ' 条人物关系的两头是同一个人', ask: (g) => '人物关系里有 ' + g.n + ' 条的两头是同一个人：照这一条的说明判断另一头该是谁，改对；判断不出的删去。' },
  { key: 'relation-dup', chapter: 'peopleLineages', re: /^完全重复关系边\(.*?\) (\d+) 条/, read: (m) => ({ n: +m[1], at: ['relations'] }), text: (g) => g.n + ' 条人物关系与别的一条重了',
    ask: (g) => '人物关系里有 ' + g.n + ' 条与别的一条完全重复（两头与关系都一样）：并成一条，说明各有长短的取详尽的那一条。' },

  // 官制
  { key: 'holder', chapter: 'courtInstitutions', re: /^(\d+) 个官职 holder 指向不存在的角色: (.+)$/, read: (m, sc) => ({ n: +m[1], names: [...new Set(list(m[2]))], at: holderAt(sc, list(m[2])) }), text: (g) => g.n + ' 个职位的任职者，人物名录里没有',
    ask: (g) => '官职树上有 ' + g.n + ' 个职位的任职者在人物名录里找不到' + among(g) + '：写错名的改成名录里那人（名连编号），确有其人而名录没有的先补人物，没有着落的空着。' },
  { key: 'holder-dead', chapter: 'courtInstitutions', re: /^(\d+) 个官职 holder 已故: (.+)$/, read: (m, sc) => ({ n: +m[1], names: [...new Set(list(m[2]))], at: holderAt(sc, list(m[2])) }), text: (g) => g.n + ' 个职位的任职者已经过世',
    ask: (g) => '官职树上有 ' + g.n + ' 个职位的任职者在名录里已故' + among(g) + '：查明开局那年是谁在任，换上名录里那人；史上空缺的空着。' },

  // 兵马
  { key: 'troop-faction', chapter: 'militaryFrontier', re: /^军队 (.+?) 引用不存在的势力「(.*)」$/, read: (m, sc) => ({ name: m[1], at: troop(sc, m[1]) }), text: (g) => g.n + ' 支兵马的所属势力，势力名录里没有',
    ask: (g) => '兵马里有 ' + g.n + ' 支的所属势力在势力名录里找不到' + among(g) + '：写错的改成名录里那一方，确是另一方的先在势力里补上。' },

  // 舆图
  { key: 'place-faction', chapter: 'adminMap', re: /^地点 (.+?)\((?:owner|controller)\) 引用不存在的势力「(.*)」$/, read: (m) => ({ name: m[1], at: ['map'] }), text: (g) => '舆图上 ' + g.names.length + ' 处地点归的势力，势力名录里没有',
    ask: (g) => '舆图上有 ' + g.names.length + ' 处地点归的势力在势力名录里找不到' + among(g) + '：写错的改成名录里那一方，确是另一方的先在势力里补上。' },
  { key: 'division-people', chapter: 'adminMap', re: /^\[(.+?)\] (.+) 人口 (-?[\d.e+]+) < 子级之和 ([\d.e+]+)$/, read: (m, _sc, has) => ({ name: m[2], ...has.division(m[1], m[2]) }), text: (g) => whose(g) + g.n + ' 处区划的人口，比所辖各处加起来还少',
    ask: (g) => '行政区划里' + whose(g) + g.n + ' 处的人口少于所辖各处之和' + among(g) + '：逐处核对是上级写少了还是下级写多了，改到合得上，收尾时列出改前改后的数。' },
  { key: 'division-cell', chapter: 'adminMap', re: /^\[(.+?)\] 末级区划「(.*)」在地图中无对应区域$/, read: (m, _sc, has) => ({ name: m[2], ...has.division(m[1], m[2]) }), text: (g) => whose(g) + g.n + ' 处区划在舆图上找不到对应的地块', ask: askCell },
  { key: 'division-cell', chapter: 'adminMap', re: /^\[(.+?)\] 区划「(.*)」绑定的地图地块「(.*)」不存在$/, read: (m, _sc, has) => ({ name: m[2], ...has.division(m[1], m[2]) }), text: (g) => whose(g) + g.n + ' 处区划绑着的地块，舆图里没有', ask: askCell },
  { key: 'cell-division', chapter: 'adminMap', re: /^地图地块「(.*)」的行政绑定「(.*)」不存在$/, read: (m) => ({ name: m[1], at: ['map'] }), text: (g) => '舆图上 ' + g.n + ' 处地块绑着的区划，行政区划里没有',
    ask: (g) => '舆图上有 ' + g.n + ' 处地块绑着的区划在行政区划里找不到' + among(g) + '：对照行政区划，改绑到相应的那一处；没有相应的，去掉绑定。' },

  // 开局的文书、事件
  { key: 'late-paper', chapter: 'eventsChronicle', re: /^(开场书信|御案时政|奏疏|已发生事件)「(.*?)」 含晚于开始年\((-?\d+)\)的纪年「(\d+)」/, read: (m, sc) => ({ name: m[2], note: '写到 ' + m[4], more: [m[3]], at: titled(sc, LATE_TOP[m[1]], m[2]) }),
    text: (g) => g.n + ' 处开局文书、事件写到了开局（' + g.more[0] + ' 年）之后', ask: (g) => '开局的书信、议题、章奏、已发生的事件里有 ' + g.n + ' 处写到了开局之后的年份：' + some(g) + '。剧本始于 ' + g.more[0] + ' 年，改成开局时知道的话。' },

  { key: 'broken', chapter: 'glance', re: /^检查异常: (.*)$/, read: (m, _sc, has) => ({ name: has.group + '（' + m[1].slice(0, 60) + '）' }), text: (g) => '体检有 ' + g.n + ' 项没查成' }
];
function at1(i) { return i >= 0 ? [i] : []; }
function unknownFaction(g) { return g.n + ' 位人物的所属势力，势力名录里没有'; }
function askFaction(g) { return '人物里有 ' + g.n + ' 位的所属势力在势力名录里找不到' + among(g) + '：写错的改成名录里那一方（名连编号），确是另一方的先在势力里补上。'; }
function askCell(g) { return whose(g) + g.n + ' 处区划在舆图上没有着落' + among(g) + '：对照舆图上的地块，逐处改绑到真有的那一块；实在没有相应地块的，去掉绑定，收尾时列出是哪几处。'; }

// ---------- 照补的笔 ----------
// 开局的年、月写在两处（卷首的、开局设置里的），游戏照开局设置：缺哪处补哪处，都有而对不上的照开局设置
function timeFix(sc) {
  const gs = isPlain(sc.gameSettings) ? sc.gameSettings : null;
  const ops = [], patch = {};
  for (const k of ['startYear', 'startMonth']) {
    const top = sc[k], mine = gs ? gs[k] : null;
    if (blank(mine)) { if (!blank(top) && Number.isFinite(Number(top))) patch[k] = Number(top); }
    else if (k === 'startYear' ? blank(top) || Number(top) !== Number(mine) : blank(top) && k in sc) ops.push({ op: 'set', segs: [k], value: mine });
  }
  if (gs) for (const [k, v] of Object.entries(patch)) ops.push({ op: 'set', segs: ['gameSettings', k], value: v });
  else if ('startYear' in patch) ops.push({ op: 'set', segs: ['gameSettings'], value: patch });
  return ops;
}
// 所属势力只写了名的人物：名在势力表里认得的，补上编号
function factionIdFix(sc) {
  const byName = new Map();
  for (const f of arr(sc.factions)) if (isPlain(f) && f.name && f.id) byName.set(f.name, f.id);
  const ops = [];
  arr(sc.characters).forEach((c, i) => { if (isPlain(c) && c.faction && byName.has(c.faction) && blank(c.factionId)) ops.push({ op: 'set', segs: ['characters', i, 'factionId'], value: byName.get(c.faction) }); });
  return ops;
}

// ---------- 读 ----------
// lines：内核回的那几行；level：block 挡开局、warn 建议。回一列 { key, level, chapter, text, names, cut, at, ask, fix }，照头一回提到的先后
export function readIssues(sc, lines, level = 'warn') {
  const found = new Map();
  let trees = null, ids = null;
  const division = (treeKey, name) => {
    if (!trees) trees = new Map(adminTrees(sc).map((t) => [t.key, Object.assign(t, { flat: null })]));
    const t = trees.get(treeKey);
    if (!t) return { owner: '', at: ['adminHierarchy'] };
    if (!t.flat) t.flat = flattenTree(t.nodes);
    const hit = t.flat.find((x) => isPlain(x.node) && str(x.node.name || x.node.id) === name);
    return { owner: t.factionName, at: hit ? hit.path.split('.').map((s) => (/^\d+$/.test(s) ? Number(s) : s)) : ['adminHierarchy', treeKey] };
  };
  for (const line of new Set(arr(lines).map(String))) {   // 同一句话两处检查都报的，只算一回
    const m0 = /^\s*\[([a-z][a-z0-9-]*)\]\s*/i.exec(line);
    const said = m0 ? line.slice(m0[0].length) : line;
    const has = { division, group: '「' + ((m0 && GROUP_CN[m0[1]]) || '别的') + '」' };
    let kind = null, m = null;
    for (const k of KINDS) { m = k.re.exec(said); if (m) { kind = k; break; } }
    if (!kind) {
      const text = readable(line, ids || (ids = idNames(sc)));
      if (!found.has(text)) found.set(text, { kind: { key: 'other', chapter: 'glance', text: () => text, ask: () => '体检说：' + text + '。查明是哪里的毛病，修好它。' }, n: 0, names: [], cut: false, owners: new Set(), more: null, at: null });
      found.get(text).n++;
      continue;
    }
    const r = kind.read ? kind.read(m, sc || {}, has) : {};
    let g = found.get(kind.key);
    if (!g) found.set(kind.key, g = { kind, n: 0, names: [], cut: false, owners: new Set(), more: null, at: null });
    g.n += r.n == null ? 1 : r.n;
    for (const x of r.names || (r.name ? [r.name] : [])) {
      const i = g.names.findIndex((y) => y === x || y.startsWith(x + '（'));
      if (i < 0) g.names.push(r.note ? x + '（' + r.note + '）' : x);
    }
    if (r.cut || (r.names && r.n > r.names.length)) g.cut = true;
    if (r.owner) g.owners.add(r.owner);
    if (r.more && !g.more) g.more = r.more;
    if (r.at && !g.at) g.at = r.at;
  }
  return [...found.values()].map((g) => {
    const { kind } = g;
    const ops = kind.fix ? kind.fix(sc || {}) : [];
    return { key: kind.key, level, chapter: kind.chapter, text: kind.text(g, sc || {}), names: g.names, cut: g.cut, at: g.at, ask: kind.ask ? kind.ask(g) : '',
      fix: ops.length ? { label: kind.fixLabel ? kind.fixLabel(g) : '补上', ops } : null };
  });
}

// 一句话说全：毛病，连同头几个是谁
export const issueLine = (it, room = 5) => it.text + (it.names.length ? '：' + some(it, room) : '');
