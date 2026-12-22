// 剧本工坊 · 落笔处：按值的形给编辑器（文、数、是否、成串的字、套着的条目、小表、原文）。
// 一切改动都走工作本（doc.set / insert / remove / move），每笔带一句人话，可撤销。
// ctx：{ doc, top（顶层键）, context（词典语境）, changed(segs)（自打开以来改过没有）, notice(text) }
import { h } from '../../core/dom.js';
import { format, parse } from '../model/path.js';
import { labelAt, pathLabel, entityTitle, entitySub, shapeOf, newEntity } from '../model/catalog.js';
import { valueName, choicesAt } from '../model/naming.js';
import { fieldHelp, choiceLabel, rangeText, outOfRange } from '../model/help.js';
import { linkOf, linkAt, rosterOf, searchRoster, pickOps, LINK_NOUN } from '../model/links.js';
import { proseAsks } from '../model/asks.js';
import * as schema from '../../adapter/workshop-schema.js';

let seq = 0;
export const originId = () => 'f' + (++seq).toString(36);

// 这些键的字即便短也给多行（传记、提示词、条文……）
const LONG_KEYS = new Set(['bio', 'desc', 'description', 'background', 'overview', 'opening', 'openingText', 'persona', 'aiPersonaText', 'innerThought',
  'personalGoal', 'appearance', 'history', 'strategy', 'longTermStrategy', 'text', 'content', 'note', 'notes', 'summary', 'prompt', 'customPrompt',
  'globalRules', 'refText', 'masterScript', 'scnStyleRule', 'effect', 'effects', 'trigger', 'condition', 'narrative', 'secret', 'speechStyle', 'diction',
  'historicalFallNote', 'dynastyPhaseHint', 'openingHook', 'winCond', 'loseCond', 'refFilesContent', 'mainstream', 'ideology', 'reason', 'detail']);
export const BIG_CHARS = 60000;        // 超过这么多字的值不铺开：给摘要与原文
const MAX_DEPTH = 5;                   // 再深的套层直接看原文
const TABLE_MAX_KEYS = 7, TABLE_MAX_ROWS = 80;

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isPrim = (v) => v == null || ['string', 'number', 'boolean'].includes(typeof v);
export const sizeOf = (v) => { try { return JSON.stringify(v).length; } catch (_err) { return Infinity; } };
const wan = (n) => (Math.abs(n) >= 1e8 ? (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '亿' : (n / 1e4).toFixed(1).replace(/\.0$/, '') + '万');
export const deepCopy = (v) => (v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)));

// 展开了哪几条（套着的条目、套着的一层）：记在本回开卷的 ui.open 里，改一笔重绘以后照旧开着
const opened = (ctx) => (ctx.ui && ctx.ui.open instanceof Set ? ctx.ui.open : null);

function say(ctx, segs, verb = '') {
  try { return (verb ? verb + ' ' : '') + pathLabel(ctx.doc.scenario, segs); } catch (_err) { return (verb ? verb + ' ' : '') + format(segs); }
}

// 一个字段说人话：做什么用、能填什么（model/help.js）。人物一类照内核的人物字段规格
const helpOf = (segs) => fieldHelp(segs, { kernel: schema.characterFields() });

// 一行：左名目（中文名；英文原键只在开了「原键」时显出），右落笔处，落笔处下面一行说明，尾一个删键的叉。
// note：给了就用它（'' 即不要说明）；不给照字段查
export function fieldRow(ctx, segs, key, value, { removable = true, label = '', note } = {}) {
  const lab = label || labelAt(ctx.doc.scenario, segs, ctx.context);
  const named = !!lab && lab !== String(key);
  const help = helpOf(segs);
  const text = note === undefined ? help.note : note || '';
  const asks = ctx.say ? proseAsks(ctx.doc.scenario, segs, value) : [];
  const row = h('div.ws-f', { dataset: { path: format(segs) } },
    h('label', named ? lab : String(key), named ? h('code', { title: String(key).length > 14 ? String(key) : null }, String(key)) : null),
    h('div.ws-v', valueEditor(Object.assign({}, ctx, { depth: (ctx.depth || 0) + 1 }), segs, value, key, help),
      asks.length ? proseLine(ctx, asks, text) : text ? h('small.ws-fnote', text) : null),
    removable ? h('button.ws-x', { type: 'button', title: '删去这一项（可撤销）', onclick: () => ctx.doc.remove(segs, say(ctx, segs, '删')) }, '×') : h('span'));
  if (ctx.changed && ctx.changed(segs)) row.classList.add('changed');
  return row;
}

// 成段的文字：说明那一行的右端请国师——空着「请国师拟」（总显着）；有字「润色 · 续写」（指着这一行、在这一格里写时才显）。
// 点了话就呈，圈定这一格；改动照常成折子，看过再落
function proseLine(ctx, asks, note) {
  const blank = asks[0].id === 'draft';
  return h('div.ws-fline' + (blank ? '.blank' : ''), note ? h('small.ws-fnote', note) : h('span'),
    h('span.ws-gs', blank ? null : h('i', '国师'),
      asks.map((a) => h('button', { type: 'button', title: a.text, onclick: () => ctx.say(a.text, { send: true, pin: a.pin }) }, a.label))));
}

export function valueEditor(ctx, segs, value, key, help = helpOf(segs)) {
  const shape = shapeOf(value);
  const lk = shape === 'text' || shape === 'none' ? linkOf(segs) : null;
  if (lk && !lk.multi) return linkEditor(ctx, segs, value, key, lk);
  if (help.options && (shape === 'text' || shape === 'none')) return choiceEditor(ctx, segs, value, key, help);
  if (shape === 'text') return textEditor(ctx, segs, value, key);
  if (shape === 'number') return numberEditor(ctx, segs, value, help);
  if (shape === 'bool') return boolEditor(ctx, segs, value);
  if (shape === 'none') return noneEditor(ctx, segs, value);
  if (sizeOf(value) > BIG_CHARS) return bigValue(ctx, segs, value);
  if ((ctx.depth || 0) > MAX_DEPTH) return rawEditor(ctx, segs, value, { compact: true });
  if (shape === 'list') return listEditor(ctx, segs, value, key);
  if (shape === 'map') return mapEditor(ctx, segs, value, key);
  return h('span.ws-ro', String(value));
}

// ---------- 文 ----------
function autoRows(text) {
  const lines = String(text).split('\n');
  let n = 0;
  for (const l of lines) n += Math.max(1, Math.ceil(l.length / 42));
  return Math.max(lines.length === 1 && text.length < 40 ? 1 : 2, Math.min(14, n));
}

const FITS = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('field-sizing', 'content');

function grow(ta) {
  if (FITS) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.5) + 'px';
}

export function textEditor(ctx, segs, value, key) {
  const origin = originId();
  const label = say(ctx, segs, '改');
  const path = format(segs);
  const commit = (v) => ctx.doc.set(segs, v, label, { coalesce: path, origin });
  const long = LONG_KEYS.has(key) || value.length > 48 || value.includes('\n');
  if (!long && (key === 'color' || /^#[0-9a-f]{6}$/i.test(value))) {
    const input = h('input.ws-in.color', { value, spellcheck: 'false', dataset: { fk: path }, oninput: () => { commit(input.value); if (/^#[0-9a-f]{6}$/i.test(input.value)) pick.value = input.value; } });
    const pick = h('input.ws-swatch', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value) ? value : '#8a6d3b', oninput: () => { input.value = pick.value; commit(pick.value); } });
    return h('span', pick, input);
  }
  if (!long) {
    const named = (t) => valueName(ctx.doc.scenario, segs, t);
    const hint = named(value);
    const input = h('input.ws-in', { value, placeholder: '未填', spellcheck: 'false', dataset: { fk: path }, oninput: () => { commit(input.value); tag.textContent = named(input.value); } });
    const tag = h('small.ws-named', hint);
    return hint ? h('span.ws-inline', input, tag) : input;
  }
  const ta = h('textarea.ws-in' + (value.length > 360 ? '.long' : ''), { value, rows: autoRows(value), placeholder: '未填', spellcheck: 'false', dataset: { fk: path }, oninput: () => { commit(ta.value); if (!ta.classList.contains('long')) grow(ta); } });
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
export function numberEditor(ctx, segs, value, help = null) {
  const origin = originId();
  const label = say(ctx, segs, '改');
  const path = format(segs);
  const range = help ? rangeText(help) : '';
  const hint = h('small.ws-hint', { style: { display: 'inline', marginLeft: '.5rem' } });
  const show = (n) => {
    const out = !!help && outOfRange(help, n);
    hint.textContent = out ? '超出 ' + range : [range, Number.isFinite(n) && Math.abs(n) >= 1e4 ? '约 ' + wan(n) : ''].filter(Boolean).join(' · ');
    hint.classList.toggle('bad', out);
    input.classList.toggle('warn', out);
  };
  const input = h('input.ws-in.num', { value: String(value), inputmode: 'decimal', spellcheck: 'false', dataset: { fk: path },
    oninput: () => {
      const t = input.value.trim();
      const n = Number(t);
      const ok = t !== '' && Number.isFinite(n);
      input.classList.toggle('bad', !ok);
      if (ok) { ctx.doc.set(segs, n, label, { coalesce: path, origin }); show(n); }
    },
    onblur: () => { const cur = ctx.doc.get(segs); if (input.classList.contains('bad')) { input.value = String(cur); input.classList.remove('bad'); } } });
  show(value);
  return h('span', input, hint);
}

// ---------- 是否 ----------
export function boolEditor(ctx, segs, value) {
  const label = say(ctx, segs, '改');
  const yes = h('button' + (value ? '.on' : ''), { type: 'button', onclick: () => ctx.doc.set(segs, true, label) }, '是');
  const no = h('button' + (!value ? '.on' : ''), { type: 'button', onclick: () => ctx.doc.set(segs, false, label) }, '否');
  return h('span.ws-tg', yes, no);
}

function noneEditor(ctx, segs, value) {
  const label = say(ctx, segs, '填');
  return h('span.ws-pbs', h('span.ws-ro', value === null ? '（空）' : '（未定）'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => ctx.doc.set(segs, '', label) }, '填字'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => ctx.doc.set(segs, 0, label) }, '填数'));
}

// ---------- 成列 ----------
function listEditor(ctx, segs, list, key) {
  if (!list.length) return linkOf(segs) ? chipsEditor(ctx, segs, list, key) : emptyList(ctx, segs);
  if (list.every((v) => typeof v === 'string' || typeof v === 'number')) return chipsEditor(ctx, segs, list, key);
  if (list.every(isPlain)) {
    const keys = new Set();
    let flat = list.length <= TABLE_MAX_ROWS;
    for (const it of list) {
      for (const [k, v] of Object.entries(it)) { keys.add(k); if (!isPrim(v) || (typeof v === 'string' && v.length > 40)) flat = false; }
      if (keys.size > TABLE_MAX_KEYS) flat = false;
      if (!flat) break;
    }
    return flat ? tableEditor(ctx, segs, list, [...keys]) : itemsEditor(ctx, segs, list);
  }
  return rawEditor(ctx, segs, list, { compact: true });
}

function emptyList(ctx, segs) {
  const label = say(ctx, segs, '添');
  return h('span.ws-pbs', h('span.ws-ro', '（空列）'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => ctx.doc.insert(segs, 0, '', label) }, '添一行字'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => ctx.doc.insert(segs, 0, { name: '' }, label) }, '添一条目'));
}

// 一串字：牙签一枚一枚，回车或顿号添。牵涉的人、势力（事件）给名录作候选
export function chipsEditor(ctx, segs, list, key) {
  const numeric = list.length > 0 && list.every((v) => typeof v === 'number');
  const lk = linkOf(segs);
  const known = lk ? null : choicesAt(segs);   // 有定数的：候选给中文名，落笔写代号
  const listId = lk || known ? 'ws-roster-' + originId() : null;
  const roster = lk ? h('datalist', { id: listId }, rosterFor(ctx.doc, lk.kind).map((r) => h('option', { value: r.name }, r.sub || null)))
    : known ? h('datalist', { id: listId }, known.filter(([v]) => !list.includes(v)).map(([, name]) => h('option', { value: name }))) : null;
  const codeOf = (s) => { const hit = known && known.find(([, name]) => name === s); return hit ? hit[0] : s; };
  const chips = list.map((v, i) => { const name = valueName(ctx.doc.scenario, segs, v); return h('span.ws-chip', { title: name ? String(v) : null }, name || String(v),
    h('button', { type: 'button', title: '去掉', onclick: () => ctx.doc.remove(segs.concat(i), say(ctx, segs, '去一项')) }, '×')); });
  const add = h('input.ws-chip-in', { placeholder: lk ? '添' + LINK_NOUN[lk.kind] + '…' : '添一项…', list: listId, spellcheck: 'false', dataset: { fk: format(segs) + '#chip' },
    onkeydown: (e) => {
      if (e.key !== 'Enter' && e.key !== '、' && e.key !== ',') return;
      e.preventDefault();
      const parts = add.value.split(/[、,，\n]/).map((s) => s.trim()).filter(Boolean);
      if (!parts.length) return;
      const vals = parts.map((s) => (numeric && Number.isFinite(Number(s)) ? Number(s) : codeOf(s)));
      const cur = ctx.doc.get(segs) || [];
      ctx.doc.transact(say(ctx, segs, '添'), (tx) => { vals.forEach((v, j) => tx.insert(segs, cur.length + j, v)); });
    } });
  return h('div.ws-chips', chips, add, roster);
}

// 平的小条目：一张小表
function tableEditor(ctx, segs, list, keys) {
  const head = h('tr', keys.map((k) => h('th', labelAt(ctx.doc.scenario, segs.concat(0, k), ctx.context) || k)), h('th', ''));
  const rows = list.map((it, i) => h('tr', keys.map((k) => {
    const cell = segs.concat(i, k);
    const v = it[k];
    if (!(k in it)) return h('td', h('button.ws-pb.bare', { type: 'button', title: '填上这一格', onclick: () => ctx.doc.set(cell, '', say(ctx, cell, '填')) }, '＋'));
    if (typeof v === 'boolean') return h('td', boolEditor(ctx, cell, v));
    if (typeof v === 'number') return h('td', cellInput(ctx, cell, v, true));
    if (v == null) return h('td', h('span.ws-ro', '空'));
    const help = helpOf(cell);
    return h('td', help.options ? choiceEditor(ctx, cell, v, k, help) : cellInput(ctx, cell, String(v), false));
  }), h('td.ctl', itemControls(ctx, segs, i, list.length))));
  const add = h('button.ws-pb.bare', { type: 'button', onclick: () => addItem(ctx, segs) }, '＋ 添一行');
  return h('div', h('table.ws-tbl', h('thead', head), h('tbody', rows)), add);
}

function cellInput(ctx, segs, value, numeric) {
  const origin = originId();
  const label = say(ctx, segs, '改');
  const path = format(segs);
  const input = h('input.ws-in' + (numeric ? '.num' : ''), { value: String(value), spellcheck: 'false', dataset: { fk: path }, style: numeric ? { width: '6rem' } : null,
    oninput: () => {
      if (!numeric) { ctx.doc.set(segs, input.value, label, { coalesce: path, origin }); return; }
      const n = Number(input.value.trim());
      const ok = input.value.trim() !== '' && Number.isFinite(n);
      input.classList.toggle('bad', !ok);
      if (ok) ctx.doc.set(segs, n, label, { coalesce: path, origin });
    },
    onblur: () => { if (input.classList.contains('bad')) { input.value = String(ctx.doc.get(segs)); input.classList.remove('bad'); } } });
  return input;
}

function itemControls(ctx, segs, i, n) {
  return h('span.ws-pbs',
    h('button.ws-pb.bare', { type: 'button', title: '上移', disabled: i === 0, onclick: (e) => { e.preventDefault(); ctx.doc.move(segs, i, i - 1, say(ctx, segs, '挪')); } }, '↑'),
    h('button.ws-pb.bare', { type: 'button', title: '下移', disabled: i >= n - 1, onclick: (e) => { e.preventDefault(); ctx.doc.move(segs, i, i + 1, say(ctx, segs, '挪')); } }, '↓'),
    h('button.ws-pb.bare', { type: 'button', title: '删去这一项（可撤销）', onclick: (e) => { e.preventDefault(); ctx.doc.remove(segs.concat(i), say(ctx, segs.concat(i), '删')); } }, '×'));
}

function addItem(ctx, segs) {
  const list = ctx.doc.get(segs) || [];
  const item = newEntity(segs[segs.length - 1], list, ctx.doc.scenario);
  if ('name' in item && typeof item.name === 'string' && item.name.startsWith('新条目')) item.name = '';
  ctx.doc.insert(segs, list.length, item, say(ctx, segs, '添'));
  opened(ctx)?.add(format(segs.concat(list.length)));
}

// 套着的条目成列：每条一个可展开的小节，展开才铺字段
function itemsEditor(ctx, segs, list) {
  const top = ctx.top;
  const open = opened(ctx);
  const body = list.map((it, i) => {
    const p = segs.concat(i);
    const key = format(p);
    const det = h('details.ws-sub', { open: open && open.has(key) ? true : null },
      h('summary', h('span', entityTitle(top, it, i, ctx.doc.scenario)), h('em', entitySub(segs[segs.length - 1], it, ctx.doc.scenario)), itemControls(ctx, segs, i, list.length)));
    let filled = false;
    const fill = () => { if (filled) return; filled = true; det.append(h('div.ws-subbody', formRows(ctx, p, it))); };
    det.addEventListener('toggle', () => { if (det.open) { fill(); open?.add(key); } else open?.delete(key); });
    if (det.open) fill();
    return det;
  });
  return h('div', body, h('button.ws-pb.bare', { type: 'button', onclick: () => addItem(ctx, segs) }, '＋ 添一条'));
}

// ---------- 套着的一层 ----------
function preview(v) {
  if (Array.isArray(v)) return '共 ' + v.length + ' 项';
  if (isPlain(v)) {
    const ks = Object.keys(v);
    const name = v.name || v.title;
    return (name ? '「' + String(name).slice(0, 16) + '」 ' : '') + ks.length + ' 个字段';
  }
  return '';
}

function mapEditor(ctx, segs, obj, key) {
  const path = format(segs);
  const n = Object.keys(obj).length;
  const seen = opened(ctx);
  const open = seen ? (seen.has(path) || (!seen.has('!' + path) && n <= 6)) : n <= 6;
  const det = h('details.ws-sub', { open: open ? true : null }, h('summary', h('span', n ? '' : '（空）'), h('em', preview(obj))));
  let filled = false;
  const fill = () => { if (filled) return; filled = true; det.append(h('div.ws-subbody', formRows(ctx, segs, obj), addFieldControl(ctx, segs, obj))); };
  det.addEventListener('toggle', () => {
    if (det.open) { fill(); seen?.add(path); seen?.delete('!' + path); } else { seen?.delete(path); seen?.add('!' + path); }
  });
  if (open) fill();
  return det;
}

// 一个条目的全部字段（不分组）
export function formRows(ctx, segs, obj, keys = null) {
  const sub = Object.assign({}, ctx);
  return (keys || Object.keys(obj)).filter((k) => k in obj).map((k) => fieldRow(sub, segs.concat(k), k, obj[k]));
}

// 添字段：给几个常见的候选（同列别的条目有、这一条没有的键），也可自写键名
export function addFieldControl(ctx, segs, obj, { suggest = [], sample = null } = {}) {
  const wrap = h('div', { style: { padding: '.375rem 0 .25rem' } });
  const listId = 'ws-sugg-' + originId();
  const cands = suggest.filter((k) => !(k in obj));
  const open = () => {
    const input = h('input.ws-in', { placeholder: '键名（英文）', list: cands.length ? listId : null, spellcheck: 'false', style: { width: '14rem' },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } if (e.key === 'Escape') { e.stopPropagation(); reset(); } } });
    const dl = cands.length ? h('datalist', { id: listId }, cands.map((k) => h('option', { value: k }, labelAt(ctx.doc.scenario, segs.concat(k), ctx.context) || k))) : null;
    const go = () => {
      const k = input.value.trim();
      if (!k) return reset();
      if (!/^[A-Za-z_$][\w$]*$/.test(k)) { ctx.notice?.('键名只用英文字母、数字和下划线'); return; }
      const actual = ctx.doc.get(segs);
      if (k in obj || (actual && typeof actual === 'object' && k in actual)) { ctx.notice?.('已有这一项：' + k); return; }
      const like = sample && k in sample ? sample[k] : undefined;
      const v = like === undefined ? '' : Array.isArray(like) ? [] : isPlain(like) ? {} : typeof like === 'number' ? 0 : typeof like === 'boolean' ? false : '';
      ctx.doc.set(segs.concat(k), v, say(ctx, segs.concat(k), '添'));
    };
    wrap.replaceChildren(h('span.ws-pbs', input, dl, h('button.ws-pb', { type: 'button', onclick: go }, '添上'), h('button.ws-pb.bare', { type: 'button', onclick: reset }, '罢了')));
    input.focus();
  };
  const reset = () => wrap.replaceChildren(h('button.ws-pb.bare', { type: 'button', onclick: open }, '＋ 添字段'));
  reset();
  return wrap;
}

// ---------- 太大的值、原文 ----------
function bigValue(ctx, segs, value) {
  const kb = Math.round(sizeOf(value) / 1024);
  const what = Array.isArray(value) ? '共 ' + value.length + ' 项' : Object.keys(value).length + ' 个字段';
  const wrap = h('div', h('div.ws-ro', what + ' · 约 ' + kb + ' KB（太大，不逐项铺开）'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => wrap.replaceChildren(rawEditor(ctx, segs, value, { readonly: kb > 1024 })) }, kb > 1024 ? '看原文' : '看或改原文'));
  return wrap;
}

// 原文：一段 JSON，改了点「照此改」才落到工作本
export function rawEditor(ctx, segs, value, { readonly = false, compact = false } = {}) {
  const text = JSON.stringify(value, null, 2);
  const ta = h('textarea.ws-raw', { value: text, spellcheck: 'false', readonly: readonly ? true : null, style: compact ? { minHeight: '8rem' } : null });
  const msg = h('small.ws-hint');
  const apply = h('button.ws-pb.zhu', { type: 'button', disabled: true, onclick: () => {
    let v;
    try { v = JSON.parse(ta.value); } catch (err) { msg.textContent = '不是合法的 JSON：' + err.message; msg.classList.add('bad'); return; }
    ctx.doc.set(segs, v, say(ctx, segs, '改原文'));
  } }, '照此改');
  ta.addEventListener('input', () => { apply.disabled = ta.value === text; msg.textContent = ''; msg.classList.remove('bad'); });
  return h('div', ta, readonly ? h('small.ws-hint', '只读：这一块太大，请在专门的编辑处改') : h('div.ws-pbs', { style: { marginTop: '.375rem' } }, apply, msg));
}

export { parse, format, deepCopy as clone };
