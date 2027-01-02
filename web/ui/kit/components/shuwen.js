// 竖排的长文怎么写：字里没有横躺着的洋数字；引号用「」；括注写成双行小注——列里并排两行半大的字，先右后左，不带括号。
import { h } from '../../core/dom.js';
import { cnNum } from '../../core/numerals.js';

const zi = (d) => [...d].map((c) => '〇一二三四五六七八九'[c]).join('');
// 三位往上的多是年份，逐位写；后头跟着量词的才照数写
const LIANG = /[余多万亿千百石两人户口里匹骑兵名员贯斤亩顷]/;
const MAX = 24;            // 小注再长，列尾要空出一大截，就不分两行了

// 一段话里的数目、引号、括号改成竖写的样子
export const shuzi = (text) => String(text || '').replace(/["“]([^"”]*)["”]/g, '「$1」').replace(/‘([^’]*)’/g, '『$1』').replace(/\(/g, '（').replace(/\)/g, '）')
  .replace(/(\d)\s*[-–—~～]\s*(?=\d)/g, '$1至')
  .replace(/(\d+)(?:\.(\d+))?(%?)(.?)/g, (_m, n, dot, cheng, next) => (cheng ? '百分之' : '') + (dot ? `${cnNum(n)}点${zi(dot)}` : n.length > 2 && !cheng && !LIANG.test(next) ? zi(n) : cnNum(n)) + next);

// 两行分在哪儿：对半，左右两格之内有顿得住的字就让它
function half(t) {
  const c = [...t], mid = Math.ceil(c.length / 2), cut = [0, -1, 1, -2, 2].map((d) => mid + d).find((i) => i > 0 && i < c.length && /[至、，；。年月日·]/.test(c[i - 1])) || mid;
  return [c.slice(0, cut), c.slice(cut)].map((x) => h('span', x.join('')));
}

// → 一串字与小注，交给 h()
export const shuwen = (text) => shuzi(text).split(/(（[^（）]+）)/).map((t, i) => {
  if (!(i % 2)) return t;
  return t.length > MAX + 2 ? h('small.q-zhu', t) : h('small.q-zhu.jia', { role: 'note', 'aria-label': t }, half(t.slice(1, -1)));
}).filter(Boolean);
