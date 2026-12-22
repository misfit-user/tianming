// 剧本工坊 · 检索（Ctrl K）：章、字段、条目、区划一并检，回车即到；还没写字时列近来看过的几处。
import { h } from '../../core/dom.js';
import { CHAPTERS, MISC, chapterKeys, chapterOf, topTitle, topNote, entityTitle, entitySub, entityNoun } from '../model/catalog.js';
import { valueName } from '../model/naming.js';
import { adminTrees, flattenTree, variableRows, timelineRows } from '../model/dialect.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const MAX = 80;

const levelName = (v) => (v ? valueName(null, ['adminHierarchy', 'divisions', 0, 'level'], String(v)) || String(v) : '');
// 检索的底册：[{ kind, text, sub, find, go }]：sub 显在名后，find 只供检索（编号、原键），go 交给 navigate
function index(sc) {
  const rows = [];
  for (const c of CHAPTERS.concat([MISC])) {
    rows.push({ kind: '章', text: c.short, sub: c.title, go: { chapter: c.id } });
    const { present } = chapterKeys(sc, c.id);
    for (const k of present) rows.push({ kind: '字段', text: topTitle(k), sub: c.short, find: k + ' ' + topNote(k), go: { chapter: c.id, key: k } });
  }
  for (const k of Object.keys(sc)) {
    const v = sc[k];
    if (!Array.isArray(v) || !v.some(isPlain)) continue;
    const ch = chapterOf(k);
    v.forEach((it, i) => {
      if (!isPlain(it)) return;
      rows.push({ kind: entityNoun(k), text: entityTitle(k, it, i, sc), sub: entitySub(k, it, sc), find: String(it.id || ''), go: { chapter: ch, key: k, sel: [k, i] } });
    });
  }
  if (isPlain(sc.variables)) for (const r of variableRows(sc)) {
    const [, kind, i] = r.path.split('.');
    rows.push({ kind: '变量', text: entityTitle('variables', r.item, Number(i)), sub: r.kindLabel, go: { chapter: chapterOf('variables'), key: 'variables', sub: kind, sel: ['variables.' + kind, Number(i)] } });
  }
  if (isPlain(sc.timeline)) for (const r of timelineRows(sc)) {
    const [, part, i] = r.path.split('.');
    rows.push({ kind: '年表', text: entityTitle('timeline', r.item, Number(i)), sub: part === 'past' ? '过去' : part === 'future' ? '将来' : part, go: { chapter: chapterOf('timeline'), key: 'timeline', sub: part, sel: ['timeline.' + part, Number(i)] } });
  }
  for (const t of adminTrees(sc)) {
    for (const n of flattenTree(t.nodes)) {
      if (!isPlain(n.node)) continue;
      rows.push({ kind: '区划', text: String(n.node.name || n.node.id || ''), sub: [t.factionName, levelName(n.node.level)].filter(Boolean).join(' · '), find: String(n.node.id || ''), go: { chapter: chapterOf('adminHierarchy'), key: 'adminHierarchy', node: n.path } });
    }
  }
  return rows;
}

// 名字整合的最前，打头的次之，含着的再次，只在注里的最后；同分时人物、势力在先
const KIND_FIRST = { 人物: 0, 势力: 0.1, 章: 0.2, 字段: 0.3, 区划: 0.4, 事件: 0.5 };
function score(row, q) {
  const t = row.text.toLowerCase();
  const bias = KIND_FIRST[row.kind] ?? 0.8;
  if (t === q) return 0 + bias;
  if (t.startsWith(q)) return 1 + bias;
  if (t.includes(q)) return 2 + bias;
  if (row.sub && row.sub.toLowerCase().includes(q)) return 3 + bias;
  if (row.find && row.find.toLowerCase().includes(q)) return 4 + bias;
  return -1;
}

// 名里合着的那几个字点朱
const lit = (text, q) => {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  return i < 0 ? text : [text.slice(0, i), h('mark', text.slice(i, i + q.length)), text.slice(i + q.length)];
};

// 打开检索：navigate(go) 由外壳给；anchor：横栏上那一格，框就开在它的位置上；recent：近来看过的几处 [{ go, label }]
export function openFinder({ host, doc, navigate, anchor = null, recent = [], onClose = null }) {
  const all = index(doc.scenario);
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
