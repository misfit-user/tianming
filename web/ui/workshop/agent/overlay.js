// 国师席 · 盖在对话上头的一栏（改动账 ledger.js、旧话 olds.js）：就在这张纸上，对话先隐去；看完收起，对话还在原处。满案时可以钉在旁边，总开着。
import { h } from '../../core/dom.js';
import { icon } from './icons.js';

// ready()：眼下开不开得；onopen(钉着的没有)：开了，去取要摆的；onshow(开着没有)：席上别处跟着变
export function overlay(name, { ready, onopen, onshow }, ...body) {
  const sum = h('small'), back = h('button', { type: 'button', title: '收起' + name + '，回到对话（Esc）', onclick: () => close() }, icon('back'), h('span', '回到对话'));
  const el = h('section.ag-lg', { hidden: true, tabindex: '-1', 'aria-label': name }, h('header', h('b', name), sum, back), body);
  let turn = 0, pinned = false;
  function open() { if (!ready()) return; el.hidden = false; sum.textContent = ''; onshow(true); el.focus(); onopen(false); }
  function close() { if (pinned || el.hidden) return false; el.hidden = true; turn++; onshow(false); return true; }
  // 钉在旁边：总开着，不盖着对话；松开了就收起
  function pin(on) {
    if (on) close();
    pinned = back.hidden = on;
    el.hidden = !on;
    turn++;
    if (on) onopen(true);
  }
  return { el, sum, close, pin, toggle() { if (pinned) el.focus(); else if (el.hidden) open(); else close(); },
    // 要摆的得等一会儿才取得到：取回来时这一栏还开着、又没有另取过，才作数
    fetching() { const my = ++turn; return () => my === turn && !el.hidden && ready(); } };
}
