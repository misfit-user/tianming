// 国师席 · 盖在对话上头的一栏（改动账 ledger.js、旧话 olds.js）：就在这张纸上，对话先隐去；看完收起，对话还在原处。
import { h } from '../../core/dom.js';
import { icon } from './icons.js';

// ready()：眼下开不开得；onopen()：开了，去取要摆的；onshow(开着没有)：席上别处跟着变
export function overlay(name, { ready, onopen, onshow }, ...body) {
  const sum = h('small');
  const el = h('section.ag-lg', { hidden: true, tabindex: '-1', 'aria-label': name },
    h('header', h('b', name), sum, h('button', { type: 'button', title: '收起' + name + '，回到对话（Esc）', onclick: () => close() }, icon('back'), h('span', '回到对话'))), body);
  let turn = 0;
  function open() { if (!ready()) return; el.hidden = false; sum.textContent = ''; onshow(true); el.focus(); onopen(); }
  function close() { if (el.hidden) return false; el.hidden = true; turn++; onshow(false); return true; }
  return { el, sum, open, close, toggle() { if (el.hidden) open(); else close(); },
    // 要摆的得等一会儿才取得到：取回来时这一栏还开着、又没有另取过，才作数
    fetching() { const my = ++turn; return () => my === turn && !el.hidden && ready(); } };
}
