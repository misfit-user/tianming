// 剧本工坊 · 版心：一叶稿本的折缝。有名录的，它在名录与案头之间；没有名录的，在版框左缘。
// 上下两枚鱼尾就是翻：有名录的照名录眼下的次序翻到上一条、下一条，没有的翻到上一页、下一页。
// 鱼尾之间写章名、卷名，末了是第几、共几；当中空着的一截可以嵌一样东西（舆图页的远近尺）。
import { h } from '../../core/dom.js';
import { splitName } from './cover.js';
import { upright } from './upright.js';

const KEYS = { up: 'Alt ↑', dn: 'Alt ↓' };

// chapter 章名；book 剧本的全名（只写破折号前那一截）；onTurn(by)：-1 往前、1 往后；mid：嵌在空当里的
export function createSpine({ chapter, book, onTurn, mid = null }) {
  // 按下去不抢焦点：正写着哪一格，翻过去还落在那一格（由 onTurn 记着）
  const tail = (cls, by) => h('button.' + cls, { type: 'button', dataset: { fk: '#' + cls }, onmousedown: (e) => e.preventDefault(), onclick: () => onTurn(by) });
  const up = tail('up', -1), dn = tail('dn', 1);
  const at = h('b'), of = h('b');
  const el = h('div.ws-xin', { role: 'group', 'aria-label': '翻页' }, up, h('b', chapter), h('small', upright(splitName(book)[0])), h('i'), mid, mid ? h('i') : null, h('span', at, h('u'), of), dn);
  // prev、next：翻过去是哪里（一句话，作提示）；没有的给空，那一枚淡下去
  function paint({ at: n, of: total, prev = '', next = '' }) {
    at.textContent = n ? String(n) : '·';
    of.textContent = String(total);
    for (const [b, to, key] of [[up, prev, KEYS.up], [dn, next, KEYS.dn]]) {
      b.classList.toggle('off', !to);
      b.setAttribute('aria-disabled', String(!to));
      b.setAttribute('aria-label', to || (b === up ? '前头没有了' : '后头没有了'));
      b.title = to ? to + '　' + key : '';
    }
  }
  return { el, paint };
}
