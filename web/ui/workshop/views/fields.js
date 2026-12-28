// 剧本工坊 · 落笔处：一项一格。按值的形给编辑器（文、数、是否、有定数的、从名录里选的、成串的字）；
// 套着的一层、成列的条目另起一块，摆法在 blocks.js。占半栏还是整行、先后次序照 model/layout.js。
// 一切改动都走工作本（doc.set / insert / remove / move），每笔带一句人话，可撤销。
// ctx：{ doc, top（顶层键）, context（词典语境）, notice(text), yi（国师还没落的几处，朱笔写在各格底下：agent/onpage.js；没有是 null） }
import { h, replaceChildren as put } from '../../core/dom.js';
import { format, parse } from '../model/path.js';
import { labelAt, pathLabel, shapeOf, BIG_MAP_KEYS } from '../model/catalog.js';
import { valueName, choicesAt } from '../model/naming.js';
import { fieldHelp, rangeText, outOfRange } from '../model/help.js';
import { linkOf, linkAt, rosterOf, searchRoster, pickOps, LINK_NOUN, ROSTER_TOP } from '../model/links.js';
import { proseAsks, portraitAsks } from '../model/asks.js';
import { isPicture, isPictureField, isPortrait } from '../model/pictures.js';
import { arrange, spanOf, isLong, listForm, wideOf } from '../model/layout.js';
import { sampleAt, wordsAt, kindAt } from '../model/samples.js';
import { inWords } from '../model/digest.js';
import { blockBody, bigValue, rawEditor, addItem } from './blocks.js';
import { choiceEditor, boolEditor, manyEditor, ROW } from './choice.js';
import { roster } from './roster.js';
import { colorOf } from './face.js';
import { colorEditor } from './palette.js';
import { picture, pictureEditor, ownerOf } from './picture.js';
import * as schema from '../../adapter/workshop-schema.js';

let seq = 0;
export const originId = () => 'f' + (++seq).toString(36);

export const BIG_CHARS = 60000;        // 顶层一整块超过这么多字的，成列的条目各开一目（chapter.js）；没法逐项摆的，给摘要与原文

export const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
export const sizeOf = (v) => { try { return JSON.stringify(v).length; } catch (_err) { return Infinity; } };
export const wan = (n) => (Math.abs(n) >= 1e8 ? (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '亿' : (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万');
const deepCopy = (v) => (v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)));

// 没法逐项摆的：键成百上千的一层（多半是对照表）、成列的坐标一类又太长的。条目再多都摆得下——点开哪一条才铺哪一条，一回只列一批
const tooBig = (v) => (Array.isArray(v) ? listForm(v) === 'raw' && sizeOf(v) > BIG_CHARS : isPlain(v) && Object.keys(v).length > BIG_MAP_KEYS);

// 展开了哪几条（套着的条目、套着的一层）：记在本回开卷的 ui.open 里，改一笔重绘以后照旧开着
export const opened = (ctx) => (ctx.ui && ctx.ui.open instanceof Set ? ctx.ui.open : null);

// 一笔的名：「改人物「朱由检」 · 表字」「去一项：人物「朱由检」 · 特质」
export function say(ctx, segs, verb = '') {
  const did = verb.length > 1 ? verb + '：' : verb;
  try { return did + pathLabel(ctx.doc.scenario, segs); } catch (_err) { return did + format(segs); }
}

// 一个字段说人话：做什么用、能填什么（model/help.js）。人物一类照内核的人物字段规格
export const helpOf = (segs) => fieldHelp(segs, { kernel: schema.characterFields() });

// 这一项占半栏、整行还是自成一块
function spanFor(segs, key, value) {
  if (tooBig(value) || isPictureField(key, value)) return 'wide';
  const linked = !!linkOf(segs);
  if (typeof value === 'string' && !linked && helpOf(segs).options) return 'cell';
  return spanOf(key, value, { linked, optionsOf: (k) => choicesAt(segs.concat(0, k)) });
}

// 几项铺成一片：窄处一栏、宽处两栏，短的并排、长的整行、套着的在后。
// labelOf、noteOf：名目与说明另给（顶层的「要目」）；noted：说明都摆出来（不然半栏的只在指着、点进去时于页脚说）。
// 国师要添的几项（ctx.yi）也各占一格，只有朱字；read：整条都是要添的，只摆出来看，不给改
export function fieldGrid(ctx, segs, obj, { keys = null, labelOf = null, noteOf = null, noted = false, read = false } = {}) {
  const all = ctx.yi ? ctx.yi.full(segs, obj) : obj;
  const items = arrange((keys || Object.keys(all)).filter((k) => k in all).map((key) => ({ key, span: spanFor(segs.concat(key), key, all[key]) })));
  return h('div.ws-grid' + (noted ? '.noted' : ''), items.map(({ key, span }) => {
    const at = segs.concat(key), label = labelOf ? labelOf(key) : '';
    if (read || !(key in obj)) return freshRow(ctx, at, key, { span, label }, read ? h('p.ws-read', isPicture(all[key]) ? picture(all[key], { name: ownerOf({ item: obj }, ['item', key]) }) : inWords(ctx.doc.scenario, at, all[key])) : ctx.yi.line(ctx.yi.at(at)));
    return fieldRow(ctx, at, key, obj[key], { span, label, note: noteOf ? noteOf(key) : undefined });
  }));
}

const nameParts = (lab, key) => { const named = !!lab && lab !== String(key); return [named ? lab : String(key), named ? h('code', { title: String(key).length > 14 ? String(key) : null }, String(key)) : null]; };
// 稿上还没有的一项：名目照旧，字是朱的
function freshRow(ctx, segs, key, { span, label }, words) {
  return h('div.ws-f.xin.' + (span === 'block' ? 'wide' : span), { dataset: { path: format(segs) } }, h('label', nameParts(label || labelAt(ctx.doc.scenario, segs, ctx.context), key)), h('div.ws-v', words));
}

// 一项。半栏、整行的：左名目（英文原键只在开了「原键」时显出），右落笔处，下面一行说明，右边缘一个删去的叉；
// 自成一块的：题在上（可折起），内容在下。note：给了就用它（'' 即不要说明）；不给照字段查
export function fieldRow(ctx, segs, key, value, { removable = true, label = '', note, span = spanFor(segs, key, value) } = {}) {
  const help = helpOf(segs);
  const text = note === undefined ? help.note : note || '';
  const inner = Object.assign({}, ctx, { depth: (ctx.depth || 0) + 1 });
  const name = nameParts(label || labelAt(ctx.doc.scenario, segs, ctx.context), key);
  const drop = removable ? h('button.ws-x', { type: 'button', title: '删去这一项（可撤销）', onclick: () => ctx.doc.remove(segs, say(ctx, segs, '删')) }, '×') : null;
  if (span === 'block') return blockBody(inner, segs, value, key, { name, note: text, drop });
  const yi = ctx.yi && ctx.yi.at(segs);
  const row = h('div.ws-f.' + span, { dataset: { path: format(segs) } },
    h('label' + (text ? '.told' : ''), { onclick: () => { const t = row.querySelector('.ws-v [data-fk]') || row.querySelector('.ws-v input, .ws-v textarea, .ws-v button'); if (t) t.focus(); } }, name),
    h('div.ws-v', valueEditor(inner, segs, value, key, help, { roomy: true }), yi ? ctx.yi.line(yi) : null, text ? h('small.ws-fnote', text) : null, ctx.say && typeof (value ?? '') === 'string' ? askTag(ctx, segs) : null),
    drop);
  return yi ? ctx.yi.strike(row, yi) : row;
}

// 成段的文字、立绘：右下角一枚小签请国师——空着「请国师拟」「请国师画」（总显着）；有了「润色 · 续写」「请国师重画」（指着这一行、在这一格里写时才显）。
// 点了话就呈，圈定这一格；改动照常成折子，看过再落。写着字、换着图，签跟着换（data-live：外壳在每笔之后叫一声 repaint）
function askTag(ctx, segs) {
  const asks = () => { const v = ctx.doc.get(segs); return isPortrait(segs) ? portraitAsks(ctx.doc.scenario, segs, v).slice(0, 1) : proseAsks(ctx.doc.scenario, segs, v); };   // 立绘别的几样在它的单子里
  if (!asks().length) return null;
  const el = h('span.ws-gs', { dataset: { live: '' } });
  let had = '';
  el.repaint = () => {
    const now = asks(), ids = now.map((a) => a.id).join(' ');
    if (ids === had) return;
    had = ids;
    el.classList.toggle('blank', ids === 'draft');
    put(el, h('i.shi'), now.map(({ id, label, text }) => h('button', { type: 'button', title: text, onclick: () => { const a = asks().find((x) => x.id === id); if (a) ctx.say(a.text, { send: true, pin: a.pin }); } }, label)));
  };
  el.repaint();
  return el;
}

// roomy：这一格宽敞（一项占半栏、整行的），短的几样都写出来圈
function valueEditor(ctx, segs, value, key, help = helpOf(segs), { roomy = false } = {}) {
  if (isPictureField(key, value)) return pictureEditor(ctx, segs);
  const shape = shapeOf(value);
  const lk = shape === 'text' || shape === 'none' ? linkOf(segs) : null;
  if (lk && !lk.multi) return linkEditor(ctx, segs, value, key, lk);
  if (help.options && (shape === 'text' || shape === 'none')) return choiceEditor(ctx, segs, value, key, help, { roomy });
  if (shape === 'text') return textEditor(ctx, segs, value, key, help);
  if (shape === 'number') return numberEditor(ctx, segs, value, ownRange(ctx, segs, help));
  if (shape === 'bool') return boolEditor(ctx, segs, value);
  if (shape === 'none') return noneEditor(ctx, segs, key, help);
  if (tooBig(value)) return bigValue(ctx, segs, value);
  if (shape === 'list') return value.length || linkOf(segs) ? chipsEditor(ctx, segs, value, key) : emptyList(ctx, segs, key);
  if (shape === 'map') return Object.keys(value).length || (ctx.yi && ctx.yi.full(segs, value) !== value) ? inlineMap(ctx, segs, value) : h('span.ws-ro', '还空着');
  return h('span.ws-ro', String(value));
}

// ---------- 文 ----------
function autoRows(text) {
  let n = 0;
  for (const l of text.split('\n')) n += Math.max(1, Math.ceil(wideOf(l) / 44));
  return Math.min(14, n);
}

const FITS = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('field-sizing', 'content');

export function grow(ta) {
  if (FITS) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.5) + 'px';
}

// 空着的格里写什么：说明里举了例的（如「子直」「玄德」）拿例子作样，不然只说未填
const hintIn = (note) => { const m = /[，,；;：:（(]?\s*(如\s*[「"“『].+?)[）)]?$/.exec(note || ''); return m && wideOf(m[1]) <= 16 ? m[1] : '未填'; };

// 不过这么长的是一句半句：回车不换行。窄窗里最窄的一格一行只写得下十个字，比这长的折得了行，不叫后半句藏在格外
const SHORT = 22, NARROW = 10;
// read：写的字记成什么（空着的一格看不出该写数还是写字的，noneEditor）
export function textEditor(ctx, segs, was, key, help = null, read = (s) => s, onkey = null) {
  const origin = originId();
  const label = say(ctx, segs, was == null ? '填' : '改');
  const path = format(segs);
  const value = was == null ? '' : was;
  const commit = (v) => ctx.doc.set(segs, v === '' ? (was == null ? null : '') : read(v), label, { coalesce: path, origin });
  if (key === 'color' || /^#[0-9a-f]{6}$/i.test(value)) return colorEditor(ctx, segs, value);
  const placeholder = hintIn(help && help.note);
  if (!isLong(key, value) && wideOf(value) <= SHORT) {
    // 写的是代号、编号的：平时只见它的中文名，点进去写时才露出原写的（开了「原键」的一直跟在名后）。写的是这一条自己编号的照写：拿自己的名顶它，反倒看不出是编号
    const own = (t) => segs.some((_, i) => ctx.doc.get(segs.slice(0, i))?.id === t);
    const named = (t) => (own(t) ? '' : valueName(ctx.doc.scenario, segs, t));
    const tag = named(value) ? h('b.ws-named', { onclick: () => input.focus() }) : null;
    const show = () => { if (!tag) return; const t = named(input.value); tag.textContent = t; input.classList.toggle('code', !!t); };
    const box = (folds, v) => h(folds ? 'textarea.ws-in.one' : 'input.ws-in', { value: v, rows: folds ? 1 : null, placeholder, spellcheck: 'false', dataset: { fk: path },
      oninput: (e) => { commit(input.value); show(); if (!folds) longer(e); }, oncompositionend: folds ? null : longer,
      onkeydown: (e) => { if (folds && e.key === 'Enter' && !e.shiftKey && !e.isComposing) e.preventDefault(); onkey?.(e); } });
    // 写着写着一行写不下了：换成能折行的一格，光标还在原处。正拼着字的等拼完
    const longer = (e) => {
      if (tag || e.isComposing || wideOf(input.value) <= NARROW) return;
      const old = input, a = old.selectionStart, b = old.selectionEnd, held = document.activeElement === old;
      input = box(true, old.value);
      old.replaceWith(input);
      if (held) { input.focus({ preventScroll: true }); input.setSelectionRange(a, b); }
    };
    let input = box(!tag && wideOf(value) > NARROW, value);
    show();
    return tag ? h('span.ws-inline', tag, input) : input;
  }
  const ta = h('textarea.ws-in' + (value.length > 360 ? '.long' : ''), { value, rows: autoRows(value), placeholder, spellcheck: 'false', dataset: { fk: path }, oninput: () => { commit(ta.value); if (!ta.classList.contains('long')) grow(ta); } });
  return ta;
}

// ---------- 关联：从名录里选 ----------
// 名录跟着工作本的版次缓存：改一笔重排一次，不每个字段各排一遍
const rosterMemo = new WeakMap();
function rosterFor(doc, kind) {
  let m = rosterMemo.get(doc);
  if (!m || m.rev !== doc.revision) { m = { rev: doc.revision, kinds: new Map() }; rosterMemo.set(doc, m); }
  if (!m.kinds.has(kind)) m.kinds.set(kind, rosterOf(doc.scenario, kind));
  return m.kinds.get(kind);
}

// 引用别的表的一格（所属势力、首领、任职者、统帅、关系两头……）：点开从名录里挑（roster.js），按名、编号、头衔都寻得到；
// 落笔写名，照运行时的规矩一并写编号（model/links.js）。名录里没有的也能照写——师承、父母多是史上的人；
// 运行时凭它找人的几处，认不出就在下面标「未匹配」
function linkEditor(ctx, segs, value, key, lk) {
  const doc = ctx.doc;
  const path = format(segs);
  const noun = LINK_NOUN[lk.kind];
  const list = rosterFor(doc, lk.kind);
  const { res, word } = linkAt(doc.scenario, segs, list);
  const cur = value == null ? '' : String(value);
  const off = !!word && res.status !== 'ok';
  const put = (entry, verb) => {
    s.close(true);                                       // 重绘以后焦点回到这一格
    const ops = pickOps(segs, lk, doc.get(segs.slice(0, -1)), entry);
    doc.transact(say(ctx, segs, verb), (tx) => { for (const o of ops) tx.set(o.segs, o.value); });
  };
  const face = h('button.ws-in.ws-link' + (off ? '.warn' : ''), { type: 'button', title: '从' + noun + '名录里选', dataset: { fk: path }, 'aria-haspopup': 'listbox' },
    cur ? h('span', res.status === 'ok' && cur === res.entry.id ? res.entry.name : cur) : h('span.ws-ph', '未选'),   // 写的是编号的，摆它的名
    res.status === 'ok' && res.entry.sub ? h('small', res.entry.sub) : null);
  const s = roster(face, {
    hint: () => '寻' + noun + '：名、编号、头衔', none: () => (list.length ? '名录里没有合的' : noun + '名录还是空的'),
    find: (q) => searchRoster(list, q), row: rosterRow(ctx, lk.kind), start: () => (res.status === 'ok' ? list.indexOf(res.entry) : 0),
    pick: (r) => put(r, '选'), write: (t) => put({ name: t, id: '' }, '填'), known: (t) => list.some((r) => r.name === t),
    clear: cur ? () => put(null, '清空') : null
  });
  if (!word) return s.el;
  return h('span.ws-lkw', s.el, h('small.ws-hint' + (off ? '.bad' : ''), word,
    res.renamed ? h('button.ws-pb.bare', { type: 'button', title: '名照编号改；要换人就点上面重选，名与编号一并换', onclick: () => put(res.entry, '照编号改') }, '名改作「' + res.entry.name + '」') : null));
}

// 名录单里的一条：前头一点是所属那一方的色，名，已故的注一声，头衔与所属
export const rosterRow = (ctx, kind) => (r) => {
  const sc = ctx.doc.scenario, top = ROSTER_TOP[kind];
  return [h('i.ws-dot', { '--c': colorOf(top, (sc[top] || [])[r.index], sc) || null }), h('b', r.name), r.dead ? h('em', '已故') : null, r.sub ? h('small', r.sub) : null,
    ctx.ui && ctx.ui.keys && r.id ? h('code', r.id) : null];
};

// ---------- 数 ----------
// 分高低的（0–100 的分数、-100–100 的亲疏、0–1 的成数，变量自己写了上下限的）旁边给一道尺：拖着改，也一眼看出高低；
// 年岁、月份、品级也有上下限，却不是高低，不给。Tab 只停在数上
const SCALE = new Set([1, 10, 100]);
export function numberEditor(ctx, segs, value, help = null) {
  const origin = originId();
  const blank = value == null;   // 原本空着的：删空了还是空着
  const label = say(ctx, segs, blank ? '填' : '改');
  const path = format(segs);
  const range = help ? rangeText(help) : '';
  const ruled = !!help && help.min != null && (help.own || SCALE.has(help.max));
  const step = ruled && help.max - help.min <= 2 ? 0.01 : 1;
  const hint = h('small.ws-hint');
  const commit = (n) => { ctx.doc.set(segs, n, label, { coalesce: path, origin }); show(n); };
  const show = (n) => {
    const out = !!help && n != null && outOfRange(help, n);
    hint.textContent = out ? '超出 ' + range : [ruled ? '' : range, Number.isFinite(n) && Math.abs(n) >= 1e4 ? '约 ' + wan(n) : ''].filter(Boolean).join(' · ');
    hint.classList.toggle('bad', out);
    input.classList.toggle('warn', out);
    if (ruler) { ruler.classList.toggle('none', n == null); ruler.value = String(n == null ? help.min : n); ruler.style.setProperty('--at', String(n == null ? 0 : Math.max(0, Math.min(1, (n - help.min) / (help.max - help.min))))); }
  };
  const input = h('input.ws-in.num', { value: blank ? '' : String(value), placeholder: blank ? '未填' : null, inputmode: 'decimal', spellcheck: 'false', dataset: { fk: path },
    oninput: () => {
      const t = input.value.trim(), empty = blank && t === '';
      const n = empty ? null : Number(t);
      const ok = empty || (t !== '' && Number.isFinite(n));
      input.classList.toggle('bad', !ok);
      if (ok) commit(n);
    },
    onblur: () => { const cur = ctx.doc.get(segs); if (input.classList.contains('bad')) { input.value = cur == null ? '' : String(cur); input.classList.remove('bad'); } } });
  const ruler = ruled ? h('input.ws-ruler' + (help.min < 0 ? '.mid' : ''), { type: 'range', min: help.min, max: help.max, step, tabindex: '-1', 'aria-label': range,
    oninput: () => { const n = Number(ruler.value); input.value = String(n); input.classList.remove('bad'); commit(n); } }) : null;
  show(value);
  return h('span.ws-numv' + (ruled ? '.ruled' : ''), input, ruler, hint);
}

// 变量自己写着最小、最大的，它的当前值照那两个数
function ownRange(ctx, segs, help) {
  if (help.min != null || segs[segs.length - 1] !== 'value') return help;
  const it = ctx.doc.get(segs.slice(0, -1));
  return isPlain(it) && Number.isFinite(it.min) && Number.isFinite(it.max) && it.max > it.min ? Object.assign({}, help, { min: it.min, max: it.max, own: true }) : help;
}

// 空着（null）的一格，直接写：别处同一位置写的是数，给数的格；是字，给字的格；处处空着看不出来的，写了什么算什么（整是数目的记成数）。
// 删空了还是空着
function noneEditor(ctx, segs, key, help) {
  const kind = help.min != null || help.max != null ? 'number' : kindAt(ctx.doc.scenario, segs);
  if (kind === 'number') return numberEditor(ctx, segs, null, ownRange(ctx, segs, help));
  return textEditor(ctx, segs, null, key, help, kind ? (s) => s : (s) => (String(Number(s)) === s ? Number(s) : s));
}

// 空着的单子：别处同一位置写的是短的字，直接给一格添；是一句句话、一条条目，给一枚钮；看不出来的两样都给
function emptyList(ctx, segs, key) {
  const like = sampleAt(ctx.doc.scenario, segs);
  if (typeof like === 'number' || (typeof like === 'string' && listForm([like]) === 'chips')) return chipsEditor(ctx, segs, [], key);
  const line = () => { ctx.focus?.(format(segs.concat(0))); opened(ctx)?.add(format(segs)); ctx.doc.insert(segs, 0, '', say(ctx, segs, '添')); };
  const item = () => { opened(ctx)?.add(format(segs)); addItem(ctx, segs); };
  const btn = (label, onclick) => h('button.ws-pb.bare', { type: 'button', onclick }, label);
  return h('span.ws-pbs', like === undefined ? [btn('＋ 一行字', line), btn('＋ 一条目', item)]   // 两枚钮并着，自己就说明空着
    : [h('span.ws-ro', '还没有'), btn('＋ 添一条', typeof like === 'string' ? line : item)]);
}

// 几样短的并在一行：钱 55000 粮 8000 布帛 8000
function inlineMap(ctx, segs, map) {
  return h('span.ws-inl', Object.keys(ctx.yi ? ctx.yi.full(segs, map) : map).map((k) => {
    const at = segs.concat(k), yi = ctx.yi && ctx.yi.at(at);
    const lab = labelAt(ctx.doc.scenario, at, ctx.context) || k;
    const el = h('span.ws-mini', { dataset: { path: format(at) } }, h('i', lab), k in map ? valueEditor(ctx, at, map[k], k) : null, yi ? ctx.yi.line(yi, { inline: true }) : null);
    return yi ? ctx.yi.strike(el, yi) : el;
  }));
}

// ---------- 成串的字 ----------
// 一个词一个词写着：点着改它，叉去掉，末尾回车或顿号添。末尾那一格写着、点着就列得出候选：牵涉的人与势力给名录，
// 别的给别处用过的词（写的是名、落笔是代号）。有定数的不必写，全列着圈
let more = '';   // 刚从候选里挑了一样的那一串：重画以后单子接着开，好再挑下一样
export const adding = (segs) => more === format(segs) + '#chip';
export function chipsEditor(ctx, segs, list, key) {
  const sc = ctx.doc.scenario, fk = format(segs) + '#chip';
  const numeric = list.length > 0 && list.every((v) => typeof v === 'number');
  const lk = linkOf(segs);
  const known = lk ? null : choicesAt(segs);
  if (known && known.length <= ROW) return manyEditor(ctx, segs, known);
  const nameOf = (v) => valueName(sc, segs, v) || String(v);
  const has = (v) => list.includes(v);
  const keys = !!(ctx.ui && ctx.ui.keys);
  // 列得出的词：[[值, 名, 别处用过几回]…]。用到才翻
  let words = null;
  const vocab = () => words || (words = known ? known.map(([v, name]) => [v, name, 0]) : lk ? [] : wordsAt(sc, segs).map((w) => [w.word, nameOf(w.word), w.n]));
  // 写的是名、落笔是代号：原样写着的词先认，再认名
  const codeOf = (s) => { const hit = vocab().find(([v]) => v === s) || vocab().find(([, name]) => name === s); return hit ? hit[0] : s; };
  const read = (s) => (numeric && Number.isFinite(Number(s)) ? Number(s) : codeOf(s));
  // 候选：各还 [写进去的词, 这一行摆什么]
  const cands = lk ? (q) => searchRoster(rosterFor(ctx.doc, lk.kind).filter((r) => !has(r.name)), q).map((r) => [r.name, () => rosterRow(ctx, lk.kind)(r)])
    : (q) => vocab().filter(([v, name]) => !has(v) && (name.includes(q) || v.includes(q))).map(([v, name, n]) => [v, () => [h('b', name), keys && v !== name ? h('code', v) : null, n > 1 ? h('small.n', n + ' 处') : null]]);
  // 给一格配上候选的单子：有合的才开，没有合的收着，照写就是
  const offer = (box, pick) => {
    if (numeric) return null;
    const s = roster(box, { box, find: cands, row: (c) => c[1](), pick: (c) => pick(c[0]) });
    const show = () => { if (!cands(box.value.trim()).length) s.close(); else if (s.shown()) s.paint(); else s.open(); };
    box.addEventListener('click', show);
    box.addEventListener('input', show);
    return s;
  };
  const chips = list.map((v, i) => {
    const shown = nameOf(v);
    const face = h('span', { title: keys && shown !== String(v) ? String(v) : '点一下改它', onclick: () => edit() }, shown);
    const chip = h('span.ws-chip', face, h('button', { type: 'button', title: '去掉', onclick: () => ctx.doc.remove(segs.concat(i), say(ctx, segs, '去一项')) }, '×'));
    const edit = () => {
      const box = h('input.ws-chip-in', { value: shown, spellcheck: 'false' });
      let done = false;
      const end = (write, t = box.value.trim()) => {
        if (done) return;
        done = true;
        if (write && t !== shown) { if (t) ctx.doc.set(segs.concat(i), read(t), say(ctx, segs, '改')); else ctx.doc.remove(segs.concat(i), say(ctx, segs, '去一项')); }
        if (at.isConnected) at.replaceWith(face);
      };
      const s = offer(box, (word) => end(true, word)), at = s ? s.el : box;
      box.addEventListener('keydown', (e) => {
        if (e.isComposing || (s && s.onkey(e))) return;
        if (e.key === 'Enter') { e.preventDefault(); end(true); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); }
      });
      box.addEventListener('blur', () => end(true));
      face.replaceWith(at);
      box.focus();
      box.select();
    };
    return chip;
  });
  const put = (parts) => {
    const n = (ctx.doc.get(segs) || []).length;
    ctx.doc.transact(say(ctx, segs, '添'), (tx) => { parts.forEach((s, j) => tx.insert(segs, n + j, read(s))); });
  };
  const add = h('input.ws-chip-in', { placeholder: lk ? '添' + LINK_NOUN[lk.kind] + '…' : '添一项…', spellcheck: 'false', dataset: { fk } });
  const s = offer(add, (word) => { more = fk; ctx.focus?.(fk); put([word]); });
  add.addEventListener('keydown', (e) => {
    if (e.isComposing || (s && s.onkey(e))) return;
    if (e.key === 'Backspace' && !e.repeat && !add.value && list.length) { e.preventDefault(); ctx.focus?.(fk); ctx.doc.remove(segs.concat(list.length - 1), say(ctx, segs, '去一项')); return; }   // 空格里退格：去掉末一个（按住不放的不算，免得连着去）
    if (e.key !== 'Enter' && e.key !== '、' && e.key !== ',') return;
    e.preventDefault();
    const parts = add.value.split(/[、,，\n]/).map((t) => t.trim()).filter(Boolean);
    if (parts.length) put(parts);
  });
  if (more === fk) { more = ''; if (s && cands('').length) queueMicrotask(() => { if (add.isConnected) s.open(); }); }
  return h('div.ws-chips', chips, s ? s.el : add);
}

export { parse, format, rawEditor, listForm, deepCopy as clone };
