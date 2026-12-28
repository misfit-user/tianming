// 国师席 · 折子定了之后：落了的收成一张短笺——落了几处、动了谁（点名翻过去），撤得回、也落得回；放弃的、作废的收成一行。折子都折在底下，要看再展开。
import { h } from '../../core/dom.js';
import { tiao } from '../../kit/index.js';
import { yin, press } from './seals.js';

const NAMES = 12;
// 动了谁：点名翻过去；添的前头一枚＋，删的划去。who：[{ op, name, noun, run }]（run 缺：翻不过去）；total：共几样（只记了前头一截的）
export const whoLine = (who, total = who.length) => (who.length ? h('p.ag-who', who.slice(0, NAMES).map((w) => (w.run ? h('button.' + w.op, { type: 'button', title: '翻到' + (w.noun ? w.noun : '') + '「' + w.name + '」', onclick: () => w.run() }, w.name)
  : h('span.' + w.op, { title: w.op === 'rm' ? '删去了' : null }, w.name))), total > NAMES ? h('small', '等 ' + total + ' 样') : null) : null);
// 折在底下的折子。给的是函数的（翻出来的旧话），点开才画：folio(格子)；要先画上的叫 draw()，回的是 folio 回的那一样
export function past(label, folio, open = false, ontoggle = () => {}) {
  if (typeof folio !== 'function') return h('details.ag-past', h('summary', label), folio);
  let got = null;
  const box = h('div.ag-folio.plain'), draw = () => (got = got || [folio(box)])[0];
  const d = h('details.ag-past', { open, ontoggle: () => { ontoggle(d.open); if (d.open) draw(); } }, h('summary', label), box);
  if (open) draw();
  return Object.assign(d, { draw });
}

// 落回去：一并撤的几笔是一回撤的，要落就都落
export const againTip = (n) => (n > 1 ? '一并撤掉的 ' + n + ' 笔，都再落上' : '把撤掉的再落上');

// 放弃了、作废了：一行话，折子折在底下
export const shelved = (text, folio) => h('div.ag-shelved', h('span', text), folio ? past('看那份折子', folio) : null);

// n：落下几处；due：照落下的稿子核过，没办足的几件差事，一件一句；extras：一句一句的小字，tail：跟在后头的一截（可缺）；who 见 whoLine；folio：折子；onmap(折着的折子)：动过舆图的，图上圈出来看；next：[{ label, tip, run }] 接着做什么
// onback()：撤回；onagain()：落回 → { el, set({ undone, again, lost, absent }), quiet() }。again：眼下一步落得回几笔（0：落不回）；lost：账上没有这一笔了，撤不了；
// absent：落了笔、卷却没存，眼下不在稿上；quiet：接着说别的了，「接下来」收掉
export function landedCard({ n, due = [], extras = [], tail = null, who = [], folio, onmap = null, next = [], onback, onagain }) {
  let gone = false, some = 0;
  const seal = yin('落', { cls: '.stamp' }), head = h('b'), act = h('button.ag-link.ag-back', { type: 'button', onclick: () => (gone ? onagain() : onback()) });
  tiao(act, () => ({ text: gone ? againTip(some) : '这一笔整个退回去；落得回来' }));
  const more = next.length ? h('div.ag-next', h('small', '接下来'), next.map((x) => h('button', { type: 'button', title: x.tip || null, onclick: () => x.run() }, x.label))) : null;
  const fold = folio ? past('折子', folio) : null;
  const see = onmap ? h('button.ag-link', { type: 'button', title: '改到的几处在舆图上圈出来，落笔前后翻着比', onclick: () => onmap(fold) }, '图上看') : null;
  const el = h('section.ag-landed', h('header', seal, head, see, act), whoLine(who),
    due.length ? h('p.ag-due', '差事没办足：' + due.slice(0, 2).join('；') + (due.length > 2 ? '；还有 ' + (due.length - 2) + ' 件' : '')) : null,
    extras.length || tail ? h('p.ag-extra', extras.map((x) => h('small', x)), tail) : null, fold, more);
  function set({ undone, again = 0, lost = false, absent = false }) {
    const off = undone || absent;
    gone = undone;
    some = again;
    el.classList.toggle('undone', off);
    press(seal, undone ? '撤' : '落', { paste: off ? 'hui' : 'zhu' });
    head.textContent = undone ? '撤回了这 ' + n + ' 处' : absent ? '落过 ' + n + ' 处，后来卷没存，不在稿上了' : '已落笔 ' + n + ' 处';
    act.textContent = undone ? '落回去' : '撤回';
    act.hidden = lost || absent || (undone && !again);
    if (see) see.hidden = off || lost;
    if (more) more.hidden = off;
  }
  set({ undone: false });
  return { el, set, quiet() { if (more) more.remove(); } };
}
