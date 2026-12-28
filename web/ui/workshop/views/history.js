// 剧本工坊 · 改动史：横栏「改动 N」底下垂的一张单子，一笔一行，新的在上，朱点是眼下这一笔。
// 点哪一行，稿子就回到写完那一笔的样子——往回退、往前重做是一回事；上头淡着的是退掉了的，再点还回得去。
import { h, replaceChildren as put } from '../../core/dom.js';
import { slip } from './slip.js';

const hhmm = (at) => { const d = new Date(at); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

// face：横栏上那枚钮；doc()：眼下的工作本。还 { el, open, close, paint }
export function createHistory(face, doc) {
  let list = null, now = null;   // 单子；眼下这一笔的那一行
  function paint() {
    if (!s.shown() || !doc()) return;
    const { done, undone, cut } = doc().history(), at = list.contains(document.activeElement), top = list.scrollTop;
    let told = '';   // 同一分钟的只在头一行写时辰
    const row = (id, on, cls, when, ...label) => {
      const time = when === told ? '' : when;
      told = when;
      const el = h('button' + cls + (on ? '.on' : ''), { type: 'button', 'aria-current': on ? 'step' : null, onclick: () => doc().goTo(id) }, h('span', label), time ? h('small', time) : null);
      if (on) now = el;
      return el;
    };
    const WHO = { guoshi: () => h('i.shi'), atlas: () => h('em', '舆图') };
    const line = (e, on, cls) => row(e.id, on, cls, hhmm(e.at), WHO[e.kind]?.(), e.kind === 'guoshi' ? e.label.replace(/^国师：/, '') : e.label);
    // undone 头一条是下一笔要重做的：挨着眼下摆，越远的越靠上
    put(list, undone.slice().reverse().map((e) => line(e, false, '.gone')), done.slice().reverse().map((e, i) => line(e, !i, '')),
      cut ? h('p.ws-pick-none', '再早的记不下了，退不回去。') : row('base', !done.length, '', '', '开卷时'));
    list.scrollTop = top;
    if (at) now.focus({ preventScroll: true });
  }
  const s = slip(face, () => {
    list = h('div.ws-shi', { onkeydown: (e) => {
      if (e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      const rows = [...list.children], to = rows[rows.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (to && to.tagName === 'BUTTON') to.focus();
    } });
    return { body: [h('p.ws-pick-none', '点哪一笔，稿子就回到写完那一笔的样子。'), list], ready: () => { paint(); now.focus({ preventScroll: true }); now.scrollIntoView?.({ block: 'nearest' }); s.place(); } };
  }, { cls: '.shi-l', end: true });
  return { el: s.el, open: s.open, close: s.close, paint };
}
