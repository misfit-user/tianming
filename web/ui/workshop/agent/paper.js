// 翻书的那幅纸：一张张续着铺，看到哪铺到哪，离得远的裁掉——几百万字的书，摆着的总是眼前这几张。文字从右往左一行行竖排；表一条一行，各栏横着对齐。
// 位置一律论第几个字（与国师读的、回话里写的同一把尺，见 model/tome.js）。
import { h, replaceChildren as put } from '../../core/dom.js';
import { upright } from '../views/upright.js';
import { SHEET, cutAfter, cutBefore, headOf, rowsOf, pieces, sepOf, cells, bands } from '../model/leaf.js';
import { lastUpTo, chapterAt } from '../model/tome.js';

const BACK = 1200;     // 翻到一处，往前找行首至多找这么多字
const SAMPLE = 6000;   // 表的栏宽照头这么多字量
const LEAD = .06;      // 正读着的那一行，摆在右起这么多成处
export const calm = () => document.documentElement.dataset.motion === 'less';

// 横着滑：滚轮一格一格的，铺成顺着滑过去。→ { push(几个像素，往左为负), nudge(d) 纸挪了、跟着挪, halt(), onwheel }
export function glider(box) {
  let goal = null;
  function step() {
    if (goal === null) return;
    const was = box.scrollLeft, d = goal - was, last = Math.abs(d) < 1.5;
    box.scrollLeft = last ? goal : was + d * .26;
    if (last || box.scrollLeft === was) goal = null; else requestAnimationFrame(step);
  }
  function push(d) {
    const idle = goal === null;
    goal = (idle ? box.scrollLeft : goal) + d;
    if (calm()) { box.scrollLeft = goal; goal = null; } else if (idle) requestAnimationFrame(step);
  }
  return {
    push, nudge(d) { if (goal !== null) goal += d; }, halt() { goal = null; },
    onwheel(e) { if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault(); push(-e.deltaY * (e.deltaMode ? 33 : 1)); }
  };
}

// moved(正读着第几个字)。→ { el, xi（卷动的那一格）, open(src), clear(node), go(at, …), at(), sees(第几个字), rows(), mark(hits, now), note(spans), push(几个像素，往左为负) }
// src：{ kind, chars, toc, script, read(from, n), tail（铺到书尾，后头摆什么） }
export function createPaper({ moved }) {
  let src = null, sheets = [], plans = new Map(), turn = 0;   // sheets：{ el, from, to, rows: [{ at, text, el }] }；turn：换了书、翻到别处，先前没读完的作废
  let hits = [], now = -1, spans = [];                        // 要圈的字、正停在哪一处；国师读过的几段
  let filling = false, gliding = 0, due = false;              // gliding：正滑过去，滑到几时为止（滑着的时候往前续纸，会把它打断）
  let place = 0, tall = 0;                                    // 正读着第几个字；纸有多高（窗口高矮变了，行就换了地方，照 place 挪回来）
  const xi = h('div.ag-sj-xi', { tabIndex: 0, onwheel: (e) => slide.onwheel(e), onscroll: heard, onscrollend: () => { gliding = 0; fill(); } }), slide = glider(xi);
  const brow = h('div.ag-sj-brow', { hidden: true, 'aria-hidden': 'true' });
  const el = h('div.ag-sj-zhi', brow, xi);

  // ---------- 一行 ----------
  const ink = (row) => pieces(row, hits).map(([s, i]) => (i < 0 ? upright(s) : h('mark' + (i === now ? '.now' : ''), upright(s))));
  const headAt = (r) => { const i = chapterAt(src, r.at + r.text.length); return i >= 0 && src.toc[i][1] >= r.at ? i : -1; };
  function seal(r) {
    const end = r.at + Math.max(1, r.text.length), s = spans.find(([a, b]) => a < end && b > r.at);
    r.el.classList.toggle('du', !!s);
    r.el.classList.toggle('qi', !!s && s[0] >= r.at);
  }
  function face(r) {
    if (!r.text) return h('p', h('br'));
    const i = headAt(r), mark = i < 0 ? null : /^#{1,6}\s+/.exec(r.text);
    if (i >= 0) return h('p.tou', { '--shen': String(src.toc[i][2] - src.top) }, mark ? h('i', { hidden: true }, mark[0]) : null, ink(mark ? { at: r.at + mark[0].length, text: r.text.slice(mark[0].length) } : r));
    const plan = src.kind === 'table' && plans.get(chapterAt(src, r.at));
    return plan ? h('p.lan' + (r.at === plan.head.at ? '.biao' : ''), { '--lan': plan.lan }, cells(r.text, plan.sep).map(([text, off]) => h('span', ink({ at: r.at + off, text })))) : h('p', ink(r));
  }
  function dress(s) { put(s.el, s.rows.map((r) => { r.el = face(r); seal(r); return r.el; })); }
  // 表：这一张拿什么隔、每栏留多宽、栏头是哪一行
  async function plan(i) {
    if (plans.has(i)) return;
    const from = i < 0 ? 0 : src.toc[i][1], end = i + 1 < src.toc.length ? src.toc[i + 1][1] : src.chars, of = src;
    const rows = rowsOf(await of.read(from, Math.min(SAMPLE, end - from)), from).filter((r) => r.text && (i < 0 || r.at > from)).slice(0, 60), sep = sepOf(rows.length ? rows[0].text : '');
    if (of === src) plans.set(i, { sep, head: rows[0] || { at: -1, text: '' }, lan: bands(rows.map((r) => cells(r.text, sep).map(([s]) => s))).map((n) => (n * 1.04 + .95).toFixed(2) + 'em').join(' ') });
  }
  async function make(from, text) {
    const rows = rowsOf(text, from), s = { from, to: from + text.length, rows, el: h('div.ag-zhi') };
    if (src.kind === 'table') for (const i of new Set(rows.map((r) => chapterAt(src, r.at)))) await plan(i);
    return s;
  }

  // ---------- 铺 ----------
  // 从头铺起：第 at 个字那一行打头
  async function lay(at) {
    const mine = ++turn, of = src, from = Math.max(0, at - BACK), back = await of.read(from, at - from), start = from + headOf(back, !from), text = await of.read(start, SHEET + 1), s = await make(start, text.slice(0, cutAfter(text)));
    if (mine !== turn) return false;
    dress(s);
    sheets = [s];
    slide.halt();
    put(xi, s.el);
    xi.scrollLeft = 0;
    ends();
    await fill();
    return mine === turn;
  }
  // 续一张：往后，或往前。往前续的把后头的都往左推了，照推了多远挪回来，看着的字不动
  async function add(next) {
    const mine = turn, edge = next ? sheets[sheets.length - 1].to : sheets[0].from, start = next ? edge : Math.max(0, edge - SHEET), text = await src.read(start, next ? SHEET + 1 : edge - start);
    if (mine !== turn) return false;
    if (!text) { if (next) src.chars = edge; return false; }   // 书尾比数的早到
    const cut = next ? cutAfter(text) : cutBefore(text, !start), s = await make(next ? edge : start + cut, next ? text.slice(0, cut) : text.slice(cut));
    if (mine !== turn) return false;
    dress(s);
    if (next) { sheets.push(s); xi.append(s.el); } else shift(() => { xi.insertBefore(s.el, sheets[0].el); sheets.unshift(s); return -s.el.offsetWidth; });
    trim();
    ends();
    return true;
  }
  const gone = () => Math.abs(xi.scrollLeft), left = () => xi.scrollWidth - xi.clientWidth - gone();   // 看过去的、还没看到的，各有多宽
  // 离得远的裁掉：续纸要往前留一屏、往后留一屏半，裁得比这个远，才不会刚裁了又要续
  function trim() {
    const w = xi.clientWidth;
    while (sheets.length > 1 && gone() - sheets[0].el.offsetWidth > 2 * w) shift(() => { const far = sheets.shift(), d = far.el.offsetWidth; far.el.remove(); return d; });
    while (sheets.length > 1 && left() - sheets[sheets.length - 1].el.offsetWidth > 2.5 * w) sheets.pop().el.remove();
  }
  function shift(run) { const was = xi.scrollLeft, d = run() || 0; xi.scrollLeft = was + d; slide.nudge(d); }
  const ends = () => { if (!src.tail) return; if (sheets[sheets.length - 1].to >= src.chars) xi.append(src.tail); else src.tail.remove(); };
  // 眼前往后留一屏半、往前留一屏
  async function fill() {
    if (filling || performance.now() < gliding || !sheets.length) return;
    const mine = turn;
    filling = true;
    try {
      for (let more = true; more;) {
        const w = xi.clientWidth;
        more = sheets[sheets.length - 1].to < src.chars && left() < 1.5 * w ? await add(true) : sheets[0].from > 0 && gone() < w ? await add(false) : false;
      }
    } finally { filling = false; }
    if (mine !== turn) await fill();   // 铺到半路换了书、翻去了别处：照新的接着铺
  }

  // ---------- 卷 ----------
  const head = () => !sheets.length || (!sheets[0].from && gone() < 2);
  const tail = () => sheets.length > 0 && sheets[sheets.length - 1].to >= src.chars && left() < 2;
  // 正读着第几个字：右起 LEAD 成处那一行的。到了书头、书尾，就是头一个、末一个
  function at() {
    if (head()) return 0;
    if (tail()) return src.chars - 1;
    const view = xi.getBoundingClientRect(), edge = view.right - LEAD * view.width - 2;
    for (const s of sheets) {
      if (s.el.getBoundingClientRect().left >= edge) continue;
      for (const r of s.rows) { const b = r.el.getBoundingClientRect(); if (b.left < edge) return r.at + Math.max(0, r.text.search(/\S/), Math.floor((b.right - edge) / (b.width || 1) * r.text.length)); }
    }
    return sheets[sheets.length - 1].to;
  }
  // 第 n 个字写在哪儿
  function spot(n) {
    const s = sheets.find((x) => n < x.to) || sheets[sheets.length - 1], r = s.rows.filter((x, i) => !i || x.at <= n).pop();
    const walk = src.kind !== 'table' && document.createTreeWalker ? document.createTreeWalker(r.el, 4) : null;
    let skip = n - r.at;
    for (let t = walk && walk.nextNode(); t; t = walk.nextNode()) {
      if (skip >= t.data.length) { skip -= t.data.length; continue; }
      const g = document.createRange();
      g.setStart(t, skip);
      g.setEnd(t, skip + 1);
      return g.getBoundingClientRect();
    }
    return r.el.getBoundingClientRect();
  }
  const sees = (n) => { if (!sheets.length || n < sheets[0].from || n >= sheets[sheets.length - 1].to) return false; const b = spot(n), view = xi.getBoundingClientRect(); return b.right <= view.right && b.left >= view.left; };   // 第 n 个字整个在眼前
  // 翻到第 n 个字：它那一行摆在右起第 lead 成处。keep：已经在眼前的就不动；jump：不滑，直接到。→ 翻成没有（半路又翻去别处了，不算）
  async function go(n, { lead = LEAD, keep = false, jump = false } = {}) {
    if (!src) return false;
    const to = Math.max(0, Math.min(src.chars - 1, n));
    let far = !sheets.length || to < sheets[0].from || to >= sheets[sheets.length - 1].to;
    if (far && !(await lay(to))) return false;
    const box = spot(to), view = xi.getBoundingClientRect(), w = view.width, d = box.right - (view.right - lead * w);
    if (keep && !far && box.left > view.left + w * .06 && box.right < view.right - w * .02) return true;
    far = far || jump || Math.abs(d) > 2.5 * w || calm() || !xi.scrollTo;
    slide.halt();
    place = to;
    if (far) { xi.scrollLeft += d; fill(); } else if (Math.abs(d) > 1) { gliding = performance.now() + 900; xi.scrollTo({ left: xi.scrollLeft + d, behavior: 'smooth' }); }
    return true;
  }
  function heard() {
    if (due) return;
    due = true;
    requestAnimationFrame(() => { due = false; if (!src || !sheets.length || (tall && xi.clientHeight !== tall)) return; place = at(); title(place); moved(place); fill(); });
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => {
    const was = tall;
    tall = xi.clientHeight;
    if (src && sheets.length && tall && was && was !== tall) go(place, { jump: true }); else if (src && sheets.length) fill();
  }).observe(xi);
  // 表：栏头卷过去了，右首替它摆着一行
  function title(n) {
    const p = src.kind === 'table' ? plans.get(chapterAt(src, n)) : null;
    const off = !p || !p.head.text || n <= p.head.at + p.head.text.length;
    if (brow.hidden !== off) brow.hidden = off;
    brow.scrollTop = xi.scrollTop;
    if (p && brow.of !== p) { brow.of = p; put(brow, h('p.lan', { '--lan': p.lan }, cells(p.head.text, p.sep).map(([s]) => h('span', upright(s))))); }
  }

  return {
    el, xi, go, at, sees, push: slide.push, rows: () => sheets.flatMap((s) => s.rows), whole: () => !!src && head() && tail(),   // whole：整篇都在眼前，不必卷
    open(next) { turn++; src = next; src.top = Math.min(...src.toc.map((x) => x[2]), 9); sheets = []; plans = new Map(); hits = []; now = -1; spans = []; gliding = 0; place = 0; slide.halt(); brow.of = null; brow.hidden = true; el.dataset.kind = src.kind; el.classList.toggle('fan', src.script === '繁'); put(xi); },
    clear(node) { turn++; sheets = []; src = null; brow.hidden = true; put(xi, node); },
    // 圈这几处（[[从第几个字, 几个字]……]），停在第 i 处
    mark(list, i) {
      const was = [hits, now];
      hits = list;
      now = i;
      const near = (s, k) => { const x = was[0][k]; return x && x[0] < s.to && x[0] + x[1] > s.from; };
      for (const s of sheets) if (was[0] !== list || near(s, was[1]) || near(s, now)) dress(s);
    },
    // 国师读过的几段（[[从, 到]……]）
    note(list) { spans = list; for (const s of sheets) s.rows.forEach(seal); },
    // 这一段的天头亮一亮
    flash(from, to) { for (const s of sheets) for (const r of s.rows) if (r.at < to && r.at + Math.max(1, r.text.length) > from) { r.el.classList.add('liang'); setTimeout(() => r.el.classList.remove('liang'), 2600); } }
  };
}
