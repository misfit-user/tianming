// 剧本工坊 · 检索（Ctrl K）：章、字段、条目、区划一并检，回车即到；还没写字时列近来看过的几处。
import { h } from '../../core/dom.js';
import { register, score } from '../model/register.js';

const MAX = 80;

// 名里合着的那几个字点朱
const lit = (text, q) => {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  return i < 0 ? text : [text.slice(0, i), h('mark', text.slice(i, i + q.length)), text.slice(i + q.length)];
};

// 打开检索：navigate(go) 由外壳给；anchor：横栏上那一格，框就开在它的位置上；recent：近来看过的几处 [{ go, label }]
export function openFinder({ host, doc, navigate, anchor = null, recent = [], onClose = null }) {
  const all = register(doc.scenario);
  const idle = recent.map((p) => ({ kind: '近来', text: p.label, go: p.go })).concat(all.filter((r) => r.kind === '章'));
  let hits = [];
  let at = 0;
  const veil = h('div.ws-veil', { onpointerdown: () => close() });
  const ol = h('ol.ws-scroll');
  const input = h('input', { placeholder: '检：人名、势力、事件、区划、字段……', spellcheck: 'false',
    oninput: () => { at = 0; run(); },
    onkeydown: (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(hits.length - 1, at + 1); paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, at - 1); paint(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (hits[at]) pick(hits[at]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    } });
  const foot = h('footer', '↑↓ 挑，回车到，Esc 罢');
  const box = h('div.ws-float.ws-find', { role: 'dialog', 'aria-label': '检索' }, input, ol, foot);
  if (anchor) {
    const a = anchor.getBoundingClientRect();
    box.classList.add('at');
    Object.assign(box.style, { left: a.left - 8 + 'px', top: a.top - 7 + 'px', minWidth: a.width + 16 + 'px' });
  }
  host.append(veil, box);
  input.focus();

  function run() {
    const q = input.value.trim().toLowerCase();
    if (!q) { hits = idle; paint(); return; }
    const scored = [];
    for (const r of all) { const s = score(r, q); if (s >= 0) scored.push([s, r]); }
    scored.sort((a, b) => a[0] - b[0]);
    hits = scored.slice(0, MAX).map((x) => x[1]);
    paint();
  }
  function paint() {
    const q = input.value.trim().toLowerCase();
    ol.replaceChildren(...hits.map((r, i) => h('li', h('button' + (i === at ? '.on' : ''), { type: 'button', onclick: () => pick(r) },
      h('small', r.kind), h('span', lit(r.text || '（无名）', q), r.sub ? h('em', lit(r.sub, q)) : null)))));
    if (!hits.length) ol.replaceChildren(h('li', h('div.ws-none', '没有检到。')));
    const on = ol.querySelector('.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function pick(r) { close(); navigate(r.go); }
  let closed = false;
  function close() { if (closed) return; closed = true; veil.remove(); box.remove(); onClose?.(); }
  run();
  return { close };
}
