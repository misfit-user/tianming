// 剧本工坊 · 卷首横栏：左边印与卷名；中间退、进与检索；右边撤销重做、改动史、存卷、试玩、国师席、⋯、掩卷。
// 只管摆与画，事都交给 on 里的那几样；每回重绘改字、改样子，不换钮。
import { h, replaceChildren as put } from '../../core/dom.js';
import { yapai, sealButton } from '../../kit/index.js';
import { icon } from '../agent/icons.js';
import { menuButton } from './menu.js';

// 悬停的话直接写成签条的（data-tiao），随时可改；只有图的钮另给读屏的名
const tip = (el, text) => { if (el.dataset.tiao !== text) { el.dataset.tiao = text; if (!el.textContent) el.setAttribute('aria-label', text); } };

// on：{ home, back, forward, find, undo, redo, history, save, play, dock, close }；menu：⋯ 里的几条（点开时现取）；
// noPlay：试玩用不了的缘由（用得了的为空）
export function createTopbar({ on, menu, noPlay = '' }) {
  const key = (ic, act, cls = '', label = '') => h('button.ws-key' + cls, { type: 'button', onclick: () => act() }, icon(ic), label ? h('span', label) : null);

  const seal = sealButton({ chars: ['著', '卷'], size: '2.5rem', title: '卷源：换一卷', rotate: -4, onclick: () => on.home() });
  seal.classList.add('ws-home');
  const name = h('b'), sub = h('small');

  const back = key('back', on.back), fwd = key('next', on.forward);
  const find = h('button.ws-seek', { type: 'button', 'aria-haspopup': 'dialog', onclick: () => on.find() }, icon('search'), h('span', '寻人、势力、事件、区划、字段'), h('kbd', 'Ctrl K'));
  const way = h('div.ws-way', back, fwd, find);

  const undo = key('undo', on.undo), redo = key('redo', on.redo);
  const n = h('span');
  const hist = h('button.ws-key.ws-count', { type: 'button', 'aria-haspopup': 'dialog', onclick: () => on.history() }, n);
  const state = h('span.ws-state');
  const save = yapai('存卷', { onclick: () => on.save() });
  const play = h('button.ws-play' + (noPlay ? '.off' : ''), { type: 'button', 'aria-disabled': noPlay ? 'true' : null, onclick: () => on.play() }, icon('play'), h('span', '试玩'));
  const edits = h('div.ws-acts', undo, redo, hist);
  const file = h('div.ws-acts', state, save, play);

  const dock = key('side', on.dock, '.ws-dockkey', '国师');
  const more = menuButton(icon('more'), menu, { title: '写回、导出、换卷，字段怎么显', base: 'ws-key' });
  const close = yapai('掩卷', { onclick: () => on.close() });
  tip(close, '收起工坊：稿子留着，再点「著卷」回来');
  const tail = h('div.ws-acts', dock, more, close);

  const el = h('header.ws-bar', seal, h('div.ws-name', name, sub), way, edits, file, tail);

  // s：{ sc, project, doc, saving, dirty, savedAt（几点几分）, prev, next（退、进到哪）, dock（有没有）, docked（开着没有） }
  function paint(s) {
    const sc = s.sc;
    name.textContent = sc ? sc.name || '未命名剧本' : '剧本工坊';
    if (sc) {
      const own = s.project.source && s.project.source.kind === 'official' ? '官方底本的副本' : s.project.id ? '' : '新稿';
      put(sub, [sc.dynasty, sc.era, sc.role].filter(Boolean).join(' · ') || '（时代未填）', own ? h('i', own) : null);
    } else put(sub, '改一卷，或另起一卷');
    for (const g of [way, edits, file]) g.hidden = !sc;
    dock.hidden = !s.dock;
    dock.classList.toggle('on', !!s.docked);
    dock.setAttribute('aria-pressed', String(!!s.docked));
    tip(dock, s.docked ? '收起国师席' : '展开国师席');
    more.hidden = !sc;
    if (!sc) return;
    back.disabled = !s.prev;
    fwd.disabled = !s.next;
    tip(back, s.prev ? '退回：' + s.prev + '（Alt ←）' : '退回上一处');
    tip(fwd, s.next ? '再到：' + s.next + '（Alt →）' : '再到下一处');
    tip(find, '检索整卷（Ctrl K）');
    const { done, undone } = s.doc.history();
    const last = done[done.length - 1], ahead = undone[0];
    undo.disabled = !s.doc.canUndo();
    redo.disabled = !s.doc.canRedo();
    tip(undo, last ? '撤销：' + last.label + '（Ctrl Z）' : '撤销（Ctrl Z）');
    tip(redo, ahead ? '重做：' + ahead.label + '（Ctrl Shift Z）' : '重做（Ctrl Shift Z）');
    n.textContent = '改动 ' + s.doc.editCount();
    tip(hist, '改动史：每一笔都在，可撤回到哪一笔之前');
    state.className = 'ws-state' + (s.dirty ? ' warn' : '');
    state.textContent = s.saving ? '存卷中……' : s.dirty ? '未存' : s.savedAt ? '已存 ' + s.savedAt : '';
    save.classList.toggle('dirty', !!s.dirty);
    tip(save, '存进工坊卷宗（Ctrl S）');
    tip(play, noPlay || '以此稿开一局：另起一份试玩，不动这一卷');
  }
  return { el, find, hist, paint };
}
