// 一笔圈：朱笔蘸饱了起笔，逆着走一圈，收笔处与起笔搭上、拖出一点飞白。圈到几成，就是事情办到几成。
// 一圈分作几十小段，粗细按提按走，一段一段洇出来：只动 opacity、时刻都先排好，主线程忙着，圈照样一点一点往前画。
import { h } from '../../core/dom.js';

const NS = 'http://www.w3.org/2000/svg', W = 220, H = 100, N = 44;
// 圈的走法：自右上起笔，往左、往下、往右、回到上头，末一段搭过起笔处
const TRACE = (() => {
  const ZI = [[139, 13], [98, 6.5], [47, 9], [21, 25], [6, 37], [7, 62], [27, 78], [52, 94], [118, 97], [166, 89], [205, 82], [218, 62], [208, 41], [196, 17], [134, 5], [66, 17]], out = [];
  for (let s = 0; s < 5; s++) {
    const [a, b, c, d] = ZI.slice(s * 3, s * 3 + 4);
    for (let i = s ? 1 : 0; i <= 24; i++) { const t = i / 24, u = 1 - t; out.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])); }
  }
  return out;
})();
// 提按：起笔顿一下，转弯处稍重，末了提起来收尖
const press = (k) => 2.3 + 1.5 * Math.exp(-((k / .045) ** 2)) + .9 * Math.sin(k * Math.PI * 2.1 + .5) ** 2 - 1.9 * Math.max(0, (k - .86) / .14) ** 1.5;
const LEN = TRACE.reduce((a, p, i) => { a.push(i ? a[i - 1] + Math.hypot(p[0] - TRACE[i - 1][0], p[1] - TRACE[i - 1][1]) : 0); return a; }, []);
const at = (k) => { const want = k * LEN[LEN.length - 1]; let i = 1; while (i < LEN.length - 1 && LEN[i] < want) i++; const t = (want - LEN[i - 1]) / (LEN[i] - LEN[i - 1]); return [0, 1].map((a) => TRACE[i - 1][a] + (TRACE[i][a] - TRACE[i - 1][a]) * t); };

export function huaquan() {
  const ink = (i) => {
    const k0 = i / N, k1 = Math.min(1, (i + 1.25) / N), pts = [0, 1, 2, 3].map((j) => { const k = k0 + (k1 - k0) * j / 3, p = at(k), q = at(Math.min(1, k + .002)), o = at(Math.max(0, k - .002)), d = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1, w = press(k) / 2; return [p, [-(q[1] - o[1]) / d * w, (q[0] - o[0]) / d * w]]; });
    const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    path.setAttribute('d', 'M' + [...pts.map(([p, n]) => [p[0] + n[0], p[1] + n[1]]), ...pts.reverse().map(([p, n]) => [p[0] - n[0], p[1] - n[1]])].map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L') + 'Z');
    svg.append(path);
    return svg;
  };
  const segs = Array.from({ length: N }, (_, i) => ink(i)), el = h('i.q-huaquan', { 'aria-hidden': 'true' }, segs);
  let when = segs.map(() => Infinity), runs = [];
  const now = () => performance.now();
  // 眼下画到几成
  const done = () => when.filter((t) => t <= now()).length / N;

  // 接着画到几成（stops：[几成, 用多少毫秒]，一站接一站）；已经画过的不擦
  function go(...stops) {
    let i = when.filter((t) => t <= now()).length, t = 0;
    for (const [k, ms] of stops) {
      const to = Math.round(Math.min(1, k) * N), from = i;
      for (; i < to; i++) put(i, t + ms * (i - from + 1) / (to - from));
      t += ms;
    }
    for (; i < N; i++) { runs[i]?.cancel(); when[i] = Infinity; segs[i].style.opacity = 0; }
  }
  function put(i, delay) {
    runs[i]?.cancel();
    when[i] = now() + delay;
    segs[i].style.opacity = 1;
    if (delay > 0) runs[i] = segs[i].animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay, fill: 'backwards', easing: 'ease-out' });
  }
  function clear() { runs.forEach((a) => a?.cancel()); runs = []; when = segs.map(() => Infinity); segs.forEach((s) => { s.style.opacity = 0; }); }
  go([1, 0]);
  return { el, go, clear, get done() { return done(); } };
}
