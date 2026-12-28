// 国师席 · 案头资料：作者附给这一卷的文件、文件夹。收进来（拆包、认编码、数章目，见 model/intake.js）、抄一份存进本机、随话报给国师、由它翻检（model/library.js），
// 撤得下、换得新。跟着卷走，不跟着哪一段话：另起了话头，案头还是那些。图片不在这里（随一句话交出去就完，见 dock.js 的 st.att）。
import { h } from '../../core/dom.js';
import { available, booksOf, bodyOf, keepBooks, dropBooks } from '../../adapter/workshop-books.js';
import { takeIn, isJunk } from '../model/intake.js';
import { createLibrary, shelves } from '../model/library.js';
import { titleOf } from '../model/leaf.js';
import { bytes } from '../model/jsonlens.js';
import { cnInt } from '../model/idea.js';
import { sizeOf } from './context.js';

const MOST = 200 * 1048576;   // 大过这么多的不抄进本机，只用这一回
const CROWD = 3000;           // 一个文件夹至多收这么多份
const BATCH = 40;             // 攒够这么多份存一回
const MARK = { text: '文', table: '表', json: '数', word: '稿', book: '书', page: '网' };   // 书脊上的一个字
const msg = (err) => String((err && err.message) || err || '未知错误');
const keyOf = (b) => b.dir || b.name;

// 名字怎么排：卷二在卷十前头，卷二五九也认作二百五十九
const spelt = (path) => path.replace(/[〇零一二两三四五六七八九十百千]+/g, (s) => (/^[〇零一二三四五六七八九]{2,}$/.test(s) ? [...s].map((c) => cnInt(c)).join('') : String(cnInt(s))));
const inOrder = (list) => list.map((x) => [spelt(x.path), x]).sort(([a], [b]) => a.localeCompare(b, 'zh', { numeric: true })).map(([, x]) => x);

// 选进来的 → [{ file, path }]：文件夹里的带着路径（明史/卷一.txt）
export const picked = (files) => [...(files || [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
// 拖进来的 → 同上。条目要当场取出，过后就没了
export async function dropped(dt) {
  const files = picked(dt.files), entries = [...(dt.items || [])].map((it) => (it.kind === 'file' && it.webkitGetAsEntry ? it.webkitGetAsEntry() : null)).filter(Boolean), out = [];
  if (!entries.some((e) => e.isDirectory)) return files;
  const ask = (at, how) => new Promise((ok, no) => at[how](ok, no));
  async function walk(e, path) {
    if (out.length > CROWD || isJunk(path)) return;
    if (e.isFile) { out.push({ file: await ask(e, 'file'), path }); return; }
    const reader = e.createReader();
    for (let more = await ask(reader, 'readEntries'); more.length; more = await ask(reader, 'readEntries')) for (const x of more) await walk(x, path + '/' + x.name);   // 一回至多给一百条
  }
  for (const e of entries) await walk(e, e.name);
  return out;
}

// 一样有多少：文件夹论份，JSON 论大小，别的论字
export const amount = ({ folder, books }) => (folder ? books.length + ' 份' : books[0].kind === 'json' ? bytes(books[0].size) : sizeOf(books[0].chars));
const about = (x) => {
  const b = x.books[0], heads = x.books.reduce((n, y) => n + y.toc.length, 0);
  return [x.folder ? amount(x) + '，共 ' + sizeOf(x.books.reduce((n, y) => n + y.chars, 0)) : amount(x), heads > 1 ? heads + (b.kind === 'table' ? ' 张表' : ' 个章目') : '', x.books.some((y) => y.script === '繁') ? '繁体' : '', x.books.some((y) => y.loose) ? '没存进本机，只用这一回' : ''].filter(Boolean).join(' · ');
};

// o：{ st, status(话, 声气), changed()（案头有变，照着重画、记下）, laid()（又收下了几份）, look(名字)（翻开看） }。st.books 案头的各份，st.fresh 等着随下一句交出去的几份的名字，st.told 国师在这段话里知道的
export function createShelf({ st, status, changed, laid, look }) {
  let coming = [], line = Promise.resolve(), loaded = Promise.resolve();
  const fresh = () => st.books.filter((b) => st.fresh.has(b.name));
  const once = (get) => { let got = null; return () => got || (got = get().catch((err) => { got = null; throw err; })); };   // 取到的正文留着，下回不必再开库
  const stored = (book, card) => Object.assign({}, card, { body: once(async () => { const b = await bodyOf(book, card.name); if (!b) throw new Error('案头已经没有这一份了'); return b; }) });

  // 换了一卷：原来那一卷没收完的作罢，摆上这一卷的
  function open() {
    for (const job of coming) job.off = true;
    coming = [];
    st.books = [];
    st.fresh = new Set();
    const { book } = st;
    loaded = !st.doc || !available() ? Promise.resolve() : booksOf(book).then((cards) => {
      if (st.book !== book) return;
      const now = new Set(st.books.map((b) => b.name));   // 翻着的工夫又附上了的，照新的
      st.books = cards.filter((c) => !now.has(c.name)).map((c) => stored(book, c)).concat(st.books);
      changed();
    }).catch((err) => { console.warn('[workshop] 案头资料没翻出来', err); status('案头资料没翻出来：' + msg(err), 'warn'); });
  }

  // ---------- 收 ----------
  const say = (job, part) => { job.face.textContent = job.dir ? '收着 ' + (job.n + 1) + '/' + job.list.length : part > 0 ? '收着 ' + Math.floor(part * 100) + '%' : '收着'; };
  // 摆上案头，抄一份进本机；太大、存不下的，这一回里照样能用
  async function lay(book, list) {
    const kept = new Set(), fit = available() ? list.filter(([, body]) => body.size <= MOST) : [];
    try { if (fit.length) await keepBooks(book, fit); for (const [c] of fit) kept.add(c.name); } catch (err) { console.warn('[workshop] 资料没存进本机', err); }
    if (st.book !== book) return;
    const names = new Set(list.map(([c]) => c.name));
    st.books = st.books.filter((b) => !names.has(b.name)).concat(list.map(([card, body]) => (kept.has(card.name) ? stored(book, card) : Object.assign({}, card, { loose: true, body: async () => body }))));
    for (const n of names) st.fresh.add(n);
  }
  async function run(job, tally) {
    const { book } = st, got = [], names = new Set(), at = Date.now();
    for (const { file, path } of job.list) {
      if (job.off) break;
      say(job, 0);
      const r = await takeIn(file, { hear: (part) => say(job, part), gone: () => job.off });
      if (r && r.why) tally.bad.push([path, r.why]);
      else if (r) { const { body, ...card } = r; names.add(path); got.push([Object.assign(card, { name: path, dir: job.dir, at, n: job.n }), body]); }
      job.n++;
      if (got.length >= BATCH) await lay(book, got.splice(0));
    }
    if (!job.off && got.length) await lay(book, got);
    if (st.book !== book) return;
    coming = coming.filter((x) => x !== job);
    if (job.off) remove(st.books.filter((b) => names.has(b.name)));   // 收到一半不要了
    else if (names.size) {
      remove(st.books.filter((b) => job.dir && b.dir === job.dir && !names.has(b.name)));   // 同一个文件夹重新附：里头已经没有了的几份，跟着撤
      tally.ok.push(...shelves(st.books.filter((b) => names.has(b.name))));
      laid();
    }
    changed();
  }
  // items：见 picked、dropped。一份一样，一个文件夹一样，挨个收
  function take(items) {
    const jobs = new Map(), tally = { ok: [], bad: [] }, { book } = st;
    for (const it of items) {
      const cut = it.path.indexOf('/'), dir = cut > 0 ? it.path.slice(0, cut) : '';
      if (dir && isJunk(it.path)) continue;
      const key = dir ? dir + '/' : it.path;
      if (!jobs.has(key)) jobs.set(key, { name: dir || it.path, dir, list: [], n: 0, off: false, face: h('small', '等着') });
      jobs.get(key).list.push(it);
    }
    for (const job of jobs.values()) {
      if (job.list.length > CROWD) { tally.bad.push([job.name, '里头超过 ' + CROWD + ' 份，挑用得着的附']); continue; }
      job.list = inOrder(job.list);
      coming.push(job);
      line = line.then(() => run(job, tally)).catch((err) => { console.warn('[workshop] 资料没收成', err); coming = coming.filter((x) => x !== job); tally.bad.push([job.name, msg(err)]); changed(); });
    }
    line = line.then(() => { if (st.book === book && (tally.ok.length || tally.bad.length)) status(...verdict(tally)); });
    changed();
    return line;
  }
  // 收完了说一句
  function verdict({ ok, bad }) {
    const one = ok[0], got = !one ? '' : ok.length > 1 ? '收下了 ' + ok.length + ' 样' : '收下了「' + one.name + '」（' + about(one) + '）';
    if (!bad.length) return [got + '：写一句要国师拿它做什么', ok.some((x) => x.books.some((b) => b.loose)) ? 'warn' : ''];
    const lost = bad.length > 1 ? '有 ' + bad.length + ' 份没收（' + bad.slice(0, 3).map(([p]) => p.split('/').pop()).join('、') + (bad.length > 3 ? '……' : '') + '）：' + bad[0][1] : '「' + bad[0][0].split('/').pop() + '」没附上：' + bad[0][1];
    return [[got, lost].filter(Boolean).join('；'), 'warn'];
  }

  // ---------- 撤 ----------
  function remove(list) {
    if (!list.length) return;
    const names = list.map((b) => b.name), keys = [...new Set(list.filter((b) => st.told.has(b.name)).map(keyOf))], { book } = st;
    st.books = st.books.filter((b) => !list.includes(b));
    for (const n of names) { st.fresh.delete(n); st.told.delete(n); }
    if (keys.length) st.notes.push('案头撤下了「' + keys.join('」「') + '」，往后查不到了');
    if (available()) dropBooks(book, names).catch((err) => console.warn('[workshop] 资料没清掉', err));
  }
  const drop = (key) => { remove(st.books.filter((b) => keyOf(b) === key)); changed(); };

  // ---------- 摆 ----------
  const cross = (title, run) => h('button', { type: 'button', title, 'aria-label': title, onclick: run }, '×');
  // 笺上：等着随下一句交出去的、正收着的
  const chips = () => [
    ...shelves(fresh()).map((x) => h('span.ag-chip', { title: '「' + x.name + '」' + about(x) + '。随下一句交给国师' }, h('span', x.name), h('small', amount(x)), cross('不附了', () => drop(x.name)))),
    ...coming.map((job) => h('span.ag-chip.wet', { title: '正收进来' }, h('span', job.name), job.face, cross('不收了', () => { job.off = true; coming = coming.filter((x) => x !== job); changed(); })))];
  // 小页「案头资料」：附上文件、文件夹，底下一样一行
  function pane({ file, folder }) {
    const list = shelves(st.books), way = (label, brief, run) => h('button.ag-prow.dot', { type: 'button', onclick: run }, h('i'), h('b', label), h('small', brief));
    return [h('header', h('b', '案头资料'), h('small', '跟着这一卷走，国师随时翻检')),
      way('附上文件', '文本、Word、Excel、电子书、JSON、图片', file), way('附上文件夹', '一部史书、一套设定，整个拿来', folder),
      list.length ? h('ul.ag-tomes', list.map((x) => h('li',
        h('button.ag-tm', { type: 'button', title: '翻开「' + x.name + '」', onclick: () => look(x.name) }, h('i', { 'aria-hidden': 'true', dataset: { kind: x.folder ? 'case' : x.books[0].kind } }, h('b', x.folder ? '函' : MARK[x.books[0].kind])),
          h('span', h('b', x.name), h('small', x.books.some((b) => st.fresh.has(b.name)) ? h('em', '随下一句交') : null, about(x)))),
        h('button.ag-link', { type: 'button', title: '从案头撤下，国师往后查不到；你原来的文件不动', onclick: () => { drop(x.name); status('撤下了「' + x.name + '」，原来的文件不动'); } }, '撤下'))))
        : h('p.ag-pnote', '还没有资料。史书、设定集、地图数据，整本拿来就成，多大都行：国师先看章目，用到哪一章翻哪一章，找人找事繁体简体都认。文件、文件夹也能直接拖到国师席上。')];
  }
  // 满案时摆在案上的几部：一份一本，一个文件夹一函。题签上写得下四个字，底下写全
  const tomes = () => shelves(st.books).map((x) => {
    const title = titleOf(x.name), slip = [...title].slice(0, 4), wet = x.books.some((b) => st.fresh.has(b.name));
    return h('div.ag-ben', h('button', { type: 'button', title: '翻开「' + x.name + '」：' + about(x) + (wet ? '。随下一句交给国师' : ''), onclick: () => look(x.name) },
      h('span.ws-cover.small', { 'aria-hidden': 'true', dataset: { kind: x.folder ? 'case' : x.books[0].kind } }, h('b', { '--n': String(slip.length) }, slip.join('')), wet ? h('i', '待交') : null), h('span', title)),
    h('button.ws-x', { type: 'button', title: '从案头撤下「' + x.name + '」，你原来的文件不动', onclick: () => { drop(x.name); status('撤下了「' + x.name + '」，原来的文件不动'); } }, '×'));
  });

  return {
    open, take, drop, chips, pane, tomes, fresh,
    ready: () => loaded, busy: () => coming.length > 0, count: () => shelves(st.books).length,
    give() { const list = fresh(); st.fresh.clear(); changed(); return list; },   // 随这一句交出去了
    port: createLibrary(() => st.books)
  };
}
