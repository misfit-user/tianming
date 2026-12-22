// 剧本工坊 · 卷首横栏：左边「著卷」一方印、一张题签写着卷名；中间退、进与检索；右边撤销重做、改动史、存卷、试玩、⋯、掩卷。
// 国师席收起来时，右边多一方国师的印：开着，这方印在手札头上；收了，就回到横栏里等着叫。
// 只管摆与画，事都交给 on 里的那几样；每回重绘改字、改样子，不换钮。
import { h, replaceChildren as put } from '../../core/dom.js';
import { yapai } from '../../kit/index.js';
import { icon } from '../agent/icons.js';
import { press } from '../agent/seals.js';
import { menuButton } from './menu.js';

// 悬停的话直接写成签条的（data-tiao），随时可改；只有图的钮另给读屏的名
const tip = (el, text) => { if (el.dataset.tiao !== text) { el.dataset.tiao = text; if (!el.textContent) el.setAttribute('aria-label', text); } };

// on：{ home, title, back, forward, find, undo, redo, history, save, play, dock, close }；menu：⋯ 里的几条（点开时现取）；
// noPlay：试玩用不了的缘由（用得了的为空）
export function createTopbar({ on, menu, noPlay = '' }) {
  const key = (ic, act, cls = '', label = '') => h('button.ws-key' + cls, { type: 'button', onclick: () => act() }, icon(ic), label ? h('span', label) : null);

  // 横栏两头各一方印：左头「著卷」，右头「国师」（席收起来时才在）
  const yin = (chars, cls, act, text) => { const b = press(h('button.ws-yin' + cls, { type: 'button', onclick: () => act() }), chars); tip(b, text); return b; };
  const seal = yin('著卷', '.ws-home', on.home, '卷源：换一卷');
  const name = h('b'), sub = h('small');
  const slip = h('button.ws-name', { type: 'button', onclick: () => on.title() }, name, sub);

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

  const dock = yin('国师', '.ws-dockkey', on.dock, '请国师：展开右手那一席');
  const more = menuButton(icon('more'), menu, { title: '写回、导出、换卷，字段怎么显', base: 'ws-key' });
  const close = yapai('掩卷', { onclick: () => on.close() });
  tip(close, '收起工坊：稿子留着，再点「著卷」回来');
  const tail = h('div.ws-acts', more, close, dock);

  const el = h('header.ws-bar', seal, slip, way, edits, file, tail);

  // s：{ sc, project, doc, saving, dirty, savedAt（几点几分）, prev, next（退、进到哪）, dock（有没有）, docked（开着没有） }
  function paint(s) {
    const sc = s.sc;
    name.textContent = sc ? sc.name || '未命名剧本' : '剧本工坊';
    if (sc) {
      const own = s.project.source && s.project.source.kind === 'official' ? '官方底本的副本' : s.project.id ? '' : '新稿';
      // 年号里已带着朝代的（大明·天启七年秋），朝代不另写
      const era = String(sc.era || ''), dyn = String(sc.dynasty || '');
      put(sub, [era.includes(dyn) ? '' : dyn, era, sc.role].filter(Boolean).join(' · ') || '（时代未填）', own ? h('i', own) : null);
      tip(slip, '卷名、朝代、年号、主角身份：到「要目」里改');
    } else { put(sub, '改一卷，或另起一卷'); tip(slip, ''); }
    slip.disabled = !sc;
    for (const g of [way, edits, file]) g.hidden = !sc;
    dock.hidden = !s.dock || !!s.docked;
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
  return { el, find, hist, dock, paint };
}
