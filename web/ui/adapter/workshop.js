// 剧本工坊的适配层：卷源、存卷、导出、写回游戏、试玩。
// 游戏页里内核在：官方剧本经 TMOfficialScenarioLoader 懒加载，写回进 P.scenarios 并持久化；
// 开发页里内核不在：官方剧本自行装 scenarios/*.js（无 P 时它们登记在 TMOfficialScenarioBuiltins），写回与试玩不可用。
// 工坊拿到的一律是另抄的一份：从不改运行中的模板。
import { copy, transcribe, snapshot } from '../workshop/model/settle.js';
import { bind, unbind, contents, pagesIn } from '../workshop/model/pages.js';

const w = window;
const WEB = new URL('../../', import.meta.url);

export const env = {
  kernel: () => !!(w.P && Array.isArray(w.P.scenarios) && typeof w.startGame === 'function'),
  desktop: () => !!(w.tianming && w.tianming.isDesktop && typeof w.tianming.saveScenario === 'function')
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('脚本载入失败：' + src));
    document.head.append(s);
  });
}

// ---------- 官方剧本 ----------
let manifestPromise = null;
async function manifest() {
  if (w.TMOfficialScenarioManifest) return w.TMOfficialScenarioManifest;
  const loader = w.TMOfficialScenarioLoader;
  if (loader && typeof loader.ready === 'function') {
    try { await loader.ready(); } catch (err) { console.warn('[workshop] 官方目录未就绪', err); }
    if (w.TMOfficialScenarioManifest) return w.TMOfficialScenarioManifest;
  }
  if (!manifestPromise) {
    manifestPromise = fetch(new URL('bundled-scenarios/manifest.json', WEB)).then((r) => {
      if (!r.ok) throw new Error('官方剧本目录读取失败（HTTP ' + r.status + '）');
      return r.json();
    }).catch((err) => { manifestPromise = null; throw err; });
  }
  return manifestPromise;
}

export async function officialList() {
  const m = await manifest();
  return (m.entries || []).map((e) => ({
    id: e.id, name: e.name || e.id, era: e.era || '', role: e.role || '', background: e.background || '',
    bytes: e.bytes || 0, counts: e.counts || {}, script: e.scriptUrl || e.builtinScript || ''
  }));
}

export async function isOfficialId(id) {
  try { return (await officialList()).some((e) => e.id === id); } catch (_err) { return false; }
}

export async function openOfficial(id) {
  const loader = w.TMOfficialScenarioLoader;
  let sc = null;
  if (loader && typeof loader.ensure === 'function' && w.P) sc = await loader.ensure(id);
  else {
    const reg = () => w.TMOfficialScenarioBuiltins && w.TMOfficialScenarioBuiltins[id];
    if (!reg()) {
      const entry = (await officialList()).find((e) => e.id === id);
      if (!entry || !entry.script) throw new Error('没有这份官方剧本：' + id);
      await loadScript(new URL(entry.script, WEB).href);
    }
    sc = reg() || (w.P && Array.isArray(w.P.scenarios) ? w.P.scenarios.find((s) => s && s.id === id) : null);
  }
  if (!sc) throw new Error('官方剧本没有载入：' + id);
  return transcribe(sc);
}

// ---------- 游戏内的自撰卷（内核在时） ----------
const SANDBOX_FLAG = '_scenarioEditorSandbox';

export async function gameList() {
  if (!env.kernel()) return [];
  const official = new Set((await officialList().catch(() => [])).map((e) => e.id));
  return w.P.scenarios.filter((s) => s && s.id && !official.has(s.id) && !s._lazyOfficial && !s[SANDBOX_FLAG])
    .map((s) => ({ id: s.id, name: s.name || s.id, era: s.era || '', role: s.role || '' }));
}

export function openGame(id) {
  const sc = env.kernel() ? w.P.scenarios.find((s) => s && s.id === id) : null;
  if (!sc) throw new Error('游戏里没有这份剧本：' + id);
  return transcribe(sc);
}

// ---------- 桌面剧本目录 ----------
export async function desktopList() {
  if (!env.desktop() || typeof w.tianming.listScenarios !== 'function') return null;
  const r = await w.tianming.listScenarios();
  if (!r || !r.success || !Array.isArray(r.files)) throw new Error((r && r.error) || '剧本目录读取失败');
  return r.files.map((f) => ({ name: f.name, modified: f.modifiedStr || '' }));
}

export async function openDesktop(name) {
  const r = await w.tianming.loadScenario(name);
  if (!r || !r.success || !r.data) throw new Error((r && r.error) || '读取失败：' + name);
  return transcribe(r.data);
}

export async function saveDesktop(sc, filename) {
  if (!env.desktop()) throw new Error('只有桌面版能存进剧本目录');
  const r = await w.tianming.saveScenario(filename || sc.name || sc.id || 'scenario', sc);
  if (r && r.success === false) throw new Error(r.error || '存入剧本目录失败');
  return r;
}

// ---------- 工坊卷宗（本机 IndexedDB） ----------
const DB = 'tm-workshop';
const META = 'meta';
const BODY = 'body';

function idb(name, version, upgrade) {
  return new Promise((resolve, reject) => {
    if (!w.indexedDB) { reject(new Error('本机库不可用')); return; }
    const req = w.indexedDB.open(name, version);
    req.onupgradeneeded = () => upgrade && upgrade(req.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('本机库打不开'));
    req.onblocked = () => reject(new Error('本机库被别的窗口占着'));
  });
}

const openDb = () => idb(DB, 1, (db) => {
  if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
  if (!db.objectStoreNames.contains(BODY)) db.createObjectStore(BODY, { keyPath: 'id' });
});

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('本机库写入失败'));
    tx.onabort = () => reject(tx.error || new Error('本机库写入中止'));
  });
}

function reqValue(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listProjects() {
  const db = await openDb();
  try {
    const rows = await reqValue(db.transaction(META, 'readonly').objectStore(META).getAll());
    return rows.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  } finally { db.close(); }
}

export function newProjectId() {
  return 'wsp-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// 正文一页一页地存（model/pages.js）。一卷与它的暂存（编号前加 DRAFT）合用一套页：各有各的目录，同样的页只有一份。
// 摘要（meta）里的 rev 是这一回存的记号：上回的页还照不照用，凭它认——别的窗口又存过了，就整卷重装
export const DRAFT = '__autosave__';
const bookOf = (id) => (String(id).startsWith(DRAFT) ? id.slice(DRAFT.length) : String(id));
const pageKey = (id, page) => bookOf(id) + '\n' + page;

// 要写的都在一个事务里做完：半路出了岔子、断了电，库里还是原来那样
async function writing(fn) {
  const db = await openDb();
  try {
    const tx = db.transaction([META, BODY], 'readwrite'), done = txDone(tx);
    done.catch(() => {});
    let out;
    try { out = await fn(tx.objectStore(META), tx.objectStore(BODY)); }
    catch (err) { try { tx.abort(); } catch (_err) { /* 库自己已经作罢了 */ } throw err; }
    await done;
    return out;
  } finally { db.close(); }
}

// 这一卷与它的暂存都用不着的页，删掉
async function sweep(metas, body, id) {
  const used = new Set(), book = bookOf(id);
  for (const x of [book, DRAFT + book]) {
    const m = await reqValue(metas.get(x));
    if (m && m.rev) for (const p of pagesIn((await reqValue(body.get(x))).toc)) used.add(pageKey(x, p));
  }
  for (const k of await reqValue(body.getAllKeys(w.IDBKeyRange.bound(book + '\n', book + '\n\uffff')))) if (!used.has(k)) body.delete(k);
}

// 存一卷，存的是叫它那一刻的样子。keep：上回存成（读来）的样子，归开着的那一卷收着，就地更新；
// 这一回要是没存成，它的记号与库里的对不上，下回自会整卷重装
export async function saveProject({ id, name, source, scenario, gameId, keep = {} }) {
  const sc = snapshot(scenario);
  return writing(async (metas, body) => {
    const now = new Date().toISOString(), rev = Math.random().toString(36).slice(2, 10);
    const prev = await reqValue(metas.get(id)), was = keep.id && (await reqValue(metas.get(keep.id)));
    // 三页并着写：前一页还在路上，后一页就装起来
    let n = 0;
    const going = [];
    const node = await bind(sc, was && was.rev && was.rev === keep.rev ? keep.node : null, async (json) => {
      const page = rev + '-' + (++n), sent = reqValue(body.put({ id: pageKey(id, page), json }));
      sent.catch(() => {});   // 写不进的，轮到等它时再报
      if (going.push(sent) > 2) await going.shift();
      return page;
    });
    await Promise.all(going);
    const count = (k) => (Array.isArray(sc[k]) ? sc[k].length : 0);
    const meta = {
      id, name: name || sc.name || '未命名剧本', era: sc.era || '', dynasty: sc.dynasty || '',
      source: source || (prev && prev.source) || null, gameId: gameId || (prev && prev.gameId) || '', createdAt: (prev && prev.createdAt) || now, updatedAt: now,
      counts: { characters: count('characters'), factions: count('factions'), events: count('events') }, rev
    };
    body.put({ id, toc: contents(node) });
    metas.put(meta);
    await sweep(metas, body, id);
    Object.assign(keep, { id, rev, node });
    return meta;
  });
}

export async function loadProject(id) {
  const db = await openDb();
  try {
    const tx = db.transaction([META, BODY], 'readonly'), body = tx.objectStore(BODY);
    const meta = await reqValue(tx.objectStore(META).get(id)), root = await reqValue(body.get(id));
    if (root && root.scenario) return { meta, scenario: root.scenario, keep: {} };   // 早先整卷存的
    if (!root) throw new Error('卷宗里没有这一卷：' + id);
    const node = await unbind(root.toc, async (p) => { const r = await reqValue(body.get(pageKey(id, p))); return r && JSON.parse(r.json); });
    return { meta, scenario: Object.assign({}, node.whole), keep: { id, rev: meta.rev, node } };
  } finally { db.close(); }
}

export const deleteProject = (id) => writing(async (metas, body) => {
  metas.delete(id);
  body.delete(id);
  await sweep(metas, body, id);
});

// ---------- 旧工坊的卷宗（只读搬入） ----------
const LEGACY_DB = 'tm-scenario-editor-reset-projects';
const LEGACY_STORE = 'projectBodies';
const LEGACY_LIBRARY = 'tm.scenarioEditorReset.projectLibrary.v1';

async function legacyDb() {
  const db = await idb(LEGACY_DB, 1, (d) => { if (!d.objectStoreNames.contains(LEGACY_STORE)) d.createObjectStore(LEGACY_STORE, { keyPath: 'id' }); });
  if (!db.objectStoreNames.contains(LEGACY_STORE)) { db.close(); return null; }
  return db;
}

export async function legacyList() {
  const metas = new Map();
  try {
    const raw = w.localStorage && w.localStorage.getItem(LEGACY_LIBRARY);
    for (const m of raw ? JSON.parse(raw) : []) if (m && m.id) metas.set(m.id, m);
  } catch (err) { console.warn('[workshop] 旧工坊索引读不出', err); }
  let db = null;
  try {
    db = await legacyDb();
    if (db) {
      const backup = await reqValue(db.transaction(LEGACY_STORE, 'readonly').objectStore(LEGACY_STORE).get('__projectLibraryMeta__'));
      const list = backup && (backup.metas || backup.library || backup.items);
      for (const m of Array.isArray(list) ? list : []) if (m && m.id && !metas.has(m.id)) metas.set(m.id, m);
    }
  } catch (err) { console.warn('[workshop] 旧工坊本机库读不出', err); }
  finally { if (db) db.close(); }
  return Array.from(metas.values()).map((m) => ({ id: m.id, name: m.name || m.scenarioName || m.id, updatedAt: m.updatedAt || '' }));
}

export async function openLegacy(id) {
  const db = await legacyDb();
  if (!db) throw new Error('旧工坊本机库不存在');
  try {
    const rec = await reqValue(db.transaction(LEGACY_STORE, 'readonly').objectStore(LEGACY_STORE).get(id));
    if (!rec || !rec.scenario) throw new Error('旧工坊里这一卷的正文不在本机库（请在旧工坊打开后另存）');
    return rec.scenario;   // 库里读出来的，本就是另一份
  } finally { db.close(); }
}

// ---------- 导入、新建、导出 ----------
export function parseImport(text) {
  let v;
  try { v = JSON.parse(String(text).replace(/^\uFEFF/, '')); }
  catch (err) {
    const at = /line (\d+) column (\d+)/.exec(err.message);
    throw new Error(at ? '不是合法的 JSON，第 ' + at[1] + ' 行第 ' + at[2] + ' 字附近写错了' : /end of JSON/.test(err.message) ? '文件不全，末尾断了' : '不是合法的 JSON');
  }
  if (v && typeof v === 'object' && !Array.isArray(v) && v.scenario && typeof v.scenario === 'object' && !Array.isArray(v.scenario) && !v.characters) v = v.scenario;
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('剧本文件应当是一个对象');
  return v;
}

export function blankScenario() {
  const year = 1000;
  return {
    id: 'ws-' + Date.now().toString(36), name: '新剧本', dynasty: '', era: '', role: '', emperor: '',
    background: '', overview: '', opening: '',
    playerInfo: {}, gameSettings: { startYear: year, startMonth: 1, startDay: 1, daysPerTurn: 30 }, startYear: year,
    characters: [], families: [], relations: [], items: [],
    factions: [], factionRelations: [], parties: [], classes: [],
    government: { name: '', description: '' }, officeTree: [], variables: [],
    adminHierarchy: {}, events: [], timeline: [], goals: [],
    rules: {}, globalRules: ''
  };
}

export function exportFile(sc, filename) {
  const text = JSON.stringify(sc, null, 2);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = (filename || sc.name || 'scenario').replace(/[\\/:*?"<>|]/g, '_') + '.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return text.length;
}

// ---------- 写回游戏、试玩（内核在时） ----------
const ROW_KEYS = ['characters', 'factions', 'classes', 'parties', 'items', 'relations', 'families', 'events', 'rigidHistoryEvents', 'timeline'];

function installRows(key, rows, sid, sandbox) {
  if (!Array.isArray(rows)) return;
  const P = w.P;
  if (!Array.isArray(P[key])) P[key] = [];
  P[key] = P[key].filter((r) => r && r.sid !== sid && !r[SANDBOX_FLAG]);
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const next = copy(row);
    next.sid = sid;
    if (sandbox) next[SANDBOX_FLAG] = true;
    else delete next[SANDBOX_FLAG];
    P[key].push(next);
  }
}

// 装进游戏的剧本目录。返回装进去的剧本 id。
// 与官方剧本同 id 的（从官方卷改出来的）另起 id，绝不顶掉官方条目；同一卷再写回时沿用上次的 id。
export async function installToGame(sc, { sandbox = false, gameId = '' } = {}) {
  if (!env.kernel()) throw new Error('这里没有游戏内核：写回与试玩要从游戏的「著卷」进来');
  const out = copy(sc);
  const official = await isOfficialId(out.id);
  let id = sandbox ? 'ws-sandbox-' + Date.now().toString(36) : (gameId || (!official && out.id ? out.id : 'ws-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)));
  if (!sandbox && (await isOfficialId(id))) id = 'ws-' + Date.now().toString(36);
  out.id = id;
  // 开卷目录凭名里的「（官方）」认官方卷：从官方卷改出来的自撰剧本去掉这三字，免得被当成官方卷
  out.name = String(out.name || '未命名剧本').replace(/（试玩）$/, '').replace(/（官方）/g, '').trim() + (sandbox ? '（试玩）' : '');
  out.era = out.era || (out.gameSettings && out.gameSettings.eraName) || '';
  out.role = out.role || (out.playerInfo && out.playerInfo.playerRole) || '';
  out.background = out.background || out.overview || '';
  out.active = true;
  delete out._lazyOfficial;
  if (sandbox) out[SANDBOX_FLAG] = true;
  else delete out[SANDBOX_FLAG];
  for (const key of ROW_KEYS) {
    if (!Array.isArray(out[key])) continue;
    out[key] = out[key].filter((r) => r && typeof r === 'object').map((r) => {
      const next = r;
      next.sid = id;
      if (sandbox) next[SANDBOX_FLAG] = true;
      else delete next[SANDBOX_FLAG];
      return next;
    });
  }
  const P = w.P;
  P.scenarios = P.scenarios.filter((s) => s && s.id !== id && !(sandbox && s[SANDBOX_FLAG]));
  P.scenarios.unshift(out);
  for (const key of ROW_KEYS) installRows(key, out[key], id, sandbox);
  try { if (typeof w.buildIndices === 'function') w.buildIndices(); } catch (err) { console.warn('[workshop] 重建索引失败', err); }
  let persisted = false;
  // 试玩卷不落盘：只在这一窗口里开一局；内核启动时沙盒桥也会把遗下的试玩卷清掉
  if (!sandbox) {
    try { if (typeof w.saveP === 'function') persisted = w.saveP() !== false; } catch (err) { console.warn('[workshop] 持久化失败', err); }
  }
  if (!sandbox && env.desktop()) {
    try { await saveDesktop(out, out.name); persisted = true; } catch (err) { console.warn('[workshop] 存入剧本目录失败', err); }
  }
  return { id, name: out.name, persisted };
}
