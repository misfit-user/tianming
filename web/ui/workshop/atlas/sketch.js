// 剧本工坊 · 舆图章的改划：绘地、分设、并入时的可选之列。只对舆图索引（adapter/workshop-atlas.js 的 index()）做事，不碰画面、不写稿子。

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

// 并入的去处：四邻里同属一方、可改的州县
export function mergeTargets(idx, c) {
  const out = [];
  for (const id of Array.isArray(c.r.neighbors) ? c.r.neighbors : []) {
    const list = idx.byId.get(id) || [];
    const t = list.length === 1 ? list[0] : null;
    if (t && t !== c && !t.why && t.owner === c.owner && !out.includes(t)) out.push(t);
  }
  return out;
}
