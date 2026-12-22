// 剧本工坊 · 空着的单子里该添什么：看同一位置别的条目写的是一行字还是一条目。
// characters.12.career 空着 → 翻别的人物的 career，头一样东西是条目，就给「添一条」，字段照它的样。
// 三份官方卷里处处空着、运行时却当条目读的：下属官署、下辖，私产里的几样（tm-char-economy-ui.js 逐条列）
const ITEMS = Object.freeze({ subs: { name: '', positions: [], subs: [] }, children: { name: '' }, divisions: { name: '' }, positions: { name: '' },
  treasures: { name: '' }, investments: { name: '' }, receivables: { name: '' }, familyBusiness: { name: '' } });
const BUDGET = 4000;   // 至多翻这么多处

// 返回同一位置写过的头一样东西；没有的返回 undefined
export function sampleAt(sc, segs) {
  let left = BUDGET;
  const walk = (node, i) => {
    if (left-- <= 0 || node == null || typeof node !== 'object') return undefined;
    if (i === segs.length) return Array.isArray(node) && node.length ? node[0] : undefined;
    const s = segs[i];
    if (typeof s !== 'number') return Object.hasOwn(node, s) ? walk(node[s], i + 1) : undefined;
    if (!Array.isArray(node)) return undefined;
    for (const x of node) { const hit = walk(x, i + 1); if (hit !== undefined) return hit; }
    return undefined;
  };
  const hit = walk(sc, 0);
  if (hit !== undefined) return hit;
  const key = segs[segs.length - 1];
  return Object.hasOwn(ITEMS, key) ? ITEMS[key] : undefined;
}
