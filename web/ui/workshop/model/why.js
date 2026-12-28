// 剧本工坊 · 缘由（纯逻辑）：国师动每一笔时说的为什么，记着写到了草稿的哪几处，折子上逐处写明。话里说了出自案头哪一份的，
// 认出是哪本书、哪一段，点了翻得过去；翻到那里，写进稿子的字句与书上相同的，一处处找出来。
import { diff, relocateAll } from './align.js';
import { labelChain } from './folio.js';
import { contextOf } from './catalog.js';
import { format, has, resolve } from './path.js';
import { plainly } from '../../core/hanzi.js';
import { cnInt } from './idea.js';
import { isPicture } from './pictures.js';
import { chapterEnd } from './tome.js';
import { titleOf, union } from './leaf.js';

const bare = (s) => plainly(String(s || '')).replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

// ---------- 记 ----------
const BIDDEN = /^(?:按照|依照|遵照|根据|按|依|照|据|应)?(?:用户|玩家|作者|你)(?!的?(?:设定|资料|附件|原文|笔记))[^，,；;。]*[，,；;。]?/;   // 「按你的要求」一类的开头
// idle：说了等于没说——只说照你的要求，或把交代过的话又说一遍
function sift(said, asked) {
  const whole = String(said || '').replace(/\s+/g, ' ').trim().replace(/[。；;，,\s]+$/, ''), rest = whole.replace(BIDDEN, '').trim(), idle = bare(asked).includes(bare(rest));
  return { text: idle ? whole : rest, idle };
}
const meets = (a, b) => a.slice(0, b.length).every((s, i) => String(s) === String(b[i]));   // 同一处，或一处在另一处里头
const ON_MAP = new Set(['editAtlas', 'layAtlas']);   // 舆图的几笔：缘由跟着引擎的那一批走（agent/mapwork.js）

// 国师这一轮每写成一步，把他说的为什么记在写到的那几处上 → (这一步 { name, input, result }, 写完以后的稿) → 新的单子
// list：先前几轮记下的；sc：开工时的稿；asked：作者这一回交代的话。稿都是定了版的（settle.js 的 snapshot）。
// 单子上一条：{ text, idle, at 写到了哪几处, gone 删去了哪几处（位置见 align.js 的 posOf）, spot 从案头哪一处搬来的（可缺） }
export function noteWhys(list, sc, asked = '') {
  const trail = [[sc, list]];   // 写过一步，记一回那时的稿与单子：退回去了，照那时的
  return ({ name, input, result }, now) => {
    const [prev, had] = trail[trail.length - 1];
    if (name === 'rollbackCheckpoint') { trail.length = trail.findLastIndex(([was]) => !diff(was, now).length) + 1; if (!trail.length) trail.push([now, []]); } else trail.push([now, ON_MAP.has(name) ? had : had.concat(told(name, input || {}, result || {}, prev, now))]);
    return trail[trail.length - 1][1];
  };
  function told(name, i, result, prev, now) {
    const seat = (path) => { const segs = resolve(now, path); return has(now, segs) ? segs : resolve(prev, path); };   // 照旧名字指的，写完改了名，得在写之前的稿上认
    const each = (name === 'multiEdit' ? [].concat(i.edits || []) : []).map((e) => ({ ...sift(e && e.reason, asked), segs: seat(e && e.path) })).filter((e) => e.text), whole = sift(i.reason, asked);
    if (name === 'applyAttachmentField') {
      const book = titleOf(result.name);
      if (!bare(whole.text).includes(bare(book))) Object.assign(whole, { text: (whole.text && !whole.idle ? whole.text + '，' : '') + '搬自《' + book + '》' });
      whole.spot = { name: result.name, path: String(i.attachmentPath || '') };
    }
    const out = new Map();
    for (const d of diff(prev, now)) {
      const w = each.findLast((e) => meets(e.segs, d.to.segs)) || whole;
      if (!w.text) continue;
      if (!out.has(w.text)) out.set(w.text, { text: w.text, idle: w.idle, at: [], gone: [], ...(w.spot ? { spot: w.spot } : null) });
      if (d.type === 'removed') out.get(w.text).gone.push(d.at); else out.get(w.text).at.push(d.to);
    }
    return [...out.values()];
  }
}

// ---------- 挂 ----------
// 只说「补充履历」「修正数值」的，名目上都看得见，不必再说
const HOLLOW = /补充|补全|补齐|补上|补写|补录|补入|补|完善|丰富|充实|细化|优化|修正|修改|更正|纠正|调整|更新|添加|新增|增加|增补|设置|设定|设为|改为|改成|写明|填写|人物|势力|字段|内容|信息|数据|数值|资料|描述|说明|相关|合理|完整|准确|一致|使其|使|更|的|了|为|与|和|及|之|其|该|此|值/g;
const hollow = (text, names) => names.map(bare).filter((n) => n.length > 1).sort((a, b) => b.length - a.length).reduce((s, n) => s.split(n).join(''), bare(text)).replace(HOLLOW, '').length < 3;
// 一处叫什么：沿途各条的名字，各项的名目
function namesOn(root, segs) {
  const out = labelChain(root, segs, 1, contextOf(segs[0])).split(' › ');
  let o = root;
  for (const s of segs) { o = o && o[s]; if (o && typeof o === 'object') out.push(o.name, o.title); }
  return out.filter((x) => typeof x === 'string');
}
const MOST = 3;   // 说的是哪几处、里头的哪几项，至多点这么多个名

// 折子上一处一处（mapwork.js 的 layOut）各有哪几条缘由，挂在那一处上：d.why = [{ text, label 说的是里头的哪一项（就是这一处的，空着）, cites 见 citer }……]。cite：citer 给的；asked：作者眼下这一回交代的话
export function annotate(work, whys, { cite = () => [], asked = '' } = {}) {
  const kept = new Map(), lost = new Map(), cited = new Map();      // 路径 → { on 正是这一处的, under 连同在它里头的 }
  const slot = (m, k) => { if (!m.has(k)) m.set(k, { on: null, under: [] }); return m.get(k); };
  // 从资料里搬来的，出处就是搬的那一处
  function citesOf({ text, spot }) {
    if (!cited.has(text)) cited.set(text, cite(text));
    const got = cited.get(text), mine = spot && !got.some((c) => c.spot.name === spot.name) && nameIn(text, spot.name);
    return spot ? got.map((c) => (c.spot.name === spot.name ? { ...c, spot } : c)).concat(mine ? { a: mine[0], z: mine[1], spot } : []).sort((x, y) => x.a - y.a) : got;
  }
  function say(d, w, label) {
    let x = d.why.find((y) => y.text === w.text);
    if (!x) d.why.push(x = { text: w.text, idle: w.idle, label: [], cites: citesOf(w) });
    if (!label) x.label = null; else if (x.label && !x.label.includes(label)) x.label.push(label);
  }
  for (const d of work.entries) {
    d.why = [];
    if (d.type === 'atlas') { const w = sift(d.reason, asked); if (w.text) say(d, w, ''); continue; }
    const m = d.type === 'removed' ? lost : kept, { segs } = d.type === 'removed' ? d.at : d.to;
    slot(m, format(segs)).on = d;
    for (let n = 1; n <= segs.length; n++) slot(m, format(segs.slice(0, n))).under.push(d);
  }
  const hang = (m, root, k) => {
    const places = whys.flatMap((w) => w[k].map((p) => [w, p]));
    relocateAll(root, places.map(([, p]) => p)).forEach((segs, i) => {
      const [w, p] = places[i];
      if (segs.length < p.segs.length) return;
      for (const d of (m.get(format(segs)) || { under: [] }).under) say(d, w, '');
      for (let n = segs.length - 1; n > 0; n--) { const x = m.get(format(segs.slice(0, n))); if (x && x.on) say(x.on, w, labelChain(root, segs, n, contextOf(segs[0]))); }
    });
  };
  hang(kept, work.draft, 'at');
  hang(lost, work.seen, 'gone');
  for (const [i, main] of work.pairs) if (!work.entries[main].why.length) work.entries[main].why = work.entries[i].why;   // 编号跟着名走的，缘由也跟过去
  for (const d of work.entries) {
    const names = d.type === 'atlas' ? [d.place, d.what, String(d.after ?? '')] : d.type === 'removed' ? namesOn(work.seen, d.at.segs) : namesOn(work.draft, d.to.segs);
    d.why = d.why.filter((x) => x.cites.length || !(x.idle || hollow(x.text, names.concat(x.label || []))))
      .map(({ text, label, cites }) => ({ text, cites, label: (label || []).slice(0, MOST).join('、') + ((label || []).length > MOST ? ' 等' : '') }));
  }
  return work;
}

// 几处（mapwork.js 的行）的缘由并成一条一条，同一句话只说一遍 → [{ w 那一条, rows 是哪几处的, whose 说明是哪几处、里头的哪一项（都是的，空着） }]。name(行) → 那一处叫什么
export function whysOn(rows, name = null) {
  const by = new Map();
  for (const r of rows) for (const w of r.hunk.why || []) if (by.has(w.text)) by.get(w.text).rows.push(r); else by.set(w.text, { w, rows: [r] });
  return [...by.values()].map(({ w, rows: on }) => {
    const some = name && on.length < rows.length ? on.slice(0, MOST).map(name).join('、') + (on.length > MOST ? ' 等 ' + on.length + ' 处' : '') : '';
    return { w, rows: on, whose: [some, on.length > 1 ? '' : w.label].filter(Boolean).join(' ') };
  });
}

// ---------- 出处 ----------
// 国师在这段话里翻过案头的哪儿（席上各行的步子，见 agent/turn.js）：名字 → { spans 读过的几段, path 看过 JSON 的哪一处, query 找过什么（都是末一回的）, when 末一回是第几步 }
export function tracesIn(rows) {
  const out = new Map();
  rows.flatMap((r) => r.steps || []).forEach(({ at }, when) => {
    if (!at) return;
    const t = out.get(at.name) || { spans: [] };
    if (at.to > at.from) t.spans = union(t.spans.concat([[at.from, at.to]]));
    out.set(at.name, Object.assign(t, at.path === undefined ? null : { path: at.path }, at.query === undefined ? null : { query: at.query }, { when }));
  });
  return out;
}

const SKIP = /[^\p{L}\p{N}]/u, NUM = /[〇零一二三四五六七八九十百千廿卅]/, UNIT = /[十百千廿卅]/, NIL = '〇一二三四五六七八九';
// 名字怎么写都认：繁简、括号、间隔号不论，汉字数写成阿拉伯数 → { s, a, z }：s 的第 k 个字，是原文的第 a[k] 到 z[k] 个
function plain(text) {
  const s = [], a = [], z = [];
  for (let i = 0; i < text.length;) {
    const c = String.fromCodePoint(text.codePointAt(i));
    let j = i + c.length, w = SKIP.test(c) ? '' : plainly(c).toLowerCase();
    if (NUM.test(c)) {
      while (j < text.length && NUM.test(text[j])) j++;
      const run = text.slice(i, j);
      w = UNIT.test(run) ? String(cnInt(run) || run) : [...run].map((x) => Math.max(0, NIL.indexOf(x))).join('');
    }
    for (const k of w) { s.push(k); a.push(i); z.push(j); }
    i = j;
  }
  return { s: s.join(''), a, z };
}
const keyOf = (s) => plain(String(s)).s;
// 名字写在哪儿：[从, 到]（原文里的）| null。卷二十五不在「卷二百五十九」里，note 不在 notes 里。but：这一截里的不算
function findIn(p, k, but = null) {
  const stuck = (j) => /[a-z\d]/.test(p.s[j - 1] || '') && /[a-z\d]/.test(p.s[j] || '') && p.a[j] <= p.z[j - 1];
  for (let i = p.s.indexOf(k); k && i >= 0; i = p.s.indexOf(k, i + 1)) if (!stuck(i) && !stuck(i + k.length) && !(but && p.a[i] < but[1] && p.z[i + k.length - 1] > but[0])) return [p.a[i], p.z[i + k.length - 1]];
  return null;
}

const PAIRS = [['《', '》'], ['「', '」'], ['〈', '〉'], ['“', '”']], WIDE = 40;   // 引着的不过这么多字，才当是书名
const JOIN = /^[\s《》〈〉「」·・/（(\-—–_.:：之的]*$/, TAIL = /^(?:本?[传傳志表]|本?[纪紀](?!事)|[条條]|\.[a-z\d]{1,5}(?![a-z\d]))/i;
const BEFORE = /(?:据|據|照|按|依|见|見|自|参|參|从|從|引|考)[^，。；,;]{0,3}$/, AFTER = /^(?:有?[载載]|云|[称稱]|所?[记記]|曰|谓|謂)/;
const PLAIN = /[传傳纪紀志表列本卷第章节節回篇条條上中下之〇零一二三四五六七八九十百千\d]/;       // 书名里多出这几个字，说的还是它
const VOLUME = /^[\s》」·・（(]*(?:卷|第)\s*[〇零一二三四五六七八九十百千廿卅\d]/;                // 往下点了第几卷
// 没说书名，说的却是案头翻过的那一份
const HERE = /本传|本纪|原文/, HERE_TOO = /(?:所附|案头)的?(?:资料|文件|史料)?|(?<=[据照按依见从引参][^，。；,;]{0,4})(?:资料|附件|原表|原书|史料)/;

// 括着这几个字的那一对引号 → [从, 到] | null
function quoted(text, [a, z]) {
  for (const [l, r] of PAIRS) { const i = text.lastIndexOf(l, a), j = text.indexOf(r, z - 1); if (i >= 0 && j >= 0 && j - i <= WIDE && !text.slice(z, j).includes(l)) return [i, j + 1]; }
  return null;
}
// 引着的是另一本：《明史纪事本末》不是《明史》。间隔号隔开的各论各的
function other(text, q, [a, z], parts) {
  while (a > q[0] + 1 && !/[·・/]/.test(text[a - 1])) a--;
  while (z < q[1] - 1 && !/[·・/]/.test(text[z])) z++;
  for (let k = a; k < z; k++) if (!SKIP.test(text[k]) && !PLAIN.test(text[k]) && !parts.some((x) => k >= x[0] && k < x[1])) return true;
  return false;
}
// 书名、章名挨着写的并成一处，连同括着它的引号、后头的「传」「章」→ { a, z, sure 说的确是书，不是碰巧同字 } | null（说的是另一本）
function spanOf(text, parts) {
  const quotes = parts.map((x) => quoted(text, x)), [first, ...rest] = parts.map((x, i) => quotes[i] || x);
  if (quotes[0] ? other(text, quotes[0], parts[0], parts) : /^[纪紀]事/.test(text.slice(parts[0][1]))) return null;
  let [a, z] = first, n = 1;
  for (let more = true; more;) {
    more = false;
    for (const [b, e] of rest) {
      if ((b >= a && e <= z) || !JOIN.test(text.slice(z, b)) || !JOIN.test(text.slice(e, a))) continue;
      a = Math.min(a, b); z = Math.max(z, e); more = true; n++;
    }
  }
  const tail = TAIL.exec(text.slice(z));
  return { a, z: tail ? z + tail[0].length : z, sure: n > 1 || !!quotes[0] || BEFORE.test(text.slice(0, a)) || AFTER.test(text.slice(z)) };
}

// 一个名目的几种叫法：整个的，空格、括号隔开的各截；长的在前。「袁崇煥傳」「袁崇煥」都认，「卷十」「第十卷」「卷第十」是一回事
const volumes = (k) => { const m = /^(?:卷第?(\d+)|第(\d+)卷)$/.exec(k), n = m && (m[1] || m[2]); return n ? ['卷' + n, '卷第' + n, '第' + n + '卷'] : [k]; };
const callsOf = (title) => [...new Set([title, ...title.split(/[\s（(]+/)].map(keyOf).flatMap((k) => [k, k.replace(/[传纪志表]$/, '')]).flatMap(volumes))].filter((w) => w.length > 1).sort((x, y) => y.length - x.length);
const nameIn = (text, name) => findIn(plain(text), callsOf(titleOf(name.split('/').pop()))[0]);
const heads = new WeakMap();   // 一份的各章各有哪几种叫法
const headsOf = (b) => { if (!heads.has(b)) heads.set(b, b.toc.map(([title]) => callsOf(title))); return heads.get(b); };
// 说到了它的哪一章 → { i 第几条, at 写在哪儿, n 对上几个字 }。mine：书名写在哪儿
function chapterIn(p, b, mine) {
  const best = { i: -1, at: null, n: 0 };
  headsOf(b).forEach((keys, i) => { for (const k of keys) if (k.length > best.n) { const at = findIn(p, k, mine); if (at) Object.assign(best, { i, at, n: k.length }); } });
  return best;
}
function spotIn(b, t, i) {
  const from = i < 0 ? 0 : b.toc[i][1], end = i < 0 ? b.chars : chapterEnd(b, i), cut = t.spans.map(([a, z]) => [Math.max(a, from), Math.min(z, end)]).filter(([a, z]) => z > a);
  return Object.assign({ name: b.name }, b.kind !== 'json' && cut.length ? { spans: cut } : i >= 0 ? { spans: [[from, end]] } : b.kind === 'json' && t.path !== undefined ? { path: t.path } : t.query ? { query: t.query } : null);
}

// 缘由里说到案头的哪几份：→ (话) => [{ a, z 在话里从第几个字到第几个字, spot 翻到哪（agent/handscroll.js 的 open 认）}……]。
// books：案头各份（library.js）；traces：国师翻过它们的哪儿（tracesIn）。话里没说出处、说的不在案头的，一样不添
export function citer(books, traces) {
  const shelf = books.map((b) => { const way = b.name.split('/'), own = callsOf(titleOf(way.pop())); return { b, own, way: way.map(keyOf).filter((w) => w.length > 1), t: traces.get(b.name) }; });
  return (text) => {
    const p = plain(text), got = [], inside = [...text.matchAll(/《([^《》]{3,})》/g)].map((m) => [[m.index + 1, m.index + 1 + m[1].length], keyOf(m[1])]);
    for (const { b, own, way, t } of shelf) {
      const said = own.map((k) => [findIn(p, k), k.length]).find(([at]) => at) || inside.filter(([, k]) => k.length > 2 && own.length && own[0].includes(k)).map(([at, k]) => [at, k.length])[0] || [null, 0], mine = said[0];   // 只写了书名一截的也算
      const dirs = way.map((w) => findIn(p, w)).filter(Boolean);
      if (!mine && !dirs.length && !t) continue;
      const ch = chapterIn(p, b, mine), parts = [mine, ...dirs, ch.at].filter(Boolean), at = parts.length ? spanOf(text, parts) : null;
      if (!at || (!at.sure && !(mine && said[1] > (t ? 2 : 3)))) continue;
      const named = !!mine || ch.i >= 0, loose = b.dir && !named && (!t || VOLUME.test(text.slice(at.z)));   // 只说了是哪一函，或点的那一卷不在里头：翻到那一函的目录
      got.push({ a: at.a, z: at.z, n: (mine ? 1000 + said[1] : 0) + dirs.length * 100 + Math.min(ch.n, 50) + (t ? 1 + t.when / 1e6 : 0), spot: loose ? { name: b.dir } : spotIn(b, t || { spans: [] }, ch.i) });
    }
    const said = plainly(text), m = got.length || text.includes('《') ? null : HERE.exec(said) || HERE_TOO.exec(said);
    const last = m && shelf.filter(({ t }) => t && (t.spans.length || (t.path !== undefined && !HERE.test(m[0])))).sort((x, y) => y.t.when - x.t.when)[0];
    if (last) got.push({ a: m.index, z: m.index + m[0].length, n: 0, spot: spotIn(last.b, last.t, chapterIn(p, last.b, null).i) });
    const out = [];
    for (const g of got.sort((x, y) => y.n - x.n)) if (!out.some((o) => g.a < o.z && g.z > o.a)) out.push({ a: g.a, z: g.z, spot: g.spot });
    return out.sort((x, y) => x.a - y.a);
  };
}

// ---------- 相合 ----------
// 写进去的字：一样值里的几段文字
export function wordsOf(v) {
  if (typeof v === 'string') return isPicture(v) ? '' : v;
  return v && typeof v === 'object' ? Object.values(v).map(wordsOf).filter(Boolean).join('\n\n') : '';
}
const RUN = 4;     // 连着几个字相同才算
// text 里与 words 相同的字句：[[从第几个字, 几个字]……]，从前到后。繁简通认，标点、换行不论；words 里空一行的，前后不相连。
// 有长长一句相同的，零碎的几个字就不算了；紧挨着它的（中间换了一两个字）还算
export function echoes(text, words) {
  const norm = (s) => { const out = { s: '', at: [] }; for (let i = 0; i < s.length;) { const c = String.fromCodePoint(s.codePointAt(i)); if (!SKIP.test(c)) for (const k of plainly(c)) { out.s += k; out.at.push([i, i + c.length]); } i += c.length; } return out; };
  const p = norm(text), q = String(words).split('\n\n').map((w) => norm(w).s).join('\n'), at = new Map(), out = [];
  for (let j = 0; j + RUN <= q.length; j++) { const k = q.slice(j, j + RUN); if (!k.includes('\n')) { if (at.has(k)) at.get(k).push(j); else at.set(k, [j]); } }
  for (let i = 0; i + RUN <= p.s.length;) {
    let most = 0;
    for (const j of at.get(p.s.slice(i, i + RUN)) || []) { let n = RUN; while (i + n < p.s.length && p.s[i + n] === q[j + n]) n++; most = Math.max(most, n); }
    if (most) out.push([p.at[i][0], p.at[i + most - 1][1] - p.at[i][0]]);
    i += most || 1;
  }
  const long = Math.max(0, ...out.map((x) => x[1])), kept = out.map((x) => x[1] >= long / 3), by = (i, d) => out[i + d] && kept[i + d] && (d > 0 ? out[i + d][0] - out[i][0] - out[i][1] : out[i][0] - out[i + d][0] - out[i + d][1]) <= RUN;
  return out.filter((_x, i) => kept[i] || by(i, -1) || by(i, 1));
}
