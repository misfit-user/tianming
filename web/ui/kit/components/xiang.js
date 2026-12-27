// 像：一幅装裱着的小像，左边可贴榜题（官名），右上角可钤一方小记（「新授」「首推」），脚下可压一条去向（「赴任」）。
// 没有写像的写姓氏；姓名未详的画一个没勾完的影子；空着的是一方虚框，框里朱书一两个字（「缺」「不除」）。
// xiang({ name, portrait, tie: ['首辅', '建极殿大学士'], seal, way, blank, empty }) → [榜题, 像]，放进带 .q-xiang 的格子里（kit/xiang.css）；
// 大小由外头的 --face（像宽）、--tie（榜题最窄处）定；在格子上加 .on，榜题就换朱地
import { h } from '../../core/dom.js';

const initial = (name) => h('i', [...String(name || '')][0] || '');

export function xiang({ name = '', portrait = '', tie = [], seal = '', way = '', blank = false, empty = '' } = {}) {
  const face = empty ? h('i', empty) : blank ? null
    : portrait ? h('img', { src: portrait, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', onerror: (e) => e.target.replaceWith(initial(name)) }) : initial(name);
  return [
    tie.length ? h('span.q-tie', tie.map((x) => h('span', x))) : null,
    h('span.q-face' + (empty ? '.empty' : blank ? '.blank' : ''), face, seal ? h('em.seal', seal) : null, way ? h('em.way', way) : null)
  ];
}
