// 剧本工坊 · 舆图章的选区与检索：不碰画面，只对舆图索引（adapter/workshop-atlas.js 的 index()）做事。
// 选区只记编号——州县凭 id 与下标、道凭 key、势力凭 id——每回稿子改了、重新索引后，据此在新索引里找回；
// 显示名从不充当选区（同名的州县各有其 id）。

// 在新索引里找回选区。州县还在：道与势力跟着它走（改了归属、改了隶属，选区随之换到新的一方、新的道）；
// 州县没了：退到它原先的道、原先的一方，都没了就回天下
export function relocate(idx, { realm = null, slice = null, cell = null } = {}) {
  let c = null;
  if (cell) {
    const same = idx.byId.get(cell.id) || [];
    c = same.find((x) => x.i === cell.i) || (same.length === 1 ? same[0] : null);
  }
  const s = c ? c.slice : slice ? idx.slices.get(slice.key) || null : null;
  const r = c ? c.realm : s ? s.realm : realm ? idx.realms.get(realm.key) || null : null;
  return { realm: r, slice: s, cell: c };
}

// 推近拉远时的层：与正式地图同一组远近界线（相对于全幅的倍数），留一道缓冲，免得在界线上来回跳
const SCOPE_CUT = 2000 / 1350, CELL_CUT = 2000 / 680, BAND = 0.04;
export function tierAt(k, level) {
  if (!Number.isFinite(k)) return level;
  if (k >= CELL_CUT * (level === 2 ? 1 - BAND : 1 + BAND)) return 2;
  if (k >= SCOPE_CUT * (level >= 1 ? 1 - BAND : 1 + BAND)) return 1;
  return 0;
}

// 检索：势力、道、州县一并查。州县也认编号、旧名（改名时引擎把旧名记进 aliases）。
// 排序：全同在前，起头相同次之，含在中间的最后；同档按势力、道、州县
const RANKS = { exact: 0, start: 1, part: 2 };
export function search(idx, query, cap = 40) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const rank = (text) => {
    const t = String(text || '').toLowerCase();
    return t === q ? RANKS.exact : t.startsWith(q) ? RANKS.start : t.includes(q) ? RANKS.part : -1;
  };
  const hits = [];
  for (const r of idx.realms.values()) {
    const k = rank(r.label);
    if (k >= 0) hits.push({ kind: 'realm', k, order: 0, label: r.label, realm: r, slice: null, cell: null });
  }
  for (const s of idx.slices.values()) {
    const k = rank(s.label);
    if (k >= 0) hits.push({ kind: 'slice', k, order: 1, label: s.label, realm: s.realm, slice: s, cell: null });
  }
  for (const c of idx.cells) {
    let k = rank(c.label), alias = '';
    if (k < 0 && String(c.id).toLowerCase() === q) k = RANKS.exact;
    if (k < 0) {
      for (const a of Array.isArray(c.r.aliases) ? c.r.aliases : []) {
        const ka = rank(a);
        if (ka >= 0) { k = ka; alias = String(a); break; }
      }
    }
    if (k >= 0) hits.push({ kind: 'cell', k, order: 2, label: c.label, alias, realm: c.realm, slice: c.slice, cell: c });
  }
  hits.sort((a, b) => a.k - b.k || a.order - b.order);
  return hits.slice(0, cap);
}
