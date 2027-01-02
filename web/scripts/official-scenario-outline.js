'use strict';
// 一块块府州并成一方一方的外廓：先在像素上归到各方，再沿像素的角描界。两方之间的界是一条共用的线，减弯只减一回，两边才严丝合缝。
// 坐标是山河境的世界坐标（2100×1540），像素取一半大小。
const W = 2100 * 2, H = 1540 * 2, V = W + 1;
const CRUMB = 24;                             // 不足这么多像素的孤块（六个世界像素见方上下）并给四邻

function raster(areas) {
  const ids = new Uint16Array(W * H), xs = [];
  areas.forEach(({ owner, rings }) => {
    let lo = Infinity, hi = -Infinity;
    for (const ring of rings) for (const p of ring) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    for (let y = Math.max(0, Math.floor(lo * 2)); y <= Math.min(H - 1, Math.ceil(hi * 2)); y++) {
      const sy = (y + 0.5) / 2;
      xs.length = 0;
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, yi] = ring[i], [xj, yj] = ring[j];
          if ((yi > sy) !== (yj > sy)) xs.push(xi + (sy - yi) / (yj - yi) * (xj - xi));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil(xs[k] * 2 - 0.5)), b = Math.min(W - 1, Math.floor(xs[k + 1] * 2 - 0.5));
        if (b >= a) ids.fill(owner, y * W + a, y * W + b + 1);
      }
    }
  });
  return ids;
}

// 府州之间一两个像素的细缝：左右或上下都有主的，就近补上
function mend(ids) {
  for (let round = 0; round < 3; round++) {
    const next = [];
    for (let y = 1; y < H - 1; y++) {
      for (let i = y * W + 1, end = i + W - 2; i < end; i++) {
        if (ids[i]) continue;
        const l = ids[i - 1], r = ids[i + 1], u = ids[i - W], d = ids[i + W];
        if ((l && r) || (u && d)) next.push(i, l || u || r || d);
      }
    }
    if (!next.length) return;
    for (let k = 0; k < next.length; k += 2) ids[next[k]] = next[k + 1];
  }
}

// 碎屑：孤零零几个像素的块，并给挨着它最多的一家（一方总共只有这么点地的留着，不然它就从图上没了）
function sweep(ids) {
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H), whole = new Uint32Array(65536);
  for (const id of ids) whole[id]++;
  for (let s = 0; s < ids.length; s++) {
    if (seen[s]) continue;
    const id = ids[s], cells = [], near = new Map();
    let top = 0, n = 0;
    stack[top++] = s;
    seen[s] = 1;
    while (top) {
      const i = stack[--top], x = i % W;
      if (++n <= CRUMB) cells.push(i);
      for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= ids.length) continue;
        if (ids[j] !== id) { if (n <= CRUMB) near.set(ids[j], (near.get(ids[j]) || 0) + 1); }
        else if (!seen[j]) { seen[j] = 1; stack[top++] = j; }
      }
    }
    if (n > CRUMB || n === whole[id] || !near.size) continue;
    const to = [...near].sort((a, b) => b[1] - a[1])[0][0];
    for (const i of cells) ids[i] = to;
  }
}

// 减弯（Douglas–Peucker）：偏得不到 tol 的点去掉；自成一圈的先在最远处分成两半
function slim(pts, tol) {
  const last = pts.length - 1, keep = new Uint8Array(pts.length);
  keep[0] = keep[last] = 1;
  const cut = (from, to) => {
    const todo = [[from, to]];
    while (todo.length) {
      const [i, j] = todo.pop(), [x, y] = pts[i], dx = pts[j][0] - x, dy = pts[j][1] - y, len = Math.hypot(dx, dy);
      let far = tol, at = 0;
      for (let k = i + 1; k < j; k++) {
        const d = len ? Math.abs((pts[k][0] - x) * dy - (pts[k][1] - y) * dx) / len : Math.hypot(pts[k][0] - x, pts[k][1] - y);
        if (d > far) { far = d; at = k; }
      }
      if (at) { keep[at] = 1; todo.push([i, at], [at, j]); }
    }
  };
  if (pts[0][0] === pts[last][0] && pts[0][1] === pts[last][1]) {
    let mid = 0, far = 0;
    pts.forEach((p, k) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > far) { far = d; mid = k; } });
    keep[mid] = 1;
    cut(0, mid);
    cut(mid, last);
  } else cut(0, last);
  return pts.filter((_, k) => keep[k]);
}

// areas：[{ owner: 1…65535, rings: [[[x, y]…]…] }]，环照奇偶填（里面的环是孔）。出 Map（owner → 一圈圈外廓 [[x, y]…]，首尾不重）
function outlines(areas, tol = 0.7) {
  const ids = raster(areas);
  mend(ids);
  sweep(ids);
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : ids[y * W + x]);
  // 两边不同主的像素边，两端是像素的角；一个角上连着几条边
  const ends = new Map();
  const link = (a, b) => {
    for (const [p, q] of [[a, b], [b, a]]) { const l = ends.get(p); if (l) l.push(q); else ends.set(p, [q]); }
  };
  for (let y = 0; y <= H; y++) {
    for (let x = 0; x <= W; x++) {
      const id = at(x, y);
      if (y < H && id !== at(x - 1, y)) link(y * V + x, (y + 1) * V + x);
      if (x < W && id !== at(x, y - 1)) link(y * V + x, y * V + x + 1);
    }
  }
  // 三家相会的角（连着不止两条边）处断开，断成一段段
  const done = new Set(), key = (a, b) => (a < b ? a * 1e8 + b : b * 1e8 + a), lines = [];
  const walk = (a, b) => {
    const line = [a, b];
    done.add(key(a, b));
    while (ends.get(b).length === 2 && b !== line[0]) {
      const [p, q] = ends.get(b), n = p === line[line.length - 2] ? q : p;
      if (done.has(key(b, n))) break;
      done.add(key(b, n));
      line.push(n);
      b = n;
    }
    lines.push(line);
  };
  for (const knots of [true, false]) for (const [k, l] of ends) if (!knots || l.length !== 2) for (const n of l) if (!done.has(key(k, n))) walk(k, n);
  // 每一段两边各是谁：在它左边的顺着走，在它右边的倒着走，各自接成圈
  const from = new Map();
  const lay = (owner, a, b, pts) => {
    if (!owner) return;
    if (!from.has(owner)) from.set(owner, new Map());
    const m = from.get(owner);
    if (!m.has(a)) m.set(a, []);
    m.get(a).push({ b, pts });
  };
  for (const line of lines) {
    const [a, n] = line, b = line[line.length - 1], x = a % V, y = Math.floor(a / V), dx = n % V - x, dy = Math.floor(n / V) - y;
    const [left, right] = dy > 0 ? [at(x, y), at(x - 1, y)] : dy < 0 ? [at(x - 1, y - 1), at(x, y - 1)] : dx > 0 ? [at(x, y - 1), at(x, y)] : [at(x - 1, y), at(x - 1, y - 1)];
    const pts = slim(line.map((k) => [k % V / 2, Math.floor(k / V) / 2]), tol);
    lay(left, a, b, pts);
    lay(right, b, a, pts.slice().reverse());
  }
  const out = new Map();
  for (const [owner, m] of from) {
    const rings = [];
    for (const [a, list] of m) {
      while (list.length) {
        const ring = [];
        let leg = list.pop();
        ring.push(...leg.pts.slice(0, -1));
        while (leg.b !== a) { leg = m.get(leg.b).pop(); ring.push(...leg.pts.slice(0, -1)); }
        if (ring.length > 2) rings.push(ring);
      }
    }
    out.set(owner, rings);
  }
  return out;
}

module.exports = { outlines };
