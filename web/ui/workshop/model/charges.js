// 剧本工坊 · 差事单（纯逻辑）：要国师办的几件事，一件一行；国师照单逐件办，办讫一件销一件。
// 单子两头都能写：你先列好请国师照办，或国师动手前自己列。国师每有进展就把整张表重报一遍（todoWrite），
// 这里把它报的和原来那张对上：改了说法也认得是同一件；你写下、它没报的不丢，留在单子上等你发话。
// 一件：{ id, text（交代的全文）, name（单子上的短名，缺省从全文里取）, state: 'wait' | 'now' | 'done', mine（你写下的）,
//        as（国师单子上的写法）, doing（它正在怎么做）, held（上回没办完、这一回没提的，搁着）,
//        sure（办讫了，稿子也落了笔：折子扔了、搁下了都不必重办）,
//        fresh（办着时添的，国师还没列上）, gone（办着时划去了，国师还没从它单子上去掉）, off（国师的单子上没有这一件） }
export const LIMIT = 20;   // 内核的任务表至多二十条
const SHORT = 28;          // 短名：一行说得完，也是国师单子上那一条的写法

const flat = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const cut = (s, n) => { const a = Array.from(s); return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };
const key = (s) => flat(s).toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
const fresh = () => 'g' + Math.random().toString(36).slice(2, 10);

// 全文里取短名：说得短的就是它；长的取「：」「（」或头一个逗号之前的那半句
export function shortOf(text) {
  const s = flat(text).replace(/[。；;，,、：:\s]+$/, '');
  if (Array.from(s).length <= SHORT) return s;
  for (const re of [/[：:（(；;。]/, /[，,]/]) {
    const i = s.search(re);
    if (i >= 2 && i <= SHORT) return s.slice(0, i).trim();
  }
  return cut(s, SHORT);
}
export const nameOf = (x) => x.name || shortOf(x.text);
// 国师说它正在怎么做；只是把名目换个说法重念一遍的（正在写开场白）不算
export const doingOf = (x) => { const s = flat(x.doing); return !s || [x.as, nameOf(x), x.text].some((w) => w && key(s).replace(/^(?:正在|在)/, '') === key(w)) ? '' : s; };

// ---------- 话里的清单 ----------
const NUM = /^\s{0,3}(?:\d{1,2}\s*[.．、)）](?!\d)|[（(]\s*(?:\d{1,2}|[一二三四五六七八九十]{1,3})\s*[）)]|[一二三四五六七八九十]{1,3}、|第[一二三四五六七八九十\d]{1,3}[件条步][：:，,、]|[①-⑳])\s*(\S.*)$/;
const DOT = /^\s{0,3}[-*•]\s+(\S.*)$/;
const INLINE = /(^|[\s；;。！!，,：:])(\d{1,2})\s*[.．、)）](?!\d)\s*/g;
const tidy = (s) => flat(s.replace(/^\[[ xX]?\]\s*/, '')).replace(/[；;]+$/, '');

// 一句话里写着两件以上、分了条的，读成几件（每件的全文）；不是清单就回空。编了号的先认，再认短横；一行里写成「1.……2.……」的也认
export function readList(text) {
  const lines = String(text || '').split(/\r?\n/);
  const fits = (items) => items.length > 1 && items.length <= LIMIT && items.every(Boolean);
  for (const re of [NUM, DOT]) {
    const items = [];
    let open = false;
    for (const line of lines) {
      const m = line.match(re);
      if (m) { items.push(tidy(m[1])); open = true; }
      else if (open && /^(?:\s{2,}|\t)\S/.test(line)) items[items.length - 1] += '，' + flat(line);   // 缩进着的，接在上一件后头
      else if (line.trim()) open = false;
    }
    if (fits(items)) return items;
  }
  const marks = [...String(text || '').matchAll(INLINE)];
  if (marks.length > 1 && marks.every((m, i) => Number(m[2]) === i + 1)) {
    const items = marks.map((m, i) => tidy(text.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : text.length)));
    if (fits(items)) return items;
  }
  return [];
}
// 粘进单子里的几行：一行一件，行首的号、短横去掉
export const readLines = (text) => String(text || '').split(/\r?\n/).map((l) => tidy((l.match(NUM) || l.match(DOT) || [null, l])[1])).filter(Boolean);

// ---------- 写单子 ----------
// 短名在一张单子上不许重（国师报进度只报它）：撞了就多取几个字，还撞就编上号
function unique(list, x) {
  const used = new Set(list.map((y) => key(nameOf(y))));
  if (!used.has(key(nameOf(x)))) return x;
  const long = cut(flat(x.text), SHORT);
  if (!used.has(key(long))) return { ...x, name: long };
  for (let i = 2; ; i++) { const name = cut(flat(x.text), SHORT - 4) + '（' + i + '）'; if (!used.has(key(name))) return { ...x, name }; }
}
// entries：全文，或 { text, name }。条条都写成「名目：细说」的，单子上只写名目。单子满了的不再收
const HEAD = /^([^：:，,。；;]{2,12})[：:]\s*\S/;
export function add(list, entries, { mine = true, state = 'wait', ...more } = {}) {
  const out = list.slice(), items = entries.map((e) => (typeof e === 'string' ? { text: e.trim() } : { text: String((e && e.text) || '').trim(), name: flat(e && e.name) }));
  const heads = items.length > 1 && items.every((x) => !x.name && HEAD.test(flat(x.text)));
  for (const { text, name } of items) {
    if (!text || out.length >= LIMIT) continue;
    const called = name || (heads ? flat(text).match(HEAD)[1] : '');
    out.push(unique(out, { id: fresh(), text, ...(called ? { name: called } : null), state, mine, ...more }));
  }
  return out;
}
export const patch = (list, id, over) => list.map((x) => (x.id === id ? { ...x, ...over } : x));
export const drop = (list, id) => list.filter((x) => x.id !== id);
// 改了全文：短名跟着重取；写空了就是不要了
export function rewrite(list, id, text) {
  const s = String(text || '').trim(), old = list.find((x) => x.id === id);
  if (!old || s === old.text) return list;
  if (!s) return drop(list, id);
  return list.map((x) => (x.id === id ? unique(drop(list, id), { ...x, text: s, name: undefined, as: undefined }) : x));
}
export function move(list, id, to) {
  const from = list.findIndex((x) => x.id === id), i = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from === i) return list;
  const out = list.slice();
  out.splice(i, 0, out.splice(from, 1)[0]);
  return out;
}

// ---------- 数一数 ----------
export const isOpen = (x) => x.state !== 'done' && !x.gone;
export const openOf = (list) => list.filter(isOpen);
export const liveOf = (list) => list.filter((x) => !x.held);
// 一张单子叫什么：头一件，外带还有几件（话题、改动账上的名目）
export const titleOf = (list) => { const l = openOf(list); return l.length ? nameOf(l[0]) + (l.length > 1 ? '等 ' + l.length + ' 件' : '') : ''; };
// 办着的那一件：国师标了的；它没标，就是头一件没办的
export const nowOf = (list) => list.find((x) => x.state === 'now' && !x.gone) || list.find(isOpen) || null;

// ---------- 开办、搁下、停下 ----------
// 照单办：没办的都算这一回的；held 真则连先前搁下的一并捡起。头一件先标上在办
export function takeUp(list, held = false) {
  const out = list.filter((x) => !x.gone).map((x) => ({ ...x, held: held ? false : !!x.held, off: false, fresh: false }));
  const live = liveOf(out);
  if (live.some((x) => x.state === 'now')) return out;
  const first = live.find(isOpen);
  return first ? patch(out, first.id, { state: 'now' }) : out;
}
// 这一回说的是别的事：没办完的搁到一边，办讫的不再占地方
export const setAside = (list) => openOf(list).map((x) => ({ ...x, state: 'wait', doing: '', held: true, off: false, fresh: false }));
// 从头再办：办讫的也重来（做好的草稿扔掉了）；落过笔的不必
export const again = (list) => list.filter((x) => !x.gone).map((x) => ({ ...x, state: x.sure && x.state === 'done' ? 'done' : 'wait', doing: '', fresh: false }));
// 落了笔：办讫的几件坐实了
export const sure = (list) => list.map((x) => (x.state === 'done' ? { ...x, sure: true } : x));
// 折子还没落、话头先搁下的：里头办讫了哪几件记着；再翻出来，那几件照旧算办讫
export const doneOf = (list) => list.filter((x) => x.state === 'done' && !x.sure).map((x) => x.text);
export const redo = (list, texts) => list.map((x) => (texts.includes(x.text) ? { ...x, state: 'done' } : x));
// 停了：在办的退回待办，划去的真去掉
export const halt = (list) => list.filter((x) => !x.gone).map((x) => ({ ...x, state: x.state === 'now' ? 'wait' : x.state, doing: '', fresh: false }));

// ---------- 照国师报的走 ----------
const grams = (s) => { const out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };
function alike(a, b) {
  if (!a || !b) return 0;
  if (Math.min(a.length, b.length) > 3 && (a.includes(b) || b.includes(a))) return .9;
  const x = grams(a), y = grams(b);
  let n = 0;
  for (const g of x) if (y.has(g)) n++;
  return x.size + y.size ? 2 * n / (x.size + y.size) : 0;
}
const ALIKE = .4;
const STATE = { completed: 'done', in_progress: 'now', pending: 'wait' };
const wordings = (x) => [x.as, nameOf(x), x.text].filter(Boolean).map(key);

// todos：国师这一回报的整张表。回 { list, began, done }：这一报里新开办的、新办讫的几件
export function follow(list, todos) {
  const rows = (Array.isArray(todos) ? todos : []).filter((t) => t && flat(t.content)).slice(0, LIMIT);
  if (!rows.length) return { list, began: [], done: [] };
  const hit = new Map(), free = new Set(rows.keys());      // 哪一件对上哪一条
  const take = (x, i) => { hit.set(x, i); free.delete(i); };
  // 一字不差的先认（搁着的也认：国师自己捡了起来）
  for (const x of list) for (const i of free) if (wordings(x).includes(key(rows[i].content))) { take(x, i); break; }
  // 改了说法的：最像的先对。办讫的只对它也报作办讫的——「补两位文臣」办完了，「补两位武将」是另一件
  const left = () => list.filter((x) => !hit.has(x) && !x.held && !x.gone);
  const pairs = left().flatMap((x) => [...free].filter((i) => x.state !== 'done' || rows[i].status === 'completed')
    .map((i) => ({ x, i, p: Math.max(...wordings(x).map((w) => alike(w, key(rows[i].content)))) })));
  for (const { x, i, p } of pairs.sort((a, b) => b.p - a.p)) if (p >= ALIKE && !hit.has(x) && free.has(i)) take(x, i);
  // 两边剩的一样多：照先后一一对上（刚添的那几件它还没看到，不算）
  const rest = left().filter((x) => !x.fresh && x.state !== 'done'), spare = [...free];
  if (rest.length === spare.length) rest.forEach((x, k) => take(x, spare[k]));

  const at = new Map([...hit].map(([x, i]) => [i, x]));
  const began = [], done = [];
  const out = rows.map((r, i) => {
    const old = at.get(i), state = STATE[r.status] || 'wait', content = flat(r.content);
    const x = old
      ? { ...old, state, ...(old.sure && state !== 'done' ? { sure: false } : null), as: content, doing: flat(r.activeForm), held: false, fresh: false, off: false, ...(old.mine || key(nameOf(old)) === key(content) ? null : { text: content, name: undefined }) }
      : { id: fresh(), text: content, state, mine: false, as: content, doing: flat(r.activeForm) };
    if (state !== (old && old.state)) { if (state === 'done') done.push(x); else if (state === 'now') began.push(x); }
    return x;
  });
  // 它没报的：办讫的、你写下的留着（还插在原来的先后里）；它自己列过又不要了的，去掉；划去的，它也去掉了，正好
  list.forEach((x, n) => {
    if (hit.has(x) || x.gone || (!x.held && !x.mine && x.state !== 'done')) return;
    const keep = x.held || x.fresh || x.state === 'done' ? x : { ...x, state: 'wait', doing: '', off: true };
    let i = -1;
    for (let k = n - 1; k >= 0 && i < 0; k--) i = out.findIndex((y) => y.id === list[k].id);
    out.splice(x.held && i < 0 ? out.length : i + 1, 0, keep);
  });
  return { list: out, began, done };
}

// ---------- 交给国师 ----------
// 种进内核任务表的几条：没办完就收尾会被它拦下。种进去的它自己看不见，写法还得随话交代（orderNote）
export const seedsOf = (list) => { const live = liveOf(list).filter((x) => !x.gone); return live.some(isOpen) ? live.map((x) => ({ content: nameOf(x), status: x.state === 'done' ? 'completed' : x.state === 'now' ? 'in_progress' : 'pending' })) : []; };
export function orderText(list) {
  const live = liveOf(list), open = openOf(live), done = live.filter((x) => x.state === 'done');
  return [done.length ? '接着办差事单上余下的 ' + open.length + ' 件：' : '照差事单逐件办：', ...open.map((x, i) => (i + 1) + '. ' + (flat(x.text).startsWith(nameOf(x).replace(/…$/, '')) ? '' : '【' + nameOf(x) + '】') + x.text),
    ...(done.length ? ['已经办讫、不必重做的：' + done.map(nameOf).join('、') + '。'] : [])].join('\n');
}
export const orderNote = (list) => '（差事单已列在任务表上，一件一条，条目就写：' + openOf(liveOf(list)).map((x) => '「' + nameOf(x) + '」').join('') +
  '。动手办哪一件，先用 todoWrite 把它标 in_progress，办完立即标 completed，再办下一件；条目照原样写，别改写、合并、拆开。全部办完再 finish。）';

// ---------- 存、取 ----------
// 只存没办完的单子（办讫的几件一并留着，看得出办到哪了）；都办完了就没什么可存
export const pack = (list) => { const l = halt(list); return l.some(isOpen) ? l.map((x) => ({ t: x.text, ...(x.name ? { n: x.name } : null), ...(x.state === 'done' ? { d: x.sure ? 2 : 1 } : null), ...(x.mine ? { m: 1 } : null) })) : null; };
export const unpack = (raw) => (Array.isArray(raw) ? raw : []).filter((r) => r && flat(r.t)).slice(0, LIMIT)
  .map((r) => ({ id: fresh(), text: String(r.t), ...(r.n ? { name: String(r.n) } : null), state: r.d ? 'done' : 'wait', ...(r.d === 2 ? { sure: true } : null), mine: !!r.m }));
