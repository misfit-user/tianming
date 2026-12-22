// 剧本工坊 · 改动折子：把国师草稿相对当前剧本的改动（align.js 的 diff 结果，按条目认人）
// 归组、配中文字段名，供逐条取舍；另有应用前的集合整形。
import { format, resolve } from './path.js';
import { relocate } from './align.js';
import { topTitle, labelAt, contextOf, entityTitle, entityNoun, chapterOf } from './catalog.js';
import { valueName } from './naming.js';

const obj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

function at(root, segs) {
  let o = root;
  for (const s of segs) {
    if (o == null || typeof o !== 'object') return undefined;
    o = o[s];
  }
  return o;
}

// 一处改动归哪一组，看它路径的前几段：顶层数组的一项是一组（一个人物、一个事件）；区划按势力分组；其余按顶层键
function scopeOf(segs, before, after) {
  const top = segs[0];
  const tv = Array.isArray(after && after[top]) ? after[top] : before && before[top];
  if (Array.isArray(tv) && typeof segs[1] === 'number') return { n: 2, entity: true };
  if (top === 'adminHierarchy' && segs.length > 1) return { n: 2, entity: false };
  if (top === 'variables' && obj(tv) && typeof segs[2] === 'number') return { n: 3, entity: true };
  return { n: 1, entity: false };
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
// 折子里一处的预览：改前截到 80 字、改后截到 120 字；截短了（长文的润色、续写）给「全文」
export const CLIP_BEFORE = 80;
export const CLIP_AFTER = 120;
export const clipped = (before, after) => (typeof before === 'string' && before.length > CLIP_BEFORE) || (typeof after === 'string' && after.length > CLIP_AFTER);

export function preview(v, max = 140) {
  if (v === undefined) return '（无）';
  if (v === null) return '（空）';
  if (typeof v === 'string') return v.length > max ? v.slice(0, max) + '…' : (v || '（空字串）');
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) {
    if (!v.length) return '（空列）';
    if (v.every((x) => typeof x === 'string' || typeof x === 'number')) {
      const s = v.join('、');
      return s.length > max ? s.slice(0, max) + '…' : s;
    }
    return '共 ' + v.length + ' 项';
  }
  const name = v.name || v.title || v.label;
  const n = Object.keys(v).length;
  return (typeof name === 'string' && name ? '「' + name + '」' : '') + n + ' 个字段';
}

// 一条路径在组内的字段名链：仕途履历 › 第3项 › 头衔。每一节照它所在的那一类称呼（一方势力自己的官署树称「本方官署」，往下按官制）；
// 列里的一项有名字的称名字（本方官署 › 魏博节度使府 › 职位 › 魏博节度使 › 简述），找不到名字的称第几项
function labelChain(root, segs, from, fallback) {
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

// 给人看的值：英文代号照位置称中文，编号称它在那份卷里的名，真假称是否
function inWords(root, segs, v) {
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (typeof v === 'string') return valueName(root, segs, v) || v;
  return flat(v) ? v.map((x) => inWords(root, segs, x)) : v;
}

// 折子上的一行：type 见 align.js；before、after 是要给人看的两截（undefined：不必看）；note：两截都不看时说的一句
function rowOf(d, n, before, after) {
  // 看哪一份：删去的在改前那份里，其余都在改后那份里；两份各用各的下标
  const root = d.type === 'removed' ? before : after, segs = (d.type === 'removed' ? d.at : d.to).segs;
  const was = inWords(before, d.at.segs, d.before), now = inWords(after, segs, d.after);
  const row = { type: d.type, label: labelChain(root, segs, n, contextOf(segs[0])), before: was, after: now };
  if (d.type === 'order') {
    const names = (d.moved || []).map((k) => { const p = relocate(after, { segs: [...segs, -1], keys: [...d.to.keys, k] }); return p.length > segs.length ? entityTitle(segs[0], at(after, p), p[p.length - 1], after) : ''; }).filter(Boolean);
    return Object.assign(row, { label: segs.length > n ? row.label + ' › 先后' : '先后', before: undefined, after: undefined, note: '挪了 ' + names.length + ' 条：' + names.slice(0, 8).join('、') + (names.length > 8 ? '……' : '') });
  }
  if (d.type === 'changed' && flat(was) && flat(now) && was.length && now.length) {
    const { minus, plus } = listDelta(was, now);
    return Object.assign(row, { list: true, before: minus.length ? minus : undefined, after: plus.length ? plus : undefined }, minus.length || plus.length ? null : { note: '换了先后：' + preview(now, CLIP_AFTER) });
  }
  return row;
}

// diffs：align.js 的 diff(before, after)。一组一个条目：{ key, top, chapter, entity, title, name, status, rows, pos, seat }；
// status：整条添的 'added'、整条删的 'removed'，余为 'changed'；pos：它在改前那份里的位置（relocate 据此在现稿里找），新添的没有；
// seat：它在改后那份里的路径（删了的没有）；
// 每行的 idx 是它在 diffs 里的第几处
export function groupDiffs(diffs, before, after) {
  const groups = new Map();
  (diffs || []).forEach((d, idx) => {
    const fresh = d.type === 'added', { n, entity } = scopeOf((fresh ? d.to : d.at).segs, before, after);
    const whole = (fresh ? d.to : d.at).segs.length === n;
    // 新添的一项还没有改前的位置，另立一组，免得与原先占着那个下标的并到一处
    const key = whole && fresh && d.item ? '+' + format(d.to.segs) : format(d.at.segs.slice(0, n));
    if (!groups.has(key)) {
      const gone = whole && d.type === 'removed', top = d.at.segs[0], segs = (gone ? d.at : d.to).segs.slice(0, n);
      const it = at(gone ? before : after, segs);
      const name = entity ? entityTitle(top, it, segs[n - 1], gone ? before : after) : n > 1 ? (it && it.factionName) || String(segs[1]) : '';
      groups.set(key, { key, top, chapter: chapterOf(top), entity, title: (entity ? entityNoun(top) : topTitle(top)) + (name ? ' · ' + name : ''), name, status: 'changed', rows: [],
        pos: key[0] === '+' ? null : { segs: d.at.segs.slice(0, n), keys: d.at.keys.slice(0, n) }, seat: gone ? '' : format(d.to.segs.slice(0, n)) });
    }
    const g = groups.get(key);
    g.rows.push(Object.assign({ idx }, rowOf(d, n, before, after)));
    if (whole && d.type !== 'order') g.status = d.type;
  });
  return Array.from(groups.values());
}

export function countByType(diffs) {
  const c = { added: 0, removed: 0, changed: 0 };
  for (const d of diffs || []) c[c[d.type] == null ? 'changed' : d.type]++;
  return c;
}

// 国师自己标了「没把握」的几处（flagUncertain 的 path、reason，照草稿写的）落在哪几行上：同一处、它的上级或下级都算 → (d) => { path, reason } | null
export function doubtOf(uncertainties, draft) {
  const list = (uncertainties || []).map((u) => ({ path: format(resolve(draft, u && u.path)), reason: String((u && u.reason) || '') })).filter((u) => u.path);
  return (d) => { const p = format(d.to.segs); return list.find((u) => u.path === p || u.path.startsWith(p + '.') || p.startsWith(u.path + '.')) || null; };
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

// 名词（给状态行用）
export function nounOf(top) {
  return entityNoun(top);
}
