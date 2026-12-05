#!/usr/bin/env node
'use strict';
// saveP 不再先整份 deepClone(P)（2026-12-01 性能：绍宋连三部剧本库 P 约 140MB，克隆一回 4.7–7.9 秒，浏览器端每 120 秒一回）。
// 真跑 tm-storage.js 与 tm-utils.js 的 saveP；假 IndexedDB 的 put 与真库一样在调用那一刻同步结构化克隆。守：
//   ① 库已开：落库的是调用那一刻的 P（之后再改 P 不进库），去了 ai.key 与 ai.secondary.key，Map 之类照结构化克隆保真；
//      运行中的 P 一个字没动（key 仍在）；全程没有对 P 整份克隆。
//   ② 库没开：照旧先克隆再落（落的是调用那一刻的 P、去 key）。
//   ③ 库以 DataCloneError 拒收：退回先克隆（克隆不了退 JSON）再落，照样落成、去 key。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { functionSource } = require('./lib-perf-round1');

const ROOT = path.resolve(__dirname, '..');
const storageSource = fs.readFileSync(path.join(ROOT, 'tm-storage.js'), 'utf8').replace(/\nTM_SaveDB\.open\(\)\.then[\s\S]*$/, '');
const utils = fs.readFileSync(path.join(ROOT, 'tm-utils.js'), 'utf8');
const saveSource = ['deepClone', '_tmStripAiKeyInPlace', '_tmStripAiKeyView', '_tmLiteSafeConf', 'saveP'].map((n) => functionSource(utils, n)).join('\n');

let assertions = 0;
function check(value, message) {
  if (!value) throw new Error('[smoke-savep-no-project-clone] ' + message);
  assertions++;
}

function makeIndexedDB({ rejectFirstPut = false } = {}) {
  const stores = new Map([['saves', new Map()], ['saveMetadata', new Map()], ['projects', new Map()], ['chronicleRecords', new Map()], ['turnPublishReceipts', new Map()]]);
  const stats = { puts: 0, rejected: 0 };
  const db = {
    objectStoreNames: { contains(name) { return stores.has(name); } },
    close() {},
    transaction() {
      const pending = [];
      const tx = { error: null, oncomplete: null, onerror: null, onabort: null, aborted: false };
      tx.abort = () => { tx.aborted = true; setTimeout(() => { if (tx.onabort) tx.onabort({ target: { error: tx.error } }); }, 0); };
      tx.objectStore = (name) => ({
        put(value) {
          stats.puts++;
          if (rejectFirstPut && stats.rejected === 0) {
            stats.rejected++;
            const e = new Error('injected: value could not be cloned');
            e.name = 'DataCloneError';
            throw e;
          }
          pending.push({ name, value: structuredClone(value) });     // 真库一样：put 的这一刻同步克隆
        }
      });
      setTimeout(() => {
        if (tx.aborted) return;
        for (const op of pending) stores.get(op.name).set(String(op.value.id), op.value);
        if (tx.oncomplete) tx.oncomplete({ target: tx });
      }, 0);
      return tx;
    }
  };
  return { stores, stats, open() { const req = {}; setTimeout(() => req.onsuccess && req.onsuccess({ target: { result: db } }), 0); return req; } };
}

function makeLocalStorage() {
  const rows = new Map();
  return { getItem: (k) => (rows.has(k) ? rows.get(k) : null), setItem: (k, v) => rows.set(k, String(v)), removeItem: (k) => rows.delete(k), key: (i) => [...rows.keys()][i] || null, get length() { return rows.size; } };
}

function makeProject() {
  const shared = { id: 'r1', pts: [[1, 2], [3, 4]] };
  const map = { regions: [shared], pick: shared, index: new Map([['r1', shared]]) };
  return {
    ai: { key: 'sk-LIVE-PRIMARY', url: 'https://example.invalid/v1', model: 'm', secondary: { key: 'sk-LIVE-SECOND', url: 'https://example.invalid/v2' } },
    conf: { memorialMin: 3 },
    scenarios: [{ id: 'scn-a', name: '甲', map }],
    map
  };
}

function makeContext(idb) {
  const sc = { calls: [] };
  const context = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    Promise, Math, Date, JSON, Object, Array, Number, String, Boolean, Error, Map, Set,
    Blob, Response, CompressionStream: undefined, DecompressionStream: undefined, TextDecoder,
    setTimeout, clearTimeout, localStorage: makeLocalStorage(), indexedDB: idb,
    navigator: { storage: null },
    TM: { perf: { count() {}, withSpan(_n, fn) { return fn(); } } },
    P: makeProject()
  };
  context.structuredClone = (v, o) => { sc.calls.push(v); return structuredClone(v, o); };
  context.window = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-endturn-reliability.js'), 'utf8'), context, { filename: 'tm-endturn-reliability.js' });
  vm.runInContext(storageSource, context, { filename: 'tm-storage.js' });
  vm.runInContext(saveSource, context, { filename: 'tm-utils.js:saveP' });
  return { context, sc };
}
const settle = () => new Promise((r) => setTimeout(r, 30));
// 等到库里落成（退回那一路要多走一轮事务，Windows 上计时器粒度粗，不按固定毫秒等）
async function until(fn, ms = 3000) { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await settle(); return fn(); }
const stored = (idb) => idb.stores.get('projects').get('current_project');

(async function main() {
  // ① 库已开
  {
    const idb = makeIndexedDB();
    const { context: c, sc } = makeContext(idb);
    await c.TM_SaveDB.open();
    c.saveP();
    c.P.conf.memorialMin = 99;                      // 调用之后再改：不该进库
    c.P.scenarios[0].name = '改过';
    await settle();
    const rec = stored(idb);
    check(rec && rec.data, '库已开：落成一条 current_project');
    check(rec.data.conf.memorialMin === 3 && rec.data.scenarios[0].name === '甲', '库已开：落的是调用那一刻的 P，之后的改动不进库');
    check(!('key' in rec.data.ai) && !('key' in rec.data.ai.secondary), '库已开：落库的 ai 与 ai.secondary 都没有 key');
    check(rec.data.ai.url === 'https://example.invalid/v1' && rec.data.ai.secondary.url === 'https://example.invalid/v2', '库已开：ai 其余字段照落');
    check(c.P.ai.key === 'sk-LIVE-PRIMARY' && c.P.ai.secondary.key === 'sk-LIVE-SECOND', '库已开：运行中的 P 的 key 没被剥');
    const m = rec.data.scenarios[0].map;
    check(m === rec.data.map && m.index instanceof Map && m.index.get('r1') === m.pick && m.regions[0] === m.pick, '库已开：同一对象的几处引用、Map 照结构化克隆保真');
    check(!sc.calls.some((v) => v === c.P), '库已开：没有对 P 整份克隆');
  }
  // ② 库没开：照旧先克隆
  {
    const idb = makeIndexedDB();
    const { context: c, sc } = makeContext(idb);
    c.saveP();                                      // 库还没开
    c.P.conf.memorialMin = 77;
    await settle();
    const rec = stored(idb);
    check(sc.calls.some((v) => v === c.P), '库没开：照旧先整份克隆');
    check(rec && rec.data.conf.memorialMin === 3, '库没开：落的仍是调用那一刻的 P');
    check(!('key' in rec.data.ai) && !('key' in rec.data.ai.secondary) && c.P.ai.key === 'sk-LIVE-PRIMARY', '库没开：落库去 key、运行中的 P 不动');
  }
  // ③ 库以 DataCloneError 拒收
  {
    const idb = makeIndexedDB({ rejectFirstPut: true });
    const { context: c, sc } = makeContext(idb);
    await c.TM_SaveDB.open();
    c.saveP();
    const rec = await until(() => stored(idb));
    check(idb.stats.rejected === 1, 'DataCloneError：头一回 put 被拒');
    check(sc.calls.some((v) => v === c.P) && rec && rec.data.scenarios[0].id === 'scn-a', 'DataCloneError：退回先克隆再落，照样落成');
    check(!('key' in rec.data.ai) && c.P.ai.key === 'sk-LIVE-PRIMARY', 'DataCloneError：退回那一路也去 key、运行中的 P 不动');
    check(c.TM_SaveDB.writeStatus().blocked === false, 'DataCloneError：没把存储锁成「写入未确认」');
  }
  console.log(JSON.stringify({ suite: 'savep-no-project-clone', assertions }));
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
