// 剧本工坊 · 请国师的话：章里的起手建议、页首的「讲讲这一页」、条目头的「请国师」、长文旁的「拟 / 润色 / 续写」。
// 这里只拟话、不动稿子：话交国师席，国师在草稿上动手，改动照常成折子给人取舍。
// 要改的那一条 / 那一段由席上「圈定」随话带去（pin：路径），话里再点一遍名，免得国师认错。
// 起手建议照稿子说话：缺的劝补（几位没写小传、几支兵马的统领认不出），齐全的劝核（开局那年在不在世、官职对不对）。
import { pathLabel, chapterOf } from './catalog.js';
import { linkOf, linkAt, rosterOf } from './links.js';
import { get } from './path.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const arr = (v) => (Array.isArray(v) ? v : []);
const at = (sc, segs) => { try { return get(sc, segs); } catch (_err) { return undefined; } };

// 成段的文字（传记、描述、开场……）：旁边给「拟 / 润色 / 续写」。条文、提示词、触发条件、公式、图形路径不算；
// openingText 是 opening 的镜像（开场文本镜像），只认 opening
export const PROSE_KEYS = new Set(['bio', 'desc', 'description', 'background', 'overview', 'opening', 'openingHook', 'appearance', 'innerThought', 'secret',
  'personalGoal', 'speechStyle', 'diction', 'persona', 'aiPersonaText', 'history', 'strategy', 'longTermStrategy', 'aiStrategy', 'ideology', 'narrative',
  'narrativeContext', 'content', 'text', 'context', 'historicalContext', 'historicalNote', 'historicalFallNote', 'stateDescription', 'economyDescription',
  'attitudeDetail', 'valueSystem', 'currentAgenda', 'duties', 'summary', 'detail', 'mainstream']);
const isProse = (segs, value) => {
  const key = Array.isArray(segs) && segs.length ? segs[segs.length - 1] : null;
  return typeof key === 'string' && PROSE_KEYS.has(key) && (value == null || typeof value === 'string');
};

// 史实说得上话的几张表：「核史实」只在这些条目上给（变量、规则、特质定义之类不给）
const HISTORIC = new Set(['characters', 'factions', 'parties', 'classes', 'families', 'events', 'rigidHistoryEvents', 'cities', 'items', 'externalForces',
  'relations', 'factionRelations', 'adminHierarchy', 'military', 'officeTree', 'culturalWorks']);

const KEEP = '事实、人名、年月一概不改，篇幅大致不变';
const UNSURE = '拿不准的标待核';

// 开场白：以主角的处境起笔（总览、卷首都用这一句）
export function openingBrief(sc) {
  const pi = isPlain(sc && sc.playerInfo) ? sc.playerInfo : {}, now = str(sc && sc.opening);
  return '替这一卷拟开场白（写进 opening）：' + (now ? '眼下只写了「' + now + '」，意思要留住。' : '') + '以' + (str(pi.characterName) ? '「' + str(pi.characterName) + '」' : '主角') + '的处境起笔，交代开局时的局势与眼前最急的几件事，'
    + '三五百字，文白相间，不剧透开局之后的史事。拿不准的史实宁可写虚，不要编造。';
}

// ---------- 一段长文 ----------
// 空着：请国师拟；有字：润色、续写。each：{ id, label, text, pin }
export function proseAsks(sc, segs, value) {
  if (!isProse(segs, value)) return [];
  const where = pathLabel(sc, segs);
  const pin = segs.slice();
  if (!str(value)) {
    if (segs.length === 1 && segs[0] === 'opening') return [{ id: 'draft', label: '请国师拟', text: openingBrief(sc), pin }];
    return [{ id: 'draft', label: '请国师拟', pin,
      text: '替圈定的这一处拟一段（' + where + '）：照这一条已写的内容、本卷的时代与设定来写，口吻贴合时代，不与本卷别处矛盾；' + UNSURE + '，宁可写虚，不要编造。' }];
  }
  return [
    { id: 'polish', label: '润色', pin, text: '润色圈定的这一段（' + where + '）：文从字顺、贴合时代口吻；' + KEEP + '。' },
    { id: 'extend', label: '续写', pin, text: '接着圈定的这一段（' + where + '）往下续写一段：承接原文的事与口吻，不重复已写的，不与本卷别处矛盾；原文一字不动，新写的接在末尾。' }
  ];
}

// ---------- 一张立绘 ----------
// 空着：画一张；有了：重画
export function portraitAsks(sc, segs, value) {
  const who = at(sc, segs.slice(0, 2)), where = pathLabel(sc, segs), pin = segs.slice();
  if (!isPlain(who) || !str(who.name)) return [];
  const how = '照此人的小传、年岁、官职与当时的衣冠来画，竖幅半身，脸在画面上半', has = !!str(value);
  const pick = { id: 'pick', label: '画三张挑', hint: '神态、构图各不同', pin, text: '给圈定的这一位画三张立绘摆给我挑（' + where + '）：三张的神态、构图各不相同；' + how + '。先不写进稿子。' };
  if (!has) return [{ id: 'draft', label: '请国师画', hint: '照此人的小传、年岁、官职与衣冠', pin, text: '给圈定的这一位画一张立绘（' + where + '）：' + how + '；画好放进这一格。' }, pick];
  return [{ id: 'redraw', label: '请国师重画', hint: '另起一张，看过再换', pin, text: '给圈定的这一位重画一张立绘（' + where + '）：' + how + '；画好放进这一格。' }, pick,
    { id: 'change', label: '照这张改……', hint: '写明改哪里，别处照旧', open: true, pin, text: '照圈定的这一位现在这张立绘改一张（' + where + '），脸和画法不动，只改：' }];
}

// ---------- 一项（页脚的说明栏） ----------
// 讲讲这一项：只讲不改；空着的另给「替我填」
export function fieldAsks(sc, segs, value) {
  if (!segs.length) return [];
  const where = pathLabel(sc, segs);
  const pin = segs.slice();
  const out = [{ id: 'tell', label: '讲讲这一项', pin,
    text: '讲讲圈定的这一项（' + where + '）：它在本卷里管什么、推演怎么用它、眼下这样写合不合适，拿本卷里的人和事举例。只讲，不改稿。' }];
  const empty = blank(value) || (typeof value === 'object' && !Object.keys(value).length);
  if (empty) {
    out.push({ id: 'fill', label: '替我填', pin,
      text: '替圈定的这一项拟一个合适的（' + where + '）：照这一条已写的内容、同列别的条目的写法、本卷的时代与设定来，只动这一项。' + UNSURE + '，宁可写虚，不要编造。' });
  }
  return out;
}

// ---------- 一页 ----------
// 讲讲这一页：只讲不改。要目、尚缺两页没有单独的一键可圈，话里把各样点出来
export function pageAsk(sc, ch, page) {
  const at = ch.short === page.title ? '「' + page.title + '」' : '「' + ch.short + ' · ' + page.title + '」';
  const names = (page.keys || []).map((k) => pathLabel(sc, [k]).split(' · ').pop());
  if (page.id === '#missing') {
    return { label: '讲讲缺的', text: '这一卷的' + at + '还缺这几样：' + names.join('、') + '。逐样说说：不补会怎样、值不值得补、补的话写什么合适。只讲，不改稿。' };
  }
  return { label: '讲讲这一页', pin: page.keys ? undefined : [page.id],
    text: '讲讲' + at + '这一页' + (names.length ? '（' + names.slice(0, 12).join('、') + (names.length > 12 ? '……' : '') + '）' : '') + '：各项管什么、彼此怎么牵连、推演怎么用它，眼下写得合不合适，拿本卷里的人和事举例。只讲，不改稿。' };
}

// ---------- 一整条 ----------
// 补全此条（都给）；核史实（史实说得上话的表）；润色文字（这一条里有成段的字才给）。hint：单子上的一句小字
export function entryAsks(sc, segs) {
  const item = at(sc, segs);
  if (!isPlain(item) || !segs.length) return [];
  const where = pathLabel(sc, segs);
  const pin = segs.slice();
  const out = [{ id: 'fill', label: '补全此条', hint: '空着、缺的字段补上，已写的不动', pin,
    text: '补全圈定的这一条（' + where + '）：对照同列写得较全的几条，把空着、缺的字段补上，按史实与本卷设定写，口吻贴合时代；已写的不动。' + UNSURE + '。' }];
  if (HISTORIC.has(segs[0])) {
    out.push({ id: 'verify', label: '核史实', hint: '对着史书查：写错的改，存疑的标', pin,
      text: '核对圈定的这一条（' + where + '）的史实：逐项看人名、年月、官职、地名、事迹与史书是否相符。写错的改正，存疑的标待核；收尾时逐条说明改了什么、依据何在。' });
  }
  const prose = Object.keys(item).filter((k) => PROSE_KEYS.has(k) && str(item[k]));
  if (prose.length) {
    const names = prose.slice(0, 6).map((k) => pathLabel(sc, segs.concat(k)).split(' · ').pop()).join('、');
    out.push({ id: 'polish', label: '润色文字', hint: names + (prose.length > 6 ? '等' : '') + '；不改事实', pin,
      text: '润色圈定的这一条（' + where + '）里成段的文字（' + names + (prose.length > 6 ? '等' : '') + '）：文从字顺、贴合时代口吻；' + KEEP + '。' });
  }
  return out;
}

// ---------- 舆图上的一处 ----------
// at：world 整幅图、realm 一方、slice 一道、cell 一处州县（别的不给话）；name：它叫什么；admin：这一处在行政区划里的那一条（路径）。
// 归属、名称、隶属、地形请国师经舆图引擎改（改了归属，户口、税赋一并过去），不在原始数据里一格格改
export function mapAsks(sc, at, segs, name, admin = null) {
  const pin = segs.slice(), it = '舆图上的「' + name + '」', BY = '要改的经舆图成批改，逐处说明依据，' + UNSURE + '。';
  const tell = (label, text) => ({ id: 'tell', label, hint: '只讲，不改稿', pin, text: text + '只讲，不改稿。' });
  const check = (label, hint, text) => ({ id: 'check', label, hint, pin, text: text + BY });
  if (at === 'world') {
    const from = str((sc.map || sc.mapData || {}).ground), free = sc.worldKind === 'fictional';   // 照哪一卷的旧地铺出来的（铺图、照旧图起）
    return [from ? { id: 'names', label: free ? '照本卷改地名' : '照年代改地名', hint: '底图出自《' + from.split('——')[0] + '》', pin,
      text: '这幅舆图是照《' + from + '》的旧地铺的，州县、省道的名字有沿用它的。' + (free ? '照本卷的设定逐处核对：不合的，改成本卷自拟的叫法；' : '照开局那年逐处核对：不合年代的，改成当时的名字；')
        + '本来就合的不动。只改名字，归属、边界、口数都不动。经舆图成批改，' + UNSURE + '。' } : null,
      check('核各方疆界', '开局那年归谁管，错的改', '核对舆图上各方的疆界在开局那年对不对：先看各方接壤处的州县，再看飞地与孤悬的几处，归属、隶属的省道、名称不合的挑出来。'),
      tell('讲讲天下形势', '拿这幅舆图讲讲开局时的天下形势：各方据着哪里、彼此怎么接壤、要害在哪几处、哪一面先吃紧，推演时会怎么用到。')].filter(Boolean);
  }
  if (at === 'realm') {
    return [check('核疆界', '哪几处不该归它，哪几处漏了', '核对' + it + '这一方在开局那年的疆界：哪几处州县不该归它、哪几处该归它而没归，各道所辖对不对。'),
      tell('讲讲形势', '讲讲' + it + '这一方的形势：四邻是谁、要害在哪几处、哪一面吃紧、钱粮从哪里来，推演时会怎么用到。')];
  }
  if (at === 'slice') {
    return [check('核这一道', '名称与所辖州县', '核对' + it + '这一道在开局那年的名称与所辖州县：名称不对的改名，不该隶属它的改隶别的道。'),
      tell('讲讲形势', '讲讲' + it + '这一道的形势：治所在哪里、扼着哪几条路、与谁接壤，推演时会怎么用到。')];
  }
  if (at !== 'cell') return [];
  const fill = admin ? entryAsks(sc, admin).find((a) => a.id === 'fill') : null;
  return [check('核这一处', '名称、归属、隶属、地形', '核对' + it + '这一处州县在开局那年的名称、归属、隶属的省道与地形。'),
    fill ? Object.assign(fill, { label: '补它的区划', hint: '户口、赋税、职官空着的补上' }) : null,
    tell('讲讲这一处', '讲讲' + it + '这一处：开局那年是什么样子、归谁管、为什么要紧，推演时会怎么用到。')].filter(Boolean);
}

// 一处州县也没有的卷，请国师铺一整幅：照这一卷的势力、区划说清楚要什么。hint：钮旁边那句
export function layAsk(sc) {
  const facs = arr(sc.factions).filter((f) => isPlain(f) && str(f.name)).length, free = sc.worldKind === 'fictional';
  return { label: '铺一幅舆图', hint: (free ? '借一片真山川，' : '照开局那年的疆域，') + '开一份州县名单，铺成整幅图。铺好先给你看，落不落由你。',
    text: '给本卷铺一幅舆图：' + (facs > 1 ? '' : facs ? '先补足开局时并立的几方势力，再' : '先立起开局时的各方势力，再')
      + (free ? '借一片山川形势相近的真地，把各方的州县开成一份名单，一次铺成整幅图。地名照本卷自拟；' : '照开局那年的疆域，把各方的州县开成一份名单，一次铺成整幅图。每处写当时的名字与经纬；')
      + '七八十到一百来处，都会、边镇、要冲不漏，各隶在当时的道、州、郡之下。势力名录里的各方都要有地，本来没有地的说明缘故。'
      + (isEmpty(sc.adminHierarchy) ? '' : '区划里已写着的州县照用原名，官长、户口不动。') + UNSURE + '。' };
}

// ---------- 一列还空着 ----------
// 这一章起手就劝添的那一列（人物、势力、事件……）用那一句话；别的照时代起个头
export function emptyAsk(sc, segs, noun) {
  const known = segs.length === 1 && chapterAsks(sc, chapterOf(segs[0])).find((a) => a.found && a.at && a.at.length === 1 && a.at[0] === segs[0]);
  if (known) return { label: '请国师' + known.label, text: known.text };
  return { label: '请国师拟几条', pin: segs.slice(),
    text: '给圈定的这一列（' + pathLabel(sc, segs) + '）起个头：照本卷的时代、人物与开局形势拟几条' + noun + '，先挑最要紧的，字段写全，人名、势力取名录里已有的。' + UNSURE + '，宁可写虚，不要编造。' };
}

// ---------- 落了笔之后 ----------
// 接着做什么（至多三样）：新添的条目核一核史实（史实卷里、国师这一轮没核过的），再是动过的几章里还缺着的。
// landed：[{ op: 'add' | 'chg' | 'rm', segs }]，在现稿里的位置；checked：国师这一轮已经核过史实
export function nextAsks(sc, landed, { historical = true, checked = false } = {}) {
  const out = [], fresh = landed.filter((x) => x.op === 'add' && x.segs && HISTORIC.has(x.segs[0]));
  if (historical && !checked && fresh.length) {
    const names = fresh.slice(0, 8).map((x) => pathLabel(sc, x.segs));
    out.push({ id: 'verify', label: '核一核新添的' + (fresh.length > 1 ? ' ' + fresh.length + ' 条' : '这一条'), pin: fresh.length === 1 ? fresh[0].segs : undefined,
      text: '核对刚添的' + (fresh.length > 1 ? '这 ' + fresh.length + ' 条' : '这一条') + '（' + names.join('、') + (fresh.length > names.length ? '……' : '') + '）的史实：逐项看人名、年月、官职、地名、事迹与史书是否相符。写错的改正，存疑的标待核；收尾时逐条说明改了什么、依据何在。' });
  }
  for (const id of new Set(landed.map((x) => x.segs && chapterOf(x.segs[0])).filter(Boolean))) for (const a of chapterAsks(sc, id)) if (a.found) out.push(a);
  return out.slice(0, 3);
}

// ---------- 起手建议：随章换 ----------
// each：{ label, text, pin? }；kind: 'explain' 的那一条不拟话，直接请国师讲解（只读）。
// 查出了缺漏才有的那几条（不是例行的「核一核」）另带 found：查出了什么（一句话）、names：头几个是谁、at：头一处在卷里哪儿、go：自己动手的钮叫什么（缺省「去看」）、
// key：是哪一种毛病（与体检说的是同一回事的，用体检的名目，见 checkup.js）——总览的单子照这几样列
const EXPLAIN = Object.freeze({ kind: 'explain', label: '讲讲这一卷', tip: '只读：请国师把这一卷讲一遍——玩家处境、核心矛盾、关键人物、上手建议' });
const GAPS = Object.freeze({ label: '看看还缺什么', text: '看看这一卷离「能开局、好玩」还差什么：先查运行所需的缺口，再挑最要紧的几处补上。' });

// 一张表里哪几条的某格认不出（关联选择那一套认法，只数运行时凭它去找的几处）→ 下标
function flaggedIn(sc, listSegs, key) {
  const list = at(sc, listSegs);
  if (!Array.isArray(list)) return [];
  const lk = linkOf(listSegs.concat(0, key));
  if (!lk || lk.multi || !lk.strict) return [];
  const roster = rosterOf(sc, lk.kind);
  return list.flatMap((it, i) => {
    if (!isPlain(it) || !str(it[key])) return [];
    const r = linkAt(sc, listSegs.concat(i, key), roster);
    return r && r.word ? [i] : [];
  });
}
// 查出来的一样：一句话、头几个是谁、头一处在哪儿
const SHOWN = 6;
const foundIn = (sc, listSegs, idxs, found, key) => ({ key, found, at: listSegs.concat(idxs[0]), more: idxs.length > SHOWN,
  names: idxs.slice(0, SHOWN).map((i) => str((at(sc, listSegs)[i] || {}).name) || '（未名）') });
// 官职树上的职位：几个、哪几个的任职者认不出
export function officeFacts(sc) {
  const roster = rosterOf(sc, 'person');
  const f = { positions: 0, flagged: [] };
  const walk = (tree, segs, depth) => {
    if (depth > 12) return;
    arr(tree).forEach((d, i) => {
      if (!isPlain(d)) return;
      arr(d.positions).forEach((p, j) => {
        if (!isPlain(p)) return;
        f.positions++;
        if (!str(p.holder)) return;
        const r = linkAt(sc, segs.concat(i, 'positions', j, 'holder'), roster);
        if (r && r.word) f.flagged.push({ segs: segs.concat(i, 'positions', j), name: str(p.holder) });
      });
      walk(d.subs, segs.concat(i, 'subs'), depth + 1);
    });
  };
  walk(sc.officeTree, ['officeTree'], 0);
  return f;
}
export const countEvents = (v) => (Array.isArray(v) ? v.length : isPlain(v) ? Object.values(v).reduce((n, b) => n + arr(b).length, 0) : 0);
const blank = (v) => v == null || (typeof v === 'string' && !v.trim());   // 文字格空着（写成了别的样子的不算空）
const isEmpty = (v) => v == null || (typeof v === 'string' ? !v.trim() : Array.isArray(v) ? !v.length : isPlain(v) ? !Object.keys(v).length : false);

export function chapterAsks(sc, chapterId) {
  if (!isPlain(sc)) return [];
  const out = [];
  const chars = arr(sc.characters).filter(isPlain);
  switch (chapterId) {
    case 'glance':
      out.push(EXPLAIN, GAPS);
      break;
    case 'scenarioOpening': {
      const op = proseAsks(sc, ['opening'], sc.opening)[0];   // 有字是润色，空着是拟
      if (op) out.push({ label: op.id === 'draft' ? '拟开场白' : '润色开场白', ...(op.id === 'draft' ? { key: 'opening', found: '还没写开场白', at: ['opening'], go: '去写' } : null), text: op.text, pin: ['opening'] });
      if (blank(sc.background)) out.push({ label: '补时代背景', key: 'background', found: '还没写时代背景', at: ['background'], go: '去写', text: proseAsks(sc, ['background'], '')[0].text, pin: ['background'] });
      if (blank(sc.overview)) out.push({ label: '补剧本概述', key: 'overview', found: '还没写剧本概述', at: ['overview'], go: '去写', text: proseAsks(sc, ['overview'], '')[0].text, pin: ['overview'] });
      break;
    }
    case 'peopleLineages': {
      const bare = arr(sc.characters).flatMap((c, i) => (isPlain(c) && str(c.bio).length < 20 ? [i] : []));
      const thin = bare.length;
      if (thin) out.push({ label: '给 ' + thin + ' 位补小传', ...foundIn(sc, ['characters'], bare, thin + ' 位人物的小传空着，或不足二十字', 'bio'), text: '给小传空着或不足二十字的人物补小传（共 ' + thin + ' 位' + (thin > 10 ? '，这一轮先补最要紧的十位' : '') + '）：按史实写生平、性格与开局时的处境，口吻贴合时代；' + UNSURE + '。' });
      const lost = flaggedIn(sc, ['characters'], 'faction');
      const bad = lost.length;
      if (bad) out.push({ label: '理清 ' + bad + ' 处所属', ...foundIn(sc, ['characters'], lost, bad + ' 位人物的所属势力认不出', 'person-faction'), text: '人物里有 ' + bad + ' 位的所属势力认不出（势力名录里没有这一方，或名与编号不合）：逐一查明，写错的改成势力名录里那一方（名连编号），确是另一方的先在势力里补上。' });
      if (chars.length < 12) out.push({ label: '添几位要角', key: 'few-characters', found: chars.length ? '名录里只有 ' + chars.length + ' 位人物' : '还没有人物', at: ['characters'], go: '去添', text: '照本卷的时代与开局形势，添几位当时举足轻重、名录里还没有的人物：先列名单与理由，再逐个写全（所属势力、官职、小传），所属势力从势力名录里取。' });
      else out.push({ label: '核生死与官职', text: '核对人物在开局那年是否在世、官职对不对得上（先看主角身边与各方首领），不合的改正，存疑的标待核；收尾时说明依据。' });
      // 没有立绘的，游戏里只写名字头一个字：不算缺，提一句。一轮四张以内不必先问
      const plain = chars.filter((c) => blank(c.portrait)).length;
      if (plain) out.push({ label: '给 ' + plain + ' 位补立绘', text: '给还没有立绘的人物补画立绘（共 ' + plain + ' 位' + (plain > 4 ? '，这一轮先画最要紧的四位：主角、各方首领、要紧的大臣' : '') + '）：各照其人的小传、年岁、官职与当时的衣冠，竖幅半身，脸在画面上半；几张的笔法、底色、取景一致，像出自一人之手。画好放进各人的立绘。' });
      break;
    }
    case 'factionsSociety': {
      const facs = arr(sc.factions).filter(isPlain);
      // 开局契约先认 headOfStateIds、leaderCharacterId，写了这两样的不算缺；诸部、诸城一类本就没有一个首领，话里交代留空
      const own = (f, k) => Object.prototype.hasOwnProperty.call(f, k);
      const headless = arr(sc.factions).flatMap((f, i) => (isPlain(f) && !own(f, 'headOfStateIds') && !own(f, 'leaderCharacterId') && !str(f.leader) ? [i] : [])).concat(flaggedIn(sc, ['factions'], 'leader'));
      const noLead = headless.length;
      if (facs.length < 2) out.push({ label: facs.length ? '再立几方势力' : '立几方势力', key: 'few-factions', found: facs.length ? '只有一方势力' : '还没有势力', at: ['factions'], go: '去添', text: '照本卷的时代与开局形势，' + (facs.length ? '在已有的「' + str(facs[0].name) + '」之外，' : '') + '立起当时举足轻重的几方势力：每方写名、类型、首领（从人物名录里取，名录没有的先补人物）、都城与简述。' });
      if (noLead) out.push({ label: '核 ' + noLead + ' 方首领', ...foundIn(sc, ['factions'], headless, noLead + ' 方势力的首领空着或认不出', 'faction-leader'), text: '有 ' + noLead + ' 方势力的首领空着或认不出：逐一查明——史有其人的补上（从人物名录里取，名录没有的先补人物）；本就没有一个首领的（诸部、诸城之类的联合），留空不补，收尾时说明哪几方留空、为何。' });
      if (facs.length > 1) out.push({ label: '理一理势力关系', text: '检查势力之间的关系与人物所属是否一致，补上缺的势力关系。' });
      break;
    }
    case 'courtInstitutions': {
      const f = officeFacts(sc);
      if (!f.positions) out.push({ label: '拟一套官制', key: 'no-offices', found: '官职树还空着', at: ['officeTree'], go: '去添', text: '照本卷的时代与开局年份，拟一套官职树：中枢、地方、军职各列主要官署与职位，写明职掌；任职者从人物名录里取，名录没有的先空着。' });
      else {
        const lost = f.flagged.length;
        if (lost) out.push({ label: '理清 ' + lost + ' 处任职者', key: 'holder', found: lost + ' 个职位的任职者认不出', at: f.flagged[0].segs, names: f.flagged.slice(0, SHOWN).map((x) => x.name), more: lost > SHOWN, text: '官职树上有 ' + lost + ' 个职位的任职者认不出（名录里没有这人，或编号不合）：逐一查明，改成人物名录里那人（名连编号），确有其人而名录没有的先补人物。' });
        out.push({ label: '核任职者', text: '核对官职树上开局那年各职位的任职者（先看中枢要职）：任职者不合史实的改正，史有其人而空着的补上，' + UNSURE + '；收尾时说明依据。' });
      }
      break;
    }
    case 'adminMap': {
      // 一处州县也没有：铺一幅图，区划随图立起；图有了、区划还空着的才单拟区划
      const bare = !['map', 'mapData'].some((k) => isPlain(sc[k]) && arr(sc[k].regions).length);
      if (bare) { const ask = layAsk(sc); out.push({ label: ask.label, key: 'no-map', found: '还没有舆图' + (isEmpty(sc.adminHierarchy) ? '，也没有行政区划' : ''), at: ['map'], go: '去铺', text: ask.text }); }
      if (isEmpty(sc.adminHierarchy)) { if (!bare) out.push({ label: '拟行政区划', key: 'no-divisions', found: '还没有行政区划', at: ['adminHierarchy'], go: '去添', text: '照本卷的疆域与开局年份，拟一份行政区划：按势力分树，各级区划写名与治所，归属与开局形势相合。' }); }
      else out.push({ label: '核区划归属', text: '核对行政区划在开局那年各归哪一方、名与治所对不对，不合的改正并说明依据，' + UNSURE + '。' });
      break;
    }
    case 'economyPopulation':
      if (['economyConfig', 'fiscalConfig', 'guoku', 'populationConfig'].every((k) => isEmpty(sc[k]))) {
        out.push({ label: '定钱粮大数', key: 'no-money', found: '国库、岁入、户口的大数都还没定', at: ['guoku'], go: '去定', text: '照开局那年的史料，定下国库钱粮、岁入岁出、户口这几项大数，写进钱粮这一章对应的几处；拿不准的取保守之数，标待核。' });
      } else out.push({ label: '核钱粮大数', text: '核对钱粮这一章的几项大数（国库钱粮、岁入岁出、户口），与开局那年的史料对一对，明显不合的改正并说明依据，' + UNSURE + '。' });
      break;
    case 'militaryFrontier': {
      const troops = arr(at(sc, ['military', 'initialTroops']));
      const lost = flaggedIn(sc, ['military', 'initialTroops'], 'commander');
      const bad = lost.length;
      if (bad) out.push({ label: '认清 ' + bad + ' 支的统领', ...foundIn(sc, ['military', 'initialTroops'], lost, bad + ' 支兵马的统领认不出', 'troop-commander'), text: '兵马里有 ' + bad + ' 支的统领认不出（写成了注，或名录里没有这个人）：能落到一个人的，改写成人物名录里那人的名（名录没有就先补人物）；本就不归一人统领的，统领留空，注挪进该支的说明。' });
      if (!troops.length) out.push({ label: '拟开局兵马', key: 'no-troops', found: '还没有兵马', at: ['military'], go: '去添', text: '照开局那年的形势，拟各方的主要兵马：每支写所属、驻地、兵种与人数、统领（从人物名录里取）。' });
      else out.push({ label: '核兵数与驻地', text: '核对各支兵马开局那年的驻地与人数（先看各方主力），明显不合的改正并说明依据，' + UNSURE + '。' });
      break;
    }
    case 'eventsChronicle':
      if (countEvents(sc.events) < 5) out.push({ label: '添开局事件', key: 'few-events', found: countEvents(sc.events) ? '只有 ' + countEvents(sc.events) + ' 件事件' : '还没有事件', at: ['events'], go: '去添', text: '照开局那年的形势，拟三到五个开局后一两年内可能发生的事件（史实或剧情），写明触发时机、条件与选项，牵涉的人与势力从名录里取。' });
      else out.push({ label: '核事件时序', text: '核对史实事件的年月与先后，与开局年份对一对，不合的改正，' + UNSURE + '。' });
      break;
    default:
      break;
  }
  if (out.length < 2 && chapterId !== 'glance') out.push(GAPS);
  return out.filter(Boolean).slice(0, 3);
}
