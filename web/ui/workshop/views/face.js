// 剧本工坊 · 小像：名录、题头、定主角、舆图的侧签共用的一枚。人物是像（没有像、没载到的写名的头一个字），底边一道所属势力的色；
// 势力是一面旗；别的条目有所属的，给一点那一方的色。
import { h } from '../../core/dom.js';
import * as start from '../../adapter/workshop-start.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 势力自身的色；人物、部队……有所属势力的用那一家的色
export function colorOf(top, item, sc) {
  if (!isPlain(item)) return '';
  if (top === 'factions') return typeof item.color === 'string' ? item.color : '';
  if (item.faction && Array.isArray(sc.factions)) {
    const f = sc.factions.find((x) => x && (x.name === item.faction || x.id === item.faction));
    return f && typeof f.color === 'string' ? f.color : '';
  }
  return '';
}

export function badge(top, item, color, cls = 'ws-face') {
  if (top !== 'characters' && top !== 'factions') return color ? h('i.ws-dot', { style: { background: color } }) : null;
  const src = top === 'characters' && isPlain(item) ? start.portrait(item.portrait) : '';
  const img = src ? h('img', { src, alt: '', loading: 'lazy', decoding: 'async' }) : null;
  if (img) img.addEventListener('error', () => img.remove(), { once: true });
  return h('span.' + cls + (top === 'factions' ? '.flag' : ''), { '--c': color || null }, [...String((item && item.name) || '？')][0], img);
}
