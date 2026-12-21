// 剧本工坊 · 改动折子：把国师草稿相对当前剧本的改动（AuthoringAgent.computeDiff 的结果）
// 按条目归组、配中文字段名，供逐条取舍；另有应用前的集合整形。
import { parse } from './path.js';
import { topTitle, fieldLabel, contextOf, contextAt, entityTitle, entityNoun, chapterOf } from './catalog.js';

const obj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

function at(root, segs) {
  let o = root;
  for (const s of segs) {
    if (o == null || typeof o !== 'object') return undefined;
    o = o[s];
  }
  return o;
}

// 一条改动归哪一组：顶层数组的第 i 项是一组（一个人物、一个事件）；区划按势力分组；其余按顶层键
function groupKeyOf(segs, before, after) {
  const top = segs[0];
  const tv = Array.isArray(after && after[top]) ? after[top] : before && before[top];
  if (Array.isArray(tv) && typeof segs[1] === 'number') return { key: segs.slice(0, 2), entity: true };
  if (top === 'adminHierarchy' && segs.length > 1) return { key: segs.slice(0, 2), entity: false };
  if (top === 'variables' && obj(tv) && segs.length > 2 && typeof segs[2] === 'number') return { key: segs.slice(0, 3), entity: true };
  return { key: segs.slice(0, 1), entity: false };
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
function labelChain(segs, from, fallback, before, after) {
  const rest = segs.slice(from);
  if (!rest.length) return '整条';
  return rest.map((s, j) => {
    const upto = segs.slice(0, from + j + 1);
    if (typeof s === 'number') {
      const item = at(after, upto) ?? at(before, upto);
      if (obj(item)) return entityTitle('', item, s);
    }
    return fieldLabel(s, contextAt(upto, fallback)) || String(s);
  }).join(' › ');
}

// diffs：[{ path, type, before, after, __idx? }]；before / after：两份剧本
export function groupDiffs(diffs, before, after) {
  const groups = new Map();
  (diffs || []).forEach((d, i) => {
    const segs = parse(d.path);
    if (!segs.length) return;
    const { key, entity } = groupKeyOf(segs, before, after);
    const gk = key.join('.');
    if (!groups.has(gk)) {
      const top = key[0];
      let title = topTitle(top);
      if (entity) {
        const item = at(after, key) ?? at(before, key);
        const index = key[key.length - 1];
        title = entityNoun(top) + ' · ' + entityTitle(top, item, index);
      } else if (key.length > 1) {
        const node = at(after, key) ?? at(before, key);
        title = topTitle(top) + ' · ' + ((node && node.factionName) || String(key[1]));
      }
      groups.set(gk, { key: gk, top, chapter: chapterOf(top), entity, title, status: 'changed', rows: [] });
    }
    const g = groups.get(gk);
    const idx = d.__idx != null ? d.__idx : i;
    g.rows.push({ idx, path: d.path, type: d.type, label: labelChain(segs, key.length, contextOf(g.top), before, after), before: d.before, after: d.after });
    if (segs.length === key.length) g.status = d.type;
  });
  return Array.from(groups.values());
}

export function countByType(diffs) {
  const c = { added: 0, removed: 0, changed: 0 };
  for (const d of diffs || []) if (c[d.type] != null) c[d.type]++;
  return c;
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
