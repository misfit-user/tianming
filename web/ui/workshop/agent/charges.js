// 国师席 · 差事单：书写笺版框里的头一格。收着一行：眼下办哪件，画「正」字记办讫几件；翻开是整张单子。
// 国师没动手时单子归你写：一行一件，点开就改；圈可拖着换先后，点一下算办讫。翻开着的单子跟笺上的话一道「呈」出去。
// 国师办着时它逐件走：在办的圈正画着；没办的几件底下写着验收（办成了稿子上该是什么样，国师开列时写的），正办着的那件眼下到哪了照草稿现数。
// 说办讫了、稿子上没到的，退回去接着办；照稿子核过的盖「讫」，没有可核的只打个勾，不冒充核过。办讫的收成一行，凭什么说办讫，悬停看得到。
// 能再添一件、划去没办的，话随插话递过去。没办完的随卷记着，下回开这一卷还在。
// 满案时单子钉在手札右边，总摊着：你写过、改过的才跟着笺上的话走；先前留下的，按「照单办」「接着办」才交。
import { h, replaceChildren as put } from '../../core/dom.js';
import { icon } from './icons.js';
import { yin } from './seals.js';
import * as C from '../model/charges.js';
import { say, gap } from '../model/proof.js';

const J = (v) => JSON.stringify(v);
const SHELF = 'tm.workshop.charges', KEEP = 24;   // 记在本机：至多这么多卷
const PART = 2600;                                 // 件件办讫了，单子留着给人看一眼再收
const STUCK = 3;                                   // 一件报了这么多回都没核到：提醒国师别空转

// ---------- 随卷记着 ----------
const shelf = () => { try { return JSON.parse(localStorage.getItem(SHELF) || '{}') || {}; } catch (_err) { return {}; } };
export const loadCharges = (book) => { const r = shelf()[book]; return C.unpack(r && r.list); };
export function saveCharges(book, list) {
  const all = shelf(), got = C.pack(list);
  if (!got && !all[book]) return;
  delete all[book];
  if (got) all[book] = { at: Date.now(), list: got };
  for (const id of Object.keys(all).sort((a, b) => all[b].at - all[a].at).slice(KEEP)) delete all[id];
  try { localStorage.setItem(SHELF, JSON.stringify(all)); } catch (_err) { /* 记不下就只这一回 */ }
}

// ---------- 画「正」 ----------
// 一件一笔，办讫的蘸朱
const SVG = 'http://www.w3.org/2000/svg';
const STROKES = ['M2.2 3 11.8 2.4', 'M7.1 2.7 7 11.7', 'M7.2 7 11.3 6.7', 'M3.9 6.1 4 11.7', 'M1.1 12 12.9 11.5'];
function zheng(n, done) {
  const svg = document.createElementNS(SVG, 'svg'), w = Math.ceil(n / 5) * 16 - 2;
  svg.setAttribute('viewBox', '0 0 ' + w + ' 14');
  svg.setAttribute('class', 'ag-zheng');
  svg.setAttribute('style', 'aspect-ratio:' + w + '/14');
  svg.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < n; i++) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', STROKES[i % 5]);
    p.setAttribute('transform', 'translate(' + Math.floor(i / 5) * 16 + ' 0)');
    if (i < done) p.setAttribute('class', 'on');
    svg.append(p);
  }
  return svg;
}
const markOf = (x, fresh = false) => (x.state !== 'done' ? icon('quan') : x.proven ? yin('讫', { cls: fresh ? '.stamp' : '' }) : icon('check'));
const BYWORD = '国师说办了；这一件没有照稿子可核的';

// o：{ list()、keep(单子)（记下，并照它重画）、running()（国师正照单办着；只读的几样、拟计划不算，单子仍归人写）、
//      now()、start()（眼下的稿子、这一轮开工时的稿子，各上一杆秤：model/proof.js scale）、tell(给国师的话, 笺上显的话) → 递到了没有、goOn()（接着办）、can()（这会儿能不能办）、mid()（停在半道，断处还续得上）、send()（呈）、leave()（写完了，落回笺上）、met(几件)（件件办讫、单子收了的：折子落下时还要照它们核）、hints() → [{ label, text }]、painted()（单子重画过了） }
export function createCharges(o) {
  let open = false, folded = false;   // folded：国师办着时你把它收起过，这一席里它就不自己翻开了
  let pinned = false;                 // 钉在旁边：总摊着。open 这时只管一样：随不随笺上的话一道交
  let parting = null, timer = 0;      // 件件办讫、留着给人看一眼的那张
  let touched = false;                // 停下之后你改过单子：从断处续不得，得重新交代一遍
  const mine = (list) => {
    if (list === o.list()) { o.keep(list); return; }
    touched = true;
    if (pinned) open = C.openOf(list).length > 0;
    o.keep(list);
    if (open) look();
  };
  let looks = new Map();              // 编号 → 验收的几条，眼下各到哪了：[{ ok, text, gap }]
  let told = null;                    // 国师刚报的一回，核过了的：等步子来取
  const ran = new Set();              // 这一轮里办讫的几件：收尾前再核一遍
  const sent = new Map();             // 这一轮里说办讫了、被退回过的：编号 → 几回
  let asked = false;                  // 这一轮里提过一回「还没写验收」了

  const mark = h('i.ag-jm'), title = h('span'), marks = h('i.ag-jz'), count = h('small');
  const head = h('button.ag-jh', { type: 'button', 'aria-expanded': 'false', onclick: () => toggle() }, mark, title, marks, count);
  const side = h('button.ag-link', { type: 'button', hidden: true, onclick: () => {
    if (side.dataset.way === 'on') o.goOn(); else { set(true); o.send(); }
  } });
  // 翻开着的，旁边一枚「作罢」：再点一下才算
  const quit = h('button.ag-link', { type: 'button', hidden: true, title: '整张单子不要了', onclick: () => {
    if (quit.textContent === '作罢') { quit.textContent = '再点一下'; return; }
    open = false;
    mine([]);
    o.leave();
  } });
  const ol = h('ol.ag-jobs.ws-own-alt');
  const adder = h('textarea.ag-jin', { rows: 1, spellcheck: 'false', 'aria-label': '再添一件',
    onblur: () => { if (!o.running()) take(); }, onkeydown: onAdd,   // 国师办着时，按了回车才递过去
    onpaste: (e) => {
      const lines = C.readLines(e.clipboardData && e.clipboardData.getData('text/plain'));
      if (lines.length < 2 || o.running()) return;
      e.preventDefault();
      if (adder.value.trim()) lines.unshift(adder.value);
      adder.value = '';
      mine(C.add(o.list(), lines));
    } });
  const addRow = h('div.ag-jadd', h('i', icon('plus')), adder);
  const ideas = h('div.ag-jideas');
  const body = h('div.ag-jb', { hidden: true }, ol, addRow, ideas);
  const el = h('section.ag-job', { 'aria-label': '差事单', hidden: true }, h('header', head, side, quit), body);

  // ---------- 画 ----------
  const rows = new Map();   // 编号 → { el, box（写字的那一格）, sig, state }
  // 照眼下的稿子数一数各件的验收到哪了（只管摆，不动单子）
  function look() {
    const list = (parting || o.list()).filter((x) => x.proofs), on = list.length ? o.now() : null;
    looks = new Map(list.map((x) => [x.id, x.proofs.map((p) => { const w = on.weigh(p); return { ok: w.ok, text: say(p, on), gap: gap(p, w, on, x.state !== 'wait') }; })]));
    paint();
  }
  const yanOf = (x) => { const l = x.state !== 'done' && looks.get(x.id); return l ? h('ul.ag-yan', l.map((p) => h('li' + (p.ok ? '.ok' : ''), p.ok ? icon('check') : null, h('span', p.text), p.gap ? h('small', p.gap) : null))) : null; };
  // 办讫的凭什么算办讫
  const ground = (x) => (x.state !== 'done' ? '' : !x.proven ? BYWORD : !looks.has(x.id) ? '办讫了' : '照稿子核过：' + looks.get(x.id).map((p) => p.text).join('；'));
  function rowOf(x, i, run) {
    const sig = J([run, x.state, C.nameOf(x), x.text, x.doing, x.off, x.gone, x.held, x.proven, looks.get(x.id)]), old = rows.get(x.id);
    if (old && old.sig === sig) return old.el;
    const row = { sig, state: x.state, box: null }, just = !!old && old.state !== 'done' && x.state === 'done';
    const cls = 'li.' + x.state + (x.gone ? '.gone' : '') + (x.held && run ? '.held' : '') + (x.state === 'done' && !x.proven ? '.word' : '') + (sent.has(x.id) && x.state !== 'done' ? '.sent' : ''), m = markOf(x, just);
    if (run) {
      row.el = h(cls, { title: [C.nameOf(x) === x.text ? '' : x.text, ground(x)].filter(Boolean).join('\n') || null }, h('i.ag-jm', m),
        h('span', C.nameOf(x), x.state === 'now' && C.doingOf(x) ? h('small', C.doingOf(x)) : x.off ? h('small', '国师的单子上没列这一件') : null, yanOf(x)),
        x.state === 'wait' && !x.held && !x.gone ? h('button.ws-x', { type: 'button', title: '这件不必做了：告诉国师', onclick: () => strike(x) }, '×') : null);
    } else {
      const done = x.state === 'done';
      row.box = done ? null : h('textarea.ag-jin', { rows: 1, spellcheck: 'false', value: C.nameOf(x), 'aria-label': '第 ' + (i + 1) + ' 件',
        onfocus: () => { if (row.box.value !== x.text) row.box.value = x.text; },
        onblur: () => { mine(C.rewrite(o.list(), x.id, row.box.value)); if (row.box.isConnected) row.box.value = C.nameOf(x); },
        onkeydown: (e) => onRow(e, x.id) });
      row.el = h(cls, h('button.ag-jm', { type: 'button', 'aria-label': done ? '办讫了' : '没办', title: done ? ground(x) + '。点一下，再办一回' : '点一下：算办讫。拖着换先后（Alt+↑↓ 也行）',
        onpointerdown: (e) => grab(e, x.id), onclick: () => { if (!dragged) mine(C.patch(o.list(), x.id, { state: done ? 'wait' : 'done', sure: !done, proven: !done, by: undefined })); } }, m),
      h('div', row.box || h('span', C.nameOf(x)), yanOf(x)), h('button.ws-x', { type: 'button', title: '不要这件了', onclick: () => mine(C.drop(o.list(), x.id)) }, '×'));
    }
    rows.set(x.id, row);
    return row.el;
  }
  // 只动变了的那几条：别的条不离纸面，正点着的、正写着的才不会落空
  function lay(nodes) {
    [...ol.children].forEach((c, i) => { if (nodes.includes(c)) return; const n = nodes[i]; if (n && !n.parentNode) c.replaceWith(n); else c.remove(); });
    nodes.forEach((n, i) => { const at = ol.children[i]; if (at !== n) ol.insertBefore(n, at || null); });
  }
  function paint() { draw(); o.painted(); }
  function draw() {
    const run = o.running() || !!parting, list = parting || o.list(), full = open || pinned;
    el.hidden = !list.length && !full;
    if (el.hidden) { rows.clear(); put(ol); return; }
    const live = run ? C.liveOf(list) : list, held = run ? list.filter((x) => x.held) : [];
    const real = live.filter((x) => !x.gone), n = real.length, done = real.filter((x) => x.state === 'done').length, left = C.openOf(list).length;
    const now = run && !parting && live.length ? C.nowOf(live) : null, begun = done > 0 || o.mid();
    el.classList.toggle('open', full);
    el.classList.toggle('along', pinned && ready());
    el.classList.toggle('busy', !!now);
    el.classList.toggle('all', !!parting);
    head.setAttribute('aria-expanded', String(full));
    head.title = (now ? '第 ' + (real.indexOf(now) + 1) + ' 件，共 ' + n + ' 件。' : '') + (pinned ? '要办的几件，一行写一件' : open ? '收起差事单' : '翻开差事单：要办哪几件，办到哪了');
    put(mark, parting ? (parting.every((x) => x.proven) ? yin('讫') : icon('check')) : icon('quan'));
    title.textContent = parting ? (parting.every((x) => x.proven) ? '件件办讫' : '都办了') : full ? '差事单' : now ? C.doingOf(now) || C.nameOf(now) : begun ? '还有 ' + left + ' 件没办' : left + ' 件待办';
    put(marks, n > 1 ? zheng(n, done) : null);
    count.textContent = !n || (!full && !run && !begun) ? '' : done || run ? done + ' / ' + n : n + ' 件';
    // 旁边一枚：收着的是「照单办」「接着办」，翻开的是「作罢」；钉着的两样都摆
    const mute = run || !list.length, way = mute || (open && !pinned) || !left || !o.can() ? '' : begun ? 'on' : 'all';
    side.hidden = !way;
    side.dataset.way = way;
    side.textContent = way === 'all' ? '照单办' : '接着办';
    side.title = way === 'all' ? '呈给国师，照单子逐件办' : '请国师把余下的几件办完';
    quit.hidden = mute || !full;
    quit.textContent = '作罢';
    body.hidden = !full;
    if (!full) return;
    for (const id of [...rows.keys()]) if (!list.some((x) => x.id === id)) rows.delete(id);
    lay([...live.map((x, i) => rowOf(x, i, run)), held.length ? h('li.sep', '先前没办完的') : null, ...held.map((x, i) => rowOf(x, i, run))].filter(Boolean));
    addRow.hidden = !!parting || list.length >= C.LIMIT;
    adder.placeholder = list.length ? '再添一件' : '头一件要办什么？' + (pinned ? '' : '一行写一件');
    const more = run ? [] : o.hints().filter((x) => !list.some((y) => C.nameOf(y) === x.label)).slice(0, 4);
    put(ideas, more.length ? [h('b', '这一卷还缺'), more.map((x) => h('button', { type: 'button', title: x.text, onclick: () => mine(C.add(o.list(), [{ text: x.text, name: x.label }])) }, x.label))] : null);
    const at = now && rows.get(now.id);
    if (at) at.el.scrollIntoView({ block: 'nearest' });
  }

  // ---------- 写 ----------
  // 「再添一件」里写着的收上单子；国师办着时随插话递过去
  function take() {
    const text = adder.value.trim();
    if (!text) return false;
    const run = o.running(), list = C.add(o.list(), [text], run ? { fresh: true } : {}), x = list[list.length - 1];
    if (run && !o.tell('差事单上添一件：「' + C.nameOf(x) + '」' + (C.nameOf(x) === text ? '' : '——' + text) + '。用 todoWrite 照这个写法添在单子末尾，办完手头的再办它。', '添一件：' + C.nameOf(x))) return false;
    adder.value = '';
    mine(list);
    return true;
  }
  function strike(x) {
    if (o.tell('差事单上「' + C.nameOf(x) + '」这一件不必做了：用 todoWrite 从单子上去掉它。', '划去一件：' + C.nameOf(x))) o.keep(C.patch(o.list(), x.id, { gone: true }));
  }
  const writable = () => o.list().filter((x) => x.state !== 'done');
  const into = (id) => { const r = rows.get(id); (r && r.box ? r.box : adder).focus(); };
  const near = (id, d) => { const l = writable(), y = l[l.findIndex((x) => x.id === id) + d]; into(y && y.id); };
  function out(e) { e.preventDefault(); e.stopPropagation(); fold(); o.leave(); }
  function onAdd(e) {
    if (e.isComposing) return;
    if (e.key === 'Escape') { out(e); return; }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const got = take();
      if ((e.ctrlKey || e.metaKey) && !o.running()) o.send();
      else if (!got) o.leave();   // 空着再按一下：单子写完了，落回笺上
    } else if ((e.key === 'Backspace' || e.key === 'ArrowUp') && !adder.value) { const l = writable(), y = l[l.length - 1]; if (y && !o.running()) { e.preventDefault(); into(y.id); } }
  }
  function onRow(e, id) {
    if (e.isComposing) return;
    const box = e.target, d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (e.key === 'Escape') out(e);
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (e.ctrlKey || e.metaKey) { box.blur(); o.send(); } else near(id, 1); }
    else if (e.key === 'Backspace' && !box.value) { e.preventDefault(); near(id, -1); mine(C.drop(o.list(), id)); }
    else if (d && e.altKey) {
      e.preventDefault();
      const list = C.rewrite(o.list(), id, box.value);
      mine(C.move(list, id, list.findIndex((x) => x.id === id) + d));
      into(id);
    } else if (d && !box.value.includes('\n')) { e.preventDefault(); near(id, d); }
  }
  // 拖着圈换先后：过了邻条的半腰就换过去
  let dragged = false;
  function grab(e, id) {
    if (e.button || o.running()) return;
    const li = rows.get(id).el, from = e.clientY, mid = (x) => { const b = x.getBoundingClientRect(); return b.top + b.height / 2; };
    let on = false;
    const move = (ev) => {
      if (!on && Math.abs(ev.clientY - from) < 4) return;
      if (!on) { on = true; el.classList.add('moving'); li.classList.add('drag'); }
      const all = [...ol.children], i = all.indexOf(li), d = i > 0 && ev.clientY < mid(all[i - 1]) ? -1 : i < all.length - 1 && ev.clientY > mid(all[i + 1]) ? 1 : 0;
      if (d) mine(C.move(o.list(), id, i + d));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.classList.remove('moving');
      li.classList.remove('drag');
      dragged = on;
      setTimeout(() => { dragged = false; });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  // ---------- 翻开、收起 ----------
  function set(on) { open = on; if (on) look(); else paint(); }
  function toggle() {
    if (pinned) { adder.focus(); return; }
    if (open) { fold(); if (!o.running()) o.leave(); return; }
    folded = false;
    set(true);
  }
  function fold() { if (!open) return; if (o.running()) folded = true; else take(); set(false); }
  // 满案：钉到旁边、收回版框里
  function pin(on) { pinned = on; if (on) look(); else paint(); }
  // 翻开来写：光标落在「再添一件」
  function write() { unpart(); set(true); adder.focus(); }
  function unpart() { clearTimeout(timer); parting = null; }
  function reset() { unpart(); open = folded = false; adder.value = ''; paint(); }   // 换了一卷

  // ---------- 国师办着 ----------
  // 开办：单子摊开（你收起过的不动）。on：从断处接着做
  function begin(list, on = false) { unpart(); touched = asked = false; told = null; if (!on) ran.clear(); sent.clear(); open = C.liveOf(list).length > 0 && !folded; o.keep(list); look(); }
  // 国师报了一回整张表（内核的 todoWrite 里叫，见 dock.js 的 opts.goals）：照草稿核过才算。交回核过的表、差着的几件、要说给它的话
  function report(todos) {
    const was = C.liveOf(o.list()).length, r = C.report(o.list(), todos, o.start(), o.now());
    for (const x of r.list) if (x.state === 'done' && !x.sure) ran.add(x.id);
    for (const x of r.back) {
      const n = (sent.get(x.id) || 0) + 1;
      sent.set(x.id, n);
      if (n >= STUCK) r.notes.push('「' + x.content + '」已经 ' + n + ' 回没核到：是 accept 写得不对就重写；真办不到，就 finish {status:"partial"} 说明缘故，别再空报');
    }
    if (r.bare.length && !asked) { asked = true; r.notes.push('这几件还没写 accept（办成了稿子上该是什么样）：' + r.bare.map((s) => '「' + s + '」').join('') + '。数得出来的就补上；核对、查证这类未必动稿子的不必'); }
    if (!was && C.liveOf(r.list).length && !folded) open = true;
    told = r;
    o.keep(r.list);
    look();
    return r;
  }
  // 收尾之前：这一轮里办讫的几件照草稿再核一遍，又不合了的退回
  function recheck() {
    const r = C.recheck(o.list(), o.now(), (x) => ran.has(x.id));
    if (r.back.length) { o.keep(r.list); look(); }
    return r.back;
  }
  // 这一回报的，步子里添题头、记下差着的（见 charges.js report）
  const follow = () => { const r = told; told = null; return r || {}; };
  const ready = () => open && !parting && !o.running() && C.openOf(o.list()).length > 0;   // 呈的时候，单子随着话一道交
  // 停了：件件办讫的留一眼再收；没办完的收成一行，等人发话
  function end() {
    const list = C.halt(o.list()), live = C.liveOf(list);
    touched = false;
    if (live.length && !C.openOf(live).length) {
      parting = live;
      timer = setTimeout(() => { parting = null; open = false; paint(); }, PART);
      o.met(live);
      o.keep(list.filter((x) => x.held));
    } else { open = false; o.keep(list); }
  }
  return { el, paint, look: () => { if (looks.size) look(); }, write, pin, fold, reset, begin, report, recheck, follow, end, touched: () => touched, ready };
}
