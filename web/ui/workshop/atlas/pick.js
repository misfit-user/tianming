// 剧本工坊 · 舆图章的选区：不碰画面，只对舆图索引（adapter/workshop-atlas.js 的 index()）做事。
// 选区只记编号——州县凭 id 与下标、道凭 key、势力凭 id——每回稿子改了、重新索引后，据此在新索引里找回；
// 显示名从不充当选区（同名的州县各有其 id）。

// 在新索引里找回选区。州县还在：道与势力跟着它走（改了归属、改了隶属，选区随之换到新的一方、新的道）；整道改归了别方：跟着它辖的州县走；
// 州县没了：退到它原先的道、原先的一方，都没了就回天下
export function relocate(idx, { realm = null, slice = null, cell = null } = {}) {
  let c = null;
  if (cell) {
    const same = idx.byId.get(cell.id) || [];
    c = same.find((x) => x.i === cell.i) || (same.length === 1 ? same[0] : null);
  }
  const led = slice && slice.cells.length ? idx.byId.get(slice.cells[0].id) : null;
  const s = c ? c.slice : slice ? idx.slices.get(slice.key) || (led && led.length === 1 ? led[0].slice : null) : null;
  const r = c ? c.realm : s ? s.realm : realm ? idx.realms.get(realm.key) || null : null;
  return { realm: r, slice: s, cell: c };
}

// 各方、各道都照所辖州县多少排
export const byCells = (list) => [...list].sort((a, b) => b.cells.length - a.cells.length);

// 与选着的那一样同列的有哪些（鱼尾照它翻）：一处在它那一道里，一道在它那一方里，一方在天下各方里。什么也没选着，at 是 -1
export function beside(idx, { realm = null, slice = null, cell = null }) {
  const list = cell ? cell.slice.cells : slice ? byCells(slice.realm.slices) : realm ? byCells(idx.realms.values()) : [];
  return { list, at: list.indexOf(cell || slice || realm) };
}

// 推近拉远时的层：与正式地图同一组远近界线（相对于全幅的倍数），留一道缓冲，免得在界线上来回跳
const SCOPE_CUT = 2000 / 1350, CELL_CUT = 2000 / 680, BAND = 0.04;
export function tierAt(k, level) {
  if (!Number.isFinite(k)) return level;
  if (k >= CELL_CUT * (level === 2 ? 1 - BAND : 1 + BAND)) return 2;
  if (k >= SCOPE_CUT * (level >= 1 ? 1 - BAND : 1 + BAND)) return 1;
  return 0;
}
