// 剧本工坊 · 验收（纯逻辑）：差事单上一件事办没办成，照稿子上的实数看，不凭国师自己说。
// 国师开列差事时，每一件用 accept 写明办成了稿子上该是什么样（内核 todoWrite 收着）；read 把它读成条目，scale(稿子).weigh 照那份稿子核一条，
// say、gap 说给人看，tell 说给国师听。读成的条目是一份平常的数据，随差事单存得下来，离了开工时的那份稿子也核得了。
// 一条：{ in 哪一类条目（没有的，就是整卷的几样）, names 指名的几条, where 哪些算数, have 每条还要有什么（键可带点）,
//        way: 'each' 指名的条条都合 | 'all' 合 where 的条条都合 | 'more' 比开工多 n 条 | 'least' 至少 n 条 | 'none' 一条不许有,
//        n, from 开工时合的有几条, len 开工时这张表一共几条, was 开工时各条的样子（要「改过」的才记）, idle 开工前就合着的（证明不了什么，只防着改坏） }
import { parse, get, resolve } from './path.js';
import { labelAt, entityNoun, entityTitle, topTitle, pathLabel, expectedShape } from './catalog.js';
import { valueName } from './naming.js';
import { nameOfId } from './known.js';
import { linkOf, linkAt, rosterOf, LINK_NOUN } from './links.js';
import { adminTrees, flattenTree } from './dialect.js';
import { PROSE_KEYS } from './asks.js';
import { hashOf } from './talk.js';

export const MOST = 5;                 // 一件差事至多几条
const NAMES = 40, WAS = 60;            // 一条里至多指名几位、记几条开工时的样子

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const own = (o, k) => Object.hasOwn(o, k);
const tight = (v) => String(v).replace(/\s+/g, '');
const list = (names, n, unit) => names.slice(0, n).join('、') + (names.length > n ? '等 ' + names.length + ' ' + unit : '');

// ---------- 哪一类条目 ----------
// 官职、区划、州县不在一张平表上，各有各的数法；别的照路径取。国师用中文称的、写了所在那棵树的，也认
const TROOPS = 'military.initialTroops';
const SAME = {
  officeTree: 'positions', offices: 'positions', office: 'positions', 官制: 'positions', 官署: 'positions', 官职: 'positions', 职位: 'positions',
  adminHierarchy: 'divisions', adminDivisions: 'divisions', 行政区划: 'divisions', 区划: 'divisions',
  map: 'cells', mapData: 'cells', 'map.regions': 'cells', 'mapData.regions': 'cells', regions: 'cells', 舆图: 'cells', 地块: 'cells', 州县: 'cells',
  military: TROOPS, troops: TROOPS, armies: TROOPS, initialTroops: TROOPS, 兵马: TROOPS, 部队: TROOPS, 军队: TROOPS,
  人物: 'characters', 势力: 'factions', 党派: 'parties', 阶层: 'classes', 家族: 'families', 关系: 'relations', 事件: 'events', 器物: 'items', 城池: 'cities', 变量: 'variables'
};
const NOUN = { positions: '官职', cells: '州县' };
const UNIT = { characters: '位', factions: '方', parties: '个', classes: '个', families: '家', events: '件', rigidHistoryEvents: '件', items: '件', cities: '座', openingLetters: '封',
  [TROOPS]: '支', positions: '个', divisions: '处', cells: '处' };
const nounOf = (kind) => NOUN[kind] || entityNoun(String(parse(kind).filter((s) => typeof s === 'string').pop()));
const unitOf = (kind) => UNIT[kind] || '条';
// 这一类里随便一条在卷里的位置：给字段称名用
const PLACE = { positions: ['officeTree', 0, 'positions', 0], divisions: ['adminHierarchy', 'player', 'divisions', 0], cells: ['map', 'regions', 0] };
const placeOf = (kind) => PLACE[kind] || parse(kind).concat(0);
// 不记在那一条自己身上的几样（见下 more）怎么称
const ASIDE = { positions: { dept: '官署', office: '官署', faction: '所属势力' }, divisions: { faction: '所属势力' }, cells: { owner: '归属', faction: '归属', circuit: '省道' } };

// 每一条：{ node 本文, segs 在哪儿, name, more 不在它身上、却归它的几样（任一个对得上就算，头一个是它的叫法） }
// 一张平表，或分着种类放的几张（绍宋的事件、变量）；夹着单样字段的，是一块设定，不是条目
const lists = (v, segs) => (Array.isArray(v) ? [[v, segs]] : isPlain(v) && Object.values(v).every((x) => x !== null && typeof x === 'object') ? Object.keys(v).filter((k) => Array.isArray(v[k]) && v[k].some(isPlain)).map((k) => [v[k], segs.concat(k)]) : []);
function offices(sc) {
  const out = [], pi = isPlain(sc.playerInfo) ? sc.playerInfo : {};
  const walk = (tree, segs, up, faction, depth) => {
    if (depth > 12) return;
    arr(tree).forEach((d, i) => {
      if (!isPlain(d)) return;
      const at = segs.concat(i), dept = up.concat(str(d.name)).filter(Boolean);
      arr(d.positions).forEach((p, j) => { if (isPlain(p)) out.push({ node: p, segs: at.concat('positions', j), more: { dept, office: dept, faction } }); });
      walk(d.subs, at.concat('subs'), dept, faction, depth + 1);
    });
  };
  walk(sc.officeTree, ['officeTree'], [], [pi.factionName, pi.factionId], 0);
  arr(sc.factions).forEach((f, i) => { if (isPlain(f)) walk(f.officeTree, ['factions', i, 'officeTree'], [], [f.name, f.id], 0); });
  return out;
}
function cellRows(sc, atlas) {
  const field = atlas.mapsOf(sc)[0];
  return !field ? [] : atlas.index(sc, field).cells.map((c) => {
    const owner = [c.realm.label, c.owner];
    return { node: c.r, name: c.label, segs: [field, 'regions', c.i], more: { owner, faction: owner, circuit: [c.slice.label, c.slice.id], terrain: [atlas.terrainLabel(c.r.terrain), c.r.terrain] } };
  });
}
function rowsOf(sc, kind, atlas) {
  if (kind === 'cells') return atlas ? cellRows(sc, atlas) : [];
  if (kind === 'positions') return offices(sc);
  if (kind === 'divisions') return adminTrees(sc).flatMap((t) => flattenTree(t.nodes).filter((n) => isPlain(n.node)).map((n) => ({ node: n.node, segs: parse(n.path), more: { faction: [t.factionName, t.factionId] } })));
  return lists(get(sc, kind), parse(kind)).flatMap(([l, segs]) => l.map((node, i) => ({ node: isPlain(node) ? node : { name: node }, segs: segs.concat(i) })));
}
const callsOf = (r) => [r.name, r.node.name, r.node.id, r.node.title].filter((x) => str(x)).map(tight);
const titleOf = (r) => r.name || str(r.node.name) || entityTitle(String(r.segs[0]), r.node, Number(r.segs[r.segs.length - 1]) || 0);
const keyOf = (r) => (r.segs.length ? str(r.node.id) || titleOf(r) : '');

// ---------- 一条上的一样 ----------
function valueAt(r, field) {
  if (!r.segs.length) return get(r.node, resolve(r.node, field));   // 整卷的：照路径取，路径里写着人名的也认
  let v = r.node;
  for (const k of field.split('.')) { if (v == null || typeof v !== 'object' || !own(v, k)) return undefined; v = v[k]; }
  return v;
}
// 填着的：空字、占位的话都不算；开关要是开着的
const HOLLOW = /^(?:待补充?|待定|待考|待填|未知|暂无|todo|tbd|n\/a|null|none|\.{2,}|…+|[-—]+)$/i;
const filled = (v) => (typeof v === 'string' ? !!v.trim() && !HOLLOW.test(v.trim()) : typeof v === 'number' ? Number.isFinite(v) : Array.isArray(v) ? v.length > 0 : isPlain(v) ? Object.keys(v).length > 0 : v === true);
// 多大：数就是数，文字论字数，成串的论几条
const numeric = (v) => typeof v === 'number' || (typeof v === 'string' && !!v.trim() && Number.isFinite(Number(v)));
const size = (v) => (numeric(v) ? Number(v) : typeof v === 'string' ? Array.from(tight(v)).length : Array.isArray(v) ? v.length : isPlain(v) ? Object.keys(v).length : 0);
// 大小够不够：短了是 -1，过了是 1，正合是 0
const off = (w, n) => ((own(w, 'min') && n < w.min) || (own(w, 'over') && n <= w.over) ? -1 : (own(w, 'max') && n > w.max) || (own(w, 'under') && n >= w.under) ? 1 : 0);
const print = (v) => (v === undefined ? '' : hashOf(JSON.stringify(v)));
const plainSame = (a, b) => a === b || (a != null && b != null && ![a, b].some((x) => typeof x === 'object' || typeof x === 'boolean') && tight(a) === tight(b));

// 取值上能说的几样讲究，连同各家惯用的写法；别的键是套着的下一层（{abilities:{military:{min:60}}}）
const LIMITS = { min: 'min', '>=': 'min', '≥': 'min', gte: 'min', minLength: 'min', minItems: 'min', max: 'max', '<=': 'max', '≤': 'max', lte: 'max', maxLength: 'max', maxItems: 'max',
  over: 'over', '>': 'over', gt: 'over', under: 'under', '<': 'under', lt: 'under', is: 'is', '=': 'is', '==': 'is', eq: 'is', not: 'not', '!=': 'not', ne: 'not', contains: 'contains', includes: 'contains', changed: 'changed' };
const SIZES = ['min', 'max', 'over', 'under'];
const BOUND = /^\s*(>=|<=|≥|≤|>|<)\s*(-?\d+(?:\.\d+)?)\s*[字条个]?\s*$/;   // 写成一串字的：「>=60」「≥60 字」
// → 要求；null 是认不得的写法（或套着的下一层，由 wants 拆开）
function wantOf(w) {
  if (typeof w === 'string') { const m = w.match(BOUND); return m ? { [LIMITS[m[1]]]: Number(m[2]) } : w; }
  if (!isPlain(w)) return w === undefined ? null : w;
  const said = own(w, 'op') ? { [w.op]: w.value } : w, out = {};
  for (const k of Object.keys(said)) {
    const to = own(LIMITS, k) ? LIMITS[k] : '', v = said[k], sized = SIZES.includes(to);
    if (!to || v === null || v === undefined || (sized && !numeric(v))) return null;
    out[to] = sized ? Number(v) : v;
  }
  return Object.keys(out).length ? out : null;
}
// 国师写的 {字段: 要求} → [[字段, 要求], …]；只列字段名的，就是「都填上」
function wants(raw) {
  if (typeof raw === 'string') return [[raw, true]];
  if (Array.isArray(raw)) return raw.flatMap(wants);
  return !isPlain(raw) ? [] : Object.keys(raw).flatMap((k) => {
    const w = wantOf(raw[k]);
    return w === null && isPlain(raw[k]) && !Object.keys(raw[k]).some((x) => own(LIMITS, x)) ? wants(raw[k]).map(([f, x]) => [k + '.' + f, x]) : [[k, w]];
  });
}

// ---------- 照一份稿子核 ----------
// 一杆秤：称的是哪一份稿子。名录、各类条目取过一回就留着，几条一道核不必重数。atlas：舆图的那一层（../../adapter/workshop-atlas.js），州县凭它认归属、省道
export function scale(sc, atlas = null) {
  const rows = new Map(), rosters = new Map(), mapped = !!atlas && atlas.hasData();
  const of = (kind) => { if (!rows.has(kind)) rows.set(kind, rowsOf(sc, kind, mapped ? atlas : null)); return rows.get(kind); };
  const roster = (kind) => { if (!rosters.has(kind)) rosters.set(kind, rosterOf(sc, kind)); return rosters.get(kind); };

  function same(r, field, want) {
    const v = valueAt(r, field);
    if (r.more && own(r.more, field) && r.more[field].some((x) => plainSame(x, want))) return true;
    if (Array.isArray(want)) return Array.isArray(v) ? want.every((w) => same(r, field, w)) : want.some((w) => same(r, field, w));
    if (Array.isArray(v)) return v.some((x) => plainSame(x, want) || (isPlain(x) && [x.name, x.id, x.title].some((y) => plainSame(y, want))));
    if (plainSame(v, want)) return true;
    if (typeof want !== 'string' || !r.segs.length) return false;
    const segs = r.segs.concat(field.split('.')), lk = linkOf(segs);
    if (valueName(sc, segs, v) === want) return true;            // 写着代号，国师说的是它的名
    if (!lk || lk.multi) return false;
    const { res } = linkAt(sc, segs, roster(lk.kind));           // 写着名，国师说的是编号（或反过来）：是不是同一位
    return !!res.entry && [res.entry.name, res.entry.id].includes(want);
  }
  function meets(r, field, want, was) {
    const v = valueAt(r, field);
    if (want === true) return filled(v);
    if (!isPlain(want)) return same(r, field, want);
    return !off(want, size(v)) && (!want.changed || print(v) !== (was || '')) && (!own(want, 'is') || same(r, field, want.is))
      && (!own(want, 'not') || !same(r, field, want.not)) && (!own(want, 'contains') || same(r, field, want.contains) || (typeof v === 'string' && v.includes(String(want.contains))));
  }
  const passes = (p, r) => (p.where || []).every(([f, w]) => meets(r, f, w));
  function missOf(p, r, reqs) {
    const was = (p.was && p.was[keyOf(r)]) || {};
    return reqs.filter(([f, w]) => !meets(r, f, w, was[f])).map(([field, want]) => {
      const v = r.more && own(r.more, field) ? r.more[field][0] : valueAt(r, field);
      return { field, want, v, still: isPlain(want) && !!want.changed && print(v) === (was[field] || '') };
    });
  }

  // → { ok, now 合的有几条, bad: [{ name, gone 不在里头, miss: [{ field, want, v, still 与开工时一样 }] }], blind 舆图那一层还没装上，州县数不出来：不说合，也不说差 }
  function weigh(p) {
    const have = p.have || [];
    if (p.in === 'cells' && !mapped) return { ok: false, now: 0, bad: [], blind: true };
    if (!p.in) { const miss = missOf(p, { node: sc, segs: [] }, have); return { ok: !miss.length, now: 0, bad: miss.length ? [{ name: '', miss }] : [] }; }
    if (p.names) {
      const bad = [];
      for (const name of p.names) {
        const hits = of(p.in).filter((r) => callsOf(r).includes(tight(name)));
        if (p.way === 'none') { if (hits.some((r) => passes(p, r))) bad.push({ name, miss: [] }); continue; }
        const tries = hits.map((r) => missOf(p, r, (p.where || []).concat(have))).sort((a, b) => a.length - b.length);   // 同名的几条，有一条合就算
        if (!tries.length) bad.push({ name, gone: true, miss: [] });
        else if (tries[0].length) bad.push({ name, miss: tries[0] });
      }
      return { ok: !bad.length, now: p.way === 'none' ? bad.length : p.names.length - bad.length, bad };
    }
    const hit = of(p.in).filter((r) => passes(p, r)), bad = [];
    if (p.way === 'none') return { ok: !hit.length, now: hit.length, bad: hit.map((r) => ({ name: titleOf(r), miss: [] })) };
    for (const r of hit) { const miss = missOf(p, r, have); if (miss.length) bad.push({ name: titleOf(r), miss, i: r.segs[r.segs.length - 1] }); }
    const now = hit.length - bad.length;
    if (p.way === 'all') return { ok: hit.length > 0 && !bad.length, now, bad };
    if (p.way === 'least') return { ok: now >= p.n, now, bad };
    return { ok: now >= p.from + p.n, now, bad: bad.filter((b) => b.i >= p.len) };   // 新添的在表尾：只说它们差什么，老的不合不关这件事
  }
  return { sc, mapped, rows: of, roster, weigh };
}

// ---------- 读国师写的 ----------
// raw：一件差事的 accept；on：开工时那份稿子的秤；had：这一件先前记着的条目——同一条重抄一遍的，照先前记的（多几条、改没改过，都从那时算起）。
// → { proofs, notes（没算进去的、证明不了什么的，说给国师听） }
const gistOf = (p) => JSON.stringify([p.in, p.way, p.n, p.names, p.where, p.have]);
export const alike = (a, b) => JSON.stringify((a || []).map(gistOf)) === JSON.stringify((b || []).map(gistOf));
export function read(raw, on, had = []) {
  const proofs = [], notes = [];
  for (const r of (Array.isArray(raw) ? raw : [raw]).slice(0, MOST)) {
    const p = readOne(r, on, (s) => { notes.push(s); return null; }), old = p && had.find((q) => gistOf(q) === gistOf(p));
    if (!p) continue;
    if (old) { proofs.push(old); continue; }
    if (on.weigh(p).ok) { p.idle = true; notes.push('「' + brief(p) + '」开工前就合着，证明不了这一件办成了：写明这回要多几条（more），或哪几样要改过（have 里写 {changed:true}）'); }
    proofs.push(p);
  }
  return { proofs, notes };
}
function readOne(raw, on, no) {
  if (!isPlain(raw)) return no('accept 里的「' + String(raw).slice(0, 40) + '」没算进去：要写成 {in, names, where, have, more…} 这样数得出来的');
  const said = str(raw.in || raw.collection);
  let kind = SAME[said] || said, have = wants(raw.have), where = wants(raw.where);
  const names = [...new Set((typeof raw.names === 'string' ? [raw.names] : arr(raw.names)).map(str).filter(Boolean))].slice(0, NAMES);
  if (have.concat(where).some(([, w]) => w === null)) return no('accept 里有认不得的写法，没算进去：have、where 的值写 true、一个值，或 {min, max, changed, is, not, contains}');
  // 指着一样东西、不是一列条目的：算整卷的
  const value = kind && !PLACE[kind] ? get(on.sc, resolve(on.sc, kind)) : undefined;
  if (kind && !PLACE[kind] && value !== undefined && !lists(value, []).length && !(Array.isArray(value) || (isPlain(value) && !Object.keys(value).length))) {
    if (isPlain(value)) have = have.map(([f, w]) => [kind + '.' + f, w]);
    else have = [[kind, wantOf(raw.have) || true]];
    kind = '';
  }
  if (!kind) return whole(have, on, no);
  if (kind === 'cells' && !on.mapped) return no('舆图这会儿没法核，cells 那一条没算进去');
  if (!PLACE[kind] && value === undefined && topTitle(String(parse(kind)[0])) === String(parse(kind)[0])) return no('没有「' + said + '」这一类条目，没算进去');
  const odd = strange(have.concat(where).map(([f]) => f), kind, on);
  if (odd.length) return no('「' + odd.join('、') + '」不是 ' + kind + ' 的字段，这一条没算进去' + known(kind, on));
  // 量多少的那一格写着一组数（有的卷里户口分写口数、户数）：要指明量里头哪一样
  const its = names.length ? on.rows(kind).filter((r) => names.map(tight).some((n) => callsOf(r).includes(n))) : on.rows(kind);
  const box = have.concat(where).filter(([, w]) => isPlain(w) && SIZES.some((k) => own(w, k))).map(([f]) => [f, its.map((r) => valueAt(r, f)).find(isPlain)]).find(([, v]) => v);
  if (box) return no(kind + ' 的 ' + box[0] + ' 是一组数，请写到里头哪一样，如 ' + Object.keys(box[1]).slice(0, 4).map((k) => box[0] + '.' + k).join('、') + '；这一条没算进去');
  const count = (v) => Math.max(1, Math.round(Number(v)) || 1);
  const way = raw.none ? 'none' : names.length ? 'each' : raw.all ? 'all' : raw.more ? 'more' : 'least';
  const p = { in: kind, way, ...(names.length ? { names } : null), ...(where.length ? { where } : null), ...(have.length ? { have } : null) };
  if (way === 'none') { delete p.have; if (have.length) p.where = where.concat(have); }
  if (way === 'none' && !names.length && !p.where) return no('accept 里的 none 要写明是哪几条（names 或 where），没算进去');
  if (way === 'all' && !have.length) return no('accept 里的 all 要写明条条都要有什么（have），没算进去');
  if (way === 'more' || way === 'least') p.n = count(way === 'more' ? raw.more : raw.least);
  if (have.some(([, w]) => isPlain(w) && w.changed)) {
    const were = on.rows(kind).filter((r) => (names.length ? names.map(tight).some((n) => callsOf(r).includes(n)) : on.weigh({ in: kind, way: 'each', names: [titleOf(r)], where }).ok));
    if (were.length > WAS) return no('要看改没改过的条目太多，请指名（names），没算进去');
    p.was = {};
    for (const r of were) p.was[keyOf(r)] = wereOf(r, have);
  }
  if (way === 'more') { p.from = on.weigh({ ...p, way: 'least' }).now; if (Array.isArray(value)) p.len = value.length; }
  return p;
}
const wereOf = (r, have) => Object.fromEntries(have.filter(([, w]) => isPlain(w) && w.changed).map(([f]) => [f, print(valueAt(r, f))]));
function whole(have, on, no) {
  if (!have.length) return no('accept 里有一条什么也没写明，没算进去');
  const odd = have.map(([f]) => f).filter((f) => get(on.sc, resolve(on.sc, f)) === undefined && !labelAt(on.sc, f));
  if (odd.length) return no('卷里没有「' + odd.join('、') + '」这一处，没算进去');
  const p = { way: 'each', have }, was = wereOf({ node: on.sc, segs: [] }, have);
  return Object.keys(was).length ? { ...p, was: { '': was } } : p;
}
// 认不得的字段：开工前的条目上都没有，词典里也称不出。照它核，国师就会照它往稿子里添不该有的字段
function strange(fields, kind, on) {
  return [...new Set(fields)].filter((f) => {
    if (ASIDE[kind] && own(ASIDE[kind], f)) return false;
    const has = (r) => (r.more && own(r.more, f)) || valueAt(r, f) !== undefined;
    return f !== 'name' && !on.rows(kind).some(has) && !labelAt(on.sc, placeOf(kind).concat(f.split('.')));
  });
}
const known = (kind, on) => {
  const r = on.rows(kind)[0], keys = r ? Object.keys(r.node).filter((k) => k[0] !== '_').concat(Object.keys(r.more || {})) : [];
  return keys.length ? '；现有的字段有 ' + [...new Set(keys)].slice(0, 48).join('、') : '';
};

// ---------- 说给国师听 ----------
const short = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s === undefined ? '' : s.length > 24 ? s.slice(0, 24) + '…' : s; };
const wantText = (w) => (isPlain(w) ? Object.keys(w).map((k) => ({ min: '≥' + w.min, over: '>' + w.over, max: '≤' + w.max, under: '<' + w.under, changed: '改过', is: '=' + short(w.is), not: '≠' + short(w.not), contains: '含' + short(w.contains) }[k])).join('、') : w === true ? '填了' : '=' + short(w));
export const brief = (p) => (p.in || '整卷') + (p.names ? '「' + list(p.names, 4, '条') + '」' : '') + (p.where ? '{' + p.where.map(([f, w]) => f + wantText(w)).join('，') + '}' : '')
  + (p.have ? ' 的 ' + p.have.map(([f, w]) => f + ' ' + wantText(w)).join('、') : '') + (p.way === 'more' ? ' 多 ' + p.n + ' 条' : p.way === 'least' ? ' 至少 ' + p.n + ' 条' : p.way === 'none' ? ' 一条不留' : p.way === 'all' ? '（条条都要）' : '');
function missText({ field, want, v, still }) {
  if (want === true) return field + ' 空着';
  if (still) return field + ' 与开工前一样';
  if (!isPlain(want)) return field + (filled(v) || v === false ? ' 是「' + short(v) + '」' : ' 空着') + '，要「' + short(want) + '」';
  return field + ' 眼下' + (SIZES.some((k) => own(want, k)) ? ' ' + size(v) : '「' + short(v) + '」') + '，要' + wantText(want);
}
export function tell(p, res, on) {
  const now = p.way === 'more' ? '眼下多 ' + (res.now - p.from) + ' 条（开工 ' + p.from + '，眼下 ' + res.now + '）' : p.way === 'least' ? '眼下 ' + res.now + ' 条' : p.way === 'none' ? '还有 ' + res.now + ' 条' : p.in ? '还有 ' + (res.bad.length || '不知几') + ' 条不合' : '';
  const bad = res.bad.slice(0, 4).map((b) => (b.name && '「' + b.name + '」') + (b.gone ? '不在里头' : b.miss.map(missText).join('、')));
  // 一条也没对上，多半是势力、人物的名写错了
  const lost = !p.in || res.now || res.bad.length ? [] : (p.where || []).filter(([f, w]) => { const lk = typeof w === 'string' && linkOf(placeOf(p.in).concat(f)); return lk && !on.roster(lk.kind).some((x) => x.name === w || x.id === w); });
  return brief(p) + '：' + [now, bad.join(p.way === 'none' ? '' : '；') + (res.bad.length > 4 ? '……' : ''), ...lost.map(([f, w]) => LINK_NOUN[linkOf(placeOf(p.in).concat(f)).kind] + '里没有「' + w + '」')].filter(Boolean).join('；');
}

// ---------- 说给人看 ----------
const calledBy = (p, name, on) => { const r = on.rows(p.in).find((x) => str(x.node.id) === name); return r ? titleOf(r) : name; };   // 国师指名时写的是编号，换成它的名
const BARE = new Set(['faction', 'factionName', 'owner', 'party', 'family', 'dept', 'office', 'circuit']);   // 单说它的名就明白的几样：明朝廷、东林党
function nameField(p, f, sc) {
  if (!p.in) return pathLabel(sc, resolve(sc, f.replace(/\.(?:characterName|name)$/, '')));   // 「主角」就是主角的名
  const aside = ASIDE[p.in];
  return (aside && aside[f]) || labelAt(sc, placeOf(p.in).concat(f.split('.'))) || f;
}
const nameValue = (p, f, v, sc) => (typeof v === 'string' && p.in && (valueName(sc, placeOf(p.in).concat(f.split('.')), v) || (BARE.has(f) && nameOfId(sc, v, true)))) || (Array.isArray(v) ? v.map((x) => nameValue(p, f, x, sc)).join('、') : v === true ? '是' : v === false ? '否' : String(v));
// 一样要求：「小传满 60 字」「忠诚 70 以上」「归大宋」。on：看这一样眼下写的是文字、数，还是一串
function ask(p, f, w, on) {
  const L = nameField(p, f, on.sc), of = (v) => nameValue(p, f, v, on.sc);
  const probe = (p.in ? on.rows(p.in) : [{ node: on.sc, segs: [] }]).map((r) => valueAt(r, f)).find((v) => v !== undefined && v !== null && v !== '');
  if (typeof w === 'boolean') return typeof probe === 'boolean' ? L + (w ? '' : '：否') : w ? '有' + L : '没有' + L;
  if (!isPlain(w)) return p.in === 'cells' && (f === 'owner' || f === 'faction') ? '归' + of(w) : L + '是' + of(w);
  const bare = probe === undefined, shape = bare ? (PROSE_KEYS.has(f.split('.').pop()) ? 'text' : expectedShape(f)) : '';   // 谁都还没写过这一样的，看它本该写什么
  const text = bare ? shape === 'text' : typeof probe === 'string' && !numeric(probe), many = bare ? shape === 'list' : typeof probe === 'object', unit = text ? ' 字' : many ? ' 条' : '';
  const low = own(w, 'min') ? w.min : own(w, 'over') ? w.over + 1 : null, high = own(w, 'max') ? w.max : own(w, 'under') ? w.under - 1 : null;
  return L + [
    w.changed ? '改过' : '',
    low !== null && high !== null ? ' ' + low + '～' + high + unit : low !== null ? (text ? '满 ' + low + ' 字' : many ? '至少 ' + low + ' 条' : ' ' + low + ' 以上') : high !== null ? '不过 ' + high + unit : '',
    own(w, 'is') ? '是' + of(w.is) : '', own(w, 'not') ? '不是' + of(w.not) : '', own(w, 'contains') ? '里有「' + of(w.contains) + '」' : ''
  ].filter(Boolean).join('、');
}
// 这一条说的是什么：「东林党的人物多 3 位，位位小传满 60 字」
export function say(p, on) {
  const have = (p.have || []).map(([f, w]) => ask(p, f, w, on)), unit = p.in ? unitOf(p.in) : '', noun = p.in ? nounOf(p.in) : '';
  if (!p.in) return have.join('，');
  const level = p.in === 'divisions' && (p.where || []).find(([f, w]) => f === 'level' && typeof w === 'string');   // 说了哪一级的，就用那一级的名：明朝廷的省道
  const where = (p.where || []).filter((x) => x !== level), each = have.length ? '，' + unit + unit + have.join('、') : '';
  if (p.names) {
    const who = list(p.names.map((n) => calledBy(p, n, on)), 3, unit), reqs = where.map(([f, w]) => ask(p, f, w, on)).concat(have);
    return p.way === 'none' ? '不再有' + who : !reqs.length ? noun + '里有' + who : who + (reqs.length === 1 && reqs[0][0] === '归' ? '' : '：') + reqs.join('、');
  }
  const who = (where.length ? where.map(([f, w]) => (BARE.has(f) && !isPlain(w) && w !== true ? nameValue(p, f, w, on.sc) : ask(p, f, w, on))).join('、').replace(/\d$/, '$& ') + '的' : '') + (level ? nameValue(p, 'level', level[1], on.sc) : noun);
  if (p.way === 'more') return who + '多 ' + p.n + ' ' + unit + each;
  if (p.way === 'least') return p.n === 1 ? '有' + who + each.replace('，' + unit + unit, '，') : who + '不少于 ' + p.n + ' ' + unit + each;
  return p.way === 'none' ? '没有' + who : who + each;
}
// 一条差什么：「小传才 11 字」「没有籍贯」
function lackText(p, { field, want, v, still }, on) {
  const L = nameField(p, field, on.sc), n = isPlain(want) ? off(want, size(v)) : 0;
  if (p.in === 'cells' && (field === 'owner' || field === 'faction')) return '还归' + v;
  const plain = !isPlain(want) && want !== true && want !== false;
  if (typeof v !== 'boolean' && !filled(v) && (want === true || plain || n < 0)) return '没有' + L;
  if (still) return L + '没动';
  if (plain && ['string', 'number'].includes(typeof v) && tight(v).length <= 8) return L + '是' + nameValue(p, field, v, on.sc);
  return !n ? L + '不合' : numeric(v) ? L + ' ' + v : L + (n < 0 ? '才 ' : '有 ') + size(v) + (typeof v === 'string' ? ' 字' : ' 条');
}
const lackOf = (p, b, on) => (b.gone ? '还没有' + b.name : calledBy(p, b.name, on) + b.miss.slice(0, 2).map((m) => lackText(p, m, on)).join('、'));
// 眼下到哪了：「多了 2 位，还差 1 位」「多了 2 位，姚希孟小传才 11 字」「还差 孙承宗」；到了的，数得出来的才说。begun：这一件动手没有——没动手的，「还没多」这样的话不必说
export function gap(p, res, on, begun = true) {
  if (res.blind) return '';
  const unit = p.in ? unitOf(p.in) : '', n = p.way === 'more' ? res.now - p.from : res.now, bad = res.bad, yet = (s) => (begun ? s : ''), who = () => list(bad.map((b) => calledBy(p, b.name, on)), 2, unit);
  if (p.way === 'more') {
    if (res.ok) return '多了 ' + n + ' ' + unit;
    const off = bad.length === 1 ? lackOf(p, bad[0], on) : bad.length ? bad.length + ' ' + unit + '不合' : '';
    return [n > 0 ? '多了 ' + n + ' ' + unit + (off ? '' : '，还差 ' + (p.n - n) + ' ' + unit) : n < 0 ? '反倒少了 ' + -n + ' ' + unit : off ? '' : yet('还没多'), off && n > 0 && bad.length > 1 ? '另 ' + off : off].filter(Boolean).join('，');
  }
  if (p.way === 'least') return res.ok && p.n === 1 ? '' : '眼下 ' + n + ' ' + unit + (res.ok || bad.length ? '' : '，还差 ' + (p.n - n) + ' ' + unit);
  if (res.ok) return '';
  if (p.way === 'none') return '还有 ' + (p.names ? who() : n + ' ' + unit);
  if (p.in) return !bad.length ? yet('还没有') : bad.length === 1 && (begun || !bad[0].miss.every((m) => m.still)) ? lackOf(p, bad[0], on) : p.names ? yet('还差 ' + who()) : '还差 ' + bad.length + ' ' + unit;
  const m = bad[0].miss[0];
  if (m.still) return yet('还没动');
  return isPlain(m.want) && off(m.want, size(m.v)) && filled(m.v) ? '眼下 ' + size(m.v) + (typeof m.v === 'string' && !numeric(m.v) ? ' 字' : '') : yet('还没到');
}
