// 剧本工坊 · 按条目认人的比对与并入（纯逻辑）。
// 国师交回一整份草稿，折子要说清改了谁的哪一处，落笔只落取了的那几处。按下标比对做不到：删掉列表中间一个人，
// 后面的人依次进一位，人人都成了「改过」；只取其中一条，还会把前后两个人混成一个。
// 这里凭编号、名字认条目（两样都没有的凭内容）：一处改动记着沿途每一列里那一项是谁，落笔、撤回时在现稿里按此找回，
// 作者其间手改、增删过别的条目也不会错位。
//
// 一处改动（hunk）：
//   type    'changed' 改值 | 'added' 添 | 'removed' 删 | 'order' 一列换了次序
//   at, to  改前、改后各自的位置 { segs, keys }：segs 是路径各段；keys 与它等长，那一段若是列里的一项，记它是谁，否则为 null
//   path    at 的点路径（给人看、归组用；列里新添的一项用它在改后那一列的下标）
//   before, after  改前、改后的值；'order' 是两边各项的身份，依次列出（twins：其间换了身份的，[原来的, 后来的]；moved：挪了地方的那几个）
//   item    添、删的是列里的一项；此时 prev 是它前面那个两边都有的条目 { i, key }（null：在列首），tail：它后面再没有两边都有的；
//           again：对面那一列里还有同号的一个（国师自己添重了，或原先就重着）。并入时照添，留给校验去说

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const word = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const copy = (v) => (Object.isFrozen(v) ? v : JSON.parse(JSON.stringify(v)));   // 定了版的（settle.js）不会再变，直接用它
const UNSAFE = new Set(['__proto__', 'prototype', 'constructor']);

export function sameValue(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const ks = Object.keys(a);
  if (ks.length !== Object.keys(b).length) return false;
  for (const k of ks) if (!own(b, k) || !sameValue(a[k], b[k])) return false;
  return true;
}

// ---------- 条目是谁 ----------
// 编号在先，其次名字；两样都没有的（编年、履历）看标题，通路与关系看两端。官衔也叫 title，所以有编号、名字的不看它
function marksOf(x) {
  if (!isObj(x)) return [];
  const id = word(x.id), name = word(x.name);
  if (id || name) return [id && 'i:' + id, name && 'n:' + name].filter(Boolean);
  const title = word(x.title);
  if (title) return ['t:' + title];
  const from = word(x.from), to = word(x.to);
  return from && to ? ['e:' + from + '→' + to] : [];
}
// 一列的名册：身份 → 第几项；重了的记 -1（认不准，不凭它找）。
// 只在一次比对、一次并入里头留着：草稿和现稿都会就地改，名册隔了一次就不作数
let rosters = new WeakMap();
const begin = () => { rosters = new WeakMap(); };
function rosterOf(list) {
  let r = rosters.get(list);
  if (!r) {
    r = new Map();
    list.forEach((x, i) => { for (const k of marksOf(x)) r.set(k, r.has(k) ? -1 : i); });
    rosters.set(list, r);
  }
  return r;
}
const markOf = (list, i) => { const r = rosterOf(list); return marksOf(list[i]).find((k) => r.get(k) === i) || null; };
// 一项是谁：编号、名字；两样都没有的，或重了的，记它的内容
const whoIs = (list, i) => markOf(list, i) || '=' + JSON.stringify(list[i] ?? null);
// 按身份在一列里找：原位上就是它最好，不在原位再查。凭内容找的：别处有一模一样的（只一处）就是它；
// 都没有，原位上那一项大半还像，就当是它被手改过
function seek(list, i, key) {
  if (key == null) return -1;
  const there = typeof i === 'number' && i >= 0 && i < list.length;
  if (key[0] !== '=') {
    if (there && marksOf(list[i]).includes(key)) return i;
    const at = rosterOf(list).get(key);
    return at === undefined ? -1 : at;
  }
  const want = JSON.parse(key.slice(1));
  if (there && sameValue(list[i], want)) return i;
  const hits = [];
  list.forEach((x, j) => { if (sameValue(x, want)) hits.push(j); });
  if (hits.length) return hits.length === 1 ? hits[0] : -1;
  return there && alike(list[i], want) ? i : -1;
}

// ---------- 两列对上 ----------
const LCS_LIMIT = 40000;
// 相像：两个对象有过半的字段一样（换了名字的要六成）。编号不同就是两个条目，不比
function alike(x, y) {
  if (!isObj(x) || !isObj(y)) return !isObj(x) && !isObj(y) && Array.isArray(x) === Array.isArray(y);
  if (word(x.id) && word(y.id) && word(x.id) !== word(y.id)) return false;
  const kx = Object.keys(x), n = Math.max(kx.length, Object.keys(y).length);
  let eq = 0;
  for (const k of kx) if (own(y, k) && sameValue(x[k], y[k])) eq++;
  return n > 0 && eq / n >= (word(x.name) === word(y.name) ? 0.5 : 0.6);
}
// 夹在两个对得上的条目之间、凭身份认不出的那几项：一模一样的先对上，剩下的按先后把相像的对上
function settle(a, b, left, right, pair) {
  if (!left.length || !right.length) return;
  const sa = left.map((i) => JSON.stringify(a[i])), sb = right.map((j) => JSON.stringify(b[j]));
  const n = left.length, m = right.length, eq = [];
  if (n * m <= LCS_LIMIT) {
    const w = m + 1, L = new Uint16Array((n + 1) * w);
    for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--) L[x * w + y] = sa[x] === sb[y] ? L[(x + 1) * w + y + 1] + 1 : Math.max(L[(x + 1) * w + y], L[x * w + y + 1]);
    for (let x = 0, y = 0; x < n && y < m;) {
      if (sa[x] === sb[y]) eq.push([x++, y++]);
      else if (L[(x + 1) * w + y] >= L[x * w + y + 1]) x++;
      else y++;
    }
  } else {
    for (let x = 0, y = 0; x < n; x++) { const hit = sb.indexOf(sa[x], y); if (hit >= 0) { eq.push([x, hit]); y = hit + 1; } }
  }
  let x0 = 0, y0 = 0;
  for (const [x1, y1] of eq.concat([[n, m]])) {
    for (let x = x0, y = y0; x < x1 && y < y1; x++) {
      for (let t = y; t < y1; t++) if (alike(a[left[x]], b[right[t]])) { pair(left[x], right[t]); y = t + 1; break; }
    }
    if (x1 < n) pair(left[x1], right[y1]);
    x0 = x1 + 1; y0 = y1 + 1;
  }
}
// 最长的一串前后次序没变的对子（下标都递增），作两列的骨架
function spine(toB) {
  const tails = [], prev = new Int32Array(toB.length).fill(-1);
  for (let i = 0; i < toB.length; i++) {
    if (toB[i] < 0) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (toB[tails[mid]] < toB[i]) lo = mid + 1; else hi = mid; }
    if (lo) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const out = [];
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) out.push(i);
  return out.reverse();
}
// → { toB, toA, moved }：a 的第 i 项在 b 里是第几项（-1：没了），反之亦然；moved：两边都有的条目换了先后
function matchLists(a, b) {
  const toB = new Int32Array(a.length).fill(-1), toA = new Int32Array(b.length).fill(-1);
  const pair = (i, j) => { toB[i] = j; toA[j] = i; };
  const ra = rosterOf(a), rb = rosterOf(b);
  for (const kind of ['i:', 'n:', 't:', 'e:']) {
    for (const [k, i] of ra) {
      if (i < 0 || toB[i] >= 0 || !k.startsWith(kind)) continue;
      const j = rb.get(k);
      if (j >= 0 && toA[j] < 0) pair(i, j);
    }
  }
  let i0 = 0, j0 = 0;
  for (const i1 of [...spine(toB), a.length]) {
    const j1 = i1 < a.length ? toB[i1] : b.length;
    const left = [], right = [];
    for (let i = i0; i < i1; i++) if (toB[i] < 0) left.push(i);
    for (let j = j0; j < j1; j++) if (toA[j] < 0) right.push(j);
    settle(a, b, left, right, pair);
    i0 = i1 + 1; j0 = j1 + 1;
  }
  let last = -1, moved = false;
  for (const j of toB) if (j >= 0) { if (j < last) moved = true; last = Math.max(last, j); }
  return { toB, toA, moved };
}

// ---------- 比对 ----------
// 装条目的列。疆界的点（{ x, y } 一类，只有数字）不算条目
const hasRows = (list) => { const x = list.find(isObj); return !!x && !Object.values(x).every((v) => typeof v === 'number'); };
// 各就各位：条数没变，每一项的编号、名字都没变（两样都没有的，要一模一样）。绝大多数列走这一条，不必细对
function inPlace(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const ka = marksOf(a[i]), kb = marksOf(b[i]);
    if (ka.length !== kb.length || ka.some((k, n) => k !== kb[n]) || (!ka.length && !sameValue(a[i], b[i]))) return false;
  }
  return true;
}

// 两份剧本的改动，依改前的键序与列序。名目、数字一类的列（不含条目的）整列算一处
export function diff(before, after) {
  const out = [];
  const A = [], B = [], boxA = [], boxB = [];   // 走到哪：改前、改后各段，与每一段所在的那个容器
  const pos = (segs, box) => ({ segs: segs.slice(), keys: segs.map((s, d) => (Array.isArray(box[d]) && s < box[d].length ? whoIs(box[d], s) : null)) });
  const anchor = (list, i) => (i < 0 ? null : { i, key: whoIs(list, i) });
  const emit = (type, x, y, more) => {
    const d = { type, path: A.join('.'), at: pos(A, boxA), to: pos(B, boxB) };
    if (type !== 'added') d.before = x;
    if (type !== 'removed') d.after = y;
    out.push(more ? Object.assign(d, more) : d);
  };
  const enter = (ka, kb, a, b) => { A.push(ka); B.push(kb); boxA.push(a); boxB.push(b); };
  const leave = () => { A.pop(); B.pop(); boxA.pop(); boxB.pop(); };

  function visit(a, b) {
    if (isObj(a) && isObj(b)) fields(a, b);
    else if (Array.isArray(a) && Array.isArray(b) && (hasRows(a) || hasRows(b))) rows(a, b);
    else if (!sameValue(a, b)) emit('changed', a, b);
  }
  function fields(a, b) {
    for (const k of Object.keys(a)) {
      const x = a[k], y = b[k];
      if (x === y && x !== undefined) continue;
      enter(k, k, a, b);
      if (own(b, k)) visit(x, y); else emit('removed', x);
      leave();
    }
    for (const k of Object.keys(b)) if (!own(a, k)) { enter(k, k, a, b); emit('added', undefined, b[k]); leave(); }
  }
  function rows(a, b) {
    if (inPlace(a, b)) {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && marksOf(a[i]).length) { enter(i, i, a, b); visit(a[i], b[i]); leave(); }
      return;
    }
    const { toB, toA, moved } = matchLists(a, b);
    const ka = moved ? a.map((_x, i) => markOf(a, i)) : null, kb = moved ? b.map((_x, j) => markOf(b, j)) : null;
    // 换了先后、里头又有认不出是谁的：说不清哪一项挪到了哪儿，整列算一处
    if (moved && (ka.includes(null) || kb.includes(null))) { emit('changed', a, b); return; }
    const lastA = toB.reduce((m, j, i) => (j >= 0 ? i : m), -1), lastB = toA.reduce((m, i, j) => (i >= 0 ? j : m), -1);
    const again = (x, other) => (marksOf(x).slice(0, 1).some((k) => rosterOf(other).has(k)) ? { again: true } : null);
    let prev = -1;   // 前面那个两边都有的
    a.forEach((x, i) => {
      const j = toB[i];
      enter(i, j >= 0 ? j : i, a, b);
      if (j >= 0) { if (x !== b[j]) visit(x, b[j]); prev = j; }
      else { emit('removed', x, undefined, Object.assign({ item: true, prev: anchor(b, prev), tail: i > lastA }, again(x, b))); out[out.length - 1].to.keys[A.length - 1] = null; }
      leave();
    });
    prev = -1;
    b.forEach((y, j) => {
      if (toA[j] >= 0) { prev = toA[j]; return; }
      enter(j, j, a, b);
      emit('added', undefined, y, Object.assign({ item: true, prev: anchor(a, prev), tail: j > lastB }, again(y, a)));
      out[out.length - 1].at.keys[A.length - 1] = null;
      leave();
    });
    if (moved) {
      const still = new Set(spine(toB));
      emit('order', ka, kb, { twins: ka.map((k, i) => [k, toB[i] >= 0 ? kb[toB[i]] : k]).filter(([x, y]) => x !== y), moved: kb.filter((_k, j) => toA[j] >= 0 && !still.has(toA[j])) });
    }
  }
  begin();
  if (before !== after) visit(before, after);
  return out;
}

// 一处改动的反面（撤回用）：改前改后对调，添变删、删变添
export function invert(hunks) {
  return (hunks || []).map((d) => {
    const r = { type: d.type === 'added' ? 'removed' : d.type === 'removed' ? 'added' : d.type, path: d.to.segs.join('.'), at: d.to, to: d.at };
    if (d.type !== 'removed') r.before = d.after;
    if (d.type !== 'added') r.after = d.before;
    if (d.item) Object.assign(r, { item: true, prev: d.prev, tail: d.tail });
    if (d.again) r.again = true;
    if (d.type === 'order') { const was = new Map((d.twins || []).map(([x, y]) => [y, x])); r.twins = [...was]; r.moved = (d.moved || []).map((k) => was.get(k) || k); }
    return r;
  });
}

// 一个位置连同沿途各项是谁（relocate 据此在别的稿子里找回它）
export function posOf(root, segs) {
  begin();
  let o = root;
  const keys = segs.map((s) => { const k = Array.isArray(o) && s < o.length ? whoIs(o, s) : null; o = o == null ? undefined : o[s]; return k; });
  return { segs: segs.slice(), keys };
}

// 一个位置在这份稿子里眼下是哪儿（各段按身份找回）；中途断了，回还找得到的那一截
export function relocate(root, pos) { begin(); return walk(root, pos); }
// 同一份稿子里一回找好些个：名册只起一遍
export function relocateAll(root, list) { begin(); return list.map((pos) => walk(root, pos)); }
function walk(root, pos) {
  const out = [];
  let o = root;
  for (let d = 0; d < pos.segs.length; d++) {
    if (o === null || typeof o !== 'object') break;
    const s = pos.segs[d], k = Array.isArray(o) ? seek(o, s, pos.keys[d]) : own(o, s) ? s : -1;
    if (k < 0) break;
    out.push(k);
    o = o[k];
  }
  return out;
}

// ---------- 并入 ----------
// 把几处改动并进现稿：live 一字不动，回新的一份（没动到的枝与现稿共用）。
// → { next, conflicts: [{ hunk, why }] }。why：'changed' 那一处其间被改过，'gone' 那一条不在了，'taken' 已有同一个条目，
// 'unsafe' 键名不收。冲突的几处没并，其余照并——要不要整个作罢由调用的定
export function merge(live, hunks) {
  begin();
  const root = Object.assign({}, live);
  const source = new Map([[root, live]]);   // 拷开的容器 → 原来的那个：条目一律按原来的认，不受先并的几处影响
  const lists = new Map();                  // 要增删挪的列（拷开的）→ { drop, add, order }
  const conflicts = [];
  const step = (box, s, key) => { const src = source.get(box); return Array.isArray(src) ? seek(src, s, key) : own(src, s) ? s : -1; };
  // 走进第 depth 层，沿途拷开；断了回 null
  function open(pos, depth) {
    let box = root;
    for (let d = 0; d < depth; d++) {
      const k = step(box, pos.segs[d], pos.keys[d]);
      if (k < 0 || box[k] === null || typeof box[k] !== 'object') return null;
      if (!source.has(box[k])) {
        const v = box[k], c = Array.isArray(v) ? v.slice() : Object.assign({}, v);
        source.set(c, v);
        box[k] = c;
      }
      box = box[k];
    }
    return box;
  }
  const changesOf = (list) => { if (!lists.has(list)) lists.set(list, { drop: new Set(), add: [], order: null }); return lists.get(list); };

  for (const d of hunks) {
    const clash = (why) => conflicts.push({ hunk: d, why });
    const depth = d.at.segs.length, last = d.at.segs[depth - 1];
    if (d.at.segs.some((s) => UNSAFE.has(s))) { clash('unsafe'); continue; }
    if (d.type === 'order') {
      const list = open(d.at, depth);
      if (Array.isArray(list)) changesOf(list).order = d; else clash('gone');
      continue;
    }
    const box = open(d.at, depth - 1);
    if (!box) { clash('gone'); continue; }
    if (d.item) {
      if (!Array.isArray(box)) { clash('gone'); continue; }
      const src = source.get(box);
      if (d.type === 'removed') {
        const { drop } = changesOf(box);
        let i = seek(src, last, d.at.keys[depth - 1]);
        if (i < 0) i = src.findIndex((x, n) => !drop.has(n) && sameValue(x, d.before));   // 认不准是哪一条：删一条一模一样的
        if (i < 0) continue;                                                              // 作者已经删了它
        if (sameValue(src[i], d.before)) drop.add(i); else clash('changed');
      } else {
        const twin = d.again ? undefined : marksOf(d.after).slice(0, 1).map((k) => rosterOf(src).get(k)).find((i) => i !== undefined);
        if (twin === undefined) changesOf(box).add.push(d);
        else if (twin < 0 || !sameValue(src[twin], d.after)) clash('taken');   // 一模一样的已经在了，不必再添
      }
      continue;
    }
    const k = d.type === 'added' && !Array.isArray(box) ? last : step(box, last, d.at.keys[depth - 1]);
    if (k < 0) { if (d.type !== 'removed') clash('gone'); continue; }
    const src = source.get(box), has = own(src, k);
    const asWas = d.type === 'added' ? !has : has && sameValue(src[k], d.before);
    const asWill = d.type === 'removed' ? !has : has && sameValue(src[k], d.after);
    if (!asWas && !asWill) { clash('changed'); continue; }
    if (d.type === 'removed') delete box[k]; else box[k] = copy(d.after);
  }

  for (const [list, { drop, add, order }] of lists) {
    const src = source.get(list), after = new Map(), tail = [];
    const put = (i, v) => { if (!after.has(i)) after.set(i, []); after.get(i).push(v); };
    for (const d of add) {
      const i = d.tail ? src.length : d.prev ? seek(src, d.prev.i, d.prev.key) : -1;
      if (d.tail || (d.prev && i < 0)) tail.push(copy(d.after)); else put(i, copy(d.after));
    }
    let out = (after.get(-1) || []).slice();
    list.forEach((v, i) => { if (!drop.has(i)) out.push(v); for (const x of after.get(i) || []) out.push(x); });
    out = out.concat(tail);
    if (order) out = ranked(out, order);
    list.length = 0;
    for (const v of out) list.push(v);
  }
  return { next: root, conflicts };
}
// 照给定的次序排：次序里没有的（作者其间添的、没取删去的）跟在原先前面那一个后头。换了身份的，新旧都认
function ranked(list, order) {
  const rank = new Map(order.after.map((k, i) => [k, i]));
  for (const [was, now] of order.twins || []) if (!rank.has(was)) rank.set(was, rank.get(now));
  let last = -1;
  return list.map((v, i) => {
    const k = marksOf(v).find((x) => rank.has(x));
    if (k !== undefined) last = rank.get(k);
    return { v, r: last, own: k !== undefined ? 0 : 1, i };
  }).sort((x, y) => x.r - y.r || x.own - y.own || x.i - y.i).map((x) => x.v);
}
