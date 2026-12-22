// 剧本工坊 · 书封：线装书的一面——布面、订线、一贴题签。开卷页的各卷、立意起稿的样子都用它。
import { h } from '../../core/dom.js';

// 卷名「甲——乙」：甲是题，乙是副题；「（官方）」一类尾注不上封面
export function splitName(name) {
  const [a, ...b] = String(name || '').replace(/（官方）/g, '').split(/——|—/);
  return [a.trim(), b.join('—').trim()];
}

// 题签竖着写，大的排得下六个字、小的四个：先取题里头一截（「甲·乙」取甲）
export const slipText = (name, room = 6) => [...splitName(name)[0].split('·')[0].replace(/\s+/g, '')].slice(0, room).join('');

// 布色：给了第几种照给的；没给随卷名走（同一卷回回同一色）
const TONES = 5;
export function toneOf(name) {
  let n = 0;
  for (const c of String(name || '')) n = (n * 31 + c.codePointAt(0)) >>> 0;
  return n % TONES;
}

export function cover(name, { tone = toneOf(name), small = false } = {}) {
  return h('span.ws-cover.t' + (tone % TONES) + (small ? '.small' : ''), { 'aria-hidden': 'true' }, h('b', slipText(name, small ? 4 : 6) || '新稿'));
}
