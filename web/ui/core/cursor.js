// 光标：全游戏一只鎏金铜镞（同志 11-29 挑定鎏金铜镞，又定「全游戏统一这个就行，不用特殊」）。
// 交给系统画（CSS cursor），不自绘跟手；图一倍、二倍各一份，高分屏不糊。热点在镞尖。
// 一条样式盖住各处原有的光标（能点的手、点不了的禁、立绘的放大镜、推演时的等候、案上画布的十字……），
// 只有打字的地方照旧是系统竖线，好定位插字处。典章「光标」选「系统」就撤掉这条，各处回到原先的系统光标。
// 图与光标对照页第二版「鎏金铜镞·平时」那张一笔不差。

const SIZE = 32;            // 在 32×32 的格子里画，原大即 32 CSS 像素
const HOT = [2, 2];         // 镞尖
const FALLBACK = 'default'; // 图载不出时的系统光标

// 双翼铜镞：中间起脊，两面一明一暗，后掠两翼，带一截铜铤缠金箍；沿左上到右下的对角线摆
const BODY = 'M2 2Q2.42 10.06 8.29 16.21L9.21 11.19L16.21 18.19A1.4 1.4 0 0 0 18.19 16.21L11.19 9.21L16.21 8.29Q10.06 2.42 2 2Z';
const LIT = 'M2 2Q10.06 2.42 16.21 8.29L11.19 9.21L10.2 10.2Z';      // 亮的那面
const TANG = 'M9.21 11.19L16.21 18.19A1.4 1.4 0 0 0 18.19 16.21L11.19 9.21Z'; // 铤
const BAND = 'M10.27 12.39L12.39 10.27L13.24 11.12L11.12 13.24Z';    // 金箍
const RIDGE = 'M2.7 2.7L9.8 9.8';                                     // 脊上一线高光
const RIM = '#2b1906';

function grad(id, stops) {
  const s = stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('');
  return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${s}</linearGradient>`;
}

// 光标图（SVG 文字）；px 是图的像素宽高，画面始终是 32 格
export function cursorSvg(px) {
  const defs = grad('bd', [[0, '#c0913b'], [1, '#6a4614']])
    + grad('bl', [[0, '#fdeaa8'], [1, '#d1a64e']])
    + grad('bt', [[0, '#8f6225'], [1, '#4b2f10']])
    + grad('gd', [[0, '#f8e19a'], [0.5, '#d8b058'], [1, '#9a7330']]);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${defs}</defs>`
    + `<g transform="translate(1 1.3)" opacity=".3"><path d="${BODY}" fill="#000" fill-rule="evenodd"/></g>`
    + `<path d="${BODY}" fill="none" stroke="${RIM}" stroke-width="2.4" stroke-linejoin="round"/>`
    + `<path d="${BODY}" fill="url(#bd)"/><path d="${LIT}" fill="url(#bl)"/><path d="${TANG}" fill="url(#bt)"/>`
    + `<path d="${BAND}" fill="url(#gd)" stroke="${RIM}" stroke-width=".6"/>`
    + `<path d="${RIDGE}" stroke="#fff6d6" stroke-opacity=".9" stroke-width=".8" stroke-linecap="round"/>`
    + '</svg>';
}

// cursor 的三种写法，依次写进同一条样式：浏览器不认的那种整句丢掉，留下它认得的最后一种
// （先一倍图；再带前缀的一倍二倍；再不带前缀的一倍二倍）
export function cursorValues() {
  const url = (px) => `url("data:image/svg+xml,${encodeURIComponent(cursorSvg(px))}")`;
  const one = url(SIZE), two = url(SIZE * 2);
  const tail = ` ${HOT[0]} ${HOT[1]}, ${FALLBACK}`;
  return [one + tail, `-webkit-image-set(${one} 1x, ${two} 2x)${tail}`, `image-set(${one} 1x, ${two} 2x)${tail}`];
}

const OWN = 'html[data-cursor="own"]';
const TYPING = ['input:not([type])', 'input[type="text"]', 'input[type="search"]', 'input[type="number"]', 'input[type="password"]',
  'input[type="email"]', 'input[type="url"]', 'input[type="tel"]', 'textarea', '[contenteditable]:not([contenteditable="false"])'];

// 盖住各处的那条样式：带 !important，连脚本写在元素上的（案上画布）也盖得住；打字的地方特指更高，仍是竖线
export function cursorCss() {
  const decls = cursorValues().map((v) => `cursor: ${v} !important;`).join('\n  ');
  return `${OWN}, ${OWN} * {\n  ${decls}\n}\n${OWN} :is(${TYPING.join(', ')}) { cursor: text !important; }\n`;
}

// mode：own 本作 | system 系统；样式头一回用到本作时才挂上。
// 带 data-ui：新前端停用老界面样式时（adapter/kernel.js disableLegacyStyles）认这个记号留下它
export function applyCursor(mode, doc = globalThis.document) {
  if (!doc) return;
  const own = mode !== 'system';
  if (own && !doc.getElementById('tm-cursor')) {
    const style = doc.createElement('style');
    style.id = 'tm-cursor';
    style.dataset.ui = 'cursor';
    style.textContent = cursorCss();
    doc.head.appendChild(style);
  }
  doc.documentElement.dataset.cursor = own ? 'own' : 'system';
}
