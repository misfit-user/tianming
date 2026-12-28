// 贴黄：从账簿左边露出来的一叠黄签，一事一签——签头一道色（朱要紧、石青待断、石绿来函、金科举），竖写事名，底下朱笔记件数；点一枚就去办那一件。
// 紧挨账簿的一枚最要紧，往左依次，至多六枚。数变了就在原签上改，新到的才从纸底下抽出来：不整排重画，否则日日都在动。
//   const t = createTiehuang();
//   t.el；t.set([{ key, label 事名, n 件数（不论件的不给）, title, tip, tone: 'zhu'|'qing'|'lv'|'jin', go }])
import { h } from '../core/dom.js';
import { hant } from '../core/hant.js';
import { num } from '../core/numerals.js';
import { tiao } from '../kit/index.js';

const MOST = 6;

export function createTiehuang() {
  const el = h('nav.hm-alerts', { 'aria-label': '待办' });
  const slips = new Map();   // 键 → { b, name, count, it }

  function make() {
    const s = { name: h('b'), count: h('span'), it: null };
    s.b = tiao(h('button', { type: 'button', onclick: () => s.it.go() }, s.name, s.count),
      () => ({ title: s.it.title, text: s.it.tip || (s.it.n ? `${num(s.it.n)}件，点开即办` : '点开即办') }));
    return s;
  }
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function set(items) {
    const list = items.slice(0, MOST);
    for (const [k, s] of slips) if (!list.some((it) => it.key === k)) { s.b.remove(); slips.delete(k); }
    list.forEach((it, i) => {
      if (!slips.has(it.key)) slips.set(it.key, make());
      const s = slips.get(it.key), n = it.n ? num(it.n) : '';
      s.it = it;
      s.b.className = `hm-alert t-${it.tone}`;
      s.b.setAttribute('aria-label', it.title + (n ? `，${n}件` : ''));
      put(s.name, hant(it.label));
      put(s.count, n);
      s.count.classList.toggle('d', /\d/.test(n));   // 阿拉伯数字横着写
      if (el.children[i] !== s.b) el.insertBefore(s.b, el.children[i] || null);
    });
  }
  return { el, set };
}
