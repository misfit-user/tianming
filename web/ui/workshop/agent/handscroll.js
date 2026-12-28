// 国师席 · 翻书：案头的一份资料从手札底下往左展成一幅手卷，盖在主案上；席上的话、折子都还在，两下对着看。史书、设定竖排成行（纸怎么续见 paper.js），表成一条一行的册子，
// JSON 一层层点进去。国师读过的几段，天头画一道朱线，注着「国师读过」；要找的字旁边点朱，一份找完接着找下一份。
import { h, replaceChildren as put } from '../../core/dom.js';
import { upright } from '../views/upright.js';
import { seek, read, patternOf, chapterAt, chapterEnd, byteAt } from '../model/tome.js';
import { squeeze, lensOf } from '../model/library.js';
import { bytes } from '../model/jsonlens.js';
import { titleOf } from '../model/leaf.js';
import { echoes } from '../model/why.js';
import { icon } from './icons.js';
import { createPaper, glider, calm } from './paper.js';

const OPEN = 640, SHUT = 1.7;   // 展开用多久（毫秒）；卷起快这么多倍
const MANY = 12;                // 章目多过这么多的，头一回翻开先摆目录
const HEAVY = 5000;             // 一个文件夹章目多过这么多，目录上只细列眼前这一份的
const MOST = 10000;             // 一份里至多圈这么多处
const PAGE = 100;               // JSON 一层，一回摆这么多条
const PAUSE = 320;              // 打字歇了这么久（毫秒）才去找
const ECHO = 40000;             // 国师读过的几段，至多拿这么多字去比对相合的
const TYPE_CN = { object: '一组', array: '一列', string: '一段文字', number: '数', boolean: '是否', null: '空着' };
const msg = (err) => (/NotReadable|NotFound/.test(String(err && err.name)) ? '这份资料读不出来了：文件动过，或是挪走了，重新附上再翻' : '没翻开：' + String((err && err.message) || err));
const nameIn = (b) => titleOf(b.name).split('·').pop();   // 文件夹里的，只说是哪一份

// o：{ books() 案头各份, reads(名字) 国师读过它的几段 [[从, 到]……], status(话, 声气), quote(书名, 章名, 一段话) 把选中的写到笺上, home() 键盘归到笺上, laid(摊着没有) 盖上主案之前、归到案头之后各报一声 }
// → { open(名字, 翻到哪), stow(now)（回：原先摊着没有）, refresh() 案头有变, heard() 国师又读了一处, holds(元素) 在不在书上, forget() 换了一卷 }
// 翻到哪：{ from, to } 国师读的一段、{ spans, words } 写稿子时凭的几段（[[从, 到]……]）与写进去的字、{ query } 要找的话、{ path } JSON 里的一处；不写的，接着上回翻到的地方
export function createHandscroll(host, { books, reads, status, quote, home, laid: tell }) {
  let on = null, view = '', opener = null;          // on：{ book 眼前这一份, list 同一个文件夹里的各份 }；view：'wen' 正文、'mu' 目录、'shu' JSON
  let found = null, hunt = 0, no = -1, wait = 0;    // found：{ words, per: Map(哪一份 → { total, hits, chapters }), done }；hunt：另找了，先前没找完的作废；no：停在眼前这一份的第几处
  let page = 0;                                     // JSON 换了一层，先前没读完的作废
  let laid = null, marks = [], moving = [], shutting = false;   // laid：纸上铺着的是哪一份；marks：目录上的各条
  const last = new Map();                           // 上回翻到哪：名字 → 第几个字

  // ---------- 架子 ----------
  const paper = createPaper({ moved });
  const mu = h('div.ag-sj-mu', { tabIndex: 0, role: 'navigation', 'aria-label': '目录', onwheel: (e) => muGlide.onwheel(e) }), muGlide = glider(mu);
  const shu = h('div.ag-sj-shu', { tabIndex: 0 });
  const qian = h('b'), muBtn = h('button.ag-sj-tab', { type: 'button', onclick: () => (view === 'mu' ? turn(on.book) : contents()) }, '目录');
  const bao = h('div.ag-sj-bao', h('span.ag-sj-qian', qian), muBtn);
  const find = h('input.ag-sj-find', { 'aria-label': '在这份资料里找', placeholder: '找人、找事，繁简通认', spellcheck: 'false', autocomplete: 'off',
    oninput: () => { clearTimeout(wait); wait = setTimeout(search, PAUSE); }, onkeydown: onfind });
  const arrow = (cls, title, d) => h('button.ag-sj-go.' + cls, { type: 'button', title, 'aria-label': title, onclick: () => hop(d) });
  const tally = h('small', { 'aria-live': 'polite' }), fore = arrow('fore', '下一处（Enter）', 1), aft = arrow('aft', '上一处（Shift+Enter）', -1);
  const ruler = h('input.ws-ruler.ag-sj-chi', { type: 'range', min: '0', step: '1', dir: 'rtl', 'aria-label': '翻到哪里', oninput: () => label(+ruler.value), onchange: () => paper.go(+ruler.value) });
  const where = h('span.ag-sj-at');
  const foot = h('footer.ag-sj-jiao', h('label.ag-sj-xun', icon('search'), find), h('span.ag-sj-hits', fore, tally, aft), ruler, where);
  const zhao = h('button.ag-sj-zhao', { type: 'button', hidden: true, title: '把选中的这一段抄到笺上，交国师照着办', onpointerdown: (e) => e.preventDefault(), onclick: () => { const [text, at] = zhao.of; pick(); quote(on.book.name, chapterName(at), text); } }, '照这一段');
  const juan = h('div.ag-sj-juan', bao, paper.el, mu, shu, foot, zhao);
  const zhou = h('button.ag-sj-zhou', { type: 'button', title: '卷起来，归到案头（Esc）', onclick: () => stow() }, h('i'), h('u', '收'));
  const el = h('section.ag-sj', { hidden: true, role: 'region', onkeydown: onkey }, juan, zhou);
  host.append(el);

  const stage = () => (view === 'mu' ? mu : view === 'shu' ? shu : paper.xi);
  // 换一面：键盘原在这一面上的，跟到那一面去
  function show(what) {
    const held = stage().contains(document.activeElement);
    view = what;
    paper.el.hidden = what !== 'wen'; mu.hidden = what !== 'mu'; shu.hidden = what !== 'shu';
    el.dataset.view = what;
    muBtn.classList.toggle('on', what === 'mu');
    pick();
    if (held) stage().focus({ preventScroll: true });
  }
  const chapterName = (at) => { const i = on && on.book.kind !== 'json' ? chapterAt(on.book, at) : -1; return i < 0 ? '' : on.book.toc[i][0]; };
  // 题签、目录钮、尺：眼前是哪一份
  function frame() {
    const { book, list } = on, name = view === 'mu' && book.dir ? book.dir : book.name;
    put(qian, upright(titleOf(name)));
    bao.title = name;
    bao.dataset.kind = list.length > 1 ? 'case' : book.kind;
    el.setAttribute('aria-label', '翻看《' + titleOf(book.name) + '》');
    muBtn.hidden = list.length < 2 && book.toc.length < 2;
    muBtn.title = list.length > 1 ? '目录：这一函的 ' + list.length + ' 份' : '目录：' + book.toc.length + ' 个章目';
    ruler.max = String(Math.max(1, book.chars - 1));
    foot.classList.toggle('json', book.kind === 'json');
  }

  // ---------- 正文 ----------
  // 换到这一份，翻到第 at 个字（不写：上回翻到的地方）
  async function turn(book, at = last.get(book.name) || 0, how) {
    on.book = book;
    if (book.kind !== 'json') last.set(book.name, at);
    if (book.kind === 'json') return hitsIn(book).length ? listed() : level('');
    if (laid !== book) {
      laid = book;
      const next = on.list[on.list.indexOf(book) + 1], p = found && found.per.get(book);
      paper.open({ kind: book.kind, chars: book.chars, toc: book.toc, script: book.script, read: async (from, n) => read(await book.body(), book, from, n),
        tail: h('div.ag-sj-zhong', h('p', '完'), next ? h('button', { type: 'button', title: next.name, onclick: () => { paper.xi.focus({ preventScroll: true }); turn(next, 0); } }, '接着：', upright(nameIn(next))) : null) });
      paper.note(reads(book.name));
      paper.mark(p ? p.hits : [], no);
    }
    show('wen');
    frame();
    paintFind();
    label(at);
    try { const there = await paper.go(at, how); if (there) foot.classList.toggle('whole', paper.whole()); return there; } catch (err) { paper.clear(h('p.ag-sj-wu', msg(err))); laid = null; return false; }
  }
  function moved(at) { last.set(on.book.name, at); pick(); label(at); }
  // 尺上到哪、在哪一章；轴上还卷着多少。停着的那一处还在眼前，说的是它那一章（右首露着的常是前一章的末尾）
  function label(at) {
    const { book } = on, part = Math.min(1, at / Math.max(1, book.chars - 1)), hit = no < 0 ? null : hitsIn(book)[no], name = chapterName(hit && paper.sees(hit[0]) ? hit[0] : at);
    if (document.activeElement !== ruler || +ruler.value !== at) ruler.value = String(at);
    ruler.style.setProperty('--at', String(part));
    zhou.style.setProperty('--rest', String(1 - part));   // 只写在轴上：写在整幅的根上，滚一下就要把满纸的字格重算一遍
    where.textContent = [name || nameIn(book), book.chars > 3000 ? Math.round(part * 100) + '%' : ''].filter(Boolean).join(' · ');
    where.title = where.textContent;
  }

  // ---------- 目录 ----------
  function entry(b, i, title, cls = '') {
    const x = { b, i, count: h('small'), el: null };
    x.el = h('button' + cls, { type: 'button', onclick: () => turn(b, i < 0 ? 0 : b.toc[i][1]) }, h('span', upright(title)), x.count);
    marks.push(x);
    return x.el;
  }
  // 一份的章目：层高的另起一行，底下的接着写；都是一层的，一个挨一个写下去
  function lines(b, heads, name) {
    const top = Math.min(9, ...heads.map((x) => x[2])), flat = heads.every((x) => x[2] === top), own = name && !(heads.length && squeeze(heads[0][0]).includes(squeeze(name)));
    const out = [own ? [entry(b, -1, name, '.juan')] : []];
    heads.forEach(([title, , depth], i) => {
      const high = depth === top && !flat;
      if (high && !name && out[out.length - 1].length) out.push([]);
      out[out.length - 1].push(entry(b, i, title, high || (name && !own && !i) ? '.juan' : ''));
    });
    return out.filter((x) => x.length).map((x) => h('p' + (x[0].classList.contains('juan') ? '.gua' : ''), x));   // gua：卷名之下折行的，低两格
  }
  function contents() {
    const { list, book } = on, heavy = list.reduce((n, b) => n + b.toc.length, 0) > HEAVY, kids = [];
    let dir = '';
    marks = [];
    for (const b of list) {
      const way = titleOf(b.name).split('·'), under = way.slice(b.dir ? 1 : 0, -1).join('·');
      if (under !== dir) kids.push(h('h4', upright((dir = under) || '散篇')));
      kids.push(...lines(b, heavy && b !== book ? [] : b.toc, list.length > 1 ? way.pop() : ''));
    }
    put(mu, kids);
    show('mu');
    frame();
    paintFind();
    paintMu();
    const here = marks.find((x) => x.el.classList.contains('now'));
    if (here) here.el.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  // 目录上：国师读过的画圈，眼前翻到的点朱，找着几处的注上数
  function paintMu() {
    const at = last.get(on.book.name), now = at === undefined || on.book.kind === 'json' ? -2 : chapterAt(on.book, at), seen = new Map();   // -2：还没翻开过
    for (const { b, i, el: x, count } of marks) {
      if (!seen.has(b)) seen.set(b, reads(b.name));
      const from = i < 0 ? 0 : b.toc[i][1], end = i < 0 ? b.chars : Math.min(chapterEnd(b, i), i + 1 < b.toc.length ? b.toc[i + 1][1] : b.chars), p = found && found.per.get(b), n = !p ? 0 : i < 0 ? p.total : p.chapters.get(i) || 0;
      x.classList.toggle('du', seen.get(b).some(([a, z]) => a < end && z > from));
      x.classList.toggle('now', b === on.book && i === now);
      x.classList.toggle('none', !!p && !n);
      count.textContent = n ? String(n) : '';
    }
  }

  // ---------- 找 ----------
  async function search() {
    clearTimeout(wait);
    const mine = ++hunt, words = find.value.trim(), re = on && patternOf(words), { book, list } = on || {};
    no = -1;
    found = re ? { words, per: new Map(), done: false } : null;
    if (!re) { paper.mark([], -1); paintFind(); if (view === 'mu') paintMu(); else if (view === 'shu') level(''); return; }
    paintFind();
    const was = page;
    for (const b of [book, ...list.filter((x) => x !== book)]) {
      let r = null;
      try { const body = await b.body(); r = await seek(body, b, re, b.kind === 'json' ? { most: PAGE, gone: () => mine !== hunt } : { most: MOST, before: 0, after: 0, gone: () => mine !== hunt }); } catch (err) { console.warn('[workshop] 这一份没找成', b.name, err); }
      if (mine !== hunt) return;
      if (!r) continue;
      found.per.set(b, { total: r.total, hits: r.hits.map((x) => [x.at, x.len, x.text]), chapters: new Map(r.chapters) });
      if (b === on.book && view === 'shu' && was === page) listed();
      if (b === laid) {
        const at = last.get(b.name) || 0, i = r.hits.findIndex((x) => x.at >= at);
        paper.mark(found.per.get(b).hits, -1);
        if (view === 'wen' && r.total) halt(i < 0 ? 0 : i);
      }
      paintFind();
      if (view === 'mu') paintMu();
    }
    found.done = true;
    paintFind();
  }
  const hitsIn = (b) => { const p = found && found.per.get(b); return p ? p.hits : []; };
  // 国师凭着写稿子的几段：写进去的字句，书上有的点朱，停在最长的那一处；一句都不相同的，翻到那一段、天头亮一亮
  async function sourced(book, { spans, words = '' }) {
    const mine = hunt, body = await book.body(), hits = [];
    let left = ECHO;
    for (const [a, z] of spans) { const n = Math.min(left, z - a); if (n <= 0) break; left -= n; hits.push(...echoes(await read(body, book, a, n), words).map(([at, len]) => [a + at, len])); }
    if (mine !== hunt || !on) return;
    if (!hits.length) { if (await turn(book, spans[0][0])) paper.flash(...spans[0]); return; }
    const best = hits.reduce((i, x, j) => (x[1] > hits[i][1] ? j : i), 0), chapters = new Map();
    for (const [at] of hits) { const i = chapterAt(book, at); chapters.set(i, (chapters.get(i) || 0) + 1); }
    found = { words: '', echo: true, per: new Map([[book, { total: hits.length, hits, chapters }]]), done: true };
    if (await turn(book, hits[best][0], { lead: .38 })) await halt(best);
  }
  // 停在眼前这一份的第 i 处
  function halt(i) {
    const list = hitsIn(on.book);
    no = i;
    if (view !== 'wen') show('wen');
    paper.mark(list, i);
    paintFind();
    return paper.go(list[i][0], { lead: .38, keep: true });
  }
  // 下一处、上一处：这一份到头了，接着找着了的下一份（JSON 的一份摆一页：找着的都列在上头）
  async function hop(d) {
    if (!found) return;
    if (laid === on.book && hitsIn(on.book)[no + d] && (no >= 0 || d > 0)) { await halt(no + d); return; }
    const { list } = on, k = list.indexOf(on.book);
    for (let i = view === 'mu' && no < 0 ? 0 : 1; i <= list.length; i++) {
      const b = list[(((k + d * i) % list.length) + list.length) % list.length], n = hitsIn(b).length;
      if (!n) continue;
      if (b.kind === 'json') { no = -1; await turn(b); return; }
      no = d > 0 ? 0 : n - 1;
      if (b !== laid) await turn(b, hitsIn(b)[no][0], { lead: .38 });
      if (on && found) await halt(no);
      return;
    }
  }
  function paintFind() {
    const p = found && found.per.get(on.book), per = found ? [...found.per.values()].filter((x) => x.total) : [], all = per.reduce((n, x) => n + x.total, 0), most = (n) => (n > 9999 ? '9999 多' : String(n)), sum = all > (p ? p.total : 0) ? '，一共 ' + most(all) : '';
    tally.title = found && found.echo ? '写进稿子的字句，这里也有的几处' : '';
    tally.textContent = !found ? '' : found.echo ? '相合 ' + (no + 1) + '/' + p.total : p && no >= 0 ? (no + 1) + '/' + most(p.total) + sum : all ? (view === 'shu' && p && sum ? most(p.total) + ' 处' + sum : most(all) + ' 处') : found.done ? '没有' : '找着……';
    fore.hidden = aft.hidden = !all || (on.book.kind === 'json' && per.length < 2);
    foot.classList.toggle('miss', !!found && found.done && !all);
  }
  function onfind(e) {
    if (e.isComposing) return;
    if (e.key === 'Escape' && find.value) { e.preventDefault(); e.stopPropagation(); find.value = ''; search(); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!found || found.words !== find.value.trim()) search(); else hop(e.shiftKey ? -1 : 1);
  }

  // ---------- JSON ----------
  const lens = async () => lensOf(await on.book.body());
  // 找着的字点朱。from：只要这一处前后的一句
  function dotted(s, around = false) {
    const re = found && patternOf(found.words), at = re ? [...s.matchAll(re)] : [], out = [];
    if (!at.length) return [around ? s.slice(0, 120) : s];
    const a = around ? Math.max(0, at[0].index - 40) : 0, z = around ? Math.min(s.length, at[0].index + 90) : s.length;
    let from = a;
    for (const m of at) { if (m.index >= z) break; out.push(s.slice(from, m.index), h('mark', m[0])); from = m.index + m[0].length; }
    return [a ? '……' : '', ...out, s.slice(from, z), z < s.length ? '……' : ''];
  }
  const join = (path, key) => (path ? path + '.' : '') + key;
  function crumbs(path) {
    const way = path ? path.split('.') : [];
    return h('nav', h('button', { type: 'button', onclick: () => level('') }, '最外层'), way.map((k, i) => ['›', h('button', { type: 'button', onclick: () => level(way.slice(0, i + 1).join('.')) }, k)]),
      path && found && !found.echo ? h('button.hui', { type: 'button', onclick: listed }, '回到找着的「' + found.words + '」') : null);
  }
  const typed = (x) => [TYPE_CN[x.type] || x.type, bytes(x.size)].join(' · ');
  const said = (x) => (!x.text ? x.name || '' : x.type === 'string' ? JSON.parse(x.text) || '（空的）' : { true: '是', false: '否', null: '空着' }[x.text] || x.text);
  function leaf(...kids) { const held = shu.contains(document.activeElement); put(shu, ...kids); shu.scrollTop = 0; if (held) shu.focus({ preventScroll: true }); }
  // 看一层；落在一个数、一段字上的，看它那一层，圈着它。from：从第几条列起
  async function level(path, from = 0) {
    const { book } = on, mine = ++page;
    show('shu');
    frame();
    let kids;
    try {
      const l = await lens();
      let n = await l.find(path), key = '';
      if (n.missing !== undefined) { path = n.missing.split('.').slice(0, -1).join('.'); n = await l.find(path); }
      if (n.t !== 'object' && n.t !== 'array') {
        const way = path.split('.');
        key = way.pop();
        if (l.size(n) > 80) { const s = String(await l.load(n)); if (mine === page) leaf(crumbs(path), h('div.wen', s.split('\n').map((x) => h('p', dotted(x))))); return; }
        path = way.join('.');
        n = await l.find(path);
      }
      if (key) from = Math.max(0, (await l.inside(n)).findIndex((x, i) => String(n.t === 'object' ? x.k : i) === key) - 3);
      const { rows, count } = await l.rows(n, from, PAGE), end = from + rows.length;
      kids = [crumbs(path), h('p.shuo', (path ? '「' + path.split('.').pop() + '」有 ' : '共 ') + count + ' 项' + (from || end < count ? '，列着第 ' + (from + 1) + ' 到 ' + end + ' 项' : '')),
        from ? h('button.geng', { type: 'button', onclick: () => level(path, Math.max(0, from - PAGE)) }, '往前') : null,
        h('ul', rows.map((x) => { const deep = !x.text; return h('li' + (String(x.key) === key ? '.now' : ''), h(deep ? 'button' : 'div', deep ? { type: 'button', onclick: () => level(join(path, x.key)) } : {}, h('b', String(x.key)), h('span', said(x)), h('small', deep ? typed(x) : ''))); })),
        end < count ? h('button.geng', { type: 'button', onclick: () => level(path, end) }, '往后') : null];
    } catch (err) { kids = [h('p.ag-sj-wu', msg(err))]; }
    if (mine !== page || !on) return;
    leaf(kids);
    const now = shu.querySelector('li.now');
    if (now) now.scrollIntoView({ block: 'center' });
  }
  // 找着的几处：落在哪个字段、那一句写着什么。同一个字段里的并成一条
  async function listed() {
    const mine = ++page, { book } = on, p = found.per.get(book), body = await book.body(), l = await lens(), rows = new Map();
    for (const [at, , text] of p.hits) { const path = await l.pathAt(await byteAt(body, book, at)), row = rows.get(path); if (row) row.n++; else rows.set(path, { n: 1, text }); }
    for (const [path, row] of rows) { const n = await l.find(path); if (n.t === 'string' && l.size(n) < 1e5) row.text = String(await l.load(n)); }
    if (mine !== page || !on || !found) return;
    show('shu');
    frame();
    paintFind();
    leaf(crumbs(''), h('p.shuo', '「' + found.words + '」' + (p.total ? (p.total > 9999 ? '多过 9999' : p.total) + ' 处' + (p.total > p.hits.length ? '，列着头 ' + p.hits.length + ' 处' : '') + '，在 ' + rows.size + ' 个字段里' : '没有')),
      h('ul.zhao', [...rows].map(([path, { n, text }]) => h('li', h('button', { type: 'button', onclick: () => level(path) }, h('b', path), h('small', n > 1 ? n + ' 处' : ''), h('span', dotted(text.replace(/\s+/g, ' ').trim(), true)))))));
  }

  // ---------- 照这一段 ----------
  // 选中了几个字：旁边冒出「照这一段」。不带话地调，就是收起它
  function pick(sel) {
    if (!sel && zhao.hidden) return;
    const text = sel && !sel.isCollapsed && paper.xi.contains(sel.anchorNode) && paper.xi.contains(sel.focusNode) ? sel.toString().replace(/\s*\n\s*/g, '').trim() : '';
    zhao.hidden = text.length < 2;
    if (zhao.hidden) return;
    const spots = sel.getRangeAt(0).getClientRects(), end = spots[spots.length - 1], box = juan.getBoundingClientRect(), row = paper.rows().filter((r) => r.el.contains(sel.getRangeAt(0).startContainer)).pop();
    zhao.of = [text, row ? row.at + row.text.length : 0];
    zhao.style.left = Math.max(4, end.left - box.left - 30) + 'px';
    zhao.style.top = Math.max(4, Math.min(box.height - 120, end.bottom - box.top - 40)) + 'px';
  }
  const picked = () => setTimeout(() => { if (on && view === 'wen') pick(getSelection()); }, 0);
  paper.xi.addEventListener('pointerup', picked);
  paper.xi.addEventListener('keyup', (e) => { if (e.shiftKey || e.key === 'Shift') picked(); });
  paper.xi.addEventListener('pointerdown', () => pick());

  // ---------- 开合 ----------
  // 手卷往左展：纸从右首一点点露出来，左头的轴跟着滚过去。卷起倒着走
  function roll(out) {
    if (!moving.length) {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, far = Math.max(0, juan.offsetWidth - 4 * rem), how = { duration: OPEN, easing: 'cubic-bezier(.2, .8, .25, 1)', fill: 'both' };
      moving = [juan.animate([{ clipPath: 'inset(0 0 0 ' + far + 'px)' }, { clipPath: 'inset(0 0 0 0)' }], how), zhou.animate([{ transform: 'translateX(' + far + 'px)' }, { transform: 'none' }], how)];
      const mine = moving;
      mine[0].onfinish = () => { if (moving !== mine) return; if (shutting) gone(); still(); };
    }
    shutting = !out;
    for (const a of moving) { a.playbackRate = out ? 1 : -SHUT; a.play(); }
  }
  function still() { const was = moving; moving = []; shutting = false; for (const a of was) a.cancel(); }
  function gone() {
    const held = el.contains(document.activeElement) || !document.activeElement || document.activeElement === document.body, was = opener;
    hunt++;
    page++;
    clearTimeout(wait);
    on = laid = found = opener = null;
    find.value = '';
    el.hidden = true;
    paper.clear(null);
    put(mu); put(shu);
    marks = [];
    tell(false);
    if (held) if (was && was.isConnected && was.checkVisibility?.() !== false) was.focus(); else home();
  }
  // 卷起来。回：原先摊着没有
  function stow(now = false) {
    if (!on) return false;
    if (now || calm() || !juan.animate) { still(); gone(); } else if (!shutting) roll(false);
    return true;
  }
  async function open(name, spot = {}) {
    const all = books(), one = all.find((b) => b.name === name), list = one && !one.dir ? [one] : all.filter((b) => b.dir === (one ? one.dir : name));
    if (!list.length) { status('案头没有「' + titleOf(name) + '」了：撤下过，或是换了名字', 'warn'); return; }
    const book = one || (on && list.includes(on.book) ? on.book : list.find((b) => last.has(b.name)) || list[0]), fresh = !last.has(book.name);
    if (!on) { opener = document.activeElement; tell(true); el.hidden = false; }
    if (shutting || (!on && juan.animate && !calm())) roll(true);
    on = { book, list };
    found = null; no = -1; hunt++;
    find.value = spot.query || '';
    paper.mark([], -1);
    const doing = !one ? contents()
      : book.kind === 'json' ? (spot.query ? search(show('shu')) : level(spot.path || ''))
      : spot.query ? turn(book, laid === book ? undefined : 0).then(search)
      : spot.spans ? sourced(book, spot).catch((err) => { console.warn('[workshop] 出处没比对成', book.name, err); return turn(book, spot.spans[0][0]); })
      : spot.from != null ? turn(book, spot.from).then(() => paper.flash(spot.from, spot.to))
      : fresh && book.toc.length > MANY ? contents() : turn(book);
    stage().focus({ preventScroll: true });
    await doing;
  }
  function onkey(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); find.focus(); find.select(); return; }
    if (e.target === find || e.target === ruler || e.ctrlKey || e.metaKey || e.altKey || view === 'shu') return;
    const box = stage(), w = box.clientWidth * .86, by = { ArrowLeft: -90, ArrowRight: 90, PageDown: -w, PageUp: w, ' ': e.shiftKey ? w : -w }[e.key], onBtn = e.target.tagName === 'BUTTON';
    if (by === undefined && e.key !== 'Home' && e.key !== 'End') return;
    if (e.shiftKey && e.key.startsWith('Arrow')) return;   // 选字
    if (e.key === ' ' && onBtn) return;
    e.preventDefault();
    if (by !== undefined) (view === 'mu' ? muGlide : paper).push(by);
    else if (view === 'mu') muGlide.push(e.key === 'Home' ? 1e6 : -1e6); else paper.go(e.key === 'Home' ? 0 : on.book.chars - 1);
  }
  // 案头有变：眼前这一份撤了就卷起来；换了新的，照新的翻到原处
  function refresh() {
    if (!on) return;
    const all = books(), was = on.book, book = all.find((b) => b.name === was.name);
    if (!book) { stow(true); return; }
    on = { book, list: book.dir ? all.filter((b) => b.dir === book.dir) : [book] };
    if (book !== was) { laid = found = null; no = -1; hunt++; find.value = ''; }
    if (view === 'mu') contents(); else if (book !== was) turn(book); else frame();
  }
  // 国师又读了一处
  function heard() { if (!on) return; if (laid) paper.note(reads(laid.name)); if (view === 'mu') paintMu(); }
  return { open, stow, refresh, heard, holds: (node) => el.contains(node), forget() { stow(true); last.clear(); } };
}
