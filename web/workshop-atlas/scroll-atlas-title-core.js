/* Geographic lettering from the deployed new-UI map tree. Pure layout only.
 * Source: web/ui/scene/map/{labels,politics,terrain}.js, verified fd085c47,
 * corresponding map tree 3c8bd266. No THREE, scene, controls or path data writes. */
(function(g,create){
 'use strict';
 const l=create();
 if(typeof module==='object'&&module.exports)module.exports=l;
 else g.TMAtlasTitleCore=l;
})(typeof self==='object'?self:globalThis,function(){
 'use strict';
 const W=2100,H=1540;
// 题名：势力全名去掉括注；少数太长或俗称另有通名的照表。剧本地图上的 shortName 是图上小标用的一两字缩写（「察哈」「喀尔」），不拿来题名
function realmTitle(name) {
  const n = String(name || '');
  if (SHORT[n]) return SHORT[n];
  const parts = n.replace(/[（(][^）)]*[）)]/g, '').split('·').map((s) => s.trim());
  // 「唐·魏博镇」：前头一字是所属朝代，题后半（藩镇）；「播州土司·杨氏」题前半
  if (parts.length > 1 && [...parts[0]].length === 1 && parts[1]) return parts[1];
  // 「唐朝廷」→ 大唐
  const court = /^(.)朝廷$/.exec(parts[0]);
  if (court) return `大${court[1]}`;
  return parts[0] || n;
}
const SHORT = { '明朝廷': '大明', '荷兰·台海(东印度公司)': '荷兰', '西班牙·马尼拉': '西班牙', '大越黎郑阮格局': '大越', '虾夷地与松前氏': '虾夷', '吐鲁番诸伯克': '吐鲁番', '野人女真诸部': '野人女真', '葡萄牙·澳门': '澳门', '瓦刺诸部': '瓦剌' };
// 府州题名：去括注；名前冠了本省名以示区别的（南直隶太平府、江西建昌府）图上去掉省名——落在哪一省一看便知
function prefTitle(r) {
  const strip = (s) => String(s || '').replace(/[（(][^）)]*[）)]/g, '').trim();
  let n = strip(r.name);
  const c = strip(r.circuit);
  if (c && n.startsWith(c)) {
    const rest = n.slice(c.length);
    if ([...rest].length >= 2 && /[府州司卫]$/.test(rest)) n = rest;
  }
  return n || String(r.name || '');
}
// 省道题名：去括注；括注前那段就是势力名的（「后金（盛京辽沈）」）取括注里头一段
function circuitTitle(name, realmName) {
  const n = String(name || '');
  const base = n.replace(/[（(][^）)]*[）)]/g, '').trim();
  const inner = (n.match(/[（(]([^）)]*)[）)]/) || [])[1] || '';
  const realm = String(realmName || '').replace(/[（(][^）)]*[）)]/g, '').split('·')[0].trim();
  if (inner && (!base || base === realm)) return inner.split(/[·、，,]/)[0].trim() || base || n;
  return base || n;
}

const KIND = {
  realm:   { k: 0, ink: [0.13, 0.10, 0.07], halo: [0.95, 0.92, 0.84, 0.42], px: [9, 13, 420, 520] },
  sole:    { k: 1, ink: [0.13, 0.10, 0.07], halo: [0.95, 0.92, 0.84, 0.42], px: [9, 13, 420, 520] },
  circuit: { k: 2, ink: [0.17, 0.12, 0.08], halo: [0.95, 0.92, 0.84, 0.45], px: [9, 12, 220, 280] },
  pref:    { k: 3, ink: [0.16, 0.12, 0.08], halo: [0.96, 0.93, 0.85, 0.7], px: [8.5, 11, 64, 90] },
  seat:    { k: 4, ink: [0.09, 0.06, 0.03], halo: [0.97, 0.94, 0.86, 0.75], px: [8, 10.5, 72, 100] },
  capital: { k: 5, ink: [0.50, 0.12, 0.07], halo: [0.97, 0.94, 0.86, 0.75], px: [8, 10.5, 72, 100] },
  riverBig:   { k: 6, ink: [0.17, 0.35, 0.41], halo: [0.94, 0.94, 0.88, 0.65], px: [8.5, 11, 60, 80] },
  riverSmall: { k: 7, ink: [0.17, 0.35, 0.41], halo: [0.94, 0.94, 0.88, 0.75], px: [8.5, 11, 60, 80] }
};
const KINDS = Object.values(KIND).sort((a, b) => a.k - b.k);
// 字号、字距（世界像素）：kT 取宽窄的几成、kL 取长短的几成；spread 字铺开占长轴几成，maxAdv 字距最多几个字宽；bend 弯的上限；snap 长宽比不到此数的一律横写
const RULE = {
  realm:   { kT: 0.55, kL: 0.8, min: 11, max: 88, spread: 0.7, maxAdv: 2.6, bend: 0.45, snap: 1.35, steep: 58 },
  circuit: { kT: 0.4, kL: 0.8, min: 5.5, max: 44, spread: 0.6, maxAdv: 2.0, bend: 0.4, snap: 1.35, steep: 58 },
  pref:    { kT: 0.38, kL: 0.9, min: 2.7, max: 6.2, spread: 0, maxAdv: 1.06, bend: 0.25, snap: 1.8, steep: 62, tilt: 30 }
};

const BINS = 40;
function analyze(grid, gw, gh, count, orient) {
  const n = gw * gh;
  const lab = new Int32Array(n), par = new Int32Array(n + 1);
  let next = 1;
  const find = (a) => { let r = a; while (par[r] !== r) r = par[r]; while (par[a] !== r) { const nx = par[a]; par[a] = r; a = nx; } return r; };
  for (let y = 0, i = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++, i++) {
      const g = grid[i];
      if (g < 0) continue;
      const l = x > 0 && grid[i - 1] === g ? lab[i - 1] : 0;
      const u = y > 0 && grid[i - gw] === g ? lab[i - gw] : 0;
      if (l && u) {
        if (l !== u) { const a = find(l), b = find(u); if (a !== b) { if (a < b) par[b] = a; else par[a] = b; } }
        lab[i] = l;
      } else if (l || u) lab[i] = l || u;
      else { par[next] = next; lab[i] = next++; }
    }
  }
  const root = new Int32Array(next);
  for (let l = 1; l < next; l++) root[l] = find(l);
  const area = new Float64Array(next), sx = new Float64Array(next), sy = new Float64Array(next);
  const sxx = new Float64Array(next), syy = new Float64Array(next), sxy = new Float64Array(next);
  for (let y = 0, i = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++, i++) {
      if (!lab[i]) continue;
      const r = root[lab[i]];
      lab[i] = r;
      area[r]++; sx[r] += x; sy[r] += y; sxx[r] += x * x; syy[r] += y * y; sxy[r] += x * y;
    }
  }
  // 每组取面积最大的一块（海岛、飞地不题）
  const best = new Int32Array(count), bestA = new Float64Array(count);
  const groupOfRoot = new Int32Array(next).fill(-1);
  for (let i = 0; i < n; i++) if (lab[i] && groupOfRoot[lab[i]] < 0) groupOfRoot[lab[i]] = grid[i];
  for (let r = 1; r < next; r++) {
    const g = groupOfRoot[r];
    if (g >= 0 && area[r] > bestA[g]) { bestA[g] = area[r]; best[g] = r; }
  }
  const shapes = new Array(count).fill(null);
  for (let g = 0; g < count; g++) {
    const r = best[g];
    if (!r) continue;
    const a = area[r], mx = sx[r] / a, my = sy[r] / a;
    const cxx = sxx[r] / a - mx * mx, cyy = syy[r] / a - my * my, cxy = sxy[r] / a - mx * my;
    const th0 = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
    const tr = (cxx + cyy) / 2, det = Math.sqrt(Math.max(0, ((cxx - cyy) / 2) ** 2 + cxy * cxy));
    const elong = Math.sqrt((tr + det) / Math.max(tr - det, 1e-6));
    const o = orient(g, elong, th0 * 180 / Math.PI);
    let dir = [Math.cos(o.theta), Math.sin(o.theta)];
    if (o.vertical ? dir[1] < 0 : dir[0] < 0) dir = [-dir[0], -dir[1]];
    const vt = dir[0] * dir[0] * cxx + 2 * dir[0] * dir[1] * cxy + dir[1] * dir[1] * cyy;
    const sd = Math.sqrt(Math.max(vt, 0.25));
    shapes[g] = { area: a, mx, my, dir, vertical: o.vertical, t0: -2.6 * sd, dt: 5.2 * sd / BINS, cnt: new Float32Array(BINS), sum: new Float32Array(BINS) };
  }
  for (let y = 0, i = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++, i++) {
      const r = lab[i];
      if (!r) continue;
      const g = grid[i];
      if (best[g] !== r) continue;
      const s = shapes[g], dx = x - s.mx, dy = y - s.my;
      const t = dx * s.dir[0] + dy * s.dir[1];
      const b = Math.max(0, Math.min(BINS - 1, Math.floor((t - s.t0) / s.dt)));
      s.cnt[b]++;
      s.sum[b] += -dx * s.dir[1] + dy * s.dir[0];
    }
  }
  return shapes;
}

// 一组的字：沿形势中线（缓弯的抛物线）把 n 个字铺开。scale 一格合几世界像素。出 { glyphs: [{ x, y, rot }], size }（世界坐标）
function curveText(sh, n, rule, scale, sizeMul = 1) {
  const { cnt, sum, t0, dt } = sh;
  let tot = 0, maxC = 0;
  for (let b = 0; b < BINS; b++) { tot += cnt[b]; maxC = Math.max(maxC, cnt[b]); }
  if (!tot) return null;
  let acc = 0, mid = 0;
  for (let b = 0; b < BINS; b++) { acc += cnt[b]; if (acc >= tot / 2) { mid = b; break; } }
  // 中段连着够宽的那一截（宽不及最宽处三成的两头不算）
  let lo = mid, hi = mid;
  const cut = 0.3 * maxC;
  while (lo > 0 && cnt[lo - 1] >= cut) lo--;
  while (hi < BINS - 1 && cnt[hi + 1] >= cut) hi++;
  const tc = t0 + (lo + hi + 1) / 2 * dt, L = (hi - lo + 1) * dt;
  let T = 0, wsum = 0;
  for (let b = lo; b <= hi; b++) { T += cnt[b] * cnt[b] / dt; wsum += cnt[b]; }
  T /= wsum;
  // 中线：各段的中点按段内格数加权，拟 s = a·t² + b·t + c（t 自 tc 起算）
  let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, Y0 = 0, Y1 = 0, Y2 = 0;
  for (let b = lo; b <= hi; b++) {
    const w = cnt[b];
    if (!w) continue;
    const t = t0 + (b + 0.5) * dt - tc, y = sum[b] / w, t2 = t * t;
    S0 += w; S1 += w * t; S2 += w * t2; S3 += w * t2 * t; S4 += w * t2 * t2;
    Y0 += w * y; Y1 += w * t * y; Y2 += w * t2 * y;
  }
  const det3 = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  const M = [S4, S3, S2, S3, S2, S1, S2, S1, S0];
  const D = det3(M);
  let qa = 0, qb = 0, qc = Y0 / S0;
  if (Math.abs(D) > 1e-9 * Math.max(1, S4 * S2 * S0)) {
    qa = det3([Y2, S3, S2, Y1, S2, S1, Y0, S1, S0]) / D;
    qb = det3([S4, Y2, S2, S3, Y1, S1, S2, Y0, S0]) / D;
    qc = det3([S4, S3, Y2, S3, S2, Y1, S2, S1, Y0]) / D;
  }
  // 弯不过限：两头的斜率比中间多不过 bend；限了弯就按剩下的重拟直线部分
  const amax = rule.bend / Math.max(L, 1);
  if (Math.abs(qa) > amax) {
    qa = Math.sign(qa) * amax;
    const r0 = Y0 - qa * S2, r1 = Y1 - qa * S3, dd = S0 * S2 - S1 * S1;
    qb = Math.abs(dd) > 1e-9 ? (S0 * r1 - S1 * r0) / dd : 0;
    qc = (r0 - qb * S1) / S0;
  }
  qb = Math.max(-0.3, Math.min(0.3, qb));
  // 字号：宽窄、长短各给一个上限，取小的
  const Tw = T * scale, Lw = L * scale;
  const size = Math.max(rule.min, Math.min(rule.max, Tw * rule.kT, Lw * rule.kL / (1.06 * n - 0.06))) * sizeMul;
  const adv = n > 1 ? Math.max(size * 1.06, Math.min(size * rule.maxAdv, (Lw * rule.spread - size) / (n - 1))) : 0;
  // 弧长换 t：从中点往两头量
  const slope = (t) => 2 * qa * t + qb;
  const arcT = (u) => {
    const target = Math.abs(u) / scale, sg = Math.sign(u), h = Math.max(target / 40, 1e-3);
    let t = 0, len = 0;
    while (len < target) { const ds = Math.hypot(1, slope(t + sg * h / 2)) * h; if (len + ds > target) { t += sg * h * (target - len) / ds; break; } len += ds; t += sg * h; }
    return t;
  };
  const [dx, dy] = sh.dir, nx = -dy, ny = dx;
  const glyphs = [];
  for (let i = 0; i < n; i++) {
    const t = arcT((i - (n - 1) / 2) * adv);
    const s = qa * t * t + qb * t + qc, tt = tc + t;
    const px = sh.mx + dx * tt + nx * s, py = sh.my + dy * tt + ny * s;
    const k = slope(t), tx = dx + nx * k, ty = dy + ny * k;
    const phi = Math.atan2(ty, tx);
    // 竖写的字只随行斜一半（竖排的字大致正立才好认）
    glyphs.push({ x: (px + 0.5) * scale, y: (py + 0.5) * scale, rot: sh.vertical ? (phi - Math.PI / 2) * 0.5 : phi });
  }
  return { glyphs, size };
}

// 定向：长宽比不到 snap 的横写；长轴陡过 steep 度竖写；府州横写时斜不过 tilt 度
const orientBy = (rule, chars) => (g, elong, deg) => {
  if (elong < rule.snap) return { theta: 0, vertical: false };
  if (Math.abs(deg) > rule.steep && (chars ? chars(g) : 2) > 1) return { theta: deg * Math.PI / 180, vertical: true };
  const lim = rule.tilt ?? 90;
  return { theta: Math.max(-lim, Math.min(lim, deg)) * Math.PI / 180, vertical: false };
};

// 相撞：字当圆盘（半径约半个字宽），按格子分桶
function collider(cell = 12) {
  const buckets = new Map();
  const key = (i, j) => i * 4096 + j;
  const each = (x, y, r, fn) => {
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) {
      for (let j = Math.floor((y - r) / cell); j <= Math.floor((y + r) / cell); j++) if (fn(key(i, j)) === false) return false;
    }
    return true;
  };
  return {
    free(glyphs, r) {
      return glyphs.every((g) => each(g.x, g.y, r, (k) => !(buckets.get(k) || []).some((o) => Math.hypot(o.x - g.x, o.y - g.y) < o.r + r)));
    },
    add(glyphs, r) {
      for (const g of glyphs) {
        const d = { x: g.x, y: g.y, r };
        each(g.x, g.y, r, (k) => { if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(d); });
      }
    }
  };
}

const ringsOf = (region) => (region.rings && region.rings.length ? region.rings : region.poly && region.poly.length >= 3 ? [region.poly] : []);

// 府州编号图：自己做扫描线填充（奇偶规则，各环一起算：多块各自填上、孔留空），不经 Canvas 的抗锯齿，编号逐像素准确。0 表示不属任何府州
function regionIdMap(regions, scale = 2) {
  const w = W * scale, h = H * scale;
  const ids = new Uint16Array(w * h);
  const xs = [];
  regions.forEach((region, index) => {
    const id = index + 1;
    const rings = ringsOf(region);
    if (!rings.length) return;
    let minY = Infinity, maxY = -Infinity;
    for (const pts of rings) for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
    const y0 = Math.max(0, Math.floor(minY * scale)), y1 = Math.min(h - 1, Math.ceil(maxY * scale));
    for (let y = y0; y <= y1; y++) {
      const sy = (y + 0.5) / scale;
      xs.length = 0;
      for (const pts of rings) {
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i], [xj, yj] = pts[j];
          if ((yi > sy) !== (yj > sy)) xs.push(xi + (sy - yi) / (yj - yi) * (xj - xi));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k] * scale - 0.5)), xb = Math.min(w - 1, Math.floor(xs[k + 1] * scale - 0.5));
        for (let x = xa; x <= xb; x++) ids[y * w + x] = id;
      }
    }
  });
  return { data: ids, width: w, height: h };
}

// 补缝：剧本的府州轮廓是旧描的，沿海常比舆图的海岸线缩进几像素（苏北、山东、辽西），相邻两府之间也偶有细缝——
// 这些陆上没有府州的小块远看成了一片片无主的素纸。小于 maxArea（世界像素）、不挨图边、挨着府州的这种小块，
// 按最近的府州补上（编号图上就地改；不动剧本数据）。印度、西伯利亚这类大片无主之地不动
function fillSlivers(ids, landAt, maxArea = 1500) {
  const s = ids.width / W, half = s >> 1, iw = ids.width, data = ids.data, N = W * H;
  // mark：1 陆上无府州、2 已走过；region：该像素有府州
  const mark = new Uint8Array(N), region = new Uint8Array(N);
  for (let y = 0, i = 0; y < H; y++) {
    const row = (y * s + half) * iw + half;
    for (let x = 0; x < W; x++, i++) {
      if (data[row + x * s]) region[i] = 1;
      else if (landAt(x + 0.5, y + 0.5) > 0.5) mark[i] = 1;
    }
  }
  const flag = new Uint8Array(iw * ids.height);
  const list = new Int32Array(N);
  let filled = 0;
  for (let start = 0; start < N; start++) {
    if (mark[start] !== 1) continue;
    let n = 0, head = 0, edge = false, nearRegion = false;
    list[n++] = start;
    mark[start] = 2;
    while (head < n) {
      const i = list[head++], x = i % W;
      if (x === 0 || x === W - 1 || i < W || i >= N - W) { edge = true; continue; }
      let j = i - 1; if (mark[j] === 1) { mark[j] = 2; list[n++] = j; } else if (region[j]) nearRegion = true;
      j = i + 1; if (mark[j] === 1) { mark[j] = 2; list[n++] = j; } else if (region[j]) nearRegion = true;
      j = i - W; if (mark[j] === 1) { mark[j] = 2; list[n++] = j; } else if (region[j]) nearRegion = true;
      j = i + W; if (mark[j] === 1) { mark[j] = 2; list[n++] = j; } else if (region[j]) nearRegion = true;
    }
    if (edge || !nearRegion || n > maxArea) continue;
    filled += n;
    for (let k = 0; k < n; k++) {
      const x = list[k] % W, y = (list[k] / W) | 0;
      for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const q = (y * s + dy) * iw + x * s + dx; if (!data[q]) flag[q] = 1; }
    }
  }
  if (!filled) return 0;
  // 由四周府州往缝里一格一格长（宽度优先），各处归最近的府州
  const M = flag.length;
  let queue = [];
  for (let q = iw; q < M - iw; q++) {
    if (flag[q] !== 1) continue;
    for (const r of [q - 1, q + 1, q - iw, q + iw]) if (data[r] && !flag[r]) { queue.push(r); flag[r] = 2; }
  }
  while (queue.length) {
    const next = [];
    for (const q of queue) {
      for (const r of [q - 1, q + 1, q - iw, q + iw]) {
        if (r < 0 || r >= M || flag[r] !== 1 || data[r]) continue;
        data[r] = data[q];
        flag[r] = 2;
        next.push(r);
      }
    }
    queue = next;
  }
  return filled;
}

  function avoidSeat(lay, [sx, sy], k, vertical) {
    const icon = k === 2 ? 4.2 : k === 1 ? 3.3 : 2.6, h = lay.size / 2, gap = k ? 4.5 : 0.5;
    const hit = lay.glyphs.some((g) => Math.abs(g.x - sx) < h + icon * 0.55 && g.y + h > sy - icon * 1.35 && g.y - h < sy + gap);
    if (!hit) return;
    if (vertical) {
      const dx = sx + icon * 0.6 + gap - Math.min(...lay.glyphs.map((g) => g.x - h));
      for (const g of lay.glyphs) g.x += dx;
    } else {
      const dy = sy + gap - Math.min(...lay.glyphs.map((g) => g.y - h));
      for (const g of lay.glyphs) g.y += dy;
    }
  }

  function settleCenters(regions,ids,landOf) {
    const own = (k, x, y) => {
      const ix = Math.floor(x * 2), iy = Math.floor(y * 2);
      return ix >= 0 && iy >= 0 && ix < ids.width && iy < ids.height && ids.data[iy * ids.width + ix] === k + 1;
    };
    const inland = (x, y, r) => landOf(x + r, y) > 0.5 && landOf(x - r, y) > 0.5 && landOf(x, y + r) > 0.5 && landOf(x, y - r) > 0.5;
    const ok = (k, x, y) => own(k, x, y) && landOf(x, y) > 0.5 && inland(x, y, 1.2) && inland(x, y, 2.4);
    regions.forEach((r, k) => {
      if (!r.center || ok(k, r.center[0], r.center[1])) return;
      const [cx, cy] = r.center;
      for (let rad = 0.5; rad <= 24; rad += 0.5) {
        let best = null;
        const n = Math.max(8, Math.round(rad * 12));
        for (let j = 0; j < n; j++) {
          const a = j / n * Math.PI * 2, x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
          if (ok(k, x, y)) { best = [x, y]; break; }
        }
        if (best) { r.center = [Math.round(best[0] * 100) / 100, Math.round(best[1] * 100) / 100]; return; }
      }
    });
  }

 const fadeBy=(d,a,b)=>Math.max(0,Math.min(1,(d-a)/(b-a)));
 function weight(d,k){
   const realm=fadeBy(d,1330,1430),near=fadeBy(d,620,720),far=1-fadeBy(d,1270,1370);
   return k===0?.92*realm:k===1?.92*near:k===2?.90*Math.min(near,far):1-fadeBy(d,600,700);
 }
 function visible(px,k){
   const [lo,ok,hi,stop]=KINDS[k].px;
   const smooth=(a,b)=>{const u=fadeBy(px,a,b);return u*u*(3-2*u);};
   return smooth(lo,ok)*(1-smooth(hi,stop));
 }
 // Input only includes live map geometry and the names it actually represents.
 // Projected instances use the formal earth mask. A custom map gets its own
 // coordinate sheet with no geographic mask and no guessed administrative data.
 function layout(rows,lands,mode){
   if(!rows.length)return [];
   const ids=regionIdMap(rows,2), out=[];
   const landAt=(x,y)=>{
     if(!lands)return 1;
     const u=Math.min(ids.width-1,Math.max(0,Math.floor(x*2)));
     const v=Math.min(ids.height-1,Math.max(0,Math.floor(y*2)));
     const p=v*ids.width+u;
     return (lands[p>>3]>>(p&7))&1;
   };
   if(lands&&mode==='formal'){
     fillSlivers(ids,landAt);
     // Each row belongs only to this pure title job; no editor record is changed.
     const seats=rows.map(({center})=>({center}));
     settleCenters(seats,ids,landAt);
     rows=rows.map((r,i)=>({...r,center:seats[i].center}));
   }
   const realmSlots=new Map(),circuitSlots=new Map(),realms=[],circuits=[];
   const rOf=new Int32Array(rows.length).fill(-1),cOf=new Int32Array(rows.length).fill(-1);
   for(let i=0;i<rows.length;i++){
     // 没有主的地不题势力名；写着省道的，省道名照题（a 为 -1）
     const r=rows[i],free=!r.owner||r.owner==='unowned';if(free&&!r.circuit)continue;
     let a=free?-1:realmSlots.get(r.owner);
     if(a===undefined){a=realms.length;realmSlots.set(r.owner,a);realms.push({key:r.owner,text:[...realmTitle(r.realm)],labels:0,slot:r.slot});}
     let b=circuitSlots.get(r.scope);
     if(b===undefined){
       b=circuits.length;circuitSlots.set(r.scope,b);
       circuits.push({key:r.scope,text:[...circuitTitle(r.circuit,free?'':r.realm)],realm:a,slot:r.slot});
       if(!free)realms[a].labels++;
     }
     rOf[i]=a;cOf[i]=b;
   }
   const buildGrid=(unit)=>{
     const gw=W/unit,gh=H/unit,grid=new Int32Array(gw*gh).fill(-1);
     for(let y=0,i=0;y<gh;y++)for(let x=0;x<gw;x++,i++){
       const wx=x*unit+unit/2,wy=y*unit+unit/2;
       if(landAt(wx,wy))grid[i]=ids.data[Math.floor(wy*2)*ids.width+Math.floor(wx*2)]-1;
     }
     return {gw,gh,grid};
   };
   const {gw,gh,grid}=buildGrid(2);
   const byGroup=of=>Int32Array.from(grid,x=>x>=0?of[x]:-1);
   if(realms.length){
     const shapes=analyze(byGroup(rOf),gw,gh,realms.length,orientBy(RULE.realm,g=>realms[g].text.length));
     realms.forEach((r,g)=>{
       const sh=shapes[g];if(!sh||sh.area*4<300||!r.text.length)return;
       const q=curveText(sh,r.text.length,RULE.realm,2);
       if(q)out.push({k:r.labels>1?0:1,key:r.key,slot:r.slot,text:r.text.join(''),...q});
     });
   }
   if(circuits.length){
     const grouped=Int32Array.from(cOf,c=>c>=0&&(circuits[c].realm<0||realms[circuits[c].realm].labels>1)?c:-1);
     const shapes=analyze(byGroup(grouped),gw,gh,circuits.length,orientBy(RULE.circuit,g=>circuits[g].text.length));
     circuits.forEach((r,g)=>{
       const sh=shapes[g];if(!sh||sh.area*4<60||!r.text.length)return;
       const q=curveText(sh,r.text.length,RULE.circuit,2);
       if(q)out.push({k:2,key:r.key,slot:r.slot,text:r.text.join(''),...(r.realm<0?{free:true}:{}),...q});
     });
   }
   const p=buildGrid(1),chars=rows.map(r=>[...prefTitle(r)]);
   const shapes=analyze(p.grid,p.gw,p.gh,rows.length,orientBy(RULE.pref,g=>chars[g].length));
   const order=rows.map((_,i)=>i).filter(i=>shapes[i]&&chars[i].length)
     .sort((a,b)=>rows[b].rank-rows[a].rank||shapes[b].area-shapes[a].area);
   const hits=collider(12);
   for(const i of order){
     const r=rows[i],k=r.rank,sh=shapes[i];
     const rule=k?{...RULE.pref,min:k===2?4.2:3.4,max:RULE.pref.max*1.12}:RULE.pref;
     for(const m of [1,.84,.7]){
       const q=curveText(sh,chars[i].length,rule,1,m);
       if(!q||q.size<2.2)break;
       if(r.center)avoidSeat(q,r.center,k,sh.vertical);
       // An orthographic sheet has no relief parallax: clearance compares
       // projected glyph positions, not the game's oblique camera lift.
       const rad=q.size*.6;
       if(!hits.free(q.glyphs,rad))continue;
       hits.add(q.glyphs,rad);
       out.push({k:k===2?5:k===1?4:3,key:r.slot,slot:r.slot,text:chars[i].join(''),...q});
       break;
     }
   }
   return out;
 }
 return Object.freeze({layout,regionIdMap,weight,visible,realmTitle,prefTitle,circuitTitle,KINDS});
});
