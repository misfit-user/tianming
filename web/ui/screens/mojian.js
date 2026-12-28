// 墨箭：行军线的形。一笔从旌脚起，先顿一顿，拖开了由细而粗，到头两边撇开成箭；起笔处带两丝飞白。
// 只算形，颜色、动静归样式（screens/mapmarks.css 的 .mk-route）。镜头动时每帧重算，手抖的偏差按路上的成数取，
// 图怎么移、怎么推，这一笔的样子不变。
import { rand, seedOf } from '../core/rand.js';

const f = (n) => n.toFixed(1);
const at = (p) => `${f(p[0])},${f(p[1])}`;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 手抖：十三个随机数，按成数插值
const tremble = (seed) => {
  const r = rand(seedOf(seed)), v = Array.from({ length: 13 }, () => r() * 2 - 1);
  return (t) => { const x = Math.max(0, Math.min(1, t)) * 12, i = Math.min(11, Math.floor(x)); return v[i] + (v[i + 1] - v[i]) * smooth(0, 1, x - i); };
};

// 沿路取点（屏上像素）。两点的弧一点（旧令没有路线的，中点往左手偏开两成；受阻的不弧，直指挡路那块）；
// 多点的沿路走——过各块治所两两连线的中点连二次曲线，线穿过各块而不在治所上折角
export function walk(p, arc) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], legs = [];
  if (arc || p.length < 3) {
    const a = p[0], b = p[p.length - 1], k = arc ? 0.2 : 0, m = mid(a, b);
    legs.push([a, [m[0] - (b[1] - a[1]) * k, m[1] + (b[0] - a[0]) * k], b]);
  } else {
    let from = p[0];
    for (let i = 1; i < p.length - 1; i++) { const to = mid(p[i], p[i + 1]); legs.push([from, p[i], to]); from = to; }
    legs.push([from, mid(from, p[p.length - 1]), p[p.length - 1]]);
  }
  const out = [legs[0][0]];
  for (const [a, c, b] of legs) for (let i = 1; i <= 16; i++) { const t = i / 16, s = 1 - t; out.push([s * s * a[0] + 2 * s * t * c[0] + t * t * b[0], s * s * a[1] + 2 * s * t * c[1] + t * t * b[1]]); }
  return out;
}

// 一笔：line 沿路的点，u 一字宽（像素），seed 定手抖；stop 受阻——不撇箭头，收在一道横杠上
// → { ink 墨形, way 笔心那条线（队伍沿它走）}；太短的不画，给空串
export function stroke(line, { u = 16, seed = '', stop = false } = {}) {
  const none = { ink: '', way: '' };
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const full = run[run.length - 1], from = u * 0.5, L = full - from - u * 0.2;      // 离旌脚让半字；尖不压到治所上
  if (!(L > u * 1.1)) return none;
  // 路上 s 处的点与左手法向
  const spot = (s) => {
    const d = Math.max(0, Math.min(full, from + s));
    let i = 1; while (i < run.length - 1 && run[i] < d) i++;
    const t = (d - run[i - 1]) / (run[i] - run[i - 1] || 1), a = line[i - 1], b = line[i], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, nx: (b[1] - a[1]) / n, ny: -(b[0] - a[0]) / n };
  };
  const off = (s, w) => { const q = spot(s); return [q.x + q.nx * w, q.y + q.ny * w]; };
  const shake = tremble(seed), shake2 = tremble(`${seed}·`);
  const fat = Math.min(u * 0.27, L * 0.075);                                         // 最粗处的半宽
  const head = stop ? 0 : Math.min(u * 1.25, L * 0.42), neck = L - head;
  const half = (s, j) => fat * (0.3 + 0.7 * smooth(0, 0.8, s / neck) + 0.34 * Math.exp(-((s / (u * 0.4)) ** 2))) * (1 + 0.17 * j(s / L));
  const n = Math.max(6, Math.min(48, Math.round(neck / 7))), left = [], right = [];
  for (let i = 0; i <= n; i++) { const s = (neck * i) / n; left.push(off(s, half(s, shake))); right.push(off(s, -half(s, shake2))); }
  const curve = (pts) => { let d = ''; for (let i = 1; i < pts.length - 1; i++) d += ` Q${at(pts[i])} ${f((pts[i][0] + pts[i + 1][0]) / 2)},${f((pts[i][1] + pts[i + 1][1]) / 2)}`; return `${d} L${at(pts[pts.length - 1])}`; };
  // 起笔是散开的：左右两尖伸出一点，当中凹进
  const butt = [off(-u * 0.16, -fat * 0.42), off(u * 0.05, -fat * 0.08), off(-u * 0.07, fat * 0.3)];
  let tip;
  if (stop) {
    const w = u * 0.66, t = u * 0.13;
    tip = ` L${at(off(L - t, w * 0.92))} Q${at(off(L, w * 1.12))} ${at(off(L + t, w))} L${at(off(L + t * 1.2, -w * 0.9))} Q${at(off(L, -w * 1.08))} ${at(off(L - t, -w))} L${at(right[n])}`;
  } else {
    // 两撇一长一短，内沿收成燕尾，外沿微微内凹
    const w = Math.min(u * 0.62, head * 0.56), a = 1 + 0.1 * shake(0.5), b = 0.88 + 0.1 * shake2(0.5);
    tip = ` Q${at(off(neck - head * 0.06, fat * 1.5))} ${at(off(neck - head * 0.26, w * a))} Q${at(off(neck + head * 0.4, w * 0.36))} ${at(off(L, 0))}`
      + ` Q${at(off(neck + head * 0.4, -w * 0.34))} ${at(off(neck - head * 0.2, -w * b))} Q${at(off(neck - head * 0.04, -fat * 1.4))} ${at(right[n])}`;
  }
  let ink = `M${at(left[0])}${curve(left)}${tip}${curve([...right].reverse())} L${butt.map(at).join(' L')} Z`;
  // 飞白：笔里两丝没着墨的细缝（样式用 evenodd 镂空）
  const dry = Math.min(neck * 0.42, u * 4);
  if (fat > 2.2) for (const [o, s0, s1] of [[0.34, 0.1, 0.86], [-0.3, 0.02, 0.6]]) {
    const a = dry * s0, b = dry * s1, w = fat * 0.13, m = (a + b) / 2;
    const y = (s) => half(s, shake) * o;
    ink += ` M${at(off(a, y(a)))} Q${at(off(m, y(m) + w * 2))} ${at(off(b, y(b)))} Q${at(off(m, y(m) - w * 2))} ${at(off(a, y(a)))} Z`;
  }
  const way = [];
  for (let i = 0, k = Math.max(3, Math.round(neck / 12)); i <= k; i++) way.push(off(u * 0.4 + (neck - u * 0.4) * (i / k), 0));
  return { ink, way: `M${way.map(at).join(' L')}` };
}
