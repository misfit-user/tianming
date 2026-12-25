// 剧本工坊 · 舆图章的改划：绘地、分设、划地、并入时的可选之列。只对舆图索引（adapter/workshop-atlas.js 的 index()）做事，不碰画面、不写稿子。

// 绘地、分设时可选的省道：这一方名下、在省道登记里有唯一一条的
export function circuitChoices(idx, ownerId) {
  const out = [], seen = new Set();
  for (const s of idx.slices.values()) {
    if (s.owner !== ownerId || !s.registered || !s.circuit || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

// 划地、并入可选的四邻（rows 是引擎看过的四周，共界长的在前）：划地要有共界；并入要同属一方、登记作邻州（隔水相望的也算）。只读的不列
export function matesOf(rows, c, kind) {
  const listed = new Set((Array.isArray(c.r.neighbors) ? c.r.neighbors : []).map(String));
  return rows.filter((r) => !r.cell.why && listed.has(String(r.cell.id)) && (kind === 'merge' ? r.cell.owner === c.owner : r.line.length > 0));
}
