// 纹饰：回纹边、云头、连珠圈、鱼尾、纸纹、书根、墨痕、朱丝栏。现画成 SVG / Canvas，装进 CSS 变量，样式表里直接用。
import { rand } from '../core/rand.js';

const svgURI = (w, h, body, attrs = '') =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'${attrs}>${body}</svg>`)}")`;

// 回纹边：九宫切片用（四边每格一个方回旋、四角一个回字方），border-image-slice = 14
function huiwen(color, { w = 1.25, rails = true } = {}) {
  const B = 14, U = 16, N = 4, S = B * 2 + U * N;
  const unit = [[0, 10.5], [2.5, 10.5], [2.5, 3.5], [13.5, 3.5], [13.5, 9], [6, 9], [6, 6.5], [10.5, 6.5]];
  let d = '';
  const edge = (map) => {
    for (let k = 0; k < N; k++) d += 'M' + unit.map(([a, b]) => map(B + k * U + a, b).map((v) => v.toFixed(2)).join(' ')).join('L');
  };
  edge((a, b) => [a, b]);
  edge((a, b) => [S - a, S - b]);
  edge((a, b) => [b, S - a]);
  edge((a, b) => [S - b, a]);
  if (rails) {
    for (const t of [1, 12.8]) d += `M0 ${t}H${S}M0 ${S - t}H${S}M${t} 0V${S}M${S - t} 0V${S}`;
  }
  let corners = '';
  for (const [x, y] of [[0, 0], [S - B, 0], [0, S - B], [S - B, S - B]]) {
    corners += `<rect x='${x + 3.5}' y='${y + 3.5}' width='7' height='7' fill='none' stroke='${color}' stroke-width='${w}'/>` +
      `<rect x='${x + 5.8}' y='${y + 5.8}' width='2.4' height='2.4' fill='${color}'/>`;
  }
  return svgURI(S, S, `<path d='${d}' fill='none' stroke='${color}' stroke-width='${w}' stroke-linecap='square'/>${corners}`);
}

// 云头：如意云一朵（牌子顶上、题头前）
function yuntou(fill, stroke) {
  return svgURI(48, 18,
    `<path d='M2 17C2 11 8 10 11 13C11 6 17 2 24 2C31 2 37 6 37 13C40 10 46 11 46 17Z' fill='${fill}' stroke='${stroke}' stroke-width='1.2'/>` +
    `<path d='M19 12C19 8 29 8 29 12M22 12C22 10.5 26 10.5 26 12' fill='none' stroke='${stroke}' stroke-width='1.1'/>`);
}

// 连珠圈：圆章外一圈联珠（瓦当、铜镜的边）
function lianzhu(color) {
  let dots = '';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    dots += `<circle cx='${(29 + 24.2 * Math.cos(a)).toFixed(2)}' cy='${(29 + 24.2 * Math.sin(a)).toFixed(2)}' r='1.15' fill='${color}'/>`;
  }
  return svgURI(58, 58,
    `<circle cx='29' cy='29' r='27.3' fill='none' stroke='${color}' stroke-width='1.3'/><circle cx='29' cy='29' r='21' fill='none' stroke='${color}' stroke-width='.8'/>${dots}`);
}

// 鱼尾：古籍版心的黑鱼尾
function yuwei(color) {
  return svgURI(28, 14, `<path d='M0 0H28V12L14 5L0 12Z' fill='${color}'/>`);
}

// 盘长结：牙牌系绳上的小结
function panchang(color) {
  return svgURI(20, 20,
    `<g fill='none' stroke='${color}' stroke-width='1.6'><rect x='5' y='5' width='10' height='10' transform='rotate(45 10 10)'/>` +
    `<path d='M6.5 10H13.5M10 6.5V13.5'/><circle cx='10' cy='1.8' r='1.2'/><circle cx='10' cy='18.2' r='1.2'/><circle cx='1.8' cy='10' r='1.2'/><circle cx='18.2' cy='10' r='1.2'/></g>`);
}

// 平铺的料子：一笔出了边，在对边把那一截补上，铺开时接缝处不断。box：这一笔占的 [左, 上, 右, 下]
function wrapped(g, side, [x0, y0, x1, y1], draw) {
  for (const dx of [-side, 0, side]) {
    for (const dy of [-side, 0, side]) {
      if (x1 + dx <= 0 || x0 + dx >= side || y1 + dy <= 0 || y0 + dy >= side) continue;
      g.setTransform(1, 0, 0, 1, dx, dy);
      draw();
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}

// 纸纹：细纤维与淡斑（叠在纸色渐变上）
function paperGrain(seed = 7) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = rand(seed);
  for (let i = 0; i < 26; i++) {
    const x = r() * 256, y = r() * 256, rad = 20 + r() * 60;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, `rgba(140,105,60,${r() * 0.06})`);
    grad.addColorStop(1, 'rgba(140,105,60,0)');
    g.fillStyle = grad;
    wrapped(g, 256, [x - rad, y - rad, x + rad, y + rad], () => g.fillRect(x - rad, y - rad, rad * 2, rad * 2));
  }
  for (let i = 0; i < 1400; i++) {
    const x = r() * 256, y = r() * 256, a = r() * Math.PI, len = 2 + r() * 10, u = x + Math.cos(a) * len, v = y + Math.sin(a) * len;
    g.strokeStyle = r() < 0.5 ? `rgba(255,252,240,${r() * 0.3})` : `rgba(110,85,50,${r() * 0.12})`;
    g.lineWidth = 0.6;
    wrapped(g, 256, [Math.min(x, u) - 1, Math.min(y, v) - 1, Math.max(x, u) + 1, Math.max(y, v) + 1], () => {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(u, v);
      g.stroke();
    });
  }
  return `url(${c.toDataURL('image/png')})`;
}

// 漆面：极细的断纹与刷痕（叠在黑漆渐变上，近看才见）
function lacquerGrain(seed = 13) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = rand(seed);
  for (let i = 0; i < 700; i++) {
    const x = r() * 256, y = r() * 256;
    g.strokeStyle = r() < 0.6 ? `rgba(0,0,0,${0.08 + r() * 0.12})` : `rgba(150,100,60,${r() * 0.07})`;
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 34, y + (r() - 0.5) * 4);
    g.stroke();
  }
  return `url(${c.toDataURL('image/png')})`;
}

// 绫：本色地上同色暗花小朵云（隔行错开），可平铺。手卷天头、立轴边用
function lingTile(ground, { light = 'rgba(255,250,236,0.14)', dark = 'rgba(0,0,0,0.06)', seed = 3 } = {}) {
  const step = 36, W = step * 2, H = Math.round(step * 1.6);
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const g = c.getContext('2d');
  const r = rand(seed);
  g.fillStyle = ground;
  g.fillRect(0, 0, c.width, c.height);
  const cloud = (x, y) => {
    const s = step * 0.16;
    g.strokeStyle = light;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(x, y, s, Math.PI * 0.9, Math.PI * 2.1);
    g.arc(x + s * 1.1, y + s * 0.35, s * 0.6, Math.PI * 1.1, Math.PI * 2.4);
    g.arc(x - s * 1.1, y + s * 0.35, s * 0.6, Math.PI * 0.6, Math.PI * 1.9);
    g.stroke();
    g.strokeStyle = dark;
    g.beginPath();
    g.moveTo(x - s * 1.6, y + s * 0.95);
    g.lineTo(x + s * 1.6, y + s * 0.95);
    g.stroke();
  };
  // 两倍大小画一遍，四邻各补一份，接缝处不断
  for (let j = 0; j < 4; j++) {
    for (let i = -1; i < 5; i++) cloud(i * step + (j % 2) * step / 2, j * H / 2 + step * 0.4);
  }
  for (let y = 0; y < c.height; y += 2) {
    g.fillStyle = `rgba(0,0,0,${0.012 + r() * 0.018})`;
    g.fillRect(0, y, c.width, 1);
  }
  return `url(${c.toDataURL('image/png')})`;
}

// 绢：深靛丝绢的斜纹与零星洒金（顶栏横披的画心用；近看才见，远看只是一匹沉沉的靛色，不要出格子）
function silkGrain(seed = 21) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const r = rand(seed);
  // 斜纹：一个方向的细线，明暗随机，几乎看不出线
  for (let i = -S; i < S * 2; i += 3) {
    g.strokeStyle = r() < 0.5 ? `rgba(200,214,245,${0.012 + r() * 0.014})` : `rgba(0,0,0,${0.03 + r() * 0.04})`;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + S, S);
    g.stroke();
  }
  // 丝头：断续的亮丝
  for (let i = 0; i < 70; i++) {
    const x = r() * S, y = r() * S, len = 2 + r() * 8, a = r() * Math.PI;
    g.strokeStyle = `rgba(210,222,250,${0.02 + r() * 0.035})`;
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  // 洒金：几点极细的金屑
  for (let i = 0; i < 14; i++) {
    const x = r() * S, y = r() * S, s = 0.5 + r() * 0.8;
    g.fillStyle = `rgba(232,201,130,${0.2 + r() * 0.28})`;
    g.fillRect(x, y, s * (1 + r()), s);
  }
  return `url(${c.toDataURL('image/png')})`;
}

// 绫边：古铜地上暗金菱格、格心一点金（织金锦的边；横竖都能平铺，边宽只有半个罗汉的细）
function lingLattice(ground = '#5d4727', line = 'rgba(238,208,142,0.34)', dot = 'rgba(255,232,170,0.7)', seed = 11) {
  const S = 10;
  const c = document.createElement('canvas');
  c.width = c.height = S * 4;
  const g = c.getContext('2d');
  g.scale(2, 2);
  const r = rand(seed);
  g.fillStyle = ground;
  g.fillRect(0, 0, S * 2, S * 2);
  // 底上一层极淡的织纹
  for (let y = 0; y < S * 2; y += 1) {
    g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.04})`;
    g.fillRect(0, y, S * 2, 0.5);
  }
  g.strokeStyle = line;
  g.lineWidth = 0.6;
  g.beginPath();
  g.moveTo(0, S); g.lineTo(S, 0); g.lineTo(S * 2, S); g.lineTo(S, S * 2); g.closePath();
  g.stroke();
  g.fillStyle = dot;
  for (const [x, y] of [[S, S], [0, 0], [S * 2, 0], [0, S * 2], [S * 2, S * 2]]) {
    g.beginPath();
    g.arc(x, y, 0.8, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = line;
  for (const [x, y] of [[S, 0], [0, S], [S * 2, S], [S, S * 2]]) {
    g.beginPath();
    g.arc(x, y, 0.55, 0, Math.PI * 2);
    g.fill();
  }
  return `url(${c.toDataURL('image/png')})`;
}

// ---------- 账目线刻图标：银锭、金锭、方孔钱、禾穗、布匹、人、丁（壮丁荷锄） ----------
// 24 格见方。色取矿物颜料本色：银白、藤黄、朱砂、石绿；描边极细，缩到一寸见方仍认得出形
const ICO = {
  yin: (a = '#f6f8fb', b = '#b9c4d3', c = '#7d8ba2') =>
    `<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='.55' stop-color='${b}'/><stop offset='1' stop-color='${c}'/></linearGradient></defs>` +
    `<g transform='translate(0 1.4)'>` +
    `<path d='M2.2 9.6 Q2.2 8 4.2 8 L6.3 8.8 Q12 10.9 17.7 8.8 L19.8 8 Q21.8 8 21.8 9.6 Q21.8 14.8 18.2 18 L5.8 18 Q2.2 14.8 2.2 9.6Z' fill='url(#g)' stroke='#222c42' stroke-opacity='.85' stroke-width='.9' stroke-linejoin='round'/>` +
    `<path d='M6.6 9.3 Q7.4 4.6 12 4.6 Q16.6 4.6 17.4 9.3 Q12 11.3 6.6 9.3Z' fill='url(#g)' stroke='#222c42' stroke-opacity='.85' stroke-width='.9' stroke-linejoin='round'/>` +
    `<path d='M9.2 6.6 Q11 5.6 13.4 6' fill='none' stroke='#fff' stroke-opacity='.9' stroke-width='1' stroke-linecap='round'/>` +
    `<path d='M5.4 13.6 Q12 16.4 18.6 13.6' fill='none' stroke='#fff' stroke-opacity='.38' stroke-width='.8' stroke-linecap='round'/></g>`,
  qian: () =>
    `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#f3d68e'/><stop offset='.55' stop-color='#c8964a'/><stop offset='1' stop-color='#8a5e22'/></linearGradient></defs>` +
    `<circle cx='12' cy='12' r='9.6' fill='url(#g)' stroke='#3b2711' stroke-opacity='.8' stroke-width='.8'/>` +
    `<circle cx='12' cy='12' r='7.7' fill='none' stroke='#fff3cf' stroke-opacity='.55' stroke-width='.7'/>` +
    `<rect x='8.6' y='8.6' width='6.8' height='6.8' fill='#1b1208' stroke='#fff3cf' stroke-opacity='.65' stroke-width='.7'/>`,
  liang: () =>
    `<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#fbe9a0'/><stop offset='1' stop-color='#d29a35'/></linearGradient></defs>` +
    `<path d='M12 22.5 C12.5 16 12.3 9 12 3' fill='none' stroke='#eccb70' stroke-width='1.6' stroke-linecap='round'/>` +
    [[12, 4, 0, 1.8, 3], [8.3, 8.2, -40, 1.6, 3], [15.7, 8.2, 40, 1.6, 3], [8.1, 12.8, -44, 1.6, 3.1], [15.9, 12.8, 44, 1.6, 3.1], [8.5, 17.2, -48, 1.5, 2.9], [15.5, 17.2, 48, 1.5, 2.9]]
      .map(([x, y, rot, rx, ry]) => `<ellipse cx='${x}' cy='${y}' rx='${rx}' ry='${ry}' transform='rotate(${rot} ${x} ${y})' fill='url(#g)' stroke='#7a5a1c' stroke-opacity='.8' stroke-width='.6'/>`).join(''),
  bu: () =>
    `<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#f08a74'/><stop offset='.5' stop-color='#c8452f'/><stop offset='1' stop-color='#8e2a1b'/></linearGradient></defs>` +
    `<path d='M6.2 5.6 H19.4 Q21 5.6 21 7.2 V16.8 Q21 18.4 19.4 18.4 H6.2Z' fill='url(#g)' stroke='#4a130b' stroke-opacity='.8' stroke-width='.8'/>` +
    `<ellipse cx='6.2' cy='12' rx='3.6' ry='6.4' fill='#d65a42' stroke='#4a130b' stroke-opacity='.8' stroke-width='.8'/>` +
    `<ellipse cx='6.2' cy='12' rx='2.3' ry='4.3' fill='none' stroke='#f9c3b4' stroke-opacity='.75' stroke-width='.7'/>` +
    `<ellipse cx='6.2' cy='12' rx='1' ry='2' fill='none' stroke='#f9c3b4' stroke-opacity='.75' stroke-width='.7'/>` +
    `<path d='M10 8 H19 M10 11 H19 M10 14 H19' stroke='#ffd9cc' stroke-opacity='.28' stroke-width='.7'/>` +
    `<path d='M15 18.4 L17.6 21.4 L20 18.4Z' fill='#c8452f' stroke='#4a130b' stroke-opacity='.8' stroke-width='.7' stroke-linejoin='round'/>`,
  kou: () =>
    `<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#b7e3c6'/><stop offset='1' stop-color='#4f8a68'/></linearGradient></defs>` +
    `<circle cx='12' cy='7.6' r='3.7' fill='url(#g)' stroke='#17382a' stroke-opacity='.8' stroke-width='.8'/>` +
    `<path d='M4.6 21 C4.6 15.4 7.6 12.6 12 12.6 C16.4 12.6 19.4 15.4 19.4 21Z' fill='url(#g)' stroke='#17382a' stroke-opacity='.8' stroke-width='.8' stroke-linejoin='round'/>`,
  ding: () =>
    `<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#b7e3c6'/><stop offset='1' stop-color='#4f8a68'/></linearGradient></defs>` +
    `<circle cx='10' cy='7.4' r='3.5' fill='url(#g)' stroke='#17382a' stroke-opacity='.8' stroke-width='.8'/>` +
    `<path d='M3.4 21 C3.4 15.6 6.2 12.8 10 12.8 C13.8 12.8 16.6 15.6 16.6 21Z' fill='url(#g)' stroke='#17382a' stroke-opacity='.8' stroke-width='.8' stroke-linejoin='round'/>` +
    `<path d='M18.6 5.4 L21.2 18.6' stroke='#e6cf9a' stroke-width='1.3' stroke-linecap='round'/>` +
    `<path d='M16.2 5 L20.4 3.4 L21.2 6.4Z' fill='#d8dde6' stroke='#2a3347' stroke-opacity='.7' stroke-width='.6' stroke-linejoin='round'/>`
};

// 洒金：漆面上撒的金屑（小圆点与碎金箔，疏而淡，近看才见），叠在漆色渐变上
function goldFleck(w, h, n, seed) {
  const r = rand(seed), pick = (list) => list[Math.floor(r() * list.length)];
  let body = '';
  for (let i = 0; i < n; i++) {
    const x = 4 + r() * (w - 8), y = 3 + r() * (h - 6), rad = pick([.45, .55, .7, .9, 1.2]), a = pick([.14, .2, .28, .38]), col = pick(['#f2d88a', '#e8c982', '#d9b25e']);
    body += r() < .25
      ? `<rect x='${x.toFixed(1)}' y='${y.toFixed(1)}' width='${(rad * 2.6).toFixed(1)}' height='${(rad * 1.1).toFixed(1)}' rx='.3' transform='rotate(${Math.floor(r() * 170)} ${x.toFixed(1)} ${y.toFixed(1)})' fill='${col}' fill-opacity='${a}'/>`
      : `<circle cx='${x.toFixed(1)}' cy='${y.toFixed(1)}' r='${rad}' fill='${col}' fill-opacity='${a}'/>`;
  }
  return svgURI(w, h, body);
}

// 书根：一叠纸的边口——细线是一张张的纸边，宽些的浅痕是一沓沓的缝。书目（右缘那一摞书）、工坊的目录都用；横竖都可平铺
const paperEdge = () => svgURI(360, 60,
  `<filter id='a' x='0' y='0' width='1' height='1'><feTurbulence type='fractalNoise' baseFrequency='.0028 .62' numOctaves='2' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .27 0 0 0 0 .18 0 0 0 0 .08 0 0 0 2.3 -1.12'/></filter>` +
  `<filter id='b' x='0' y='0' width='1' height='1'><feTurbulence type='fractalNoise' baseFrequency='.004 .19' numOctaves='1' seed='8' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 .97 0 0 0 0 .86 0 0 0 2.2 -1.02'/></filter>` +
  `<rect width='360' height='60' filter='url(#a)'/><rect width='360' height='60' filter='url(#b)' opacity='.6'/>`);

// 墨痕：横刷一笔，起笔饱墨、收笔飞白。舆图上的字写在它上头——不画框、不垫深色带子，字写到哪儿墨就刷到哪儿。贴上去拉伸到那一块的大小。
//   w、h 定飞白的粗细疏密；flip 自右往左刷；o、at 几处浓淡及其所在；wet 起笔多饱；pad 笔画离上、下沿多少；round 起笔圆不圆
function brush({ w, h, seed, ink = '#140b07', flip = false, o = [1, 0.92, 0.6, 0.12], at = [0, 0.48, 0.74, 1], wet = 0.95, pad: [a, b] = [5, 4], round = 0 }) {
  const grey = (id) => `<feColorMatrix in='${id}' values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0' result='${id}a'/>`;
  return svgURI(w, h, `<defs><linearGradient id='g'>${o.map((v, i) => `<stop offset='${at[i]}' stop-opacity='${v}'/>`).join('')}</linearGradient>
<filter id='f' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'>
<feTurbulence type='fractalNoise' baseFrequency='.0045 .26' numOctaves='4' seed='${seed}' result='hao'/>${grey('hao')}
<feTurbulence type='fractalNoise' baseFrequency='.09 .5' numOctaves='2' seed='${seed + 3}' result='zhi'/>${grey('zhi')}
<feComposite in='haoa' in2='zhia' operator='arithmetic' k2='.78' k3='.22' result='bai'/>
<feGaussianBlur in='SourceGraphic' stdDeviation='${round} 1.1' result='bi'/>
<feComposite in='bi' in2='bai' operator='arithmetic' k2='3.4' k3='4.6' k4='-3.72' result='mo'/>
<feComponentTransfer in='mo' result='nong'><feFuncA type='table' tableValues='0 .62 ${wet * 0.95} ${wet * 0.98} ${wet}'/></feComponentTransfer>
<feFlood flood-color='${ink}'/><feComposite in2='nong' operator='in'/></filter></defs>
<g${flip ? ` transform='translate(${w} 0) scale(-1 1)'` : ''}><path filter='url(#f)' fill='url(#g)' d='M${round} ${a} C ${w * 0.2} ${a * 0.5} ${w * 0.5} ${a * 1.2} ${w} ${a * 0.7} V ${h - b} C ${w * 0.7} ${h - b * 0.5} ${w * 0.3} ${h - b * 1.5} ${round} ${h - b * 0.85} Z'/></g>`, " preserveAspectRatio='none'");
}

// 墨点：蘸饱了按下去的一点，边沿毛，右下收笔处淡。只出形（浓淡即不透明度），贴作遮罩；颜色由用处给——平时是墨，指到、当前的蘸朱（kit/qi.css 的 .q-dian）
function dab(seed, turn) {
  return svgURI(100, 100, `<defs><linearGradient id='g' x1='0' y1='.2' x2='1' y2='.7'><stop offset='0'/><stop offset='.6' stop-opacity='.96'/><stop offset='.86' stop-opacity='.72'/><stop offset='1' stop-opacity='.3'/></linearGradient>
<filter id='f' x='-10%' y='-10%' width='120%' height='120%' color-interpolation-filters='sRGB'>
<feTurbulence type='fractalNoise' baseFrequency='.045 .09' numOctaves='3' seed='${seed}' result='mao'/><feDisplacementMap in='SourceGraphic' in2='mao' scale='9' xChannelSelector='R' yChannelSelector='G' result='dian'/>
<feTurbulence type='fractalNoise' baseFrequency='.012 .3' numOctaves='3' seed='${seed + 5}' result='hao'/><feColorMatrix in='hao' values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0' result='bai'/>
<feComposite in='dian' in2='bai' operator='arithmetic' k2='3.4' k3='4.2' k4='-3.6' result='mo'/><feComponentTransfer in='mo'><feFuncA type='table' tableValues='0 .7 .93 .93 .93'/></feComponentTransfer></filter></defs>
<g transform='rotate(${turn} 50 50)'><path filter='url(#f)' fill='url(#g)' d='M8 47C7 23 27 9 50 9C75 9 95 24 95 48C95 73 74 90 51 91C27 92 9 72 8 47Z'/></g>`);
}

// 绢：经细纬粗、松紧不匀，几处陈色。启幕那幅山川画在它上面
function juanGrain(seed = 31) {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), r = rand(seed);
  for (let i = 0; i < 16; i++) {
    const x = r() * S, y = r() * S, rad = 50 + r() * 120;
    wrapped(g, S, [x - rad, y - rad, x + rad, y + rad], () => {
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, 'rgba(150,108,54,.03)');
      grad.addColorStop(1, 'rgba(150,108,54,0)');
      g.fillStyle = grad;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    });
  }
  // 一根丝：一段明一段暗，首尾在图边上接得住
  const silk = (step, w, deep, down) => {
    for (let i = 0; i < S; i += step) {
      const [tone, k] = r() < 0.5 ? ['255,250,232', 0.4 + r() * 0.9] : ['104,76,38', 0.3 + r() * 0.8], end = r() * S + S;
      for (let p = end - S; p < end;) {
        const q = Math.min(end, p + 30 + r() * 150);
        g.fillStyle = `rgba(${tone},${(deep * k * (0.6 + r() * 0.6)).toFixed(4)})`;
        for (const o of [-S, 0]) if (down) g.fillRect(i, p + o, w, q - p); else g.fillRect(p + o, i, q - p, w);
        p = q;
      }
    }
  };
  silk(3, 2, 0.07, false);
  silk(2, 1, 0.034, true);
  return `url(${c.toDataURL('image/png')})`;
}

// 一座小城楼，界画的画法：细褐线，城台上浅下深、一道砖缝，两重檐铺瓦垄，脚下一抹淡墨。启幕的榜题立在它上头
function cheng() {
  const eave = (x0, x1, y0, y1, n, spread) => Array.from({ length: n }, (_, i) => {
    const t = x0 + ((x1 - x0) * (i + 1)) / (n + 1);
    return `M${t.toFixed(1)} ${y0}L${(36 + (t - 36) * spread).toFixed(1)} ${y1}`;
  }).join('');
  return svgURI(72, 58, `<defs><linearGradient id='q' x2='0' y2='1'><stop stop-color='#d9c9a4'/><stop offset='1' stop-color='#b9a47c'/></linearGradient><linearGradient id='w' x2='0' y2='1'><stop stop-color='#5d7f7a'/><stop offset='1' stop-color='#38595c'/></linearGradient>
<radialGradient id='d'><stop stop-color='#2a1d14' stop-opacity='.3'/><stop offset='1' stop-color='#2a1d14' stop-opacity='0'/></radialGradient></defs><ellipse cx='36' cy='52' rx='33' ry='5' fill='url(#d)'/>
<g stroke='#4c3826' stroke-width='.8' stroke-linejoin='round' stroke-linecap='round'><path d='M8 52L11.5 33H60.5L64 52Z' fill='url(#q)'/>
<path d='M11.5 33V30.4H15V33M19.6 33V30.4H23V33M27.6 33V30.4H31V33M41 33V30.4H44.4V33M49 33V30.4H52.4V33M57 33V30.4H60.5V33' fill='#d9c9a4'/><path d='M10.6 38.5H27M45 38.5H61.4M9.7 44H26M46 44H62.3' stroke-opacity='.35'/>
<path d='M30 52V43.5C30 38.4 42 38.4 42 43.5V52Z' fill='#4a382a'/><path d='M20 33V24H52V33ZM26 16.6V12H46V16.6Z' fill='#eee2c4'/>
<path d='M23.5 33V24M30 33V24M36 33V24M42 33V24M48.5 33V24M29 16.6V12M33.7 16.6V12M38.3 16.6V12M43 16.6V12' stroke='#a8452f' stroke-width='1.4'/>
<path d='M9 25.6C16 23.8 21 20.6 23 16.6H49C51 20.6 56 23.8 63 25.6C59.6 26.7 56 26.5 53 26H19C16 26.5 12.4 26.7 9 25.6ZM16 13.4C22 12 26.4 8.8 28 4.4H44C45.6 8.8 50 12 56 13.4C53 14.4 50 14.2 47.4 13.8H24.6C22 14.2 19 14.4 16 13.4Z' fill='url(#w)'/>
<path d='${eave(23, 49, 17.4, 25.4, 11, 1.32)}${eave(28, 44, 5.2, 13.2, 8, 1.4)}' stroke-opacity='.3' stroke-width='.6'/><path d='M26.6 4.6C27.4 3.6 27.4 2.6 26.8 1.8C28.6 2 29.4 3 29.6 4H42.4C42.6 3 43.4 2 45.2 1.8C44.6 2.6 44.6 3.6 45.4 4.6Z' fill='#4c3826' stroke='none'/></g>`);
}

// 舆图右下那一角的三枚小图标：检府州（放大镜）、看法名牌上收放七法的小箭头（尖括号，朝向由样式转）、暂停卷（三横）。线刻金，不带底
// 放大镜另有一副墨色的（--ic-seek-ink）：纸上用（寻人那一叶册页的检索框）
const seekIcon = (c = '#e9d094', hi = '#fff6d8') => svgURI(24, 24, `<g fill='none' stroke='${c}' stroke-linecap='round'><circle cx='10.2' cy='10.2' r='5.6' stroke-width='1.7'/><path d='M14.4 14.4L19.6 19.6' stroke-width='2'/><path d='M7.6 8.4Q8.4 6.9 10 6.7' stroke='${hi}' stroke-opacity='.6' stroke-width='1'/></g>`);
const chevIcon = () => svgURI(24, 24, `<path d='M14.6 6.2L8.8 12L14.6 17.8' fill='none' stroke='#e9d094' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>`);
const menuIcon = () => svgURI(24, 24, `<g fill='none' stroke='#e9d094' stroke-width='2' stroke-linecap='round'><path d='M5.5 7H18.5M5.5 12H18.5M5.5 17H18.5'/></g><path d='M6.5 6.2H12' stroke='#fff6d8' stroke-opacity='.55' stroke-width='.8' stroke-linecap='round'/>`);

export function installOrnaments() {
  const root = document.documentElement.style;
  root.setProperty('--silk-grain', silkGrain());
  root.setProperty('--ling-bronze', lingLattice('#4b2218', 'rgba(238,200,130,0.36)', 'rgba(255,226,160,0.72)'));
  // 横披画心：玄青绢上同色暗花小朵云（暗花绫），四角各一枚描金回角
  root.setProperty('--silk-damask', lingTile('#0e1421', { light: 'rgba(222,196,132,0.075)', dark: 'rgba(0,0,0,0.22)', seed: 4 }));
  const corner = (flip) => svgURI(22, 22,
    `<g transform='${flip}' fill='none' stroke='#d8b86a' stroke-linecap='round'><path d='M1 16V6.5Q1 1 6.5 1H16' stroke-width='1.2'/><path d='M4.6 13V8.4Q4.6 4.6 8.4 4.6H13' stroke-opacity='.55' stroke-width='.9'/><circle cx='8.2' cy='8.2' r='1.3' fill='#d8b86a' stroke='none'/></g>`);
  root.setProperty('--hp-c1', corner(''));
  root.setProperty('--hp-c2', corner('translate(22 0) scale(-1 1)'));
  root.setProperty('--hp-c3', corner('translate(0 22) scale(1 -1)'));
  root.setProperty('--hp-c4', corner('translate(22 22) scale(-1 -1)'));
  root.setProperty('--ic-yin', svgURI(24, 24, ICO.yin()));
  root.setProperty('--ic-jin', svgURI(24, 24, ICO.yin('#fff3c8', '#e2b858', '#9a6a22')));
  root.setProperty('--ic-qian', svgURI(24, 24, ICO.qian()));
  root.setProperty('--ic-liang', svgURI(24, 24, ICO.liang()));
  root.setProperty('--ic-bu', svgURI(24, 24, ICO.bu()));
  root.setProperty('--ic-kou', svgURI(24, 24, ICO.kou()));
  root.setProperty('--ic-ding', svgURI(24, 24, ICO.ding()));
  root.setProperty('--huiwen', huiwen('#c9a45c'));
  root.setProperty('--huiwen-thin', huiwen('#c9a45c', { w: 1, rails: false }));
  root.setProperty('--huiwen-ink', huiwen('#7a2a1c', { w: 1.1 }));
  root.setProperty('--yuntou', yuntou('#24150e', '#c9a45c'));
  root.setProperty('--yuntou-red', yuntou('#8a2216', '#e8c982'));
  root.setProperty('--lianzhu', lianzhu('#c9a45c'));
  root.setProperty('--yuwei', yuwei('#2a1d14'));
  root.setProperty('--panchang', panchang('#b3301d'));
  root.setProperty('--paper-grain', paperGrain());
  root.setProperty('--juan-grain', juanGrain());
  root.setProperty('--cheng', cheng());
  root.setProperty('--lac-grain', lacquerGrain());
  root.setProperty('--shugen', paperEdge());
  // 墨痕几笔：名牌自左往右（--bi-r），看法自右往左（--bi-l），提纲一事一笔（--bi-1～4 轮着用）、题头（--bi-t），告急那一笔题头用朱（--bi-zhu）
  const row = { w: 320, h: 48, flip: true, o: [1, 0.93, 0.62, 0.1], at: [0, 0.62, 0.82, 1], wet: 0.86, pad: [3.4, 3], round: 2 }, head = { ...row, w: 220, h: 44, seed: 9 };
  root.setProperty('--bi-r', brush({ w: 420, h: 100, seed: 4 }));
  root.setProperty('--bi-l', brush({ w: 420, h: 100, seed: 23, flip: true }));
  [23, 7, 15, 41].forEach((seed, i) => root.setProperty(`--bi-${i + 1}`, brush({ ...row, seed })));
  root.setProperty('--bi-t', brush({ ...head, wet: 0.94 }));
  root.setProperty('--bi-zhu', brush({ ...head, ink: '#7a1a0e' }));
  // 墨点五样，轮着用，免得一排钮像一个模子印的
  [[3, -28], [11, -14], [19, -36], [29, -22], [37, -30]].forEach(([seed, turn], i) => root.setProperty(`--dian-${i + 1}`, dab(seed, turn)));
  root.setProperty('--fleck-up', goldFleck(470, 60, 26, 3));      // 金屑：推演长键（书案为家的顶栏）与历牌框各撒一幅
  root.setProperty('--fleck-card', goldFleck(140, 180, 18, 21));
  root.setProperty('--ic-seek', seekIcon());
  root.setProperty('--ic-seek-ink', seekIcon('#5a4630', '#fffaf0'));
  root.setProperty('--ic-chev', chevIcon());
  root.setProperty('--ic-menu', menuIcon());
  root.setProperty('--ling-qing', lingTile('#76837f'));
  root.setProperty('--ling-brown', lingTile('#6b5a3e', { light: 'rgba(255,240,210,0.12)', seed: 5 }));
  root.setProperty('--ling-mi', lingTile('#d4c49c', { light: 'rgba(255,252,240,0.22)', seed: 7 }));
}
