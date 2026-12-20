// 剧本工坊 · 舆图章的草图与改划：空图上铺起始图，绘地、分设、并入时的可选之列。
// 只对舆图索引（adapter/workshop-atlas.js 的 index()）做事，不碰画面、不写稿子：
// 铺起始图回一道成批的绘地命令，照旧交引擎核、工作本一笔写进。

// 一张白纸：引擎自己起图时用的就是这一副（stageDraw 补的那一份），认得出是工坊画的图、可以绘地
export function blankMap() {
  return { regions: [], width: 1200, height: 720, source: 'tm-atlas', atlasSchema: 'tm-atlas/1' };
}

export const SEED_MAX = 24;
const round = (n) => Math.round(n * 1e4) / 1e4;

// 铺起始图：本卷每个势力先铺一块示意的地——名取它的都城（没写或撞了名，就叫「某某治所」），
// 各自成一道「某某辖境」。块排成错缝的几行，相邻的共一条曲折的界：共界上的点两边一模一样，
// 引擎据此认它们接壤。之后在图上分设、改名、勘界。只铺在一块州县也没有的图上。
export function seedPlan(idx) {
  const none = (why) => ({ operations: [], why });
  if (idx.cells.length) return none('图上已有州县：起始图只铺在空图上，这里请逐块绘地。');
  const facs = [...idx.factions.values()].filter((f) => !f.why).sort((a, b) => a.i - b.i);
  if (!facs.length) return none('这一卷还没有势力。州县要有归属：先到「势力」章立一方。');
  if (facs.length > SEED_MAX) return none('势力有 ' + facs.length + ' 个，起始图一回最多铺 ' + SEED_MAX + ' 块；请逐块绘地。');

  const used = new Set(facs.map((f) => f.name));   // 州县名不与势力名相混
  const names = facs.map((f) => {
    const cap = typeof f.f.capital === 'string' ? f.f.capital.trim() : '';
    let name = cap && cap.length <= 20 && !/[\u0000-\u001f\u007f]/.test(cap) && !used.has(cap) ? cap : f.name + '治所';
    for (let k = 2; used.has(name); k++) name = f.name + '治所' + k;
    used.add(name);
    return name;
  });
  const known = new Map();   // 已登记的同名省道就接着用
  for (const [key, list] of idx.registry) if (list.length === 1 && list[0].e && typeof list[0].e.name === 'string') known.set(list[0].e.name, key);

  const W = Number(idx.map.width) || 1200, H = Number(idx.map.height) || 720;
  const rings = bricks(facs.length, W, H);
  const operations = facs.map((f, n) => {
    const circuit = f.name + '辖境';
    const op = { kind: 'draw', id: '', name: names[n], ownerId: f.id, points: rings[n] };
    if (known.has(circuit)) op.circuitId = known.get(circuit); else op.circuitName = circuit;
    return op;
  });
  return { operations, why: '' };
}

// n 块排成 rows 行，相邻两行块数不同或错开半块，竖界不对齐；每条界由端点定出两个曲折的中间点。
// 回每块的外环（顺时针，首点不重复）
export function bricks(n, W, H) {
  const rows = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * H) / W))));
  const counts = Array.from({ length: rows }, (_, k) => Math.floor(n / rows) + (k < n % rows ? 1 : 0));
  const x0 = W * 0.07, x1 = W * 0.93, y0 = H * 0.09, y1 = H * 0.91;
  const rowH = (y1 - y0) / rows;
  const wiggle = (u, v, k) => { const s = Math.sin(u * 12.9898 + v * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s) - 0.5; };
  const lineY = (k, x) => {   // 第 k 条横界在 x 处的高度：上下两缘是图廓，中间的上下起伏
    const base = y0 + rowH * k;
    return k === 0 || k === rows ? base : round(base + rowH * 0.2 * wiggle(k, Math.round(x), 1));
  };
  // 每行的竖界：上端、下端的 x（下端斜出一点）。与上一行块数一样时错开三分之一块，竖界不连成一线
  const shifts = [];
  const verticals = counts.map((c, k) => {
    shifts[k] = k > 0 && counts[k - 1] === c && !shifts[k - 1] ? 0.32 : 0;
    const w = (x1 - x0) / c, out = [];
    for (let j = 1; j < c; j++) {
      const top = x0 + w * (j + shifts[k]) + w * 0.12 * wiggle(k, j, 2);
      out.push({ top: round(top), bottom: round(top + w * 0.16 * wiggle(k, j, 3)) });
    }
    return out;
  });
  // 一条横界上的点：图廓两端 + 上一行竖界的下端 + 这一行竖界的上端，挨太近的并成一个
  const gap = (x1 - x0) * 0.05;
  const lineXs = [];
  for (let k = 0; k <= rows; k++) {
    const xs = [x0, x1];
    const fromAbove = k > 0 ? verticals[k - 1].map((v) => v.bottom) : [];
    for (const x of fromAbove) xs.push(x);
    if (k < rows) {
      for (const v of verticals[k]) {
        const near = fromAbove.find((x) => Math.abs(x - v.top) < gap);
        if (near != null) v.top = near; else xs.push(v.top);
      }
    }
    lineXs.push([...new Set(xs)].sort((a, b) => a - b));
  }
  const vertex = (k, x) => [round(x), lineY(k, x)];
  // 一条界从 a 到 b：不论从哪头走，点位一样（端点按坐标排定次序再算），另一侧倒着用
  const edge = (a, b) => {
    if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) return edge(b, a).reverse();
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const amp = Math.min(len * 0.07, rowH * 0.08);
    const at = (t, k) => {
      const off = amp * 2 * wiggle(a[0] + b[0], a[1] + b[1], k);
      return [round(a[0] + dx * t - (dy / len) * off), round(a[1] + dy * t + (dx / len) * off)];
    };
    return [a, at(0.34, 4), at(0.67, 5), b];
  };
  const path = (pts) => {   // 依次走过一串顶点，各段补上中间点；回不含末点的一串
    const out = [];
    for (let i = 0; i + 1 < pts.length; i++) out.push(...edge(pts[i], pts[i + 1]).slice(0, -1));
    return out;
  };
  const rings = [];
  counts.forEach((c, k) => {
    const lefts = [x0].concat(verticals[k].map((v) => v.top)), rights = verticals[k].map((v) => v.top).concat([x1]);
    const lowL = [x0].concat(verticals[k].map((v) => v.bottom)), lowR = verticals[k].map((v) => v.bottom).concat([x1]);
    for (let j = 0; j < c; j++) {
      const top = lineXs[k].filter((x) => x >= lefts[j] && x <= rights[j]).map((x) => vertex(k, x));
      const bottom = lineXs[k + 1].filter((x) => x >= lowL[j] && x <= lowR[j]).map((x) => vertex(k + 1, x)).reverse();
      rings.push(path(top.concat([bottom[0]]))
        .concat(path(bottom.concat([top[0]]))));
    }
  });
  return rings;
}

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
