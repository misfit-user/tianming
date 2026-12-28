// 剧本工坊 · 会审（纯逻辑）：折子上取着的几件编成一张单子，交给史官、谏官各从头看一遍；他们批的凭编号认回是哪几件；
// 勾上的合成一句交代，国师照着再改。怎么请、怎么画在 agent/jury.js、agent/dock.js。
import { clipText } from './folio.js';
import { isPicture, pictureWords } from './pictures.js';
import { cnInt } from './idea.js';
import { whysOn } from './why.js';

const ROOM = 14000;      // 单子写到这么多字为止，再往后的只列名目
const MOST = 200;        // 至多列这么多件
const WAS = 120, NOW = 480, WHOLE = 900;   // 改前、改后、整条新添的，各留多少字
const NAMES = 40;        // 一捆里点这么多个名

const flat = (v) => Array.isArray(v) && v.every((x) => x == null || typeof x !== 'object');
const plain = (v) => (isPicture(v) ? pictureWords(v) : String(v));
// 整条的：图不展开，空着的、程序自记的不列
const lean = (k, v) => (isPicture(v) ? pictureWords(v) : v == null || v === '' || k[0] === '_' || (typeof v === 'object' && !Object.keys(v).length) ? undefined : v);
function show(v, max) {
  const s = v == null || v === '' ? '（空）' : flat(v) ? v.map(plain).join('、') || '（空）' : typeof v === 'object' ? JSON.stringify(v, lean) : plain(v);
  const { text, cut } = clipText(s.replace(/\s+/g, ' '), max);
  return text + (cut ? '……' : '');
}

// 一处：哪一样，从什么改到什么。label 空着，只说改法
function changeOf(r, label = r.label) {
  const say = (s) => (label ? label + (s ? '：' + s : '') : s);
  if (r.note) return say(r.note);
  if (r.list) return say([r.after && '添 ' + show(r.after, NOW), r.before && '去 ' + show(r.before, WAS)].filter(Boolean).join('，'));
  if (r.type === 'removed') return say('去掉（原为 ' + show(r.before, WAS) + '）');
  if (r.type === 'added') return say('添上 ' + show(r.after, NOW));
  return say(r.before === undefined && r.after === undefined ? '' : show(r.before, WAS) + ' → ' + show(r.after, NOW));
}
const COUNT = (u, n) => n + (u.noun === '人物' ? ' 人' : u.atlas || u.noun === '区划' ? ' 处' : ' 条');
const nameIn = (g) => (g.entity ? (g.atlas ? '舆图' : g.noun) + '「' + g.name + '」' + (g.of ? '（' + g.of + '）' : '') : g.title);

// 国师说的缘由；据的是案头哪一份的，写明在哪儿，看的人自己翻得到
const sourceOf = ({ name, spans, path, query }) => name + (spans ? '，' + spans.map(([a, z]) => 'offset ' + a + ' 起 ' + (z - a) + ' 字').join('、') : path ? '，' + path : query ? '，找「' + query + '」' : '');
const SOURCE = '（出处在案头：';
const reasonOf = (w) => show(w.text, 240) + (w.cites.length ? SOURCE + w.cites.map((c) => sourceOf(c.spot)).join('；') + '）' : '');

// 一件怎么写。at(记着的一处) → 它在审的那一卷里的路径（省得再去找），不在的空着
function lineOf(u, rows, at) {
  if (u.kind === 'bundle') {
    const same = u.how === 'same' || u.how === 'list', head = u.how === 'to' ? '一律改为 ' + show(u.after, NOW) : u.how === 'by' ? '一律 ' + (u.by > 0 ? '+' : '−') + Math.abs(u.by) : u.how === 'drop' ? '都去掉' : same ? changeOf(rows[0].row, '') : '各改各的';
    const each = ({ g, row }) => g.name + (same ? '' : u.how === 'to' || u.how === 'drop' ? '（原 ' + show(row.before, 24) + '）' : ' ' + show(row.before, 24) + ' → ' + show(row.after, 24));
    return (u.atlas ? '舆图 ' : u.noun ? u.noun + ' ' : '') + u.label + ' ' + head + '，' + COUNT(u, rows.length) + '：' + rows.slice(0, NAMES).map(each).join('、') + (rows.length > NAMES ? '……' : '');
  }
  const { g } = u, path = at(g.to), name = nameIn(g) + (path ? '（' + path + '）' : ''), { row } = rows[0];
  if (g.status === 'added') return '新增 ' + name + '：' + show(row.after, WHOLE);
  if (g.status === 'removed') return '删去 ' + name + '，原先是：' + show(row.before, WHOLE / 3);
  return name + (rows.length === 1 ? ' ' + changeOf(row) : rows.map((x) => '\n   ' + changeOf(x.row)).join(''));
}

// chapters：bundles.js 的 chaptersOf。o：{ take(第几处) 取着没有, at 见上, sign(第几处) → 它的记认, doubts(hunk) → 国师自己标了没把握的 [{ label, reason }] }
// → { text 交给两位官的单子, cited 里头写着出处没有, items: [{ name 叫什么, names 说起它时会提到的名字, line 单子上怎么写的, signs 哪几处的记认, paths, to 在稿上哪儿 }] }，items 次序同编号
export function changesOf(chapters, { take, at, sign, doubts = () => [] }) {
  const lines = [], items = [];
  const told = new Map();   // 说过的缘由 → 写在第几件上：再说到的，指过去就是
  let room = ROOM, more = 0;
  for (const u of chapters.flatMap((c) => c.units)) {
    const rows = u.rows.filter(({ row }) => row.idxs.some(take));
    if (!rows.length) continue;
    if (items.length === MOST) { more++; continue; }
    const g = u.kind === 'bundle' ? null : u.g, name = !g ? u.label + '（' + COUNT(u, rows.length) + '）' : g.entity ? g.name : g.title;
    const shaky = rows.flatMap(({ g: who, row }) => doubts(row.hunk).map((d) => '\n   国师自己标了待核：' + [g ? '' : who.name, d.label].filter(Boolean).join(' ') + (d.reason ? ' ' + d.reason : '')));
    const called = new Map(rows.map(({ g: who, row }) => [row, g ? row.label : who.name])), whys = whysOn([...called.keys()], (r) => called.get(r)).slice(0, 4), n = items.length + 1;
    const said = whys.length ? '\n   缘由：' + whys.map(({ w, whose }) => (whose ? whose + ' ' : '') + (told.has(w.text) ? '同第 ' + told.get(w.text) + ' 条' : reasonOf(w))).join('；') : '';
    const full = lineOf(u, rows, at) + said + shaky.slice(0, 6).join(''), fits = full.length <= room ? full : room > WHOLE ? full.slice(0, room) + '……（下略，自己查）' : (g ? nameIn(g) : name) + '（细处自己查）';
    const line = n + '. ' + fits;
    if (fits === full) for (const { w } of whys) if (!told.has(w.text)) told.set(w.text, n);
    room -= line.length;
    lines.push(line);
    const spots = rows.map(({ row }) => row.hunk.to);
    items.push({ name, names: g ? [name] : [u.label, ...rows.map((x) => x.g.name)], line, signs: rows.flatMap(({ row }) => row.idxs.map(sign)), paths: [g && g.to, ...spots].map(at).filter(Boolean), to: g && g.status === 'removed' ? null : (g && g.to) || spots[0] });
  }
  if (more) lines.push('另有 ' + more + ' 件没列，要看的自己查。');
  const text = lines.join('\n');
  return { text, cited: text.includes(SOURCE), items };
}

// 说的是第几件：打头的编号，几个都算；年份、名字里的数不算
const CN = '[一二三四五六七八九十百]{1,5}';   // 不带「第」的汉字数不算：一条鞭法、三处边镇，说的不是编号
const LEAD = new RegExp('^[\\s〔【［[（(#]*((?:第?\\d{1,3}|第' + CN + ')(?:\\s*[条处件]?\\s*[、,，和及]\\s*第?(?:\\d{1,3}|' + CN + '))*)(?=$|[\\s条处件〕】］\\]）)、,，。.：:·—-])');
function numbersIn(said, n) {
  const m = LEAD.exec(said);
  return m ? [...new Set(m[1].split(/[^\d一二三四五六七八九十百]+/).map((s) => (/\d/.test(s) ? Number(s) : cnInt(s))))].filter((i) => i >= 1 && i <= n) : [];
}
// 照它写的路径（pathOf(话) → 审的那一卷里的路径 | ''）、点的名字找 → { i 第几件, word 凭的哪几个字 } | null
function named(said, items, pathOf) {
  const path = pathOf(said), near = (p) => p === path || path.startsWith(p + '.') || p.startsWith(path + '.');
  const at = path ? items.findIndex((x) => x.paths.some(near)) : -1;
  if (at >= 0) return { i: at + 1, word: items[at].paths.find(near) };
  return items.flatMap((x, i) => x.names.map((word) => ({ i: i + 1, word }))).filter(({ word }) => word.length > 1 && said.includes(word)).sort((a, b) => b.word.length - a.word.length)[0] || null;
}
// 说的是哪几件：编号打头的照编号；可编号写串了也是常事——点的名是别件的，编号的那几件里压根没提到，就认名字
function which(said, items, pathOf) {
  const nums = numbersIn(said, items.length), by = named(said, items, pathOf);
  return nums.length && (!by || nums.some((i) => i === by.i || items[i - 1].line.includes(by.word))) ? nums : by ? [by.i] : [];
}
const RANK = { 高: 0, 中: 1, 低: 2 };
const text = (v) => (typeof v === 'string' ? v.trim() : '');
// 一位官交上来的（submitReview）→ 批语 [{ issue, suggestion, severity, dimension, where 说的是哪几件, signs, to, on 勾着没有, did 见 agent/jury.js }]，重的在前
export function notesOf(report, items, pathOf = () => '') {
  return ((report && Array.isArray(report.findings) && report.findings) || []).filter((f) => f && (text(f.issue) || text(f.suggestion))).map((f) => {
    const said = text(f.location), on = which(said, items, pathOf).map((i) => items[i - 1]);
    return { issue: text(f.issue), suggestion: text(f.suggestion), severity: f.severity in RANK ? f.severity : '', dimension: text(f.dimension), where: on.length ? on[0].name + (on.length > 1 ? ' 等 ' + on.length + ' 件' : '') : said,
      signs: on.flatMap((x) => x.signs), to: on.length ? on[0].to : null, on: f.severity !== '低', did: '' };
  }).sort((a, b) => (RANK[a.severity] ?? 3) - (RANK[b.severity] ?? 3));
}

// 勾上的几条 → 交给国师的话。list：[{ who 谁批的, note }]
export const reviseText = (list) => '【会审·修订】' + [...new Set(list.map((x) => x.who))].join('、') + '看过你这一批改动，提了下面几条。逐条复核再修：有理的照改；你判断不该改的可以不动，收尾时说清缘由。没提到的改动不要动。\n'
  + list.map(({ who, note: n }, i) => (i + 1) + '. ' + who + (n.severity ? '〔' + n.severity + '〕' : '') + (n.where ? n.where + '：' : '') + [n.issue, n.suggestion].filter(Boolean).join('　改法：')).join('\n');
