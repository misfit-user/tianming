// 剧本工坊 · 一张折单：贴着一处展开，挑完就收。里头摆什么由各处自己填（小单、竖签、名录）。
// 单子挂在原处——那一格重画、撤走，它跟着没；显在最上一层（popover），滚动的栏、表格的边、后面的节都裁不着它。
// 朝下放不下就朝上开，右边放不下往左挪；页面滚动时跟着走，那一格滚没了就收。点别处、Esc、Tab 走开也收。
import { h } from '../../core/dom.js';

const GAP = 4, EDGE = 8;   // 离那一格、离窗边几个像素

// face：贴着哪一处（钮，或写字的框）；fill(close)：开的时候现填，还 { body, focus（光标先落在哪，不给就不挪）, ready（摆好了叫一声） }；
// cls：单子另加的类；end：与那一处右缘对齐（钮在右端的）。
// 还 { el（那一处连着单子）, open, close(光标回不回那一处), place, shown() }
export function slip(face, fill, { cls = '', end = false } = {}) {
  const el = h('span.ws-sl', face);
  let pop = null, up = false;
  const outside = (e) => { if (!el.isConnected || !el.contains(e.target)) close(); };
  const moved = (e) => { if (!el.isConnected) close(); else if (e.type !== 'scroll' || !pop.contains(e.target)) place(); };

  function place(first) {
    if (!pop) return;
    const r = face.getBoundingClientRect(), pane = face.closest('[data-sk]');
    const p = pane && pane.getBoundingClientRect();
    if (p && (r.bottom < p.top || r.top > p.bottom)) { close(); return; }
    const below = window.innerHeight - r.bottom - GAP - EDGE, above = r.top - GAP - EDGE;
    if (first) up = pop.offsetHeight > below && above > below;   // 朝哪边开，开的时候定下：寻着寻着短了也不来回跳
    pop.classList.toggle('up', up);
    pop.style.setProperty('--room', Math.max(96, up ? above : below) + 'px');
    const w = pop.offsetWidth;
    Object.assign(pop.style, {
      left: Math.max(EDGE, Math.min(window.innerWidth - w - EDGE, end ? r.right - w : r.left)) + 'px',
      top: up ? 'auto' : r.bottom + GAP + 'px', bottom: up ? window.innerHeight - r.top + GAP + 'px' : 'auto'
    });
  }
  const listen = (on) => {
    const f = on ? 'addEventListener' : 'removeEventListener';
    document[f]('pointerdown', outside, true);
    document[f]('scroll', moved, true);
    window[f]('resize', moved);
  };
  function open() {
    if (pop) return;
    const c = fill(close);
    pop = h('div.ws-pick' + cls, { popover: 'manual', onkeydown: (e) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); close(true); } } }, c.body);
    el.append(pop);
    pop.showPopover?.();
    place(true);
    face.setAttribute('aria-expanded', 'true');
    listen(true);
    if (c.focus) c.focus.focus({ preventScroll: true });
    c.ready?.();
  }
  function close(refocus) {
    if (!pop) return;
    const was = pop;
    pop = null;
    was.remove();
    face.setAttribute('aria-expanded', 'false');
    listen(false);
    if (refocus) face.focus({ preventScroll: true });
  }
  // Tab 走出去也收（窗口失焦那种没有去处的不算）
  el.addEventListener('focusout', (e) => { if (pop && e.relatedTarget && !el.contains(e.relatedTarget)) close(); });
  if (face.tagName === 'BUTTON') {
    face.setAttribute('aria-expanded', 'false');
    face.addEventListener('click', () => (pop ? close(true) : open()));
    face.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !e.altKey && !pop) { e.preventDefault(); open(); } });
  }
  return { el, open, close, place, shown: () => !!pop };
}
