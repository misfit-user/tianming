// 剧本工坊 · 一类一组的单子：像一张表，左一栏竖写是哪一类（只写一回名），右边一行一处。
// 写字的格子在外头，光标一直留在那里：↑↓ 挪着指、回车办指着的那一行。检索（finder.js）、笺上的点名与办事（agent/calling.js）用同一张。
import { h } from '../../core/dom.js';
import { fold } from '../../core/hanzi.js';

// 寻着的那几个字底下点朱
export function lit(text, words) {
  const low = fold(text), out = [];
  let i = 0;
  while (i < text.length) {
    let at = -1, len = 0;
    for (const w of words) { const n = low.indexOf(w, i); if (n >= 0 && (at < 0 || n < at)) { at = n; len = w.length; } }
    if (at < 0) break;
    out.push(text.slice(i, at), h('mark', text.slice(at, at + len)));
    i = at + len;
  }
  return out.concat(text.slice(i));
}
// 名在前、一句小字在后；名里合着的点在名上，名里没有的才点到小字上
export function nameLine(r, words) {
  const name = r.text || '（无名）', rest = words.filter((w) => !fold(name).includes(w));
  return [h('b', lit(name, words)), r.off || r.sub ? h('small', r.off || lit(r.sub, rest)) : null];
}

// box：外头写字的那一格（读屏凭它念指着的是哪一行）；id：各行编号打头的字，一页上几张单子不重。
// 重画一回：clear()，再拿 row(类名, 办什么, 摆什么, 用什么元素) 一行行做、group(类, 几行) 归成一组，摆好了 settle()。
// 眼下办不了的（办什么写 null）灰着摆出来，指不到它
export function hitList(box, label, id) {
  let flat = [], at = 0;
  const el = h('div.ws-hits', { role: 'listbox', 'aria-label': label, onmousedown: (e) => e.preventDefault() });   // 点单子时光标还留在那一格里
  function mark() {
    flat.forEach((r, i) => { r.el.classList.toggle('on', i === at); r.el.setAttribute('aria-selected', String(i === at)); });
    if (!flat[at]) { box.removeAttribute('aria-activedescendant'); return; }
    box.setAttribute('aria-activedescendant', flat[at].el.id);
    flat[at].el.scrollIntoView?.({ block: 'nearest' });
  }
  const point = (i) => { at = Math.max(0, Math.min(flat.length - 1, i)); mark(); };
  function row(cls, run, body, cell = 'button.ws-pick-row') {
    if (!run) return h(cell + cls + '.off', { type: 'button', role: 'option', 'aria-disabled': 'true', tabindex: '-1' }, body);
    const i = flat.length;
    const r = h(cell + cls, { type: 'button', role: 'option', id: id + '-' + i, tabindex: '-1', onclick: run, onpointermove: () => { if (at !== i) { at = i; mark(); } } }, body);
    flat.push({ el: r, run });
    return r;
  }
  const group = (kind, rows) => h('section', { role: 'group', 'aria-label': kind }, h('i' + (rows.length > 1 ? '' : '.one'), { 'aria-hidden': 'true' }, kind), h('div', rows));
  return { el, row, group, mark, clear: () => { flat = []; }, top: () => { at = 0; }, settle: () => point(at), move: (by) => point(at + by), run: () => flat[at]?.run(), at: () => at };
}
