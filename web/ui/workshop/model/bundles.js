// 剧本工坊 · 折子上一件一件怎么摆（纯逻辑）。folio.js 归出来的是一条一组；人看的时候：
// 整条添的、删的各是一张小传；只改了一处的，一行说完；改了几处的，一组几行；
// 几条东西改的是同一样、改法也一致的，并成一捆，名字一枚一枚排开——阉党二十一人的忠诚都改为 15，是一句话，不是二十一行。
import { chapterById, CHAPTERS } from './catalog.js';
import { isPicture } from './pictures.js';

const BUNDLE = 3;    // 改法一致的，够这么多条才并
const EACH = 4;      // 各改各的（同一样东西，每条只改了这一处），够这么多条也并，枚上写清各自的改前改后
const PICTURES = 2;  // 换图的够两条就并：一幅幅排开看，不一件占一行
const SHORT = 14;
const len = (s) => Array.from(s).length;
const isFlat = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number');
// 一行里说得完的
export const isShort = (v) => v == null || typeof v === 'number' || (typeof v === 'string' && len(v) <= SHORT && !v.includes('\n')) || (isFlat(v) && len(v.join('、')) <= SHORT);
const isDrawn = (r) => isPicture(r.after) || isPicture(r.before);   // 换上、去掉一张图
export const deltaOf = (r) => (typeof r.before === 'number' && typeof r.after === 'number' ? Number((r.after - r.before).toFixed(6)) : null);

// 一处改动能归到哪几种「改法」：改成同一个值、加减同一个数；名目列要添去的一样；去掉的看是哪一样
function methodsOf(g, r) {
  if (r.note || !isShort(r.before) || !isShort(r.after)) return [];
  const field = [g.top, g.kind, r.label].join('|') + '|';
  if (r.list) return [field + 'list' + JSON.stringify([r.before, r.after])];
  if (r.type === 'removed') return [field + 'drop'];
  const by = deltaOf(r), to = field + 'to' + JSON.stringify(r.after);
  return by ? [to, field + 'by' + by] : [to];
}

// 一条东西要么整条在捆里，要么整条自成一组：它的每一处都得归进够数的捆，有一处归不进，它就退出来，别的再数一遍
function bundlesOf(groups) {
  let pool = groups.filter((g) => g.entity && g.status === 'changed' && g.rows.every((r) => methodsOf(g, r).length));
  for (;;) {
    const size = new Map();
    for (const g of pool) for (const r of g.rows) for (const m of methodsOf(g, r)) size.set(m, (size.get(m) || 0) + 1);
    const packs = new Map(), out = new Set();
    for (const g of pool) {
      for (const row of g.rows) {
        const m = methodsOf(g, row).filter((x) => size.get(x) >= BUNDLE).sort((a, b) => size.get(b) - size.get(a))[0];
        if (!m) { out.add(g); continue; }
        if (!packs.has(m)) packs.set(m, []);
        packs.get(m).push({ g, row });
      }
    }
    for (const list of packs.values()) if (list.length < BUNDLE) for (const x of list) out.add(x.g);
    if (!out.size) return [...packs.values()];
    pool = pool.filter((g) => !out.has(g));
  }
}
// 一捆怎么说：drawn：各换了图（换上的、去掉的）；how：'same' 改前改后都一样｜'to' 改成同一个值｜'by' 加减同一个数｜'list' 添去同几样｜'drop' 都去掉了｜'each' 各改各的
function packOf(rows, each) {
  const { g, row } = rows[0], every = (f) => rows.every((x) => JSON.stringify(f(x.row)) === JSON.stringify(f(row)));
  const how = each ? 'each' : row.list ? 'list' : row.type === 'removed' ? 'drop' : every((r) => [r.before, r.after]) ? 'same' : every((r) => r.after) ? 'to' : 'by';
  return { kind: 'bundle', top: g.top, noun: g.noun, atlas: !!g.atlas, label: row.label, how, rows, drawn: how === 'each' && isDrawn(row), by: how === 'by' ? deltaOf(row) : null,
    before: how === 'same' || how === 'list' ? row.before : undefined, after: how === 'same' || how === 'list' || how === 'to' ? row.after : undefined };
}

// groups：一条一组（同一章的）→ 依次怎么摆：[{ kind: 'entry' | 'single' | 'group' | 'bundle', … }]。删去的在前（最该先看见，也最短），新添的在后（最占地方）
export function unitsOf(groups) {
  const first = new Map(), units = [];
  groups.forEach((g, i) => first.set(g, i));
  const packed = new Set(), put = (rows, each) => { for (const x of rows) packed.add(x.g); units.push(Object.assign(packOf(rows, each), { at: first.get(rows[0].g) })); };
  for (const rows of bundlesOf(groups)) put(rows, false);
  const lone = new Map();
  for (const g of groups) {
    if (packed.has(g) || !g.entity || g.status !== 'changed' || g.rows.length !== 1 || !(isDrawn(g.rows[0]) || methodsOf(g, g.rows[0]).length) || g.rows[0].list || g.rows[0].type === 'removed') continue;
    const k = [g.top, g.kind, g.rows[0].label, isDrawn(g.rows[0])].join('|');
    if (!lone.has(k)) lone.set(k, []);
    lone.get(k).push({ g, row: g.rows[0] });
  }
  for (const rows of lone.values()) if (rows.length >= (isDrawn(rows[0].row) ? PICTURES : EACH)) put(rows, true);
  for (const g of groups) if (!packed.has(g)) units.push({ kind: g.status !== 'changed' ? 'entry' : g.rows.length === 1 ? 'single' : 'group', g, rows: g.rows.map((row) => ({ g, row })), at: first.get(g) });
  const rank = (u) => (u.kind !== 'entry' ? 1 : u.g.status === 'removed' ? 0 : 2);
  return units.sort((a, b) => rank(a) - rank(b) || a.at - b.at);
}

// 舆图的几笔拆成一处州县一组：同一处改了两样的不散开
function cellsOf(g) {
  const by = new Map();
  for (const r of g.rows) {
    const k = r.note ? '#' + r.idxs[0] : r.place;
    if (!by.has(k)) by.set(k, { top: g.top, kind: 'atlas', atlas: true, entity: true, status: 'changed', noun: '', name: r.place, title: r.place, pos: null, rows: [] });
    by.get(k).rows.push(Object.assign({}, r, { label: r.what }));
  }
  return [...by.values()];
}

// 折子分章：[{ id, title, units, rows, also }]，次序同章轨。rows：这一章有哪几行（章名旁的勾管它们）；also：随着图一并改好的
export function chaptersOf(groups) {
  const order = CHAPTERS.map((c) => c.id).concat('misc'), by = new Map();
  for (const g of groups) { if (!by.has(g.chapter)) by.set(g.chapter, []); by.get(g.chapter).push(g); }
  return [...by.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([id, list]) => {
    const units = [...list.filter((g) => g.atlas).flatMap((g) => unitsOf(cellsOf(g))), ...unitsOf(list.filter((g) => !g.atlas))];
    return { id, title: (chapterById(id) || {}).short || '', units, rows: list.flatMap((g) => g.rows), also: list.flatMap((g) => g.also || []) };
  });
}
