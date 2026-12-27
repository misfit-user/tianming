// 国师席 · 改动折子：一处一处取舍（一件一件怎么画见 items.js），国师想记下的记忆、技能另成一栏。
// 这里只记取舍（off、fxOff 两个 Set 是席上给的），落不落、怎么落在 dock.js。
import { h, replaceChildren as put } from '../../core/dom.js';
import { tiao } from '../../kit/index.js';
import { chaptersOf } from '../model/bundles.js';
import { groupsOf, spotsOf } from './mapwork.js';
import { drawChapters, item } from './items.js';
import { linkBtn } from './values.js';
import { readIssues, issueLine } from '../model/checkup.js';

// o：{ work（mapwork.js 的 layOut）, fx（commit.js 的 effectRows）, off（Set：舍掉的第几处）, fxOff（Set：舍掉的那几条的编号）,
//      doubts(hunk) → [{ label, reason }], verdict（校验差量那一块，见下，可缺）, applyLabel, look(row, many) → 翻到那一处的动作 | null（many：一捆，翻到头一处，名录里只列这一轮动到的）,
//      circle(idxs)（图上的几处圈出来看）, point(idxs)（指着图上的哪几条）, spread（spread.js：摊在案上；可缺）, onpaint, oncommit, onjury（可缺）, ondiscard }
// → { el, note, acts, all(take), drop(idxs), take(idxs, on)（图上勾的）, find(idx) → 图上那一条画在哪儿, seat(idxs) → 那几处各画在哪一件上, hang(批语)（见 jury.js 的 marks）, settle(), reset() }
export function createSheet(o) {
  const { work, fx, off, fxOff, spread } = o;
  const { entries } = work, every = entries.map((_d, i) => i), chapters = chaptersOf(groupsOf(work));
  const views = [];      // 折子上的每一枚勾：它管哪几处（[取舍的那个 Set, 第几处]）
  let settled = false;

  // ---------- 取舍 ----------
  const verb = o.applyLabel || '落笔';
  const goBtn = h('button.ws-pb.solid', { type: 'button', onclick: () => o.oncommit() });
  const juryBtn = o.onjury && entries.length ? h('button.ws-pb', { type: 'button', title: '另请史官、谏官，各从头看一遍取着的几处：一位考史实与设定，一位看平衡与死局。只看不改，各要问几回模型', onclick: () => o.onjury() }, '会审') : null;
  const dropBtn = h('button.ws-pb', { type: 'button', title: '这一轮的改动都不要', onclick: () => o.ondiscard() }, '放弃');
  const keys = [goBtn, juryBtn, dropBtn];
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
    lean(take);
    sync();
  }
  // 靠着前面刚立的州县、省道的几处（mapwork.js 的 leansOf）：舍了那一处，一并舍；取了它们，那一处也取
  function lean(take) {
    for (let moved = true; moved;) {
      moved = false;
      for (const [i, on] of work.leans) for (const j of on) {
        if (off.has(i) || !off.has(j)) continue;
        if (take) off.delete(j); else off.add(i);
        moved = true;
      }
    }
  }
  function tick(refs, title) {
    const box = h('input.ws-ck', { type: 'checkbox', title: title || null, disabled: settled, onclick: (e) => { e.stopPropagation(); mark(refs, box.checked); } });
    const v = { refs, box };
    state(v);
    views.push(v);
    return box;
  }
  const spots = (rows) => rows.flatMap((r) => r.idxs).map((i) => [off, i]), notes = fx.map((r) => [fxOff, r.id]), whole = every.map((i) => [off, i]).concat(notes);
  const look = (row, many) => { const run = o.look(row, many); return run ? linkBtn('看', many ? '名录里只列这一轮动到的，一条条翻着看' : '在主案上翻到这一处', run, '.ag-see') : null; };
  const circle = (rows) => (o.circle ? linkBtn('看', '在舆图上圈出来看', () => o.circle(rows.map((r) => r.idx)), '.ag-see') : null);
  const folds = [];      // 折面上收着的几处（见 values.js 的 foldOf）

  // ---------- 折子 ----------
  const drawn = drawChapters(chapters, { tick: (rows, title) => tick(spots(rows), title), doubts: o.doubts, turn: o.turn, look, circle, folds, point: o.point && ((rows) => o.point(rows.map((r) => r.idx))) });
  // 想记下的：一条一行，勾去的不存；正文点开看
  const bodyOf = (text) => { const d = h('details.ag-fxbody', h('summary', '正文'), h('p', text)); folds.push({ get open() { return d.open; }, set(v) { d.open = v; } }); return d; };
  const fxHead = fx.length ? h('label.ag-chh', tick(notes, '这一栏全取／全舍'), h('b', '国师想记下'), h('small', fx.length + ' 条')) : null;
  const fxEl = fx.length ? h('section.ag-ch.headed', fxHead,
    fx.map((r) => item('.fx', tick([[fxOff, r.id]]), [h('b', r.name), h('em', r.tag)], null, r.note ? h('p.ag-tx', r.note) : null, r.body ? bodyOf(r.body) : null)),
    h('p.ag-also', '存在本机，往后共事国师按需想起；随这份折子落下才存，放弃就不存。存下了 Ctrl+Z 撤不回；不要了，点笺下右边那一圈，在「会话上下文」里删。')) : null;
  const gist = [...drawn.gist, fx.length && '记下 ' + fx.length + ' 条', entries.length ? '' : '稿子不动'].filter(Boolean).join(' · ');
  const note = h('div.ag-note');
  const acts = h('footer.ag-acts.stick', keys);
  const ye = h('div.ag-ye', drawn.els, fxEl);
  // 摊开：折面挪到案上去，收着的都展开；席上原处换成总目，一章一行，点章名翻到那一折。收折：挪回来，原先收着的照旧收起
  const flip = spread && (drawn.count + fx.length > 3 || folds.some((f) => !f.open)) ? linkBtn('', '', () => (flip.classList.contains('on') ? spread.stow() : unfurl()), '.ag-tanbtn') : null;
  const flag = (on) => { flip.textContent = on ? '收折' : '摊开'; flip.classList.toggle('on', on); flip.setAttribute('aria-expanded', String(on)); };
  let mu = null, places = [], shut = [];
  function unfurl() {
    if (!mu) {
      const line = (head, title, small, refs) => { const no = h('i'); places.push([head, no]); return h('div.ag-chh', tick(refs), h('button', { type: 'button', title: '翻到这一折', onclick: () => spread.bring(head) }, title), h('small', small), no); };
      mu = h('nav.ag-mu', { 'aria-label': '总目' }, drawn.heads.map((x) => line(x.el, x.title, x.gist, spots(x.rows))), fxHead ? line(fxHead, '国师想记下', fx.length + ' 条', notes) : null);
    }
    shut = [];
    for (let i = 0; i < folds.length; i++) if (!folds[i].open) { shut.push(folds[i]); folds[i].set(true); }   // 展开时又画出收着的来，接着展开
    ye.replaceWith(mu);
    flag(true);
    spread.open(leaf);
  }
  const leaf = { ye, at: 0, marks: () => places, back(held) { for (const f of shut) f.set(false); const mine = held || mu.contains(document.activeElement); mu.replaceWith(ye); flag(false); if (mine) flip.focus({ preventScroll: true }); } };
  if (flip) { flag(false); tiao(flip, () => ({ text: flip.classList.contains('on') ? '归到席上（Esc）' : '往左拉开，铺在案上一眼看全：收着的都展开，长文前后都摆出来' })); }
  const el = h('section.ag-folio', h('header' + (flip ? '.two' : ''), h('label', drawn.count + fx.length > 1 ? tick(whole, '全取／全舍') : null, h('b', entries.length ? '改动折子' : '折子')), h('small', gist), flip),
    work.whole ? h('p.ag-also', '这回舆图上的改动与别处缠在一起，拆不开：要么全取，要么全舍。') : null, ye, o.verdict || null, note, acts);
  lean(false);   // 上一份折子里舍掉的带了过来，靠着它们的也不取
  sync();
  const refsOf = (idxs) => { const hit = new Set(idxs); return spots(chapters.flatMap((c) => c.rows).filter((r) => r.idxs.some((i) => hit.has(i)))); };
  let hung = [];
  return {
    el, note, acts, find: drawn.find, seat: drawn.seat,
    hang(list) { for (const x of hung) x.remove(); hung = list.flatMap(({ idxs, make }) => drawn.seat(idxs).map((at) => { const x = make(); at.append(x); return x; })); },
    all: (take) => mark(whole, take),
    take: (idxs, on) => mark(refsOf(idxs), on),
    // 连名带号的一处，舍一样就都舍
    drop: (idxs) => mark(refsOf(idxs), false),
    // 落了、放弃了：取舍定下来，不再可勾（没展开过的，展开时也是定下来的样子）
    settle() {
      settled = true;
      for (const v of views) v.box.disabled = true;
      el.classList.add('settled');
      ye.classList.add('settled');
      if (spread && spread.holds(leaf)) spread.stow();
    },
    // 没落成：几枚钮摆回来；键盘原在「落笔」上的，还给它
    reset() { put(acts, ...keys); sync(); if (!document.activeElement || document.activeElement === document.body) goBtn.focus({ preventScroll: true }); }
  };
}

export const fixBrief = (rows) => '把这次改动带来的这些问题修掉：\n' + rows.slice(0, 12).map((x) => '- ' + x).join('\n');
// 校验差量：照眼下的取舍落下去会带来哪些新问题，取舍变了重说一遍（paint）；剧本原有的折起来。v：commit.js 的 verdictOf，另带 due：照这样落，办不足的几件差事（model/charges.js recheck 的 back）；
// sc：这几句话说的那份稿子；onfix(text)：把「修掉这些」写上笺；onweed：替人找出惹事的几处舍掉（拆不开的折子没有这一样）
// → { el, paint(v, many), busy()（正在找）}；many：取着的不止一处，才找得出是哪一处
export const dueLine = (x) => '「' + x.name + '」' + (x.gap || '验收没到');
export function createVerdict(v, many, { sc, onfix, onweed }) {
  const said = (arr) => readIssues(sc, arr).map((x) => issueLine(x)), old = said(v.old);
  const list = (rows, n) => [h('ul', rows.slice(0, n).map((x) => h('li', x))), rows.length > n ? h('small', '还有 ' + (rows.length - n) + ' 样') : null];
  const fold = old.length ? h('details.ag-old', h('summary', '剧本原有 ' + old.length + ' 条提示'), list(old, 60)) : null;
  const el = h('div.ag-vals'), chips = h('div.ag-chips');
  function paint(v, many) {
    const bad = said(v.blocking), warn = said(v.warn), all = bad.concat(warn), due = v.due || [];
    put(chips, h('button', { type: 'button', onclick: () => onfix(fixBrief(all)) }, '让国师修掉这些'),
      bad.length && many && onweed ? h('button', { type: 'button', title: '一处处试着收，收不下的替你勾去，余下的就能落', onclick: onweed }, '替我舍掉惹事的几处') : null);
    put(el, bad.length ? h('div.ag-val.bad', h('b', '这次改动带来 ' + bad.length + ' 样新问题，会拦住落笔'), list(bad, 8), chips) : null,
      warn.length ? h('div.ag-val.warn', h('b', (bad.length ? '另有 ' : '带来 ') + warn.length + ' 条新提示，不拦落笔'), list(warn, 6), bad.length ? null : chips) : null,
      due.length ? h('div.ag-val.due', h('b', '照这样落，' + due.length + ' 件差事办不足'), due.slice(0, 4).map((x) => h('p', dueLine(x))), due.length > 4 ? h('small', '还有 ' + (due.length - 4) + ' 件') : null) : null,
      all.length ? null : h('div.ag-val.ok', old.length ? '没有带来新问题' : '校验通过'), fold);
  }
  paint(v, many);
  return { el, paint, busy: () => put(chips, h('small.ag-dim', h('i.ag-ink'), '正在一处处试……')) };
}
