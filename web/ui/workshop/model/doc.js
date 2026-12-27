// 剧本工坊 · 工作本。
// 打开时得到一份深拷贝的运行时剧本（clone），此后一切编辑只改它的具体路径（overlay）：
// 编辑器不认识的键原样留在原处，导出就是这份对象本身，键序不动。
// 每笔编辑是一笔事务（若干原子操作），可撤销、可重做；修订号随事务递增，租约（文档身份 + 修订号）
// 供国师判断「案卷是否还是那份、有没有被改过」。
// 剧本底下的东西一律定了版（settle.js）：写哪一处，就把从根到那一处的几层各誊一份再写。所以从这里拿到的任何一条、一列
// 都不会再变——撤销栈、国师的底本草稿、待取舍的折子可以放心共用；要看最新的，重新取。根对象始终是同一个。
import { parse, format, get, has, isSafe } from './path.js';
import { settle, layer, snapshot, alike } from './settle.js';

const own = (o, k) => o != null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
let seq = 0;
const token = () => 'ws-' + Date.now().toString(36) + '-' + (++seq).toString(36);

// 删去对象的某键后要能放回原位：重排键序（就地，保留对象身份）
function insertKeyAt(obj, key, value, pos) {
  const entries = Object.keys(obj).map((k) => [k, obj[k]]);
  entries.splice(Math.max(0, Math.min(pos, entries.length)), 0, [key, value]);
  for (const [k] of entries) delete obj[k];
  for (const [k, v] of entries) obj[k] = v;
}

function hostOf(root, segs, what) {
  const host = get(root, segs.slice(0, -1));
  if (host == null || typeof host !== 'object') throw new Error(what + '：上级不存在（' + format(segs.slice(0, -1)) + '）');
  return host;
}

// 改 segs 这一层：从根往下，路上各层各誊一份接回原处，write 写在誊出来的末一层上，写完照旧定版。根不誊，就地写
function amend(root, segs, write) {
  const opened = [];
  let node = root;
  for (const k of segs) { node = node[k] = layer(node[k]); opened.push(node); }
  write(node);
  opened.forEach(Object.freeze);
}
const amendHost = (root, segs, what, write) => { hostOf(root, segs, what); amend(root, segs.slice(0, -1), write); };

function checkPath(path) {
  if (!isSafe(path)) throw new Error('不安全的路径：' + format(path));
  const segs = parse(path);
  if (!segs.length) throw new Error('不能对整卷做这一步');
  return segs;
}

// ---- 原子操作：正做与反做 ----
function doOp(root, op) {
  const { segs } = op, key = segs[segs.length - 1];
  if (op.t === 'set') amendHost(root, segs, '改值', (host) => { host[key] = op.after; });
  else if (op.t === 'del') amendHost(root, segs, '删键', (host) => { delete host[key]; });
  else if (op.t === 'ins') amend(root, segs, (arr) => { arr.splice(op.index, 0, op.value); });
  else if (op.t === 'rm') amend(root, segs, (arr) => { arr.splice(op.index, 1); });
  else if (op.t === 'mv') amend(root, segs, (arr) => { const [item] = arr.splice(op.from, 1); arr.splice(op.to, 0, item); });
}

function undoOp(root, op) {
  const { segs } = op, key = segs[segs.length - 1];
  if (op.t === 'set') {
    amendHost(root, segs, '撤销', (host) => {
      if (op.had) host[key] = op.before;
      else if (Array.isArray(host) && key === host.length - 1) host.length = key;   // 列尾添的那项：列缩回去，不留空位
      else delete host[key];
    });
  } else if (op.t === 'del') amendHost(root, segs, '撤销', (host) => insertKeyAt(host, key, op.before, op.pos));
  else if (op.t === 'ins') amend(root, segs, (arr) => { arr.splice(op.index, 1); });
  else if (op.t === 'rm') amend(root, segs, (arr) => { arr.splice(op.index, 0, op.value); });
  else if (op.t === 'mv') amend(root, segs, (arr) => { const [item] = arr.splice(op.to, 1); arr.splice(op.from, 0, item); });
}

// 一个操作动到的路径（给界面判断要不要重画）：改值、删键是那一处，列表增删挪是那一列
const touched = (op) => format(op.segs);

const UNDO_LIMIT = 400;
const COALESCE_MS = 1800;

// 同一段话存着两份的（开场白：开局时摆给玩家看的是 opening，推演先读 openingText）：眼下一字不差的，改了头一份，后一份在同一笔里跟着改；
// 写得不一样了的，各管各的
export const ECHO = { opening: 'openingText' };

export function createDoc(scenario, meta = {}) {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) throw new Error('剧本必须是一个对象');
  const id = token();
  const sc = scenario;
  for (const k of Object.keys(sc)) settle(sc[k]);
  // 舆图常一模一样地存着两份（map、mapData）：并作一份，两处共用；往后哪份改了，哪份自己誊出去
  if (sc.map && alike(sc.map, sc.mapData)) sc.mapData = sc.map;
  let revision = 0;
  let undo = [], redo = [];
  let cut = false;          // 撤销栈满过：最早的几笔已经丢了，退不到开卷时
  let entrySeq = 0;
  let savedId = 'base', markId = null;   // markId：正拿去存的是写完哪一笔的样子
  const listeners = new Map();

  const stateId = () => (undo.length ? undo[undo.length - 1].id : 'base');

  function emit(type, payload) {
    for (const fn of listeners.get(type) || []) {
      try { fn(payload); } catch (err) { console.error('[workshop] 监听出错', err); }
    }
  }

  function makeTx() {
    const ops = [];
    const tx = {
      ops,
      set(path, value) {
        const segs = checkPath(path);
        const host = hostOf(sc, segs, '改值');
        const key = segs[segs.length - 1];
        if (Array.isArray(host) && (typeof key !== 'number' || key > host.length)) throw new Error('数组下标不对：' + format(segs));
        const had = own(host, key);
        const before = had ? host[key] : undefined;
        if (had && before === value) return tx;
        const op = { t: 'set', segs, had, before, after: settle(value) };
        doOp(sc, op);
        ops.push(op);
        return tx;
      },
      remove(path) {
        const segs = checkPath(path);
        const host = hostOf(sc, segs, '删除');
        const key = segs[segs.length - 1];
        if (Array.isArray(host)) {
          if (typeof key !== 'number' || key >= host.length) throw new Error('没有这一项：' + format(segs));
          const op = { t: 'rm', segs: segs.slice(0, -1), index: key, value: host[key] };
          doOp(sc, op);
          ops.push(op);
          return tx;
        }
        if (!own(host, key)) return tx;
        const op = { t: 'del', segs, before: host[key], pos: Object.keys(host).indexOf(String(key)) };
        doOp(sc, op);
        ops.push(op);
        return tx;
      },
      insert(path, index, value) {
        const segs = parse(path);
        if (!isSafe(segs)) throw new Error('不安全的路径：' + format(segs));
        const arr = get(sc, segs);
        if (!Array.isArray(arr)) throw new Error('不是列表：' + format(segs));
        const at = index == null ? arr.length : Math.max(0, Math.min(Number(index), arr.length));
        const op = { t: 'ins', segs, index: at, value: settle(value) };
        doOp(sc, op);
        ops.push(op);
        return tx;
      },
      move(path, from, to) {
        const segs = parse(path);
        const arr = get(sc, segs);
        if (!Array.isArray(arr)) throw new Error('不是列表：' + format(segs));
        if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return tx;
        const op = { t: 'mv', segs, from, to };
        doOp(sc, op);
        ops.push(op);
        return tx;
      }
    };
    return tx;
  }

  function echo(tx) {
    const at = (key) => tx.ops.find((op) => op.segs.length === 1 && op.segs[0] === key);
    for (const [from, to] of Object.entries(ECHO)) {
      const op = at(from);
      if (op && op.t === 'set' && typeof op.before === 'string' && sc[to] === op.before && !at(to)) tx.set([to], sc[from]);
    }
  }

  // label：给人看的一句话；opts.kind（edit / guoshi / atlas / import）、opts.origin（发起的部件，界面据此不打断自己）、
  // opts.coalesce（同一键在短时内连续改同一处，只记一笔——打字不会撑满撤销栈）
  function transact(label, fn, opts = {}) {
    const tx = makeTx();
    try {
      fn(tx);
      echo(tx);
    } catch (err) {
      for (let i = tx.ops.length - 1; i >= 0; i--) undoOp(sc, tx.ops[i]);
      throw err;
    }
    if (!tx.ops.length) return null;
    const now = Date.now();
    const top = undo[undo.length - 1];
    const paths = tx.ops.map(touched);
    if (opts.coalesce && top && !redo.length && top.coalesce === opts.coalesce && now - top.at < COALESCE_MS
      && top.ops.length === tx.ops.length && top.ops.every((op, i) => op.t === 'set' && tx.ops[i].t === 'set' && format(op.segs) === format(tx.ops[i].segs))
      && top.id !== savedId && top.id !== markId) {
      top.ops.forEach((op, i) => { op.after = tx.ops[i].after; });
      top.at = now;
      revision++;
      emit('change', { kind: 'edit', entry: top, paths, origin: opts.origin || null });
      return top;
    }
    const entry = { id: 'e' + (++entrySeq), label: String(label || '编辑'), kind: opts.kind || 'edit', at: now, ops: tx.ops, origin: opts.origin || null, coalesce: opts.coalesce || null, meta: opts.meta || null };
    undo.push(entry);
    if (undo.length > UNDO_LIMIT) { undo.splice(0, undo.length - UNDO_LIMIT); cut = true; }
    redo = [];
    revision++;
    emit('change', { kind: 'edit', entry, paths, origin: opts.origin || null });
    return entry;
  }

  // more：后头还有几步接着走（界面等走完了再重画）
  function stepBack(more = false) {
    const entry = undo.pop();
    if (!entry) return null;
    for (let i = entry.ops.length - 1; i >= 0; i--) undoOp(sc, entry.ops[i]);
    redo.push(entry);
    revision++;
    emit('change', { kind: 'undo', entry, paths: entry.ops.map(touched), origin: null, more });
    return entry;
  }

  function stepForward(more = false) {
    const entry = redo.pop();
    if (!entry) return null;
    for (const op of entry.ops) doOp(sc, op);
    undo.push(entry);
    revision++;
    emit('change', { kind: 'redo', entry, paths: entry.ops.map(touched), origin: null, more });
    return entry;
  }

  const doc = {
    id,
    meta: Object.assign({}, meta),
    get scenario() { return sc; },
    snapshot: () => snapshot(sc),   // 眼下这一刻的整卷：往后再改，它不跟着变
    get revision() { return revision; },
    get(path) { return get(sc, path); },
    has(path) { return has(sc, path); },
    transact,
    set(path, value, label, opts) { return transact(label || '改 ' + format(path), (tx) => tx.set(path, value), opts); },
    remove(path, label, opts) { return transact(label || '删 ' + format(path), (tx) => tx.remove(path), opts); },
    insert(path, index, value, label, opts) { return transact(label || '增 ' + format(path), (tx) => tx.insert(path, index, value), opts); },
    move(path, from, to, label, opts) { return transact(label || '挪 ' + format(path), (tx) => tx.move(path, from, to), opts); },
    // 取另一份剧本的若干顶层键（国师整笔改动）：键序不动，未列出的键原样
    replaceKeys(next, keys, label, opts = {}) {
      return transact(label, (tx) => {
        for (const k of keys) {
          if (own(next, k)) tx.set([k], next[k]);
          else tx.remove([k]);
        }
      }, Object.assign({ kind: 'guoshi' }, opts));
    },
    // 取另一份剧本上若干路径的值（舆图命令的路径清单）。某路径的上级也在清单里时，上级整块已带上它，略过；
    // 删除放在最后，同一列由后往前删，免得先删的挪动了后删的下标
    applyPaths(next, paths, label, opts = {}) {
      const list = paths.map(parse);
      const listed = new Set(list.map(format));
      const sets = [], drops = [];
      for (const segs of list) {
        if (segs.some((_s, i) => i > 0 && listed.has(format(segs.slice(0, i))))) continue;
        if (has(next, segs)) sets.push(segs);
        else if (has(sc, segs)) drops.push(segs);
      }
      const tail = (segs) => (typeof segs[segs.length - 1] === 'number' ? segs[segs.length - 1] : -1);
      drops.sort((a, b) => b.length - a.length || tail(b) - tail(a));
      return transact(label, (tx) => {
        for (const segs of sets) tx.set(segs, get(next, segs));
        for (const segs of drops) tx.remove(segs);
      }, Object.assign({ kind: 'atlas' }, opts));
    },
    undo: () => stepBack(),
    redo: () => stepForward(),
    canUndo: () => undo.length > 0,
    canRedo: () => redo.length > 0,
    history() {
      const row = (e, done) => ({ id: e.id, label: e.label, kind: e.kind, at: e.at, count: e.ops.length, done });
      return { done: undo.map((e) => row(e, true)), undone: redo.slice().reverse().map((e) => row(e, false)), cut };
    },
    // 回到写完某一笔的样子（'base'：开卷时），往回退、往前重做都行。还走了几步
    goTo(entryId) {
      const at = undo.findIndex((e) => e.id === entryId), ahead = redo.findIndex((e) => e.id === entryId);   // redo 的末一条是下一笔要重做的
      const back = at >= 0 || (entryId === 'base' && !cut);
      if (!back && ahead < 0) return 0;
      const n = back ? undo.length - 1 - at : redo.length - ahead;
      for (let i = n; i > 0; i--) (back ? stepBack : stepForward)(i > 1);
      return n;
    },
    lease() { return { doc: id, revision }; },
    isLeaseCurrent(lease, unchanged) {
      return !!lease && lease.doc === id && (!unchanged || lease.revision === revision);
    },
    dirty: () => stateId() !== savedId,
    // 存卷要一会儿工夫：动手时先记下存的是哪一刻的样子（mark），存好了再认它。其间又写的，还是没存
    mark: () => (markId = stateId()),
    markSaved(at = stateId()) { savedId = at; markId = null; emit('saved', { revision }); },
    // 自打开以来记下的编辑笔数（撤销了的不算）
    editCount: () => undo.length,
    // 自打开以来改过的路径（撤销了的不算）：界面据此在改过的行前点朱
    touchedPaths() {
      const out = new Set();
      for (const e of undo) for (const op of e.ops) out.add(touched(op));
      return out;
    },
    toJSON(space = 2) { return JSON.stringify(sc, null, space); },
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type).delete(fn);
    }
  };
  return doc;
}
