// 国师席 · 折子上的一处一处怎么列、怎么落（纯逻辑，不碰界面）。
// 国师改舆图走舆图引擎：把一处州县划给别家，引擎连带改好区划账目、两家的辖地名单、公帑账，叶子上能差出几十处。
// 折子不拿这些叶子给人挑：内核把每一笔引擎命令原样交回（运行结果的 atlasWrites），这里拿它在开工时的稿上重放，一笔一条，各自取舍；
// 重放之后与草稿还差着的，才是国师另外动笔改的，照旧按条目列（align.js）。一条不舍，落下的就是那份草稿。
// 落笔也是重放：在现稿上把取了的几笔再走一遍引擎，连带的账目随取舍各归各，不会图上没划、账上划了。
import * as atlas from '../../adapter/workshop-atlas.js';
import { diff, merge, posOf, relocate } from '../model/align.js';
import { groupDiffs } from '../model/folio.js';
import { hashOf } from '../model/talk.js';
import { adminTrees, flattenTree } from '../model/dialect.js';
import { chaptersOf } from '../model/bundles.js';
import { chapterOf, pathLabel } from '../model/catalog.js';
import { format, get } from '../model/path.js';
import { hexOf, tintOps, isTint } from '../model/pigments.js';

const msg = (err) => String((err && err.message) || err || '未知错误');
const word = (v) => (typeof v === 'string' ? v.trim() : v);
const one = (table, id) => { const rows = table.get(id); return rows && rows.length === 1 ? rows[0] : null; };

// ---------- 引擎命令 ----------
// 一笔里给了几样的（归属、地名、地形；路名、驿道），拆成一样一笔：引擎分几笔改与一笔改，结果一字不差
function parts(op) {
  if (op.kind !== 'cell' && op.kind !== 'route') return [op];
  return Object.keys(op.values || {}).map((k) => Object.assign({}, op, { values: { [k]: op.values[k] } }));
}
const fieldOf = (op) => Object.keys(op.values || {})[0] || '';
// 动地界的几笔（分设、划地、并入、撤除、整幅铺图）没有「改成什么」，前后又相扣
const SHAPE = { split: '分设', annex: '划地', merge: '并入', remove: '撤除', lay: '铺图' };
// 改的是哪一处的哪一样
const slotOf = (op) => (op.kind === 'route' ? [op.kind, ...[op.id, op.to].sort(), fieldOf(op)] : [op.kind, op.id, fieldOf(op)]).join('|');
const wantOf = (op) => word(op.kind === 'circuit' ? op.name : op.kind === 'jurisdiction' ? op.circuitId || op.newCircuitId : (op.values || {})[fieldOf(op)]);
// 整幅铺图之前，图上有哪些地、归谁，区划里有哪几条、记着多少口：作者其间自己动过，看得出来
const sceneOf = (idx, sc) => hashOf(idx.cells.map((x) => [x.id, x.label, x.owner].join(' ')).concat(adminTrees(sc).flatMap((t) => flattenTree(t.nodes)).map(({ node: n }) =>
  (n ? [n.id, n.name, n.mapRegionId, n.prosperity, JSON.stringify([n.population, (n.populationDetail || {}).mouths])].join(' ') : ''))).join('\n'));
// 那一样眼下是什么（undefined：图上没有那一处）
function valueAt(idx, op, sc) {
  const c = one(idx.byId, op.id);
  if (op.kind === 'lay') return sceneOf(idx, sc);
  if (op.kind === 'cell') return c ? ({ name: c.label, ownerId: c.owner, terrain: c.r.terrain })[fieldOf(op)] : undefined;
  if (op.kind === 'circuit') { const reg = one(idx.registry, op.id); return reg ? reg.e.name : undefined; }
  if (op.kind === 'jurisdiction') return c ? c.slice.id : undefined;
  if (op.kind === 'route') { try { return atlas.route(idx, op.id, op.to)[fieldOf(op)]; } catch (_err) { return undefined; } }
  return undefined;
}
// 一笔笔往下重放时问「那一样眼下是什么」：开工时就有的照开工时的；前面几笔刚立的州县，照走到这一步的稿子
function gauge(root) {
  const first = atlas.index(root);
  let at = root, idx = first;
  return { first, value(op, now) {
    const v = valueAt(first, op, root);
    if (v !== undefined || now === root || wantOf(op) === undefined) return v;
    if (at !== now) { at = now; idx = atlas.index(now); }
    return valueAt(idx, op, now);
  } };
}
// 同一处的同一样改过几回，只留最后一回。动过地界的一笔不少；整幅重铺过的，在它之前的都不作数了
function lastOnly(ops) {
  const lay = ops.map((op) => op.kind).lastIndexOf('lay');
  if (lay > 0) return ops.slice(lay);
  if (ops.some((op) => SHAPE[op.kind])) return ops;
  const at = new Map(ops.map((op, i) => [slotOf(op), i]));
  return ops.filter((op, i) => at.get(slotOf(op)) === i);
}

// 折子上怎么说这一笔：哪一处、哪一样、改前改后（名目都照开工时的叫法，好认；刚立的照立它时的名字）。
// was：改前是什么；note：动地界的一笔说成的一句；born：这几笔里新立的（编号 → 名字）
function sayOf(before, after, op, was, note, born) {
  const at = (id) => { const x = one(before.byId, id) || (born.has(id) ? null : one(after.byId, id)); return x ? x.label : born.get(id) || id; };
  const place = at(op.id), v = wantOf(op);
  const faction = (id) => (after.factions.get(id) || before.factions.get(id) || {}).name || (before.realms.get(id) || {}).label || '未归属';
  const circuit = (id) => (after.circuits.get(id) || before.circuits.get(id) || {}).label || '未编省道';
  switch (op.kind + '.' + fieldOf(op)) {
    case 'cell.name': return { place, what: '地名', before: was, after: v };
    case 'cell.ownerId': return { place, what: '归属', before: faction(was), after: faction(v) };
    case 'cell.terrain': return { place, what: '地形', before: atlas.terrainLabel(was) || '未登记', after: atlas.terrainLabel(v) };
    case 'circuit.': return { place: String(was || op.id), what: '省道名', before: was, after: v };
    case 'jurisdiction.': return { place, what: '所属省道', before: circuit(was), after: circuit(v) };
    case 'route.name': return { place: place + ' — ' + at(op.to), what: '路名', before: was || '（无名）', after: v || '（无名）' };
    case 'route.hasPostRoad': return { place: place + ' — ' + at(op.to), what: '驿道', before: was ? '有' : '无', after: v ? '有' : '无' };
    default: return { place: op.kind === 'lay' ? '全图' : place, what: SHAPE[op.kind] || '改动', note };
  }
}
// 图上动到哪几处，圈出来看用（atlas/marks.js 的 rows）：州县的编号（id：分设出的、并进去的那一处），省道更名记那一道，路记两头，铺图是整幅
function reach(op, id) {
  if (op.kind === 'lay') return { whole: true };
  if (op.kind === 'circuit') return { circuit: op.id };
  const cells = [...new Set([op.id, op.to, op.into, id].filter(Boolean))];
  return op.kind === 'route' ? { cells, road: true } : { cells };
}
// 在图上是哪儿：省道指它的登记，其余指那处州县
function posAt(root, idx, op, id) {
  if (op.kind === 'circuit') { const reg = one(idx.registry, op.id); return posOf(root, reg ? [idx.field, 'circuitRegistry', reg.i] : [idx.field]); }
  const c = op.kind === 'lay' ? null : one(idx.byId, id || op.id) || one(idx.byId, op.into), field = idx.field || 'map';   // 还没有图的卷，图记在 map
  return posOf(root, c ? [field, 'regions', c.i] : [field]);
}

// 在 ground 上依次重放 → { next, entries }；有一笔走不通就抛
function replay(ground, ops) {
  const seen = gauge(ground), before = seen.first, now = new Map(), born = new Map(), done = [];
  let next = ground;
  for (const op of ops) {
    const slot = slotOf(op), want = wantOf(op), first = seen.value(op, next);
    if (want !== undefined && want === (now.has(slot) ? now.get(slot) : first)) continue;   // 绕了一圈又改回原样
    const p = atlas.plan(next, op);
    next = p.next;
    now.set(slot, want);
    if (op.kind === 'split') born.set(p.id, op.name);
    done.push({ op, first, note: p.brief || p.detail, id: p.id });
  }
  const after = done.length ? atlas.index(next) : before;
  return { next, entries: done.map(({ op, first, note, id }) => {
    const at = posAt(ground, before, op);
    return Object.assign({ type: 'atlas', path: at.segs.join('.'), at, to: posAt(next, after, op, id), op, first, reach: reach(op, id) }, sayOf(before, after, op, first, note, born));
  }) };
}

// ---------- 列 ----------
// 要先有了它们，引擎那几笔才走得通：州县要划给的新势力，势力的编号名称，引擎动手前要核的治所、驻地编号。
// 改归属、改名、改隶时引擎从不改这几样，所以一定是国师另外动的笔；先并进去再重放。
// 分设、划地、并入却会随手改治所、改驻地：有这几种的，先并的只到势力为止；余下的重放一遍再看，还差着的才是国师动的笔
const BEFORE = {
  factions: new Set(['id', 'stableId', 'key', 'sid', 'name', 'color']),
  adminHierarchy: new Set(['capitalChildId']),
  characters: new Set(['regionId', 'mapRegionId', 'locationId', 'dispersed']),
  military: new Set(['regionId', 'mapRegionId', 'garrisonRegionId', 'dispersed']),
  cities: new Set(['regionId', 'mapRegionId'])
};
// 势力的辖地名单。只换了先后的，是引擎随手排的，不算谁动的笔
const FACTION_LISTS = ['territories', 'provinceIds', 'territory'];
const reshuffled = (d) => d.type === 'changed' && d.at.segs[0] === 'factions' && FACTION_LISTS.includes(d.at.segs[2]) && Array.isArray(d.before) && Array.isArray(d.after)
  && JSON.stringify(d.before.slice().sort()) === JSON.stringify(d.after.slice().sort());
function firstOf(base, draft, ops) {
  // 要接州县的势力（在草稿里是第几方）→ 经这几笔归到它名下的州县（名目与编号）
  const heirs = new Map();
  try {
    const a = atlas.index(base), b = atlas.index(draft);
    const wins = (op) => (op.kind === 'lay' ? op.places.map((p) => [p.id, p.ownerId, p.name]) : op.kind === 'split' ? [[op.newId, (one(b.byId, op.newId) || {}).owner, op.name]] : fieldOf(op) === 'ownerId' ? [[op.id, op.values.ownerId]] : []);
    for (const [id, owner, name] of ops.flatMap(wins)) {
      const f = b.factions.get(owner), c = f && one(b.byId, id);
      if (!f) continue;
      if (!heirs.has(f.i)) heirs.set(f.i, new Set());
      if (name) heirs.get(f.i).add(id).add(name);
      if (c && c.owner === f.id) for (const k of [c.id, c.label, (one(a.byId, id) || c).label]) heirs.get(f.i).add(k);
    }
  } catch (_err) { /* 索引读不了：重放那一步会说 */ }
  const pick = (sc) => Object.fromEntries(Object.keys(BEFORE).filter((k) => sc[k] !== undefined).map((k) => [k, sc[k]]));
  return diff(pick(base), pick(draft)).filter((d) => {
    const segs = d.to.segs, won = d.type === 'added' && d.item && segs[0] === 'factions' && segs.length === 2 && heirs.get(segs[1]);
    if (!won) return d.type === 'changed' && BEFORE[segs[0]].has(segs[segs.length - 1]) && (segs[0] !== 'factions' || segs.length === 3);
    // 新添的势力，名单上先不列那几处：重放到哪一笔，引擎添上哪一处。没取的那几笔，名单上也就没有
    d.after = Object.assign({}, d.after);
    for (const k of FACTION_LISTS) if (Array.isArray(d.after[k])) d.after[k] = d.after[k].filter((x) => !won.has(x));
    return true;
  });
}

// 名旁跟着的编号（统帅与统帅编号、成员与成员编号）：国师连名带号一并改的，折子上是一处，一同取舍——只取一样，名与号就对不上了。
// → Map：编号那一处 → 名那一处（都是在 entries 里的第几处）
function pairsOf(entries) {
  const plain = (d) => d.type !== 'atlas' && !d.item, at = new Map(), out = new Map();
  entries.forEach((d, i) => { if (plain(d)) at.set(format(d.to.segs), i); });
  entries.forEach((d, i) => {
    const m = plain(d) && /^(.+?)Id(s?)$/.exec(String(d.to.segs[d.to.segs.length - 1]));
    if (!m) return;
    const main = (m[2] ? [m[1] + 's', m[1] + 'Names', m[1]] : [m[1]]).map((k) => at.get(format(d.to.segs.slice(0, -1).concat(k)))).find((j) => j !== undefined);
    if (main !== undefined) out.set(i, main);
  });
  return out;
}
// 铺图之前，国师自己先手写了几条区划的：铺的时候照名字认了它们，在原稿上重放却另立了新的，两份区划对不上。
// 那样的几处差别不拿来给人挑，都跟着铺图那一笔走
function wovenOf({ entries }, pairs) {
  const at = entries.findIndex((d) => d.type === 'atlas' && d.op.kind === 'lay');
  if (at < 0) return pairs;
  const { places, circuits } = entries[at].op, ids = new Set([...places, ...circuits].map((x) => x.id)), tree = (d) => d.type !== 'atlas' && ['adminHierarchy', entries[at].at.segs[0]].includes(d.to.segs[0]);
  const odd = (d) => (d.type === 'removed' ? d.item && ids.has(d.before.id) : d.type === 'changed' && d.at.segs[d.at.segs.length - 1] === 'id' && ids.has(d.before));   // 重放出来的那一条，草稿里换了别的编号
  if (entries.some((d) => tree(d) && odd(d))) entries.forEach((d, i) => { if (tree(d)) pairs.set(i, at); });
  return pairs;
}
// 后面的几处靠着前面刚立的州县、省道：舍了那一笔，它们没处落；取了它们，那一笔也得取。
// → Map：第几处 → 它靠着的几处（Set）。靠着：写在那一处名下，或提到它的编号
function leansOf({ entries, pairs, ground }) {
  const made = new Map(), out = new Map();
  entries.forEach(({ type, op }, i) => {
    if (type === 'atlas' && op.kind === 'lay') {   // 原先图上就有的（编号沿用着）不算新立
      const was = atlas.index(ground);
      for (const x of op.places) if (!was.byId.has(x.id)) made.set(x.id, i);
      for (const x of op.circuits) if (!was.registry.has(x.id)) made.set(x.id, i);
    }
    if (type === 'atlas' && op.kind === 'split' && op.newId) { made.set(op.newId, i); made.set('div-' + op.newId, i); }
    if (type === 'atlas' && op.newCircuitId) made.set(op.newCircuitId, i);
  });
  if (!made.size) return out;
  entries.forEach((d, i) => {
    const said = JSON.stringify(d.type === 'atlas' ? [d.op.id, d.op.to, d.op.into, d.op.circuitId] : [d.to.keys.map((k) => (k ? k.slice(k.indexOf(':') + 1) : k)), d.after === undefined ? null : d.after]);
    const on = new Set([...made].filter(([id, j]) => j !== i && pairs.get(i) !== j && said.includes(JSON.stringify(id))).map(([, j]) => j));
    if (on.size) out.set(i, on);
  });
  // 连名带号的一处，靠着谁两样都算
  for (const [i, main] of pairs) { const on = new Set([...(out.get(i) || []), ...(out.get(main) || [])]); if (on.size) { out.set(i, on); out.set(main, on); } }
  return out;
}
// 折子上有几处（跟着名走的编号不另算）；off：舍掉的
export const spotsOf = (work, off = null) => work.entries.reduce((n, _d, i) => n + (work.pairs.has(i) || (off && off.has(i)) ? 0 : 1), 0);

// base：开工时的稿；draft：国师的草稿；log：这份草稿上记下的各批舆图改动（{ ops, reason }，依先后）。
// → { entries, first, maps, rest, whole, base, draft, ground, after, seen, pairs, leans }：entries 是折子上的一处一处，
// 先是先决的几处（first），再是舆图的几笔（maps），后是其余（rest，相对 seen 而言）；pairs、leans 见上。
// 舆图的一笔：{ type: 'atlas', op, at, to, path, place, what, before, after, note, first, reach, reason 国师说的为什么 }；其余见 align.js 的 diff。
// whole：那几笔重放不出来（与别的改动缠在一处），只好照叶子列，且要整份取舍
export function layOut(base, draft, log) {
  const work = spread(base, draft, log);
  work.pairs = wovenOf(work, pairsOf(work.entries));
  work.leans = leansOf(work);
  return work;
}
function spread(base, draft, log) {
  const why = new Map(), all = (log || []).flatMap((w) => ((w && w.ops) || []).flatMap(parts).map((op) => { why.set(op, w.reason); return op; }));
  if (all.length) {
    const wanted = firstOf(base, draft, all), moved = all.some((op) => SHAPE[op.kind]);
    let first = [], ground = base;
    const run = (ops) => { try { return replay(ground, ops); } catch (_err) { return null; } };
    const lay = (list) => { first = list; ground = list.length ? merge(base, list).next : base; return run(all); };
    // 国师另外动的笔，是拿他走过的每一笔（full）重放之后还差着的。列给人看、落笔重放的，同一处来回改过的只算最后一回（short）：
    // 引擎来回改时留下的碎痕（多出的归属字段、换了先后的名单）不是谁动的笔，不列也不落
    const last = lastOnly(all), full = (moved && lay(wanted.filter((d) => d.at.segs[0] === 'factions'))) || lay(wanted), short = last.length < all.length ? run(last) : full, seen = full || short;
    if (seen) {
      const rest = diff(seen.next, draft).filter((d) => !reshuffled(d)), r = short && (short === seen || !merge(short.next, rest).conflicts.length) ? short : seen;
      for (const d of r.entries) d.reason = why.get(d.op);
      return { entries: [...first, ...r.entries, ...rest], first, maps: r.entries, rest, whole: false, base, draft, ground, after: r.next, seen: seen.next };
    }
  }
  const rest = diff(base, draft);
  return { entries: rest, first: [], maps: [], rest, whole: all.length > 0, base, draft, ground: base, after: base, seen: base };
}

// 引擎随着图一并改好了哪些（给人看的一句）
function sequels(work) {
  const hunks = diff(work.ground, work.after);
  const count = (top, depth) => new Set(hunks.filter((d) => d.at.segs[0] === top).map((d) => d.at.segs.slice(0, depth).join('.'))).size;
  return [count('adminHierarchy', 1) && '区划账目', count('populationConfig', 1) && '户口总册', count('fiscalConfig', 1) && '税目与地方开支', count('factions', 1) && '势力辖地名单', count('publicTreasuryConfig', 1) && '公帑账',
    count('officeTree', 1) + count('officeRegistryByFaction', 1) && '官制里的治所', count('postSystem', 1) && '驿路', count('externalForces', 1) && '外邦记述',
    count('characters', 2) && count('characters', 2) + ' 个人物的所在', count('military', 3) && count('military', 3) + ' 支驻军的驻地', count('cities', 2) && count('cities', 2) + ' 座城'].filter(Boolean);
}

// ---------- 账上怎么记舆图的几笔 ----------
// 记账记的是前后两份实际差了哪些（撤回照它反着并）。经舆图引擎落的，连带改好的账目也在里头：那几样标上 by: 'atlas'，
// 给人看的另记一份（图上哪一处、改了哪一样、随着改好了什么）——改动账摊开一笔时，照折子的样子摆，不摊那些连带的叶子。国师自己动的几处，折子上写着的缘由也抄过来。
// 换旗色连带改的（dye）也一样标着、不摊。
// → { atlas, also }；work、taken 见 land；diffs 是记账要记的那几样（就地标记）
const seatOf = (d) => { const p = d.type === 'removed' ? d.at : d.to; return JSON.stringify(p.segs.map((s, i) => p.keys[i] || s)); };   // 说的是哪一处
export function mapsOf(work, taken, diffs) {
  const maps = work.maps.filter((d) => taken.has(d));
  const own = new Map([...taken].filter((d) => d.type !== 'atlas').map((d) => [seatOf(d), d]));
  for (const d of diffs) { const mine = own.get(seatOf(d)); if (mine) { if (mine.why && mine.why.length) d.why = mine.why; } else if (maps.length || isTint(d.to.segs)) d.by = 'atlas'; }
  return maps.length ? { atlas: maps.map(({ type, at, to, place, what, before, after, note, reach, why }) => ({ type, at, to, place, what, before, after, note, reach, why })), also: sequels(work) } : null;
}
// 账上的一笔 → 照它摆折子用的（groupsOf 收的那一份）；before、after：它落下前后的两份稿
export function workOf(row, before, after) {
  const rest = row.diffs.filter((d) => d.by !== 'atlas'), maps = row.atlas || [];
  return { entries: [...maps, ...rest], first: [], maps, rest, whole: false, base: before, draft: after, seen: before, also: row.also || [], pairs: pairsOf([...maps, ...rest]) };
}

// 折子上的组（形状见 folio.js 的 groupDiffs，行里的 idx 是它在 work.entries 里的第几处；idxs：一同取舍的各处，它自己在头一个）。
// 舆图的几笔自成一组，行里另有 place、what；同一个条目先后两截都有改动的并成一组
export function groupsOf(work) {
  const before = groupDiffs(work.first, work.base, work.draft), rest = groupDiffs(work.rest, work.seen, work.draft);
  const out = before.slice(), base = work.first.length;
  if (work.maps.length) {
    const top = work.maps[0].at.segs[0];
    out.push({ key: '', top, kind: 'atlas', chapter: chapterOf(top), entity: false, noun: '舆图', title: '舆图', name: '', of: '', status: 'changed', atlas: true, also: work.also || sequels(work), pos: work.maps[0].at,
      rows: work.maps.map((d, i) => ({ idx: base + i, type: 'atlas', label: d.place + ' · ' + d.what, place: d.place, what: d.what, before: d.before, after: d.after, note: d.note, hunk: d })) });
    for (const r of out[out.length - 1].rows) r.held = [...(work.leans || [])].filter(([i, on]) => on.has(r.idx) && !work.pairs.has(i)).length;   // 有几处靠着它
  }
  for (const g of rest) {
    for (const r of g.rows) r.idx += base + work.maps.length;
    const same = g.seat && before.find((x) => x.seat === g.seat);
    if (same) same.rows.push(...g.rows); else out.push(g);
  }
  const tail = new Map();
  for (const [i, main] of work.pairs) { if (!tail.has(main)) tail.set(main, []); tail.get(main).push(i); }
  out.forEach((g, i) => {
    g.key = String(i);
    g.rows = g.rows.filter((r) => !work.pairs.has(r.idx));
    for (const r of g.rows) r.idxs = [r.idx, ...(tail.get(r.idx) || [])];
  });
  return out;
}

// 一处改动的记认：两份折子里是不是同一处、同一个改法（上一份里舍掉的，下一份里仍旧舍着）
export const signOf = (d) => JSON.stringify(d.type === 'atlas' ? [d.op] : [d.type, d.to.segs.map((s, i) => d.to.keys[i] || s), d.after]);
// 取了的几处动了谁，照折子上的先后，一个条目一个：[{ op: 'add' | 'chg' | 'rm', top, noun, name, to }]；舆图的一处州县一个。
// to：落下之后在哪儿（relocate 据此在现稿里找；删了的没有）
export function touchedBy(work, take) {
  const out = new Map();
  for (const { g, row } of chaptersOf(groupsOf(work)).flatMap((c) => c.units).flatMap((u) => u.rows)) {
    if (out.has(g) || !take(work.entries[row.idx], row.idx)) continue;
    out.set(g, { op: { added: 'add', removed: 'rm' }[g.status] || 'chg', top: g.top, noun: g.noun, name: g.name || g.title, to: g.atlas ? work.entries[row.idx].to : g.to });
  }
  return [...out.values()];
}

// 一处叫什么（没落成时点名用）
export const labelOf = (work, d) => (d.type === 'atlas' ? d.place + ' · ' + d.what
  : d.type === 'added' ? pathLabel(work.draft, d.to.segs) : pathLabel(work.first.includes(d) ? work.base : work.seen, d.at.segs));

// ---------- 落 ----------
// 换了旗色的几方，舆图自带的那几份一并换（pigments.js tintOps：游戏的舆图先读那几份），不然开局后图上还是旧色。国师只改势力条目那一处
function dye(sc, hunks) {
  const out = [];
  for (const d of hunks) {
    const [top, , key] = d.to.segs, hex = !d.item && d.type !== 'removed' && top === 'factions' && key === 'color' && d.to.segs.length === 3 && hexOf(d.after), at = hex ? relocate(sc, d.to) : [];
    if (at.length === 3) for (const { segs, value } of tintOps(sc, at[1], hex).slice(1)) { const was = get(sc, segs), pos = posOf(sc, segs); if (was !== value) out.push({ type: 'changed', at: pos, to: pos, before: was, after: value }); }
  }
  return out;
}
// 把几处（work 的 first、maps、rest）并到现稿上：先决的几处 → 舆图的几笔依次重放 → 其余。live 一字不动。
// → { next, tops, conflicts: [{ hunk, why, note }] }：tops 是动到的顶层键；why 见 align.js 的 merge，另有 'atlas'：引擎不收（note 是它说的缘故）
export function onto(live, { first, maps, rest }) {
  const tops = new Set(first.concat(rest).map((d) => d.at.segs[0]));
  let { next, conflicts } = merge(live, first);
  if (maps.length) {
    const seen = gauge(next), now = new Map();
    for (const d of maps) {
      const slot = slotOf(d.op), want = wantOf(d.op), again = now.has(slot), v = again ? now.get(slot) : seen.value(d.op, next);
      if (want !== undefined && v === want) continue;   // 作者自己已经改成这样
      const born = v !== undefined && d.op.kind !== 'lay' && valueAt(seen.first, d.op) === undefined;   // 这一回刚立的，作者没处先改它
      if (!again && !born && v !== d.first) { conflicts.push({ hunk: d, why: v === undefined ? 'gone' : 'changed' }); continue; }
      try {
        const p = atlas.plan(next, d.op);
        next = p.next;
        now.set(slot, want);
        for (const segs of p.paths) tops.add(segs[0]);
      } catch (err) { conflicts.push({ hunk: d, why: 'atlas', note: msg(err) }); }
    }
  }
  const b = merge(next, rest);
  return { next: b.next, tops, conflicts: conflicts.concat(b.conflicts) };
}
// 取了的几处（taken：entries 里的那几项，Set）落进现稿；换了旗色的，图上一并换
export function land(live, work, taken) {
  const mine = (list) => list.filter((d) => taken.has(d)), first = mine(work.first), rest = mine(work.rest);
  const r = onto(live, { first, maps: mine(work.maps), rest }), dyed = dye(r.next, first.concat(rest));
  for (const d of dyed) r.tops.add(d.at.segs[0]);
  if (dyed.length) r.next = merge(r.next, dyed).next;
  return r;
}
