// 右缘书目：一摞线装书平摞在账簿右边，书根朝外，题名写在书根上；翻开的那一册抽出半截，正抵着摊开的册页。
// 哪几本、题什么名、里头是什么，由身份档给（model/identity.js 的 books）；点一册之后先收哪一册、翻到哪里，归书案（desk.js 的 onBook）。
//   const s = createShumu({ onOpen: (key) => {}, isOpen: (key) => 那一册可开着 });
//   s.el；s.stock(books) 换一架书；s.flag(key, '待钦定三甲') 那一册里夹一枚朱签（空则撤）；
//   s.look() 重看开着的是哪一册——册、寻人开合，卷收起，自会来看（不论从哪里点开、怎么收的）；行囊、邸报是卷，展开时由书案叫一声
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { shugen, tiao } from '../kit/index.js';

export function createShumu({ onOpen, isOpen }) {
  const el = h('nav.rail', { 'aria-label': '书目' });
  const rows = new Map();   // 键 → { b, due }
  let at = '';

  const mark = () => { for (const [key, r] of rows) { r.b.classList.toggle('on', key === at); r.b.setAttribute('aria-expanded', String(key === at)); } };
  function look() {
    at = [...rows.keys()].find(isOpen) || '';
    mark();
  }
  function stock(books) {
    rows.clear();
    books.forEach(({ key, name, note }, i) => {
      const row = { b: shugen({ name, key, onclick: () => onOpen(key) }), due: '' };
      row.b.style.setProperty('--i', String(i));   // 第几册：落座时一册一册插回来（world.css 的 .lai）
      tiao(row.b, () => ({ title: name, text: [row.due, note, i < 10 ? `Shift＋${(i + 1) % 10}` : ''].filter(Boolean).join('\n') }));
      rows.set(key, row);
    });
    replaceChildren(el, [...rows.values()].map((r) => r.b));
    document.documentElement.style.setProperty('--shu-n', String(books.length));   // 这一摞多高，提纲从它底下写起
    mark();
  }
  function flag(key, due) {
    const r = rows.get(key);
    if (!r || r.due === due) return;
    if (!r.due) r.b.append(h('i', { 'aria-hidden': 'true' }, '待'));
    else if (!due) r.b.lastElementChild.remove();
    r.due = due;
  }
  for (const turned of ['ce:turned', 'juan:shut', 'xunren:shown', 'xunren:hidden']) bus.on(turned, look);
  return { el, stock, look, flag };
}
