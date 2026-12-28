// 剧本工坊 · 套着的东西：题在上、内容在下的一块（可折起）。成列的平条目与字典摆成小表，一句句话一行一条，
// 复杂的条目一条条折着、点开铺字段；再有太大的给摘要与原文。摆法由 model/layout.js 定，落笔处在 fields.js。
import { h } from '../../core/dom.js';
import { format } from '../model/path.js';
import { labelAt, entityTitle, entitySub, shapeOf, newEntity, FIELD_GROUPS, groupFields, isMetaKey, isPairedId } from '../model/catalog.js';
import { choicesAt, valueName } from '../model/naming.js';
import { looksLikeId } from '../model/known.js';
import { sampleAt, keysAt } from '../model/samples.js';
import { listForm, mapForm, columnsOf, rowsOf, wideOf, JOINT } from '../model/layout.js';
import { inWords } from '../model/digest.js';
import { createBook } from '../model/pictures.js';
import { fieldGrid, textEditor, numberEditor, chipsEditor, adding, helpOf, say, opened, originId, isPlain, sizeOf, grow } from './fields.js';
import { choiceEditor, boolEditor, manyEditor, ROW } from './choice.js';
import { slip } from './slip.js';
import { roster } from './roster.js';
import { fold } from '../../core/hanzi.js';

const MAX_DEPTH = 7;       // 再深的套层直接看原文
const OPEN_ROWS = 14;      // 铺开来不过这么几行的，一来就开着

const cnt = (n) => String(n);

// 条目多的一回只列一批，末尾一枚钮再列；列到第几条记在本回开卷的 ui.shown 里。
// make(i) 起第 i 条的那一行；host 装行的节点；返回那枚钮（列完了的为 null）
const BATCH = 60;
function inBatches(ctx, segs, n, host, make) {
  const key = 'b:' + format(segs), memo = ctx.ui && ctx.ui.shown instanceof Map ? ctx.ui.shown : null;
  let at = 0;
  const upto = (m) => { const add = []; for (; at < Math.min(n, m); at++) add.push(make(at)); host.append(...add); };
  // 焦点要落在后面某一条（刚在末尾添的）：列到那一条为止
  upto(Math.max((memo && memo.get(key)) || BATCH, 0));
  if (at >= n) return null;
  const more = h('button.ws-pb.bare', { type: 'button', onclick: () => { upto(at + BATCH); if (memo) memo.set(key, at); if (at >= n) more.remove(); else label(); } });
  const label = () => { more.textContent = '再列 ' + cnt(Math.min(BATCH, n - at)) + ' 条（共 ' + cnt(n) + ' 条，已列 ' + cnt(at) + '）'; };
  label();
  return more;
}
// 先记下要列到第几条，重画以后才看得见（往单子末尾添一条、寻到深处的一条）
function reach(ui, segs, i) { if (i >= BATCH && ui && ui.shown instanceof Map) ui.shown.set('b:' + format(segs), Math.max(i + 1, ui.shown.get('b:' + format(segs)) || 0)); }

// 要到深处的一格去：重画之前先把它上头折着的几层记作开着
export function unfold(ui, segs) {
  for (let n = 1; n <= segs.length; n++) {
    const at = segs.slice(0, n), path = format(at);
    ui.open.add(path);
    if (typeof segs[n] === 'number') reach(ui, at, segs[n]);
  }
}

// ---------- 一块 ----------
// 题：折叠的箭头、名目、概要；右端（指着才显）：添字段、删去。内容折着时不铺
export function blockBody(ctx, segs, value, key, { name, note = '', drop = null }) {
  const path = format(segs);
  const seen = opened(ctx);
  const isMap = shapeOf(value) === 'map';
  const small = rowsOf(value) <= OPEN_ROWS;
  const open = seen ? seen.has(path) || (!seen.has('!' + path) && small) : small;
  const deep = (ctx.depth || 0) > MAX_DEPTH;
  const body = h('div.ws-bb');
  const fill = () => {
    const now = ctx.doc.get(segs);   // 收着的工夫里头的字可能改过：每回展开照眼下的稿子铺
    if (deep) { body.replaceChildren(rawEditor(ctx, segs, now, { compact: true })); return; }
    body.replaceChildren(...(isMap ? mapBody(ctx, segs, now) : [listBody(ctx, segs, now, key)]));
  };
  const btn = h('button.ws-bt', { type: 'button', 'aria-expanded': String(open), onclick: () => turn(!row.classList.contains('open')) },
    h('i'), h('b', name), h('small', gist(ctx, segs, value)));
  const turn = (on) => {
    row.classList.toggle('open', on);
    btn.setAttribute('aria-expanded', String(on));
    if (seen) { seen.delete(on ? '!' + path : path); seen.add(on ? path : '!' + path); }
    if (on) fill(); else body.replaceChildren();
  };
  const plus = isMap && !deep && mapForm(value, optionsUnder(segs, '*')) !== 'table'
    ? addField(ctx, segs, value, { label: h('button.ws-x', { type: 'button', title: '在这一块里添一个字段', 'aria-haspopup': 'listbox' }, '＋'), before: () => { if (!row.classList.contains('open')) turn(true); } }) : null;
  const yi = ctx.yi && ctx.yi.at(segs);
  const row = h('section.ws-f.block' + (open ? '.open' : ''), { dataset: { path } },
    h('header.ws-bh', btn, inside(ctx, segs), note ? h('small.ws-fnote', note) : null, h('span.ws-bc', plus, drop)), yi ? ctx.yi.line(yi) : null, body);
  if (open) fill();
  return row;
}

// 国师动到里头几处：折着也看得见
export const inside = (ctx, segs) => (ctx.yi ? ctx.yi.count(ctx.yi.under(segs).filter((s) => s !== ctx.yi.at(segs)), (n) => '国师拟改 ' + n + ' 处') : null);

// 题旁的概要：几条、头几样叫什么
function gist(ctx, segs, value) {
  const names = [];
  const list = Array.isArray(value);
  const keys = Object.keys(value);
  for (const k of keys.slice(0, 3)) {
    const at = segs.concat(list ? Number(k) : k);
    const s = !list ? labelAt(ctx.doc.scenario, at, ctx.context) || k : isPlain(value[k]) ? entityTitle(segs[segs.length - 1], value[k], Number(k), ctx.doc.scenario) : '';
    if (s) names.push(s.length > 10 ? s.slice(0, 10) + '…' : s);
  }
  return cnt(keys.length) + (list ? ' 条' : ' 项') + (names.length ? ' · ' + names.join('、') + (keys.length > names.length ? '……' : '') : '');
}

const optionsUnder = (segs, i) => (k) => choicesAt(segs.concat(i, k));

export function listBody(ctx, segs, list, key) {
  const form = listForm(list, optionsUnder(segs, 0));
  if (form === 'lines') return linesEditor(ctx, segs, list);
  if (form === 'table') return tableEditor(ctx, segs, list.map((value, i) => ({ value, i })), columnsWith(ctx, segs, list.map((v, i) => [i, v]), optionsUnder(segs, 0)), { keyed: false });
  if (form === 'items') return itemsEditor(ctx, segs, list);
  if (form === 'chips' || form === 'empty') return chipsEditor(ctx, segs, list, key);
  return rawEditor(ctx, segs, list, { compact: true });
}

function mapBody(ctx, segs, map) {
  if (mapForm(map, optionsUnder(segs, '*')) === 'table') {
    const rows = Object.keys(map).map((k) => ({ value: map[k], i: k }));
    return [tableEditor(ctx, segs, rows, columnsWith(ctx, segs, Object.entries(map), optionsUnder(segs, '*'), 8), { keyed: true })];
  }
  return [fieldGrid(ctx, segs, map)];
}

// 小表的几列：国师给哪一行添了新的一项，也占一列
function columnsWith(ctx, segs, rows, optionsOf, lead) {
  return (ctx.yi && columnsOf(rows.map(([k, v]) => ctx.yi.full(segs.concat(k), v)), optionsOf, lead)) || columnsOf(rows.map(([, v]) => v), optionsOf, lead);
}

// ---------- 小表 ----------
// 一条一行；字典的头一列是它的键（州名、税目、人名）。挪移、删去指着那一行才显；回车跳到下一行同一列
function tableEditor(ctx, segs, rows, cols, { keyed }) {
  const sc = ctx.doc.scenario;
  const nameOf = (c) => labelAt(sc, segs.concat(rows[0].i, c.key), ctx.context) || c.key;
  const cls = (c) => (c.kind === 'num' ? '.num' : '') + (c.meta ? '.meta' : '');
  const head = h('tr', keyed ? h('th') : null, cols.map((c) => h('th' + cls(c), { dataset: { path: format(segs.concat(rows[0].i, c.key)) } }, nameOf(c))), h('th.ctl'));
  // 国师拟改的写在那一格底下，拟删、拟添的写在行首那一格
  const yi = ctx.yi, rowName = (i) => labelAt(sc, segs.concat(i), ctx.context) || String(i), front = keyed ? null : cols.find((c) => !c.meta) || cols[0];
  const under = (s) => (s ? yi.line(s, { inline: true }) : null);
  const line = ({ value, i }, r) => {
    const gone = yi && yi.at(segs.concat(i));
    const tr = h('tr', { dataset: { path: format(segs.concat(i)) } }, keyed ? h('th', { scope: 'row' }, rowName(i), under(gone)) : null,
      cols.map((c) => {
        const at = segs.concat(i, c.key), s = yi && yi.at(at);
        const td = h('td' + cls(c), cellEditor(ctx, at, value, c, rows[r + 1] ? segs.concat(rows[r + 1].i, c.key) : null), under(s), c === front ? under(gone) : null);
        return s ? yi.strike(td, s) : td;
      }),
      h('td.ctl', keyed ? h('span.ws-ctl', h('button', { type: 'button', title: '删去这一行（可撤销）', onclick: () => ctx.doc.remove(segs.concat(i), say(ctx, segs.concat(i), '删')) }, '×')) : itemControls(ctx, segs, i, rows.length)));
    return gone ? yi.strike(tr, gone) : tr;
  };
  const fresh = !yi ? [] : (keyed ? yi.news(segs) : yi.adds(segs)).map((s) => {
    const { sc: from, segs: at } = s.row.here, v = s.row.hunk.after, key = keyed ? s.segs[s.segs.length - 1] : s.id;
    const words = (c) => (isPlain(v) && c.key in v ? inWords(from, at.concat(c.key), v[c.key]) : '—'), lead = (name) => h('label.ws-yi.inline', yi.tick(s), h('span', name, yi.doubt(s)));
    return yi.fade(h('tr.xin', { dataset: { path: format(segs.concat(key)) } }, keyed ? h('th', { scope: 'row' }, lead(rowName(key))) : null,
      cols.map((c) => h('td' + cls(c), c === front ? lead(words(c)) : h('p.ws-read', words(c)))), h('td.ctl')), s);
  });
  const tbody = h('tbody');
  const more = inBatches(ctx, segs, rows.length, tbody, (r) => line(rows[r], r));
  tbody.append(...fresh);
  // 各列都有定宽的，表只占那么宽；有伸缩的长字列才铺满（排不下时左右拖）。列头的名目也得放得下
  const lead = keyed ? Math.min(12, Math.max(5, ...rows.map((r) => wideOf(labelAt(sc, segs.concat(r.i), ctx.context) || r.i) * 1.04 + 1.25))) : 0, ctl = keyed ? 1.75 : 4.25;
  // 显着英文原键时，有定数的一列后头还跟着代码
  const code = (c) => (ctx.ui && ctx.ui.keys && choicesAt(segs.concat(rows[0].i, c.key)) ? 1.5 + Math.max(...rows.map((r) => wideOf(r.value[c.key] || ''))) : 0);
  // 数目那几列里有国师动过的，朱字前头得放得下一枚勾
  const moved = new Set(yi ? yi.under(segs).map((s) => s.segs[segs.length + 1]) : []);
  const wide = cols.map((c) => c.w && Math.max(c.w + code(c) + (c.kind === 'num' && moved.has(c.key) ? 1.25 : 0), wideOf(nameOf(c)) + 1.25));
  const flex = wide.some((w) => !w);
  const sum = wide.reduce((n, w, i) => n + (cols[i].meta ? 0 : w || 12), lead + ctl);
  const col = (w, i) => h('col' + (i != null && cols[i].meta ? '.meta' : ''), w ? { style: { width: w.toFixed(2) + 'em' } } : null);
  const table = h('table.ws-tbl' + (keyed ? '.keyed' : ''), { style: flex ? { minWidth: sum.toFixed(2) + 'em' } : { width: sum.toFixed(2) + 'em' } },
    h('colgroup', keyed ? col(lead) : null, wide.map((w, i) => col(w, i)), col(ctl)),
    h('thead', head), tbody, h('tfoot', h('tr', h('td', { colspan: cols.filter((c) => !c.meta || (ctx.ui && ctx.ui.keys)).length + (keyed ? 2 : 1) }, more,
      keyed ? addKeyRow(ctx, segs, rows, cols) : h('button.ws-pb.bare', { type: 'button', onclick: () => addItem(ctx, segs, (cols.find((c) => !c.meta) || cols[0]).key) }, '＋ 添一行')))));
  return h('div.ws-tblw', table);
}

const blankOf = (col) => (col.kind === 'num' ? 0 : col.kind === 'bool' ? false : col.kind === 'words' ? [] : '');

// 一格里成串的代号（管哪几处、含哪几块地）：格里写它们的名，点开一张小单圈、添
function codesCell(ctx, segs, list, key) {
  const known = choicesAt(segs), few = known && known.length <= ROW;
  const names = (vs) => vs.map((v) => valueName(ctx.doc.scenario, segs, v) || String(v)).join(JOINT) || '—';
  const text = h('span', names(list));
  const face = h('button.ws-in.ws-link.many', { type: 'button', dataset: { fk: format(segs) } }, text);
  const s = slip(face, () => {
    const body = few ? manyEditor(ctx, segs, known, (vs) => { text.textContent = names(vs); s.place(); }) : chipsEditor(ctx, segs, ctx.doc.get(segs) || [], key);
    return { body: h('div.ws-pick-many', body), focus: few ? body.children[0] : body.querySelector('[data-fk="' + CSS.escape(format(segs) + '#chip') + '"]') };
  }, few ? {} : { cls: '.roll' });
  if (adding(segs)) queueMicrotask(() => { if (face.isConnected) s.open(); });   // 名录里刚挑了一样：重画以后接着开
  return s.el;
}

// 一格里成串的短字：「甲、乙」连着写，顿号隔开。伸缩的那一列格子随字长高，不叫后头几样藏在格外
function wordsCell(ctx, segs, list, col, onkeydown) {
  if (choicesAt(segs) || list.some((v) => valueName(ctx.doc.scenario, segs, v))) return codesCell(ctx, segs, list, col.key);
  const origin = originId(), path = format(segs), label = say(ctx, segs, '改'), text = list.join(JOINT);
  return h(col.w ? 'input.ws-in' : 'textarea.ws-in', { value: text, rows: col.w ? null : Math.max(1, Math.ceil(text.length / 22)), placeholder: '—', title: '几样写在一格里，顿号隔开', spellcheck: 'false', dataset: { fk: path }, onkeydown,
    oninput: (e) => { ctx.doc.set(segs, e.target.value.split(/[、,，]/).map((s) => s.trim()).filter(Boolean), label, { coalesce: path, origin }); if (!col.w) grow(e.target); } });
}

function cellEditor(ctx, segs, row, col, below) {
  const v = row[col.key];
  if (!(col.key in row) || v == null) {
    return h('button.ws-cellgap', { type: 'button', title: '填上这一格', dataset: { fk: format(segs) }, onclick: () => { ctx.focus?.(format(segs)); ctx.doc.set(segs, blankOf(col), say(ctx, segs, '填')); } }, '—');
  }
  if (typeof v === 'boolean') return boolEditor(ctx, segs, v);
  const help = helpOf(segs);
  const go = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    const next = below && e.target.closest('table')?.querySelector('[data-fk="' + CSS.escape(format(below)) + '"]');
    if (next) next.focus(); else e.target.blur();
  };
  if (Array.isArray(v)) return wordsCell(ctx, segs, v, col, go);
  if (typeof v === 'number') { const el = numberEditor(ctx, segs, v, null); el.addEventListener('keydown', go); return el; }
  if (help.options) return choiceEditor(ctx, segs, v, col.key, help);
  if (col.w) return textEditor(ctx, segs, v, '', null, (s) => s, go);
  const origin = originId(), path = format(segs), label = say(ctx, segs, '改');
  return h('textarea.ws-in', { value: v, rows: Math.max(1, Math.ceil(v.length / 22)), spellcheck: 'false', dataset: { fk: path }, onkeydown: go,
    oninput: (e) => { ctx.doc.set(segs, e.target.value, label, { coalesce: path, origin }); grow(e.target); } });
}

function itemControls(ctx, segs, i, n) {
  const act = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
  return h('span.ws-ctl',
    h('button', { type: 'button', title: '上移', disabled: i === 0, onclick: act(() => ctx.doc.move(segs, i, i - 1, say(ctx, segs, '挪'))) }, '↑'),
    h('button', { type: 'button', title: '下移', disabled: i >= n - 1, onclick: act(() => ctx.doc.move(segs, i, i + 1, say(ctx, segs, '挪'))) }, '↓'),
    h('button', { type: 'button', title: '删去这一条（可撤销）', onclick: act(() => ctx.doc.remove(segs.concat(i), say(ctx, segs.concat(i), '删'))) }, '×'));
}

// 添一条：字段照同列的头一条；单子还空着，照同一位置别处写过的样（model/samples.js）
export function addItem(ctx, segs, first = 'name') {
  const list = ctx.doc.get(segs) || [];
  const like = list.length ? null : sampleAt(ctx.doc.scenario, segs);
  const item = newEntity(segs[segs.length - 1], isPlain(like) ? [like] : list, ctx.doc.scenario);
  if ('name' in item && typeof item.name === 'string' && item.name.startsWith('新条目')) item.name = '';
  opened(ctx)?.add(format(segs.concat(list.length)));
  reach(ctx.ui, segs, list.length);
  ctx.focus?.(format(segs.concat(list.length, first)));
  ctx.doc.insert(segs, list.length, item, say(ctx, segs, '添'));
}

// 字典添一行：先写它的键（州名、人名、税目编号），其余照同列别的行给空值
function addKeyRow(ctx, segs, rows, cols) {
  const wrap = h('div.ws-addf');
  const reset = () => wrap.replaceChildren(h('button.ws-pb.bare', { type: 'button', onclick: open }, '＋ 添一行'));
  function open() {
    const input = h('input.ws-in', { placeholder: '这一行叫什么', spellcheck: 'false',
      onkeydown: (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); go(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); reset(); } } });
    const go = () => {
      const k = input.value.trim();
      if (!k) { reset(); return; }
      if (/[.\[\]"']/.test(k)) { ctx.notice?.('名里不能带点、方括号与引号'); return; }
      if (rows.some((r) => r.i === k)) { ctx.notice?.('已有这一行：' + k); return; }
      const blank = {};
      for (const c of cols) if (c.key in rows[0].value) blank[c.key] = blankOf(c);
      reach(ctx.ui, segs, rows.length);
      ctx.focus?.(format(segs.concat(k, (cols.find((c) => !c.meta) || cols[0]).key)));
      ctx.doc.set(segs.concat(k), blank, say(ctx, segs.concat(k), '添'));
    };
    wrap.replaceChildren(h('span.ws-pbs', input, h('button.ws-pb', { type: 'button', onclick: go }, '添上'), h('button.ws-pb.bare', { type: 'button', onclick: reset }, '罢了')));
    input.focus();
  }
  reset();
  return wrap;
}

// ---------- 一行一条 ----------
// 一句句话（诉求、近事、心结）：各占一行，写长了自己换行。回车在下面添一行，空行里退格去掉这一行
function linesEditor(ctx, segs, list) {
  const at = (i) => format(segs.concat(i));
  const insert = (i) => { ctx.focus?.(at(i)); ctx.doc.insert(segs, i, '', say(ctx, segs, '添')); };
  const rows = list.map((v, i) => {
    const origin = originId(), path = at(i), label = say(ctx, segs, '改');
    const ta = h('textarea.ws-in', { value: String(v), rows: Math.max(1, rowsOf(String(v))), spellcheck: 'false', dataset: { fk: path },
      oninput: () => { ctx.doc.set(segs.concat(i), ta.value, label, { coalesce: path, origin }); grow(ta); },
      onkeydown: (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); insert(i + 1); }
        else if (e.key === 'Backspace' && ta.value === '' && list.length > 1) { e.preventDefault(); ctx.focus?.(at(Math.max(0, i - 1))); ctx.doc.remove(segs.concat(i), say(ctx, segs, '去一条')); }
      } });
    return h('li', h('i', cnt(i + 1)), ta, itemControls(ctx, segs, i, list.length));
  });
  return h('div', h('ol.ws-lines', rows), h('button.ws-pb.bare', { type: 'button', onclick: () => insert(list.length) }, '＋ 添一条'));
}

// ---------- 一条条折着 ----------
// 折着的一条，名旁给一句概要：有专门说法的（势力、党派……）照它，没有的挑几样短的（品秩、任职者、分数带名目；只有一枚图样的不算话）
function subOf(ctx, segs, kind, it) {
  const told = entitySub(kind, it, ctx.doc.scenario);
  if (told || !isPlain(it)) return told;
  const out = [], name = it.name || it.title;
  for (const [k, v] of Object.entries(it)) {
    if (out.length > 2) break;
    if (k === 'name' || v === name || (k === 'title' && !it.name) || isMetaKey(k) || isPairedId(k, it)) continue;
    const at = segs.concat(k);
    if (typeof v === 'string' && /[\p{L}\p{N}]/u.test(v) && wideOf(v) <= 14) { const t = valueName(ctx.doc.scenario, at, v); if (t || !looksLikeId(v)) out.push(t || v); }
    else if (typeof v === 'number') out.push((labelAt(ctx.doc.scenario, at, ctx.context) || k) + ' ' + v);
  }
  return out.join(' · ');
}

function itemsEditor(ctx, segs, list) {
  const open = opened(ctx);
  const kind = segs[segs.length - 1];
  const host = h('div.ws-items');
  const more = inBatches(ctx, segs, list.length, host, (i) => {
    const it = list[i], p = segs.concat(i), gone = ctx.yi && ctx.yi.at(p);
    const det = one('', p, [h('b', entityTitle(kind, it, i, ctx.doc.scenario)), h('em', subOf(ctx, p, kind, it)), gone ? ctx.yi.line(gone, { inline: true }) : inside(ctx, p), itemControls(ctx, segs, i, list.length)],
      () => entityForm(ctx, p, ctx.doc.get(p), { groupKey: kind, siblings: list }));
    return gone ? ctx.yi.strike(det, gone) : det;
  });
  // 折着的一条：点开才铺它的字段
  function one(cls, at, head, form) {
    const key = format(at), det = h('details.ws-sub' + cls, { open: open && open.has(key) ? true : null, dataset: { path: key } }, h('summary', head));
    let filled = false;
    const fill = () => { if (filled) return; filled = true; det.append(h('div.ws-subbody', ...form())); };
    det.addEventListener('toggle', () => { if (det.open) { fill(); open?.add(key); } else open?.delete(key); });
    if (det.open) fill();
    return det;
  }
  // 国师要添的几条：朱字，接在末尾
  const fresh = ctx.yi ? ctx.yi.adds(segs).map((s) => { const { sc, segs: at } = s.row.here, it = s.row.hunk.after;
    return ctx.yi.fade(one('.xin', segs.concat(s.id), [h('b', entityTitle(kind, it, at[at.length - 1], sc)), h('em', subOf(Object.assign({}, ctx, { doc: { scenario: sc } }), at, kind, it)), ctx.yi.line(s, { inline: true })], () => freshForm(ctx, s, kind)), s); }) : [];
  return h('div', host, more, fresh, h('button.ws-pb.bare', { type: 'button', onclick: () => addItem(ctx, segs) }, '＋ 添一条'));
}

// ---------- 一条的全部字段 ----------
// 有分组的按组列（其人、才具……，model/groups.js），没有的平铺；编号与注记折在末尾；最后一行添字段。
// read：只摆出来看（国师要添、还没落的一条，见 freshForm），编号注记不列，也不添字段
export function entityForm(ctx, segs, item, { groupKey = '', siblings = [], read = false } = {}) {
  const all = ctx.yi ? ctx.yi.full(segs, item) : item;
  const groups = groupFields(groupKey, all).filter((g) => !read || !g.fold);
  const titled = sectionsOf(groupKey, all).length > 0;
  const out = groups.map((g) => {
    const grid = fieldGrid(ctx, segs, item, { keys: g.fields, read });
    if (g.fold) return foldGroup(ctx, 'fold:' + format(segs), [g.title, ctx.yi && ctx.yi.count(g.fields.flatMap((k) => ctx.yi.under(segs.concat(k))), (n) => '国师拟改 ' + n + ' 处')], g.fields.length, grid, '别处凭编号认它，另有程序与修史的自记。一般不用动');
    return h('section.ws-grp', { dataset: { grp: g.id } }, titled ? h('h4', g.title, h('small', cnt(g.fields.length))) : null, grid);
  });
  if (read) return out;
  const suggest = new Set();
  for (const g of (Object.hasOwn(FIELD_GROUPS, groupKey) && FIELD_GROUPS[groupKey]) || []) g.fields.forEach((f) => suggest.add(f));
  const sample = {};
  for (const s of siblings.slice(0, 60)) if (isPlain(s)) for (const k of Object.keys(s)) { suggest.add(k); if (!(k in sample)) sample[k] = s[k]; }
  out.push(h('div.ws-addf', addField(ctx, segs, item, { suggest: [...suggest], sample })));
  return out;
}

// 国师要添、还没落的一条：照样分组排开，字是朱的，只看不改（s：agent/onpage.js 的一处）
export const freshForm = (ctx, s, groupKey) => entityForm(Object.assign({}, ctx, { doc: { scenario: s.row.here.sc }, yi: null }), s.row.here.segs, s.row.hunk.after, { groupKey, read: true });

// 这一条分了哪几节（题头下的小目照它）；只有一节的不分。fields：这一节收着哪几项
export function sectionsOf(groupKey, item) {
  const secs = groupFields(groupKey, item).filter((g) => !g.fold && g.title);
  return secs.length > 1 ? secs.map((g) => ({ id: g.id, title: g.title, fields: g.fields })) : [];
}

// 折起的一组（编号与注记）：点开才见，开合记在 ui.open
export function foldGroup(ctx, key, title, n, body, note = '') {
  const open = opened(ctx);
  const det = h('details.ws-grp.fold', { open: open && open.has(key) ? true : null },
    h('summary', h('b', title), h('small', cnt(n) + ' 项' + (note ? ' · ' + note : ''))), body);
  det.addEventListener('toggle', () => { if (!open) return; if (det.open) open.add(key); else open.delete(key); });
  return det;
}

// ---------- 添字段 ----------
// 点开一张单子：同列别的条目有、这一条没有的，按中文名挑，跟一句做什么用；也认英文键名（模组自己加的）。
// label：钮上的字，或叫开它的那枚钮；suggest 不给就照同一位置别处写过的；before：落笔之前先做什么（折着的一块先展开）
export function addField(ctx, segs, obj, { label = '＋ 添字段', suggest = null, sample = null, before = null } = {}) {
  const sc = ctx.doc.scenario;
  const nameOf = (k) => labelAt(sc, segs.concat(k), ctx.context) || k;
  let like = sample, rows = null;
  const all = () => {
    if (rows) return rows;
    if (!suggest) like = keysAt(sc, segs);
    rows = (suggest || Object.keys(like)).filter((k) => !(k in obj) && ((ctx.ui && ctx.ui.keys) || !isMetaKey(k))).map((k) => ({ k, name: nameOf(k), note: helpOf(segs.concat(k)).note || '' }));
    return rows;
  };
  const isKey = (t) => /^[A-Za-z_$][\w$]*$/.test(t);
  const put = (k) => {
    if (!isKey(k) && !all().some((r) => r.k === k)) { ctx.notice?.('认不得「' + k + '」：从单子里挑，或写英文键名'); return; }
    const actual = ctx.doc.get(segs);
    if (k in obj || (actual && typeof actual === 'object' && k in actual)) { ctx.notice?.('已有这一项：' + nameOf(k)); return; }
    const v = like && k in like ? like[k] : '';
    s.close(true);
    before?.();
    ctx.focus?.(format(segs.concat(k)));
    ctx.doc.set(segs.concat(k), Array.isArray(v) ? [] : isPlain(v) ? {} : typeof v === 'number' ? 0 : typeof v === 'boolean' ? false : '', say(ctx, segs.concat(k), '添'));
  };
  const face = typeof label === 'string' ? h('button.ws-pb.bare', { type: 'button', 'aria-haspopup': 'listbox' }, label) : label;
  const s = roster(face, {
    hint: () => (all().length ? '寻一项，或写英文键名' : '写英文键名'), none: (t) => (t ? '单子里没有合的；写的是英文键名就照写' : '别处也没写过别的'),
    find: (q) => { const t = fold(q); return all().filter((r) => !t || fold([r.name, r.k, r.note].join(' ')).includes(t)); },
    row: (r) => [h('b', r.name), r.note ? h('small', r.note) : null, ctx.ui && ctx.ui.keys && r.name !== r.k ? h('code', r.k) : null],
    pick: (r) => put(r.k), write: put, known: (t) => !isKey(t)
  });
  return s.el;
}

// ---------- 太大的值、原文 ----------
export function bigValue(ctx, segs, value) {
  const kb = Math.round(sizeOf(value) / 1024);
  const what = Array.isArray(value) ? '共 ' + value.length + ' 条' : Object.keys(value).length + ' 项';
  const wrap = h('div', h('span.ws-ro', what + ' · 约 ' + kb + ' KB，太大，不逐项铺开'), inside(ctx, segs),
    h('button.ws-pb.bare', { type: 'button', onclick: () => wrap.replaceChildren(rawEditor(ctx, segs, ctx.doc.get(segs), { readonly: kb > 1024 })) }, kb > 1024 ? '看原文' : '看或改原文'));
  return wrap;
}

// 原文：一段 JSON，改了点「照此改」才落到工作本
// 里头的图写成编号（〔图1·webp·约96 KB〕），不把几万字的编码摊出来；照此改时换回去
export function rawEditor(ctx, segs, value, { readonly = false, compact = false } = {}) {
  const book = createBook(), text = book.seal(JSON.stringify(value, null, 2));
  const ta = h('textarea.ws-raw', { value: text, spellcheck: 'false', readonly: readonly ? true : null, style: compact ? { minHeight: '8rem' } : null });
  const msg = h('small.ws-hint');
  const apply = h('button.ws-pb.zhu', { type: 'button', disabled: true, onclick: () => {
    let v;
    try { v = JSON.parse(ta.value); } catch (err) { msg.textContent = '不是合法的 JSON：' + err.message; msg.classList.add('bad'); return; }
    ctx.doc.set(segs, book.open(v, false).value, say(ctx, segs, '改原文'));
  } }, '照此改');
  ta.addEventListener('input', () => { apply.disabled = ta.value === text; msg.textContent = ''; msg.classList.remove('bad'); });
  return h('div', ta, readonly ? h('small.ws-hint', '只读：这一块太大，请在专门的编辑处改') : h('div.ws-pbs', { style: { marginTop: '.375rem' } }, apply, msg));
}
