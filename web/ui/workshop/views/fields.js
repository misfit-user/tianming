// 剧本工坊 · 落笔处：一项一格。按值的形给编辑器（文、数、是否、有定数的、从名录里选的、成串的字）；
// 套着的一层、成列的条目另起一块，摆法在 blocks.js。占半栏还是整行、先后次序照 model/layout.js。
// 一切改动都走工作本（doc.set / insert / remove / move），每笔带一句人话，可撤销。
// ctx：{ doc, top（顶层键）, context（词典语境）, changed(segs)（自打开以来改过没有）, notice(text) }
import { h } from '../../core/dom.js';
import { format, parse } from '../model/path.js';
import { labelAt, pathLabel, shapeOf, BIG_MAP_KEYS } from '../model/catalog.js';
import { valueName, choicesAt } from '../model/naming.js';
import { fieldHelp, choiceLabel, rangeText, outOfRange } from '../model/help.js';
import { linkOf, linkAt, rosterOf, searchRoster, pickOps, LINK_NOUN } from '../model/links.js';
import { proseAsks } from '../model/asks.js';
import { arrange, spanOf, isLong, listForm, wideOf } from '../model/layout.js';
import { sampleAt } from '../model/samples.js';
import { blockBody, bigValue, rawEditor, addItem } from './blocks.js';
import * as schema from '../../adapter/workshop-schema.js';

let seq = 0;
export const originId = () => 'f' + (++seq).toString(36);

export const BIG_CHARS = 60000;        // 顶层一整块超过这么多字的，成列的条目各开一目（chapter.js）；没法逐项摆的，给摘要与原文

export const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
export const sizeOf = (v) => { try { return JSON.stringify(v).length; } catch (_err) { return Infinity; } };
const wan = (n) => (Math.abs(n) >= 1e8 ? (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '亿' : (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万');
export const deepCopy = (v) => (v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)));

// 没法逐项摆的：键成百上千的一层（多半是对照表）、成列的坐标一类又太长的。条目再多都摆得下——点开哪一条才铺哪一条，一回只列一批
const tooBig = (v) => (Array.isArray(v) ? listForm(v) === 'raw' && sizeOf(v) > BIG_CHARS : isPlain(v) && Object.keys(v).length > BIG_MAP_KEYS);

// 展开了哪几条（套着的条目、套着的一层）：记在本回开卷的 ui.open 里，改一笔重绘以后照旧开着
export const opened = (ctx) => (ctx.ui && ctx.ui.open instanceof Set ? ctx.ui.open : null);

// 一笔的名：「改 人物「朱由检」 · 表字」
export function say(ctx, segs, verb = '') {
  try { return (verb ? verb + ' ' : '') + pathLabel(ctx.doc.scenario, segs); } catch (_err) { return (verb ? verb + ' ' : '') + format(segs); }
}

// 一个字段说人话：做什么用、能填什么（model/help.js）。人物一类照内核的人物字段规格
export const helpOf = (segs) => fieldHelp(segs, { kernel: schema.characterFields() });

// 这一项占半栏、整行还是自成一块
function spanFor(segs, key, value) {
  if (tooBig(value)) return 'wide';
  const linked = !!linkOf(segs);
  if (typeof value === 'string' && !linked && helpOf(segs).options) return 'cell';
  return spanOf(key, value, { linked, optionsOf: (k) => choicesAt(segs.concat(0, k)) });
}

// 几项铺成一片：窄处一栏、宽处两栏，短的并排、长的整行、套着的在后。
// labelOf、noteOf：名目与说明另给（顶层的「要目」）；noted：说明都摆出来（不然半栏的只在指着、点进去时于页脚说）
export function fieldGrid(ctx, segs, obj, { keys = Object.keys(obj), labelOf = null, noteOf = null, noted = false } = {}) {
  const items = arrange(keys.filter((k) => k in obj).map((key) => ({ key, span: spanFor(segs.concat(key), key, obj[key]) })));
  return h('div.ws-grid' + (noted ? '.noted' : ''), items.map(({ key, span }) =>
    fieldRow(ctx, segs.concat(key), key, obj[key], { span, label: labelOf ? labelOf(key) : '', note: noteOf ? noteOf(key) : undefined })));
}

// 一项。半栏、整行的：左名目（英文原键只在开了「原键」时显出），右落笔处，下面一行说明，右边缘一个删去的叉；
// 自成一块的：题在上（可折起），内容在下。note：给了就用它（'' 即不要说明）；不给照字段查
export function fieldRow(ctx, segs, key, value, { removable = true, label = '', note, span = spanFor(segs, key, value) } = {}) {
  const lab = label || labelAt(ctx.doc.scenario, segs, ctx.context);
  const named = !!lab && lab !== String(key);
  const help = helpOf(segs);
  const text = note === undefined ? help.note : note || '';
  const inner = Object.assign({}, ctx, { depth: (ctx.depth || 0) + 1 });
  const name = [named ? lab : String(key), named ? h('code', { title: String(key).length > 14 ? String(key) : null }, String(key)) : null];
  const drop = removable ? h('button.ws-x', { type: 'button', title: '删去这一项（可撤销）', onclick: () => ctx.doc.remove(segs, say(ctx, segs, '删')) }, '×') : null;
  let row;
  if (span === 'block') row = blockBody(inner, segs, value, key, { name, note: text, drop });
  else {
    const asks = ctx.say ? proseAsks(ctx.doc.scenario, segs, value) : [];
    row = h('div.ws-f.' + span, { dataset: { path: format(segs) } },
      h('label' + (text ? '.told' : ''), { onclick: () => { const t = row.querySelector('.ws-v input, .ws-v textarea, .ws-v select, .ws-v button'); if (t) t.focus(); } }, name),
      h('div.ws-v', valueEditor(inner, segs, value, key, help), text ? h('small.ws-fnote', text) : null, asks.length ? proseTag(ctx, asks) : null),
      drop);
  }
  if (ctx.changed && ctx.changed(segs)) row.classList.add('changed');
  return row;
}

// 成段的文字：右下角一枚小签请国师——空着「请国师拟」（总显着）；有字「润色 · 续写」（指着这一行、在这一格里写时才显）。
// 点了话就呈，圈定这一格；改动照常成折子，看过再落
function proseTag(ctx, asks) {
  const blank = asks[0].id === 'draft';
  return h('span.ws-gs' + (blank ? '.blank' : ''), h('i.shi'),
    asks.map((a) => h('button', { type: 'button', title: a.text, onclick: () => ctx.say(a.text, { send: true, pin: a.pin }) }, a.label)));
}

export function valueEditor(ctx, segs, value, key, help = helpOf(segs)) {
  const shape = shapeOf(value);
  const lk = shape === 'text' || shape === 'none' ? linkOf(segs) : null;
  if (lk && !lk.multi) return linkEditor(ctx, segs, value, key, lk);
  if (help.options && (shape === 'text' || shape === 'none')) return choiceEditor(ctx, segs, value, key, help);
  if (shape === 'text') return textEditor(ctx, segs, value, key, help);
  if (shape === 'number') return numberEditor(ctx, segs, value, ownRange(ctx, segs, help));
  if (shape === 'bool') return boolEditor(ctx, segs, value);
  if (shape === 'none') return noneEditor(ctx, segs, value);
  if (tooBig(value)) return bigValue(ctx, segs, value);
  if (shape === 'list') return value.length || linkOf(segs) ? chipsEditor(ctx, segs, value, key) : emptyList(ctx, segs, key);
  if (shape === 'map') return Object.keys(value).length ? inlineMap(ctx, segs, value) : h('span.ws-ro', '还空着');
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

export function textEditor(ctx, segs, value, key, help = null) {
  const origin = originId();
  const label = say(ctx, segs, '改');
  const path = format(segs);
  const commit = (v) => ctx.doc.set(segs, v, label, { coalesce: path, origin });
  if (key === 'color' || /^#[0-9a-f]{6}$/i.test(value)) {
    const input = h('input.ws-in.color', { value, spellcheck: 'false', dataset: { fk: path }, oninput: () => { commit(input.value); if (/^#[0-9a-f]{6}$/i.test(input.value)) pick.value = input.value; } });
    const pick = h('input.ws-swatch', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value) ? value : '#8a6d3b', oninput: () => { input.value = pick.value; commit(pick.value); } });
    return h('span', pick, input);
  }
  const placeholder = hintIn(help && help.note);
  if (!isLong(key, value) && wideOf(value) <= 22) {
    // 写的是代号、编号的：平时只见它的中文名，点进去写时才露出原写的（开了「原键」的一直跟在名后）
    const named = (t) => valueName(ctx.doc.scenario, segs, t);
    const tag = named(value) ? h('b.ws-named', { onclick: () => input.focus() }) : null;
    const show = () => { if (!tag) return; const t = named(input.value); tag.textContent = t; input.classList.toggle('code', !!t); };
    const input = h('input.ws-in', { value, placeholder, spellcheck: 'false', dataset: { fk: path }, oninput: () => { commit(input.value); show(); } });
    show();
    return tag ? h('span.ws-inline', tag, input) : input;
  }
  const ta = h('textarea.ws-in' + (value.length > 360 ? '.long' : ''), { value, rows: autoRows(value), placeholder, spellcheck: 'false', dataset: { fk: path }, oninput: () => { commit(ta.value); if (!ta.classList.contains('long')) grow(ta); } });
  return ta;
}

// ---------- 有定数的 ----------
const CUSTOM = '\u0001自填';
// 下拉选运行时认得的几种；原卷写的别的值照留（注「原值」，选了别的才换掉）；末一项「自填…」换成文本框
export function choiceEditor(ctx, segs, value, key, help) {
  const label = say(ctx, segs, '改');
  const path = format(segs);
  const cur = value == null ? '' : String(value);
  const listed = help.options.some(([v]) => v === cur);
  const keys = !!(ctx.ui && ctx.ui.keys);
  const sel = h('select.ws-in.ws-sel', { dataset: { fk: path } },
    listed ? null : h('option', { value: cur }, choiceLabel(help, cur, valueName(ctx.doc.scenario, segs, cur))),
    help.options.map(([v, l]) => h('option', { value: v }, keys && v !== l ? l + ' · ' + v : l)),
    h('option', { value: CUSTOM }, '自填…'));
  sel.value = cur;
  sel.addEventListener('change', () => {
    if (sel.value !== CUSTOM) { ctx.doc.set(segs, sel.value, label); return; }
    const ed = textEditor(ctx, segs, listed ? '' : cur, key);
    sel.replaceWith(ed);
    const box = ed.matches('input, textarea') ? ed : ed.querySelector('input, textarea');
    if (box) box.focus();
  });
  return sel;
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

// 引用别的表的一格（所属势力、首领、任职者、统帅、关系两头……）：点开从名录里挑，按名、编号、头衔都寻得到；
// 落笔写名，照运行时的规矩一并写编号（model/links.js）。名录里没有的也能照写——师承、父母多是史上的人；
// 运行时凭它找人的几处，认不出就在下面标「未匹配」
export function linkEditor(ctx, segs, value, key, lk) {
  const doc = ctx.doc;
  const path = format(segs);
  const noun = LINK_NOUN[lk.kind];
  const ownerSegs = segs.slice(0, -1);
  const { roster, res, word } = linkAt(doc.scenario, segs, rosterFor(doc, lk.kind));
  const cur = value == null ? '' : String(value);
  const off = !!word && res.status !== 'ok';
  let pop = null, q = null, list = null, foot = null, hits = [], at = 0;

  const put = (entry, verb) => {
    close();
    face.focus({ preventScroll: true });                 // 重绘以后焦点回到这一格
    const ops = pickOps(segs, lk, doc.get(ownerSegs), entry);
    doc.transact(say(ctx, segs, verb), (tx) => { for (const o of ops) tx.set(o.segs, o.value); });
  };
  const typed = () => (q ? q.value.trim() : '');
  const write = () => { const t = typed(); if (t) put({ name: t, id: '' }, '填'); };
  const mark = () => {
    [...list.children].forEach((b, i) => b.classList.toggle('on', i === at));
    const on = list.children[at];
    if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  };
  const paint = () => {
    hits = searchRoster(roster, typed());
    at = Math.min(at, Math.max(0, hits.length - 1));
    list.replaceChildren(...hits.map((r, i) => h('button.ws-pick-row' + (r.dead ? '.dead' : ''), { type: 'button', role: 'option', tabindex: '-1',
      onclick: () => put(r, '选'), onmouseenter: () => { at = i; mark(); } },
      h('b', r.name), r.dead ? h('em', '已故') : null, r.sub ? h('small', r.sub) : null, ctx.ui && ctx.ui.keys && r.id ? h('code', r.id) : null)));
    if (!hits.length) list.append(h('div.ws-pick-none', roster.length ? '名录里没有合的' : noun + '名录还是空的'));
    mark();
    const t = typed();
    const exact = !!t && roster.some((r) => r.name === t);
    foot.replaceChildren(...[                               // 原生 replaceChildren 不滤空，空的会写成「null」
      t && !exact ? h('button.ws-pb', { type: 'button', onclick: write }, '照写「' + (t.length > 12 ? t.slice(0, 12) + '…' : t) + '」') : null,
      cur ? h('button.ws-pb.bare', { type: 'button', onclick: () => put(null, '清空') }, '清空') : null,
      h('small', '↑↓ 挑 · 回车定 · Esc 罢')].filter(Boolean));
  };
  const outside = (e) => { if (!wrap.isConnected || !wrap.contains(e.target)) close(); };
  function close() {
    if (!pop) return;
    pop.remove();
    pop = q = list = foot = null;
    document.removeEventListener('pointerdown', outside, true);
    face.setAttribute('aria-expanded', 'false');
  }
  function open() {
    q = h('input.ws-in', { placeholder: '寻' + noun + '：名、编号、头衔', spellcheck: 'false', 'aria-label': '寻' + noun,
      oninput: () => { at = 0; paint(); },
      onkeydown: (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(hits.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); mark(); }
        else if (e.key === 'Enter') { e.preventDefault(); if (hits[at]) put(hits[at], '选'); else write(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); face.focus({ preventScroll: true }); }
      } });
    list = h('div.ws-pick-list', { role: 'listbox', 'aria-label': noun + '名录' });
    foot = h('div.ws-pick-foot');
    pop = h('div.ws-pick', q, list, foot);
    // 下面放不下就朝上开（滚动区的底边为准）
    const pane = face.closest('[data-sk]');
    const r = face.getBoundingClientRect();
    const floor = pane ? pane.getBoundingClientRect().bottom : window.innerHeight;
    if (floor - r.bottom < 300 && r.top - (pane ? pane.getBoundingClientRect().top : 0) > floor - r.bottom) pop.classList.add('up');
    wrap.append(pop);
    if (res.status === 'ok') at = Math.max(0, roster.indexOf(res.entry));
    paint();
    face.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    q.focus({ preventScroll: true });
  }

  const face = h('button.ws-in.ws-link' + (off ? '.warn' : ''), { type: 'button', title: '从' + noun + '名录里选', dataset: { fk: path },
    'aria-haspopup': 'listbox', 'aria-expanded': 'false', onclick: () => (pop ? close() : open()) },
    cur ? h('span', cur) : h('span.ws-ph', '未选'),
    res.status === 'ok' && res.entry.sub ? h('small', res.entry.sub) : null);
  const wrap = h('span.ws-lk', face);
  if (!word) return wrap;
  return h('span.ws-lkw', wrap, h('small.ws-hint' + (off ? '.bad' : ''), word,
    res.renamed ? h('button.ws-pb.bare', { type: 'button', title: '名照编号改；要换人就点上面重选，名与编号一并换', onclick: () => put(res.entry, '照编号改') }, '名改作「' + res.entry.name + '」') : null));
}

// ---------- 数 ----------
// 分高低的（0–100 的分数、-100–100 的亲疏、0–1 的成数，变量自己写了上下限的）旁边给一道尺：拖着改，也一眼看出高低；
// 年岁、月份、品级也有上下限，却不是高低，不给。Tab 只停在数上
const SCALE = new Set([1, 10, 100]);
export function numberEditor(ctx, segs, value, help = null) {
  const origin = originId();
  const label = say(ctx, segs, '改');
  const path = format(segs);
  const range = help ? rangeText(help) : '';
  const ruled = !!help && help.min != null && (help.own || SCALE.has(help.max));
  const step = ruled && help.max - help.min <= 2 ? 0.01 : 1;
  const hint = h('small.ws-hint');
  const commit = (n) => { ctx.doc.set(segs, n, label, { coalesce: path, origin }); show(n); };
  const show = (n) => {
    const out = !!help && outOfRange(help, n);
    hint.textContent = out ? '超出 ' + range : [ruled ? '' : range, Number.isFinite(n) && Math.abs(n) >= 1e4 ? '约 ' + wan(n) : ''].filter(Boolean).join(' · ');
    hint.classList.toggle('bad', out);
    input.classList.toggle('warn', out);
    if (ruler) { ruler.value = String(n); ruler.style.setProperty('--at', String(Math.max(0, Math.min(1, (n - help.min) / (help.max - help.min))))); }
  };
  const input = h('input.ws-in.num', { value: String(value), inputmode: 'decimal', spellcheck: 'false', dataset: { fk: path },
    oninput: () => {
      const t = input.value.trim();
      const n = Number(t);
      const ok = t !== '' && Number.isFinite(n);
      input.classList.toggle('bad', !ok);
      if (ok) commit(n);
    },
    onblur: () => { const cur = ctx.doc.get(segs); if (input.classList.contains('bad')) { input.value = String(cur); input.classList.remove('bad'); } } });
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

// ---------- 是否 ----------
let circled = '';   // 正圈的是哪一格：圈只在落笔那一下画出来，换条目、翻页时已圈的不再一齐重画一遍
export function boolEditor(ctx, segs, value) {
  const label = say(ctx, segs, '改'), path = format(segs);
  const circle = (v) => {
    if (ctx.doc.get(segs) === v) return;
    circled = path;
    ctx.focus?.(path);   // 写稿当即重画这一页，键盘落回圈着的那个字
    ctx.doc.set(segs, v, label);
    circled = '';
  };
  const side = (v, text) => { const on = !!value === v; return h('button' + (on ? '.on' + (circled === path ? '.now' : '') : ''), { type: 'button', 'aria-pressed': String(on), dataset: on ? { fk: path } : null, onclick: () => circle(v) }, text); };
  return h('span.ws-tg', side(true, '是'), side(false, '否'));
}

function noneEditor(ctx, segs, value) {
  const label = say(ctx, segs, '填');
  return h('span.ws-pbs', h('span.ws-ro', value === null ? '空着' : '未定'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => { ctx.focus?.(format(segs)); ctx.doc.set(segs, '', label); } }, '填字'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => { ctx.focus?.(format(segs)); ctx.doc.set(segs, 0, label); } }, '填数'));
}

// 空着的单子：别处同一位置写的是短的字，直接给一格添；是一句句话、一条条目，给一枚钮；看不出来的两样都给
function emptyList(ctx, segs, key) {
  const like = sampleAt(ctx.doc.scenario, segs);
  if (typeof like === 'number' || (typeof like === 'string' && listForm([like]) === 'chips')) return chipsEditor(ctx, segs, [], key);
  const line = () => { ctx.focus?.(format(segs.concat(0))); opened(ctx)?.add(format(segs)); ctx.doc.insert(segs, 0, '', say(ctx, segs, '添')); };
  const item = () => { opened(ctx)?.add(format(segs)); addItem(ctx, segs); };
  const btn = (label, onclick) => h('button.ws-pb.bare', { type: 'button', onclick }, label);
  return h('span.ws-pbs', h('span.ws-ro', '还没有'),
    like === undefined ? [btn('＋ 一行字', line), btn('＋ 一条目', item)] : btn('＋ 添一条', typeof like === 'string' ? line : item));
}

// 几样短的并在一行：钱 55000 粮 8000 布帛 8000
function inlineMap(ctx, segs, map) {
  return h('span.ws-inl', Object.keys(map).map((k) => {
    const at = segs.concat(k);
    const lab = labelAt(ctx.doc.scenario, at, ctx.context) || k;
    return h('span.ws-mini', { dataset: { path: format(at) } }, h('i', lab), valueEditor(ctx, at, map[k], k));
  }));
}

// ---------- 成串的字 ----------
// 牙签一枚一枚：点签上的字改它，叉去掉，末尾回车或顿号添。牵涉的人、势力（事件）给名录作候选，有定数的给中文名、落笔写代号
export function chipsEditor(ctx, segs, list, key) {
  const numeric = list.length > 0 && list.every((v) => typeof v === 'number');
  const lk = linkOf(segs);
  const known = lk ? null : choicesAt(segs);
  const listId = lk || known ? 'ws-roster-' + originId() : null;
  const roster = lk ? h('datalist', { id: listId }, rosterFor(ctx.doc, lk.kind).map((r) => h('option', { value: r.name }, r.sub || null)))
    : known ? h('datalist', { id: listId }, known.filter(([v]) => !list.includes(v)).map(([, name]) => h('option', { value: name }))) : null;
  const codeOf = (s) => { const hit = known && known.find(([, name]) => name === s); return hit ? hit[0] : s; };
  const read = (s) => (numeric && Number.isFinite(Number(s)) ? Number(s) : codeOf(s));
  const nameOf = (v) => valueName(ctx.doc.scenario, segs, v) || String(v);
  const chips = list.map((v, i) => {
    const shown = nameOf(v);
    const face = h('span', { title: shown === String(v) ? '点一下改它' : String(v), onclick: () => edit() }, shown);
    const chip = h('span.ws-chip', face, h('button', { type: 'button', title: '去掉', onclick: () => ctx.doc.remove(segs.concat(i), say(ctx, segs, '去一项')) }, '×'));
    const edit = () => {
      const box = h('input.ws-chip-in', { value: shown, list: listId, spellcheck: 'false', style: { width: Math.max(4, wideOf(shown) + 1.5) + 'em' } });
      let done = false;
      const end = (write) => {
        if (done) return;
        done = true;
        const t = box.value.trim();
        if (write && t !== shown) { if (t) ctx.doc.set(segs.concat(i), read(t), say(ctx, segs, '改')); else ctx.doc.remove(segs.concat(i), say(ctx, segs, '去一项')); }
        if (box.isConnected) box.replaceWith(face);
      };
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); end(true); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); }
      });
      box.addEventListener('blur', () => end(true));
      face.replaceWith(box);
      box.focus();
      box.select();
    };
    return chip;
  });
  const add = h('input.ws-chip-in', { placeholder: lk ? '添' + LINK_NOUN[lk.kind] + '…' : '添一项…', list: listId, spellcheck: 'false', dataset: { fk: format(segs) + '#chip' },
    onkeydown: (e) => {
      if (e.key !== 'Enter' && e.key !== '、' && e.key !== ',') return;
      e.preventDefault();
      const parts = add.value.split(/[、,，\n]/).map((s) => s.trim()).filter(Boolean);
      if (!parts.length) return;
      const n = (ctx.doc.get(segs) || []).length;
      ctx.doc.transact(say(ctx, segs, '添'), (tx) => { parts.forEach((s, j) => tx.insert(segs, n + j, read(s))); });
    } });
  return h('div.ws-chips', chips, add, roster);
}

export { parse, format, rawEditor, listForm, deepCopy as clone };
