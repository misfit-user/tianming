// 剧本工坊 · 照别处写过的来：同一位置别的条目写的是什么样，空着的这一处就照着给。
// characters.12.career 空着 → 翻别的人物的 career，头一样东西是条目，就给「添一条」，字段照它的样；
// 添字段列别人有、这里没有的键；成串的字列别处用过的词。
// 三份官方卷里处处空着、运行时却当条目读的：下属官署、下辖，私产里的几样（tm-char-economy-ui.js 逐条列）
const ITEMS = Object.freeze({ subs: { name: '', positions: [], subs: [] }, children: { name: '' }, divisions: { name: '' }, positions: { name: '' },
  treasures: { name: '' }, investments: { name: '' }, receivables: { name: '' }, familyBusiness: { name: '' } });
const BUDGET = 4000;   // 至多翻这么多处
const DICT = 60;       // 同一位置写过的键比这还多，多半是拿名字当键的对照表，不列

// 同一位置（第几条不论）的各处逐一过目；seen 还了东西就停在那里，把它交回
function each(sc, segs, seen) {
  let left = BUDGET;
  const walk = (node, i) => {
    if (left-- <= 0 || node == null || typeof node !== 'object') return undefined;
    if (i === segs.length) return seen(node);
    const s = segs[i];
    if (typeof s !== 'number') return Object.hasOwn(node, s) ? walk(node[s], i + 1) : undefined;
    if (!Array.isArray(node)) return undefined;
    for (const x of node) { const hit = walk(x, i + 1); if (hit !== undefined) return hit; }
    return undefined;
  };
  return walk(sc, 0);
}

// 同一位置写过的头一样东西；没有的返回 undefined
export function sampleAt(sc, segs) {
  const hit = each(sc, segs, (node) => (Array.isArray(node) && node.length ? node[0] : undefined));
  if (hit !== undefined) return hit;
  const key = segs[segs.length - 1];
  return Object.hasOwn(ITEMS, key) ? ITEMS[key] : undefined;
}

// 同一位置别处写的是数还是字：'number'、'string'；处处空着的返回 ''。各方的区划树（adminHierarchy 头一层的键是哪一方）算同一位置
export function kindAt(sc, segs) {
  const key = segs[segs.length - 1];
  const kind = (node) => (typeof node[key] === 'number' || (typeof node[key] === 'string' && node[key]) ? typeof node[key] : undefined);
  const trees = segs[0] === 'adminHierarchy' && segs.length > 2 ? Object.keys(sc.adminHierarchy).map((k) => ['adminHierarchy', k].concat(segs.slice(2))) : [segs];
  for (const at of trees) { const hit = each(sc, at.slice(0, -1), kind); if (hit) return hit; }
  return '';
}

// 同一位置别处写过哪些键，各举一样值
export function keysAt(sc, segs) {
  const out = {};
  each(sc, segs, (node) => { if (!Array.isArray(node)) for (const k of Object.keys(node)) if (!Object.hasOwn(out, k)) out[k] = node[k]; });
  return Object.keys(out).length > DICT ? {} : out;
}

// 成串的字，同一位置别处用过哪些词，用得多的在前：[{ word, n }]
export function wordsAt(sc, segs) {
  const n = new Map();
  each(sc, segs, (node) => { if (Array.isArray(node)) for (const w of node) if (typeof w === 'string' && w) n.set(w, (n.get(w) || 0) + 1); });
  return [...n].map(([word, k]) => ({ word, n: k })).sort((a, b) => b.n - a.n);
}
