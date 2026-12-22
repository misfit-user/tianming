// 剧本工坊 · 改动史：横栏「改动 N」底下挂的一张单子。新的在上，撤回到哪一笔之前、重做到哪一笔都点得着。
import { h, replaceChildren as put } from '../../core/dom.js';

const hhmm = (at) => { const d = new Date(at); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

export function createHistory({ host, session, anchor }) {
  let box = null;
  const outside = (e) => { if (box && !box.contains(e.target) && !anchor.contains(e.target)) close(); };
  function close() {
    if (!box) return false;
    box.remove();
    box = null;
    anchor.classList.remove('on');
    document.removeEventListener('pointerdown', outside, true);
    return true;
  }
  function open() {
    if (box || !session.doc) return;
    box = h('div.ws-float.ws-hist', { role: 'dialog', 'aria-label': '改动史' });
    host.append(box);
    anchor.classList.add('on');
    paint();
    const a = anchor.getBoundingClientRect(), w = box.offsetWidth;
    box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, a.right - w)) + 'px';
    box.style.top = a.bottom + 6 + 'px';
    document.addEventListener('pointerdown', outside, true);
  }
  function paint() {
    if (!box || !session.doc) return;
    const doc = session.doc, { done, undone } = doc.history();
    const row = (e, cls, act, title, run) => h('li' + cls + '.k-' + e.kind, h('i', hhmm(e.at)), h('span', { title: e.label }, e.label), h('button.ws-pb.bare', { type: 'button', title, onclick: run }, act));
    // undone 头一条是下一笔要重做的：挨着做过的摆，越远的越靠上
    const rows = undone.map((e, i) => row(e, '.undone', '重做', '重做到这一笔', () => { for (let k = 0; k <= i; k++) doc.redo(); })).reverse()
      .concat(done.slice().reverse().map((e) => row(e, '', '撤回', '撤回到这一笔之前', () => doc.undoTo(e.id))));
    put(box, h('h4', '改动史', h('small', '新的在上；撤回了的灰着，可重做')),
      h('ol.ws-scroll', { dataset: { sk: 'hist' } }, rows.length ? rows : h('li', h('span.dim', '开卷以来还没有改动'))));
  }
  return { toggle: () => (box ? close() : open()), close, paint };
}
