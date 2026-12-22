// 国师席的印。印只用在认人、交办、授权、定案这几处：国师的名章，呈与停，三档权限，定了之后盖的落、撤、可——别处不用，用多了就不算数了。
// 字用马善政体（简体刻得全）；一方只刻一回，往后取现成的。
import { h } from '../../core/dom.js';
import { sealCanvas } from '../../kit/index.js';

const FAMILY = 'TM-MaShanZheng';
// 泥色：朱、青（只看不动）、赭（要你过目）、墨（停）、灰（撤了的）
export const PASTE = Object.freeze({ zhu: '#ad2f1d', qing: '#2f5f74', zhe: '#91601d', mo: '#33231a', hui: '#94846a' });
const cut = new Map();   // 刻过的：字 + 刻法 + 泥色 → 图

function carve(key, chars, style, paste) {
  if (!cut.has(key)) {
    const seed = [...key].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9973, 7);
    const draw = () => sealCanvas({ chars: [...chars], style, w: 216, seed, family: FAMILY, color: PASTE[paste] }).toDataURL();
    cut.set(key, document.fonts.load('100px "' + FAMILY + '"', chars).then(draw, draw));
  }
  return cut.get(key);
}

// 在 el 上钤这一方；换字、换泥色时再钤一次（后来的为准）
export function press(el, chars, { style = 'bai', paste = 'zhu' } = {}) {
  const key = chars + '|' + style + '|' + paste;
  if (el.dataset.yin === key) return el;
  el.dataset.yin = key;
  carve(key, chars, style, paste).then((url) => { if (el.dataset.yin === key) el.style.backgroundImage = 'url(' + url + ')'; });
  return el;
}

// 一枚印文：只看，不能点。cls 如 '.stamp'（盖下去的那一下）
export const yin = (chars, { cls = '', ...o } = {}) => press(h('i.ag-yin' + cls, { 'aria-hidden': 'true' }), chars, o);

// 一方小「师」挂在根上（--yin-shi）：主案里凡是把话交国师的钮，前头都钤它（样式里的 .shi）
export function hangShi() {
  carve('师|bai|zhu', '师', 'bai', 'zhu').then((url) => document.documentElement.style.setProperty('--yin-shi', 'url(' + url + ')'));
}

// 三档权限各一方：[字, 泥色]
export const MODE_YIN = Object.freeze({ plan: ['策', { paste: 'qing' }], review: ['审', { paste: 'zhe' }], auto: ['行', { paste: 'zhu' }] });
