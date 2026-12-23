// 国师席 · 改动折子：一处一处取舍（一件一件怎么画见 items.js），国师想记下的记忆、技能另成一栏。
// 这里只记取舍（off、fxOff 两个 Set 是席上给的），落不落、怎么落在 dock.js。
import { h, replaceChildren as put } from '../../core/dom.js';
import { chaptersOf } from '../model/bundles.js';
import { groupsOf, spotsOf } from './mapwork.js';
import { drawChapters, item } from './items.js';
import { linkBtn } from './values.js';
import { readIssues, issueLine } from '../model/checkup.js';

// o：{ work（mapwork.js 的 layOut）, fx（commit.js 的 effectRows）, off（Set：舍掉的第几处）, fxOff（Set：舍掉的那几条的编号）,
//      doubts(hunk) → [{ label, reason }], verdict（校验差量那一块，可缺）, applyLabel, look(pos) → 翻到那一处的动作 | null,
//      circle(idxs)（图上的几处圈出来看）, point(idxs)（指着图上的哪几条）, onpaint, oncommit, ondiscard }
// → { el, note, acts, all(take), drop(idxs), take(idxs, on)（图上勾的）, find(idx) → 图上那一条画在哪儿, settle(), reset() }
export function createSheet(o) {
  const { work, fx, off, fxOff } = o;
  const { entries } = work, every = entries.map((_d, i) => i), chapters = chaptersOf(groupsOf(work));
  const views = [];      // 折子上的每一枚勾：它管哪几处（[取舍的那个 Set, 第几处]）
  let settled = false;

  // ---------- 取舍 ----------
  const verb = o.applyLabel || '落笔';
  const goBtn = h('button.ws-pb.solid', { type: 'button', onclick: () => o.oncommit() });
  const dropBtn = h('button.ws-pb', { type: 'button', title: '这一轮的改动都不要', onclick: () => o.ondiscard() }, '放弃');
  function state(v) {
    const on = v.refs.filter(([set, id]) => !set.has(id)).length, at = v.box.parentNode && v.box.parentNode.parentNode;
    v.box.checked = on === v.refs.length && on > 0;
    v.box.indeterminate = on > 0 && on < v.refs.length;
    if (at && (at.classList.contains('ag-it') || at.classList.contains('ag-r'))) at.classList.toggle('off', !on);   // 都勾去了的那一条淡下去
  }
  function sync() {
    views.forEach(state);
    const n = spotsOf(work, off), m = fx.length - fxOff.size;
    goBtn.textContent = n ? verb + ' ' + n + ' 处' + (m ? ' · 记下 ' + m + ' 条' : '') : m ? '记下 ' + m + ' 条' + (entries.length ? '（稿子不动）' : '') : verb + ' 0 处';
    goBtn.disabled = !n && !m;
    if (!settled) o.onpaint();
  }
  // 拆不开的那一种（work.whole）：动一处就是动全部
  function mark(refs, take) {
    const all = work.whole && refs.some(([set]) => set === off) ? every.map((i) => [off, i]).concat(refs.filter(([set]) => set !== off)) : refs;
    for (const [set, id] of all) { if (take) set.delete(id); else set.add(id); }
    sync();
  }
  function tick(refs, title) {
    const box = h('input.ws-ck', { type: 'checkbox', title: title || null, disabled: settled, onclick: (e) => { e.stopPropagation(); mark(refs, box.checked); } });
    const v = { refs, box };
    state(v);
    views.push(v);
    return box;
  }
  const spots = (rows) => rows.flatMap((r) => r.idxs).map((i) => [off, i]), notes = fx.map((r) => [fxOff, r.id]), whole = every.map((i) => [off, i]).concat(notes);
  const look = (pos) => { const run = pos && o.look(pos); return run ? linkBtn('看', '在主案上翻到这一处', run, '.ag-see') : null; };
  const circle = (rows) => (o.circle ? linkBtn('看', '在舆图上圈出来看', () => o.circle(rows.map((r) => r.idx)), '.ag-see') : null);

  // ---------- 折子 ----------
  const drawn = drawChapters(chapters, { tick: (rows, title) => tick(spots(rows), title), doubts: o.doubts, look, circle, point: o.point && ((rows) => o.point(rows.map((r) => r.idx))) });
  // 想记下的：一条一行，勾去的不存；正文点开看
  const fxEl = fx.length ? h('section.ag-ch.headed',
    h('label.ag-chh', tick(notes, '这一栏全取／全舍'), h('b', '国师想记下'), h('small', fx.length + ' 条')),
    fx.map((r) => item('.fx', tick([[fxOff, r.id]]), [h('b', r.name), h('em', r.tag)], null, r.note ? h('p.ag-tx', r.note) : null, r.body ? h('details.ag-fxbody', h('summary', '正文'), h('p', r.body)) : null)),
    h('p.ag-also', '存在本机，往后共事国师按需想起；随这份折子落下才存，放弃就不存。存下了 Ctrl+Z 撤不回；不要了，点笺下右边那一圈，在「会话上下文」里删。')) : null;
  const gist = [...drawn.gist, fx.length && '记下 ' + fx.length + ' 条', entries.length ? '' : '稿子不动'].filter(Boolean).join(' · ');
  const note = h('div.ag-note');
  const acts = h('footer.ag-acts.stick', goBtn, dropBtn);
  const el = h('section.ag-folio', h('header', h('label', drawn.count + fx.length > 1 ? tick(whole, '全取／全舍') : null, h('b', entries.length ? '改动折子' : '折子')), h('small', gist)),
    work.whole ? h('p.ag-also', '这回舆图上的改动与别处缠在一起，拆不开：要么全取，要么全舍。') : null, drawn.els, fxEl, o.verdict || null, note, acts);
  sync();
  const refsOf = (idxs) => { const hit = new Set(idxs); return spots(chapters.flatMap((c) => c.rows).filter((r) => r.idxs.some((i) => hit.has(i)))); };
  return {
    el, note, acts, find: drawn.find,
    all: (take) => mark(whole, take),
    take: (idxs, on) => mark(refsOf(idxs), on),
    // 连名带号的一处，舍一样就都舍
    drop: (idxs) => mark(refsOf(idxs), false),
    // 落了、放弃了：取舍定下来，不再可勾（没展开过的，展开时也是定下来的样子）
    settle() {
      settled = true;
      for (const v of views) v.box.disabled = true;
      el.classList.add('settled');
    },
    reset() { put(acts, goBtn, dropBtn); sync(); }
  };
}

export const fixBrief = (rows) => '把这次改动带来的这些问题修掉：\n' + rows.slice(0, 12).map((x) => '- ' + x).join('\n');
// 校验差量：只认这次新带来的问题；剧本原有的折起来。v：commit.js 的 verdictOf；sc：这几句话说的那份稿子；onfix(text)：把「修掉这些」写上笺
export function verdictView(v, sc, onfix) {
  const said = (arr) => readIssues(sc, arr).map((x) => issueLine(x));
  const list = (rows, n) => [h('ul', rows.slice(0, n).map((x) => h('li', x))), rows.length > n ? h('small', '还有 ' + (rows.length - n) + ' 样') : null];
  const fixChip = (rows) => h('div.ag-chips', h('button', { type: 'button', onclick: () => onfix(fixBrief(rows)) }, '让国师修掉这些'));
  const bad = said(v.blocking), warn = said(v.warn), old = said(v.old);
  const parts = [];
  if (bad.length) {
    parts.push(h('div.ag-val.bad', h('b', '这次改动带来 ' + bad.length + ' 样新问题，会拦住落笔'), list(bad, 8),
      h('p.ag-dim', '去掉惹出问题的那几条再落，或让国师接着修。'), fixChip(bad.concat(warn))));
  }
  if (warn.length) {
    parts.push(h('div.ag-val.warn', h('b', (bad.length ? '另有 ' : '带来 ') + warn.length + ' 条新提示，不拦落笔'), list(warn, 6), bad.length ? null : fixChip(warn)));
  }
  if (!parts.length) parts.push(h('div.ag-val.ok', old.length ? '没有带来新问题' : '校验通过'));
  return h('div.ag-vals', parts, old.length ? h('details.ag-old', h('summary', '剧本原有 ' + old.length + ' 条提示'), list(old, 60)) : null);
}
