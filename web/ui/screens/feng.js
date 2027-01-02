// 案上的风：窗外几枝竹，影子落在案、卷、纸上，时时轻摇；隔一阵来一口风，竹影摇得大些，带下一两瓣落梅，先前落着的又被吹走。
// 竹影现画（墨竹的撇叶，离窗越远越虚），一枝一层、一簇叶一层，各摇各的；只有照得着日头的地方才落得下影子（an-liang.webp 作遮罩）。
// 摇动、飘落都只走 transform 与 opacity：别处铺图、读卷宗占住主线程的时候，案上照样有动静。
import { h } from '../core/dom.js';
import { quality } from '../core/quality.js';
import { rand } from '../core/rand.js';
import { canvas } from '../kit/brush.js';

// 三枝竹。x、y 枝的根在画面的几成处（枝自窗外探进来，根多在画外），a 朝哪边长，n 几节，k 多大，xu 虚几分
const ZHI = [
  { x: .17, y: -.05, a: 1.08, n: 9, k: 1, xu: 4.5, seed: 5 },
  { x: .47, y: -.07, a: 1.26, n: 7, k: .92, xu: 7, seed: 23 },
  { x: -.03, y: .44, a: .42, n: 8, k: 1.2, xu: 10, seed: 41 }
];
const MO = '#150902';

// 一片撇叶：自蒂鼓出来，往梢收尖，略弯一点
function leaf(g, x, y, a, long, half, bend) {
  const c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + c * u - s * v, y + s * u + c * v];
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(...at(long * .18, half * 1.25), ...at(long * .55, half + bend), ...at(long, bend * 2.2));
  g.bezierCurveTo(...at(long * .55, -half * .9 + bend), ...at(long * .18, -half * 1.1), x, y);
  g.fill();
}
// 一枝竹的骨相：杆一节一节伸出去，节上抽小枝，枝头一簇「个」「介」。坐标以根为原点，一千零八十算一屏高
function bones({ a, n, k, seed }) {
  const r = rand(seed), stalk = [[0, 0]], tufts = [];
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) {
    const step = (58 - i * 2.5) * k;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    stalk.push([x, y]);
    if (i > 1) {
      const side = i % 2 ? 1 : -1, b = a + side * (.5 + r() * .35), far = (16 + r() * 34) * k, m = 2 + Math.floor(r() * 3);
      const leaves = Array.from({ length: m }, (_, j) => [Math.cos(b) * far, Math.sin(b) * far, b + (j - (m - 1) / 2) * (.42 + r() * .2) + (r() - .5) * .2, (66 + r() * 52) * k, (6 + r() * 3.4) * k, (r() - .5) * 9]);
      if (r() > .4) leaves.push([0, 0, a - side * (.35 + r() * .5), (54 + r() * 44) * k, (5.4 + r() * 3) * k, (r() - .5) * 8]);
      tufts.push({ x, y, twig: [Math.cos(b) * far, Math.sin(b) * far], leaves });
    }
    a += (r() - .5) * .22 + .012;
  }
  tufts.push({ x, y, leaves: [-1, 0, 1].map((j) => [0, 0, a + j * .36, (80 + r() * 36) * k, (6.5 + r() * 3) * k, j * 4]) });
  return { stalk, tufts };
}
// 画在刚够大的一张画布上，原点落在 (ox, oy)；→ 摆进一屏高算一千零八十的坐标里
function paint(x0, y0, x1, y1, xu, draw) {
  const pad = xu * 3, [c, g] = canvas(Math.ceil(x1 - x0 + pad * 2), Math.ceil(y1 - y0 + pad * 2));
  g.filter = `blur(${xu}px)`;
  g.fillStyle = g.strokeStyle = MO;
  g.lineCap = g.lineJoin = 'round';
  g.translate(pad - x0, pad - y0);
  draw(g);
  return { src: c.toDataURL(), ox: pad - x0, oy: pad - y0, w: c.width, h: c.height };
}
const u = (v) => `${(v / 10.8).toFixed(3)}vh`;
// 一张影子，转轴落在它自己的原点上
const shade = (p, x, y, props) => h('img', { src: p.src, alt: '', draggable: 'false', ...props, style: { left: u(x - p.ox), top: u(y - p.oy), width: u(p.w), height: u(p.h), transformOrigin: `${u(p.ox)} ${u(p.oy)}` } });

let drawn = null;
function branches() {
  return drawn || (drawn = ZHI.map((z) => {
    const { stalk, tufts } = bones(z), xs = stalk.map((p) => p[0]), ys = stalk.map((p) => p[1]), r = rand(z.seed + 1);
    const gan = paint(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), z.xu, (g) => {
      for (let i = 1; i < stalk.length; i++) {
        g.lineWidth = Math.max(1.4, (4.4 - i * .36) * z.k);
        g.beginPath();
        g.moveTo(...stalk[i - 1]);
        g.lineTo(...stalk[i]);
        g.stroke();
      }
    });
    const ye = tufts.map((t) => {
      const ends = t.leaves.flatMap(([x, y, a, long]) => [[x, y], [x + Math.cos(a) * long, y + Math.sin(a) * long]]), far = 14 * z.k;
      const p = paint(Math.min(...ends.map((e) => e[0])) - far, Math.min(...ends.map((e) => e[1])) - far, Math.max(...ends.map((e) => e[0])) + far, Math.max(...ends.map((e) => e[1])) + far, z.xu, (g) => {
        if (t.twig) { g.lineWidth = 1.4 * z.k; g.beginPath(); g.moveTo(0, 0); g.lineTo(...t.twig); g.stroke(); }
        for (const l of t.leaves) leaf(g, ...l);
      });
      // 一簇一个快慢、一个起落：错开了才像叶子，不像一块纸板在晃
      return { p, x: t.x, y: t.y, '--s': `${(2.6 + r() * 2).toFixed(2)}s`, '--d': `${(-r() * 4).toFixed(2)}s`, '--a': `${(2.2 + r() * 2.6).toFixed(2)}deg` };
    });
    return { z, gan, ye, s: `${(7 + r() * 3).toFixed(2)}s`, d: `${(-r() * 8).toFixed(2)}s` };
  }));
}
// 一层竹影。案面上一层浓的，卷、纸的最上头再盖一层淡的：两层一样的枝叶、一样的快慢，看着是一片影子落在高低几样东西上
export function zhuying(cls) {
  const el = h(`div.fg-zhu.${cls}.pe-none`), zhen = [];
  for (const { z, gan, ye, s, d } of branches()) {
    const gust = h('div.fg-zhen', h('div.fg-zhi', { '--s': s, '--d': d }, shade(gan, 0, 0), ye.map(({ p, x, y, ...t }) => shade(p, x, y, t))));
    gust.style.left = `${z.x * 100}%`;
    gust.style.top = `${z.y * 100}%`;
    zhen.push(gust);
    el.append(gust);
  }
  return { el, zhen };
}

// 风口：root 案面那一层，瓣落在里头；layers 随风摇的几层竹影；open() 案面露着没有（画铺着的时候，瓣不往画上落）。
// begin 起风，stop 风停（离了这张案就停，不留钟点在走）；动静调少了的、机器吃力的，影子在，不摇也不落
export function createFeng({ root, layers, open }) {
  const ban = h('div.fg-ban.pe-none'), r = rand(Date.now() & 0xffff);
  root.append(ban);
  let timer = 0, lying = [];
  const between = (a, b) => a + r() * (b - a);

  // 一瓣梅：从高处乘着风往右飘，荡着、翻着越落越低，歇在案边空处（上边随处，下边避开当中那张笺）；人从上头往下看，离得近的大些，影子离它远，落定了才并到一处
  function fall(delay) {
    const W = innerWidth, H = innerHeight, up = r() < .6, turn = between(-200, 200), ms = between(5200, 7200), b = h('b'), i = h('i'), el = h('span', i, b);
    const x = W * (up ? between(.12, .86) : r() < .5 ? between(.19, .27) : between(.69, .76)), y = H * (up ? between(.02, .09) : between(.9, .97));
    const x0 = x - W * between(.34, .56), y0 = y + H * (up ? between(.05, .36) : -between(.3, .62)), wave = between(0, 6);
    ban.append(el);
    const way = Array.from({ length: 21 }, (_, n) => { const k = n / 20, far = (1 - k) ** 1.5, sway = Math.sin(wave + k * 12) * (1 - k); return `translate(${(x + (x0 - x) * far + sway * W * .012).toFixed(1)}px, ${(y + (y0 - y) * far - sway * H * .03).toFixed(1)}px)`; });
    const opt = { duration: ms, delay, easing: 'linear', fill: 'both' };
    el.animate(way.map((transform) => ({ transform })), opt);
    b.animate([{ opacity: 0, transform: `rotate(${turn - 320}deg) rotateX(20deg) scale(2.4)` }, { opacity: 1, transform: `rotate(${turn - 250}deg) rotateX(62deg) scale(2.1)`, offset: .16 }, { transform: `rotate(${turn - 160}deg) rotateX(-46deg) scale(1.7)`, offset: .45 }, { transform: `rotate(${turn - 70}deg) rotateX(58deg) scale(1.3)`, offset: .75 }, { opacity: 1, transform: `rotate(${turn}deg) rotateX(0deg) scale(1)` }], opt);
    i.animate([{ opacity: 0, transform: `translate(5rem, 7.5rem) rotate(${turn - 320}deg) scale(2.4)` }, { opacity: .14, offset: .25 }, { opacity: .55, transform: `translate(.125rem, .1875rem) rotate(${turn}deg) scale(1)` }], opt);
    lying.push({ el, x, y, at: performance.now() + delay + ms });
  }
  // 落着的，再来风就贴着案面吹走
  function sweep() {
    const now = performance.now(), old = lying.filter((p) => p.at < now);
    lying = lying.filter((p) => p.at >= now);
    for (const { el, x, y } of old) {
      const a = el.animate([{ transform: `translate(${x}px, ${y}px)`, opacity: 1 }, { transform: `translate(${x + innerWidth * .1}px, ${y + innerHeight * .02}px) rotate(120deg)`, opacity: 1, offset: .5 }, { transform: `translate(${x + innerWidth * .32}px, ${y + innerHeight * .05}px) rotate(420deg)`, opacity: 0 }],
        { duration: between(1500, 2300), delay: between(0, 500), easing: 'ease-in', fill: 'both' });
      a.finished.then(() => el.remove(), () => el.remove());
    }
  }
  // 一口风：枝子被压过去，荡两荡才定
  function gust() {
    if (document.documentElement.dataset.motion === 'less') return;
    const big = between(3.4, 5.4), ms = between(4200, 5600);
    for (const { zhen } of layers) {
      zhen.forEach((n, i) => n.animate([{ transform: 'none' }, { transform: `rotate(${-big}deg)`, offset: .2, easing: 'ease-in-out' }, { transform: `rotate(${big * .42}deg)`, offset: .45, easing: 'ease-in-out' }, { transform: `rotate(${-big * .2}deg)`, offset: .7, easing: 'ease-in-out' }, { transform: 'none' }],
        { duration: ms, delay: i * 220, easing: 'ease-out' }));
    }
    if (!open()) return;
    sweep();
    for (let n = r() < .35 ? 2 : 1; n--;) fall(between(300, 1400) + n * 900);
  }
  const next = (ms) => { timer = setTimeout(() => { gust(); next(between(13000, 24000)); }, ms); };
  return {
    begin(after = 5000) {
      const low = quality().tier === 'low';
      layers.forEach(({ el }) => el.classList.toggle('jing', low));
      if (!timer && !low) next(after);
    },
    stop() { clearTimeout(timer); timer = 0; lying = []; ban.replaceChildren(); }
  };
}
