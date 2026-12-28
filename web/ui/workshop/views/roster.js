// 剧本工坊 · 名录单：一行一条，写字就寻，↑↓ 挑、回车定。开合照 slip.js。
// 单子自带一行寻字的框；字本就写在外头的（成串的字末尾那一格），把那个框交进来：写着就列、不指着哪一条，回车仍是照写。
import { h } from '../../core/dom.js';
import { slip } from './slip.js';

const SHOW = 120;   // 一回至多列这么多条，余下的说一声，写字再寻

// face：贴着哪一处；o：{ find(q) 寻得哪几条, row(r) 这一条摆什么, pick(r), start()（开的时候先指着第几条）,
//   write(q)（照写着的字写；不给就只能挑）, known(q)（就是名录里的一条，不必给「照写」）, clear（给了脚下就有「清空」）,
//   hint()（框里的淡字）, none（一条也没有时怎么说）, box（外头那个框） }
export function roster(face, o) {
  let hits = [], at = 0, list = null, foot = null, q = o.box || null;
  const typed = () => (q ? q.value.trim() : '');
  const free = o.box ? -1 : 0;   // 字写在外头的：没按过 ↓ 就不指着哪一条
  const mark = () => {
    [...list.children].forEach((b, i) => b.classList.toggle('on', i === at));
    const on = list.children[at];
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  };
  const paint = () => {
    const all = o.find(typed()), t = typed();
    hits = all.slice(0, SHOW);
    at = Math.min(at, hits.length - 1);
    if (at < free) at = free;
    list.replaceChildren(...hits.map((r, i) => h('button.ws-pick-row', { type: 'button', role: 'option', tabindex: '-1', onclick: () => o.pick(r), onpointermove: () => { if (at !== i) { at = i; mark(); } } }, o.row(r))));
    if (!hits.length) list.append(h('p.ws-pick-none', o.none ? o.none(t) : '没有合的'));
    else if (all.length > SHOW) list.append(h('p.ws-pick-none', '还有 ' + (all.length - SHOW) + ' 条，写几个字再寻'));
    mark();
    foot.replaceChildren(...[                               // 原生 replaceChildren 不滤空，空的会写成「null」
      t && o.write && !o.known?.(t) ? h('button.ws-pb', { type: 'button', onclick: () => o.write(t) }, '照写「' + (t.length > 12 ? t.slice(0, 12) + '…' : t) + '」') : null,
      o.clear ? h('button.ws-pb.bare', { type: 'button', onclick: o.clear }, '清空') : null,
      h('small', o.box ? '↑↓ 挑 · 回车写上' : '↑↓ 挑 · 回车定')].filter(Boolean));
    s.place();
  };
  // 还不还：这一下按键归单子管了没有
  const onkey = (e) => {
    if (e.isComposing) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (e.altKey) return false;
      e.preventDefault();
      if (!s.shown()) { if (o.box && !o.find(typed()).length) return false; s.open(); return true; }
      at = Math.max(free, Math.min(hits.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      mark();
      return true;
    }
    if (!s.shown()) return false;
    if (e.key === 'Enter' && hits[at]) { e.preventDefault(); o.pick(hits[at]); return true; }
    if (e.key === 'Enter' && !o.box && o.write && typed()) { e.preventDefault(); o.write(typed()); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); s.close(!o.box); return true; }
    return false;
  };
  const s = slip(face, () => {
    const hint = o.hint ? o.hint() : '';
    if (!o.box) q = h('input.ws-in', { placeholder: hint, spellcheck: 'false', 'aria-label': hint, oninput: () => { at = free; paint(); }, onkeydown: onkey });
    list = h('div.ws-pick-list', { role: 'listbox', onmousedown: o.box ? (e) => e.preventDefault() : null });   // 字写在外头的，点单子时光标还留在那个框里
    foot = h('footer.ws-pick-foot');
    at = o.start ? o.start() : free;
    paint();
    return { body: [o.box ? null : q, list, foot], focus: o.box ? null : q, ready: mark };
  }, { cls: '.roll' });
  return Object.assign(s, { paint: () => { if (s.shown()) { at = free; paint(); } }, onkey });
}
