// 剧本工坊 · 舆图签上的落笔处：一行字，名录里挑一个，竖签里抽一支。样子与别章的字段一样，写法不同——
// 舆图的改动要经引擎核过（名字牵动区划、名录，归属牵动户口、税赋），所以不逐字写，回车、移开才算。
import { h } from '../../core/dom.js';
import { slip } from '../views/slip.js';
import { roster } from '../views/roster.js';
import { lots } from '../views/choice.js';
import { fold } from '../../core/hanzi.js';

export const field = (label, control, hint = '') => h('div.ws-f', h('label', label), h('div.ws-v', control, hint ? h('p.ws-hint', hint) : null));

// 一行字，改定才写：commit(字) 还成不成。Esc 放回原字
export function nameIn(value, commit, { fk = '', off = false, ph = '', empty = false } = {}) {
  const was = String(value || '');
  const input = h('input.ws-in', { type: 'text', value: was, placeholder: ph, disabled: off, spellcheck: 'false', dataset: { fk },
    onkeydown: (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.stopPropagation(); input.value = was; input.classList.remove('bad'); input.blur(); } else if (e.key === 'Enter') input.blur();
    },
    oninput: () => input.classList.remove('bad'),
    onchange: () => {
      const v = input.value.trim();
      if (v === was.trim()) return;
      if (!v && !empty) { input.value = was; return; }
      if (!commit(v)) input.classList.add('bad');
    } });
  return input;
}

// 一行字，随写随记（还没成的草图、分设的新名）；回车就办。set(字, 那一格, 还在拼着音没有)
export const noteIn = (value, set, done, { fk = '', ph = '' } = {}) => h('input.ws-in', { type: 'text', value: value || '', placeholder: ph, spellcheck: 'false', dataset: { fk },
  oninput: (e) => set(e.target.value, e.target, !!e.isComposing), oncompositionend: (e) => set(e.target.value, e.target, false), onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(); } } });

const face = (o, popup) => h('button.ws-in.ws-link.ws-sel', { type: 'button', 'aria-haspopup': popup, disabled: !!o.off, title: o.title || null, dataset: { fk: o.fk } },
  o.dot ? h('i.ws-dot', { '--c': o.dot }) : null, h('span' + (o.text ? '' : '.ws-ph'), o.text || o.ph || '未定'));

// 从名录里挑。rows：[{ v, name, note, dot, more（不摆出来、也寻得到的字） }]，cur：眼下是哪个 v；write：名录里没有的，照写着的字办（新设一道）
export function fromRoster(o) {
  const btn = face(o, 'listbox');
  const s = roster(btn, {
    find: (q) => o.rows.filter((r) => !q || fold(r.name + ' ' + (r.more || '')).includes(fold(q))),
    row: (r) => [r.dot ? h('i.ws-dot', { '--c': r.dot }) : null, h('b', r.name), r.note ? h('small.n', r.note) : null],
    start: () => Math.max(0, o.rows.findIndex((r) => r.v === o.cur)),
    pick: (r) => { s.close(true); if (r.v !== o.cur) o.pick(r.v); },
    write: o.write ? (q) => { s.close(true); o.write(q); } : null,
    known: (q) => o.rows.some((r) => r.name === q),
    hint: () => o.hint || '寻一个', none: () => o.none || '没有合的'
  });
  return s.el;
}

// 几样里抽一支。options：[[值, 名]…]
export function fromLots(o) {
  const btn = face(o, 'listbox');
  return slip(btn, (close) => lots(o.options, o.cur, (v) => { close(true); if (v !== o.cur) o.pick(v); }), { cls: '.rack' }).el;
}
