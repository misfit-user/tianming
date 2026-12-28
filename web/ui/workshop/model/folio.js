// 剧本工坊 · 改动折子：把国师草稿相对当前剧本的改动（align.js 的 diff 结果，按条目认人）
// 归组、配中文字段名，供逐条取舍（怎么并捆、怎么分章见 bundles.js）；两段文字怎么对照着看；另有应用前的集合整形。
import { format, resolve } from './path.js';
import { relocate } from './align.js';
import { topTitle, labelAt, contextOf, entityTitle, entityNoun, chapterOf } from './catalog.js';
import { valueName } from './naming.js';
import { isColor } from './pigments.js';

const obj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

function at(root, segs) {
  let o = root;
  for (const s of segs) {
    if (o == null || typeof o !== 'object') return undefined;
    o = o[s];
  }
  return o;
}

// 一处改动算在谁头上，看它的路径：顶层列里的一项（一个人物、一件事）；官署树、区划树、兵马一层套一层，算在最里头那一项
// （一个职位、一处州县、一支兵马）；分了几段的列（变量的基础与其他、年表的过去与将来）算在段里那一项；
// 区划树上不在哪一处州县名下的按势力，其余按顶层键。n：认到第几段；kind：哪一类（怎么称、有哪几样要紧的，都照它）
const NEST = { adminHierarchy: { divisions: 'divisions', children: 'divisions', prefectures: 'divisions' }, officeTree: { subs: 'officeTree', positions: 'positions' }, military: { initialTroops: 'initialTroops' } };
const PARTED = new Set(['variables', 'events', 'timeline']);
function scopeOf(segs, before, after) {
  const top = segs[0], nest = NEST[top];
  if (nest) for (let n = segs.length; n > 2; n--) if (typeof segs[n - 1] === 'number' && nest[segs[n - 2]]) return { n, entity: true, kind: nest[segs[n - 2]] };
  const tv = Array.isArray(after && after[top]) ? after[top] : before && before[top];
  if (Array.isArray(tv) && typeof segs[1] === 'number') return { n: 2, entity: true, kind: top };
  if (PARTED.has(top) && obj(tv) && typeof segs[2] === 'number') return { n: 3, entity: true, kind: top };
  return { n: top === 'adminHierarchy' && segs.length > 1 ? 2 : 1, entity: false, kind: top };
}

// 两段文字逐字对照：[{ op: '=' | '-' | '+', s }]，'=' 与 '-' 连起来是改前，'=' 与 '+' 连起来是改后。
// 按字（码点）比，不劈开生僻字。先去相同的头尾，中间按最长公共子序列对齐（润色常在一段里改好几处，处处标出来）；
// 中间太长（两边字数相乘超过 DIFF_LIMIT）就整截对照。夹在两处改动之间、比两边改动都短的巧合相同字并进改动，免得满屏碎块
const DIFF_LIMIT = 4e6;
export function textDiff(before, after) {
  const a = Array.from(typeof before === 'string' ? before : ''), b = Array.from(typeof after === 'string' ? after : '');
  const n0 = Math.min(a.length, b.length);
  let i = 0;
  while (i < n0 && a[i] === b[i]) i++;
  let j = 0;
  while (j < n0 - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  // 块：{ eq } 或 { del, ins }，相同与改动相间
  const blocks = [];
  const put = (op, s) => {
    if (!s) return;
    const last = blocks[blocks.length - 1];
    if (op === '=') { if (last && last.eq != null) last.eq += s; else blocks.push({ eq: s }); return; }
    const c = last && last.eq == null ? last : (blocks.push({ del: '', ins: '' }), blocks[blocks.length - 1]);
    if (op === '-') c.del += s; else c.ins += s;
  };
  put('=', a.slice(0, i).join(''));
  const A = a.slice(i, a.length - j), B = b.slice(i, b.length - j);
  const n = A.length, m = B.length;
  if (n && m && n * m <= DIFF_LIMIT) {
    // L[x][y]：A[x..] 与 B[y..] 的最长公共子序列长（min(n, m) ≤ 2000，Uint16 够）
    const w = m + 1, L = new Uint16Array((n + 1) * w);
    for (let x = n - 1; x >= 0; x--) {
      for (let y = m - 1; y >= 0; y--) L[x * w + y] = A[x] === B[y] ? L[(x + 1) * w + y + 1] + 1 : Math.max(L[(x + 1) * w + y], L[x * w + y + 1]);
    }
    let x = 0, y = 0;
    while (x < n && y < m) {
      if (A[x] === B[y]) { put('=', A[x]); x++; y++; }
      else if (L[(x + 1) * w + y] >= L[x * w + y + 1]) put('-', A[x++]);
      else put('+', B[y++]);
    }
    put('-', A.slice(x).join(''));
    put('+', B.slice(y).join(''));
  } else {
    put('-', A.join(''));
    put('+', B.join(''));
  }
  put('=', a.slice(a.length - j).join(''));
  const len = (s) => Array.from(s).length;
  for (let k = 1; k < blocks.length - 1; k++) {
    const p = blocks[k - 1], e = blocks[k], q = blocks[k + 1];
    if (e.eq == null || p.eq != null || q.eq != null) continue;
    const l = len(e.eq);
    if (l <= Math.max(len(p.del), len(p.ins)) && l <= Math.max(len(q.del), len(q.ins))) {
      blocks.splice(k - 1, 3, { del: p.del + e.eq + q.del, ins: p.ins + e.eq + q.ins });
      k = Math.max(0, k - 3);   // 并出来的这一块，左边那段相同的也要再看一遍
    }
  }
  const out = [];
  for (const c of blocks) {
    if (c.eq != null) out.push({ op: '=', s: c.eq });
    else { if (c.del) out.push({ op: '-', s: c.del }); if (c.ins) out.push({ op: '+', s: c.ins }); }
  }
  return out;
}

const len = (s) => Array.from(s).length;
// 截一段话，尽量断在一句的末尾 → { text, cut }。没截的原样（分段照旧），截了的不分段
export function clipText(s, max) {
  const cs = Array.from(String(s).replace(/\s*\n\s*/g, ' ').trim());
  if (cs.length <= max * 1.15) return { text: String(s).trim(), cut: false };
  let n = max;
  for (let i = max; i > max * 0.7; i--) if ('。！？；'.includes(cs[i - 1])) { n = i; break; }
  return { text: cs.slice(0, n).join(''), cut: true };
}
// 一段话改成另一段，怎么给人看：
//   new 原先空着｜gone 清空了｜edit 改了几处（润色、续写）：逐字对照，没动的长段略去（brief 里 op 为 '…' 的一截，n 是略去几字），
//   cut：略去过，另给全文｜rewrite 大半换了：逐字对照只剩碎块，不如看新的，旧的另给
const KEEP = 12, RUN = 160, ALIKE = 0.5;
export function compareText(before, after) {
  const was = typeof before === 'string' ? before : '', now = typeof after === 'string' ? after : '';
  if (!was.trim()) return { kind: 'new' };
  if (!now.trim()) return { kind: 'gone' };
  const ops = textDiff(was, now), same = ops.reduce((n, x) => n + (x.op === '=' ? len(x.s) : 0), 0);
  if (same / Math.min(len(was), len(now)) < ALIKE) return { kind: 'rewrite' };
  const brief = [];
  let cut = false;
  const skip = (n) => { cut = true; brief.push({ op: '…', n }); };
  ops.forEach((x, i) => {
    const cs = Array.from(x.s), n = cs.length;
    if (x.op !== '=') { brief.push({ op: x.op, s: n > RUN ? cs.slice(0, RUN).join('') : x.s }); if (n > RUN) skip(n - RUN); return; }
    const head = i === 0 ? 0 : KEEP, tail = i === ops.length - 1 ? 0 : KEEP;
    if (n <= head + tail + 6) { brief.push(x); return; }
    if (head) brief.push({ op: '=', s: cs.slice(0, head).join('') });
    skip(n - head - tail);
    if (tail) brief.push({ op: '=', s: cs.slice(-tail).join('') });
  });
  return { kind: 'edit', ops, brief, cut };
}

// 一条路径在组内的字段名链：仕途履历 › 第3项 › 头衔。每一节照它所在的那一类称呼（一方势力自己的官署树称「本方官署」，往下按官制）；
// 列里的一项有名字的称名字（本方官署 › 魏博节度使府 › 职位 › 魏博节度使 › 简述），找不到名字的称第几项
export function labelChain(root, segs, from, fallback) {
  const rest = segs.slice(from);
  if (!rest.length) return '整条';
  return rest.map((s, j) => {
    const upto = segs.slice(0, from + j + 1);
    if (typeof s === 'number') {
      const item = at(root, upto);
      if (obj(item)) return entityTitle('', item, s, root);
    }
    return labelAt(root, upto, fallback) || String(s);
  }).join(' › ');
}

// 名目列（派系、特性、标签一类）整列算一处：只说添了哪几样、去了哪几样，都没有就是换了先后
const flat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number');
function listDelta(before, after) {
  const left = before.slice(), plus = [];
  for (const x of after) { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); else plus.push(x); }
  return { minus: left, plus };
}

// 给人看的值：英文代号照位置称中文，编号称它在那份卷里的名，真假称是否。成块的（一项履历、一整条）、色值原样，画的时候再说
function named(root, segs, v) {
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (isColor(v)) return v;
  if (typeof v === 'string') return valueName(root, segs, v) || v;
  return flat(v) ? v.map((x) => named(root, segs, x)) : v;
}

// 折子上的一行：type 见 align.js；before、after 是要给人看的两截（undefined：不必看）；note：两截都不看时说的一句；
// here：这一处在哪一份稿子的哪儿（画成块的东西时，照那里称呼）；hunk：差出来的那一处本身
function rowOf(d, n, before, after) {
  // 看哪一份：删去的在改前那份里，其余都在改后那份里；两份各用各的下标
  const root = d.type === 'removed' ? before : after, segs = (d.type === 'removed' ? d.at : d.to).segs;
  let was = named(before, d.at.segs, d.before), now = named(after, segs, d.after);
  if (was === now && d.before !== d.after) { was = d.before; now = d.after; }   // 两个编号称的是同名的两样：照原样写，不然看不出改了什么
  const row = { type: d.type, label: labelChain(root, segs, n, contextOf(segs[0])), before: was, after: now, here: { sc: root, segs }, hunk: d };
  if (d.type === 'order') {
    const names = (d.moved || []).map((k) => { const p = relocate(after, { segs: [...segs, -1], keys: [...d.to.keys, k] }); return p.length > segs.length ? entityTitle(segs[0], at(after, p), p[p.length - 1], after) : ''; }).filter(Boolean);
    return Object.assign(row, { label: segs.length > n ? row.label + ' › 先后' : '先后', before: undefined, after: undefined, note: '挪了 ' + names.length + ' 条：' + names.slice(0, 8).join('、') + (names.length > 8 ? '……' : '') });
  }
  if (d.type === 'changed' && flat(was) && flat(now) && was.length && now.length) {
    const { minus, plus } = listDelta(was, now);
    return Object.assign(row, { list: true, before: minus.length ? minus : undefined, after: plus.length ? plus : undefined }, minus.length || plus.length ? null : { note: '换了先后：' + clipText(now.join('、'), 120).text });
  }
  return row;
}

// diffs：align.js 的 diff(before, after)。一组一个条目：{ key, top, kind, chapter, entity, noun, name, of, title, status, rows, pos, to, seat }；
// noun、name：它是什么、叫什么（不是条目的只有 title）；of：套在里头的，在谁名下（职位的官署、州县的上一级）；
// status：整条添的 'added'、整条删的 'removed'，余为 'changed'；pos：它在改前那份里的位置（relocate 据此在现稿里找），新添的没有；
// to、seat：它在改后那份里的位置、路径（删了的没有）；
// 每行的 idx 是它在 diffs 里的第几处
export function groupDiffs(diffs, before, after) {
  const groups = new Map();
  (diffs || []).forEach((d, idx) => {
    const fresh = d.type === 'added', { n, entity, kind } = scopeOf((fresh ? d.to : d.at).segs, before, after);
    const whole = (fresh ? d.to : d.at).segs.length === n;
    // 新添的一项还没有改前的位置，另立一组，免得与原先占着那个下标的并到一处
    const key = whole && fresh && d.item ? '+' + format(d.to.segs) : format(d.at.segs.slice(0, n));
    if (!groups.has(key)) {
      const gone = whole && d.type === 'removed', top = d.at.segs[0], segs = (gone ? d.at : d.to).segs.slice(0, n);
      const sc = gone ? before : after, it = at(sc, segs), noun = entity ? entityNoun(kind) : topTitle(top);
      const name = entity ? entityTitle(kind, it, segs[n - 1], sc) : n > 1 ? (it && it.factionName) || String(segs[1]) : '';
      const over = n > 2 ? at(sc, segs.slice(0, n - 2)) : null;
      groups.set(key, { key, top, kind, chapter: chapterOf(top), entity, noun, name, of: obj(over) ? over.name || over.factionName || '' : '', title: noun + (name ? ' · ' + name : ''), status: 'changed', rows: [],
        pos: key[0] === '+' ? null : { segs: d.at.segs.slice(0, n), keys: d.at.keys.slice(0, n) },
        to: gone ? null : { segs: d.to.segs.slice(0, n), keys: d.to.keys.slice(0, n) }, seat: gone ? '' : format(d.to.segs.slice(0, n)) });
    }
    const g = groups.get(key);
    g.rows.push(Object.assign({ idx }, rowOf(d, n, before, after)));
    if (whole && d.type !== 'order') g.status = d.type;
  });
  return Array.from(groups.values());
}

// 国师自己标了「没把握」的几处（flagUncertain 的 path、reason，照草稿写的）落在哪几行上：同一处、它的上级或下级都算
// → (d) => [{ label, reason }]，label：说的是这一行里头的哪一项（就是这一处的，空着）
export function doubtsOf(uncertainties, draft) {
  const list = (uncertainties || []).map((u) => { const segs = resolve(draft, u && u.path); return { segs, path: format(segs), reason: String((u && u.reason) || '') }; }).filter((u) => u.path);
  return (d) => {
    const n = d.to.segs.length, p = format(d.to.segs);
    return list.filter((u) => u.path === p || u.path.startsWith(p + '.') || p.startsWith(u.path + '.'))
      .map((u) => ({ label: u.segs.length > n ? labelChain(draft, u.segs, n, contextOf(u.segs[0])) : '', reason: u.reason }));
  };
}

// 应用前的集合整形（承旧栏同一用意，但不改方言）：
// 当前剧本里是数组的集合，若草稿把它写成了对象，按数字键还原或包成一项；数组里混入的字符串若是 JSON 实体就解析回来，
// 读不懂的丢掉。当前剧本里本就是对象的（如天启、绍宋的 timeline {past,future}）一律不动。
const COLLECTIONS = ['characters', 'factions', 'parties', 'classes', 'items', 'events', 'families', 'relations', 'factionRelations', 'rigidHistoryEvents', 'timeline', 'openingLetters', 'goals'];

function parseEntity(text) {
  let t = String(text).trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  if (m) t = m[1].trim();
  try {
    const v = JSON.parse(t);
    return v && typeof v === 'object' ? v : null;
  } catch (_err) {
    return null;
  }
}

export function coerceCollections(next, live) {
  const touched = new Set();
  let fixed = 0, dropped = 0;
  for (const f of COLLECTIONS) {
    if (!next || next[f] == null) continue;
    if (!Array.isArray(live && live[f])) continue;
    let v = next[f];
    if (!Array.isArray(v)) {
      const ks = obj(v) ? Object.keys(v) : [];
      v = ks.length && ks.every((k) => /^\d+$/.test(k)) ? ks.map((k) => next[f][k]) : [next[f]];
      touched.add(f);
    }
    const out = [];
    for (const it of v) {
      if (typeof it !== 'string') { out.push(it); continue; }
      const parsed = parseEntity(it);
      touched.add(f);
      if (parsed) { out.push(parsed); fixed++; } else dropped++;
    }
    if (touched.has(f)) next[f] = out;
  }
  return { fixed, dropped, touched };
}
