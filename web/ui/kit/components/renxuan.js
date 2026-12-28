// 人选卷：择人的横卷。人选自右而左一字站开——像旁的榜题写现居何职，底下姓名与所看的几项；朱笔圈定一人，卷尾写明这一圈的结果与能下的令。
// renxuan({ title, note, lots, lot, view, say, find, hint }) → 同 juan
//   lots：卷首挂的签子 [{ value, label, title }]，不给就不挂；lot 是先看哪一签
//   view(签, 检的字) → { lead, people }：lead 一句（看什么、先后怎么排）；people 的先后即卷上自右而左的先后，
//     每人 { name, portrait, tie, seal, sub, lines: [[项, 数, 不足?]], notes: [[话, 要紧?]] }
//   say(人, 签) → { line, notes: [[话, 要紧?, 悬停看的全文?]], acts: [{ label, main, title, run }] }：圈定此人之后卷尾写什么、能做什么（先收卷，再办）
import { h, append, soft, replaceChildren } from '../../core/dom.js';
import { num } from '../../core/numerals.js';
import { juan } from './juan.js';
import { qianzi } from './controls.js';
import { xiang } from './xiang.js';

const STEP = 40;   // 人多的，先画这么些，翻到哪里添到哪里

export function renxuan({ title, note, lots = [], lot = lots[0]?.value, view, say, find = '检姓名、官职、地点', hint = '点选圈定' }) {
  let at = lot, q = '', people = [], els = [], chosen = -1;
  const lead = h('p.lead');
  const row = h('div.q-rx-row', { role: 'listbox', 'aria-orientation': 'horizontal', 'aria-label': title });
  const back = h('button.q-rx-turn.r', { type: 'button', 'aria-label': '往右翻', tabIndex: -1, onclick: () => turn(1) });
  const on = h('button.q-rx-turn.l', { type: 'button', 'aria-label': '往左翻', tabIndex: -1, onclick: () => turn(-1) });
  const foot = h('div.q-rx-foot');
  const search = h('input.ce-search', { type: 'search', placeholder: find, oninput: () => { q = search.value.trim(); draw(); } });

  // 添到第 n 人为止
  const fill = (n) => {
    const more = people.slice(els.length, n).map((c, i) => personEl(c, els.length + i));
    els.push(...more);
    append(row, more);
  };
  const paint = () => {
    const gone = Math.abs(row.scrollLeft), far = row.scrollWidth - row.clientWidth - gone;
    if (far < row.clientWidth && els.length < people.length) { fill(els.length + STEP); paint(); return; }
    back.hidden = gone < 4;
    on.hidden = far < 4;
  };
  const turn = (d) => row.scrollBy({ left: d * row.clientWidth * .8, behavior: document.documentElement.dataset.motion === 'less' ? 'auto' : 'smooth' });
  const personEl = (c, i) => h('button.q-xiang.q-rx-ren', { type: 'button', role: 'option', 'aria-selected': 'false', tabIndex: -1, 'data-person': c.name, 'data-hint': hint, onclick: () => pick(i) },
    xiang(c), h('b', h('span', c.name)), h('small.sub', soft(c.sub)),
    h('span.nums', (c.lines || []).map(([k, v, low]) => h('span' + (low ? '.low' : ''), h('span', k), h('i'), h('em', num(v))))),
    (c.notes || []).map(([t, hot]) => h('small' + (hot ? '.low' : ''), soft(t))));
  function mark(i, yes) {
    const el = els[i];
    if (!el) return;
    if (yes) el.classList.add('on'); else el.classList.remove('on');
    el.setAttribute('aria-selected', String(yes));
    el.tabIndex = yes ? 0 : -1;
  }
  function pick(i, focus = false) {
    if (i < 0 || i >= people.length) return;
    if (i >= els.length) fill(i + STEP);
    mark(chosen, false);
    mark(chosen = i, true);
    if (focus) { els[i].focus(); els[i].scrollIntoView?.({ inline: 'nearest', block: 'nearest' }); }
    const { line, notes = [], acts = [] } = say(people[i], at);
    replaceChildren(foot,
      h('div.say', h('p.line', line), h('p.notes', notes.map(([t, hot, full]) => h('span' + (hot ? '.low' : ''), { title: full }, t)))),
      acts.map((a) => h('button.q-yapai' + (a.main ? '.main' : ''), { type: 'button', title: a.title, onclick: () => { j.close('ok'); a.run(); } }, a.label)));
  }
  function draw() {
    const was = people[chosen]?.name;
    const v = view(at, q);
    people = v.people;
    els = [];
    chosen = -1;
    replaceChildren(lead, v.lead);
    replaceChildren(row, people.length ? null : h('p.ce-unk', '无人合此'));
    replaceChildren(foot);
    fill(STEP);
    row.scrollLeft = 0;
    pick(Math.max(0, people.findIndex((c) => c.name === was)));   // 原来圈着的人还在，就还圈着他，并翻到他站的地方
    els[chosen]?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    paint();
  }

  row.addEventListener('scroll', paint, { passive: true });
  row.addEventListener('wheel', (e) => {   // 人往左站开：滚轮下拨即往左翻
    if (row.scrollWidth <= row.clientWidth) return;
    e.preventDefault();
    row.scrollLeft -= e.deltaY || e.deltaX;
  }, { passive: false });
  row.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    if (d) { e.preventDefault(); pick(chosen + d, true); }
  });
  const j = juan({
    title, note, width: 'min(80rem, 100vw - 8rem)', foot,
    content: h('div.q-rx', h('header', lead, search, lots.length ? qianzi(lots, { value: at, onchange: (v) => { at = v; draw(); } }) : null), h('div.q-rx-strip', on, back, row))
  });
  draw();
  setTimeout(() => { paint(); els[chosen]?.focus({ preventScroll: true }); }, 60);   // 光标落在圈定的那人身上，左右键就能换
  return j;
}
