// 纹饰：回纹边、云头、连珠圈、鱼尾、纸纹、朱丝栏。现画成 SVG / Canvas，装进 CSS 变量，样式表里直接用。
import { rand } from '../core/rand.js';

const svgURI = (w, h, body) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)}")`;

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
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 1400; i++) {
    const x = r() * 256, y = r() * 256, a = r() * Math.PI, len = 2 + r() * 10;
    g.strokeStyle = r() < 0.5 ? `rgba(255,252,240,${r() * 0.3})` : `rgba(110,85,50,${r() * 0.12})`;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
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

// 联珠环：戴在选中的圆钮外面的一圈小珠（钮只有三十来像素，比瓦当的连珠圈疏）；画在 40×40 里，珠心离中心 18.2
function beadRing(color, n = 18) {
  let dots = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    dots += `<circle cx='${(20 + 18.2 * Math.cos(a)).toFixed(2)}' cy='${(20 + 18.2 * Math.sin(a)).toFixed(2)}' r='1.25' fill='${color}'/>`;
  }
  return svgURI(40, 40, dots);
}

// 细框：漆匣里一道细金线，四角各一个包角（亮的 L 线）与一枚菱形角钉。九宫切片用（切 12，画在 40×40 里）；
// part：'up' 只画上边与左右（匣的上半，下边与下半共一道边）、'dn' 只画下边与左右、'all' 四边都画
function fineFrame(part) {
  const dim = `stroke='#c9a45c' stroke-opacity='.3' stroke-width='1' fill='none'`;
  const brt = `stroke='#e8c982' stroke-opacity='.88' stroke-width='1.2' fill='none' stroke-linecap='square'`;
  const stud = (x, y) => `<path d='M${x} ${y - 2.4}L${x + 2.4} ${y}L${x} ${y + 2.4}L${x - 2.4} ${y}Z' fill='#f2d88a' fill-opacity='.95'/>`;
  let d = `<path d='M4.5 12V28M35.5 12V28' ${dim}/>`;
  if (part === 'up' || part === 'all') d += `<path d='M12 4.5H28' ${dim}/><path d='M4.5 12V4.5H12M35.5 12V4.5H28' ${brt}/>` + stud(4.5, 4.5) + stud(35.5, 4.5);
  if (part !== 'up') d += `<path d='M12 35.5H28' ${dim}/><path d='M4.5 28V35.5H12M35.5 28V35.5H28' ${brt}/>` + stud(4.5, 35.5) + stud(35.5, 35.5);
  return svgURI(40, 40, d);
}

// 舆图右下那一角的三枚小图标：检府州（放大镜）、看法的收放（朝左的尖括号，朝右由样式翻过来）、暂停卷（三横）。线刻金，不带底
const seekIcon = () => svgURI(24, 24, `<g fill='none' stroke='#e9d094' stroke-linecap='round'><circle cx='10.2' cy='10.2' r='5.6' stroke-width='1.7'/><path d='M14.4 14.4L19.6 19.6' stroke-width='2'/><path d='M7.6 8.4Q8.4 6.9 10 6.7' stroke='#fff6d8' stroke-opacity='.6' stroke-width='1'/></g>`);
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
  root.setProperty('--lac-grain', lacquerGrain());
  root.setProperty('--fleck-up', goldFleck(470, 60, 26, 3));      // 右下一角的漆匣：上半、下半、历牌框各撒一幅金屑
  root.setProperty('--fleck-dn', goldFleck(470, 60, 22, 8));
  root.setProperty('--fleck-card', goldFleck(140, 180, 18, 21));
  root.setProperty('--bead-ring', beadRing('#f6e2a8'));
  root.setProperty('--frame-up', fineFrame('up'));
  root.setProperty('--frame-dn', fineFrame('dn'));
  root.setProperty('--frame-all', fineFrame('all'));
  root.setProperty('--ic-seek', seekIcon());
  root.setProperty('--ic-chev', chevIcon());
  root.setProperty('--ic-menu', menuIcon());
  root.setProperty('--ling-qing', lingTile('#76837f'));
  root.setProperty('--ling-brown', lingTile('#6b5a3e', { light: 'rgba(255,240,210,0.12)', seed: 5 }));
  root.setProperty('--ling-mi', lingTile('#d4c49c', { light: 'rgba(255,252,240,0.22)', seed: 7 }));
}
