// 国师席 · 画案：一段话里经手的图——你附的、国师画的、从稿子里取来看的——各有一个号（图1、图2……），说图、挪图、照着改都凭它。
// 国师要画、要看都走这里：画着的、画好的摆在那一轮话里，看得见画成什么样；几张里挑哪一张、放到谁名下，由你点。
// 内核那一头的约定见 editor-authoring-agent.js「图匣」。
import { h, replaceChildren as put } from '../../core/dom.js';
import { createBook, isPicture, isPortrait } from '../model/pictures.js';
import { format, get, resolve } from '../model/path.js';
import { posOf, relocate } from '../model/align.js';
import { pathLabel } from '../model/catalog.js';
import { rosterOf, searchRoster } from '../model/links.js';
import { ownerOf, picture, wetPicture, showPictures } from '../views/picture.js';
import { rosterRow } from '../views/fields.js';
import { roster } from '../views/roster.js';
import { print } from '../../adapter/workshop-pictures.js';
import { painterState, paint } from '../../adapter/workshop-painter.js';
import { painterForm, seconds } from './painter.js';
import { btn, card, footOf } from './results.js';

const AT_ONCE = 3;               // 至多几张一齐画
const FREE = 4, TRUSTED = 12;    // 一轮里过了这么多张，先问一声：张张都花钱。放行的宽些
const LARGE = { width: 1536, height: 1536, quality: 0.92, type: 'image/jpeg' };   // 照着改的底稿、你附的图
const GLANCE = { width: 1024, height: 1024, quality: 0.85, type: 'image/jpeg' };  // 给国师看一眼的
const STOPPED = { ok: false, aborted: true, reason: '玩家已停止' };

const msg = (err) => String((err && err.message) || err || '未知错误');
const countOf = (input) => Math.max(1, Math.min(4, Math.round(Number(input.count) || 1)));

// 画着的不过三张，余下的候着
let busy = 0;
const queue = [];
const enter = () => new Promise((go) => { if (busy < AT_ONCE) { busy++; go(); } else queue.push(go); });
const leave = () => { const go = queue.shift(); if (go) go(); else busy--; };

// 该放的那一处：连同那一条是谁一起记，稿子增删过也找得回来；那一条不在的 → null
const seatOf = (root, segs) => ({ pos: posOf(root, segs.slice(0, -1)), key: segs[segs.length - 1] });
const findSeat = (root, seat) => { const at = relocate(root, seat.pos); return at.length === seat.pos.segs.length ? at.concat(seat.key) : null; };

// 一段话的图册。of：号 → 来历 { who 谁（你附的写文件名）, by '你' | '国师' | '稿子', seat 该放的那一处, loose（画给你挑的，没写进草稿）, framed 是立绘,
// ask 怎么画的（再画一张照它）, big（你附的，大些的那一张）, set 同一处的几张 }；told：国师已经知道的号；used：你挑去用了、还没告诉国师的；leaves：席上摆着的几幅
export const createPictures = () => ({ book: createBook(), of: new Map(), told: new Set(), used: new Set(), leaves: [] });
// 图册怎么记、怎么照记着的打开（席上摆着的几幅记在那一轮话里）。同一处的几张，还是同一组
export const packPictures = (p) => ({ list: p.book.list, of: [...p.of], told: [...p.told], used: [...p.used] });
export function openPictures(v) {
  const sets = new Map(), kin = (set) => { const k = set.join(); if (!sets.has(k)) sets.set(k, set); return sets.get(k); };
  return Object.assign(createPictures(), { book: createBook(v.list), of: new Map(v.of.map(([n, it]) => [n, it.set ? Object.assign(it, { set: kin(it.set) }) : it])), told: new Set(v.told), used: new Set(v.used) });
}

// 一排挂了几幅，就挂多大：一幅大些，两幅、三幅、四幅各占一排，再多的三幅一排。折起来的，题上写着几张
const hang = (row, n = row.children.length) => { row.hidden = !n; row.dataset.n = n === 4 ? 4 : Math.min(n, 3); if (row.fold) put(row.fold, '画了 ' + n + ' 张'); };

// st：席上的状态（pics、doc、draft、folio、work）；fill(话) 拟在笺上；notice：主案上的告示；moved(要不要翻到底) 席上长高了；shelve(话) 折子上一处也不剩了就收起
export function createEasel({ st, fill, notice, moved, shelve }) {
  const src = (n) => st.pics.book.list[n - 1];
  const its = (n) => st.pics.of.get(n) || {};
  const own = new Set();   // 你自己叫画的几张，换卷、另起话头就停

  // ---------- 摆出来 ----------
  const tables = new WeakMap();   // 一轮话 → 它那一排
  // note：记在那一轮里的 { k: 'tus', leaves: [{ n, who, drawn, fold }] 挂着的几幅, words: [{ text, links }] 底下的话 }（给了的，是照它重画）
  function tableOf(t, note = null) {
    let x = tables.get(t);
    if (!x) {
      x = { note: note || { k: 'tus', leaves: [], words: [] }, row: h('div.ag-tus'), words: h('div'), leaves: [], bad: new Map() };
      x.el = h('section.ag-an', x.row, x.words);
      tables.set(t, x);
      if (!note) t.show(x.note, x.el);
    }
    return x;
  }
  const keep = (x) => { x.note.leaves = x.leaves.filter((f) => f.n).map((f) => ({ n: f.n, who: f.who, drawn: !!f.drawn, fold: !!f.fold })); };
  // 一排底下的一句
  const lineOf = (w) => h('p.ag-dim', w.text, w.links.map((href) => h('a.ag-link', { href, target: '_blank', rel: 'noopener noreferrer' }, '去看那张图 ↗')));
  function tell(x, text) { const w = { text, links: [] }, el = lineOf(w); x.note.words.push(w); x.words.append(el); return { w, el }; }
  // 一幅：候着 → 画着 → 画好了，或没画成。beside：紧挨着哪一幅挂（再画一张）
  function leafOn(x, who, beside) {
    const el = h('figure'), name = h('b', who), act = h('div'), f = { el, who, n: 0, fold: !!beside && beside.fold, sync() {} };
    const lay = (face, ...words) => { put(el, face, h('figcaption', words, name, act)); moved(); };
    f.wait = () => lay(picture('', { name: who }), h('small', '候着'));
    f.wet = (halt) => { put(act, halt ? h('button.ag-link', { type: 'button', onclick: halt }, '停') : null); lay(wetPicture(), h('small', seconds(Date.now()))); };
    f.fail = (word) => { f.lost = true; put(act); lay(picture('', { name: who, cls: '.bad' }), h('small.bad', word)); };
    f.done = (n) => {
      const it = its(n);
      let now = null;
      f.n = n;
      // 画给你挑的才有钮；写进草稿的，折子上自有它的勾
      f.sync = () => {
        const s = whereIs(n);
        if (s === now || !it.loose) return;
        now = s;
        put(name, it.who);
        put(act, s ? h('small', s) : it.seat ? h('button.ag-link', { type: 'button', onclick: () => use(n) }, '用这张') : toWhom(n, 'ag-link', '给谁用……'));
      };
      put(act);
      lay(picture(src(n), { name: who, open: () => show(n, x) }), h('small', '图' + n));
      f.sync();
      keep(x);
    };
    if (beside) { beside.el.after(el); x.leaves.splice(x.leaves.indexOf(beside) + 1, 0, f); } else { x.row.append(el); x.leaves.push(f); }
    st.pics.leaves.push(f);
    hang(el.parentNode);
    return f;
  }
  // 没画成的空轴收掉：缘由底下写着
  function tidy(x) {
    for (const f of x.leaves.filter((l) => l.lost)) { const row = f.el.parentNode; f.el.remove(); hang(row); }
    x.leaves = x.leaves.filter((l) => !l.lost);
  }
  // 没画成的缘由写在一排底下，同一个缘由的合成一句
  function blame(x, who, err) {
    const why = msg(err);
    if (!x.bad.has(why)) x.bad.set(why, Object.assign(tell(x, ''), { names: [] }));
    const b = x.bad.get(why);
    b.names.push(who || '');
    if (err.link) b.w.links.push(err.link);
    const names = [...new Set(b.names.filter(Boolean))], old = b.el;
    b.w.text = (names.length ? names.slice(0, 4).join('、') + (names.length > 4 ? ' 等 ' + names.length + ' 位' : '') : b.names.length > 1 ? b.names.length + ' 张' : '') + '没画成：' + why;
    old.replaceWith(b.el = lineOf(b.w));
  }
  // 写进了草稿的几张，等着落笔的折子上摆着：这里折成一行
  function tuck(x, kept) {
    const row = h('div.ag-tus', kept.map((f) => f.el));
    row.fold = h('summary');
    x.words.before(h('details.ag-tu-fold', row.fold, row));
    hang(row);
    hang(x.row);
    for (const f of kept) f.fold = true;
    keep(x);
  }
  // 翻出来的旧话：照当时记着的挂回去
  function rehang(note, t) {
    const leaves = note.leaves, x = tableOf(t, note);
    for (const l of leaves) { const f = leafOn(x, l.who); f.drawn = l.drawn; f.fold = l.fold; f.done(l.n); }
    for (const w of note.words) x.words.append(lineOf(w));
    const kept = x.leaves.filter((f) => f.fold);
    if (kept.length) tuck(x, kept); else hang(x.row);
    return x;
  }

  // ---------- 挑一张用 ----------
  // 这张图眼下在哪儿：稿子那一处就是它、草稿那一处是它，都不是 → ''
  function whereIs(n) {
    const seat = its(n).seat, on = (root) => { const at = root && findSeat(root, seat); return !!at && get(root, at) === src(n); };
    return !seat || !st.doc ? '' : on(st.doc.scenario) ? '用上了' : on(st.draft) ? '在折子上' : '';
  }
  // 放进稿子是你自己的一笔，撤得回。折子上正等着落同一处的那一笔替你舍了，免得两下里撞上
  function use(n, seat = its(n).seat) {
    const it = its(n), doc = st.doc, at = doc && findSeat(doc.scenario, seat), there = st.folio && st.draft ? findSeat(st.draft, seat) : null;
    if (!at) { notice('「' + it.who + (there ? '」还在折子上：落了笔，再用这张' : '」不在稿子上了'), 'warn'); return; }
    const i = there ? st.work.entries.findIndex((d) => d.type !== 'removed' && format(d.to.segs) === format(there)) : -1;
    if (i >= 0) { st.folio.sheet.drop([i]); shelve('换用了图' + n + '，这份折子收起了'); }
    const where = pathLabel(doc.scenario, at);
    if (!it.seat) Object.assign(it, { seat, who: ownerOf(doc.scenario, at) });   // 原先没主的，从此归这一位
    st.pics.used.add(n);
    doc.set(at, src(n), '用图' + n + '：' + where);
    notice('图' + n + '放进了' + where, 'ok', { back: true });
  }
  // 给谁用：从人物里挑一位
  function toWhom(n, cls, label, then) {
    let rows = [];
    const s = roster(h('button.' + cls, { type: 'button', 'aria-haspopup': 'listbox' }, label), {
      start: () => { rows = rosterOf(st.doc && st.doc.scenario, 'person'); return 0; },
      hint: () => '寻人物：名、编号、头衔', none: () => (rows.length ? '名录里没有合的' : '这一卷还没有人物'),
      find: (q) => searchRoster(rows, q), row: (r) => rosterRow({ doc: st.doc }, 'person')(r),
      pick: (r) => { s.close(); use(n, seatOf(st.doc.scenario, ['characters', r.index, 'portrait'])); then?.(); }
    });
    return s.el;
  }
  // 看大的：给同一处画的几张并着看，底下各有各的钮
  function show(n, x) {
    const it = its(n), set = it.set || [n], list = set.length > 4 ? set.filter((k) => k !== n).slice(-3).concat(n).sort((a, b) => a - b) : set;
    const foot = (k) => {
      const at = whereIs(k), seat = its(k).seat;
      return h('div.ws-pbs', at ? h('small', at) : seat ? btn('用这张', () => { v.close(); use(k); }, '.solid') : null,
        toWhom(k, 'ws-pb.bare', seat ? '给别人用' : '给谁用', () => v.close()), btn('照着改', () => { v.close(); fill('照图' + k + '改一张' + (it.who && it.by !== '你' ? '（' + it.who + '）' : '') + '：'); }, '.bare'));
    };
    const v = showPictures(list.map((k) => ({ src: src(k), label: '图' + k, foot: foot(k) })), { title: it.who || '看图', note: it.by === '国师' ? '国师画的' : it.by === '你' ? '你附的' : '稿子里的', framed: !!it.framed,
      actions: it.ask ? [{ label: '再画一张', onclick: ({ close }) => { close(); again(n, x); } }] : [] });
  }

  // ---------- 画 ----------
  // 画一张 → 它的号。ask：{ prompt, shape, from 照着哪几张 }；it：记进图册的来历。没画成的缘由写在席上，再抛出去
  async function brush(x, ask, it, signal, halt = null, beside = null) {
    const pics = st.pics, f = leafOn(x, it.who, beside);
    Object.assign(f, { drawn: true, set: it.set });
    f.wait();
    await enter();
    try {
      signal.throwIfAborted();
      f.wet(halt);
      const from = await Promise.all(ask.from.map(async (v) => (await print(v, Object.assign({ signal }, LARGE))).src));
      const n = pics.book.add((await paint({ prompt: ask.prompt, shape: ask.shape, from }, { signal })).src);
      pics.of.set(n, Object.assign({ by: '国师', ask }, it));
      it.set.push(n);
      // 给同一处画的几张，先画好的挂前头：号是照先后编的
      const first = x.leaves.find((l) => l.set === it.set && !l.n && !l.lost);
      if (first !== f) { first.el.before(f.el); x.leaves.splice(x.leaves.indexOf(f), 1); x.leaves.splice(x.leaves.indexOf(first), 0, f); }
      f.done(n);
      return n;
    } catch (err) {
      f.fail(signal.aborted ? '停下了' : '没画成');
      if (!signal.aborted) blame(x, it.who, err);
      throw err;
    } finally { leave(); }
  }
  // 再画一张：照原来的画法另出一张，不惊动国师；和先前的并着挑
  function again(n, x) {
    const it = its(n), halt = new AbortController(), kin = x.leaves.filter((f) => it.set.includes(f.n));
    tidy(x);
    own.add(halt);
    const beside = kin[kin.length - 1];
    brush(x, it.ask, { who: it.who, seat: it.seat, framed: it.framed, loose: true, set: it.set }, halt.signal, () => halt.abort(), beside).catch(() => {}).finally(() => own.delete(halt));
    x.leaves[x.leaves.indexOf(beside) + 1].el.scrollIntoView?.({ block: 'nearest' });
  }

  // ---------- 先问一声 ----------
  // 就地一张卡，等你点；定了收成一行。停了这一轮就作罢。make(end：定了) → { el, title }；记在那一轮里的只有问的什么（title）、怎么答的（said）
  const settled = ({ title, said }) => card('.hua.settled', title, said || '这一问作罢了');
  const wait = (t, signal, make) => new Promise((resolve) => {
    let over = signal.aborted;
    const end = (v, said) => { if (over) return; over = true; x.said = said; el.replaceWith(settled(x)); resolve(v); }, { el, title } = make(end), x = { k: 'hua', title, said: '' };
    if (over) { resolve(0); return; }
    t.show(x, el);
    moved(true);
    signal.addEventListener('abort', () => end(0, ''), { once: true });
  });
  const asking = (title, note, ...body) => ({ title, el: card('.hua', title, note, body) });
  // 还没接生图模型：接上（1），或这回不画（0）
  const hookUp = (t, signal) => wait(t, signal, (end) => {
    const form = painterForm({ done: () => end(1, '接上了 ' + painterState().model), more: btn('这回不画', () => end(0, '这回不画'), '.bare') });
    return asking('国师要画图', '还没接生图模型', h('p.ag-dim', '接上就接着画，按张计费。'), h('div.ag-hua', form.nodes));
  });
  // 要画的多了：都画、先画几张、不画了 → 准画几张
  const howMany = (t, signal, n, room, more, names) => wait(t, signal, (end) => {
    const pick = (k, word, cls = '') => btn(word, () => end(k, word), cls);
    return asking('国师' + (more ? '还要再' : '要') + '画 ' + n + ' 张图', '按张计费', names.length ? h('p', names.join('、')) : null, h('p.ag-dim', '用 ' + painterState().model + ' 画'),
      footOf(pick(n, '都画', '.solid'), room ? pick(room, '先画 ' + room + ' 张') : null, pick(0, '不画了', '.bare')));
  });

  // ---------- 交给内核的图匣 ----------
  // draft：这一轮的草稿；auto：放行的那一档
  function port(t, { draft, auto = false }) {
    const pics = st.pics, { book } = pics;
    let spent = 0, most = auto ? TRUSTED : FREE, shut = '', line = Promise.resolve();
    // 要画的几件 → 准画几张。一问一答挨着来，两张卡不会一齐问
    const allow = (inputs, signal) => (line = line.then(async () => {
      const n = inputs.reduce((sum, i) => sum + countOf(i), 0);
      if (!shut && !painterState().ready && !(await hookUp(t, signal))) shut = '玩家这回不接生图模型。别再请求画图：相貌写进文字，收尾时说一声没画。';
      if (shut) return 0;
      let k = n;
      if (spent + n > most) {
        k = await howMany(t, signal, n, Math.max(0, most - spent), spent > 0, [...new Set(inputs.map((i) => (i.path ? ownerOf(draft, resolve(draft, i.path)) : '')).filter(Boolean))]);
        if (k === n) most = Infinity; else shut = '玩家说这一轮只画到这里。别再请求画图：没画的几位，收尾时报给玩家。';
      }
      spent += k;
      return k;
    }));
    // 指着哪一张：写编号，或存着图的那一格 → { n, src, who }
    function find(ref, read) {
      const n = book.numberIn(ref);
      if (n) return src(n) ? { n, src: its(n).big || src(n) } : null;
      const v = read(ref);
      return isPicture(v) ? { n: 0, src: v } : null;
    }
    const jobs = new WeakMap();   // 先开了工的几件
    async function make(input, grant, { signal, read }) {
      const from = [];
      for (const ref of input.from || []) {
        const v = find(ref, read);
        if (!v) return { ok: false, errorCode: 'no-such-picture', reason: '照着改的「' + ref + '」没有图，没画。编号以回执里给的为准；写字段路径的，那一格要存着图。' };
        from.push(v.src);
      }
      const n = countOf(input), k = await grant;
      if (signal.aborted) return STOPPED;
      if (!k) return { ok: false, declined: true, reason: shut };
      const segs = input.path ? resolve(draft, input.path) : null, single = !!segs && n === 1, x = tableOf(t);
      const it = { who: segs ? ownerOf(draft, segs) : '', seat: segs && seatOf(draft, segs), framed: !segs || isPortrait(segs), loose: !single, set: [] };
      const got = await Promise.allSettled(Array.from({ length: k }, () => brush(x, { prompt: input.prompt, shape: input.shape, from }, Object.assign({}, it), signal)));
      const made = got.filter((r) => r.status === 'fulfilled').map((r) => r.value), lost = got.find((r) => r.status === 'rejected');
      for (const m of made) pics.told.add(m);
      if (signal.aborted) return STOPPED;
      if (!made.length) return { ok: false, errorCode: 'draw-failed', reason: '没画成：' + msg(lost.reason) + '。画师嫌画面不合规矩的，换个说法再画一回；别的缘故再试也一样，相貌写进文字，收尾时如实告诉玩家。' };
      if (single) return { ok: true, picture: '图' + made[0], src: src(made[0]) };
      return Object.assign({ ok: true, pictures: made.map((m) => '图' + m), note: '摆给玩家挑了，没写进稿子' }, made.length < n ? { missing: (n - made.length) + ' 张没画' + (lost ? '：' + msg(lost.reason) : '：' + shut) } : null);
    }
    return {
      seal: book.seal, src: book.src, open: (v) => book.open(v),
      draw: (input, how) => { const j = jobs.get(input); return j && j.done || make(input, j ? j.grant : allow([input], how.signal), how); },
      // 几件一齐开工。后一件照着前一件要写的那一格画的，等前一件写完
      ahead(inputs, how) {
        const leave = allow(inputs, how.signal), paths = new Set();
        let before = 0;
        for (const input of inputs) {
          const n = countOf(input), skip = before, grant = leave.then((k) => Math.max(0, Math.min(n, k - skip)));
          before += n;
          jobs.set(input, (input.from || []).some((r) => paths.has(r)) ? { grant } : { done: make(input, grant, how) });
          if (input.path && n === 1) paths.add(input.path);
        }
      },
      // 看图：摆给你看，也摆到国师眼前（blind：它的模型读不了图，只摆给你看）
      async view(input, { signal, read, blind }) {
        const seen = [], lost = [];
        for (const ref of (input.pictures || []).slice(0, 4)) {
          const v = find(ref, read), n = v && (v.n || book.add(v.src));
          if (!v) { lost.push(ref); continue; }
          if (!pics.of.has(n)) { const segs = resolve(draft, ref); pics.of.set(n, { who: ownerOf(draft, segs), by: '稿子', framed: isPortrait(segs) }); }
          pics.told.add(n);
          if (!seen.includes(n)) seen.push(n);
        }
        if (!seen.length) return { ok: false, errorCode: 'no-such-picture', reason: '没有图可看：' + lost.join('、') + '。编号以回执里给的为准；写字段路径的，那一格要存着图。' };
        const x = tableOf(t);
        for (const n of seen) if (!x.leaves.some((f) => f.n === n)) leafOn(x, its(n).who).done(n);   // 这一轮里摆过的不再摆
        if (input.note) tell(x, (x.leaves.length > seen.length ? seen.map((n) => '图' + n).join('、') + '：' : '') + input.note);   // 摆着的不止这几张，说清讲的是哪张
        moved();
        const said = (n) => '图' + n + (its(n).who ? '（' + its(n).who + '）' : ''), out = { ok: true, pictures: seen.map(said) };
        if (lost.length) out.missing = lost;
        if (blind) return Object.assign(out, { note: '摆给玩家看了。你的模型读不了图：别凭空说图上有什么' });
        const got = await Promise.allSettled(seen.map((n) => print(its(n).big || src(n), Object.assign({ signal }, GLANCE))));
        const clear = seen.filter((_n, i) => got[i].status === 'fulfilled');
        got.forEach((r, i) => { if (r.status === 'rejected') (out.unseen = out.unseen || []).push('图' + seen[i] + '：' + msg(r.reason)); });
        return clear.length ? Object.assign(out, { images: got.filter((r) => r.status === 'fulfilled').map((r) => r.value.src), legend: '（你要看的图，依次是 ' + clear.map(said).join('、') + '）' }) : out;
      }
    };
  }

  // ---------- 与席上的往来 ----------
  return {
    port,
    draws: { tus: rehang, hua: settled },   // 这两样在旧话里怎么画（replies.js）
    // 你附的图，多大的都行，在这里缩好：大些的（url）给国师看、照着改，小的（src）存进稿子
    wash: async (file) => ({ url: (await print(file, LARGE)).src, src: (await print(file)).src }),
    // 你附的几张，呈上时编上号 → [{ n, url 大些的那一张 }]
    keep: (images) => images.map((im) => {
      const { book, of } = st.pics, n = book.add(im.src);
      if (!of.has(n)) of.set(n, { who: im.name.replace(/\.\w{2,5}$/, ''), by: '你', big: im.url });
      return { n, url: im.url };
    }),
    // 贴在你那句话底下的一张小的，点开看大的
    face: (n) => h('button', { type: 'button', title: its(n).who || null, onclick: () => show(n) }, h('img', { src: its(n).big || src(n), alt: its(n).who || '' }), '图' + n),
    // 跟在话后的一截：这一句附的是图几；先前经手的，国师（told：它知道的）还没听说过的也报一声
    news(images, told) {
      const { of } = st.pics, now = images.map((im) => im.n);
      const old = [...of.keys()].filter((n) => !told.has(n) && !now.includes(n) && its(n).by !== '稿子').slice(-12);
      for (const n of now.concat(old)) told.add(n);
      return (now.length ? '\n\n【附图】依次是 ' + now.map((n) => '图' + n + '「' + its(n).who + '」').join('、') : '')
        + (old.length ? '\n\n【先前经手的图】' + old.map((n) => '图' + n + (its(n).who ? '（' + (its(n).by === '你' ? '玩家附的 ' : '给') + its(n).who + (its(n).by === '你' ? '' : '画的') + '）' : '')).join('、') + '。要看用 viewImage' : '');
    },
    // 你挑去用了的几张（后来又撤回的不算）→ 告诉国师的几句
    used() {
      const list = [...st.pics.used].filter((n) => whereIs(n) === '用上了');
      st.pics.used.clear();
      return list.map((n) => '把图' + n + '放进了' + pathLabel(st.doc.scenario, findSeat(st.doc.scenario, its(n).seat)));
    },
    // 这一轮画给你挑的有几张
    loose: (t) => (tables.get(t) || { leaves: [] }).leaves.filter((f) => f.drawn && f.n && its(f.n).loose).length,
    // 一轮停了。折子等着你看的，写进草稿的几张那上头摆着，这里折成一行（放行的这就落笔，图还挂着）
    rest(t) {
      const x = tables.get(t);
      if (!x) return;
      tidy(x);
      const kept = st.folio && st.folio.t === t && !st.folio.landing ? x.leaves.filter((f) => f.drawn && f.n && !its(f.n).loose) : [];
      if (kept.length) tuck(x, kept);
    },
    // 稿子动过了：各看看还是不是「用上了」
    follow() { for (const f of st.pics.leaves) if (f.el.isConnected) f.sync(); },
    halt() { for (const c of own) c.abort(); }
  };
}
